# CutMint — CapCut-class rebuild (8 Dec 2026, owner's order ~22:35 PKT)

Owner's verdict on the previous build: "the screen is too big, too movable — to select a
feature the user goes to the bottom, scrolls, comes back, goes again." Order: analyse
CapCut, make it like CapCut (desktop + mobile), combine all editors, take your time.

Research (docs-research/): CAPCUT_TEARDOWN.md (source-cited layout law + 31-feature
feasibility), FLEET_INVENTORY.md (merge map + GOLD list), LAYOUT_SPEC.md (buildable shell spec).

## What shipped
- **Fixed workspace**: `.app-shell` at 100dvh is the page hero. Desktop grid: topbar /
  tool rail (Media, Text, Captions, Audio, Effects, Canvas, Auto-Edit, Export) / docked
  panel that swaps in place / stage (always visible) / selection inspector / timeline
  dock / status strip. Mobile ≤760px: stage pinned at 52dvh, timeline under it, rail
  becomes the bottom tool bar, panels+inspector are bottom sheets capped so they never
  cover the stage. Zero ad nodes inside the shell.
- **Combined editors**: ClipMint karaoke word-by-word captions (per-word PNG highlight,
  script chunker, speech cues carry word timings) + ClipMint framing maths; SoundMint's
  4 extra Kevin MacLeod loops (10 total, CC BY) + voiceover recorder; PhotoMint's
  9-parameter adjustment model + looks, mapped to FFmpeg (eq/hue/channel gains) with a
  CSS-filter preview.
- **CapCut feature set (feasible subset)**: split at playhead in the timeline toolbar,
  per-clip speed + 6 speed-curve presets (piecewise setpts, duration-normalised,
  honestly badged "applies on export" — preview cannot mirror curves), transitions,
  per-clip colour (10 looks + 9 sliders), focus-crop (focus X/Y + zoom) for crop
  presets, canvas backgrounds (black / blur / colour) with live stage mirroring,
  12 text styles with full styled PNG export, text animation (fade / slide / zoom-in),
  karaoke presets + highlight colour, +faststart exports.
- **Pre-existing bug fixed**: HEAD's browser export destructured `PRESETS[preset]` with
  uppercase keys — every caption/text PNG in a real browser export was a 0×0 canvas and
  the export crashed. System-ffmpeg proofs never exercised that path; the new journey
  proof (real browser export) caught it.

## Verification
- Unit suite 91/91 (52 baseline preserved + filters 15 + wordcaps 24).
- tools/export-proof.mjs 26/26 (adj pixels MAE 58, hero-curve 6s→5.974s, blur bars
  non-black, caption burn-in MAE 21.25, faststart moov-first).
- tools/karaoke-proof.mjs 9/9 (highlight centroid follows the spoken word).
- tools/journey-proof.mjs 44/44 — five owner journeys × (1440×900, 390×844):
  scrollY stays 0, stage visible at every step, real 1080×1920 MP4 exported in-browser
  at both viewports.
- Independent QA worker (did not build): PASS on GOLD invariants (ads.js untouched,
  Smartlink byte-identical behaviour, assName hard-null, bundle v1), layout law
  (16/16 panel opens leave stage bbox byte-identical), no fake controls (every new
  control driven in a browser), own-result spot checks with different source media.
  Its one defect — Audio "+ Music" buttons 40px tall on coarse pointers — is fixed
  (44px law applied to all coarse-pointer min-heights). One unreproduced mobile-export
  flake in its first journey run; two subsequent full runs 44/44.

## Honest deferrals
- Optical-flow smooth slow-mo, ML background removal, motion tracking/auto-reframe,
  body/AR effects, ML voice conversion: not feasible in-browser (see teardown).
- Speed curves are export-only (dual-player preview cannot mirror them) — badged in UI.
- Temperature/tint/sharpen have no CSS-filter preview equivalent — export-only, not faked.
- Custom speed-curve editor UI omitted (engine supports curvePoints; presets only in UI).
- Voiceover needs a real mic — unit-tested with denial honesty; owner-device check owed.
- Text-style stage preview approximates the styled PNG (no stroke in DOM overlay);
  export uses the full renderer.
