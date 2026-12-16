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

  // Cross-browser API: Firefox exposes a promise-based `browser` global;
  // Chrome-family browsers don't, so we fall back to `chrome`.
  const ext = typeof browser !== "undefined" ? browser : chrome;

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
    renderControls();

    fields.forEach((el) => {
      const key = el.dataset.setting;
      if (el.type === "checkbox") {
        el.checked = !!settings[key];
      } else if (el.tagName === "TEXTAREA") {
        el.value = (settings[key] || []).join(", ");
      } else {
        el.value = String(settings[key] ?? "");
      }
    });
  }

  /**
   * Lightweight refresh used after every save: updates only the master
   * switch and the disabled state. Field values are NEVER rewritten here
   * — re-rendering a textarea from the parsed list would strip the
   * trailing comma while the user is still typing.
   */
  function renderControls() {
    const paused = !!settings.paused;
    fields.forEach((el) => {
      el.disabled = paused;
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
          .split(",") // entries are comma-separated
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
   * Second delivery channel, in addition to ext.storage events:
   * ping every open tab directly. Tabs without our content script
   * simply drop the message (error swallowed via lastError).
   */
  function broadcast() {
    ext.tabs.query({}, (tabs) => {
      for (const tab of tabs) {
        ext.tabs.sendMessage(
          tab.id,
          { type: "bankai-settings-updated", settings },
          () => void ext.runtime.lastError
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
    await ext.storage.local.set({ settings });
    broadcast();
    renderControls(); // never rewrites the field the user is typing in
    showStatus("Saved \u2713");
  }

  // Debounced save while typing in textareas.
  let inputSaveTimer = null;
  function scheduleInputSave() {
    clearTimeout(inputSaveTimer);
    inputSaveTimer = setTimeout(save, 400);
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
      await ext.storage.local.set({ settings });
      broadcast();
      render();
      showStatus("Imported \u2713");
    } catch (_) {
      showStatus("Invalid settings file");
    }
  }

  /* ---------- init ---------- */

  function init() {
    ext.storage.local.get("settings").then((stored) => {
      settings = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
      render();

      master.addEventListener("change", () => {
        settings.paused = !master.checked;
        save();
      });

      fields.forEach((el) => {
        el.addEventListener("change", save);
        // Textareas: save on every keystroke too — if the popup closes
        // without a "change" event (no click-away), the text is still kept.
        if (el.tagName === "TEXTAREA") {
          el.addEventListener("input", scheduleInputSave);
        }
      });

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
        await ext.storage.local.set({ settings });
        broadcast();
        render();
        showStatus("Reset \u2713");
      });
    });
  }

  init();
})();
