/**
 * Bankai — popup logic.
 *
 * Every setting lives in this one panel. The master switch at the top
 * pauses/resumes the whole extension; each toggle below flips a single
 * feature. On save we write to local storage AND ping every YouTube tab
 * directly, so changes apply instantly — no page refresh needed.
 */

(() => {
  "use strict";

  // Keep in sync with background.js defaults.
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

  const master = document.getElementById("master");
  const fields = Array.from(document.querySelectorAll("[data-setting]"));
  const statusEl = document.getElementById("status");

  /* ---------- rendering ---------- */

  function render() {
    master.checked = !settings.paused;

    fields.forEach((el) => {
      const key = el.dataset.setting;
      if (el.type === "checkbox") {
        el.checked = !!settings[key];
        el.disabled = !!settings.paused; // inert while paused
      } else if (el.tagName === "TEXTAREA") {
        el.value = (settings[key] || []).join("\n");
        el.disabled = !!settings.paused;
      } else {
        el.value = String(settings[key] ?? "");
        el.disabled = !!settings.paused;
      }
    });
  }

  /* ---------- reading & saving ---------- */

  function readFields() {
    fields.forEach((el) => {
      const key = el.dataset.setting;
      if (el.type === "checkbox") {
        settings[key] = el.checked;
      } else if (el.tagName === "TEXTAREA") {
        settings[key] = el.value
          .split("\n")
          .map((s) => s.trim())
          .filter(Boolean);
      } else if (el.tagName === "SELECT") {
        const n = Number(el.value);
        settings[key] = el.value !== "" && !isNaN(n) ? n : el.value;
      } else {
        settings[key] = el.value;
      }
    });
  }

  /**
   * Second delivery channel, in addition to chrome.storage events:
   * ping every open tab directly. Tabs without our content script
   * simply drop the message (error swallowed via lastError).
   */
  function broadcast() {
    chrome.tabs.query({}, (tabs) => {
      for (const tab of tabs) {
        chrome.tabs.sendMessage(
          tab.id,
          { type: "bankai-settings-updated", settings },
          () => void chrome.runtime.lastError
        );
      }
    });
  }

  let statusTimer = null;
  function showStatus(text) {
    statusEl.textContent = text;
    clearTimeout(statusTimer);
    statusTimer = setTimeout(() => (statusEl.textContent = ""), 1500);
  }

  async function save() {
    readFields();
    await chrome.storage.local.set({ settings });
    broadcast();
    render();
    showStatus("Saved \u2713");
  }

  /* ---------- init ---------- */

  function init() {
    chrome.storage.local.get("settings").then((stored) => {
      settings = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
      render();

      master.addEventListener("change", () => {
        settings.paused = !master.checked;
        save();
      });

      fields.forEach((el) => el.addEventListener("change", save));

      document.getElementById("reset").addEventListener("click", async () => {
        settings = { ...DEFAULT_SETTINGS };
        await chrome.storage.local.set({ settings });
        broadcast();
        render();
        showStatus("Reset \u2713");
      });
    });
  }

  init();
})();
