/**
 * Bankai — service worker (background script).
 *
 * The ONLY job of this file is to write default settings into local
 * storage on first install. There are no network requests, no analytics,
 * and no tracking of any kind in this extension.
 */

const DEFAULT_SETTINGS = {
  // Master switch. true = the extension is fully paused.
  paused: false,

  // Feed & navigation
  hideHomeFeed: false,      // blank out "For you" videos on the home page
  hideShorts: false,        // hide Shorts shelves, the Shorts page and its menu entry
  homeRedirect: false,      // redirect the home page to your Subscriptions feed
  hideExplore: false,       // hide Explore / Trending links in the sidebar
  hideNotifications: false, // hide the notification bell and its badge

  // Watch page
  hideComments: false,      // hide the comments section
  hideRelated: false,       // hide suggested / related videos sidebar
  hideEndScreen: false,     // hide end-screen suggestion overlays
  hideLiveChat: false,      // hide live chat on streams
  disableAutoplay: false,   // switch autoplay off automatically

  // Visual noise
  hideThumbnails: false,  // hide thumbnails (old + new YouTube DOM)

  // Content filter
  blockedKeywords: [],      // titles containing any of these words are hidden

  // Focus tools
  openDelay: 0,             // seconds of pause before YouTube appears (0 = off)
  scheduleEnabled: false,   // force all hiding features on during focus hours
  scheduleStart: "09:00",
  scheduleEnd: "17:00",
};

chrome.runtime.onInstalled.addListener(async () => {
  const stored = await chrome.storage.local.get("settings");
  // Merge so new features get their defaults on extension updates,
  // while existing user preferences are never overwritten.
  const settings = { ...DEFAULT_SETTINGS, ...(stored.settings || {}) };
  await chrome.storage.local.set({ settings });
});
