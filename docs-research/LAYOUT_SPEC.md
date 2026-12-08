# CutMint — Fixed Workspace Layout Spec (CapCut-class rebuild)

Status: BUILDABLE SPEC · 8 Dec 2026 · Owner complaint it fixes: *"the screen is too big, too
movable — to select a feature the user goes to the bottom, scrolls, comes back to check,
goes again."*

Rule #0, non-negotiable: **inside the editor, nothing scrolls the page.** The stage never
leaves the screen. Selecting a tool changes exactly one panel. Selecting a timeline item
changes exactly the inspector. Every one of the five owner journeys (§6) completes without
a single page scroll, on desktop and on mobile.

This spec is grounded in the current codebase (`index.html`, `assets/js/app.js`,
`preview.js`, `timeline.js`, `bin.js`, `captions.js`, `state.js`, `ffargs.js`). Every ID
named below already exists unless marked **[NEW]**. An engine worker builds from this
file alone; §7 is the move/rewire checklist.

---

## 0. Ground truth from the current code (read this first)

### 0.1 What exists today
One long page: `.topbar` → `.hero` (with a *fake* mock editor, `.hero-panel`) →
`div.ad-slot[data-slot="page-top"]` → `main.editor#editor` (CSS grid
`300px 1fr 320px`, `align-items:start`) → `#statusBar` (sticky bottom) → SEO sections.
Inside `.editor`:

| Column | Contents (current DOM) |
|---|---|
| `.bin-col` (left) | Media bin card (`#dropZone`, `#filePick`, `#binList`), Built-in music card (`#musicLib`), My Projects card (`#projectsCard`: `#projName`, `#projSavedNote`, `#projList`, bundle box `#btnBundleExport` / `#bundleImport`) |
| `.stage-col` (centre) | `#stage` (`#vidB`, `#vidA`, `#stageImg`, `#textOverlay`, `#capOverlay`, `#safeGuides`, `#stageEmpty`), `.stage-tools` (`#guidesToggle`, `#shapeLabel`), `.transport` (`#btnPlay`, `#timeLabel`, `#seekBar`, `#btnSplit`, `#btnDelete`), `#timelineRoot`, `.tl-hint` |
| `.tools-col` (right) | Auto-Edit card (`#aeMusicSel`, `#aeTargetSel`, `#btnAutoEdit`), Silence card (`#silPad`, `#btnSilence`, `#silStatus`), Beat grid card (`#beatBpm`, `#beatOffset`, `#btnTapTempo`, `#beatOn`, `#beatStatus`), Captions card (`#capAdd`, `#capSrtImport`, `#capSrtExport`, `#capList`, `#capPreset`, `#capSize`, `#capColor`, `#capBg`, `#capPos`, speech box `#spClipSel` / `#spLang` / `#btnSpeech`), Text card (`#txtAdd`), Selected item card (`#inspector`), Export card (`#expPreset`, `#expDuck`, `#expCaps`, `#expName`, `#btnExport`, `#expProgressWrap` → `#expBar` / `#expLabel` / `#btnExpCancel`) |

Plus `#aeModal` (fixed overlay) and `assets/js/ads.js` slots `page-top` / `page-bottom`.

### 0.2 Engine facts the layout must respect
- **Preview is dual-player.** `Preview` (`preview.js`) crossfades two stacked videos:
  `#vidB` z-index 1, `#vidA` z-index 2, `#stageImg` z-index 2, overlays z-index 5,
  `#safeGuides` z-index 4. Music plays on a detached `document.createElement('audio')`
  (no DOM node to move). `Preview.render(t)` positions everything; the stage element is
  only a container — moving the container moves the whole engine with it. Safe.
- **Timeline builds its own DOM.** `new Timeline($('#timelineRoot'), preview)` injects
  `.tl-tools` (`#tlZoom` range 2–80, `#tlFit`, `#tlDur`), `.tl-scroll > .tl-inner` with
  `#tlRuler`, 4 lanes (`#laneVideo`, `#laneAudio`, `#laneCap`, `#laneText` inside
  `.tl-track[data-track=video|audio|caption|text]`), `#tlBeats`, `#tlHead`.
  Lane heights today: video/audio 44px, caption/text 36px, ruler 28px, label column
  **76px hard-coded in `timeline.js`** (`xToTime()`, `render()`, `setPlayhead()` all use
  the literal `76`). Do not change the label width in this rebuild.
- **Selection is already centralised.** `S.selected = {type:'clip'|'audio'|'caption'|'text', id}`
  (`state.js`). `Timeline.attachDrag()` sets it on pointerdown; caption rows
  (`captions.js`) set it and `preview.seek(c.start)`; bin "+ Timeline" sets it.
  `changed()` → `onChange(renderAll)` in `app.js` → `renderInspector()`, `timeline.render()`,
  `renderBin()`, `renderCaptionsPanel()`, `renderProjects()`. **Selection sync (§5) is
  therefore mostly already wired** — the shell only adds presentation on top.
- **Inspector is generated HTML.** `renderInspector()` fills `#inspector` per type with
  dynamic IDs `#iIn #iOut #iVol #iSpeed #iTrans #iTransDur #iMute #iStart #iSpan #iLoop
  #iText #iEnd #iPos #iSize #iColor #iDel`. These IDs exist only while that type is
  selected. **Never duplicate them in a second panel** (see Effects/Transitions, §3.3).
- **Stage shape is JS-driven.** `updateStageShape()` reads `$('#expPreset').value`,
  sets `stage.style.aspectRatio`, `stage.style.maxWidth` (`400px` for `shorts`,
  `560px` for `square`, else `''`), `stage.style.margin='0 auto'`, `stage.dataset.fit`
  (`crop` for shorts/square, else `pad` → `object-fit`), and rebuilds `#safeGuides`
  from `safeZoneRects(preset)` (`ffargs.js`). Export presets are exactly:
  `p720` 1280×720, `p1080` 1920×1080, `square` 1080×1080, `shorts` 1080×1920.
  `#expPreset` is the *single source of truth* for canvas shape — there must only ever
  be **one** `#expPreset` node in the document (§3.3, Canvas).
- **No undo exists.** There is no history stack in `state.js`. The top bar in §2 has a
  reserved undo slot, but v1 ships it **absent, not fake**. A disabled "Undo — coming
  soon" button is also rejected (dead control). Undo = separate engine ticket
  (snapshot history around `changed()`), then the button appears.
- **No colour-filter engine exists.** `S.clips[]` fields are only
  `{id, mediaId, in, out, volume, muted, speed, transitionOut, transitionDur}`.
  The only visual effects that are real today are transitions (`transitionOut:
  none|fade|black` + `transitionDur`, rendered by preview crossfade and by
  `ffargs.joinArgs()` xfade/fadeblack) and caption style presets. **There is no
  `clip.filter`, no CSS filter in preview, no colour filter in `ffargs.js`.**
  §3.3 and Journey 4 are written around this fact: the layout reserves the panel,
  a colour filter is an engine ticket, and no fake swatches may ship
  (YOUR-OWN-RESULT rule: a control whose preview/export doesn't change is release-blocking).
- **Focus guards depend on current ancestors.** `renderAll()` skips re-rendering a
  region when focus is inside it:
  `!$('#inspector').contains(ae)`, `!projCard.contains(ae)`, and for captions
  `!capCard.closest('.card').contains(ae)`. **If the captions block stops being inside
  an element with class `card`, `renderAll()` throws.** Keep a `.card`-equivalent
  wrapper (class name retained) around the captions panel, or patch that guard (§7.3).
- **Two querySelector roots are load-bearing.** `app.js` does
  `const binRoot = document.querySelector('.bin-col')` → `renderBin(binRoot, status)`
  (which looks up `#binList` **and** `#musicLib` under that root), and
  `wireCaptionsPanel(document.querySelector('.tools-col'), …)` /
  `renderCaptionsPanel(document.querySelector('.tools-col'), …)` (all caption IDs are
  looked up under that root). Either keep both class hooks on suitable ancestors of
  *all* their children, or patch the three call sites (§7.3 gives both options; patching
  to `document` is the recommended 3-line change).

---

## 1. Page composition — the app is the hero; ads & SEO live outside the shell

The page becomes two storeys. Storey 1 is the application. Storey 2 is the document.

```
<body>
  <div class="app-shell" id="editor">      ← 100dvh, overflow:hidden, §2 / §4
    … top bar, rail, panel, stage, inspector, timeline dock, status strip …
  </div>
  <section class="intro">                  ← former .hero content, demoted
    <h1>…</h1>  badges  proof stats
  </section>
  <div class="ad-slot leader-slot" data-slot="page-top"></div>
  <section class="explainer">…</section>   ← unchanged
  <section class="fleet-dir" id="all-our-websites">…</section>  ← unchanged
  <section class="sisters">…</section>     ← unchanged
  <div class="ad-slot" data-slot="page-bottom"></div>
  <section class="closing">…</section>     ← its CTA href="#editor" now scrolls UP to the shell
  <footer>…</footer>
  <div class="modal-back" id="aeModal">…</div>   ← unchanged, z-index above shell
  <script type="module" src="assets/js/app.js"></script>
  <script src="/assets/js/ads.js" defer></script>
</body>
```

Decisions, with reasons:

1. **`.hero` as a marketing block above the editor is deleted.** The shell is the first
   viewport. A first-time visitor lands *in* the editor with the dropzone visible —
   no scroll-to-start. The fake `.hero-panel` mock editor is deleted outright: it is a
   picture of an editor sitting above the real editor, and it violates the own-result
   principle (it shows a timeline that is not the user's).
2. **The H1 and claims survive, below the shell.** `.hero`'s `<h1>`, `.sub`, `.badges`
   and `.proof` move verbatim into `<section class="intro">` immediately after the
   shell (same classes, restyle as a light band, not the deep-green hero). SEO keeps
   exactly one `<h1>`; the shell's top bar uses a `<span>` brand, never a heading.
   Inside the shell, panel titles are `<h2>`→ demote to styled `<div class="panel-title">`
   or keep `<h2>` (valid, they are below the H1 in source order only if the intro came
   first — it doesn't). **Spec: panel titles inside the shell are `<p class="panel-title">`,
   not headings.** The document outline is: H1 (intro) → H2s in explainer/fleet/sisters.
3. **Ads: never inside the shell. Zero exceptions.** No ad node may be a descendant of
   `.app-shell` — an ad loading late inside a 100dvh grid is a layout-shift and
   misclick machine, and the stage must never move. `page-top` keeps its slot ID and
   moves between `.intro` and `.explainer` (its current CSS already hides
   `.leader-slot` at ≤760px — keep that rule). `page-bottom` stays where it is.
   The existing reserved `min-height`s (118px desktop page-top, 296px page-bottom)
   stay, so below-shell CLS behaviour is unchanged.
4. **Anchor `#editor` moves to `.app-shell`.** All existing links (`closing` CTA,
   footer) keep working; "Start editing" now scrolls to the top of the page.
5. **Page scroll still exists — below the shell only.** `body` scrolls normally;
   `.app-shell { height:100dvh }` occupies exactly the first viewport. Once the user
   is working, they never need that scroll (see §5, Rule S). Optional nicety, not v1:
   `scroll-snap` is explicitly **not** used — snapping fights the user's scroll intent.

---

## 2. Desktop shell (≥1024px)

### 2.1 Grid

```css
.app-shell{
  height:100dvh; overflow:hidden; background:var(--bg);
  display:grid;
  grid-template-columns: 64px 288px minmax(0,1fr) 300px;
  grid-template-rows:    48px minmax(0,1fr) 236px 28px;
  grid-template-areas:
    "topbar  topbar  topbar    topbar"
    "rail    panel   stage     inspector"
    "rail    timeline timeline timeline"
    "status  status  status    status";
}
```

| Region | Area | Size | Scroll behaviour |
|---|---|---|---|
| Top bar | `topbar` | 48px row, full width | none |
| Tool rail | `rail` | 64px wide, rows 2–3 (extends beside timeline) | `overflow-y:auto` if icons overflow on short screens |
| Tool panel | `panel` | 288px fixed, row 2 only | `overflow-y:auto; overflow-x:hidden` — the *only* scroll in the left zone |
| Stage zone | `stage` | `minmax(0,1fr)` × row 2 | none. Ever. |
| Inspector | `inspector` | 300px fixed, row 2 only | `overflow-y:auto` |
| Timeline dock | `timeline` | 236px row, columns 2–4 (panel does **not** extend over it) | horizontal only, inside `#tlScroll` (already `overflow-x:auto`) |
| Status strip | `status` | 28px row, full width | none, single line, ellipsis |

Invariants:
- Every grid child gets `min-width:0; min-height:0` (without this, `#tlScroll` and the
  stage blow the grid out — this is the #1 bug in shells like this).
- No `position:fixed` inside the shell. `position:sticky` is not needed anywhere inside
  it either — the grid *is* the fixing. (The current `.topbar{position:sticky}` and
  `.status-bar{position:sticky;bottom:0}` are removed when those nodes move in.)
- Panel/inspector internal scroll uses `overscroll-behavior:contain` so a wheel over a
  panel never chains into page scroll behind the shell.
- Timeline dock height 236px is a token: `--tl-dock-h:236px`. Breakdown inside the dock:
  timeline toolbar 40px (§2.6) + `#timelineRoot` ≈196px (ruler 28 + video 44 + audio 44
  + caption 36 + text 36 + track margins/padding ≈ 8). A drag-to-resize handle on the
  dock's top edge (180–320px range, sets the token via inline style on the shell) is
  **v1.1, optional** — the grid row then becomes `var(--tl-dock-h)`. Do not ship a
  splitter in v1; fixed height first.

### 2.2 Top bar (48px) — `header.topbar` moves in, restyled

Left → right, all vertically centred, `padding:0 12px`, targets ≥36px tall (desktop):

| Slot | Content | Source |
|---|---|---|
| Brand | logo + `CutMint` wordmark, links `./` | existing `.brand` |
| Project name | `<input id="projName">` — **moved here** from `#projectsCard`; borderless-until-focus, max-width 260px, `maxlength=80` (unchanged) | existing node, moved |
| Save state | `#projSavedNote` — **moved here**, shortened by CSS (single line, 12px, muted; full text remains in the Projects panel, §3.2) | existing node, moved |
| — spacer — | | |
| Links | How it works · Auto-Edit guide · Privacy (14px, hide below 1280px to protect the name field) | existing nav anchors |
| New project | `#btnNew` (ghost) | existing node (already in topbar) |
| Undo slot | **empty in v1** (§0.2 — no engine). Reserve no width. | — |
| Export CTA | **[NEW]** `<button id="btnExportJump" class="btn primary">Export</button>` → calls `selectTool('export')` (§7.2) and focuses `#btnExport`. It is a *navigation* button only; the real export button stays `#btnExport` in the Export panel. | new, 6 lines |

### 2.3 Tool rail (64px)

Vertical icon rail, `background:var(--brand-deep)` or white with a right border —
use white + `--line` border to match the current light theme; active tool gets
`background:var(--tint-2)` + 3px left bar in `--mint` + label in `--brand-ink`.

Each item: **[NEW]** `<button class="rail-btn" data-tool="media" aria-pressed="true">`
— 56px tall (icon 22px + label 10px under it, CapCut-style labelled icons; icon-only
is rejected, first-time users can't guess glyphs), full 64px width, `min-height:44px`
satisfied. Keyboard: real `<button>`s, roving not required, `aria-pressed` reflects state.

| # | `data-tool` | Label | Panel it opens (§3) |
|---|---|---|---|
| 1 | `media` | Media | Media bin + My Projects |
| 2 | `text` | Text | Text overlay |
| 3 | `captions` | Captions | Captions + speech captions |
| 4 | `audio` | Audio | Music library + beat grid |
| 5 | `effects` | Effects | Transitions & effects (§3.3) |
| 6 | `canvas` | Canvas | Export shape / safe zones |
| 7 | `auto` | Auto-Edit | Auto-Edit + silence remover |
| 8 | `export` | Export | Export MP4 (accent-styled, pinned to rail bottom via `margin-top:auto`) |

Default active tool on load: `media` (the first job is always "add clips").

### 2.4 Tool panel (288px) — one panel visible, swap only

Container: **[NEW]** `<div class="panel-stack">` holding one
`<section class="tool-panel" data-panel="media">` per tool. Exactly one has
`[data-active]` / `display:block`; the rest `display:none`. Swapping is a class toggle
only — **the panel controller must never call `changed()`** (§7.2), so no re-render,
no focus loss, no timeline rebuild. Panel content scrolls inside the 288px column;
the stage, inspector and timeline are not re-laid-out (fixed grid tracks).

Panel header (sticky inside the panel's own scroll, `position:sticky;top:0` is allowed
*here* — it's inside a scrolling panel, not the page): panel title + one contextual
primary action where one exists (e.g. Captions → `#capAdd` stays in-flow instead;
keep headers title-only in v1 for simplicity).

### 2.5 Stage zone — always visible, letterboxed

```css
.stage-zone{ grid-area:stage; display:flex; flex-direction:column; min-height:0;
             background:#0d1512; }               /* deep letterbox surround */
.stage-wrap{ flex:1; min-height:0; display:flex; align-items:center; justify-content:center;
             padding:12px; position:relative; }
#stage{ position:relative; max-height:100%; max-width:100%; }  /* aspect-ratio set by JS */
.transport{ flex:none; /* 44px bar under the video, inside the dark zone */ }
```

- `#stage` keeps its children and z-order exactly (§0.2). `updateStageShape()` already
  sets `aspect-ratio` inline and a `maxWidth` for portrait/square; the flex wrapper
  centres it, and `max-height:100%` + `width:auto` behaviour is achieved by adding
  `height:auto` and letting aspect-ratio + max constraints resolve. **One patch is
  required** (§7.3): for `shorts`, JS sets `maxWidth:400px` — in a short window the
  stage could still exceed the zone height, so CSS adds
  `.stage-wrap #stage{ max-height:100%; }` and, for portrait ratios, width is derived
  from height by the browser only if `width` is constrained — the safe pattern is:
  `#stage{ width:min(100%, calc((100dvh - 48px - 236px - 28px - 44px - 24px) * var(--stage-ratio, 16 / 9))) }`
  is fragile; **preferred**: keep JS in charge — extend `updateStageShape()` to also set
  `stage.style.maxHeight='100%'` and rely on `aspect-ratio` + `max-width:100%` +
  `max-height:100%` with `width:100%; height:100%` on a wrapper… Engine worker: use the
  well-known contain pattern — `.stage-wrap{display:grid;place-items:center}` and
  `#stage{width:100%;height:100%;object-fit:…}` does **not** apply (stage is a div).
  Final decision, build exactly this: `#stage{ width:min(100%, calc(var(--stage-zone-h) * W / H)) }`
  is over-engineering. Use: stage zone is a grid cell; `#stage` gets
  `max-width:100%; max-height:100%; width:auto; height:auto;` plus JS already sets
  aspect-ratio — a block with aspect-ratio and *both* max constraints and a definite
  `width:100%` resolves height from width, then `max-height` clamps and width follows
  because aspect-ratio is a preferred ratio… it does not in all browsers.
  **Deterministic solution (ship this):** a tiny addition to `updateStageShape()`:
  after setting aspect-ratio, set `stage.style.width`/`height` from the wrapper size:
  read `stage.parentElement.clientWidth/clientHeight`, compute
  `w = min(pw, ph * W/H)`, `h = w * H/W`, set both inline. ~6 lines, exact letterbox,
  runs on the same events that already call `updateStageShape()` plus one
  `ResizeObserver` on `.stage-wrap`. This replaces the `maxWidth` 400/560 hacks
  (delete those two assignments; keep `margin` removal — wrapper centres).
- `#stageEmpty` message stays centred in the stage; add a secondary line in the empty
  state: **[NEW]** static text "or press Auto-Edit in the left rail" — no new control.
- **Transport bar** (44px, directly under the video, still inside the dark zone so it
  reads as part of the player): `#btnPlay` (primary, ≥44px tall on coarse pointers —
  existing CSS already does this), `#timeLabel`, `#seekBar` (`flex:1`).
  `#btnSplit` and `#btnDelete` **leave the transport** and move to the timeline
  toolbar (§2.6) — they act on the timeline, and CapCut puts them there.
  `#guidesToggle` + `#shapeLabel` also leave this zone → Canvas panel (§3.4);
  `.stage-tools` div is deleted.
- While playing, nothing in the stage zone changes size. Caption/text overlays are
  `pointer-events:none` already — keep (dragging overlays on the stage is *not* a
  current feature; timeline drag is. Do not add stage-drag in this rebuild).

### 2.6 Timeline dock (236px)

Structure (top → bottom):

```
<div class="tl-dock">
  <div class="tl-toolbar">   [NEW wrapper, 40px]
     #btnSplit  #btnDelete  │  (moved from .transport, IDs unchanged)
     selection label [NEW #tlSelLabel, 13px muted: "Clip 2 · clip-02.mp4" / "Nothing selected"]
     — spacer —
     .tl-hint text (shortened: "Drag to reorder · edges trim · ruler seeks")
  </div>
  <div id="timelineRoot" class="timeline-root"> …built by Timeline… </div>
</div>
```

- `#timelineRoot` keeps its generated internals untouched, including its own
  `.tl-tools` row (zoom `#tlZoom`, `#tlFit`, `#tlDur`). That row stays *inside*
  `#timelineRoot` — moving zoom into `.tl-toolbar` would require editing
  `timeline.js`'s `build()` queries; not worth it in v1. The dock therefore has two
  slim tool rows (40px ours + ~30px generated) — acceptable, and the generated row is
  where zoom belongs visually (directly above the ruler).
  Budget check: 40 + 30 + ruler 28 + lanes 44+44+36+36 + margins ≈ 266px > 236px.
  **Correction — dock height is 268px, not 236px.** Set `--tl-dock-h:268px` and
  grid row 3 to `268px`. (On ≥1600px-tall… no: keep 268 at all desktop sizes;
  the stage zone absorbs the difference via `1fr`.) Final grid rows:
  `48px minmax(0,1fr) 268px 28px`.
- `#tlScroll` scrolls horizontally only (`overflow-y:hidden` added — lanes are fixed
  height, vertical scroll in the dock is a defect). Playhead `#tlHead` and beat lines
  `#tlBeats` are positioned inside `#tlInner` as today.
- **Auto-scroll-to-playhead:** current code never scrolls `#tlScroll` during playback;
  the playhead can walk off the right edge. v1 does **not** change this (engine
  behaviour), but the spec notes it as a known gap for the engine worker's backlog —
  layout must not "fix" it by widening lanes.
- Split/Delete disabled state: **[NEW]** small addition in `renderAll()` — set
  `$('#btnSplit').disabled` / `$('#btnDelete').disabled` when `!S.selected` for Delete,
  and leave Split enabled (it already status-messages "Put the playhead inside a clip").
  Delete with nothing selected already status-messages too; disabling is a clarity
  improvement, optional in v1. If implemented, the existing click handlers stay.

### 2.7 Inspector (300px, right)

- Header: **[NEW]** `#inspTitle` — "Selected item" + type chip (`Clip` / `Music` /
  `Caption` / `Text`) derived from `S.selected.type` in `renderInspector()`
  (3-line addition at its top; it already branches on type).
- Body: the existing `#inspector` node, moved here unchanged. Its generated controls
  (`#iSpeed`, `#iTrans`, …) work untouched because `renderInspector()` binds after
  every render.
- Empty state (existing hint text) gains one line: **[NEW]** static —
  "Tip: the tool panels are on the left; this side always shows what you selected."
- The inspector **never swaps with tools.** Tool selection (§2.4) and item selection
  are independent axes. This is the core of the owner's fix.
- Export progress does **not** live here (it's in the Export panel, §3.5).

### 2.8 Status strip (28px)

`#statusBar` moves into the `status` grid row. Keep `role="status"`, the 9-second
auto-clear in `status()` unchanged, dark background. Single line, `white-space:nowrap;
overflow:hidden; text-overflow:ellipsis`, full message available via `title` attr —
**[NEW]** 1-line addition in `status()`: `statusEl.title = msg`.
When empty it renders as an empty 28px strip (do **not** collapse the row —
the current `:empty{display:none}` rule must be scoped to outside the shell, or the
grid row collapses and the stage jumps; in-shell, a stable strip is correct).

### 2.9 Compact desktop / tablet band (761–1023px)

Same grid, narrower tokens — this band exists so the shell never falls back to the
old stacked page (current CSS collapses `.editor` to 1 column at ≤1150px; that rule
is deleted):

```css
@media (min-width:761px) and (max-width:1023px){
  .app-shell{ grid-template-columns:56px 240px minmax(0,1fr) 260px; }
  .rail-btn span{ display:none }            /* icon-only rail in this band */
}
@media (min-width:761px) and (max-width:1279px){
  .topbar nav a{ display:none }             /* keep name + actions */
}
```
Inspector may be toggled: **[NEW]** `#btnInspToggle` in the timeline toolbar
(≥761px only) collapses the inspector column to `0` via a shell class
`.insp-closed{grid-template-columns:64px 288px minmax(0,1fr) 0}` + inspector
`display:none`. Default: open. This is a class toggle only.

---

## 3. Desktop tool panels — exact content map

Every block below is a **move** of an existing node (cut/paste in `index.html`),
not a rebuild. IDs, classes and event bindings survive moves because all wiring is
by ID / delegation after DOMContentLoaded (module script at end of body).

### 3.1 `media` — Media (default panel)
1. Dropzone card: `#dropZone` (`#filePick` inside its label) + hint. Unchanged.
2. Bin list: `#binList` (rendered by `renderBin()` — items keep `+ Timeline` /
   `+ Music` / `Re-link` / `↑` / `↓` / `✕` actions).
3. My Projects block: `#projectsCard` **minus** `#projName` and `#projSavedNote`
   (both moved to the top bar, §2.2) — keeps `#projList` and the bundle box
   (`#btnBundleExport`, `#bundleImport`) and its explanatory hints.
   ⚠ `renderProjects()` writes `$('#projName').value` and `$('#projSavedNote').textContent`
   by global ID lookup — moving the nodes is safe; **deleting** them is not.
   ⚠ `renderAll()` guard `projCard.contains(ae)` — `#projectsCard` must remain a
   single ancestor of `#projList` and the bundle controls. It does.

### 3.2 `audio` — Audio
1. Built-in music card: `#musicLib` (rendered list, `+ Music` buttons) + licence hint.
   ⚠ `renderBin()` looks up `#musicLib` under `.bin-col` root today — see §7.3 patch.
2. Beat grid card: `#beatBpm`, `#beatOffset`, `#btnTapTempo`, `#beatOn`, `#beatStatus`
   (tempo belongs with music; snapping affects cuts, explained in its hint — keep hint).
3. Ducking shortcut: static hint pointing to Export panel's `#expDuck`
   ("Music ducking under voices is an export setting — Export → Duck music").
   Do **not** duplicate the checkbox (single node rule).

### 3.3 `effects` — Effects & Transitions (read §0.2 first)
This panel contains only what is real today, plus clearly-labelled shortcuts:

1. **Transitions section** (real, per selected clip): static explainer —
   "Transitions belong to the selected clip." + **[NEW]** `#transClipList`:
   a simple list rendered by a small new function (in `shell.js`, subscribed via
   `onChange`) showing each clip as a row: name + current `transitionOut` badge.
   Clicking a row sets `S.selected={type:'clip',id}` and calls `changed()` —
   the *actual* controls (`#iTrans`, `#iTransDur`) then appear in the inspector,
   where they already live. No duplicate controls, no new IDs inside the inspector's
   namespace. If no clip is selected, the inspector hint already explains the flow.
2. **Silence remover** moves here? No — it rebuilds the whole timeline like Auto-Edit;
   it lives in the Auto-Edit panel (§3.6). Effects keeps transitions only in v1.
3. **Colour filters: NOT IN V1.** The panel ends with a clearly marked placeholder
   section **[NEW, static]**: "Colour filters — coming with the effects engine."
   No swatches, no sliders. Engine ticket (out of scope here, recorded so nobody
   fakes it): add `clip.filter` to `state.js` snapshot, CSS `filter:` on
   `#vidA/#vidB/#stageImg` in `Preview.render()` for live preview, and a matching
   FFmpeg chain (`eq`/`colorbalance`/`hue`) in `ffargs.segmentArgs()` so export ==
   preview. When that lands, this section becomes preset chips that set
   `clip.filter` on the selected clip and call `changed()` — the layout doesn't change.

### 3.4 `canvas` — Canvas
1. Shape selector: **`#expPreset` moves here** (label becomes "Canvas / export shape"),
   still the only node with that ID. `updateStageShape()` and the Export flow read it
   globally — safe. Its `change` listener (already in `app.js`) updates the stage
   immediately: this is the panel where the user *sees* 9:16 happen (§6, Journey 5).
2. `#guidesToggle` + `#shapeLabel` move here (from deleted `.stage-tools`).
3. Export panel cross-link: static line "Resolution is set by the shape above;
   file name and caption burn-in live under Export."

### 3.5 `export` — Export
The Export card **minus** `#expPreset`: `#expDuck`, `#expCaps`, `#expName`,
`#btnExport`, `#expProgressWrap` (`#expBar`, `#expLabel`, `#btnExpCancel`) + the
"rendering happens on your device" hint. Plus **[NEW]** `#expShapeSummary` line at
the top ("Shape: Shorts 9:16 (1080×1920) — Change" where Change is a
`<button data-goto-tool="canvas">`), updated in `renderAll()` from
`PRESETS[$('#expPreset').value].label` (2 lines; `PRESETS` is already imported in
`app.js`). Export progress therefore appears *in this panel*; if the user exports
and swaps tools, progress state persists in the node (it's the same node, just
hidden) — and `#statusBar` announces completion, which is visible from anywhere.

### 3.6 `auto` — Auto-Edit
1. Auto-Edit card, unchanged: `#aeMusicSel`, `#aeTargetSel`, `#btnAutoEdit`,
   replace-timeline warning. (`#aeModal` stays at body level.)
2. Silence remover card, unchanged: `#silPad`, `#btnSilence`, `#silStatus`.

### 3.7 `captions` — Captions
The whole Captions card, unchanged, in this order: action row (`#capAdd`,
`.srt` import label/`#capSrtImport`, `#capSrtExport`), `#capList`, style block
(`#capPreset`, `#capSize`, `#capColor`, `#capBg`, `#capPos`), speech box
(`#spClipSel`, `#spLang`, `#btnSpeech`).
⚠ Keep an ancestor with class `card` around it (§0.2 focus guard) — retain
`class="card tool-panel"` on the section itself; that satisfies `closest('.card')`.

### 3.8 `text` — Text
1. `#txtAdd` button (unchanged; adds at playhead and selects the new text item,
   so the inspector immediately shows its `#iText/#iPos/#iSize/#iColor`).
2. **[NEW]** `#textList` — mirror of `#capList` behaviour for `S.texts`: rows
   (start time + first line), click → select + `preview.seek(start)`.
   Small new render in `shell.js` via `onChange` (~25 lines, modelled on
   `renderCaptionsPanel()`'s list half). v1 may ship without it — `#txtAdd` +
   timeline selection is functional — but CapCut parity expects a text list;
   mark v1.1 if time is short. Do not let its absence block the shell.

---

## 4. Mobile shell (≤760px)

CapCut-mobile model: **stage pinned to the top, timeline directly under it, tools in a
bottom bar, panels as bottom sheets over the lower half. The stage never moves,
never resizes, and is never covered by a sheet.**

### 4.1 Portrait grid (default)

```css
@media (max-width:760px){
  .app-shell{
    height:100dvh; overflow:hidden; display:grid;
    grid-template-columns: 1fr;
    grid-template-rows: 48px 52dvh minmax(0,1fr) 60px;
    grid-template-areas: "topbar" "stage" "timeline" "toolbar";
  }
}
```
Exact budget on a 390×844 phone (844px tall):

| Region | Height | Notes |
|---|---|---|
| Top bar | 48px (5.7dvh) | Brand mark (icon only), `#projName` (flex, truncated), `#btnNew` (icon button), **Export text button** (`#btnExportJump`) — always visible |
| Stage zone | **52dvh = 439px** | Video letterboxed inside via the same §2.5 sizing code; transport (44px) is an **overlay** at the stage's bottom edge (gradient scrim), not a separate row — so the video gets the full 52dvh |
| Timeline dock | remaining ≈ **253px (30dvh)** | Timeline toolbar 40px (`#btnSplit`, `#btnDelete`, `#tlSelLabel`) + `#timelineRoot`: generated `.tl-tools` row compacts to zoom-only, ruler 28 + 4 lanes. Lane labels shrink: `.tl-label{width:44px}` — ⚠ `timeline.js` hard-codes 76px in JS positioning, so labels must stay 76px in the DOM layout *or* the JS constant changes. **Spec: keep 76px.** Squeeze comes from lane heights instead: video 40, audio 36, caption 30, text 30 (CSS only, blocks are `top:3px;bottom:3px` so they adapt) |
| Bottom tool bar | 60px | §4.3 |
| Status | — | `#statusBar` becomes a **toast**: `position:absolute` inside the shell, bottom: 68px (above tool bar), left/right 12px, rounded, `z-index:40`; `:empty{display:none}` is *correct here* (shell uses absolute, not grid, for it on mobile) |

Stage sizing note: 52dvh is the *zone*. A 16:9 video in a 390px-wide zone is 219px
tall and letterboxes vertically inside 439px — that looks empty. CapCut solves this
by letting the zone hug the video for landscape content. **Rule:** the zone stays
52dvh (timeline position must never jump when the shape changes — stability beats
fullness), the video is centred, and the surround is the deep `#0d1512`. For
`shorts` (9:16) the video fills the zone height (439px → width 247px, centred).
Transport overlay + `#timeLabel` sit on the scrim. This is a deliberate trade-off,
recorded here so it isn't "fixed" later into a jumping timeline.

### 4.2 Bottom sheets (tool panels + inspector)

- All `.tool-panel`s and the inspector become **one sheet container**:
  **[NEW]** `<div class="sheet" id="sheet">` with header (drag handle visual,
  panel title, ✕ close button **[NEW]** `#sheetClose`, 44px) and a body into which
  the active panel node is *shown* (panels stay in place in the DOM; on mobile CSS
  re-parents visually via `position` — see implementation note below).
- Sheet geometry: `position:absolute; left:0; right:0; bottom:60px` (sits on top of
  the timeline dock, under nothing else), **height: 38dvh default, max 46dvh**,
  `border-radius:16px 16px 0 0`, shadow up, `z-index:30`, body `overflow-y:auto`.
  It covers the timeline dock and the tool bar's top edge — **never the stage**
  (stage zone ends at 48px + 52dvh; sheet top is at 100dvh − 60px − 46dvh(max) =
  clears the stage on any screen ≥640px tall; on shorter screens cap sheet at
  `calc(100dvh - 48px - 52dvh - 60px + 46dvh)`… simpler hard rule:
  `max-height: calc(100dvh - 48px - 52dvh)` so the sheet can *touch* but never
  overlap the stage zone).
- Implementation without DOM re-parenting: on mobile, `.panel-stack` itself is
  styled as the sheet (`position:absolute; …`) and the active `.tool-panel` shows
  inside it; the inspector gets the same treatment as a second sheet element with
  higher `z-index` (35) — only one sheet open at a time: opening one closes the other
  (controller enforces, §7.2). On desktop both are ordinary grid children.
  CSS-only repositioning of grid children with `position:absolute` inside the
  `position:relative` shell is the mechanism — no JS node moves.
- Open triggers: tapping a tool-bar item toggles its sheet (tap again / ✕ / tap
  stage-zone scrim area closes). Selecting a timeline item opens the **inspector
  sheet at 32dvh** (shorter — it's usually 3–5 controls) with the same ✕;
  user can dismiss it and the selection persists (timeline `.sel` outline +
  `#tlSelLabel` keep showing what's selected).
- Sheets do **not** push layout: stage and timeline keep their grid geometry
  whether a sheet is open or not. No animation longer than 180ms; honour
  `prefers-reduced-motion` (existing global rule covers it if transition-based).

### 4.3 Bottom tool bar (60px)

Horizontal scroll row, `overflow-x:auto`, `scrollbar-width:none`, items 64px wide,
**every target ≥44×44px** (bar is 60px tall; buttons fill it). Order mirrors desktop
rail: Media · Text · Captions · Audio · Effects · Canvas · Auto-Edit · Export.
These are the **same** `[data-tool]` buttons conceptually — but a node can't be in
both the rail and the bar. **Spec: one set of buttons, two containers are forbidden.**
Solution: the rail itself is repositioned on mobile — `.tool-rail` becomes
`grid-area:toolbar`, `flex-direction:row; overflow-x:auto`. One DOM set,
`#btnExportJump` in the top bar is the second export affordance. Active-tool
styling (accent underline on mobile / left bar on desktop) switches by breakpoint.

### 4.4 Export reachability (≤2 taps, mobile)
From anywhere: **Tap 1** — `Export` in the top bar (always visible) → export sheet
opens. **Tap 2** — `#btnExport` inside it. (Via tool bar it's also 2: Export item →
`#btnExport`.) Desktop: top bar Export CTA → panel swap + focus → click `#btnExport`
= 2 clicks. ✔

### 4.5 Landscape phone (`max-height:500px`, or `orientation:landscape and max-width:900px`)

```css
grid-template-columns: 52vw 1fr;
grid-template-rows: 40px minmax(0,1fr) 52px;
areas: "topbar topbar" "stage timeline" "toolbar toolbar";
```
- Stage zone is the left column (52vw × available height ≈ 100dvh−92px): a 16:9
  video fits almost exactly; a 9:16 video letterboxes by height — correct.
- Timeline dock becomes the right column, full height of row 2; `#tlScroll` scrolls
  horizontally within that narrower width (zoom Fit, `#tlFit`, becomes important —
  it already exists).
- Tool bar: 52px tall row, same horizontal scroll.
- Sheets open from the right: `left:auto; width:48vw; top:40px; bottom:52px;
  height:auto` (side sheet), never covering the stage column.
- Top bar compacts to 40px: brand icon + name field + Export; nav links and
  `#btnNew` hide (New project is also reachable… it isn't elsewhere — acceptable:
  landscape is an editing posture, and `#btnNew` returns in portrait. Record as
  known trade-off, not a bug.)

### 4.6 Breakpoint summary
| Width | Shell |
|---|---|
| ≥1280px | §2 full (rail labels, topbar links, inspector 300px) |
| 1024–1279px | §2, topbar links hidden |
| 761–1023px | §2.9 compact (rail 56 icon-only, panel 240, inspector 260, toggleable) |
| ≤760px portrait | §4.1–4.4 |
| ≤900px landscape, height ≤500px | §4.5 |

The old `@media (max-width:1150px){.editor{grid-template-columns:1fr}}` rule is
**deleted** — stacking is the disease this rebuild cures.

---

## 5. Interaction rules (the contract)

- **R1 — Tool ≠ selection.** Clicking a rail/tool-bar item swaps *only* the panel
  (desktop) or opens *only* that tool's sheet (mobile). It must not change
  `S.selected`, the playhead, the stage, or the inspector's content.
- **R2 — Selection ≠ tool.** Clicking/dragging a timeline block, a caption row, a
  bin "+ Timeline" action, or a transitions-list row sets `S.selected`; the
  inspector updates (already via `renderAll()`); the active tool panel does **not**
  change on desktop. On mobile, selection additionally opens the inspector sheet
  (§4.2) — that's presentation, not a tool change.
- **R3 — Playhead actions live in the timeline toolbar.** Split (`#btnSplit`,
  acts at `preview.t` on `S.clips`, beat-snap aware) and Delete (`#btnDelete` →
  `deleteSelected()`) sit directly above the ruler on both form factors.
  Keyboard stays global and unchanged: Space = play/pause, Delete/Backspace =
  delete selected (guarded when typing in inputs — existing handler).
- **R4 — The stage is inert layout.** No control may resize, move or cover the
  stage zone (desktop: ever; mobile: sheets are capped per §4.2). Changing
  `#expPreset` changes the *video inside* the zone (letterbox/crop per
  `dataset.fit`), never the zone.
- **R5 — One node per control.** Any setting exists exactly once in the DOM
  (`#expPreset` in Canvas, `#expDuck` in Export, `#iTrans` only inside the
  generated inspector). Cross-references are buttons that swap the panel
  (`data-goto-tool`), never duplicated inputs. (Duplicate IDs would silently
  break every `$('#…')` lookup in `app.js`.)
- **R6 — No `changed()` from the shell.** Panel swaps, sheet open/close, inspector
  collapse are class/attribute toggles in `shell.js` only. `changed()` is reserved
  for edit mutations (it re-renders bin, timeline, inspector, captions and
  autosaves after 400ms — firing it on a tab swap would destroy panel focus and
  scroll positions).
- **R7 — Scroll budget.** Desktop: panel (1), inspector (1), `#tlScroll` horizontal
  (1), `#binList`/`#capList` inner lists keep their own `overflow:auto` (they're
  inside panels — fine). Page itself: only below the shell. Mobile: sheet body (1),
  `#tlScroll` (1), tool bar horizontal (1). **Zero** other scroll containers.
- **R8 — Status is always visible.** Every existing `status()` call site keeps
  working; the strip (desktop) / toast (mobile) is the single feedback channel,
  including export completion and Auto-Edit errors.
- **R9 — Focus survival.** Because panels are `display:none`-swapped (not
  re-rendered), in-progress typing in `#capList`-adjacent style controls, `#projName`,
  `#expName` etc. survives tool swaps. `renderAll()`'s existing focus guards keep
  working as long as §0.2's ancestor conditions hold.
- **R10 — 44px rule.** On `pointer:coarse`, all interactive targets ≥44px
  (existing CSS already enforces `.btn{min-height:44px}` etc. — extend the same
  block with `.rail-btn`, `.tl-toolbar .btn`, sheet close, tool-bar buttons).

---

## 6. The five owner journeys, click-by-click

Notation: **D** = desktop ≥1024, **M** = mobile ≤760 portrait. "0 scrolls" is literal.

### Journey 1 — Add captions
**D:** (1) Click **Captions** in rail → captions panel swaps in (stage untouched).
(2) Play/scrub to the moment (transport + ruler seek — both visible).
(3) Click `#capAdd` "+ At playhead" → cue created *and selected* (`captions.js` sets
`S.selected`) → inspector (right, already on screen) shows its text field.
(4) Type text in inspector `#iText` → `changed()` on change; preview overlay
`#capOverlay` shows it at the playhead on next render.
(5) Style without moving: the style block (`#capPreset/#capSize/#capColor/#capBg/
#capPos`) is *in the same panel*, below the list — panel scroll only if the list is
long (internal, allowed R7). Import path: `#capSrtImport` label, same panel.
Speech path: `#spClipSel` → `#spLang` → `#btnSpeech`, same panel.
**Total: 0 page scrolls, eyes never leave the top viewport.**
**M:** (1) Tap **Captions** in bottom bar → sheet (38dvh) opens over the timeline;
stage (52dvh) still fully visible. (2) Close sheet (✕) to use the ruler, or scrub via
transport overlay on the stage — seek first, *then* open Captions.
(Order note: on mobile, do the seek before opening the sheet, since the sheet covers
the timeline dock. The transport seek bar `#seekBar` is on the stage overlay and
remains usable with the sheet open — either order works.)
(3) Tap `#capAdd` → cue selected → sheet swaps to **inspector sheet** (32dvh) with
the text field (controller: selection on mobile replaces the open sheet, §7.2).
(4) Type, tap ✕. Caption visible on stage overlay throughout. **0 page scrolls.**

### Journey 2 — Change a clip's speed
**D:** (1) Click the clip block on the Video lane → `.sel` outline on the block,
`#tlSelLabel` names it, inspector shows clip controls.
(2) In the inspector, open `#iSpeed` select → choose `1.5×` → `changed()` fires:
timeline block width shrinks truthfully (`clipLen()` divides by speed), total
duration in `#tlDur` updates, preview honours `playbackRate`.
(3) Press Space → hear/see it at the new speed. **2 clicks + 1 keypress, 0 scrolls.**
Note: speed lives *only* in the inspector — there is deliberately no Speed tool in
the rail; selection-first is the model.
**M:** (1) Tap clip block → inspector sheet opens with `#iSpeed`.
(2) Choose `1.5×` in the select (native picker). Sheet stays open; block behind it
resized — dismiss sheet (✕) to see the timeline, stage never moved. **0 scrolls.**

### Journey 3 — Add music
**D:** (1) Click **Audio** in rail → panel shows `#musicLib`.
(2) Click a loop's `+ Music` → `bin.js` adds it (`addBuiltinMusic` +
`S.audioClips.push`, loop on, volume 0.8) → Music lane block appears in the dock
*below the stage, already on screen*; status strip confirms with the CC credit line.
(3) Optional: click the music block → inspector shows `#iStart/#iSpan/#iVol/#iLoop`.
(4) Own music instead: **Media** panel → drop/pick the audio file → bin row's
`+ Music` (same result). Beat grid (same Audio panel): set `#beatBpm` or
`#btnTapTempo`, tick `#beatOn` → beat lines draw on the timeline (`#tlBeats`).
**0 scrolls.**
**M:** (1) Tap **Audio** → sheet with `#musicLib`. (2) Tap `+ Music` → sheet can
stay open; status toast confirms; close sheet → block is on the Music lane.
(3) Tap the block → inspector sheet for volume/loop. **0 scrolls.**

### Journey 4 — Apply a filter  ⚠ read carefully
**There is no colour filter in the current engine (§0.2).** The honest v1 journey
is the one visual effect that exists — a transition — plus the reserved panel:
**D (v1, transitions):** (1) Click **Effects** in rail. (2) In `#transClipList`,
click the clip row → it becomes `S.selected`. (3) Inspector (visible simultaneously)
→ `#iTrans` → choose *Crossfade*; set `#iTransDur` → preview crossfades at the join
(`Preview` dual-player) and export uses the same xfade (`ffargs.joinArgs`) —
preview == export, own-result satisfied.
**D (colour filter, post-engine-ticket):** same shape — Effects panel gains preset
chips; click clip row → click chip → `clip.filter` set → stage updates via CSS
filter in `Preview.render()`; export applies the matching FFmpeg chain.
**The layout in this spec already supports that journey with zero structural change.**
**M:** (1) Tap **Effects** → sheet with clip list. (2) Tap clip row → sheet swaps to
inspector sheet → `#iTrans` select → *Crossfade*. **0 scrolls.**
⛔ Forbidden: shipping colour swatches in v1 that set nothing, or that set a CSS
filter on preview without the `ffargs` counterpart (preview would lie about export).

### Journey 5 — Export 9:16 (Shorts)
**D:** (1) Click **Canvas** in rail. (2) In `#expPreset` choose
*Shorts 9:16 (1080×1920)* → `change` → `updateStageShape()`: the stage video
immediately becomes portrait, centre-cropped (`dataset.fit='crop'`), safe guides
redraw *including the Shorts platform-UI bottom strip* (`safeZoneRects('shorts')`),
`#shapeLabel` states "export renders exactly 1080×1920". The user *sees their own
video* in 9:16 before exporting — own-result satisfied at the decision point.
(3) Reposition-check captions/text against the guides (timeline + stage, both visible).
(4) Click **Export** (top bar CTA or rail) → export panel: shape summary confirms
9:16; set `#expName`, confirm `#expCaps`/`#expDuck`. (5) Click `#btnExport` →
`#expProgressWrap` progress bar runs in-panel; completion announced in the status
strip. **0 scrolls, 5 clicks.**
**M:** (1) Tap **Canvas** → sheet. (2) `#expPreset` → *Shorts 9:16* → sheet is
below the stage; the video above it visibly turns portrait *while the sheet is
open* (this is why sheets may never cover the stage). (3) ✕ sheet.
(4) Tap **Export** in the top bar (tap 1 of 2) → export sheet → tap `#btnExport`
(tap 2). Progress in-sheet; toast announces completion. **0 scrolls.**

---

## 7. Implementation notes for the engine worker

### 7.1 DOM move map (cut/paste in `index.html`, in this order)
| # | Node(s) | From | To |
|---|---|---|---|
| 1 | `header.topbar` | body top | `.app-shell` `topbar` area (first child) |
| 2 | `#projName`, `#projSavedNote` | `#projectsCard` | top bar (after brand) |
| 3 | `.hero` content (h1/sub/badges/proof) | above editor | new `<section class="intro">` **below** shell; delete `.hero-panel` and the `.hero` section shell itself |
| 4 | `.ad-slot[data-slot="page-top"]` | above editor | below `.intro` (outside shell) |
| 5 | `.bin-col` card 1 (`#dropZone…#binList`) | left column | panel `media` |
| 6 | `#projectsCard` (minus #2's nodes) | left column | panel `media`, after bin |
| 7 | music card (`#musicLib`) | left column | panel `audio` |
| 8 | beat grid card | right column | panel `audio`, after music |
| 9 | captions card (whole) | right column | panel `captions` (keep class `card`) |
| 10 | text card (`#txtAdd`) | right column | panel `text` |
| 11 | auto-edit card + silence card | right column | panel `auto` |
| 12 | `#expPreset` + label | export card | panel `canvas` (+ `#guidesToggle`, `#shapeLabel` from `.stage-tools`; delete `.stage-tools`) |
| 13 | export card (remainder) | right column | panel `export` (+ new `#expShapeSummary`) |
| 14 | `#inspector` + its card header | right column | inspector region (header becomes `#inspTitle` block) |
| 15 | `#stage` + `.transport` | centre column | stage zone (§2.5); `#btnSplit`/`#btnDelete` **out** of transport → `.tl-toolbar` |
| 16 | `#timelineRoot` + `.tl-hint` | centre column | timeline dock (hint text into `.tl-toolbar`) |
| 17 | `#statusBar` | after `main` | shell `status` row (desktop) / absolute toast (mobile CSS) |
| 18 | `main.editor` element itself | — | replaced by `.app-shell` grid + rail/panel markup **[NEW]**; keep `id="editor"` on the shell |
| 19 | `.explainer`, `.fleet-dir`, `.sisters`, `page-bottom` slot, `.closing`, `footer`, `#aeModal` | — | **unchanged**, below shell |

New markup to author: `.tool-rail` with 8 `[data-tool]` buttons, `.panel-stack`
with 7 `<section class="tool-panel" data-panel="…">` wrappers (media, text, captions,
audio, effects, canvas, auto) + export panel, `.tl-toolbar` (+ `#tlSelLabel`),
`#btnExportJump`, `#expShapeSummary`, `#transClipList` container, sheet header/close
for mobile (can be one **[NEW]** `.sheet-head` element shown only ≤760px inside
`.panel-stack` and one in the inspector region).

### 7.2 JS rewiring — minimal, one new file
**New file `assets/js/shell.js` (~120 lines), imported by `app.js` last. Nothing else
is new.** It owns presentation state only:

```js
// Panel-swap controller
export function selectTool(name){ … }
// - sets aria-pressed on [data-tool] buttons, [data-active] on the matching
//   [data-panel], on mobile opens the sheet; on desktop just swaps.
// - binds: rail/tool-bar buttons, [data-goto-tool] buttons, #btnExportJump
//   (-> selectTool('export') + focus #btnExport after swap), #sheetClose(s).
// - NEVER calls changed(). NEVER touches S.* except reading S.selected.
//
// Selection presentation (subscribe via onChange from state.js):
// - #tlSelLabel text: type + media name / caption first line / "Nothing selected"
// - #inspTitle type chip
// - #expShapeSummary from PRESETS[$('#expPreset').value]
// - #transClipList rows (Effects panel) -> click sets S.selected + changed()
//   (this one DOES mutate selection, so it calls changed() — it is an edit
//   action, not a shell toggle; keep it in its own function so R6 stays auditable)
// - mobile only: if S.selected changed to a non-null value, open inspector sheet;
//   if a tool sheet is open, close it first (one sheet at a time).
```

Existing JS that must keep working untouched: `Preview` construction (same element
IDs), `Timeline` construction on `#timelineRoot`, all `app.js` listeners (they bind
by ID at module load — nodes must exist by then; the module script stays at the end
of `<body>` and panels are `display:none`, **not** `hidden`-removed or lazy-built:
`wireCaptionsPanel()` etc. call `querySelector` at boot and will throw on missing
nodes. **All panels exist in the initial HTML, visible or not.**)

### 7.3 Required small patches to existing files (complete list)
1. `app.js` — selector roots (recommended option): change
   `document.querySelector('.bin-col')` → `document`, and both
   `document.querySelector('.tools-col')` call sites → `document`.
   (`renderBin(root,…)`/`renderCaptionsPanel(root,…)`/`wireCaptionsPanel(root,…)`
   only use `root.querySelector('#id')`; `document` is a drop-in root.)
   Alternative: keep a `.bin-col` class on the media panel and a `.tools-col` class
   on a common ancestor — impossible once panels are siblings, so the patch is the
   honest route. Also delete the now-dead `binRoot` variable or repoint it.
   ⚠ `renderAll()`'s captions guard `capCard.closest('.card')` — with `document` as
   root nothing changes there, but the captions section **must keep class `card`**
   (§3.7). Add a boot smoke check: load page, assert no console errors.
2. `app.js` — `updateStageShape()`: replace the `maxWidth` 400/560 assignments with
   the wrapper-based exact sizing (§2.5) + a `ResizeObserver` on `.stage-wrap`
   calling `updateStageShape()`. Keep everything else (aspectRatio, dataset.fit,
   guides rebuild, `#shapeLabel` text).
3. `app.js` — `status()`: add `statusEl.title = msg` (1 line).
4. `app.js` — `renderInspector()`: set `#inspTitle` chip text (guard `if (el2)` —
   or fold this into `shell.js`'s `onChange` subscriber and skip touching
   `renderInspector()` entirely; **preferred: shell.js only**, zero app.js changes
   beyond #1–#3).
5. `style.css` — delete: `.editor` grid + its ≤1150px collapse, `.hero*` rules
   (replaced by `.intro` band styles), `.stage-tools`, `.topbar{position:sticky}`,
   `.status-bar{position:sticky}` + its global `:empty` rule (re-scope per §2.8/§4.1),
   the ≤640px `.transport` tweaks that assume page flow. Add: shell grid, rail,
   panels, stage zone, tl-dock/toolbar, inspector region, sheet + tool-bar mobile
   blocks, §4.5 landscape block, R10 coarse-pointer additions. Keep all component
   styles (`.card`, `.btn`, `.blk`, lanes, overlays, safe-guides) — they are
   layout-independent. `--tl-dock-h:268px` token.
6. `index.html` — the moves in §7.1 + new markup in §7.1's last paragraph.
   `<main>` semantics: make the shell `<main class="app-shell" id="editor">` —
   one landmark, and the SEO sections stay outside it.

### 7.4 Risks & traps (ranked)
1. **Boot crash from a missing node.** All wiring runs at module load by ID.
   Any panel built lazily/by JS template = crash. Mitigation: static HTML for all
   panels; boot smoke test in the existing test habit (`tools/browser-proof.mjs`
   pattern) asserting zero console errors and that `#btnExport`, `#capAdd`,
   `#btnAutoEdit` exist.
2. **`renderAll()` focus guards.** Moving nodes is safe; renaming/removing the
   `.card` ancestor of `#capList` throws on every `changed()`. Keep the class.
   Also `renderProjects()` early-returns if `#projectsCard` is absent — it must
   exist (it does, in Media panel).
3. **Duplicate IDs during the move.** Especially `#expPreset` (Canvas vs Export)
   and the inspector's dynamic `#i…` IDs (Effects panel must not copy them).
   R5 exists because `$('#expPreset')` silently returns the first match.
4. **Grid blowout.** Forgetting `minmax(0,1fr)`/`min-width:0` on the stage column
   or `#tlScroll` makes the shell wider than the viewport — looks like "page
   scroll is back". Test at 1024px with a long file name in the bin.
5. **Stage sizing regression.** The current `maxWidth` hack + new flex wrapper can
   double-constrain portrait shapes. §7.3 patch #2 replaces it wholesale —
   don't layer both. Verify all 4 presets × {empty, 16:9 source, 9:16 source}.
6. **Timeline 76px constant.** Any CSS that changes `.tl-label` width desyncs
   ruler ticks, playhead and drag math (all computed with literal `76` in
   `timeline.js`). Leave it; if a future change wants 44px mobile labels, it's a
   JS+CSS change in `timeline.js` (introduce `this.labelW`), out of scope here.
7. **Sheet-over-stage on short screens.** Enforce the §4.2 `max-height` cap in CSS,
   test at 360×640 (small Android) — the worst case.
8. **`100dvh` on mobile browsers.** Use `dvh` (not `vh`) everywhere in the shell;
   fallback line `height:100vh; height:100dvh;` for older engines. The shell must
   not use `position:fixed` to fake it (breaks the below-shell document flow).
9. **Ads script.** `ads.js` targets `[data-slot]` — slots moved but IDs/`data-slot`
   values unchanged; verify no slot ends up inside `.app-shell` after the move
   (a DOM assertion in the smoke test: `!document.querySelector('.app-shell .ad-slot')`).
10. **Auto-Edit modal & export while panel hidden.** `#aeModal` is body-level fixed —
    unaffected. Export continues while its panel is `display:none` (timers/DOM
    updates don't care); completion reaches the user via `#statusBar`. ✔ by design.
11. **Keyboard Space** scrolls the page when focus is on `<body>` below the shell —
    the existing handler `preventDefault()`s Space outside form controls, so this
    already can't happen while the app is focused; unchanged.

### 7.5 Acceptance checklist (owner's rendered-eye test, made mechanical)
- [ ] At 1440×900 and 390×844: load page → editor fully usable with **zero** scrolling;
      stage, timeline, tool access all in the first viewport.
- [ ] All 5 journeys in §6 pass on desktop + mobile, timed, with the stage visible
      at every step (screen-record it; if the stage ever leaves the frame, fail).
- [ ] Switching every rail tool 20×: stage size/pixels unchanged, playhead unchanged,
      selection unchanged, no console errors, panel scroll positions preserved.
- [ ] Selecting each of the 4 item types updates inspector + `#tlSelLabel`; Delete
      and Split work from the timeline toolbar on both form factors.
- [ ] 9:16 journey: preview == exported MP4 shape (1080×1920) — reuse the existing
      export proof (`tools/export-proof.mjs`).
- [ ] No `.ad-slot` inside `.app-shell`; below-shell page (intro/explainer/fleet/
      sisters/closing/footer) visually unchanged apart from the demoted intro band.
- [ ] Boot smoke: zero console errors; all §0.1 IDs present exactly once
      (`document.querySelectorAll('#expPreset').length === 1`, etc.).
