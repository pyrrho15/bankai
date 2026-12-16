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

## Features (15)

### Feed & navigation
1. **Hide home feed** — blank out the "For you" videos on the home page
2. **Hide Shorts** — remove Shorts shelves, the Shorts page, and its sidebar entry
3. **Redirect home to Subscriptions** — youtube.com opens straight to your subs
4. **Hide Explore & Trending links** — gone from the left sidebar
5. **Hide notification bell** — no badge pulling you back in

### Watch page
6. **Hide comments** — remove the entire comments section
7. **Hide related videos** — remove the suggested-videos sidebar
8. **Hide end-screen suggestions** — no overlay when a video ends
9. **Hide live chat** — remove the chat panel on livestreams
10. **Disable autoplay** — "play next" is switched off automatically

### Visual noise & filtering
11. **Hide thumbnails** — remove thumbnails everywhere (works on both the old
    and new YouTube "lockup" layout)
12. **Keyword filter** — hide any video whose *title* contains a word or phrase
    you list (e.g. `mrbeast`, `reaction`), across every feed

### Focus tools
13. **Opening delay** — a calm "take a breath" pause (5/10/30 s) before
    YouTube appears
14. **Scheduled focus hours** — during set hours every day, all hiding
    features are forced on (great for work hours)
15. **One-click pause** — flip the master switch in the popup to suspend or
    resume everything instantly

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
  re-applies the keyword filter and autoplay fix as new content appears
- Settings apply **instantly** on every toggle — the popup writes to local
  storage *and* pings every open YouTube tab directly
- The **schedule** simply forces every hiding feature on during your focus hours

## Design

- **Look:** light whitish-gray canvas, grouped "settings card" layout,
  electric-violet accent with glow, rounded popup window — a modern UI with
  zero trace of YouTube's red
- **Toggles:** springy framer-motion style bounce (overshoot, squash, settle)
- **Type:** Inter — the variable font is bundled inside the extension
  (`popup/fonts/`), so it renders everywhere without a single network request

## Development

- Commits follow the conventional style: `feat:`, `fix:`, `docs:`, `chore:`, `ci:`
- CI (`.github/workflows/validate.yml`) validates the manifest and
  syntax-checks every JS file on each push / pull request
- No build step — edit the files and reload the unpacked extension in
  `chrome://extensions`

## License

MIT — see [LICENSE](LICENSE). Free for all, forever.
