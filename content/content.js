/**
 * Bankai — content script.
 *
 * Injected only into youtube.com pages. Reads your settings from local
 * storage and applies them: CSS hides, keyword/channel/duration filters,
 * player control, home redirect, opening delay and scheduled focus.
 *
 * Live updates: settings changes are picked up through three redundant
 * channels — ext.storage events, direct messages from the popup, and
 * a re-sync every time the tab becomes visible (Chrome can throttle or
 * drop events in background tabs). No data ever leaves your browser.
 */

(() => {
  "use strict";

  // Cross-browser API: Firefox exposes a promise-based `browser` global;
  // Chrome-family browsers don't, so we fall back to `chrome`. Behavior
  // is identical on every browser that supports one of them.
  const ext = typeof browser !== "undefined" ? browser : chrome;

  const STYLE_ID = "bankai-css";
  const HIDDEN_CLASS = "bankai-blocked";

  // Keep in sync with background.js defaults.
  const DEFAULT_SETTINGS = {
    paused: false,

    // Feed & navigation
    hideHomeFeed: false,
    hideShorts: false,
    homeRedirect: false,
    hideExplore: false,
    hideNotifications: false,
    hidePromotions: false,   // in-feed banners and promoted slots
    hideSearchJunk: false,   // "People also watched" + shorts in search

    // Watch page
    hideComments: false,
    hideRelated: false,
    hideEndScreen: false,
    hideLiveChat: false,
    disableAutoplay: false,

    // Player
    forceTheater: false,
    defaultSpeed: 0,         // playback rate, 0 = off

    // Visual noise
    hideThumbnails: false,
    hideHoverPreviews: false,

    // Content filters
    blockedKeywords: [],
    blockedChannels: [],
    hideShorterThan: 0,      // minutes, 0 = off
    hideLongerThan: 0,       // minutes, 0 = off

    // Focus tools
    openDelay: 0,
    scheduleEnabled: false,
    scheduleStart: "09:00",
    scheduleEnd: "17:00",
  };

  let settings = { ...DEFAULT_SETTINGS };
  let observer = null;
  let delayOverlay = null;
  let lastVideoId = null;

  /* ------------------------------------------------------------------ */
  /* Scheduled focus hours                                               */
  /* ------------------------------------------------------------------ */

  function toMinutes(hhmm) {
    const [h, m] = String(hhmm).split(":").map(Number);
    return (h || 0) * 60 + (m || 0);
  }

  function inSchedule(s) {
    const start = toMinutes(s.scheduleStart);
    const end = toMinutes(s.scheduleEnd);
    const now = new Date();
    const nowMin = now.getHours() * 60 + now.getMinutes();
    if (start === end) return false;
    // Supports windows that cross midnight (e.g. 22:00 -> 06:00).
    if (start < end) return nowMin >= start && nowMin < end;
    return nowMin >= start || nowMin < end;
  }

  /**
   * Settings that should apply right now, or null when Bankai is
   * inactive (paused, or outside focus hours).
   */
  function effective(s) {
    if (s.paused) return null;
    if (s.scheduleEnabled && inSchedule(s)) {
      // During focus hours every hiding feature is forced on.
      return {
        ...s,
        hideHomeFeed: true,
        hideShorts: true,
        hideExplore: true,
        hideNotifications: true,
        hideComments: true,
        hideRelated: true,
        hideEndScreen: true,
        hideLiveChat: true,
        hidePromotions: true,
        hideSearchJunk: true,
        disableAutoplay: true,
      };
    }
    return s;
  }

  /* ------------------------------------------------------------------ */
  /* CSS rules                                                           */
  /* ------------------------------------------------------------------ */

  function buildCSS(e) {
    const rules = [];
    const add = (selector, body) => rules.push(selector + " { " + body + " }");

    if (e.hideHomeFeed) {
      add(
        'ytd-browse[page-subtype="home"] ytd-rich-grid-renderer',
        "display: none !important"
      );
      add(
        'ytd-browse[page-subtype="home"]::after',
        'content: "Home feed hidden by Bankai"; display: block; ' +
          "text-align: center; color: #888; font-size: 14px; " +
          "padding: 48px 0; font-family: system-ui, sans-serif"
      );
    }

    if (e.hideShorts) {
      add(
        'ytd-rich-shelf-renderer[is-shorts], ytd-reel-shelf-renderer, ' +
          "#shorts-container, ytd-browse[page-subtype='shorts'] #contents",
        "display: none !important"
      );
      add(
        'ytd-guide-entry-renderer:has(a[href="/shorts"]), ' +
          'ytd-mini-guide-entry-renderer:has(a[href="/shorts"])',
        "display: none !important"
      );
    }

    if (e.hideComments) {
      add("ytd-comments, #comments", "display: none !important");
    }

    if (e.hideRelated) {
      add(
        "#related, #secondary-inner ytd-watch-next-secondary-results-renderer",
        "display: none !important"
      );
    }

    if (e.hideEndScreen) {
      add(
        ".ytp-endscreen, .ytp-autonav-endscreen-upnext-container",
        "display: none !important"
      );
    }

    if (e.hideExplore) {
      add(
        'ytd-guide-entry-renderer:has(a[href="/feed/explore"]), ' +
          'ytd-mini-guide-entry-renderer:has(a[href="/feed/explore"]), ' +
          'ytd-guide-entry-renderer:has(a[href="/feed/trending"]), ' +
          'ytd-mini-guide-entry-renderer:has(a[href="/feed/trending"])',
        "display: none !important"
      );
    }

    if (e.hideNotifications) {
      add(
        "ytd-notification-topbar-button-renderer, button[aria-label*='Notification']",
        "display: none !important"
      );
    }

    if (e.hideLiveChat) {
      add("ytd-live-chat-frame, #chat, #chat-container", "display: none !important");
    }

    if (e.hidePromotions) {
      // YouTube Premium banners, in-feed ads, promoted slots.
      add(
        "ytd-banner-promo-renderer, ytd-ad-slot-renderer, " +
          "ytd-brand-promo-slot-renderer, ytd-promoted-sparkles-web-renderer",
        "display: none !important"
      );
    }

    if (e.hideSearchJunk) {
      // "People also watched" shelves, shorts shelves & lockups in search.
      add(
        "ytd-search ytd-shelf-renderer, ytd-search ytd-reel-shelf-renderer, " +
          "ytd-search ytm-shorts-lockup-view-model, ytd-search .is-shorts-shelf",
        "display: none !important"
      );
    }

    if (e.hideThumbnails) {
      // Covers both the old DOM (ytd-thumbnail) and the new "lockup" DOM.
      add(
        "ytd-thumbnail, yt-thumbnail-view-model, .ytThumbnailViewModelImage, " +
          ".yt-lockup-view-model__content-image, .ytLockupViewModelContentImage",
        "display: none !important"
      );
    }

    if (e.hideHoverPreviews) {
      // Kill the auto-playing video preview when hovering a thumbnail;
      // the static thumbnail image stays visible underneath.
      add(
        "#inline-preview-player, ytd-video-preview, ytd-thumbnail video, " +
          "yt-thumbnail-view-model video, .yt-lockup-view-model video, " +
          "ytd-rich-item-renderer video",
        "display: none !important"
      );
    }

    // Elements hidden by the keyword / channel / duration filters.
    add("." + HIDDEN_CLASS, "display: none !important");

    return rules.join("\n");
  }

  function applyCSS(e) {
    let style = document.getElementById(STYLE_ID);
    if (!e) {
      if (style) style.remove();
      return;
    }
    if (!style) {
      style = document.createElement("style");
      style.id = STYLE_ID;
      (document.head || document.documentElement).appendChild(style);
    }
    style.textContent = buildCSS(e);
  }

  /* ------------------------------------------------------------------ */
  /* Content filters — keywords, channels, durations                    */
  /* ------------------------------------------------------------------ */

  const FEED_ITEM_SELECTORS = [
    "ytd-rich-item-renderer",     // home & subscriptions grid
    "ytd-video-renderer",         // search results
    "ytd-compact-video-renderer", // sidebar suggestions
    "ytd-grid-video-renderer",   // channel pages
    ".yt-lockup-view-model",      // newer "lockup" card layout
  ];

  const TITLE_SELECTORS =
    "a#video-title-link, #video-title, .yt-lockup-metadata-view-model__heading a, " +
    ".yt-lockup__heading a, h3 a";

  const DURATION_SELECTORS =
    "ytd-thumbnail-overlay-time-status-renderer #text, " +
    ".yt-thumbnail-overlay-time-status-renderer, .badge-shape-wiz__text";

  function lowerList(arr) {
    return (arr || [])
      .flatMap((x) => String(x).split(",")) // entries are comma-separated
      .map((x) => String(x).trim().toLowerCase())
      .filter(Boolean);
  }

  /** "12:34" -> 754, "1:23:45" -> 5025, anything else -> null */
  function parseDuration(text) {
    const parts = String(text).trim().split(":").map(Number);
    if (parts.length < 2 || parts.length > 3 || parts.some(Number.isNaN)) {
      return null;
    }
    return parts.length === 3
      ? parts[0] * 3600 + parts[1] * 60 + parts[2]
      : parts[0] * 60 + parts[1];
  }

  /**
   * Every string that could identify the channel of a feed item.
   * Channel links always point at "/@handle" (plus legacy /channel,
   * /c, /user) on every layout, so anchors are the reliable source:
   * visible text, href and aria-label are all candidates. The visible
   * channel-name elements are kept as a fallback.
   */
  function channelCandidatesOf(item) {
    const out = [];
    const anchors = item.querySelectorAll(
      'a[href^="/@"], a[href^="/channel/"], a[href^="/c/"], a[href^="/user/"]'
    );
    anchors.forEach((a) => {
      const text = (a.textContent || "").trim().toLowerCase();
      if (text && text.length < 80) out.push(text);
      if (a.href) out.push(a.href.toLowerCase());
      const label = (a.getAttribute("aria-label") || a.getAttribute("title") || "")
        .trim()
        .toLowerCase();
      if (label && label.length < 80) out.push(label);
    });
    item.querySelectorAll("ytd-channel-name, [class*='byline']").forEach((el) => {
      const text = (el.textContent || "").trim().toLowerCase();
      if (text && text.length < 120) out.push(text);
    });
    return out;
  }

  function unhideAll() {
    document
      .querySelectorAll("." + HIDDEN_CLASS)
      .forEach((el) => el.classList.remove(HIDDEN_CLASS));
  }

  function filterItems(e) {
    const words = lowerList(e.blockedKeywords);
    const channels = lowerList(e.blockedChannels);
    const minSec = Number(e.hideShorterThan || 0) * 60;
    const maxSec = Number(e.hideLongerThan || 0) * 60;

    if (!words.length && !channels.length && !minSec && !maxSec) {
      unhideAll(); // all filters off — restore hidden items
      return;
    }

    document
      .querySelectorAll(FEED_ITEM_SELECTORS.join(","))
      .forEach((item) => {
        if (!item.isConnected) return;
        let hide = false;

        // 1. keyword filter (title)
        if (!hide && words.length) {
          const titleEl = item.querySelector(TITLE_SELECTORS);
          const title = (titleEl ? titleEl.textContent : "").trim().toLowerCase();
          if (title) hide = words.some((w) => title.includes(w));
        }

        // 2. channel filter (name or @handle, partial match)
        if (!hide && channels.length) {
          const candidates = channelCandidatesOf(item);
          if (candidates.length) {
            hide = channels.some((c) =>
              candidates.some((t) => t.includes(c))
            );
          }
        }

        // 3. duration filter (items without a duration badge are skipped)
        if (!hide && (minSec || maxSec)) {
          const durEl = item.querySelector(DURATION_SELECTORS);
          const dur = durEl ? parseDuration(durEl.textContent) : null;
          if (dur !== null) {
            if (minSec && dur < minSec) hide = true;
            else if (maxSec && dur > maxSec) hide = true;
          }
        }

        item.classList.toggle(HIDDEN_CLASS, hide);
      });
  }

  /* ------------------------------------------------------------------ */
  /* Player features — autoplay, theater mode, default speed            */
  /* ------------------------------------------------------------------ */

  function applyPlayerFeatures(e) {
    if (!e) return;

    // Autoplay: click the player's toggle whenever it is switched on.
    if (e.disableAutoplay) {
      const btn = document.querySelector("button.ytp-autonav-toggle-button");
      if (btn && btn.getAttribute("aria-checked") === "true") btn.click();
    }

    // The rest only applies on watch pages, once per video.
    if (!location.pathname.startsWith("/watch")) return;
    const id = new URLSearchParams(location.search).get("v");
    if (!id || id === lastVideoId) return;

    const flexy = document.querySelector("ytd-watch-flexy");
    const video = document.querySelector("video.html5-main-video");
    if (!flexy || !video) return; // player not ready — retried on next scan

    lastVideoId = id;

    if (e.forceTheater && !flexy.hasAttribute("theater")) {
      enableTheaterMode();
    }

    enforceDefaultSpeed(e);
  }

  function enableTheaterMode() {
    // 1. the player's default/theater toggle button
    const btn =
      document.querySelector("button.ytp-size-button") ||
      document.querySelector('button[aria-label*="Theater" i]');
    if (btn) {
      btn.click();
      return;
    }
    // 2. fallback: YouTube's global "t" shortcut
    document.dispatchEvent(
      new KeyboardEvent("keydown", {
        key: "t",
        keyCode: 84,
        which: 84,
        bubbles: true,
      })
    );
  }

  function enforceDefaultSpeed(e) {
    const speed = Number(e.defaultSpeed);
    if (speed <= 0) return;
    const video = document.querySelector("video.html5-main-video");
    if (!video) return;
    if (document.querySelector(".ad-showing")) return; // don't speed ads
    if (video.playbackRate === speed) return;
    try {
      video.playbackRate = speed;
    } catch (_) {
      /* video not playable yet */
    }
  }

  // YouTube resets the playback rate whenever a video (or an ad) finishes
  // loading, so re-apply the default speed on those events. loadeddata and
  // playing don't bubble — hence the capture-phase listener.
  function onVideoState(ev) {
    const video = ev.target;
    if (!(video instanceof HTMLVideoElement)) return;
    if (!video.classList.contains("html5-main-video")) return;
    const e = effective(settings);
    if (!e) return;
    enforceDefaultSpeed(e);
  }
  document.addEventListener("loadeddata", onVideoState, true);
  document.addEventListener("playing", onVideoState, true);

  /* ------------------------------------------------------------------ */
  /* Home redirect                                                       */
  /* ------------------------------------------------------------------ */

  function handleRedirect(e) {
    if (!e || !e.homeRedirect) return;
    if (location.pathname === "/") {
      location.replace("https://www.youtube.com/feed/subscriptions");
    }
  }

  /* ------------------------------------------------------------------ */
  /* Opening delay                                                       */
  /* ------------------------------------------------------------------ */

  function removeDelay() {
    if (delayOverlay) {
      delayOverlay.remove();
      delayOverlay = null;
    }
  }

  function showOpeningDelay(e) {
    if (!e || !e.openDelay || e.openDelay <= 0) return;
    if (delayOverlay) return;

    delayOverlay = document.createElement("div");
    delayOverlay.id = "bankai-delay";
    Object.assign(delayOverlay.style, {
      position: "fixed",
      inset: "0",
      zIndex: "2147483647",
      background: "#0f0f0f",
      color: "#f1f1f1",
      display: "flex",
      flexDirection: "column",
      alignItems: "center",
      justifyContent: "center",
      textAlign: "center",
      fontFamily: "system-ui, -apple-system, sans-serif",
    });
    delayOverlay.innerHTML =
      '<div style="font-size:22px;font-weight:600;margin-bottom:8px">Take a breath</div>' +
      '<div style="font-size:14px;color:#aaa;margin-bottom:24px">Bankai is pausing YouTube for a moment</div>' +
      '<div id="bankai-delay-count" style="font-size:52px;font-weight:700"></div>';
    (document.body || document.documentElement).appendChild(delayOverlay);

    let left = Math.floor(e.openDelay);
    const count = delayOverlay.querySelector("#bankai-delay-count");
    count.textContent = String(left);

    const tick = setInterval(() => {
      left -= 1;
      if (!delayOverlay || left <= 0) {
        clearInterval(tick);
        removeDelay();
        return;
      }
      count.textContent = String(left);
    }, 1000);
  }

  /* ------------------------------------------------------------------ */
  /* Lifecycle & live updates                                            */
  /* ------------------------------------------------------------------ */

  function reapply() {
    const e = effective(settings);
    applyCSS(e);
    if (!e) {
      unhideAll();
      return;
    }
    filterItems(e);
    applyPlayerFeatures(e);
  }

  function reapplyLight() {
    const e = effective(settings);
    if (!e) return;
    filterItems(e);
    applyPlayerFeatures(e);
  }

  // YouTube is a single-page app that renders everything lazily, so we
  // re-scan (debounced) whenever the DOM changes.
  let scanScheduled = false;
  function scheduleScan() {
    if (scanScheduled) return;
    scanScheduled = true;
    setTimeout(() => {
      scanScheduled = false;
      reapplyLight();
    }, 250);
  }

  function startObserver() {
    if (observer) observer.disconnect();
    observer = new MutationObserver(scheduleScan);
    const observe = () => {
      if (document.body) {
        observer.observe(document.body, { childList: true, subtree: true });
      }
    };
    if (document.body) observe();
    else document.addEventListener("DOMContentLoaded", observe, { once: true });
  }

  // SPA navigation (home -> watch -> back etc. without a full page load).
  document.addEventListener("yt-navigate-finish", () => {
    const e = effective(settings);
    handleRedirect(e);
    lastVideoId = null; // re-apply player features on the new page
    setTimeout(reapply, 100);
  });

  // Some YouTube builds fire this earlier than yt-navigate-finish.
  document.addEventListener("yt-page-data-updated", () => {
    setTimeout(reapply, 50);
  });

  // Re-sync when returning to the tab: Chrome throttles or drops events
  // in background tabs, so a toggle made while the tab was hidden may
  // not have arrived. This makes live updates bulletproof.
  document.addEventListener("visibilitychange", () => {
    if (document.visibilityState !== "visible") return;
    refreshSettingsAndReapply();
  });

  async function refreshSettingsAndReapply() {
    try {
      const stored = await ext.storage.local.get("settings");
      const s = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
      if (JSON.stringify(s) !== JSON.stringify(settings)) {
        settings = s;
      }
    } catch (_) {
      /* storage read failed — keep current settings */
    }
    reapply();
  }

  // Channel 1: storage events.
  ext.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.settings) return;
    settings = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
    const e = effective(settings);
    if (!e || !e.openDelay) removeDelay();
    handleRedirect(e);
    reapply();
  });

  // Channel 2: direct ping from the popup after saving.
  ext.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === "bankai-settings-updated" && msg.settings) {
      settings = { ...DEFAULT_SETTINGS, ...msg.settings };
      const e = effective(settings);
      if (!e || !e.openDelay) removeDelay();
      handleRedirect(e);
      reapply();
    }
  });

  /* ------------------------------------------------------------------ */
  /* Init                                                                */
  /* ------------------------------------------------------------------ */

  async function init() {
    const stored = await ext.storage.local.get("settings");
    settings = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };

    const e = effective(settings);
    applyCSS(e); // hide things as early as possible
    showOpeningDelay(e);
    handleRedirect(e);
    startObserver();
    reapply();
  }

  init();
})();
