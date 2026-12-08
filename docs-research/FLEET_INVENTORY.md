# Fleet Editor Inventory — for the CutMint CapCut-class rebuild ("combine all editors")

Owner order, 8 Dec 2026. Read-only inventory compiled 8 Dec 2026 (PKT) from source, at file/function level.
Repos inventoried:

| Editor | Repo | Live identity in repo |
|---|---|---|
| CutMint (BASE) | `~/workspace/cutmint` | `https://cutmint.pages.dev`, GA4 `G-6K6K2BD7PW` |
| ClipMint (Studio engine) | `~/workspace/quickearn` — the ClipMint service site; the editor is the "Studio" under `assets/js/studio/` + `studio.html`, also embedded in `index.html` | `https://clipmint-580.pages.dev`, colour `#7C3AED` |
| SoundMint | `~/workspace/soundmint` | `https://soundmint-b7t.pages.dev` |
| PhotoMint | `~/workspace/photomint` | `https://photomint.pages.dev` |

**Verdict key:** `drop-in` = copy file/function, at most rename/import-path · `adapt` = lift algorithm/constants, rewire to CutMint state/args · `rewrite` = concept only, new code needed · `skip` = do not merge (duplicate, off-product, or worse than base).
**Licence key:** all four repos' own code is WebMint-fleet code (no third-party licence in-repo except as noted). Third-party items are flagged per row.

> ⚠️ Correction to the brief's assumption: **ClipMint has no explicit 9:16 safe-zone model.** No safe-zone rects, platform-UI zones, or TikTok/Reels overlays exist in `quickearn` (grep-verified). Its safety is *implicit* — caption `marginV` (170–210 px at 720 wide) and hook placement keep text off the platform UI. The explicit safe-zone system already lives in **CutMint** (`ffargs.js:safeZoneRects`, §1.3). Do not plan a "port the safe zones from ClipMint" task; plan "keep CutMint's, tune its 9:16 bottom zone using ClipMint's caption margins".

---

## 1. CUTMINT — the base (`~/workspace/cutmint/assets/js/`, 16 modules, ~2,779 lines + `index.html` 324 lines)

### 1.1 Module-by-module

| File (lines) | What it does — key exports | Deps | Verdict for rebuild |
|---|---|---|---|
| `core.js` (314) | **Pure logic, no DOM.** `clamp/round3/fmtTime/fmtClock`; loudness/silence: `loudnessWindows(samples,sr,winSec)`, `silentRegions(windows,-45dB,0.35s)`, `silenceFraction`, `meanDb`; beats: `detectBeats` (onset autocorrelation 60–180 BPM + phase search), `snapToBeat`; scoring: `scoreSegments` (0.45 loud + 0.45 motion − 0.55 silence), `selectEdit` (strongest-opener, 40%-per-clip cap pass + relax pass, beat-snapped ends); SRT: `srtTimeToSec/secToSrtTime/parseSrt/toSrt`; captions: `CAPTION_STYLE_PRESETS` (classic/pop/minimal), `applyCaptionPreset`, `toAss` (PlayRes 1280×720, libass reference), `assEscape`; silence removal: `keepRanges`; transitions/EDL: `transitionOverlap`, `edlDurationT`, `edlDuration`, `edlLocate` | none | **Keep verbatim — GOLD (§5).** Unit-tested (`tests/run-tests.mjs`) |
| `state.js` (205) | State model + autosave + My Projects wiring (§1.2). `S`, `files: Map<mediaId,{file,url}>`, `uid()`, `onChange/changed()` (400 ms debounced `save()`), `mediaById/clipLen/audioSpan/clipStarts/timelineDuration/clipAtTime`, `snapshot()/applyData()`, `save()/load()/listSavedProjects()/openProject()/deleteSavedProject()`, `exportBundleText()/importBundleText()`, `resetProject()`, `persistOk` | `core.js:transitionOverlap`, `projects.js`, `bundle.js` | **Keep — GOLD.** New UI must bind to this, not replace it |
| `ffargs.js` (201) | **Pure FFmpeg arg builders** (browser + Node proof run identical arrays). `PRESETS` {p720 1280×720, p1080 1920×1080, square 1080×1080, shorts 1080×1920}, `presetDims`, `safeZoneRects`, `fitFilter`, `segmentArgs` (+ silent/image variant), `joinArgs`, `finalPassArgs`, `extractAudioArgs` — detail §1.3 | `core.js:clamp` | **Keep — GOLD (§5)** |
| `ffwrap.js` (93) | Lazy FFmpeg.wasm loader. Pinned jsDelivr: `@ffmpeg/ffmpeg 0.12.15`, `@ffmpeg/util 0.12.2`, `@ffmpeg/core 0.12.10` (~32 MB, loaded only on analysis/export). `loadEngine/setProgress/exec/writeFile/readFile/deleteFile/fileExists/probeFilters/cancelCurrent/engineReady`, `FF_VERSIONS`. Class worker is **vendored same-origin** (`assets/js/ffworker/{worker,const,errors}.js`, MIT © FFmpeg.wasm authors, unmodified) because the ESM worker's relative imports die inside a blob URL | CDN + vendored worker | **Keep — GOLD.** ClipMint's copy is the same file (§2.6) |
| `export.js` (202) | `runExport({preset,burnCaptions,duck,filename,ui})` — the MP4 pipeline (§1.3). Owns canvas PNG drawing: `drawCaptionPng`, `drawTextPng`, `wrapText`, `canvasPng` | `state, core, ffargs, ffwrap, analysis:mediaBytes` | **Keep — GOLD (PNG path)** |
| `captions.js` (128) | Caption panel UI: `renderCaptionsPanel/wireCaptionsPanel` (list, size/colour/bg/position, preset select, add-at-playhead, SRT import/export) + `startSpeechCaptions/speechAvailable` — Web Speech API, mic-listens-while-clip-plays-aloud, phrases timed by word count ÷ 2.6 wps, cues editable. Languages in UI: en-US/en-GB/ur-PK/hi-IN/ar-SA/es-ES/fr-FR | `state, core, timeline:escapeHtml` | Keep; merge ClipMint's word-level model into it (§2.2) — adapt |
| `analysis.js` (144) | Per-file analysis: `analyseMedia(media,ctl)` — FFmpeg-extract mono 16 kHz WAV → `decodeAudioData` → loudness/silences (+beats for audio); motion by stepping a muted `<video>` over 64×36 canvas frame-diffs (6–160 samples); `analyseMusic`, `mediaBytes` (File or fetch for built-ins) | `core, ffwrap, ffargs, state:files` | Keep; add ClipMint `sceneChanges` + waveform (§2.4) |
| `autoedit.js` (135) | `runAutoEdit({musicId,targetSec,modal,status})` — analyse all videos → `scoreSegments` → music beats → `selectEdit` → replaces timeline with ordinary clips; auto-adds music bed, sets `duckMusic` only if speech-level audio (`meanDb > −42`); targets 30/60/180 s/∞ (`TARGETS`). `removeSilence({padding,status,onProgress})` — `keepRanges` per clip, splits clips, preserves last fragment's transition | `state, core, analysis, timeline` | Keep |
| `beatgrid.js` (64) | Pure: `MIN/MAX_BPM 30/300`, `validBpm/beatInterval/gridBeats/snapToGrid/snapCut/bpmFromTaps` (200–2000 ms intervals, last 8). **Grid OFF by default; `snapCut` is the single gate** — off means nothing moves | `core:round3` | Keep verbatim |
| `bin.js` (158) | Media bin: `MAX_FILES=200`, `addFiles` (kind sniff by MIME+ext, metadata probe, **re-link: missing item adopts a file only on exact name+size**), `removeMedia`, `renderBin`, `addBuiltinMusic`, `BUILTIN_MUSIC` (6 tracks, §1.4) | `state, core, timeline` | Keep |
| `timeline.js` (208) | `class Timeline` — ruler + 4 lanes (Video/Music/Captions/Text), zoom 2–80 px/s + Fit, click-ruler seek, drag body = move/reorder, edge handles = trim, beat-grid overlay drawn only when enabled, playhead. `escapeHtml` (shared) | `state, core, beatgrid` | Keep engine; this is the component the new CapCut layout most likely restyles — preserve its drag/trim semantics + tests' assumptions |
| `preview.js` (195) | `class Preview` — **dual stacked `<video>`** (A front / B transition layer) + `<img>` layer + one `<audio>` for music; crossfade by opacity, dip-to-black fades front out then back in; DOM caption/text overlays styled identically to export PNGs; rAF transport, `render(t)/seek/play/pause` | `state, core` | Keep — preview≡export parity depends on it |
| `projects.js` (87) | Pure store logic: `PROJECTS_KEY='cutmint-projects-v2'`, `LEGACY_KEY='cutmint-project-v1'`, `MAX_PROJECTS=20`, `emptyStore/parseStore/serializeStore/findProject/upsertProject` (newest-first, evicts oldest non-active past 20), `removeProject/summarizeProject/listSummaries/migrateLegacy` | none | **Keep — GOLD (§5)** |
| `bundle.js` (116) | Pure bundle format (§1.2/§5): `BUNDLE_KIND='cutmint-project'`, `BUNDLE_VERSION=1`, `makeBundle/serializeBundle/bundleFilename/parseBundle/requiredFiles/checkRelink` | none | **Keep — GOLD (§5)** |
| `app.js` (484) | Orchestration/UI glue: boot + `load()` restore, `renderAll()` on `onChange`, inspector (§1.5), Auto-Edit/silence/beat/bundle/export wiring, stage shape + safe-guide rendering, Smartlink-on-export is in `export.js` not here | all above | Rewrite the *layout wiring* freely; keep the handler logic |
| `ads.js` (45) | Adsterra loader: `window.ADS_CONFIG.slots` = `page-top` (728×90) + `page-bottom` (300×250 + native container), same invoke key for both; injects "Advertisement" label, re-executes script tags, removes unfilled slots after 4.5 s | none | Keep as-is (owner: ads settled 7 Dec — do not redesign placements in the merge) |

Tests/proofs to keep green: `tests/run-tests.mjs`, `tests/ffargs-tests.mjs`, `tests/projects-tests.mjs`, `tests/waveb-tests.mjs`; `tools/export-proof.mjs` (system-ffmpeg end-to-end), `tools/browser-proof.mjs`. `REVIEW_8DEC.md` records the own-result proof (caption-region MAE 6.31 on both no-music and music+caption exports).

### 1.2 State model (exact)

```js
S = {
  media:      [{id,name,kind:'video'|'audio'|'image',dur,w,h,size,builtin,missing,hasAudio,analysis?}],
  clips:      [{id,mediaId,in,out,volume,muted,speed,transitionOut:'none'|'fade'|'black',transitionDur}],
  audioClips: [{id,mediaId,in,out,start,span,loop,volume}],          // music bed — placed by `start`, length `span` (defaults out−in)
  captions:   [{id,start,end,text}],                                  // timeline-time, plain cues (no word timings)
  texts:      [{id,start,end,text,pos:'top'|'middle'|'bottom',size,color}],
  capStyle:   {size:34,color:'#FFFFFF',bg:true,position:'bottom',bold:true,preset:'classic'},
  duckMusic: true,
  beat:       {bpm:120, offset:0, enabled:false},
  exportPreset:'p720', selected:{type:'clip'|'audio'|'caption'|'text'|'media',id}|null,
  playhead:0, name:'Untitled project', projectId:null
}
files: Map<mediaId, {file, url}>   // in-memory ONLY — never persisted
```

- Derived time: `clipLen(c)=(out−in)/speed`; `clipStarts()` accumulates `clipLen − transitionOverlap(prev)`; `timelineDuration()` from starts. There is **one video track** (sequential EDL, no stacked video layers, no per-clip crop/pan/zoom, no keyframes, no colour adjustment field) — the main structural gap vs CapCut, and vs ClipMint's per-Short crop (§2.3).
- Persistence: `snapshot()` = all of the above minus `analysis`; autosave (400 ms debounce) into localStorage store `cutmint-projects-v2` `{v:2, activeId, projects:[{id,name,savedAt,data}]}` capped at 20. Legacy `cutmint-project-v1` migrates once. Media marked `missing` on load unless built-in or already in `files`.
- Bundle: `.cutmint.json` — `{kind:'cutmint-project', version:1, exportedAt, app:'CutMint', note, project:{id,name,savedAt,data(cleaned)}}`. `cleanData` strips `analysis/file/url`. Import **adds** under a fresh id (never overwrites/wipes). Re-link rule (`bundle.checkRelink` + `bin.addFiles`): **exact name AND size**; same-name/different-size is *refused and reported*, never guessed.

### 1.3 Export pipeline — how a project becomes an MP4 (`export.js:runExport` → `ffargs.js`)

1. **Inputs:** every media used by clips/audioClips written to the wasm FS as `in{n}.{ext}` via `analysis.mediaBytes`.
2. **Segments:** one `segmentArgs(clip, media, in, seg{i}.mp4, preset)` per clip: `-ss in -to out -i src`, video `setpts=PTS/speed` (if speed≠1) + `fitFilter(preset)`; audio `atempo` chain (0.5–2 steps) + `aresample=48000,aformat=channel_layouts=stereo` + `volume` (clamp 0–2) or `volume=0` if muted; encode `libx264 -preset veryfast -crf 20, aac 160k, -video_track_timescale 90000`.
   - `fitFilter`: landscape presets = `scale:decrease,pad` (letterbox); `shorts`/`square` = `scale:increase,crop` (fill); all end `setsar=1,fps=30,format=yuv420p`.
   - Silent/image clips (`segmentArgsSilent`): `-loop 1` for images, plus a second lavfi input `anullsrc=r=48000:cl=stereo`, explicit `-map 0:v -map 1:a` — every segment leaves with uniform stereo audio, which is what makes concat/xfade safe.
3. **Join:** `joinArgs(segInfos,'joined.mp4','list.txt')` → no transitions: concat demuxer `-c copy`. Any transition: filtergraph chain of `xfade=transition=fade|fadeblack:duration=d:offset=acc−d` + `acrossfade=d`, falling back to per-pair `concat=n=2` for non-transition joins; returns true `duration` (overlaps subtracted). Re-encodes x264/aac as above.
4. **Final pass (only if music/captions/text exist):** `finalPassArgs({base,music,assName,captionPngs,textPngs,duck},'final.mp4',joinedDur)`:
   - Music: each bed clip `-stream_loop -1` if looping, then `[i:a]atrim=in:in+span,asetpts,aresample,aformat,volume,adelay=start,apad=whole_dur,atrim=0:totalDur[mus{i}]`; multiple beds `amix=…:normalize=0[musbed]`.
   - **Ducking (the fleet's only ducking implementation):** `[0:a]asplit=2[mainA][scA]; [musbed][scA]sidechaincompress=threshold=0.02:ratio=8:attack=200:release=900[ducked]; [mainA][ducked]amix=inputs=2:duration=first:normalize=0[aout]`. Non-duck path: plain `amix normalize=0`.
   - Overlays: each PNG input chained `[v][i:v]overlay=0:0:enable='between(t,start,end)'[ov{i}]`.
   - Optional ASS last: `[v]subtitles=ass[vburn]` — **system-ffmpeg tooling only, never selected in the browser** (`export.js` hard-codes `assName=null`).
   - **Label-safe `-map` (GOLD):** `vFiltered/aFiltered` booleans track whether a filter actually produces each stream; final args are `-map <vLabel>|'0:v'` and `-map <aLabel>|'0:a'`. A bracketed label is never mapped unless produced — `-map [0:a]` aborts ffmpeg ("Output with label '0:a' does not exist") and was the 8 Dec release-blocker for every caption/text-only and music-only export.
   - ⚠️ Known gap: **no `afade` anywhere** — music beds cut hard at `span` end; no fade-in/out, no per-clip audio fade. See §3.5.
5. **Download:** Blob `video/mp4`, filename forced `.mp4`; then Adsterra Smartlink opened once per session (`sessionStorage 'cm-smartlink'`), strictly *after* the download starts. FS temp files deleted in `finally`. Progress is staged (inputs 3–8 %, segments 8–63 %, join 66 %, final 80–95 %).

**Caption PNG-overlay path (GOLD):** `drawCaptionPng` renders a **full-frame transparent PNG per cue** on canvas at export W×H: font `700/400 {size×H/720}px Arial`, word-wrap to 88 % width (≤4 lines), centred, position top 7 % / middle 50 % / bottom 93 % of H, optional `rgba(0,0,0,0.62)` rounded box. Text overlays use `drawTextPng` (800 weight, shadow). Cap: **first 200 captions** burned, with an explicit warning in the completion message if truncated (ClipMint's per-word path caps at 240 *events* — §2.2). Preview uses the same style object (`core.CAPTION_STYLE_PRESETS` + `capStyle`), so preview ≡ export by construction.

**Safe zones (`ffargs.safeZoneRects`):** action-safe 3.5 % inset, title-safe 8 % inset; `shorts` adds bottom 22 % "Platform UI — keep text above" (`y .78, h .22`); `square` adds bottom 14 %. Rendered as guides in `app.js:updateStageShape` (toggleable, on by default).

### 1.4 Built-in music (CutMint `assets/music/`, all 90 s loops, 2.1 MB each)

Kevin MacLeod (incompetech.com), **CC BY 4.0** — attribution required in video descriptions (`LICENCES.md`): `carefree-loop.mp3` "Carefree", `chill-wave-loop.mp3` "Chill Wave", `call-to-adventure-loop.mp3` "Call to Adventure", `bit-quest-loop.mp3` "Bit Quest", `airport-lounge-loop.mp3` "Airport Lounge", `cut-and-run-loop.mp3` "Cut and Run". Moods in `bin.BUILTIN_MUSIC`: Upbeat/Chill/Epic/Energetic/Calm/Driving.

### 1.5 `index.html` today — page structure (what the rebuild replaces)

Single page, `<script type="module" src="assets/js/app.js">` + deferred `ads.js`. Top→bottom:

1. `header.topbar` — logo, How-it-works / Auto-Edit guide / Privacy, **New project**.
2. `section.hero` — headline, badges (Free/No watermark/No sign-up/Files never leave device/…), a **static fake editor mock** (`.hero-panel`, decorative stage + timeline), proof stats (200 clips / 4 shapes / 6 loops / 0 uploads). ⚠️ The mock is not the product — a CapCut-class layout should open with the real editor (fleet design rule: heroes open with the working product).
3. Ad slot `page-top`.
4. `main.editor#editor` — **3-column grid:**
   - **Left `.bin-col`:** Media bin card (dropzone `#dropZone`, `#filePick`, `#binList`); Built-in music card (`#musicLib`); **My Projects card** (`#projName`, `#projList`, bundle export/import box).
   - **Centre `.stage-col`:** stage (`#stage` with `#vidB`, `#vidA`, `#stageImg`, `#textOverlay`, `#capOverlay`, `#safeGuides`, `#stageEmpty`), safe-guides toggle + shape label, transport (`#btnPlay`, `#timeLabel`, `#seekBar`, `#btnSplit`, `#btnDelete`), `#timelineRoot`, drag hint.
   - **Right `.tools-col`:** Auto-Edit card (music select, target select, Build button), Silence remover card, Beat grid card (BPM/offset/tap-tempo/enable), Captions card (add/SRT import/export, `#capList`, style controls, speech-captions box), Text overlay card, **Selected item** inspector card (`#inspector`), Export MP4 card (preset, duck + burn-captions checkboxes, filename, progress + cancel).
5. `div.status-bar#statusBar`; explainer section; fleet directory; sisters; ad slot `page-bottom`; closing CTA; footer (music/FFmpeg credits, Sponsored link).
6. Auto-Edit modal (`#aeModal`: progress bar, per-file rows, cancel/close).

Inspector fields today — clip: in/out, volume 0–1, speed {0.5,0.75,1,1.25,1.5,2}, transition out + duration 0.1–2 s, mute, delete · audio: start, span, volume, loop · caption/text: text, start/end (+ text: pos/size/colour). **Absent:** crop/pan/zoom, rotation, colour/filter, audio fades, volume >1 on clips (export clamps 0–2 but UI caps at 1).

Other pages: `how-it-works/`, `auto-edit/`, `privacy/`, `404.html` — content pages, untouched by the merge.

---

## 2. CLIPMINT — Studio engine (`~/workspace/quickearn/assets/js/studio/`, ~1,975 lines + `studio.html` 189 lines)

Single-source, single-Short product: upload one video → analyse → pick a moment (30–60 s) → 9:16 crop → captions → export one or all moments. Its state is a flat module object in `studio.js` (`S = {file,url,meta,start,end,panX,panY,zoom,candidates,captions,capMode,capStyle,wave,outSize}`), **not** a timeline EDL — everything below is therefore "extract the function", never "merge the app".

### 2.1 Moment finding — better than CutMint's (adapt)

| Source | What | Lift |
|---|---|---|
| `core.js:sceneChanges(motion, floor=22, medianMult=2.5, minGap=1)` | Scene-cut detection from the same 64×36 frame-diff motion samples CutMint already produces: sample counts if `v ≥ max(22, 2.5×median)` and ≥1 s from last | **Drop-in** into CutMint `core.js`/`analysis.js` (CutMint computes motion identically, discards scenes) |
| `core.js:scoreComponents / scoreWindow` | 5-term scoring with exposed parts: loudness .30 (`meanDb`), peak .15 (`percentileDb` 90th), motion .25, scene density .10, hook .20 (first-2 s: .5 audio + .3 motion + .2 scene-in-first-1.5 s) − 0.50×silence. `percentileDb` and `meanMotion` are new helpers | **Adapt** — replace/augment CutMint `scoreSegments` (0.45/0.45/−0.55, no peak/hook/scene terms); keep CutMint's signature, add `parts` so UI can show reason chips (`studio.js:reasonChips`: "Loud and clear / Lots of movement / Strong opening seconds / …") |
| `core.js:pickMoments(analysis,count=3)` | Candidate windows at lengths {60,45,30} (+whole if ≤75 s) on a 2 s grid → `trimSilentEdges` → **weighted interval scheduling DP** picks the set with max *total* score; picks after #1 must clear **0.30 quality floor** | **Adapt** — algorithm only. CutMint's `selectEdit` fills a target duration across many clips; ClipMint's answers "best N moments in one clip". Port as a new "Find moments" mode for a single selected clip / per-clip in Auto-Edit, not as a replacement |
| `core.js:trimSilentEdges(analysis,a,b,minLen=30)` + `beyond.js:silenceTrim/silenceAt` | Pull window edges to silence boundaries; reject window if <minLen survives; <0.5 s nibble ignored. `beyond` variant is the click-on-waveform edge-trim (minLen 1) | **Drop-in** (pure) — fixes the known CutMint/ClipMint shared flaw of silent heads/tails on picked segments |
| `analysis.js:analyseVideo / sampleMotion / grabFrame / decodeFileWaveform` | Same lineage as CutMint `analysis.js` (adapted from it). Differences: motion step adapts (`duration/240`, 0.5–4 s); adds `scenes`; `grabFrame(url,t,cropGeom,outW,outH)` — seek + cropped canvas frame (candidate thumbnails + thumbnail export); `decodeFileWaveform(file)` — WebAudio-only decode → `{peaks, silences, duration}` or `null` (strip hidden, never faked) | `grabFrame`: **drop-in**. `decodeFileWaveform` + `beyond.waveformPeaks(pcm,240)`: **drop-in** as the timeline waveform source (CutMint has no waveform today) |

### 2.2 Caption engine — the biggest single lift (adapt, word-level)

CutMint captions are whole cues. ClipMint captions are **word-timed karaoke**:

- `core.js:chunkScript(text)` — split on lines → sentences → chunks of **≤5 words and ≤40 chars**.
- `core.js:buildCaptions(text,start,end)` → `{chunks:[{start,end,text,words:[{w,start,end}]}], events:[{start,end,chunk,wordIndex}]}` — word durations weighted by **character length + 1**, distributed over the window; last chunk/event end pinned to `end`.
- `core.js:buildCaptionsFromPhrases(phrases)` — same treatment per speech-recognition phrase window.
- `beyond.js:CAPTION_PRESETS` (4, consumed by both preview overlay and PNG burn-in):
  | id | size (at 720 w) | position (ASS align) | marginV | highlight |
  |---|---|---|---|---|
  | `bold-bottom` (default) | 46 | bottom (2) | 170 | yes |
  | `karaoke` | 56 | bottom (2) | 210 | yes |
  | `clean-top` | 40 | top (8) | 110 | no |
  | `big-centre` | 64 | centre (5) | 0 | yes |
  Plus `getCaptionPreset`, `presetAssStyle`. Active-word colour: violet `#7C3AED` (ASS `&H00ED3A7C`, PNG `#A78BFA`).
- `core.js:captionsToAss(captions,style)` — one Dialogue **per word** with `{\1c…}` highlight switches, PlayRes 720×1280. **Reference/test only** — explicitly not the export path (same no-fonts libass trap).
- `studio.js:captionPng(chunk,activeIdx,preset,W,H)` — full-frame PNG **per word event** (≤240 events burned): ≤2 centred lines with per-word measured widths, box `rgba(0,0,0,0.62)` rounded 16, active word in violet. Scales by `k=W/720`.
- Speech path (`studio.js`, mic + Web Speech, `en-US` only in UI): phrases → `buildCaptionsFromPhrases`. Mechanically identical to CutMint's `captions.js:startSpeechCaptions` (which has more languages + better status handling) — **skip ClipMint's version, keep CutMint's, feed its phrases into `buildCaptionsFromPhrases`**.

**Form of the lift:** new pure module (e.g. `wordcaps.js`) with `chunkScript/buildCaptions/buildCaptionsFromPhrases/CAPTION_PRESETS` + a `drawWordCaptionPng` adapted from `studio.js:captionPng` to CutMint's `capStyle`/preset shape. **State cost (real):** CutMint `S.captions[]` cues need an optional `words[]`/events layer, and `snapshot()/bundle` sanitising must carry it (ClipMint `projects.js:sanitizeCaptions` caps: 2,400 events / 600 chunks). Export cost: up to 240 PNG inputs vs CutMint's 200 whole-cue PNGs — same order of magnitude, same overlay chain in `finalPassArgs` (no ffargs change needed). Preview cost: `studio.js:refreshOverlays` pattern (find event at `t`, render chunk with active word spanned) ports directly onto CutMint's DOM caption overlay.

### 2.3 Shorts framing (adapt — fills a real CutMint gap)

- `core.js:cropGeometry(srcW,srcH,panX=0.5,panY=0.5,zoom=1)` → `{w,h,x,y}`: largest 9:16 window in source, ÷zoom, **even-rounded** (libx264), pan clamped. Shared verbatim by the ffmpeg `crop` filter and the CSS preview (`studio.js:applyCropPreview` scales/offsets the `<video>` by the same geometry) — preview ≡ export by construction.
- CutMint today has **no per-clip framing at all**: `fitFilter` centre-crops/pads the whole frame. **Lift:** add optional `crop:{panX,panY,zoom}` (or a `focusX/focusY/zoom`) to the clip model and a `crop=…,` stage before `fitFilter`'s scale in `segmentArgs` for `shorts`/`square` presets. State + bundle + inspector sliders (ClipMint UI: panX/panY 0–1, zoom 1–2.5) all need adding — this is an **adapt/rewrite at the edges, drop-in at the core function**.
- Platform presets: ClipMint has exactly two output sizes — 720×1280 default, 1080×1920 "Full HD" (`studio.js:outDims`, session-only select injected by JS). CutMint's 4-preset `PRESETS` already covers both — **skip**, keep CutMint's.
- Safe zones: none in ClipMint (see header note). Its de-facto margins — caption marginV 170 (≈13 % of 1280) / karaoke 210, hook baseline ≈120/1280 from top — sit inside CutMint's existing 22 % bottom-UI zone; use them only to sanity-check CutMint's zone, not as a port.

### 2.4 Hook overlay (drop-in concept, small)

- `core.js:hookFromTitle(title)` — first ≤8 words / ≤64 chars, ellipsis-tightened.
- `studio.js:hookPng(hook,W,H)` — full-frame PNG, 800-weight 62 px (at 720 w) uppercase, ≤3 lines, shadow, top-anchored; shown `enable='between(t,0,2)'`.
- CutMint `texts[]` can already express this, but not as a one-field "first 2 seconds" concept. **Lift as:** an auto-hook generator + a preset text item; `hookPng` is ~15 lines and ports into `export.js` beside `drawTextPng` almost verbatim.

### 2.5 Export path (`ffargs.js:shortArgs`, 58 lines — adapt, do not replace CutMint's)

Single-pass: `-ss start -i src` (+ hook PNG, + caption PNGs, + lavfi `anullsrc` only if no audio) → `[0:v]crop,scale=out,setsar,fps=30,format=yuv420p` → overlay chain → audio `aresample/aformat` → `-map <vLabel> -map '[aout]'|'<silentIdx>:a'`, `-t dur, libx264 veryfast crf 20, aac 160k, +faststart`. Notable: (a) the `-map` discipline is the same label-safety rule, hand-applied (audio label exists only when the `aresample` filter ran; otherwise plain `<idx>:a`); (b) silent-source retry: if export fails with `hasAudio` guessed true and no analysis exists, retry once with the silent track; (c) `+faststart` — **CutMint's args do not set it; one-flag lift worth taking**. Everything else (concat/xfade/ducking/music) is beyond this single-clip design — **skip as a pipeline, keep CutMint's**.

Also in `studio.js`: thumbnail export (`grabFrame` at current time with current crop → JPEG 0.9, 720×1280) — **drop-in feature** CutMint lacks; batch export (§2.6).

### 2.6 Everything else in ClipMint

| Source | Capability | Verdict |
|---|---|---|
| `beyond.js:runBatch(items,renderOne,onItem)` | Sequential queue; a failed item is reported, queue continues | **Drop-in** (pure, ~20 lines) — pattern for a future CutMint batch/multi-export |
| `beyond.js:zipStore(files)` + `crc32` | STORE-method (no compression) ZIP writer, pure, unit-tested; batch Shorts download as one `.zip` (single result stays a plain MP4) | **Drop-in** — note PhotoMint has a second, independent ZIP writer (§4.3); pick one (ClipMint's is the tested pure module) |
| `projects.js` (243) | Single-project store: `PROJECT_KEY='clipmint.project.v1'`, export-history store `HISTORY_KEY='clipmint.exports.v1'` (limit 20), strict sanitizers with caps (text 2,000 / script 20,000 / candidates 10 / cap events 2,400), bundle `{app:'clipmint',type:'project',version:1}`, `fileMatchesProject` = name+size+**type** | **Skip the store** (CutMint's 20-project store + bundle is strictly richer — GOLD). **Adapt only:** the export-history list (CutMint has none) and the sanitizer caps as validation for word-caption data |
| `ffwrap.js` + `ffworker/` | Byte-identical engine to CutMint's except comments, `fileExists` absent, and `probeFilters` reporting `overlay` instead of `xfade` (diff-verified; ffworker files identical) | **Skip** — duplicate |
| `analysis.js:decodeFileWaveform`, `beyond.js:waveformPeaks` | See §2.1 | Drop-in |
| `assets/tools.js` + `tools.html` | Hook & Title Generator, Shorts Script Timer (wpm), Caption Line Splitter (max-chars) | **Skip for the editor merge** — lead-magnet page tools, not engine. (Script Timer's wpm maths is subsumed by `buildCaptions` char-weighting) |
| `studio.html` flow | 5-step vertical page (Add → Moments → Edit → Captions → Download) + resume/history/bundle sections | **Skip layout** (CutMint rebuild sets its own); the *step ordering* is a useful onboarding reference for a single-clip "Shorts mode" |

Licences (ClipMint): own fleet code; engine FFmpeg.wasm same as CutMint (LGPL/GPL core, MIT worker). Sample MP4s in `assets/samples/` are Imad's own production clips — not engine assets, do not lift.

---

## 3. SOUNDMINT (`~/workspace/soundmint/assets/js/`, ~2,485 lines)

A music studio (sequencer/piano roll/loops/mic takes/Voice Studio), not an audio editor for video. **There is no ducking, no music fade-in/out, and no video-side audio handling in SoundMint** — CutMint's `sidechaincompress` ducking (§1.3) remains the fleet's only ducking; do not schedule a "port ducking from SoundMint" task. What it does have is a complete WebAudio graph vocabulary that maps onto a *preview-side* audio-effects layer and onto future FFmpeg filter equivalents.

### 3.1 Music loops library — merge with CutMint's (drop-in assets)

`assets/loops/`, all 90 s, 2.1 MB, Kevin MacLeod, **CC BY 4.0** (`LICENCES.md`): `aces-high-loop.mp3` "Aces High", `big-mojo-loop.mp3` "Big Mojo", `bit-quest-loop.mp3` "Bit Quest" (dup), `carefree-loop.mp3` "Carefree" (dup), `ice-flow-loop.mp3` "Ice Flow", `take-the-lead-loop.mp3` "Take the Lead".
**Net new for CutMint: 4 tracks** (Aces High, Big Mojo, Ice Flow, Take the Lead) → combined library of **10 unique loops**. Cost: copy 4 files (~8.4 MB), extend `bin.BUILTIN_MUSIC` + `LICENCES.md` table. No code change (SoundMint loop *layers* — startBar/bars/trim/vol — are bar-based and do not port; CutMint's `audioClips{start,span,loop,volume}` already covers the video use).

### 3.2 WebAudio graph pieces (`audio.js`, 416 lines)

| Function | Graph | Portability to CutMint |
|---|---|---|
| `takeChain(ctx,dest,sends,fx)` (l.160) | `Gain(vol) → lowshelf 220 Hz → peaking 1200 Hz Q0.8 → highshelf 4200 Hz → StereoPanner`, + delay/reverb sends. `fx={vol,low,mid,high,pan,delay,reverb}` (dB gains, pan −1..1) | **Adapt — the single most valuable SoundMint lift.** As a *model*: add optional `fx` to CutMint `audioClips` (and clip audio) and translate to FFmpeg in `finalPassArgs`/`segmentArgs`: lowshelf→`bass=gain`, peaking→`equalizer=f=1200:width_type=o:width=…`, highshelf→`treble=gain`, pan→`stereotools`/`pan`, volume already exists. WebAudio original is usable verbatim only for preview (CutMint preview plays music through a plain `<audio>` element — wiring preview through WebAudio is a rewrite of `preview.js` audio, optional) |
| `makeSends(ctx,dest)` (l.179) | Delay: `Delay(0.29 s) → lowpass 2600 → feedback gain 0.34`, out gain 0.5 · Reverb: `Convolver` with generated impulse (1.9 s, decay 2.8, stereo noise) → gain 0.6 | **Adapt (values only)** — FFmpeg equivalents: `aecho=0.8:0.9:290:0.34`-style delay; reverb has no cheap wasm-core equivalent (`afir` needs an IR file) → mark reverb **rewrite/skip for export**, keep as preview-only if WebAudio preview is built |
| `Engine.ensure()` master (l.194) | `Gain 0.9 → DynamicsCompressor(threshold −14, ratio 4, knee 18) → destination` | **Adapt (values)** → FFmpeg `acompressor=threshold=…:ratio=4` or `loudnorm` option on final pass; a "master glue/limit" toggle. Do not port the sequencer `Engine` class itself (lookahead scheduler, `drumHit/noteOn` synths) — **skip**, off-product |
| `renderSongOffline` (l.352) | Same graph rebuilt in `OfflineAudioContext`, rendered to WAV | **Skip** — CutMint renders via FFmpeg; the pattern (one graph builder, live+offline) is already honoured by CutMint's preview/PNG parity approach |
| `Recorder` (l.394) | `getUserMedia({echoCancellation:false,noiseSuppression:false})` → `MediaRecorder` (200 ms chunks) → Blob | **Adapt** — the missing piece for in-editor voiceover recording (CutMint has no mic recording; only speech *recognition*). Small, self-contained class |
| `drumHit / noteOn` synths | Kick/snare/clap/hats + lead/bass/pluck/pad/chip/softpad oscillators | **Skip** — music generation, not editing |

### 3.3 Voice / DSP (`voice.js` 91 lines, `core.js` DSP section)

| Source | What | Verdict |
|---|---|---|
| `voice.js:VOICE_PRESETS` + `applyVoiceTransform(buffer,presetKey)` | 8 presets (Natural/Deep/Child/Robot/Monster/Echo room/Cathedral/Old phone) = `{pitch semitones, formant, robot mix, echo, reverb, phone?}` applied via PCM pitch shift → OfflineAudio: peaking "formant" band (1100 Hz × 2^(formant/12), +7 dB), optional phone band (HP 480 / LP 2900), feedback delay 0.27 s, convolver reverb | **Adapt as a voiceover-effect preset list** for recorded/imported voice clips: pitch → FFmpeg `asetrate+aresample+atempo` or `rubberband` (check wasm-core availability first); formant EQ → `equalizer`; phone → `highpass=480,lowpass=2900`; echo → `aecho`. The WebAudio implementation itself is **rewrite-for-export** |
| `core.js:pitchShift` (OLA/WSOLA: `olaStretch/wsolaStretch/resample`, l.447–533), `ringMod(samples,sr,45,0.85)`, `encodeWav`, `pcmStats` | Pure PCM DSP, unit-tested | **Skip for the video editor** (FFmpeg does this natively and faster); keep on the shelf only if a WebAudio preview-FX layer is built |
| `core.js` music theory (`SCALES`, chords, MIDI export `encodeMidi`, swing `stepTime`) | Sequencer domain | **Skip** — except `bpmFromTaps`, which duplicates CutMint `beatgrid.bpmFromTaps` (skip duplicate) |
| `tts.js` (60) | `speechSynthesis` wrapper (voices, speak/stop) | **Skip** — cannot be baked into an export (SoundMint itself discloses this); misleading in a video editor |
| `storage.js` (82) | localStorage project/library + **IndexedDB blob store** (`putBlob/getBlob/deleteBlob`, DB `soundmint`, store `blobs`) | **Adapt — strategically important:** the only fleet code that persists *media blobs*. CutMint's "files are never stored, re-link on reopen" model (GOLD behaviour today) could gain an *opt-in* "keep files on this device" via this ~40-line pattern. Do not change the default; flag as a product decision, not a merge task |
| Fades | — | **Neither editor has them.** SoundMint's only ramps are synth envelopes and a 60 ms anti-click fade on transport stop (`Engine.stop`). CutMint music/clip **audio fades are greenfield**: FFmpeg `afade=t=in/out:st:…:d:…` in `segmentArgs`/`finalPassArgs` + `fadeIn/fadeOut` fields on clips/audioClips. Budget as new work (§6), not a port |

Licences (SoundMint): loops CC BY 4.0 as above; drums/instruments synthesized live (no samples, no third-party libraries); TTS voices are the device's own. Nothing else encumbered.

---

## 4. PHOTOMINT (`~/workspace/photomint/assets/js/`)

### 4.1 Where adjustments live — the direct answer

**No FFmpeg at all in PhotoMint** (no `eq`/`curves` anywhere). Two cooperating implementations of one adjustment model, both in `color.mjs` (214 lines, pure, Node-tested):

1. **Preview:** CSS filters on canvas — `color.buildFilterString(adj)` → `brightness() contrast() saturate() hue-rotate() blur()` applied via `ctx.filter` in `editor.js:adjustedCanvas`, with temperature/tint faked as an `overlay` composite wash (warm `rgba(255,138,0,…)` / cool / magenta / green).
2. **Bake/export:** per-pixel maths — `color.adjustPixel/applyAdjustments` implements the *same* CSS matrices in JS (exposure+brightness multiplier `brightness/100 × 2^(exposure/50)`, contrast about 128, CSS saturate matrix, CSS hue-rotate matrix, then `tempTintGains` channel gains), plus `applySharpen` (3×3 unsharp convolution) and canvas-`filter: blur()` for blur.

Adjustment model (`color.DEFAULT_ADJ`, ranges in `presets.ADJ_RANGES`): `brightness 0–200 % · contrast 0–200 % · saturation 0–200 % · hue −180..180° · exposure −100..100 · temperature −100..100 · tint −100..100 · blur 0–20 px · sharpen 0–100`. **No** shadows/highlights, vibrance, gamma, curves, or per-channel curves exist — do not promise them from this codebase.

### 4.2 Translation to video frames via FFmpeg filters (adapt — mapping, not code)

The model ports as a *parameter mapping* into a new video filter stage in CutMint `ffargs.segmentArgs` (per-clip) — the CSS/per-pixel code itself never runs on video:

| PhotoMint adj | FFmpeg filter (wasm core) | Mapping |
|---|---|---|
| brightness + exposure | `eq=brightness=` / exposure as gain | `eq` brightness is additive (−1..1) ≠ PhotoMint's multiplier — convert: use `format` + `eq` approx or `colorlevels`/`multiply`: practical: fold exposure+brightness into `eq=brightness=((bright×2^(exp/50))−1)×0.5` (approx, needs own-result proof) — or `curves`/`lutrgb` via `haldclut` (heavy). **Flag as approximate, verify per-frame** |
| contrast | `eq=contrast=` | direct: `contrast/100` (0..2 in range) |
| saturation | `eq=saturation=` | direct: `saturation/100` |
| hue | `hue=h=` | direct: degrees |
| temperature / tint | `colortemperature` / `colorbalance` | `colortemperature=temperature=6500+temp×30` approx; tint → `colorbalance=gm/g…` — approximate, or reuse `tempTintGains` exactly via `colorchannelmixer=rr=R:gg=G:bb=B` (**exact** for the gains part — preferred) |
| blur | `gblur=sigma=` / `boxblur` | `sigma ≈ blur/2`, per-clip only (expensive at 1080p in wasm) |
| sharpen | `unsharp=5:5:amount` | `amount = sharpen/100 × ~1.0` |
| Auto-enhance (`color.autoEnhanceLUTs/buildStretchLUT/applyLUTs` — per-channel histogram stretch, 0.5 % tail clip) | `normalize` or `lutrgb` with computed LUT | **Adapt the algorithm:** PhotoMint's LUT builder is pure and reusable on a sampled frame's histogram (via CutMint `analysis` canvas sampling) to produce an `lutrgb=r='…':g='…':b='…'` expression or a `normalize=blackpt/whitept` per channel — real work, not drop-in |
| Built-in looks (`editor.js:BUILT_IN_PRESETS`) | — (parameter sets) | **Drop-in constants:** Vivid Pop `{sat 135, con 112}`, Warm Sun `{temp 45, sat 112, bright 104}`, Cool Shade `{temp −45, sat 105}`, Mono `{sat 0, con 110}`, Vintage Fade `{sat 68, con 88, bright 110, temp 25}`, Drama `{con 138, sat 115, exp −8}` — become CutMint "filter" presets once the mapping above exists |
| Custom preset store (`presets.mjs`, 103) | localStorage `photomint.customPresets.v1`, max 24, sanitize/clamp to `ADJ_RANGES`, replace-on-same-name | **Drop-in pattern** for user-saved filter presets in the rebuild (pure module, storage-agnostic) |

State cost: CutMint clips need an optional `adj:{…DEFAULT_ADJ}` field (+ snapshot/bundle carry-through + inspector sliders — PhotoMint `editor.js:buildAdjUI` is the UI reference: 9 sliders). Preview cost: cheap and exact-enough — apply `buildFilterString(adj)` as a CSS `filter` on the preview `<video>` elements (this is precisely how PhotoMint previews; note the temp/tint wash divergence: PhotoMint preview wash ≠ its own bake gains, so for CutMint use CSS `filter` only for brightness/contrast/saturate/hue/blur and accept temp/tint as export-only, or overlay-wash like PhotoMint and disclose the approximation).

### 4.3 Rest of PhotoMint — mostly skip

| Source | Capability | Verdict |
|---|---|---|
| `editor.js` (1,612) tools | Layers (x/y/scale/rotation/opacity/blend), move/brush/eraser/magic-wand/clone/red-eye/bucket/picker/text/shapes, crop rect, rotate/flip/straighten, doc resize, ID size presets | **Skip** — still-image painting/layers are off-product for a timeline video editor. Exceptions: crop/rotate/flip *concepts* for clips are already covered by §2.3 crop geometry + a future `transpose` in `fitFilter` (greenfield, small) |
| `color.mjs:applyChromaKey/chromaAlpha/colorDistance` + despill | Green-screen keying on pixels | **Skip for now** — video equivalent is FFmpeg `chromakey`/`colorkey` (different implementation); PhotoMint's tolerance/feather *parameterisation* (tolerance + feather smoothstep) is a good UI model if chromakey is ever added |
| `color.mjs:isRedEyePixel/fixRedEyePixel`, resize maths, `formatBytes` | Photo-specific / trivial | Skip |
| `batch.mjs` (143) + `zip.mjs` (84) | Batch-apply recipe to many files; second ZIP writer | **Skip** — ClipMint's `runBatch`+`zipStore` (§2.6) is the chosen pair; do not merge two ZIP writers |
| Background remover (`background-remover/`, chroma-based) | — | Skip |

Licences (PhotoMint): own fleet code, pure JS, no third-party assets noted in-repo; no `LICENCES.md` in the repo (only `REVIEW_8DEC.md`). Nothing encumbered found.

---

## 5. GOLD — CutMint engine behaviour that must not regress

From `REVIEW_8DEC.md` (8 Dec deep review) and the code comments that record the incidents. Any rebuild PR that touches these needs the existing tests + `tools/export-proof.mjs` re-run:

1. **PNG-overlay caption path is the ONLY browser caption path.** `export.js` hard-codes `assName=null`. The pinned `@ffmpeg/core 0.12.10` wasm reports a `subtitles` filter (`ffwrap.probeFilters`) but ships **no font provider** — libass renders zero pixels while the export "succeeds". This exact defect was ClipMint's 8 Dec release-blocker (exports claimed "· captions", contained none) and CutMint's pre-fix defect. Never reintroduce an ASS/libass branch gated on `probeFilters`; it would need a proof that glyphs actually render in wasm. ASS (`core.toAss`, ClipMint `captionsToAss`) stays reference/system-ffmpeg only.
2. **Label-safe `-map` in `ffargs.finalPassArgs`.** `-map` a bracketed label only when a filter in the graph produces it (`vFiltered/aFiltered`); otherwise map plain `0:v`/`0:a`. Violation = hard ffmpeg abort on caption/text-only and music-only exports. Guarded by `tests/ffargs-tests.mjs` incl. the generic arg validator.
3. **Dip-overlap alignment.** `core.transitionOverlap` treats `fade` **and** `black` (dip) as overlapping transitions that shorten runtime; `clipStarts()/timelineDuration()`, `preview.js`, and `joinArgs` (xfade `fadeblack`) all use the same maths. Pre-fix, dip-to-black preview/export durations and post-dip caption timing disagreed (8.0 s predicted vs 7.5 s rendered). One definition, three consumers — keep it that way.
4. **Bundle format.** `bundle.js`: `kind:'cutmint-project', version:1`, edit-state-only (analysis/File/URL stripped), import adds under a fresh id and never overwrites, re-link **exact name+size only** with same-name/different-size explicitly refused. Changing the format = version bump + `parseBundle` migration, never a silent shape change.
5. **My Projects storage.** `projects.js` + `state.js`: localStorage `cutmint-projects-v2`, max 20, newest-first, oldest **non-active** evicted, legacy v1 one-off migration, 400 ms debounced autosave, media never persisted (metadata only, `missing` + re-link on reopen), `persistOk` surfaced honestly when storage fails. Also the vendored same-origin ffworker (blob-URL worker = dead engine) and the uniform-segment invariant (every segment leaves `segmentArgs` with stereo 48 kHz audio, silent tracks synthesised — concat/xfade safety depends on it).

Also settled, do not re-litigate in the merge: Adsterra slots + download-first Smartlink-once-per-session (`ads.js`, `export.js`); beat grid OFF by default with `snapCut` as the only gate; speech captions' honest mic-listening disclosure.

---

## 6. Merge map — what merges, what it costs, what's cut

### Merges (in recommended order)

| # | Merge | From → into | Form | Cost |
|---|---|---|---|---|
| 1 | 4 extra music loops (Aces High, Big Mojo, Ice Flow, Take the Lead) | SoundMint `assets/loops/` → CutMint `assets/music/` + `bin.BUILTIN_MUSIC` + `LICENCES.md` | Assets + constants | **S** — copy + attribution rows |
| 2 | Scene detection + richer moment scoring (`sceneChanges`, `percentileDb`, `scoreComponents.parts`, reason chips) + silent-edge trimming (`trimSilentEdges`) | ClipMint `core.js` → CutMint `core.js`/`analysis.js`/`autoedit.js` | Drop-in functions + adapt `scoreSegments` | **S–M** — pure code, tests exist on both sides |
| 3 | Word-by-word karaoke captions: `chunkScript/buildCaptions/buildCaptionsFromPhrases`, 4 presets, per-word PNG drawer, preview highlight | ClipMint `core.js`/`beyond.js`/`studio.js:captionPng` → new CutMint word-cap module + `captions.js` + `export.js` | Adapt (state gains optional `words[]`; sanitizer caps from ClipMint `projects.js`) | **M** — the headline caption upgrade; export overlay chain unchanged |
| 4 | Per-clip 9:16 framing: `cropGeometry` + pan/zoom inspector + CSS-preview parity | ClipMint `core.js`/`studio.js:applyCropPreview` → CutMint clip model + `ffargs.segmentArgs` + inspector | Drop-in core, adapt edges | **M** — state/bundle fields + a `crop=` stage in `fitFilter` path for shorts/square |
| 5 | Waveform + silence map on the timeline (`waveformPeaks`, `decodeFileWaveform`, click-edge-trim) | ClipMint `beyond.js`/`analysis.js` → CutMint `timeline.js`/`analysis.js` | Drop-in functions, new timeline rendering | **M** — UI work in Timeline, no engine change |
| 6 | Hook generator + hook PNG (first-2 s title) | ClipMint `core.js:hookFromTitle`, `studio.js:hookPng` → CutMint texts/Auto-Edit | Drop-in-ish | **S** |
| 7 | Thumbnail-from-preview export; batch queue + ZIP (`runBatch`, `zipStore`); export-history list | ClipMint `studio.js`/`beyond.js`/`projects.js` → CutMint export card | Drop-in modules, new UI | **S–M** |
| 8 | Colour adjustments: PhotoMint adj model + 6 built-in looks + custom-preset store, mapped to FFmpeg `eq/hue/colorchannelmixer/unsharp/gblur` in segments; CSS-filter preview | PhotoMint `color.mjs`/`presets.mjs`/`editor.js:BUILT_IN_PRESETS` → CutMint clip `adj` field + `ffargs.js` + inspector | Adapt (mapping §4.2; brightness/exposure + temperature conversions are approximate — needs own-result frame proof) | **M–L** — the riskiest merge; proof per filter required |
| 9 | Audio FX model for music/voice clips: 3-band EQ + pan (+ delay) from `takeChain` values → FFmpeg `bass/equalizer/treble/stereotools/aecho`; voice presets list from `VOICE_PRESETS` | SoundMint `audio.js`/`voice.js` → CutMint `audioClips`/`clips` fx field + `finalPassArgs`/`segmentArgs` | Adapt (values/graph shape only) | **M** |
| 10 | Mic voiceover recording (`Recorder`) feeding the bin as a normal audio file | SoundMint `audio.js:Recorder` → CutMint `bin.js` | Adapt (small class) | **S** |
| 11 | `+faststart` on final output; silent-source export retry | ClipMint `ffargs.shortArgs` → CutMint `ffargs` | One-flag / one-retry | **XS** |

### Greenfield (not in any fleet editor — budget as new work, not ports)
Audio fade-in/out (`afade`) for clips + music beds · stacked video tracks / PiP (CutMint state is a single sequential EDL) · keyframe animation · text animation · stickers/emoji overlays · speed ramping (only constant `speed` + `atempo` exists) · chromakey video (`chromakey` filter) · auto-enhance LUT burn-in (§4.2) · WebAudio preview path for FX preview parity.

### Cut — and why
- **ClipMint `ffwrap.js`/ffworker, `projects.js` store, `shortArgs` pipeline, speech code, `tools.js`** — duplicates of CutMint's, equal or weaker (§2.6). Its *site* (service/packages pages in `quickearn`) is untouched by the editor merge.
- **SoundMint sequencer/piano-roll/synths/MIDI/scales/TTS** — music *creation*, not video editing; only its loops, FX graph values, voice presets and Recorder cross over.
- **PhotoMint painting/layers/brushes/clone/red-eye/batch/ZIP #2** — still-image product; only the adjustment model, looks and preset store cross over.
- **CutMint hero mock + 3-column card layout** — replaced by the CapCut-class layout; the *engine modules behind it* (`state/ffargs/ffwrap/export/preview/timeline` semantics) are kept, per §5.

### Licence summary for the merged product
- Music: 10 Kevin MacLeod loops, **CC BY 4.0** — keep `LICENCES.md` complete and the "credit in your video description" note; attribution is a release requirement, not a nicety.
- Engine: FFmpeg via FFmpeg.wasm `@ffmpeg/ffmpeg 0.12.15` (MIT wrapper; vendored worker MIT, unmodified), `@ffmpeg/core 0.12.10` (FFmpeg LGPL/GPL incl. libx264 GPL) loaded from jsDelivr at runtime — CutMint calls it as a separate program and does not modify it; keep that posture and the footer credit.
- All merged fleet code (CutMint/ClipMint/SoundMint/PhotoMint) is WebMint's own; no other third-party code, samples, or assets were found in the inventoried paths.
