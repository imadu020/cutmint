# CutMint

Free client-side browser video editor with Auto-Edit. Static site for
Cloudflare Pages (canonical https://cutmint.pages.dev). No server, no
uploads — all processing happens on the user's device.

## Layout
- `index.html` — the editor app (the tool is the homepage)
- `how-it-works/`, `auto-edit/`, `privacy/` — guide pages
- `assets/js/core.js` — pure logic (loudness/silence, beats, segment
  scoring + edit selection, SRT/ASS, silence-removal ranges, transitions)
- `assets/js/ffargs.js` — pure FFmpeg argument builders (segments, join
  with xfade, final pass with ducking + caption burn-in)
- `assets/js/ffwrap.js` — lazy FFmpeg.wasm loader (pinned jsDelivr CDN)
- `assets/js/analysis.js` — per-file loudness/silence/motion/beat analysis
- `assets/js/preview.js` — dual-player preview with live transitions
- `assets/js/timeline.js`, `bin.js`, `captions.js`, `autoedit.js`,
  `export.js`, `app.js` — UI + orchestration
- `assets/js/state.js` — project state + autosave (edit state and file
  metadata only; media files live in memory and are never persisted)
- `assets/js/projects.js` — saved-projects store logic (pure, no DOM;
  up to 20 projects in browser storage on this device)
- `assets/js/bundle.js` — project bundle export/import (.json edit state
  only, never media files; re-linking requires an exact name + size match)
- `assets/js/beatgrid.js` — beat-grid logic (pure, no DOM; BPM/tap tempo,
  snapping only when the grid is switched on)
- `assets/js/ads.js` — Adsterra ad loader (page-top / page-bottom slots)
- `assets/music/` — Kevin MacLeod CC BY loops (see LICENCES.md)

## Tests
- `npm test` — Node unit tests for the pure logic + argument builders.
- `node tools/export-proof.mjs` — end-to-end render proof: generates test
  media, builds an edit with the same selection logic, renders it with the
  exact argument arrays the browser passes to FFmpeg.wasm (executed here by
  the system ffmpeg), and verifies the output with ffprobe.

## Notes
- IndexNow key: `5ff7945d86b564226074a07fbfc12ff5` (file in repo root).
- GA4 (`G-6K6K2BD7PW`) and Adsterra (via `assets/js/ads.js`) are live on
  all pages. The Adsterra Smartlink fires once per session on MP4 export,
  after the download has started (download-first).

## Live site & guides
- Editor: https://cutmint.pages.dev/
- Change video aspect ratio (crop vs pad + crop-loss checker): https://cutmint.pages.dev/change-video-aspect-ratio/
- Remove silence from a video: https://cutmint.pages.dev/remove-silence-from-video/
- Free CapCut alternative: https://cutmint.pages.dev/capcut-alternative/
- Best free online video editors: https://cutmint.pages.dev/best-free-online-video-editors/
