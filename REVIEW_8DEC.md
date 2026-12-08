# CutMint — Deep Review + Masterpiece Build (8 Dec 2026)

Programme item #10 (fleet masterpiece programme). Base: `22efd76` (branch `master`).
Method: Phase 1 deep review (inventory + stranger walk by full code read, "your own
result" test with generated ground-truth media, competitor comparison from live-fetched
pages, static SEO/mobile/ads audit) → Phase 2 six-axis build → independent verification,
including a frame-diff proof inside the real FFmpeg.wasm engine.

---

## Phase 1 — Deep review

### Inventory (verified against code, not copy)
- Pages: editor (homepage = the tool), how-it-works/, auto-edit/, privacy/, 404.
- Editor: media bin (≤200 files, drag-drop/picker, probe, re-link by exact name+size),
  6 built-in 90s music loops (verified), My Projects (localStorage, ≤20 projects,
  autosave), project bundle export/import (edit state only, deep-equal round-trip PASS),
  dual-player stage with safe-zone guides, timeline (4 lanes, edge-trim, split, beat
  snapping), Auto-Edit (loudness/motion/silence scoring + beat detection), silence
  remover, captions (typed/SRT import/export, 3 style presets + size/colour/bg/position),
  speech captions (beta, browser speech service via mic — honestly labelled), text
  overlays, inspector (numeric trim, volume, speed, transitions), export (4 presets
  720p/1080p/1:1/9:16, ducking, caption burn-in, MP4/H.264 only).
- Copy counts checked out: 200 files, 4 shapes, 6 loops, no watermark/account/paywall
  code anywhere. Live site was byte-identical to repo HEAD on every route.

### "Your own result" test — matrix (ground-truth media: 6 colour/tone blocks; silence map)
| Test | Result |
|---|---|
| Single trim 7.0→13.0s | PASS — 6.000s out; frames = blocks 2/3 only; audio peaks 500/700 Hz exactly |
| Presets 16:9 / 1:1 / 9:16 dims | PASS — 1280×720 / 1080×1080 / 1080×1920 |
| Silence detection (real PCM) | PASS — regions {4–9, 14–17} exact; keep-ranges keep all tone blocks |
| Auto-Edit selection | PASS — no mostly-silent picks |
| Join: fade / concat durations | PASS — 7.564s (4+4−0.5) / 8.021s |
| Bundle export→import | PASS — deep-equal restore |
| Browser preview of user's file | PASS — correct block on stage at t=9 (headless Chromium) |
| **Caption burn-in, no music** | **FAIL (release-blocking, Defect 1)** |
| **Caption burn-in, with music (browser engine)** | **FAIL (release-blocking, Defect 2)** |
| Dip-to-black duration truth | FAIL (moderate, Defect 3) |

### The three engine defects
1. **`ffargs.js finalPassArgs()` — `-map [0:a]` crash.** With no music bed, the audio
   label was emitted as a `-map` target although no filtergraph produces it. FFmpeg
   aborts ("Output with label '0:a' does not exist"). **Every caption/text export
   without a music track crashed in the browser.** The unit tests always included
   music, so it was never caught. (A mirror bug existed on the video side for
   music-only exports: `-map [0:v]`.)
2. **`export.js` + `ffwrap.js probeFilters()` — silent caption loss (the ClipMint
   pattern, verbatim).** The pinned @ffmpeg/core 0.12.10 reports a `subtitles`
   filter, so the ASS/libass path was chosen — but the wasm libass has **no font
   provider** and draws zero pixels. Exports with music "succeeded" and the
   downloaded MP4 contained **no captions at all** (frame-diff MAE 0.00 vs
   uncaptioned). The working PNG-overlay fallback was never selected. Style
   rendering itself (core.js `toAss`/presets) was proven correct in system ffmpeg
   for all 3 styles — the failure was purely in delivery-path selection.
3. **`core.js transitionOverlap()` vs `ffargs.js joinArgs()`** disagreed on
   dip-to-black: timeline predicted no overlap (8.0s), exporter overlapped
   (7.5s/7.564s probed) — preview duration and post-dip caption timing lied.

### Stranger-walk findings (all fixed in Phase 2 unless listed as deferred)
Auto-Edit silently destroyed hand-built edits (no confirm/undo, autosave made it
instant); preview framing ≠ export framing for 1:1/9:16 (contain vs centre-crop);
autosave claimed "saved" while localStorage errors were swallowed; silence remover
reported analysis failures as "no silence found"; corrupt files entered the bin
silently; Play/Delete felt dead with empty timeline/no selection; image left-edge
trim handle rendered but inert; SRT export gave no feedback; speech-caption errors
other than mic-permission vanished; bundle import had a silent branch; caption
preset select could render blank; Auto-Edit's ducking choice never reached the
export checkbox; beat-grid offset existed in the maths but had no UI; export
filename wasn't forced to .mp4; PNG caption path silently truncated at 200 cues.

### Copy vs code contradictions (fixed)
- **Privacy page was factually wrong**: it claimed the editor includes "no analytics
  or advertising trackers" — the editor loads GA4 and carries Adsterra slots.
- how-it-works claimed the silence remover has a per-file progress list + cancel
  (it has neither); auto-edit guide claimed "no single clip can dominate" (the 40%
  cap relaxes in pass 2); the 20-project cap was disclosed nowhere; README claimed
  "No GA/Adsterra tags yet" (both live) and omitted 5 modules.

### Competitor comparison (fetched live, 8 Dec 2026)
Kapwing ($16/mo; free = watermark, 720p, ≤4 min), VEED ($12.25/mo; free = watermark,
720p, 10 min), Clideo ($9/mo; free = watermark, 500 MB, cloud upload), Canva
(account mandatory, cloud, Beat Sync auto-sync is Pro-only), Adobe Express
($9.99/mo, cloud), 123apps (€6/mo; free = 5 files/day, 500 MB, uploads to server),
and the true local peers (ClipSDK, ReelSDK, Neatkit — single-range trimmers only,
no timeline/captions/silence/presets).
**CutMint's unbeaten combination:** local no-upload processing + multi-clip timeline
+ auto-edit + captions + beat cuts + project persistence, with no watermark, no
account, no export caps. **Ranked gaps:** (1) speech-to-text auto-captions
(VEED/Kapwing), (2) filler-word/transcript editing (VEED), (3) 4K export (paid
tiers), (4) templates/stock/brand kits, (5) cloud collaboration, (6) instant
stream-copy trim mode (local peers), (7) import-from-URL, (8) huge-file handling,
(9) direct social publishing, (10) voice clean-up audio tools.

### SEO / mobile / ads audit headlines
All 4 meta descriptions were 187–224 chars (SERP truncation); homepage title 76
chars; subpages had **zero** Twitter tags and no og:type/og:site_name; homepage
JSON-LD declared the app twice (WebApplication + SoftwareApplication). Mobile:
**every editor input rendered at 13px** (iOS focus zoom), trim handles were **9px
wide**, range inputs had **no thumb styling at all**, timeline blocks 22–32px,
most small buttons 26–42px, no landscape stage cap. Ads: **no slot reserved any
height** (≈113px shift on the editor page when the leader filled); no
max-width/overflow guard. Motion: 3 transitions, no shared easing token, progress
bars animated `width`.

### Ads reality check
Smartlink trigger **verified as settled**: fires once per tab session, only after a
genuine completed MP4 export's download has started (`a.click()` first, then
`window.open` in try/catch) — download never blocked or delayed. A static footer
"Sponsored" link (user-clicked) also exists on all pages. No popunder/social bar/
floating unit exists anywhere. **Open item (not fixable from code):** `ads.js`
configures the *same* Adsterra key for the 728×90, the 300×250 and the Native
unit — three placements cannot be distinguished in code from one key; which unit
the key truly belongs to can only be confirmed in the Adsterra dashboard
(site 6255138). Keys were left byte-identical (settled formats unchanged).

---

## Phase 2 — Six-axis build

**Working (engine):** finalPassArgs now maps a bracketed label only when a filter
actually produces it (`-map 0:a` / `0:v` otherwise) — both crash branches fixed,
with a generic arg-validator test. Browser export **always uses PNG-overlay
captions/text** (libass branch removed from the export path, with the reason
documented in code); ASS remains only in the system-ffmpeg tooling. transitionOverlap
now counts 'black' like 'fade', so timeline, preview and export durations agree.
>200-caption exports now warn in the final status; export filenames are forced to
.mp4. Tests: **46 → 52, all passing** (5 new ffargs tests incl. the label validator,
1 new transition test, 1 corrected). `tools/export-proof.mjs` still **12/12**.

**Independent wasm verification (headless Chromium, repo's own ffwrap + builders):**
- No-music + captions: `-map [ov0] -map 0:a`, completes, caption-region MAE **6.31**,
  9.49% px changed (was: hard crash).
- Music + captions (PNG): `-map [ov0] -map [aout]`, completes, MAE **6.31**,
  9.49% px changed (was: MAE 0.00 — silent empty captions).
- No-music + text overlay: completes; top-region MAE 3.37, bottom control 0.000.

**Working (app/UI):** Auto-Edit confirms before replacing a non-empty timeline;
autosave failure is surfaced in My Projects ("Couldn't save on this device…")
instead of a false "Auto-saved"; silence remover distinguishes analysis failure
from no-silence and counts skipped images; unreadable files are badged ⚠ in the
bin; Play/Delete give status hints when they can't act; image blocks no longer
render the inert left trim handle; SRT export reports success/empty; speech
captions surface every recogniser error; bundle import always reports its
outcome; caption preset defaults to 'classic' instead of blank; the duck-music
checkbox and state are two-way synced; **beat-grid offset gained its missing UI**
(#beatOffset, wired to the existing snap maths); stage preview now sets
`data-fit` per preset so **square/shorts previews show the true centre-crop**.

**Interface:** the hero already opens with the working editor (the tool is the
homepage); this pass makes the stage *truthful* — "what you frame is what you
export" — with the shape label now stating the framing in words ("centre-cropped
to fill" / "letterboxed, full frame kept") alongside the existing safe-zone guides.

**Animation:** one motion system — `--ease: cubic-bezier(.2,.7,.2,1)` token on all
transitions; progress bars moved from `width` to `transform: scaleX()`; no
transition anywhere animates a layout property; the existing reduced-motion kill
rule covers everything.

**Mobile (release-blocking section):** all inputs/selects/textareas now 16px
(iOS zoom gone); `@media (pointer:coarse)` — buttons ≥44px min-height, bin/project/
library buttons ≥40px, caption rows 44px, checkbox rows 40px with 20px boxes,
colour inputs ≥40px; range inputs got a real design — 28px brand-mint thumbs,
6px tracks, ≥32px tall; trim handles widened from 9px to a 24px hit area with a
slim visible bar; ruler 20→28px; timeline lanes raised (video/audio blocks 38px,
caption/text 32px); landscape phones (≤520px height) cap the stage at 132vh wide
(≈74vh tall); ad slots gained `max-width:100%; overflow:hidden`.

**SEO:** titles 50/60/56/54 chars; descriptions rewritten to 145–151 chars;
Twitter cards completed on all pages; og:type/og:site_name and og:image
dimensions/type/alt added everywhere; duplicate WebApplication JSON-LD removed
(all remaining blocks parse); closing H2 no longer duplicates the H1; sitemap/
robots/canonicals were already exact.

**Ads best places:** formats and keys byte-unchanged; placements unchanged in
position (leader above the editor on desktop only, bottom after content) but now
CLS-safe — page-top reserves 118px (>760px only, so no mobile gap), page-bottom
reserves 296px, both guarded against overflow; **the 404 page no longer carries
ad slots** (footer Sponsored link kept, as on all pages). Smartlink pattern
verified untouched in the diff.

## Honest deferrals
- **Adsterra single-key question** (above): needs the owner's dashboard check;
  not fixable from code and no key was invented.
- **Local speech-to-text captions** (competitor gap #1) and an **Instant
  stream-copy cut mode** (gap #6): both are engine programmes, logged from the
  competitor review — not faked here. 4K export, templates/stock, collaboration
  and social publishing are ecosystem features outside this product's local,
  no-account design.
- **Auto-Edit cancel granularity:** cancel is honoured between files and during
  motion sampling, but a single file's FFmpeg audio extraction runs to
  completion — on very long clips Cancel can feel slow to bite.
- **Missing-file clips** still preview as a black stage (the restore/relink
  status explains it; an on-stage "file missing" slate is future work).
- **Degraded analysis** (a clip whose audio can't be extracted) still scores
  neutrally without a dedicated user notice outside the Auto-Edit modal.
- Mobile verification is CSS-arithmetic + code-level (no layout engine in the
  build VM); the rendered-device pass remains owner-browser-owed, as with the
  sibling sites in this programme.
