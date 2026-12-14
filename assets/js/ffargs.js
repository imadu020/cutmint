/* CutMint FFmpeg argument builders — pure functions (no DOM, no wasm).
   The browser export feeds these exact argument arrays to FFmpeg.wasm;
   the Node/CLI proof runs the same arrays through system ffmpeg. */
import { clamp, transitionXfade } from './core.js';
import { adjToFfmpeg, isNeutralAdj } from './filters.js';

export const PRESETS = {
  p720:  { w: 1280, h: 720,  label: 'HD 720p — 16:9', fit: 'pad' },
  p1080: { w: 1920, h: 1080, label: 'Full HD 1080p — 16:9', fit: 'pad' },
  square:{ w: 1080, h: 1080, label: 'Square 1:1 (1080×1080)', fit: 'crop' },
  shorts:{ w: 1080, h: 1920, label: 'Shorts 9:16 (1080×1920)', fit: 'crop' },
  p45:   { w: 1080, h: 1350, label: 'Portrait 4:5 (1080×1350)', fit: 'crop' },
  p34:   { w: 1080, h: 1440, label: 'Portrait 3:4 (1080×1440)', fit: 'crop' }
};
export function presetFit(preset) {
  const p = PRESETS[preset] || PRESETS.p720;
  return p.fit || 'pad';
}

/* Output dimensions for a preset — the render plan the export follows. */
export function presetDims(preset) {
  const p = PRESETS[preset] || PRESETS.p720;
  return { w: p.w, h: p.h };
}

/* Safe-zone guides for the editor preview, as fractions of the output
   frame (x/y/w/h in 0..1). Two standard broadcast zones — action-safe
   (3.5% inset) and title-safe (8% inset) — plus, on 9:16, the bottom
   strip where Shorts/Reels/TikTok put their own UI (captions, buttons),
   so text kept out of it stays readable on the platform. */
export function safeZoneRects(preset) {
  const rects = [
    { id: 'action', label: 'Action safe', x: 0.035, y: 0.035, w: 0.93, h: 0.93 },
    { id: 'title', label: 'Title safe', x: 0.08, y: 0.08, w: 0.84, h: 0.84 }
  ];
  if (preset === 'shorts') {
    rects.push({ id: 'ui-bottom', label: 'Platform UI — keep text above', x: 0, y: 0.78, w: 1, h: 0.22 });
  }
  if (preset === 'square' || preset === 'p45') {
    rects.push({ id: 'ui-bottom', label: 'Platform UI — keep text above', x: 0, y: 0.86, w: 1, h: 0.14 });
  }
  return rects;
}

/* ---------- Per-clip focus crop (fit=crop presets only) ----------
   The crop window is the largest rectangle with the TARGET aspect
   inside the source, divided by zoom (1..2), positioned so the focus
   point (focusX/focusY, 0..1) sits as close to the window centre as
   the source edges allow; dimensions/positions are even-rounded for
   libx264. Pure maths — unit-tested, and the preview parity rule is:
   CSS object-position = `${focusX*100}% ${focusY*100}%` with a
   transform scale(zoom) centred on the same percentages (the shell
   mirrors this; object-position % has exactly the "slide the window
   across the slack" semantics used here). */
export function focusCropWindow(srcW, srcH, targetW, targetH, focusX = 0.5, focusY = 0.5, zoom = 1) {
  const fx = clamp(Number.isFinite(+focusX) ? +focusX : 0.5, 0, 1);
  const fy = clamp(Number.isFinite(+focusY) ? +focusY : 0.5, 0, 1);
  const z = clamp(Number.isFinite(+zoom) ? +zoom : 1, 1, 2);
  const tAR = targetW / targetH;
  let w, h;
  if (srcW / srcH > tAR) { h = srcH / z; w = h * tAR; }
  else { w = srcW / z; h = w / tAR; }
  w = Math.max(2, Math.floor(w / 2) * 2); h = Math.max(2, Math.floor(h / 2) * 2);
  const even = (v, max) => Math.min(max, Math.max(0, Math.floor(v / 2) * 2));
  return {
    w, h,
    x: even(fx * srcW - w / 2, srcW - w),
    y: even(fy * srcH - h / 2, srcH - h)
  };
}

/* Does fitting srcW×srcH into the preset leave bars? (Canvas
   backgrounds only apply when it does.) */
export function fitLetterboxes(srcW, srcH, preset) {
  if (!srcW || !srcH) return false;
  const { w, h } = PRESETS[preset] || PRESETS.p720;
  return Math.abs(srcW / srcH - w / h) > 0.01;
}

/* Geometry of the fitted foreground inside the canvas, as fractions
   of the canvas — the maths the shell mirrors for canvas preview:
   the foreground rect below is object-fit:contain centred; the blur
   background layer is the same source with object-fit:cover +
   CSS filter blur(40px) brightness(0.9) (CSS blur px are not gblur
   sigma — visually equivalent at these sizes, not pixel-identical);
   the colour background is a plain canvasColor fill behind the
   contain-fitted frame. */
export function canvasFitMath(srcW, srcH, preset) {
  const { w, h } = PRESETS[preset] || PRESETS.p720;
  const scale = Math.min(w / (srcW || w), h / (srcH || h));
  const fw = (srcW || w) * scale, fh = (srcH || h) * scale;
  return {
    letterboxed: fitLetterboxes(srcW, srcH, preset),
    fg: { x: (w - fw) / 2 / w, y: (h - fh) / 2 / h, w: fw / w, h: fh / h }
  };
}

function hexColor(c, fallback = 'black') {
  const m = /^#?([0-9a-f]{6})$/i.exec(String(c || ''));
  return m ? '0x' + m[1].toUpperCase() : fallback;
}

/* Video filter that fits source into the preset frame.
   Landscape presets: scale down + pad (letterbox).
   Shorts + Square: scale + centre-crop to fill the frame.
   opts (all optional; defaults reproduce the historical string
   byte-for-byte):
     canvasBg 'black'|'blur'|'color', canvasColor '#RRGGBB' —
       pad-mode only, and 'blur'/'color' only replace the bars.
     focusX/focusY (0..1) + zoom (1..2) — crop-mode only.
     srcW/srcH — source dimensions, used to decide whether the fit
       actually letterboxes (blur/color are skipped when it doesn't). */
export function fitFilter(preset, opts = {}) {
  const { w, h } = PRESETS[preset];
  if (presetFit(preset) === 'crop') {
    const fx = clamp(Number.isFinite(+opts.focusX) ? +opts.focusX : 0.5, 0, 1);
    const fy = clamp(Number.isFinite(+opts.focusY) ? +opts.focusY : 0.5, 0, 1);
    const z = clamp(Number.isFinite(+opts.zoom) ? +opts.zoom : 1, 1, 2);
    if (fx === 0.5 && fy === 0.5 && z === 1) {
      return `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=30,format=yuv420p`;
    }
    const parts = [];
    if (z > 1) {
      // Shrink the field of view around the focus point first.
      parts.push(`crop=w='iw/${z}':h='ih/${z}':x='min(max(${fx}*iw-iw/${z}/2\\,0)\\,iw-iw/${z})':y='min(max(${fy}*ih-ih/${z}/2\\,0)\\,ih-ih/${z})'`);
    }
    // After the cover-scale, (iw-w)/(ih-h) is the slack; focus picks
    // the point of the crop window inside it — object-position %.
    parts.push(`scale=${w}:${h}:force_original_aspect_ratio=increase`);
    parts.push(`crop=${w}:${h}:'(iw-${w})*${fx}':'(ih-${h})*${fy}'`);
    parts.push('setsar=1', 'fps=30', 'format=yuv420p');
    return parts.join(',');
  }
  const bg = opts.canvasBg || 'black';
  const letterboxed = opts.srcW && opts.srcH ? fitLetterboxes(opts.srcW, opts.srcH, preset) : true;
  if (bg === 'blur' && letterboxed) {
    // Blurred stretched copy behind the fitted frame. This is a
    // filtergraph (split/overlay) passed as -vf — verified shape.
    return `split=2[cmbg][cmfg];[cmbg]scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},gblur=sigma=40[cmbg2];[cmfg]scale=${w}:${h}:force_original_aspect_ratio=decrease[cmfg2];[cmbg2][cmfg2]overlay=(W-w)/2:(H-h)/2,setsar=1,fps=30,format=yuv420p`;
  }
  if (bg === 'color' && letterboxed) {
    return `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2:color=${hexColor(opts.canvasColor)},setsar=1,fps=30,format=yuv420p`;
  }
  return `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p`;
}

function atempoChain(speed) {
  // atempo accepts 0.5..100 in modern ffmpeg, but chain 0.5..2 steps for safety.
  const parts = [];
  let s = speed;
  while (s > 2) { parts.push('atempo=2'); s /= 2; }
  while (s < 0.5) { parts.push('atempo=0.5'); s /= 0.5; }
  parts.push('atempo=' + s.toFixed(3));
  return parts.join(',');
}

/* ---------- Speed curves (CapCut velocity presets) ----------
   A curve is a RELATIVE speed profile r(u) over the clip's source
   span (u = 0..1), sampled at CURVE_SLICES piecewise-constant slices.
   The profile is NORMALISED so the total output duration equals the
   constant-speed equivalent (out-in)/clip.speed exactly (before
   frame quantisation): scaling every r by k divides the duration by
   k, so k = rawDuration / targetDuration. Timeline maths therefore
   never changes when a curve is applied — clipLen() stays truthful.
   The preview mirrors the curve exactly via curveSourceAt /
   curveRateAt below (same slice table, same normaliser). */
export const CURVE_SLICES = 10;
export const CURVE_PROFILES = Object.freeze({
  montage:  [0.7, 1.4, 2.0, 1.4, 0.7, 0.7, 1.4, 2.0, 1.4, 0.7],
  hero:     [2.0, 1.6, 1.2, 0.9, 0.6, 0.45, 0.35, 0.3, 0.3, 0.35],
  bullet:   [3.0, 2.4, 1.4, 0.6, 0.3, 0.3, 0.6, 1.4, 2.4, 3.0],
  jumpcut:  [1, 1, 3, 3, 1, 1, 3, 3, 1, 1],
  flashin:  [3.0, 2.2, 1.6, 1.25, 1, 1, 1, 1, 1, 1],
  flashout: [1, 1, 1, 1, 1, 1.25, 1.6, 2.2, 3.0, 3.0]
});
export const CURVE_NAMES = Object.freeze([...Object.keys(CURVE_PROFILES), 'custom']);

/* Relative speed factor of a curve at source fraction u (0..1).
   Custom curves interpolate linearly between curvePoints
   [{t:0..1, speed:>0}] (sorted by t; held flat outside the ends). */
export function curveFactorAt(clip, u) {
  if (!clip || !clip.speedCurve || clip.speedCurve === 'none') return 1;
  if (clip.speedCurve === 'custom') {
    const pts = (Array.isArray(clip.curvePoints) ? clip.curvePoints : [])
      .map(p => ({ t: clamp(+p.t || 0, 0, 1), s: Math.max(0.05, +p.speed || 1) }))
      .sort((a, b) => a.t - b.t);
    if (!pts.length) return 1;
    if (u <= pts[0].t) return pts[0].s;
    if (u >= pts[pts.length - 1].t) return pts[pts.length - 1].s;
    for (let i = 1; i < pts.length; i++) {
      if (u <= pts[i].t) {
        const span = pts[i].t - pts[i - 1].t || 1;
        return pts[i - 1].s + (pts[i].s - pts[i - 1].s) * ((u - pts[i - 1].t) / span);
      }
    }
    return 1;
  }
  const prof = CURVE_PROFILES[clip.speedCurve];
  if (!prof) return 1;
  const idx = Math.min(prof.length - 1, Math.floor(clamp(u, 0, 1) * prof.length));
  return prof[idx];
}

/* Expand a (possibly curved) clip into constant-speed sub-clips for
   rendering. No curve → [clip] unchanged (identity). With a curve:
   CURVE_SLICES sub-clips whose speeds are base speed × normalised
   profile; audio is muted on a sub-clip whose effective speed is
   extreme (>8× or <0.125× — atempo chains that far would be mush;
   the video still plays). Sub-clips carry every other clip field
   (adj, focus, transitions live on the PARENT — the caller keeps
   transitionOut on the last sub-segment only). */
export function expandSpeedCurve(clip) {
  if (!clip || !clip.speedCurve || clip.speedCurve === 'none') return [clip];
  const base = clip.speed || 1;
  const srcDur = clip.out - clip.in;
  if (!(srcDur > 0)) return [clip];
  const n = CURVE_SLICES;
  const raw = [];
  let rawDur = 0;
  for (let i = 0; i < n; i++) {
    const r = curveFactorAt(clip, (i + 0.5) / n);
    raw.push(r);
    rawDur += (srcDur / n) / (base * r);
  }
  const target = srcDur / base;
  const k = rawDur / target; // normaliser: sum(len/(base*r*k)) == target
  return raw.map((r, i) => {
    const eff = base * r * k;
    return {
      ...clip,
      in: clip.in + (srcDur * i) / n,
      out: clip.in + (srcDur * (i + 1)) / n,
      speed: Math.round(eff * 10000) / 10000,
      speedCurve: null, curvePoints: undefined,
      muted: clip.muted || eff > 8 || eff < 0.125,
      _curveSlice: i
    };
  });
}

/* Total output duration of an expansion — must equal (out-in)/speed
   of the parent within one frame at 30 fps (proven in tests). */
export function expandedDuration(clip) {
  return expandSpeedCurve(clip).reduce((a, s) => a + (s.out - s.in) / (s.speed || 1), 0);
}

/* ---------- Curve mapping for the PREVIEW ----------
   The preview plays ONE video element per layer, so it cannot play
   the expansion's sub-clips — but it does not need to: the mapping
   from timeline-local time to source time is a pure function of the
   same slice table expandSpeedCurve renders from. curveSourceAt
   walks the identical CURVE_SLICES grid with the identical
   normaliser, so the frame the preview shows at local time τ is the
   frame the export puts at τ (up to the export's own frame
   quantisation). curveRateAt is the slice's effective speed — the
   preview sets it as the element's playbackRate so playback is
   smooth between the mapping's seek corrections. This pair is what
   retired the "curve applies on export" badge: curves now preview
   truthfully. */
export function curveNormaliser(clip) {
  const subs = expandSpeedCurve(clip);
  if (subs.length === 1 && subs[0] === clip) return 1;
  const base = clip.speed || 1;
  const srcDur = clip.out - clip.in;
  if (!(srcDur > 0)) return 1;
  let rawDur = 0;
  for (let i = 0; i < CURVE_SLICES; i++) rawDur += (srcDur / CURVE_SLICES) / (base * curveFactorAt(clip, (i + 0.5) / CURVE_SLICES));
  return rawDur / (srcDur / base);
}
function curveSlices(clip) {
  // [{srcLen, eff, outLen}] over the expansion grid, in order.
  const base = clip.speed || 1;
  const srcDur = clip.out - clip.in;
  const k = curveNormaliser(clip);
  const out = [];
  for (let i = 0; i < CURVE_SLICES; i++) {
    const eff = base * curveFactorAt(clip, (i + 0.5) / CURVE_SLICES) * k;
    out.push({ srcLen: srcDur / CURVE_SLICES, eff, outLen: (srcDur / CURVE_SLICES) / eff });
  }
  return out;
}
/* Source offset (seconds into the clip's source span) shown at
   timeline-local time `local` (seconds into the clip's output span).
   No curve → local * speed (the historical linear map). */
export function curveSourceAt(clip, local) {
  const base = clip.speed || 1;
  if (!clip || !clip.speedCurve || clip.speedCurve === 'none') return local * base;
  const slices = curveSlices(clip);
  let acc = 0, src = 0;
  for (const s of slices) {
    if (local < acc + s.outLen) return src + (local - acc) * s.eff;
    acc += s.outLen; src += s.srcLen;
  }
  return src;
}
/* Effective playback rate at timeline-local time `local`. */
export function curveRateAt(clip, local) {
  const base = clip.speed || 1;
  if (!clip || !clip.speedCurve || clip.speedCurve === 'none') return base;
  const slices = curveSlices(clip);
  let acc = 0;
  for (const s of slices) {
    if (local < acc + s.outLen) return s.eff;
    acc += s.outLen;
  }
  return slices.length ? slices[slices.length - 1].eff : base;
}

/* Args to render ONE timeline clip into a uniform segment file.
   clip: {in,out,volume,muted,speed, adj?, focusX?, focusY?, zoom?,
          speedCurve? (already expanded by export — see above)};
   media: {kind,w?,h?}; srcName/outName are FS names.
   opts: {canvasBg, canvasColor} — project canvas (state.js). With no
   adj, no focus/zoom and default canvas, the args are byte-identical
   to the pre-upgrade builder (regression-tested). */
export function segmentArgs(clip, media, srcName, outName, preset, opts = {}) {
  const vf = [];
  const outLen = (clip.out - clip.in) / (clip.speed || 1);
  if (clip.reverse && media.kind !== 'image') vf.push('reverse');
  if (clip.speed && clip.speed !== 1) vf.push(`setpts=PTS/${clip.speed}`);
  if (!isNeutralAdj(clip.adj)) vf.push(adjToFfmpeg(clip.adj));
  if (clip.flipH) vf.push('hflip');
  if (clip.flipV) vf.push('vflip');
  vf.push(fitFilter(preset, {
    canvasBg: opts.canvasBg, canvasColor: opts.canvasColor,
    focusX: clip.focusX, focusY: clip.focusY, zoom: clip.zoom,
    srcW: media && media.w, srcH: media && media.h
  }));
  // Clip fades run on the segment's OUTPUT timeline (after speed/fit):
  // video fade to/from black, audio afade with the same windows.
  const fadeIn = Math.min(Math.max(0, +clip.fadeIn || 0), outLen / 2);
  const fadeOut = Math.min(Math.max(0, +clip.fadeOut || 0), outLen / 2);
  if (fadeIn > 0) vf.push(`fade=t=in:st=0:d=${fadeIn.toFixed(3)}`);
  if (fadeOut > 0) vf.push(`fade=t=out:st=${(outLen - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(3)}`);
  if (media.kind === 'image' || media.hasAudio === false) {
    return segmentArgsSilent(clip, media, srcName, outName, preset, vf);
  }
  const args = ['-ss', String(clip.in), '-to', String(clip.out), '-i', srcName];
  args.push('-vf', vf.join(','));
  const af = [];
  if (clip.reverse) af.push('areverse');
  if (clip.speed && clip.speed !== 1) af.push(atempoChain(clip.speed));
  af.push('aresample=48000', 'aformat=channel_layouts=stereo');
  if (clip.muted) af.push('volume=0');
  else if (clip.volume !== undefined && clip.volume !== 1) af.push('volume=' + clamp(clip.volume, 0, 2));
  if (fadeIn > 0) af.push(`afade=t=in:st=0:d=${fadeIn.toFixed(3)}`);
  if (fadeOut > 0) af.push(`afade=t=out:st=${(outLen - fadeOut).toFixed(3)}:d=${fadeOut.toFixed(3)}`);
  args.push('-af', af.join(','));
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k',
            '-video_track_timescale', '90000', '-shortest', outName);
  return args;
}

function segmentArgsSilent(clip, media, srcName, outName, preset, vf) {
  const len = (clip.out - clip.in) / (clip.speed || 1);
  const args = [];
  if (media.kind === 'image') args.push('-loop', '1', '-t', String(len.toFixed(3)), '-i', srcName);
  else args.push('-ss', String(clip.in), '-to', String(clip.out), '-i', srcName);
  args.push('-f', 'lavfi', '-t', String(len.toFixed(3)), '-i', 'anullsrc=r=48000:cl=stereo');
  args.push('-vf', vf.join(','), '-map', '0:v', '-map', '1:a',
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k',
            '-video_track_timescale', '90000', '-shortest', outName);
  return args;
}

/* Args to join rendered segments.
   segments: [{name, len, transitionOut, transitionDur}] (len = timeline seconds)
   Returns { args, duration } — uses xfade/acrossfade when any transition is
   set, otherwise the concat demuxer list (written by the caller as listName). */
export function joinArgs(segments, outName, listName) {
  const hasT = segments.some((s, i) => i < segments.length - 1 && s.transitionOut && s.transitionOut !== 'none');
  if (!hasT) {
    return { args: ['-f', 'concat', '-safe', '0', '-i', listName, '-c', 'copy', '-movflags', '+faststart', outName], duration: segments.reduce((a, s) => a + s.len, 0), mode: 'concat' };
  }
  const args = [];
  for (const s of segments) args.push('-i', s.name);
  const fc = [];
  let vLabel = '[0:v]', aLabel = '[0:a]';
  let acc = segments[0].len; // duration of the chain so far
  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1];
    const isT = prev.transitionOut && prev.transitionOut !== 'none';
    const d = isT ? Math.min(prev.transitionDur || 0.5, prev.len / 2, segments[i].len / 2) : 0;
    const vOut = `[v${i}]`, aOut = `[a${i}]`;
    if (isT && d > 0.05) {
      const offset = Math.max(0, acc - d);
      const xf = transitionXfade(prev.transitionOut) || 'fade';
      fc.push(`${vLabel}[${i}:v]xfade=transition=${xf}:duration=${d.toFixed(3)}:offset=${offset.toFixed(3)}${vOut}`);
      fc.push(`${aLabel}[${i}:a]acrossfade=d=${d.toFixed(3)}${aOut}`);
      acc = acc - d + segments[i].len;
    } else {
      fc.push(`${vLabel}[${i}:v]concat=n=2:v=1:a=0${vOut}`);
      fc.push(`${aLabel}[${i}:a]concat=n=2:v=0:a=1${aOut}`);
      acc = acc + segments[i].len;
    }
    vLabel = vOut; aLabel = aOut;
  }
  args.push('-filter_complex', fc.join(';'), '-map', vLabel, '-map', aLabel,
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', outName);
  return { args, duration: acc, mode: 'xfade' };
}

/* Args for the final pass: burn captions (ASS via libass when available,
   else PNG overlays), overlay text PNGs, mix the music bed with ducking.
   inputs: { base, music: [{name,start,in,out,volume,loop}]|null, assName|null,
             captionPngs: [{name,start,end}] , textPngs: [{name,start,end}] }
   Everything is optional; returns args array or null when nothing to do. */
export function finalPassArgs(inp, outName, totalDur) {
  const { base, music, assName, captionPngs = [], textPngs = [], duck = true, musicVolume = 1, overlays = [], normalize = false } = inp;
  const pngs = [...captionPngs, ...textPngs];
  if (!music?.length && !assName && !pngs.length && !overlays.length && !normalize) return null;
  const args = ['-i', base];
  const fc = [];
  let vLabel = '[0:v]', aLabel = '[0:a]';
  // A bracketed label may only be -map'ed if a filter in fc actually
  // produces it. Track which streams the filtergraph outputs; a stream
  // with no filter must be mapped by its plain stream specifier
  // ('0:v' / '0:a') instead — '-map [0:a]' aborts ffmpeg with
  // "Output with label '0:a' does not exist".
  let vFiltered = false, aFiltered = false;
  let inputCount = 1; // input 0 = base
  // Music bed: each clip delayed to its start, then mixed.
  if (music && music.length) {
    const mLabels = [];
    music.forEach((m, i) => {
      const idx = inputCount++;
      if (m.loop) args.push('-stream_loop', '-1');
      args.push('-i', m.name);
      const span = m.span || (m.out - m.in);
      const parts = [`atrim=${m.in}:${(m.in + span).toFixed(3)}`, 'asetpts=PTS-STARTPTS', 'aresample=48000', 'aformat=channel_layouts=stereo'];
      if (m.volume !== undefined && m.volume !== 1) parts.push('volume=' + clamp(m.volume * musicVolume, 0, 2));
      else if (musicVolume !== 1) parts.push('volume=' + musicVolume);
      // Per-clip fades, on the clip's own (trimmed) timeline — before
      // the delay/pad that positions it on the project timeline.
      const mfi = Math.min(Math.max(0, +m.fadeIn || 0), span / 2);
      const mfo = Math.min(Math.max(0, +m.fadeOut || 0), span / 2);
      if (mfi > 0) parts.push(`afade=t=in:st=0:d=${mfi.toFixed(3)}`);
      if (mfo > 0) parts.push(`afade=t=out:st=${(span - mfo).toFixed(3)}:d=${mfo.toFixed(3)}`);
      if (m.start > 0) parts.push(`adelay=${Math.round(m.start * 1000)}:all=1`);
      parts.push(`apad=whole_dur=${totalDur.toFixed(3)}`, `atrim=0:${totalDur.toFixed(3)}`);
      fc.push(`[${idx}:a]${parts.join(',')}[mus${i}]`);
      mLabels.push(`[mus${i}]`);
    });
    if (mLabels.length > 1) { fc.push(`${mLabels.join('')}amix=inputs=${mLabels.length}:duration=longest:normalize=0[musbed]`); }
    else fc.push(`${mLabels[0]}anull[musbed]`);
    if (duck) {
      fc.push(`${aLabel}asplit=2[mainA][scA]`);
      fc.push(`[musbed][scA]sidechaincompress=threshold=0.02:ratio=8:attack=200:release=900[ducked]`);
      fc.push(`[mainA][ducked]amix=inputs=2:duration=first:normalize=0[aout]`);
    } else {
      fc.push(`${aLabel}[musbed]amix=inputs=2:duration=first:normalize=0[aout]`);
    }
    aLabel = '[aout]';
    aFiltered = true;
  }
  // Image overlays (logos / stickers / PIP stills) — chained BEFORE
  // the caption/text PNGs so words always sit on top of pictures.
  // Entry: { name, w (target width px), x, y (top-left px on the
  // output frame), opacity 0..1, start, end }. Geometry is computed
  // by the caller (export.js) from the overlay's fractional state.
  overlays.forEach((o, i) => {
    const idx = inputCount++;
    args.push('-i', o.name);
    const parts = [`scale=${Math.max(2, Math.round(o.w))}:-1`, 'format=rgba'];
    if (o.opacity !== undefined && o.opacity < 1) parts.push(`colorchannelmixer=aa=${clamp(o.opacity, 0, 1)}`);
    fc.push(`[${idx}:v]${parts.join(',')}[ovl${i}]`);
    const enable = `enable='between(t,${(+o.start).toFixed(3)},${(+o.end).toFixed(3)})'`;
    fc.push(`${vLabel}[ovl${i}]overlay=${Math.round(o.x)}:${Math.round(o.y)}:${enable}[ovout${i}]`);
    vLabel = `[ovout${i}]`;
    vFiltered = true;
  });
  // Loudness normalisation (single-pass loudnorm to the Shorts /
  // streaming target) — runs on the final mixed audio, after ducking.
  if (normalize) {
    fc.push(`${aLabel}loudnorm=I=-14:TP=-1.5:LRA=11[anorm]`);
    aLabel = '[anorm]';
    aFiltered = true;
  }
  // Text + caption PNG overlays. An entry may carry
  // anim {type:'fade'|'slide-up'|'slide-down'|'zoom-in', dur} (text
  // overlays; state.js texts[].anim). Animated PNGs are looped for
  // the whole timeline so their stream timestamps line up with the
  // overlay's t, then:
  //   fade     — fade alpha in/out on the PNG stream itself;
  //   slide-*  — overlay y is a linear expression of t over the
  //              first `dur` seconds of the entry's window (the PNG
  //              is full-frame, so the travel distance is the frame
  //              height H — (H-h) would be 0);
  //   zoom-in  — scale=eval=frame grows the PNG from 50% to 100%
  //              over `dur`, overlay re-centres every frame.
  // The overlay enable window is EXACTLY the historical
  // between(t,start,end) in all cases. Non-animated entries produce
  // byte-identical args to the pre-upgrade builder.
  pngs.forEach((p, i) => {
    const idx = inputCount++;
    const anim = p.anim && p.anim.type && p.anim.type !== 'none' ? p.anim : null;
    const dur = anim ? Math.max(0.05, Math.min(+anim.dur || 0.4, Math.max(0.05, p.end - p.start))) : 0;
    if (anim) args.push('-loop', '1', '-t', totalDur.toFixed(3));
    args.push('-i', p.name);
    const out = `[ov${i}]`;
    const enable = `enable='between(t,${p.start.toFixed(3)},${p.end.toFixed(3)})'`;
    let srcLabel = `[${idx}:v]`;
    if (anim && anim.type === 'fade') {
      const foStart = Math.max(p.start, p.end - dur);
      fc.push(`${srcLabel}format=rgba,fade=t=in:st=${p.start.toFixed(3)}:d=${dur.toFixed(3)}:alpha=1,fade=t=out:st=${foStart.toFixed(3)}:d=${dur.toFixed(3)}:alpha=1[anim${i}]`);
      srcLabel = `[anim${i}]`;
      fc.push(`${vLabel}${srcLabel}overlay=0:0:${enable}${out}`);
    } else if (anim && anim.type === 'zoom-in') {
      const g = `(0.5+0.5*min(1\\,(t-${p.start.toFixed(3)})/${dur.toFixed(3)}))`;
      fc.push(`${srcLabel}scale=w='iw*${g}':h='ih*${g}':eval=frame[anim${i}]`);
      srcLabel = `[anim${i}]`;
      fc.push(`${vLabel}${srcLabel}overlay=(W-w)/2:(H-h)/2:${enable}${out}`);
    } else if (anim && (anim.type === 'slide-up' || anim.type === 'slide-down')) {
      const sign = anim.type === 'slide-up' ? '' : '-';
      const y = `'${sign}H*max(0\\,min(1\\,1-(t-${p.start.toFixed(3)})/${dur.toFixed(3)}))'`;
      fc.push(`${vLabel}${srcLabel}overlay=0:${y}:${enable}${out}`);
    } else {
      fc.push(`${vLabel}${srcLabel}overlay=0:0:${enable}${out}`);
    }
    vLabel = out;
    vFiltered = true;
  });
  // ASS caption burn-in last (libass renders in video space; file read from FS).
  if (assName) {
    fc.push(`${vLabel}subtitles=${assName}[vburn]`);
    vLabel = '[vburn]';
    vFiltered = true;
  }
  args.push('-filter_complex', fc.join(';'), '-map', vFiltered ? vLabel : '0:v', '-map', aFiltered ? aLabel : '0:a',
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k',
            '-movflags', '+faststart', '-t', totalDur.toFixed(3), outName);
  return args;
}

/* ---------- Target-size compression (WhatsApp / slow internet) ----------
   Honest local plan: from the finished timeline duration we derive a
   total bitrate that should land near the chosen MB cap, reserve a
   sensible AAC share, and shrink the frame when the bitrate cannot
   feed the export shape (a smaller clean frame beats a blocky big
   one). MB here is decimal (1 MB = 1,000,000 bytes, as WhatsApp-style
   limits are quoted) and the plan aims at 94% of the cap to leave
   container headroom; export.js re-checks the real bytes and retries
   lower if the first encode overshoots. Nothing is uploaded. */
export const SIZE_TARGETS_MB = Object.freeze([16, 25, 50]);
export function targetSizePlan(targetMB, durationSec, preset, scale = 1) {
  const mb = +targetMB || 0;
  const dur = Math.max(0.1, +durationSec || 0);
  if (!mb) return null;
  const { w, h } = presetDims(preset);
  const totalKbps = Math.max(160, Math.floor((mb * 1000000 * 8 * 0.94 * clamp(scale, 0.2, 1)) / dur / 1000));
  const audioKbps = totalKbps >= 1600 ? 128 : totalKbps >= 800 ? 96 : 64;
  const videoKbps = Math.max(80, totalKbps - audioKbps);
  // ~0.07 bits/pixel/frame at 30fps is a fair x264 veryfast budget.
  const maxPixels = (videoKbps * 1000) / (30 * 0.07);
  const shrink = Math.min(1, Math.sqrt(maxPixels / (w * h)));
  const even = (v) => Math.max(160, Math.round(v / 2) * 2);
  return {
    targetMB: mb, durationSec: dur, totalKbps, audioKbps, videoKbps,
    w: even(w * shrink), h: even(h * shrink), fps: 30
  };
}
export function compressArgs(inp, outName, plan) {
  return ['-i', inp,
    '-vf', `scale=${plan.w}:${plan.h}:flags=lanczos,fps=${plan.fps}`,
    '-c:v', 'libx264', '-preset', 'veryfast',
    '-b:v', plan.videoKbps + 'k', '-maxrate', Math.round(plan.videoKbps * 1.1) + 'k',
    '-bufsize', (plan.videoKbps * 2) + 'k',
    '-c:a', 'aac', '-b:a', plan.audioKbps + 'k', '-ar', '48000', '-ac', '2',
    '-movflags', '+faststart', '-t', plan.durationSec.toFixed(3), outName];
}

/* Extract-audio args for analysis: mono 16 kHz WAV, capped for speed. */
export function extractAudioArgs(srcName, outName, capSec = 3600) {
  return ['-i', srcName, '-vn', '-ac', '1', '-ar', '16000', '-t', String(capSec), outName];
}

/* Extract a clip's audio as a music-track file (the user-facing
   "Extract audio" action): the clip's source span, full quality
   stereo AAC in an .m4a container. */
export function extractClipAudioArgs(srcName, outName, clip) {
  return ['-ss', String(clip.in), '-to', String(clip.out), '-i', srcName,
          '-vn', '-c:a', 'aac', '-b:a', '160k', '-ar', '48000', '-ac', '2', outName];
}
