/* CutMint core logic — pure functions, no DOM. Imported by the browser app
   and by the Node unit tests. Everything here is deterministic and testable. */

export function clamp(v, a, b) { return Math.min(b, Math.max(a, v)); }
export function round3(v) { return Math.round(v * 1000) / 1000; }

export function fmtTime(t) {
  if (!isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60), s = t - m * 60;
  return m + ':' + (s < 10 ? '0' : '') + s.toFixed(1);
}
export function fmtClock(t) {
  if (!isFinite(t) || t < 0) t = 0;
  const m = Math.floor(t / 60), s = Math.floor(t - m * 60);
  return m + ':' + String(s).padStart(2, '0');
}

/* ---------- Loudness / silence ----------
   Input: mono PCM samples (Float32Array, -1..1) + sampleRate.
   Output: windows of RMS in dBFS, plus silent/loud region lists. */
export function loudnessWindows(samples, sampleRate, winSec = 0.05) {
  const win = Math.max(1, Math.round(sampleRate * winSec));
  const out = [];
  for (let i = 0; i < samples.length; i += win) {
    let sum = 0, n = 0;
    const end = Math.min(samples.length, i + win);
    for (let j = i; j < end; j++) { sum += samples[j] * samples[j]; n++; }
    const rms = n ? Math.sqrt(sum / n) : 0;
    out.push({ t: i / sampleRate, db: rms <= 1e-7 ? -80 : 20 * Math.log10(rms) });
  }
  return out;
}

/* Regions where loudness stays below thresholdDb for at least minSec. */
export function silentRegions(windows, thresholdDb = -45, minSec = 0.35) {
  const regions = [];
  let start = null, lastT = 0;
  const winSec = windows.length > 1 ? windows[1].t - windows[0].t : 0.05;
  for (const w of windows) {
    if (w.db < thresholdDb) { if (start === null) start = w.t; lastT = w.t; }
    else {
      if (start !== null && lastT + winSec - start >= minSec) regions.push({ start, end: lastT + winSec });
      start = null;
    }
  }
  if (start !== null && lastT + winSec - start >= minSec) regions.push({ start, end: lastT + winSec });
  return regions;
}

/* Fraction of a [a,b] range covered by silence regions (0..1). */
export function silenceFraction(regions, a, b) {
  if (b <= a) return 0;
  let covered = 0;
  for (const r of regions) {
    const s = Math.max(a, r.start), e = Math.min(b, r.end);
    if (e > s) covered += e - s;
  }
  return clamp(covered / (b - a), 0, 1);
}

/* Mean loudness (dB) over a time range from windows. */
export function meanDb(windows, a, b) {
  let sum = 0, n = 0;
  for (const w of windows) if (w.t >= a && w.t < b) { sum += Math.pow(10, w.db / 10); n++; }
  if (!n) return -80;
  return 10 * Math.log10(sum / n);
}

/* ---------- Beat detection ----------
   Energy-onset detection on a loudness envelope.
   Input: windows [{t, db}] (from loudnessWindows at ~20ms hop ideally),
   Output: { bpm, beats: [times], strength } */
export function detectBeats(windows, minBpm = 60, maxBpm = 180) {
  if (windows.length < 16) return { bpm: 0, beats: [], strength: 0 };
  const hop = windows[1].t - windows[0].t;
  // Onset envelope: positive energy increases.
  const energy = windows.map(w => Math.pow(10, w.db / 10));
  const onset = new Array(energy.length).fill(0);
  for (let i = 1; i < energy.length; i++) {
    const d = energy[i] - energy[i - 1];
    if (d > 0) onset[i] = d;
  }
  // Autocorrelate onset envelope over the BPM range to find the period.
  const minLag = Math.floor(60 / maxBpm / hop), maxLag = Math.ceil(60 / minBpm / hop);
  let bestLag = 0, bestVal = 0;
  for (let lag = minLag; lag <= maxLag && lag < onset.length / 2; lag++) {
    let v = 0;
    for (let i = lag; i < onset.length; i++) v += onset[i] * onset[i - lag];
    if (v > bestVal) { bestVal = v; bestLag = lag; }
  }
  if (!bestLag) return { bpm: 0, beats: [], strength: 0 };
  const period = bestLag * hop;
  const bpm = 60 / period;
  // Phase: find offset that maximises onset energy on the beat grid.
  let bestPhase = 0, bestScore = -1;
  const steps = Math.min(40, bestLag);
  for (let p = 0; p < steps; p++) {
    const off = (p / steps) * period;
    let score = 0;
    for (let t = off; t < windows[windows.length - 1].t; t += period) {
      const idx = Math.round(t / hop);
      if (idx >= 0 && idx < onset.length) score += onset[idx];
    }
    if (score > bestScore) { bestScore = score; bestPhase = off; }
  }
  const beats = [];
  for (let t = bestPhase; t <= windows[windows.length - 1].t; t += period) beats.push(round3(t));
  const meanOnset = onset.reduce((a, b) => a + b, 0) / onset.length;
  return { bpm: Math.round(bpm * 10) / 10, beats, strength: meanOnset > 0 ? bestScore / (meanOnset * beats.length + 1e-9) : 0 };
}

/* Snap a time to the nearest beat (within maxDist seconds), else unchanged. */
export function snapToBeat(t, beats, maxDist = 0.35) {
  let best = null, bestD = Infinity;
  for (const b of beats) { const d = Math.abs(b - t); if (d < bestD) { bestD = d; best = b; } }
  return best !== null && bestD <= maxDist ? best : t;
}

/* ---------- Segment scoring & auto-edit selection ----------
   A clip analysis: { duration, windows (loudness), silences, motion: [{t, v}] }
   Candidate segments are windows of segLen slid across the clip, scored by
   loudness + motion, penalised by silence. */
export function scoreSegments(analysis, segLen = 3, hop = 0.5) {
  const { duration, windows = [], silences = [], motion = [] } = analysis;
  const segs = [];
  if (duration < 0.8) return segs;
  const len = Math.min(segLen, duration);
  for (let a = 0; a + len <= duration + 1e-6; a += hop) {
    const b = a + len;
    const db = meanDb(windows, a, b);
    const loudScore = clamp((db + 55) / 40, 0, 1);           // -55dB..-15dB → 0..1
    let mSum = 0, mN = 0;
    for (const m of motion) if (m.t >= a && m.t < b) { mSum += m.v; mN++; }
    const motionScore = mN ? clamp((mSum / mN) / 24, 0, 1) : 0.3; // frame-diff units
    const sil = silenceFraction(silences, a, b);
    const score = 0.45 * loudScore + 0.45 * motionScore + 0.10 - 0.55 * sil;
    segs.push({ start: round3(a), end: round3(b), score: round3(score), silence: round3(sil) });
  }
  return segs;
}

/* Pick segments across clips to fill targetSec.
   clips: [{ mediaId, duration, segments: [...] }] in bin order.
   Rules: strongest segment overall opens; no overlapping picks within a clip;
   per-clip cap keeps variety; remaining picks favour energy flow (desc score)
   while the final list is returned in play order: opener first, then the rest
   in source-chronological order. Cut points snapped to beats when given. */
export function selectEdit(clips, targetSec, beats = []) {
  const all = [];
  for (const c of clips) for (const s of c.segments || []) all.push({ ...s, mediaId: c.mediaId, dur: c.duration });
  if (!all.length) return [];
  const sorted = [...all].sort((x, y) => y.score - x.score);
  const picked = [];
  let total = 0;
  const perClip = new Map();
  const overlaps = (cand) => picked.some(p => p.mediaId === cand.mediaId && cand.start < p.end - 0.25 && cand.end > p.start + 0.25);
  // Pass 1: strict — cap each clip at 40% of target.
  for (const cand of sorted) {
    if (total >= targetSec) break;
    const used = perClip.get(cand.mediaId) || 0;
    if (used > targetSec * 0.4) continue;
    if (overlaps(cand)) continue;
    picked.push(cand); total += cand.end - cand.start; perClip.set(cand.mediaId, used + (cand.end - cand.start));
  }
  // Pass 2: relax the cap if still short.
  if (total < targetSec * 0.9) {
    for (const cand of sorted) {
      if (total >= targetSec) break;
      if (picked.includes(cand) || overlaps(cand)) continue;
      picked.push(cand); total += cand.end - cand.start;
    }
  }
  if (!picked.length) return [];
  const opener = picked.reduce((a, b) => (b.score > a.score ? b : a));
  const rest = picked.filter(p => p !== opener)
    .sort((a, b) => (a.mediaId === b.mediaId ? a.start - b.start : 0));
  const ordered = [opener, ...rest];
  // Snap cut points (segment ends) to beats in timeline time.
  let t = 0;
  return ordered.map(p => {
    const len = p.end - p.start;
    let end = t + len;
    if (beats.length) end = snapToBeat(end, beats, 0.3);
    const item = { mediaId: p.mediaId, in: p.start, out: round3(p.start + Math.max(0.5, end - t)), score: p.score };
    t += item.out - item.in;
    return item;
  });
}

/* ---------- SRT ---------- */
export function srtTimeToSec(s) {
  const m = String(s).trim().match(/(\d+):(\d+):(\d+)[,.](\d+)/);
  if (!m) return 0;
  return (+m[1]) * 3600 + (+m[2]) * 60 + (+m[3]) + (+m[4]) / 1000;
}
export function secToSrtTime(t) {
  t = Math.max(0, t);
  const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = Math.floor(t % 60), ms = Math.round((t % 1) * 1000);
  const p = (n, l = 2) => String(n).padStart(l, '0');
  return `${p(h)}:${p(m)}:${p(s)},${p(ms, 3)}`;
}
export function parseSrt(text) {
  const blocks = String(text).replace(/\r\n/g, '\n').split(/\n\s*\n/);
  const caps = [];
  for (const b of blocks) {
    const lines = b.split('\n').filter(l => l.trim() !== '');
    const ti = lines.findIndex(l => l.includes('-->'));
    if (ti < 0) continue;
    const [a, bb] = lines[ti].split('-->').map(x => x.trim().split(' ')[0]);
    const txt = lines.slice(ti + 1).join('\n').trim();
    if (txt) caps.push({ start: round3(srtTimeToSec(a)), end: round3(srtTimeToSec(bb)), text: txt });
  }
  return caps.sort((a, b) => a.start - b.start);
}
export function toSrt(caps) {
  return caps.map((c, i) => `${i + 1}\n${secToSrtTime(c.start)} --> ${secToSrtTime(c.end)}\n${c.text}\n`).join('\n');
}

/* ---------- Caption burn-in styles ----------
   Three named styles. A style is a concrete set of the same fields the
   caption controls edit (size / colour / background box / bold), so the
   preview, the ASS burn-in and the PNG-overlay fallback all render the
   picked style identically — one style object, every path. */
export const CAPTION_STYLE_PRESETS = {
  classic: { label: 'Classic', size: 34, color: '#FFFFFF', bg: true, bold: true },
  pop:     { label: 'Bold Pop', size: 46, color: '#FFD60A', bg: true, bold: true },
  minimal: { label: 'Minimal', size: 28, color: '#FFFFFF', bg: false, bold: false }
};

/* Apply a named style to a caption style object: the preset's fields win,
   position (the user's own placement choice) is kept. Unknown names leave
   the style untouched apart from clearing the preset marker. */
export function applyCaptionPreset(style, presetId) {
  const p = CAPTION_STYLE_PRESETS[presetId];
  const base = { size: 34, color: '#FFFFFF', bg: true, position: 'bottom', bold: true, ...(style || {}) };
  if (!p) return { ...base, preset: null };
  return { ...base, size: p.size, color: p.color, bg: p.bg, bold: p.bold, preset: presetId };
}

/* ASS subtitle file for burn-in (libass). Style: PlayRes 1280x720 space. */
export function assEscape(s) { return String(s).replace(/\n/g, '\\N').replace(/[{}\\]/g, ''); }
export function toAss(caps, style) {
  const { size = 34, color = '#FFFFFF', bg = true, position = 'bottom', bold = true } = style || {};
  const rgb = color.replace('#', '');
  const assColor = '&H00' + rgb.slice(4, 6) + rgb.slice(2, 4) + rgb.slice(0, 2); // AABBGGRR
  const align = position === 'top' ? 8 : position === 'middle' ? 5 : 2;
  const borderStyle = bg ? 3 : 1;
  const assT = (t) => {
    const h = Math.floor(t / 3600), m = Math.floor((t % 3600) / 60), s = (t % 60);
    return `${h}:${String(m).padStart(2, '0')}:${s.toFixed(2).padStart(5, '0')}`;
  };
  let out = `[Script Info]\nScriptType: v4.00+\nPlayResX: 1280\nPlayResY: 720\n\n[V4+ Styles]\nFormat: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding\nStyle: CM,Arial,${size},${assColor},&H000000FF,&H00000000,&H96000000,${bold === false ? 0 : -1},0,0,0,100,100,0,0,${borderStyle},1.5,0,${align},24,24,36,1\n\n[Events]\nFormat: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text\n`;
  for (const c of caps) out += `Dialogue: 0,${assT(c.start)},${assT(c.end)},CM,,0,0,0,,${assEscape(c.text)}\n`;
  return out;
}

/* ---------- Silence removal ----------
   Given a clip's silent regions (source time), return the ranges to KEEP:
   silence is cut, `padding` seconds are kept around each cut point so words
   are not clipped, ranges shorter than minSeg are dropped (unless that would
   delete everything — then the loudest range survives). */
export function keepRanges(duration, silences, padding = 0.15, minSeg = 0.4) {
  const cuts = (silences || [])
    .map(r => ({ start: Math.max(0, r.start + padding), end: Math.min(duration, r.end - padding) }))
    .filter(r => r.end - r.start > 0.05)
    .sort((a, b) => a.start - b.start);
  const keeps = [];
  let cur = 0;
  for (const c of cuts) {
    if (c.start > cur) keeps.push({ start: round3(cur), end: round3(c.start) });
    cur = Math.max(cur, c.end);
  }
  if (cur < duration) keeps.push({ start: round3(cur), end: round3(duration) });
  const good = keeps.filter(k => k.end - k.start >= minSeg);
  if (good.length) return good;
  // Everything was silent or too fragmented: keep the single longest range.
  if (keeps.length) return [keeps.reduce((a, b) => (b.end - b.start > a.end - a.start ? b : a))];
  return [{ start: 0, end: round3(duration) }];
}

/* ---------- Transitions ----------
   A clip may carry transitionOut (an id from TRANSITIONS below) and
   transitionDur (seconds). EVERY non-'none' transition overlaps the
   two clips in the export: joinArgs renders each as an xfade, so all
   of them shorten total runtime by the transition duration, and the
   timeline maths here must match. 'black'/'white' are the dips
   (fadeblack/fadewhite); the rest are true blends/moves. */
export const TRANSITIONS = Object.freeze([
  { id: 'fade',       label: 'Crossfade',      xfade: 'fade' },
  { id: 'dissolve',   label: 'Dissolve',       xfade: 'dissolve' },
  { id: 'black',      label: 'Dip to black',   xfade: 'fadeblack' },
  { id: 'white',      label: 'Dip to white',   xfade: 'fadewhite' },
  { id: 'wipeleft',   label: 'Wipe left',      xfade: 'wipeleft' },
  { id: 'wiperight',  label: 'Wipe right',     xfade: 'wiperight' },
  { id: 'wipeup',     label: 'Wipe up',        xfade: 'wipeup' },
  { id: 'wipedown',   label: 'Wipe down',      xfade: 'wipedown' },
  { id: 'slideleft',  label: 'Slide left',     xfade: 'slideleft' },
  { id: 'slideright', label: 'Slide right',    xfade: 'slideright' },
  { id: 'slideup',    label: 'Slide up',       xfade: 'slideup' },
  { id: 'slidedown',  label: 'Slide down',     xfade: 'slidedown' },
  { id: 'circleopen', label: 'Circle open',    xfade: 'circleopen' },
  { id: 'circleclose', label: 'Circle close',  xfade: 'circleclose' },
  { id: 'radial',     label: 'Radial',         xfade: 'radial' },
  { id: 'pixelize',   label: 'Pixelize',       xfade: 'pixelize' }
]);
export const TRANSITION_IDS = Object.freeze(['none', ...TRANSITIONS.map(t => t.id)]);
export function transitionXfade(id) {
  const t = TRANSITIONS.find(x => x.id === id);
  return t ? t.xfade : null;
}
export function transitionOverlap(clips, i) {
  const c = clips[i];
  if (!c || !c.transitionOut || c.transitionOut === 'none' || i >= clips.length - 1) return 0;
  const a = (c.out - c.in) / (c.speed || 1), b = (clips[i + 1].out - clips[i + 1].in) / (clips[i + 1].speed || 1);
  return Math.min(c.transitionDur || 0.5, a / 2, b / 2);
}
export function edlDurationT(clips) {
  let total = edlDuration(clips);
  for (let i = 0; i < clips.length; i++) total -= transitionOverlap(clips, i);
  return Math.max(0, total);
}

/* ---------- EDL helpers ---------- */
export function edlDuration(clips) {
  return clips.reduce((a, c) => a + Math.max(0, (c.out - c.in) / (c.speed || 1)), 0);
}
/* Map a timeline time to {clipIndex, sourceTime} or null. */
export function edlLocate(clips, t) {
  let acc = 0;
  for (let i = 0; i < clips.length; i++) {
    const c = clips[i], len = (c.out - c.in) / (c.speed || 1);
    if (t < acc + len || i === clips.length - 1) {
      return { index: i, sourceTime: c.in + clamp((t - acc) * (c.speed || 1), 0, c.out - c.in), clipStart: acc };
    }
    acc += len;
  }
  return null;
}
