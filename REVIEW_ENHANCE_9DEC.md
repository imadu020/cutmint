# CutMint — Enhance Review (9 Dec 2026, queue 72)

Owner's order: *more features, more easy, excellent SEO/keywords/Google ranking.* Studio standard; the 10b fixed-shell / no-scroll law is absolute. Ads untouched (four placements verified correctly keyed earlier the same day).

Method: whole-app audit (independent feature inventory with file:line evidence, `~/workspace/cutmint-review/FEATURE_AUDIT.md`), live SEO audit + keyword programme (`~/workspace/cutmint-review/SEO_AUDIT.md`), then build, then proofs. Everything below is measured, not asserted.

## 1. What the audit found (baseline)

- Transitions: only **fade + dip-to-black**. Colour: **temperature/tint/sharpen were export-only and undisclosed** — three sliders silently did nothing in the preview. Speed: 6 discrete values, **curves export-only with a badge**, `custom` curve points existed in the engine with **no UI at all**. No reverse.
- Inspector missing: duplicate, flip/mirror, freeze frame, extract audio, clip opacity (n/a), fades.
- Audio: **no volume fades anywhere**, no extract-audio feature.
- Timeline: **no undo/redo at all** (autosave persisted mistakes in 400 ms), keyboard = Space + Delete only.
- **No image overlays / PIP** — an image could never sit on top of a playing video. No templates — cold empty start. Export shapes: 4 (no 4:5 / 3:4). Default shape 16:9 with the shape control in Canvas, so a portrait-first Shorts user got a letterboxed first export.
- SEO: 4 pages total, no FAQ/HowTo schema anywhere, guides 480–605 words, sitemap 4 URLs with no `lastmod`, "TikTok"/"Reels" mentioned **0 times** on the homepage.

## 2. Stranger walk (first-time user: import a clip → export a finished Short)

Minimum path, counted in user actions (the journey proof performs exactly this walk at desktop + mobile widths, scrollY ≡ 0 throughout):

| | Before | After |
|---|---|---|
| Actions to first export | 4 (drop file → + Timeline → Export → Export MP4) + ~32 MB engine load on first export | 4 — same skeleton, but nothing to fix afterwards |
| Portrait clip → shape | 16:9 default; user must discover Canvas, change shape, likely re-export | Portrait detected on import → **Shorts 9:16 set automatically**, with a status note |
| Starting from a template | impossible (no templates) | 1 tap (Shorts starter / beat montage / photo slideshow) |
| Mistake recovery | none — no undo; autosave kept the mistake | Undo/redo (toolbar + Ctrl+Z / Ctrl+Shift+Z), burst-granularity |
| Silent controls | temp/tint/sharpen sliders moved and changed nothing visible | all three preview exactly (see §3) |

## 3. Own-result test — preview vs export, per feature (failures are release-blocking)

Proofs: `tools/export-proof.mjs` (system FFmpeg renders the app's own argument arrays; pixels probed) — **41/41**; `tools/journey-proof.mjs` (real app, headless Chromium, desktop + mobile) — see §6; unit tests **113/113**.

| Feature | Preview | Export | Verdict |
|---|---|---|---|
| Speed curve (hero) | element time **2.087539** at local 1.0s vs `curveSourceAt` **2.0875391** (linear would be 1.5); playbackRate = `curveRateAt` exactly | palette-clip proof: export frame at τ = source frame at `curveSourceAt(τ)`, **5/5 samples** | ✅ identical map both sides; badge deleted |
| Temperature / tint | SVG `feColorMatrix` with the **exact** `tempTintGains` diagonal the export feeds `colorchannelmixer` | same gains | ✅ same numbers, not an approximation |
| Sharpen | SVG `feConvolveMatrix`, PhotoMint's own 3×3 kernel (k = sharpen/100, sums to 1) | `unsharp 5:5` (closest stock equivalent — siblings, disclosed in code) | ✅ |
| Wipe transitions | clip-path inset on the incoming layer; direction follows xfade ground truth (wipeleft reveals from the **right** — measured on the real render, preview aligned to it) | xfade wipeleft pixel-probed mid-transition: right = incoming, left = outgoing | ✅ |
| 16 transitions | all preview live (pixelize previews as a fade — no CSS equivalent; disclosed in code + review) | circleopen/slideleft/pixelize/white/dissolve + all 16 unit-checked for real xfade names | ✅ |
| Flip H | stage transform `scaleX(-1)` verified in-app | black half moves left in the render (pixel-probed) | ✅ |
| Clip fades | front-layer opacity follows the same windows | frame at fade-in start ≈ black (R=21), mid full (R=223), fade-out end ≈ black | ✅ |
| Reverse | correct frames by seeking (an element cannot play backwards — stated in the inspector) | red→blue clip renders blue→red (pixel-probed) | ✅ export full; preview honest |
| Image overlay | drag on stage; geometry = scale × frame width, x/y = free-space fractions | **same formula** in export.js; white bar probed visible inside its window, gone after | ✅ |
| Music fades + loudnorm | (export-side features) | final pass renders with `afade` + `loudnorm I=-14` (unit + render smoke) | ✅ |
| 4:5 preset | stage shape + crop fit + feed safe-zone | renders **1080×1350** (ffprobe) | ✅ |
| Captions / text / looks / Auto-Edit | unchanged from 10b | unchanged proofs still green | ✅ |

**Preview architecture fix worth naming:** the transition preview could never fire under the old front=clip-under-playhead model (the overlap window belongs to the *incoming* clip's start in `clipStarts()` maths, so the check `remain < d` on the outgoing clip was unreachable). `preview.js` now swaps roles inside the window — front = outgoing, back = incoming, k = local/d — and J6 verifies a live wipe in the real app.

## 4. Competitor gap table (CapCut web/mobile, Clipchamp, VEED, Kapwing, Canva)

| Expected feature | Status |
|---|---|
| Transitions library | **Built** — 2 → 16 real xfade transitions, live preview |
| Speed ramps / curves | **Built** — presets + draw-your-own custom curve editor; live preview (was export-only) |
| Reverse | **Built** — clips ≤ 20 s, audio included, honest preview note |
| Colour temperature/tint/sharpen in preview | **Built** — exact-gain SVG filter |
| Clip fades, music fades | **Built** |
| Duplicate, flip/mirror, freeze frame, extract audio | **Built** |
| Undo/redo | **Built** (did not exist) |
| Image overlays / PIP stills | **Built** — overlay lane, stage drag, inspector size/opacity |
| Templates / one-tap starts | **Built** — Shorts starter, beat montage, photo slideshow |
| Aspect presets | **Built** — +4:5 (1080×1350), +3:4 (1080×1440) |
| Loudness normalisation | **Built** — −14 LUFS toggle |
| Wider speed range | **Built** — 0.25–4× presets + custom 0.1–8× |
| Font choice for text | Deferred — single-font honesty kept (12 styles carry the variety); a font pipeline is a licensing + wasm-weight project, not a toggle |
| Video-over-video PIP | Deferred — image overlays shipped; a second live video layer needs preview compositing + a second decode pipeline in the final pass. Named, not faked |
| Keyframe animation | Deferred — properties are static per clip by design; text/caption animation presets cover the common Shorts cases |
| Stickers/emoji packs | Deferred — user images cover logos/stickers via overlays; no borrowed sticker packs (licensing) |
| Cloud AI (auto-captions from file, background removal) | Named, not faked — impossible honestly on-device today; speech captions stay labelled beta mic-listen |
| GIF/WebM/audio-only export, >1080p, bitrate control | Deferred — MP4/H.264 is the platform currency; quality is CRF 20 fixed and disclosed in code |

## 5. SEO (Phase 3)

- **Homepage retitled** to `CutMint — Free Online Video Editor, No Watermark` (48c, the audit's recommendation); TikTok/Reels named in the workflow copy; visible FAQ + `FAQPage` schema; `SoftwareApplication` enriched with `featureList`; a "Start from your job" guides block now sits **above** the fleet block.
- **9 new pages** (4 → 13 indexable): `/capcut-alternative/`, `/youtube-shorts-editor/`, `/tiktok-video-editor/`, `/add-captions-to-video/`, `/no-watermark-video-editor/`, `/best-free-online-video-editors/`, `/how-to-make-a-highlight-reel/`, `/video-transitions/`, `/reverse-video-online/` (reverse shipped this build, unlocking the audit's Cluster-I page). Each: intent title ≤60c, unique meta, FAQ block + `FAQPage` schema, `HowTo` where steps exist, BreadcrumbList, keyword-anchor internal links, editor deep-links (`/#preset=shorts`, `/#tool=captions` — the app now honours hash deep links for preset + panel).
- **`/auto-edit/` expanded** (~480 → ~1,050 words) with the "auto edit video online" head terms + HowTo/FAQ schema; **`/how-it-works/`** gained HowTo + FAQ schema.
- **Sitemap:** 13 URLs, real `<lastmod>` on all. **IndexNow:** all 13 submitted. **`_headers`:** assets get `max-age=3600` (deliberately *not* immutable — asset URLs are not fingerprinted; the audit's immutable suggestion would strand users on stale code).
- No `aggregateRating` (no real ratings — fabrication risk), no `VideoObject` (no hosted demo video exists). Competitor prices/policies quoted from the 9 Dec SERP audit and dated on the page.

## 6. Verification

- Unit tests: **113/113** (91 baseline preserved + 22 new: transitions set/overlap/join, curve map = export expansion at slice boundaries, SVG parts, fades/flips/reverse args, overlays, loudnorm, presets, undo/redo, overlay normalisation).
- Export proof: **41/41** pixel-level checks (see §3).
- Journey proof: 10 journeys × desktop + mobile, every step scrollY = 0, no h-overflow, stage visible — final counts in the commit message / report.
- Live: full journey re-verified at https://cutmint.pages.dev after deploy.
