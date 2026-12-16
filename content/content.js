/**
 * Bankai — content script.
 *
 * Injected only into youtube.com pages. Reads your settings from local
 * storage and applies them to the page: CSS hides, keyword filtering,
 * autoplay control, home redirect, opening delay and scheduled focus.
 *
 * No data leaves your browser. Nothing is sent anywhere.
 */

(() => {
  "use strict";

  const STYLE_ID = "bankai-css";
  const HIDDEN_CLASS = "bankai-blocked";

  // Keep in sync with background.js defaults (duplicated so the content
  // script is safe even before the service worker has ever run).
  const DEFAULT_SETTINGS = {
    paused: false,
    hideHomeFeed: false,
    hideShorts: false,
    homeRedirect: false,
    hideExplore: false,
    hideNotifications: false,
    hideComments: false,
    hideRelated: false,
    hideEndScreen: false,
    hideLiveChat: false,
    disableAutoplay: false,
    hideThumbnails: false,
    blockedKeywords: [],
    openDelay: 0,
    scheduleEnabled: false,
    scheduleStart: "09:00",
    scheduleEnd: "17:00",
  };

  let settings = { ...DEFAULT_SETTINGS };
  let observer = null;
  let delayOverlay = null;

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
   * Returns the settings that should actually apply right now, or null
   * when Bankai is inactive (paused, or outside focus hours).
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
        disableAutoplay: true,
      };
    }
    return s;
  }

  /* ------------------------------------------------------------------ */
  /* CSS rules                                                            */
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
      // Shorts entry in the left guide / mini guide.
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

    if (e.hideThumbnails) {
      // Covers both the old DOM (ytd-thumbnail) and the new "lockup" DOM
      // YouTube is rolling out (yt-thumbnail-view-model etc.).
      add(
        "ytd-thumbnail, yt-thumbnail-view-model, .ytThumbnailViewModelImage, " +
          ".yt-lockup-view-model__content-image, .ytLockupViewModelContentImage",
        "display: none !important"
      );
    }

    // Elements hidden by the keyword filter.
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
  /* Keyword filter — hide videos whose title matches blocked words       */
  /* ------------------------------------------------------------------ */

  const FEED_ITEM_SELECTORS = [
    "ytd-rich-item-renderer",   // home & subscriptions grid
    "ytd-video-renderer",        // search results
    "ytd-compact-video-renderer", // sidebar suggestions
    "ytd-grid-video-renderer",  // channel pages
    ".yt-lockup-view-model",    // newer "lockup" card layout
  ];

  const TITLE_SELECTORS =
    "a#video-title-link, #video-title, .yt-lockup-metadata-view-model__heading a, h3 a";

  function keywordsOf(s) {
    return (s.blockedKeywords || [])
      .map((k) => String(k).trim().toLowerCase())
      .filter(Boolean);
  }

  function unhideAll() {
    document
      .querySelectorAll("." + HIDDEN_CLASS)
      .forEach((el) => el.classList.remove(HIDDEN_CLASS));
  }

  function scanKeywords(e) {
    const words = keywordsOf(e);
    if (!words.length) {
      unhideAll(); // keywords removed — restore previously hidden items
      return;
    }
    document
      .querySelectorAll(FEED_ITEM_SELECTORS.join(","))
      .forEach((item) => {
        if (!item.isConnected) return;
        const titleEl = item.querySelector(TITLE_SELECTORS);
        const title = (titleEl ? titleEl.textContent : "").trim().toLowerCase();
        const shouldHide = !!title && words.some((w) => title.includes(w));
        item.classList.toggle(HIDDEN_CLASS, shouldHide);
      });
  }

  /* ------------------------------------------------------------------ */
  /* Autoplay — switch it off automatically on watch pages               */
  /* ------------------------------------------------------------------ */

  function fixAutoplay(e) {
    if (!e || !e.disableAutoplay) return;
    const btn = document.querySelector(
      "button.ytp-autonav-toggle-button[aria-checked='true']"
    );
    if (btn) btn.click(); // one click turns autoplay off
  }

  /* ------------------------------------------------------------------ */
  /* Home redirect — send the home page to Subscriptions                  */
  /* ------------------------------------------------------------------ */

  function handleRedirect(e) {
    if (!e || !e.homeRedirect) return;
    if (location.pathname === "/") {
      location.replace("https://www.youtube.com/feed/subscriptions");
    }
  }

  /* ------------------------------------------------------------------ */
  /* Opening delay — a calm pause before YouTube appears                  */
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
  /* Lifecycle                                                            */
  /* ------------------------------------------------------------------ */

  function reapply() {
    const e = effective(settings);
    applyCSS(e);
    if (!e) {
      unhideAll();
      return;
    }
    scanKeywords(e);
    fixAutoplay(e);
  }

  function reapplyLight() {
    const e = effective(settings);
    if (!e) return;
    scanKeywords(e);
    fixAutoplay(e);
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
    setTimeout(reapply, 100);
  });

  // React instantly to settings changes from the popup or options page.
  chrome.storage.onChanged.addListener((changes, area) => {
    if (area !== "local" || !changes.settings) return;
    settings = { ...DEFAULT_SETTINGS, ...(changes.settings.newValue || {}) };
    const e = effective(settings);
    if (!e || !e.openDelay) removeDelay();
    handleRedirect(e);
    reapply();
  });

  // Backup channel: the popup also pings tabs directly after saving, so
  // settings apply live even if a storage event was missed.
  chrome.runtime.onMessage.addListener((msg) => {
    if (msg && msg.type === "bankai-settings-updated" && msg.settings) {
      settings = { ...DEFAULT_SETTINGS, ...msg.settings };
      const e = effective(settings);
      if (!e || !e.openDelay) removeDelay();
      handleRedirect(e);
      reapply();
    }
  });

  async function init() {
    const stored = await chrome.storage.local.get("settings");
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
