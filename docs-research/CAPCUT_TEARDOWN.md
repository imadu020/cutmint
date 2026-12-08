# CAPCUT TEARDOWN — for the CutMint CapCut-class rebuild

> Research date: 8 Dec 2026. Web-grounded only. Every layout/feature claim below is tied to a fetched source (URL inline). Where no source publishes an exact number (e.g. panel pixel widths, mobile sheet height in %), that is stated explicitly — do not invent it in the rebuild.
> Primary frame-capture source for desktop: a 101-frame / 193-screenshot knowledge base of CapCut Desktop Pro (Mac) — KF-01 UI map and KF-08 animations/speed. Treat its tab lists as observed, version-specific, not eternal.

**Source key (short names used inline):**
- [KF-01] https://github.com/tashisleepy/capcut-ai-director/blob/HEAD/knowledge-base/KF-01-core-ui-navigation.md
- [KF-08] https://github.com/tashisleepy/capcut-ai-director/blob/HEAD/knowledge-base/KF-08-animations-complete.md
- [Movavi] https://www.movavi.com/adv/capcut-for-pc.html
- [ScientificDev] https://www.scientificdev.net/courses/capcut-from-basics-to-professional/capcut-interface-and-project-settings/
- [Filmora-Timeline] https://filmora.wondershare.com/advanced-video-editing/capcut-timeline.html
- [Primal] https://primalvideo.com/guides/capcut-for-pc-mac-tutorial/
- [CreatorsCollege] https://www.creatorscollege.in/blog/capcut-interface-explained
- [Hollyland] https://store.hollyland.com/apps/arenza/blogs/creator-hub/use-capcut
- [Hooked] https://www.hooked.so/guides/how-to-use-capcut
- [Motricia-Web] https://motricialy.com/video/capcut-online/
- [Toolkit-Web] https://professionalstoolkit.com/articles/capcut-online
- [CapCut-Guide] https://www.capcut.com/resource/capcut-video-editor-guide
- [CapCut-BG] https://www.capcut.com/tools/video-background-remover
- [CapCut-Green] https://www.capcut.com/resource/how-to-use-green-screen-on-capcut
- [CapCut-KF] https://www.capcut.com/resource/how-to-add-keyframes-in-capcut
- [CapCut-KF-Tool] https://www.capcut.com/tools/keyframe-animation
- [Technobezz-KF] https://www.technobezz.com/how-to-add-keyframes-in-capcut-pc
- [CapCut-Extract] https://www.capcut.com/resource/extract-audio-from-video-online
- [CapCut-AudioEx] https://www.capcut.com/resource/audio-extractor-from-mp4
- [Ducking] https://capcutguide.com/capcut-audio-mixing/
- [Export-Lilach] https://www.lilachbullock.com/how-to-export-capcut-video/
- [Export-iTech] http://itechguides.com/step-by-step-tutorial-to-get-the-highest-video-quality-in-capcut/
- [Velocity] https://ccapcutapk.com/capcut-velocity-edit/ and https://editatease.com/blogs/how-to-do-velocity-edit-in-capcut
- [Sheetly] https://sheetly.org/cheatsheets/capcut
- [IMH-Stats] https://influencermarketinghub.com/capcut-statistics/
- [Magnet] https://trendsmask.com/how-to-auto-cut-dead-space-capcut-9026292.html

---

## 1. DESKTOP editor layout — CapCut Desktop app + CapCut Web editor

### 1.1 The law: four regions + two permanent bars, nothing else

Every desktop/web walkthrough converges on the same four-region layout. This is the rebuild's non-negotiable skeleton:

```
┌────────────────────────────────────────────────────────────────┐
│ TOP BAR: logo/menu · project name · [ EXPORT ] (top-right)     │
├──────────┬──────────────────────────────┬──────────────────────┤
│ LEFT     │ CENTRE STAGE / PLAYER        │ RIGHT                │
│ PANEL    │ frame at playhead            │ PROPERTIES /         │
│ (assets/ │ + transport + timecode       │ INSPECTOR            │
│  tools)  │ + ratio selector + fullscreen│ (selected thing only)│
├──────────┴──────────────────────────────┴──────────────────────┤
│ TIMELINE TOOLBAR (split/delete/crop/freeze/magnet/zoom…)       │
│ TIMELINE (full width, bottom): ruler + playhead + tracks       │
└────────────────────────────────────────────────────────────────┘
```

- "CapCut desktop has four main areas… Media panel (top left)… Player/preview (top centre)… Inspector/properties panel (top right)… Timeline (bottom). Export lives in the top right corner." [ScientificDev]
- Same four, independently: "Media panel (top left)… Player (top centre)… Details panel (top right)… Toolbar (above the timeline)… Timeline (bottom)… Export button (top right)" [Movavi]; "media panel (top left)… preview player (centre)… properties panel (right)… timeline (bottom)" [KF-01]; Primal Video lists the identical four [Primal].
- **Web editor is the same skeleton, not a different editor.** Web left panel tabs are listed by CapCut itself as "Media, Audio, Text, Captions, Transcript, Effects, Transitions, and Filters panels" for the online editor [CapCut resource on AI workflow, via search: https://www.capcut.com/resource/ai-video-generation-and-editing-in-one-workflow-how-capcut-fits]; web getting-started is: upload in the left upload box → drag/+ to "the lower-right timeline" [Motricia-Web]; web exports render in the cloud, browser support is Chrome/Edge/Safari full, Firefox partial [Toolkit-Web]. **Rebuild implication: one layout serves desktop-width web; do not design a separate "web editor".**

### 1.2 Left panel — tool rail + in-place panel swap

- **Structure = narrow vertical tab rail + one content panel.** Tabs observed on desktop (KF-01, frame-captured): **Media, Audio, Text, Stickers, Effects, Transitions, Filters, Adjust**, plus Assets/Library in some builds. Movavi's tab list for the same panel: "imported media, audio, text, stickers, effects, transitions, captions, filters, and adjustments" [Movavi]. Web list adds **Captions** and **Transcript** as first-class tabs (see §1.1).
- **Behaviour: selecting a rail tab swaps the panel content in place.** The stage, inspector and timeline do not move, reload, or navigate. Inside the panel there is a *second* level: a scrollable category list (e.g. Stickers → Trending / Favorites / Animals / Emoji / Love / Food / … 25+ categories captured) beside/above a thumbnail grid (media grid 4 columns observed; effects grid 5–8 columns) [KF-01 §4, §12]. Effects categories captured: Trending, New, Favorites, Basic, Particle, Dark, Film, Retro, Comic, Dreamy, 3D, Edge/Blur, Glitch, Natural, Overlay, Split, Opening, Lens, Smoke, Bubble, Emotion, Body Effects, Video Effects [KF-01 §4].
- **Media panel sub-tabs:** Import | Filmed | Cloud [KF-01 §12]. Web media sources: computer, CapCut cloud space, Google Drive, Dropbox, phone via QR [Toolkit-Web].
- **Drag-out, not click-to-place:** "Drag anything from here straight onto the timeline" [Movavi]; on web, drag to timeline *or* tap **+** on the thumbnail to append [Motricia-Web].
- **Panel width/behaviour — honest gap:** No official or review source publishes a fixed px width. The only documented behaviour is: "Left and right panels are resizable. The left panel width expands when browsing large asset libraries (stickers, effects). The right panel width is relatively fixed." [KF-01 §Notes]. Web shortcut to expand/collapse the material panel: `Ctrl+/` [Motricia-Web]. **Rebuild rule: left panel resizable/collapsible, inspector effectively fixed-width, stage flexes — do not hard-code a CapCut px number, none exists in sources.**

### 1.3 Centre stage (Player)

- Shows **exactly the frame under the playhead**, with direct manipulation: click/pinch/drag on the stage moves, resizes, rotates the *selected* clip/text/sticker; blue dotted border + drag handles on the selected element [KF-01 §6; CreatorsCollege for the mobile equivalent].
- **Transport row sits directly below the stage and never leaves:** timecode (current / total, HH:MM:SS:FF on desktop), Previous-frame, Play/Pause (centre), Next-frame, canvas zoom/fit, split-view, preview-quality toggle, Fullscreen [KF-01 §6].
- **Ratio selector lives with the player, not in a settings page:** "Below it are playback controls, a timecode display, an aspect-ratio selector (16:9, 9:16, 1:1, and so on), and a fullscreen button" [Movavi]; ratio button is at the bottom-right of the Player and reads e.g. "Original" or "16:9" [Movavi, project setup].
- Safe-frame/platform-crop guides can overlay the stage [Techen guide via search: https://tools.techen1.com/capcut-desktop-guide/].

### 1.4 Right panel — the inspector (selection-centric)

- **Empty selection = project details. Any selection = that thing's properties.** "Context sensitive: select a clip and you see its video, audio, speed and animation properties; select nothing and you see project-level details" [ScientificDev]; "Settings for whatever is selected (clip, audio, text, effect)" [Primal].
- **Top tab bar inside the inspector** (clip selected): **Video | Speed | Animation | Adjust**, plus **AI Cutout / Remove BG** and **AI Stylize** in Pro builds [KF-01 §5]. A second source summarises the web/desktop inspector tabs as "Video, Audio, Speed, Animation, and Adjustment" [IMH-Stats] — i.e. audio properties join the tab set when an audio clip is selected. **The tab set itself is selection-type-dependent.**
- **Video tab contents (frame-captured):** Transform — Position X/Y (numeric), Scale (slider + numeric, linkable), Rotation (degrees), Flip H/V, Opacity 0–100%, Blend mode; then toggles: Stabilize, Enhance quality, Remove image noise, Optical flow, Eye contact, Lens correction, Auto reframe, Remove flicker, Camera tracking; Freeze button at the bottom [KF-01 §5]. Canvas/background also lives here: "The Canvas tool appears when you hit the Video (Basic) tab from the dashboard's upper right pane" — desktop canvas modes: Blur, Color, Style [IMH-Stats].
- **Speed tab:** Standard (slider, duration readout, Change-audio-pitch toggle, Smooth slow-mo [Pro]) | Curve [Pro] | Velocity effects — full preset names in §4 [KF-08 §3].
- **Adjust tab:** Auto color; Basic sliders −100…+100 (Brightness, Contrast, Saturation, Exposure, Highlights, Shadows, Temperature, Tint, Sharpness, Vignette, Fade); HSL per-channel; Colour wheels (Shadows/Midtones/Highlights); RGB+Luma Curves; Save-as-Preset [KF-01 §5].
- **Remove BG tab:** three modes only — Auto removal (toggle), Custom removal (brush), Chroma key [KF-01 §5; CapCut-BG; CapCut-Green].
- The inspector is **vertically scrollable internally** (lower Video-tab sections are reached by scrolling the panel, frames f_0002/f_0003) [KF-01 §Frame log]. The stage and timeline do not scroll with it.

### 1.5 Timeline + timeline toolbar (bottom, full width)

- **Timeline toolbar is a separate strip immediately above the tracks** — it is not inside the inspector and not in the top bar. Desktop contents (two independent captures agree): Undo/Redo, Split, Delete, Crop, Mirror/Flip, Rotate, Freeze frame, plus timeline zoom slider at the right [Movavi]; KF-01's fuller capture adds: track Lock, Visibility (eye), Mute, Speed, Transform, Keyframe (diamond), Volume, Voiceover/Text-to-speech (mic), Marker, Group, Zoom-to-fit, and the zoom slider/+/- at far right [KF-01 §7].
- **Track stacking order (fixed):** overlay/video tracks on top, text tracks in the middle, effects tracks, audio tracks at the bottom. "Main track, overlay tracks above it, audio tracks below it" [ScientificDev]; "a main video track, with additional tracks stacked above for overlays, text and effects, and audio tracks below" [Techen]. KF-01: Video V1/V2…, Text between video and audio, Audio A1/A2… [KF-01 §7].
- **Track headers on the left edge of each track:** label, lock, eye (show/hide), mute, collapse/expand height [KF-01 §7]. These headers stay fixed while clips scroll horizontally under them.
- Clips show filmstrip thumbnails; audio clips show waveforms; time ruler above tracks; horizontal scrollbar at the very bottom, vertical scrollbar at the right when tracks overflow [KF-01 §7].
- **Shortcuts that define the desktop feel:** Space = play/pause, ←/→ = frame step, Cmd/Ctrl+B = split at playhead, Delete = delete selection, Cmd/Ctrl+Z / Shift+Z = undo/redo, **P = Main Track Magnet toggle, N = Auto Snapping toggle**, Shift+Z = zoom-to-fit [KF-01 §9; Magnet].

### 1.6 What never scrolls away (desktop)

Top bar + Export; the left rail (only its panel content scrolls); the stage + its transport row; the inspector tab bar (only its body scrolls); the timeline toolbar + ruler + playhead. Only three things scroll: left-panel grids, inspector body, timeline tracks (H/V). Everything else is chrome.

---

## 2. MOBILE editor layout (CapCut phone app, portrait)

### 2.1 Vertical stack — four areas, top to bottom

1. **Top bar:** Close (X/back, project auto-saves as draft), **resolution label (e.g. "1080P")**, **Export button** — all top-right except Close [CreatorsCollege §Area 1; Hollyland §Interface]. "You can leave the top bar alone until your edit is finished."
2. **Preview window: the upper half of the screen.** "The large area in the upper half of the screen is your preview" [CreatorsCollege §Area 2]; wikiHow-derived guide: "preview panel… is the top half of your screen" [Hooked search result / wikiHow]. Directly under it, a small control row: Play/Pause, time display (current/total), **Undo/Redo (curved arrows)**, Fullscreen [CreatorsCollege §Area 2]. Tap/pinch on the preview itself moves/resizes/rotates the selected element.
3. **Timeline: a horizontal strip in the middle of the screen** — *not* at the very bottom on mobile. "It is the horizontal strip in the middle of the screen where your clips sit" [CreatorsCollege §Area 3]; Hollyland places it as "the horizontal strip at the bottom of the editing screen" relative to the preview — the consistent reading is: preview (top ~50%) → timeline strip → toolbar, i.e. the timeline is always visible and always reachable without opening anything.
4. **Bottom toolbar: the very bottom row, horizontally swipeable.** [CreatorsCollege §Area 4; Hollyland §Interface]

**Stage size share — honest gap:** sources say "upper half" / "top half" for the preview and "bottom half" for timeline+toolbar combined [wikiHow via Hooked]. No source publishes an exact % or px. Rebuild rule: stage ≈ top half, timeline+toolbar ≈ bottom half, stage shrinks (never disappears) when a panel opens (see §2.3).

### 2.2 Timeline on mobile — centre-fixed playhead

- **The playhead is a thin white vertical line fixed in the middle of the timeline; the timeline moves under it when you swipe.** "The timeline moves under the playhead when you swipe left or right" [CreatorsCollege §Area 3]. This is the single most important mobile mechanic: the user's thumb scrolls the *world*, the playhead never leaves centre screen.
- Main track = thumbnail blocks left→right in play order; **+ button at the right end of the main track** appends from the gallery [CreatorsCollege §Area 3].
- Left edge of the main track: **Mute clip audio** and **Cover** (choose poster frame) [CreatorsCollege §Area 3].
- Pinch out on the timeline = zoom in for precise cuts; pinch in = zoom out to whole project [CreatorsCollege §Area 3].
- Selected clip gets a **white border + white trim handles on both ends** [Hollyland §Trim].
- Extra tracks (music, text, stickers, overlays) appear as separate coloured strips above/below the main track; tap any strip to select and edit it [CreatorsCollege §Area 3].
- A **small white square between every pair of main-track clips is the transition slot** — tap it to open transitions [Hollyland §Transitions].

### 2.3 Bottom toolbar — two states + panels

**State A — nothing selected (main menu), swipe sideways for more, in typical order:**
**Edit · Audio · Text · Stickers · Overlay · Effects · Filters · Adjust · Ratio/Canvas · Background** — CreatorsCollege lists: Edit, Audio, Text, Stickers, Overlay, Effects, Filters and Adjust, Aspect ratio and Canvas/Background [CreatorsCollege §Area 4]. Hollyland's no-selection list: "Text, Audio, Effects, Transitions, Ratio, and more" [Hollyland §Interface]. IMH's fuller enumeration of the phone toolbar: "Edit, Audio, Text, Effects, Overlay, Captions, Aspect Ratio, Filters, Adjust, Media, Stickers, and Background" [IMH-Stats]. Order shifts slightly between versions — grouping (creation tools first, look tools later, canvas last) is stable even when order is not.

**State B — a clip/layer is selected (clip tools replace the main menu in the same row):**
**Split · Speed · Volume · Animations · Delete**, plus (scrolling) Crop, Replace, Duplicate, Filters, Adjust, Mask, Reverse, Freeze, Extract audio, Opacity, Transform, Beats, etc. IMH counts **27 free options under Edit/clip tools**, including Split, Speed, Animations, Delete, Enhance Voice, Isolate Voice, Retouch, Remove BG, Camera Tracking, Volume, Transform, Adjust, Filters, Overlay, Mask, Duplicate, Replace, Extract Audio, Opacity, Reverse, Freeze, Audio Effects, Beats [IMH-Stats; CreatorsCollege §Area 4; Hollyland §Interface ("Clip Selection Bar… Speed, Trim, Volume, Filters, and Adjust")].

**Return path:** tap an empty part of the timeline, or tap the **back arrow at the left end of the toolbar**, to return to State A [CreatorsCollege §Area 4]. There is no modal, no page navigation, no "Done" screen.

**How panels open:** tapping a main-menu tool (Text, Audio, Effects, Speed, Filter…) opens its panel **in the lower portion of the screen, above/replacing the toolbar area, while the preview stays visible at the top and the timeline stays reachable** — every step-by-step below is performed without the timeline or preview leaving the screen, and effects/filters/speed all preview live on the stage while the panel is open [Hollyland §§Text, Audio, Effects, Speed/Filters]. No fetched source publishes the sheet's exact height fraction; the observable law is: *panel occupies the toolbar zone + part of the lower half, stage remains on screen and live, timeline remains on screen.* Do not build full-screen tool pages.

### 2.4 The five canonical mobile flows — step by step

**A. Add captions (auto captions)** [Hollyland §Auto Captions; Hooked §phone steps]
1. Bottom toolbar → **Text** → **Auto captions** (some versions: a separate **Captions** button).
2. Choose spoken language.
3. Tap **Generate** (processing ~10–30 s depending on length).
4. Captions appear in the timeline as a series of individual text segments.
5. Tap a caption segment → edit/correct its words; **Style** tab → font, size, background-box colour; drag on preview to reposition (keep in lower third, clear of faces).
Manual text is the sibling flow: Text → **Add text** → type → checkmark → Style (font/colour/size/background) → Animations (in/out) → drag timeline edges to set duration, drag on preview to position [Hollyland §Manual Text].

**B. Change speed** [Hollyland §Speed/Filters]
1. Tap the clip in the timeline (white border).
2. Bottom toolbar (now clip tools) → **Speed**.
3. **Normal:** one slider, **0.1×–100×** constant speed. **Curve:** variable speed inside the clip — pick a preset (Montage / Hero / Bullet / Jump Cut-or-Jump out / Flash In / Flash Out) or **Custom** and drag curve points up (faster) / down (slower); enable **Smooth slow-mo** for slowed sections [Velocity; KF-08].
4. Preview updates live; tap checkmark/back to keep.

**C. Add music** [Hollyland §Music; Hooked]
1. Bottom toolbar → **Audio** → **Sounds**.
2. Browse the library (genre/mood tabs) or **Folder → Device** for your own file; tap a track to preview, tap **+** to add.
3. Track lands on an audio track under the main track at the playhead; drag it to align, drag its edges to trim, tap it → **Volume** slider to balance against voice.
Variants in the same Audio panel: **Sound FX** (categories: Transitions, Cinematic, Funny… → preview → +), **Extracted** (pull audio from another video), **Record** (voiceover: position playhead → hold Record → release; clip appears on the timeline) [Hollyland §§SFX, Voiceover; Multilogin via search https://multilogin.com/blog/how-to-use-capcut/].

**D. Apply a filter** [Hollyland §Speed/Filters]
1. Tap the clip → clip toolbar → **Filter** (or Filters in the main toolbar for project-wide).
2. Browse preset grades grouped by style (Film, Food, Vintage, Summer…).
3. Tap a preset → **live preview on the stage**; drag the **intensity slider** to weaken it; checkmark to apply.
Sibling: **Adjust** → individual sliders (Brightness, Contrast, Saturation, Sharpness, Highlights, Shadows).

**E. Export** [Hollyland §Export; Export-Lilach]
1. Top-right: tap the **resolution label next to Export** (e.g. "1080P") to open export settings — the label *is* the settings entry point.
2. Choose resolution (**720P / 1080P / 2K 1440P / 4K 2160P**, availability depends on device + source), frame rate (30 standard, 60 for action).
3. Tap **Export** → progress bar → save to camera roll or share sheet (TikTok / Instagram / YouTube).
Trap documented for rebuilds to avoid copying: CapCut appends a branded ending clip by default — users must delete it at the end of the timeline or disable it in settings [Hollyland §Export note; Hooked]. **CutMint must not do this.**

---

## 3. The interaction model — the actual product

CapCut is not a feature list; it is three loops. If the rebuild gets these three loops right, it will *feel* like CapCut even with fewer features.

### 3.1 Loop 1 — Select tool → contextual panel → adjust → instant stage feedback

- Desktop: rail tab swaps left panel in place (§1.2); mobile: toolbar tap opens the panel in the lower half (§2.3). In both, **the stage never unmounts and every adjustment previews on the stage immediately**: transition tap = "instantly preview it in the preview window" [Hollyland §Transitions]; filter tap + intensity slider = live [Hollyland §Filters]; effect tap = preview, checkmark = commit [Hollyland §Effects]; speed curve drag = live [Velocity].
- Commit model is light: checkmark or simply tapping away/back keeps the change; Undo (under the preview on mobile, top toolbar on desktop) is always one tap away [CreatorsCollege §Area 2].

### 3.2 Loop 2 — Selection-centric inspector ("select first, then edit")

- The stated beginner rule in tutorials: "**select first, then edit**. If a tool does not do what you expect, check which clip or layer is selected" [CreatorsCollege §Area 4]; desktop tutorials repeat it: "Click a timeline clip first. The right-side properties panel changes based on what you selected" [Techen].
- Selection changes *both* surfaces: desktop → inspector tabs/fields swap; mobile → the entire bottom toolbar swaps from main menu to clip tools (§2.3). Deselection (tap empty timeline) restores the neutral state (project properties on desktop, main menu on mobile).
- Direct manipulation is part of selection: a selected element shows handles *on the stage itself* and can be dragged/scaled/rotated there, in parallel with numeric fields in the inspector [KF-01 §6].

### 3.3 Loop 3 — Playhead-centric actions

- "**Almost every tool in CapCut works at the playhead.** When you split a clip, add text or drop in music, it happens where that white line is standing" [CreatorsCollege §Area 3].
- **Split at playhead** is the canonical action: position playhead → select clip → Split (mobile toolbar / desktop toolbar button / Ctrl/Cmd+B) → clip becomes two independent clips at that exact frame [Hollyland §Split; KF-01 §9]. Middle-removal = split, split, delete middle [Hollyland].
- Insertions (text, music, SFX, voiceover, markers, freeze frame) all land *at the playhead*, not at 0:00 and not at the end [Hollyland §§Text, Audio, Voiceover; KF-01 §7].
- On mobile the playhead is screen-centre-fixed and the timeline scrolls beneath it (§2.2) — so "position the playhead" = "swipe the timeline", a one-thumb gesture.

### 3.4 Keyframes — diamonds everywhere

- **The affordance is a small diamond icon placed beside every animatable property** in the inspector (desktop) — Position, Scale, Rotation, Opacity, plus Effect and Audio (volume) keyframes [CapCut-KF; Technobezz-KF]. On the web editor: select clip → **Basic tab in the upper-right panel** → click the diamond next to the property at the starting frame [CapCut-KF-Tool].
- **Workflow is two-step and auto-completing:** click diamond at playhead position 1 (sets first keyframe) → move playhead → change the property value → **CapCut creates the second keyframe automatically** and interpolates between them [CapCut-KF-Tool; Technobezz-KF]. No separate "add keyframe" step for subsequent points.
- On mobile, the diamond sits in the toolbar area above the timeline: tap clip → tap diamond → it **turns red and a red marker appears on the clip in the timeline**; move playhead, adjust, repeat [VideoWizard via search: https://videowizardtools.com/keyframes-in-capcut/].
- Animatable set (official): **position, scale, rotation, opacity, shape, colour/effect parameters, audio volume** [CapCut-KF; CapCut-KF-Tool]. A graph/speed-curve editor near the keyframes refines easing [CapCut-KF-Tool].
- Keyframes are per-property, not global: "Use the diamond icon beside the exact property you want to animate, not a nearby property" [Technobezz-KF]; the diamond only appears when the right clip is selected and the playhead is inside it.

### 3.5 Magnetic timeline — two distinct mechanisms (do not conflate)

1. **Main Track Magnet (desktop toggle, shortcut P):** when ON, clips on the main track snap together with no gaps; deleting/trimming a clip ripple-closes the gap ("no accidental black frames") [Magnet]. When OFF, clips can be left with gaps like a traditional NLE.
2. **Auto Snapping (desktop toggle, shortcut N):** broader — a dragged clip/playhead is pulled to nearby edit points, clip edges, markers and playhead across *all* track types (audio, captions, effects, overlays) [Magnet].
- Mobile has no user-facing magnet toggle in the sources: reorder is long-press → drag → "the surrounding clips shift automatically to close any gap" [Hollyland §Reorder] — i.e. the main track is always magnetic on mobile.
- Trimming is non-destructive on both: drag a handle back out to restore trimmed footage [Hollyland §Trim].

### 3.6 Desktop-only precision layer

Right-click clip menu (expected/standard behaviour noted in KF-01 §10): Cut/Copy/Paste, Delete, Split, Duplicate, Speed, Reverse, Freeze, Replace, Unlink/Extract audio, Group/Ungroup, Adjust. Keyboard-first editing (§1.5) is a desktop differentiator; the mobile app has no equivalent and does not need one.

---

## 4. Core feature inventory + browser feasibility

Feasibility key — **FEASIBLE** = buildable now with FFmpeg.wasm + Canvas 2D/WebGL + WebAudio + (where noted) Whisper.wasm; **HARD** = buildable but slow, heavy, or quality-limited in-browser; **NOT-FEASIBLE** = no honest in-browser equivalent today (needs server ML / native perf). CutMint constraint honoured throughout: no uploads, everything local.

| # | Feature (CapCut behaviour) | Verdict | One-line reason |
|---|---|---|---|
| 1 | Trim (drag edge handles, non-destructive) + reorder (drag, gap-closing) | **FEASIBLE** | Pure timeline state + `ffmpeg -ss/-to` (or stream-copy) at export; preview is just `<video>` seek. |
| 2 | Split at playhead, delete segment, ripple delete | **FEASIBLE** | State operation; export via segment concat in FFmpeg.wasm. |
| 3 | Speed — Normal (constant 0.1×–100× mobile; desktop slider + pitch toggle + duration readout) [Hollyland; KF-08] | **FEASIBLE** | FFmpeg `setpts` + `atempo` chain; pitch-preserve = atempo, pitch-shift = asetrate. Cap >~8× in practice for encode time. |
| 4 | Speed — Curve presets: **None, Custom, Montage, Hero, Bullet, Jump out (aka Jump Cut), Flash in, Flash out** [KF-08 §3B; Velocity] + Velocity effects: **None, Flash, Blur shake, Fade blur, Retro zoom, Rainbow** [KF-08 §3C] | **FEASIBLE (presets) / HARD (butter-smooth)** | Presets are just piecewise `setpts` expressions over split segments — very buildable; optical-flow "Smooth slow-mo" smoothing is NOT (see #5). Velocity-effect overlays are canvas/shader fakes — feasible as approximations. |
| 5 | Smooth slow-mo (optical-flow frame interpolation) [KF-08, Pro] | **NOT-FEASIBLE (real) / HARD (fake)** | No optical-flow engine in FFmpeg.wasm's standard build at usable speed; frame-blend `minterpolate` exists but is extremely slow at 1080p. Ship frame-duplication/blend and label honestly. |
| 6 | Keyframes: position, scale, rotation, opacity, colour/effect params, volume [CapCut-KF] | **FEASIBLE** | Canvas preview interpolates trivially; export maps to FFmpeg `scale/rotate/opacity/format` expressions or per-frame canvas→encoder for overlays/text. |
| 7 | Freeze frame, Reverse, Mirror/Flip, Rotate, Crop | **FEASIBLE** | Single FFmpeg filters (`reverse` memory-heavy on long clips — cap duration; `hflip/vflip/transpose/crop`). |
| 8 | Effects (video): categories incl. Basic, Glitch, Film, Retro, Dreamy, 3D, Particle, Lens, Smoke, Overlay, Split, Body Effects [KF-01 §4] | **FEASIBLE (2D/shader subset) / NOT-FEASIBLE (Body/AR)** | Glitch, grain, VHS, blur, glow, light-leak = WebGL shaders / FFmpeg filters; body/face-tracking AR effects need ML pose models — out of scope. |
| 9 | Filters (colour presets, grouped e.g. Film/Food/Vintage/Summer/Life/Movie, + intensity slider) [Hollyland; Motricia-Web] | **FEASIBLE** | LUTs / colour-matrix in canvas + FFmpeg `lut3d`/`colorbalance` at export; intensity = blend factor. |
| 10 | Adjust (Brightness/Contrast/Saturation/Exposure/Highlights/Shadows/Temperature/Tint/Sharpness/Vignette/Fade, HSL, wheels, curves) [KF-01 §5] | **FEASIBLE** | All map to FFmpeg `eq/hue/hsl/curves/colorbalance/vignette` or canvas filters; curves UI is the only real work. |
| 11 | Transitions between clips: categories Basic, Camera, MG (mobile panel) [Hollyland]; fuller taxonomy: Basic/Dissolve/Fade/Wipe, Zoom, Slide, 3D (Cube/Flip/Fold), Blur, Glitch, Light (Flash/Leak), Mask (Circle/Heart/Star), Distort, Trending [Sheetly]; ~13 categories in desktop KB [KF-brain via search] | **FEASIBLE (core set)** | FFmpeg `xfade` covers fade/dissolve/wipe/slide/circle/radial etc. (~40 transitions); cube/glitch/mask-shape specials = HARD via custom canvas rendering, do a curated subset. Duration slider 0.1–0.5 s typical [Hollyland]. |
| 12 | Text: Add text, fonts, colour, outline, shadow, background box, alignment; In/Out/Combo animations; text templates/styles (1,300+ text assets claimed by CapCut) [Sheetly; CapCut template page via search] | **FEASIBLE** | Canvas-rendered text overlays (preview = export path); export via PNG-sequence/`drawtext`/overlay in FFmpeg.wasm. Template *library scale* is a content problem, not a tech problem — ship ~30–60 good styles. |
| 13 | Auto captions: transcribe → timed caption segments → per-segment edit → one Style applied to all; bilingual + filler-word removal on newer builds [Hollyland; browse-ai via search] | **FEASIBLE** | Whisper.wasm (tiny/base) in-browser — this is CutMint/ClipMint's existing proven path; accuracy/speed on long clips is the limit, not possibility. Caption *styles* = #12. |
| 14 | Text-to-Speech voices | **HARD** | Web Speech API voices are free but inconsistent/robotic and can't be baked into export audio reliably; high-quality TTS needs a server/ML model. |
| 15 | Audio — music library (CapCut claims 500K tracks) + SFX library | **FEASIBLE (mechanism) / content-limited** | Playback/mix is WebAudio + FFmpeg `amix`; a 500K licensed library is not replicable — ship a small royalty-free pack + user's own files + extracted audio. |
| 16 | Extract audio from video (right-click/toolbar → own audio track; then split/trim/fade/denoise) [CapCut-Extract] | **FEASIBLE** | FFmpeg `-vn` demux; trivial. |
| 17 | Volume per clip, fade in/out, loudness normalisation, Enhance voice, noise reduction [CapCut-AudioEx] | **FEASIBLE (volume/fades/normalise) / HARD (denoise/enhance)** | `volume/afade/loudnorm` are native FFmpeg; real noise reduction (`afftdn`) exists but is crude vs CapCut's AI denoise — label as basic. |
| 18 | Ducking: lower music under speech — CapCut documents manual keyframe ducking + Auto Ducking on some mobile builds [Ducking] | **FEASIBLE (manual/keyframed) / HARD (auto)** | Volume keyframes (#6) give manual ducking for free; auto-ducking needs voice-activity detection — doable crudely from Whisper segments (duck where captions exist) — actually a neat CutMint trick. |
| 19 | Voice effects / voice changer: Deep, Echo, Electronic, Megaphone + character voices (robot, elf, chipmunk) [CapCut-AudioEx] | **FEASIBLE (classic DSP set)** | Pitch shift (`asetrate`+`atempo`), echo (`aecho`), EQ/telephone bandpass for megaphone are all stock FFmpeg; ML voice *conversion* is NOT-FEASIBLE. |
| 20 | Voiceover recording in-editor | **FEASIBLE** | `getUserMedia` + MediaRecorder → new audio track at playhead. |
| 21 | Beat markers / Beats (snap cuts to detected beats) | **HARD** | Onset detection in WebAudio/JS is doable but mediocre; FFmpeg.wasm has no beat tracker. Defer. |
| 22 | Overlays / PIP: second video/image over main, movable/scalable on stage, own timeline track | **FEASIBLE** | Canvas compositing in preview; FFmpeg `overlay` with keyframed x/y/scale at export. |
| 23 | Stickers: animated stickers/GIFs, 4,600+ assets, 49–50+ categories [IMH-Stats; KF-01 §4] | **FEASIBLE (mechanism) / content-limited** | GIF/WebP overlay track = #22 with animated source; library scale is content, ship a curated pack + emoji rendering. |
| 24 | Mask (linear/circle/rectangle/mirror, feather) + Blend modes | **FEASIBLE** | Canvas masks in preview; FFmpeg `blend`/alpha masks at export for the basic shapes. |
| 25 | Canvas: ratios **Original, 9:16, 16:9, 1:1, 4:3, 3:4, 4:5** etc.; background fill = **Blur / Colour / Image (mobile also Brand backgrounds; desktop: Blur/Colour/Style)** [Movavi; IMH-Stats] | **FEASIBLE** | Letterbox rendering on canvas; blurred background = scaled blurred copy behind (FFmpeg `gblur`+`overlay`) — a signature Shorts look, cheap to build. |
| 26 | Background removal — Auto (AI, no green screen) [CapCut-BG] | **HARD** | In-browser segmentation (e.g. MediaPipe Selfie Segmentation / RMBG via ONNX-WASM) works per-frame but is slow + heavy at 1080p and flickery; feasible at preview resolution for short clips, not a launch promise. |
| 27 | Chroma key (pick colour, Strength + Shadow/edge sliders) [CapCut-Green] | **FEASIBLE** | FFmpeg `chromakey`/`colorkey` + canvas equivalent for preview — well-understood, build it. |
| 28 | Custom removal (brush-refined cutout) [CapCut-BG] | **HARD** | Interactive per-frame matting UI is a product in itself; defer behind #26/#27. |
| 29 | Motion/camera tracking, stabilisation, auto reframe (subject-following crop) | **NOT-FEASIBLE (tracking/reframe) / HARD (stabilise)** | No usable in-browser tracker at editor quality; FFmpeg `vidstab` is a two-pass wasm nightmare. Auto reframe can be *faked* from a fixed saliency crop — do not claim tracking. |
| 30 | Animations on clips (In / Out / Combo preset motion, ~480+ presets in desktop KB) [KF-08] | **FEASIBLE (curated subset)** | Presets are just keyframe bundles (#6) — ship 20–30 named in/out/combo presets. |
| 31 | Export presets: **720p / 1080p / 2K (2560×1440) / 4K (3840×2160)**, frame rate up to 60 fps, bitrate (incl. Custom, Kbps), format MP4 (+GIF/PNG sequence on desktop), codec H.264/HEVC, direct share to TikTok/YouTube [Export-Lilach; Export-iTech; KF-01 §8] | **FEASIBLE (≤1080p) / HARD (2K–4K)** | FFmpeg.wasm H.264 encode is the bottleneck: 1080p Shorts are proven (ClipMint), 4K in-browser is minutes-to-tens-of-minutes and memory-risky — offer it with honest time warnings or cap at 1080p/2K. HEVC wasm encoding is impractically slow — export H.264 MP4 only (+ WebM via MediaRecorder canvas capture as a fast-preview tier). Platform presets = ratio+resolution+fps bundles (TikTok/Reels/Shorts: 1080×1920, 30 fps, H.264 MP4 [Hollyland FAQ]). |

**Feasibility summary for the rebuild:** the entire *structural* CapCut (layout, timeline, trim/split/speed-curves, keyframes, text/captions, filters/adjust, transitions core set, audio mixing/fades/extract/voice-DSP, PIP/stickers, canvas+blur background, chroma key, 1080p export) is FEASIBLE in-browser today. The genuinely NOT-FEASIBLE layer is CapCut's *AI/native* layer: optical-flow slow-mo, body/AR effects, motion tracking, AI auto background removal at quality, AI denoise/voice conversion, and 500K-track content libraries. CutMint's honest positioning writes itself: *all of CapCut's editing grammar, none of its cloud AI — and no upload.*

---

## 5. Mobile-first ergonomics — why CapCut feels one-thumbable

1. **Everything lives in the bottom half except watching.** Preview = top half (eyes only, plus direct manipulation); timeline + toolbar = bottom half (thumbs only) [CreatorsCollege; wikiHow via Hooked]. No primary action requires reaching the top of the phone except Export and Close — and Export is deliberately deferred ("leave the top bar alone until your edit is finished" [CreatorsCollege]).
2. **Fixed centre playhead = no precision thumb work.** The user swipes the timeline *under* a stationary playhead (§2.2). Scrubbing accuracy comes from pinch-zooming the timeline, not from dragging a hairline handle — the hardest mobile gesture in other editors is designed out.
3. **One row, two states, zero navigation.** The bottom toolbar is a single horizontally-swipeable row that *becomes* the clip toolbar on selection and reverts on deselect/back-arrow (§2.3). The user never leaves the editor screen, never opens a settings page, never loses sight of preview or timeline. Depth is achieved by swapping one row + opening one lower-half panel at a time.
4. **Tool grouping order mirrors the edit order.** Main menu order — Edit (structure) → Audio → Text → Stickers → Overlay → Effects → Filters/Adjust (look) → Ratio/Canvas/Background (frame) [CreatorsCollege §Area 4; IMH-Stats] — is roughly the order a creator actually works: cut it, sound it, caption it, decorate it, grade it, frame it. Frequently-used structural tools sit at the *left/start* of the swipeable row (reachable without swiping); decorative/occasional tools require a swipe.
5. **Panels preview live, commit lightly.** Every panel (filters, effects, transitions, speed) previews on the still-visible stage and commits with a single checkmark tap in the same lower zone (§3.1) — no OK/Cancel dialogs, no apply-then-wait rendering. Undo sits permanently under the preview, in thumb range [CreatorsCollege §Area 2].
6. **Big, labelled targets.** Toolbar tools are icon **+ text label** (tutorials reference them by name — Edit, Audio, Text…), the transition target is a visible white square *on* the timeline, the append target is a literal **+** at the end of the track, trim handles are the clip's own fat white edges [Hollyland; CreatorsCollege]. Nothing essential is a long-press-only or gesture-only hidden feature — long-press is used only for reorder, where a failed attempt costs nothing.
7. **Desktop inherits the same ergonomics at mouse scale:** the timeline toolbar duplicates the mobile clip-tools (split/delete/crop/freeze) directly above the tracks, the inspector is always the selected thing's panel, and the two toggles a cutter touches constantly (Magnet **P**, Snapping **N**) are single keys [KF-01 §7, §9; Magnet].

**Rebuild translation (CutMint on phone-width web):** stage top (~50%, live always) → centre-fixed-playhead timeline strip → one swipeable toolbar row with two states (project tools / selection tools) → panels open in the toolbar's zone only → Export alone lives top-right with its resolution label as its settings entry. Break any one of these and it stops feeling like CapCut, however many features are present.

---

## 6. Caveats

- CapCut renames/reorders tools between versions constantly; every source above warns of this [Movavi; CreatorsCollege; Hooked]. The *layout law* (§§1.1, 2.1, 3) is stable across all sources fetched; individual tool names/order are not.
- Desktop frame-capture data (KF-01/KF-08) is from CapCut Desktop Pro (Mac), 9:16 projects; free builds lack some inspector tabs (AI Cutout/Stylize, Curve speed, Smooth slow-mo are Pro-gated [KF-08]).
- Exact panel widths and mobile sheet heights are **not published** in any fetched source — §1.2 and §2.1 record the documented behaviour instead. Any rebuild spec quoting a CapCut px/% figure for these is inventing it.
- Web editor ≠ desktop app in power: web exports are cloud-rendered, upload limits are tighter (images <50 MB, 20/batch), and Firefox lacks full parity [Toolkit-Web]. CutMint's local FFmpeg.wasm model is architecturally different from both — closer to the desktop app (local files, local render) running in a browser tab.
