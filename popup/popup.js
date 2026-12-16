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
    hidePromotions: false,
    hideSearchJunk: false,

    hideComments: false,
    hideRelated: false,
    hideEndScreen: false,
    hideLiveChat: false,
    disableAutoplay: false,

    forceTheater: false,
    defaultSpeed: 0,

    hideThumbnails: false,
    hideHoverPreviews: false,

    blockedKeywords: [],
    blockedChannels: [],
    hideShorterThan: 0,
    hideLongerThan: 0,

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

  /* ---------- export / import ---------- */

  function exportSettings() {
    const blob = new Blob([JSON.stringify(settings, null, 2)], {
      type: "application/json",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "bankai-settings.json";
    document.body.appendChild(a);
    a.click();
    a.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  }

  async function importSettings(file) {
    try {
      const text = await file.text();
      const imported = JSON.parse(text);
      if (typeof imported !== "object" || imported === null || Array.isArray(imported)) {
        throw new Error("not a settings object");
      }
      settings = { ...DEFAULT_SETTINGS, ...imported };
      await chrome.storage.local.set({ settings });
      broadcast();
      render();
      showStatus("Imported \u2713");
    } catch (_) {
      showStatus("Invalid settings file");
    }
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

      document.getElementById("export").addEventListener("click", exportSettings);

      const fileInput = document.getElementById("import-file");
      document.getElementById("import").addEventListener("click", () => {
        fileInput.click();
      });
      fileInput.addEventListener("change", () => {
        if (fileInput.files && fileInput.files[0]) {
          importSettings(fileInput.files[0]);
        }
        fileInput.value = ""; // allow re-selecting the same file
      });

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
