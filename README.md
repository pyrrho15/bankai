# Bankai

**Your YouTube, on your terms.**

A free, open, transparent browser extension that turns YouTube into a calm,
intentional space. Hide the home feed, Shorts, comments, and other attention
traps — with **zero tracking and no data collection**.

![Bankai](icons/icon128.png)

---

## Why Bankai exists

YouTube's interface is engineered to keep you scrolling: the "For you" feed,
Shorts shelves, autoplay, endless suggestions. Bankai lets you switch all of
that off, so you watch what you came for and leave.

It is **free for everyone, forever**. No accounts, no subscriptions, no AI
paywalls, no upsells.

## Features (23)

### Feed & navigation
1. **Hide home feed** — blank out the "For you" videos on the home page
2. **Hide Shorts** — remove Shorts shelves, the Shorts page, and its sidebar entry
3. **Redirect home to Subscriptions** — youtube.com opens straight to your subs
4. **Hide Explore & Trending links** — gone from the left sidebar
5. **Hide notification bell** — no badge pulling you back in
6. **Hide feed promotions** — YouTube Premium banners, in-feed ads, promoted slots
7. **Hide search junk** — "People also watched" shelves and Shorts in search results

### Watch page & player
8. **Hide comments** — remove the entire comments section
9. **Hide related videos** — remove the suggested-videos sidebar
10. **Hide end-screen suggestions** — no overlay when a video ends
11. **Hide live chat** — remove the chat panel on livestreams
12. **Disable autoplay** — "play next" is switched off automatically
13. **Force theater mode** — watch pages open with the big player
14. **Default playback speed** — 1× to 2×, applied to every video

### Visual noise
15. **Hide thumbnails** — remove thumbnails everywhere (works on both the old
    and new YouTube "lockup" layout)
16. **Stop hover previews** — no auto-playing preview when hovering a thumbnail

### Content filters
17. **Keyword filter** — hide any video whose *title* contains a word or phrase
    you list (e.g. `mrbeast`, `reaction`), across every feed
18. **Channel filter** — hide all videos from channels you list, by name
19. **Duration filter** — hide videos shorter than N minutes (kills Shorts-style
    content) and/or longer than N minutes

### Focus tools
20. **Opening delay** — a calm "take a breath" pause (5/10/30 s) before
    YouTube appears
21. **Scheduled focus hours** — during set hours every day, all hiding
    features are forced on (great for work hours)
22. **One-click pause** — flip the master switch in the popup to suspend or
    resume everything instantly

### Backup
23. **Export / import settings** — save your whole configuration as a JSON
    file and restore it anywhere

## Privacy — the short version

**Bankai collects nothing. Full stop.**

- Settings live in `chrome.storage.local` — on your device only, never synced to a server
- The extension makes **no network requests of its own** (the bundled Inter
  font file is shipped inside the extension)
- No analytics, no telemetry, no accounts, no third-party code
- Only two permissions: `storage` (your toggles) and access to `youtube.com` (to apply them)
- Every line is plain, readable JavaScript — audit it yourself

## Tech stack

Deliberately boring and 100% auditable:

| Piece | Choice | Why |
|---|---|---|
| Platform | Chrome Extension **Manifest V3** | current standard, works in Chrome/Edge/Brave/Opera |
| Language | **Vanilla JavaScript, HTML, CSS** | no build step, no bundler, no npm dependencies, no supply-chain risk |
| Storage | `chrome.storage.local` | settings stay on your machine |

There is nothing to install and nothing to compile — the folder *is* the
extension.

## Install (Load unpacked)

1. Open Chrome and go to `chrome://extensions`
2. Turn on **Developer mode** (top-right toggle)
3. Click **Load unpacked** and select this `bankai` folder
4. Open youtube.com and click the Bankai icon — every setting lives right
   there in the popup (scrollable), with toggle switches and a master
   pause button at the top

## Project structure

```
bankai/
├── manifest.json          # extension definition (MV3)
├── background.js          # service worker — writes default settings, nothing else
├── content/
│   └── content.js         # all the logic: CSS hides, keyword filter,
│                          # autoplay, redirect, delay, schedule
├── popup/
│   ├── popup.html/.css    # the single scrollable settings panel (toggle switches)
│   ├── popup.js           # binds every setting to local storage, saves instantly
│   └── fonts/             # Inter variable font, bundled locally
├── icons/                 # 16/48/128 px icons
├── LICENSE                 # MIT — free for all
└── README.md
```

## How it works (short version)

- A **content script** runs at `document_start` on `youtube.com`
- Your toggles are compiled into **CSS rules** injected into the page — e.g.
  hiding the home grid (`ytd-browse[page-subtype="home"] ytd-rich-grid-renderer`)
- YouTube is a single-page app that renders lazily, so a **`MutationObserver`**
  re-applies the filters and player settings as new content appears
- Settings apply **instantly** on every toggle — the popup writes to local
  storage, pings every open YouTube tab directly, and the tab re-syncs
  settings whenever it becomes visible (background tabs can miss events)
- The **schedule** simply forces every hiding feature on during your focus hours

## Design

- **Look:** sand-and-sea palette — light sand canvas with lighter sand
  cards, the deep sand (`#D9BFA7`) reserved for buttons and toggle knobs,
  sea-blue accent (`#3B8A97`) with glow, rounded popup window — a warm UI
  with zero trace of YouTube's red
- **Toggles:** springy framer-motion style bounce (overshoot, squash, settle)
- **Type:** Inter — the variable font is bundled inside the extension
  (`popup/fonts/`), so it renders everywhere without a single network request

## Development

- Commits follow the conventional style: `feat:`, `fix:`, `docs:`, `chore:`, `ci:`
- No build step — edit the files and reload the unpacked extension in
  `chrome://extensions`

## Privacy

**Bankai collects nothing. Full stop.**

- No analytics, telemetry, or usage tracking of any kind
- No accounts, no sign-ins, no third-party services
- All settings are stored **only in your browser's local extension storage**
  and never leave your device
- The extension makes **no network requests**; the Inter font file is
  bundled inside the package
- Permissions requested — `storage` (saving your toggles) and
  `*://*.youtube.com/*` (applying your settings to YouTube pages). Nothing
  more.

There is no data to export, delete, or sell — because there is no data.
Questions or concerns? Open an issue at the repository.

## License

MIT — see [LICENSE](LICENSE). Free for all, forever.
