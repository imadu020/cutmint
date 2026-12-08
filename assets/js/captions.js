/* CutMint captions: list + SRT import/export + style controls +
   speech-recognition auto-captions (Web Speech API). */
import { S, uid, changed, clipStarts, clipLen } from './state.js';
import { parseSrt, toSrt, clamp, round3, fmtClock, applyCaptionPreset, CAPTION_STYLE_PRESETS } from './core.js';
import { escapeHtml } from './timeline.js';

export function renderCaptionsPanel(root, preview, status) {
  const list = root.querySelector('#capList');
  list.innerHTML = S.captions.map(c => {
    const sel = S.selected && S.selected.type === 'caption' && S.selected.id === c.id ? ' sel' : '';
    return `<button class="cap-row${sel}" data-id="${c.id}"><span class="cap-time">${fmtClock(c.start)}</span><span class="cap-text">${escapeHtml(c.text.split('\n')[0])}</span></button>`;
  }).join('') || '<p class="bin-empty">No captions yet. Add one at the playhead, import an .srt, or use speech captions.</p>';
  list.querySelectorAll('.cap-row').forEach(row => row.addEventListener('click', () => {
    const c = S.captions.find(x => x.id === row.dataset.id);
    if (c) { S.selected = { type: 'caption', id: c.id }; preview.seek(c.start); changed(); }
  }));

  const st = S.capStyle;
  const size = root.querySelector('#capSize'), color = root.querySelector('#capColor'),
        bg = root.querySelector('#capBg'), pos = root.querySelector('#capPos'),
        preset = root.querySelector('#capPreset');
  if (size) { size.value = st.size; color.value = st.color; bg.checked = !!st.bg; pos.value = st.position; }
  if (preset) preset.value = (st.preset && CAPTION_STYLE_PRESETS[st.preset]) ? st.preset : 'classic';
}

export function wireCaptionsPanel(root, preview, status) {
  const st = S.capStyle;
  const upd = () => { preview.render(preview.t); changed(); };
  root.querySelector('#capSize').addEventListener('input', e => { st.size = +e.target.value; upd(); });
  root.querySelector('#capColor').addEventListener('input', e => { st.color = e.target.value; upd(); });
  root.querySelector('#capBg').addEventListener('change', e => { st.bg = e.target.checked; upd(); });
  root.querySelector('#capPos').addEventListener('change', e => { st.position = e.target.value; upd(); });
  const presetSel = root.querySelector('#capPreset');
  if (presetSel) presetSel.addEventListener('change', e => {
    if (!e.target.value) return;
    Object.assign(S.capStyle, applyCaptionPreset(S.capStyle, e.target.value));
    upd();
  });
  root.querySelector('#capAdd').addEventListener('click', () => {
    const t = preview.t;
    const c = { id: uid('cap'), start: Math.round(t * 10) / 10, end: Math.round((t + 2.5) * 10) / 10, text: 'Caption text' };
    S.captions.push(c); S.captions.sort((a, b) => a.start - b.start);
    S.selected = { type: 'caption', id: c.id };
    changed();
  });
  root.querySelector('#capSrtImport').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    const caps = parseSrt(await f.text());
    for (const c of caps) S.captions.push({ id: uid('cap'), ...c });
    S.captions.sort((a, b) => a.start - b.start);
    status(caps.length + ' captions imported from ' + f.name + '.');
    e.target.value = '';
    changed();
  });
  root.querySelector('#capSrtExport').addEventListener('click', () => {
    if (!S.captions.length) { status('No captions to export yet'); return; }
    const blob = new Blob([toSrt(S.captions)], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'captions.srt'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    status('captions.srt downloaded — ' + S.captions.length + ' cue' + (S.captions.length > 1 ? 's' : '') + '.');
  });
}

/* ---------- Speech captions (Web Speech API) ----------
   Honest mechanics: the browser's recogniser listens through the microphone
   while the selected clip plays out loud. It cannot read a file directly.
   Timings are estimates from when each phrase was heard — cues stay editable. */
export const speechAvailable = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);

export function startSpeechCaptions({ clipId, lang, preview, status, onState }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { status('Speech recognition is not available in this browser. Chrome on desktop supports it best.'); return null; }
  const idx = S.clips.findIndex(c => c.id === clipId);
  if (idx < 0) { status('Pick a timeline clip first.'); return null; }
  const clip = S.clips[idx];
  const start = clipStarts()[idx];
  const end = start + clipLen(clip);
  const rec = new SR();
  rec.continuous = true; rec.interimResults = false; rec.lang = lang || 'en-US';
  let running = true, t0 = null, lastEnd = start;
  preview.seek(start);
  preview.play();
  t0 = performance.now();
  const poll = setInterval(() => {
    if (!running) { clearInterval(poll); return; }
    if (preview.t >= end - 0.05 || !preview.playing) stop();
  }, 250);
  rec.onresult = (ev) => {
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (!r.isFinal) continue;
      const text = r[0].transcript.trim();
      if (!text) continue;
      const now = start + (performance.now() - t0) / 1000;
      const cueEnd = clamp(now, lastEnd + 0.4, end);
      const words = text.split(/\s+/).length;
      const est = clamp(words / 2.6, 0.8, Math.max(0.8, cueEnd - lastEnd));
      const cueStart = Math.round(Math.max(lastEnd, cueEnd - est) * 10) / 10;
      const cueEndR = Math.round(cueEnd * 10) / 10;
      /* Word timings inside the phrase window are ESTIMATES (character-
         length weighting — see buildCaptions below); the phrase window
         itself is when the recogniser actually heard the words. */
      const built = buildCaptionsFromPhrases([{ text, start: cueStart, end: cueEndR }]);
      for (const ch of built.chunks) {
        S.captions.push({ id: uid('cap'), start: ch.start, end: ch.end, text: ch.text, words: ch.words });
      }
      S.captions.sort((a, b) => a.start - b.start);
      lastEnd = cueEnd;
      changed();
    }
  };
  rec.onend = () => { if (running) { try { rec.start(); } catch (e) {} } };
  rec.onerror = (e) => {
    if (!running) return;
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      status('Microphone permission was blocked — speech captions need mic access because the browser listens while the clip plays.');
    } else {
      status('Speech captions stopped (' + (e.error || 'unknown error') + ') — the recogniser is no longer listening. Cues captured so far are kept.');
    }
    stop(true);
  };
  function stop(quiet) {
    if (!running) return;
    running = false;
    clearInterval(poll);
    try { rec.stop(); } catch (e) {}
    preview.pause();
    if (!quiet) status('Speech captions finished for this clip. Check the cues on the caption track — timings are approximate, drag to fix.');
    if (onState) onState(false);
  }
  try { rec.start(); } catch (e) { status('Could not start speech recognition: ' + e.message); return null; }
  if (onState) onState(true);
  return { stop };
}

/* =====================================================================
   KARAOKE WORD-BY-WORD CAPTIONS — lifted from ClipMint Studio
   (~/workspace/quickearn/assets/js/studio/core.js chunkScript /
   buildCaptions / buildCaptionsFromPhrases, beyond.js CAPTION_PRESETS,
   studio.js captionPng) and adapted to CutMint's cue model:
   a cue is {id,start,end,text} plus an OPTIONAL
   words: [{w,start,end}] layer. Cues without words are untouched by
   everything below and render exactly as they always have.

   HONESTY NOTE: word timings produced here are ESTIMATES. Words are
   timed across their cue/phrase window weighted by character length
   (+1), which tracks speech pacing approximately — they are NOT
   measured from the audio. Only speech-recognition phrase windows and
   SRT timings are real timings; the per-word split inside them is an
   estimate, and cues stay editable so users can fix drift.
   ===================================================================== */

/* Split a script into caption chunks of ≤5 words and ≤40 chars,
   breaking on line, then sentence, boundaries first. (ClipMint verbatim.) */
export function chunkScript(text) {
  const chunks = [];
  const lines = String(text).replace(/\r\n/g, '\n').split('\n');
  for (const line of lines) {
    const sentences = line.split(/(?<=[.!?…])\s+/);
    for (const s of sentences) {
      const words = s.trim().split(/\s+/).filter(Boolean);
      let cur = [];
      const flush = () => { if (cur.length) { chunks.push(cur); cur = []; } };
      for (const w of words) {
        const joined = [...cur, w].join(' ');
        if (cur.length && (cur.length >= 5 || joined.length > 40)) flush();
        cur.push(w);
      }
      flush();
    }
  }
  return chunks;
}

/* Chunk + time a script across [start, end]. Returns
   { chunks: [{start,end,text,words:[{w,start,end}]}],
     events: [{start,end,chunk,wordIndex}] } — one event per word; an
   event displays its chunk with that word highlighted. Word durations
   are ESTIMATED by character-length weighting (see header note). */
export function buildCaptions(text, start, end) {
  const wordChunks = chunkScript(text);
  const totalWeight = wordChunks.flat().reduce((a, w) => a + w.length + 1, 0);
  const dur = Math.max(0.1, end - start);
  const chunks = [];
  const events = [];
  let t = start;
  wordChunks.forEach((words, ci) => {
    const chunkStart = t;
    const timed = words.map(w => {
      const wDur = dur * (w.length + 1) / totalWeight;
      const tw = { w, start: round3(t), end: round3(t + wDur) };
      t += wDur;
      return tw;
    });
    const chunk = { start: round3(chunkStart), end: round3(t), text: words.join(' '), words: timed };
    chunks.push(chunk);
    timed.forEach((tw, wi) => events.push({ start: tw.start, end: tw.end, chunk: ci, wordIndex: wi }));
  });
  if (chunks.length) chunks[chunks.length - 1].end = round3(end);
  if (events.length) events[events.length - 1].end = round3(end);
  return { chunks, events };
}

/* Same treatment per speech-recognition phrase window: each phrase is
   chunked/timed inside its own real [start, end] window. */
export function buildCaptionsFromPhrases(phrases) {
  const chunks = [], events = [];
  for (const p of phrases) {
    if (!p.text || !p.text.trim() || p.end <= p.start) continue;
    const sub = buildCaptions(p.text, p.start, p.end);
    const off = chunks.length;
    for (const c of sub.chunks) chunks.push(c);
    for (const e of sub.events) events.push({ ...e, chunk: e.chunk + off });
  }
  return { chunks, events };
}

/* Captions.buildFromScript(text, opts) — the script-paste entry point.
   Chunks a pasted script into CutMint cues WITH estimated word timings.
   opts: { start = 0, end, duration, wps = 2.6 }
   Window: [start, end] if end is given, else start + duration, else the
   duration itself is ESTIMATED at `wps` words per second (the same
   2.6 wps the speech-caption path uses). Returned cues carry no id —
   the caller adds uid('cap') like every other caption source does. */
export function buildFromScript(text, opts = {}) {
  const start = opts.start || 0;
  let end = opts.end;
  if (end == null && opts.duration != null) end = start + opts.duration;
  if (end == null) {
    const nWords = String(text).trim().split(/\s+/).filter(Boolean).length;
    end = start + Math.max(0.8, nWords / (opts.wps || 2.6));
  }
  return buildCaptions(text, start, end).chunks
    .map(c => ({ start: c.start, end: c.end, text: c.text, words: c.words }));
}

/* ClipMint's 4 caption presets, re-expressed in CutMint capStyle terms.
   Sizes are at the 720-wide design space ClipMint used; position maps
   ASS alignment 2/8/5 → bottom/top/middle. highlightColor is the active
   word's colour (ClipMint PNG violet #A78BFA); clean-top has no
   highlight sweep. */
export const KARAOKE_PRESETS = [
  { id: 'bold-bottom', name: 'Bold Bottom', size: 46, position: 'bottom', highlight: true, highlightColor: '#A78BFA' },
  { id: 'karaoke', name: 'Karaoke Highlight', size: 56, position: 'bottom', highlight: true, highlightColor: '#A78BFA' },
  { id: 'clean-top', name: 'Clean Top', size: 40, position: 'top', highlight: false, highlightColor: '#A78BFA' },
  { id: 'big-centre', name: 'Big Centre', size: 64, position: 'middle', highlight: true, highlightColor: '#A78BFA' }
];
export function getKaraokePreset(id) {
  return KARAOKE_PRESETS.find(p => p.id === id) || KARAOKE_PRESETS[0];
}
/* Partial capStyle a karaoke preset implies (merge over S.capStyle).
   Needs two capStyle fields CutMint does not have yet — highlight and
   highlightColor; see the state-field list in this module's header. */
export function karaokePresetStyle(id) {
  const p = getKaraokePreset(id);
  return { size: p.size, position: p.position, bold: true, highlight: p.highlight, highlightColor: p.highlightColor, karaokePreset: p.id };
}

/* Index of the word being spoken at time t inside a cue, or -1. */
export function activeWordIndexAt(cue, t) {
  if (!cue || !cue.words) return -1;
  return cue.words.findIndex(w => t >= w.start && t < w.end);
}

/* ---------- Per-word PNG frame plan ----------
   Export consumes PNG overlays through ffargs.finalPassArgs'
   captionPngs: [{name,start,end}] — one full-frame PNG shown between
   start and end. A word-timed cue therefore expands to ONE FRAME PER
   WORD (the frame for word i shows the cue with word i highlighted,
   enabled over [word.start, word.end]). A cue WITHOUT words expands to
   exactly one plain frame over [cue.start, cue.end] — the coordinator
   renders plain frames with export.js's existing drawCaptionPng, so
   wordless cues stay byte-identical to today's exports.
   Word frames are capped at MAX_KARAOKE_FRAMES (ClipMint's 240-event
   cap); frames past the cap are dropped and `truncated` says so —
   never silently. */
export const MAX_KARAOKE_FRAMES = 240;
export function captionFramePlan(captions, opts = {}) {
  const cap = opts.maxWordFrames || MAX_KARAOKE_FRAMES;
  const frames = [];
  let wordFrames = 0, truncated = false;
  (captions || []).forEach((cue, cueIndex) => {
    if (cue.words && cue.words.length) {
      cue.words.forEach((w, wi) => {
        if (wordFrames >= cap) { truncated = true; return; }
        frames.push({ cueIndex, activeWordIndex: wi, start: w.start, end: w.end, plain: false });
        wordFrames++;
      });
    } else {
      frames.push({ cueIndex, activeWordIndex: -1, start: cue.start, end: cue.end, plain: true });
    }
  });
  return { frames, truncated, wordFrames };
}

/* ---------- Word-caption PNG layout (pure) + drawer ----------
   Layout mirrors ClipMint's captionPng (words laid out with measured
   per-word widths into centred lines, active word in the highlight
   colour) but anchors with CutMint's own caption geometry (same
   top/middle/bottom anchors and background box as export.js's
   drawCaptionPng) so karaoke and plain cues sit identically.
   `measure(text) -> width` is injected so this is Node-testable. */
export function layoutWordCaption(cap, activeIdx, style, W, H, measure) {
  const st = style || {};
  const scale = H / 720;
  const fs = (st.size || 34) * scale;
  const highlight = st.highlight !== false;
  const hlColor = st.highlightColor || '#A78BFA';
  const baseColor = st.color || '#FFFFFF';
  const words = (cap.words && cap.words.length)
    ? cap.words.map(w => w.w)
    : String(cap.text || '').replace(/\n/g, ' ').split(/\s+/).filter(Boolean);
  const spaceW = measure(' ');
  const maxLineW = W * 0.88;
  const lines = [[]];
  let lineW = 0;
  words.forEach((w, i) => {
    const ww = measure(w);
    if (lineW > 0 && lineW + spaceW + ww > maxLineW && lines.length < 4) { lines.push([]); lineW = 0; }
    lines[lines.length - 1].push({ text: w, index: i, w: ww });
    lineW += (lineW > 0 ? spaceW : 0) + ww;
  });
  const lh = fs * 1.25, blockH = lines.length * lh + fs * 0.5;
  const cy = st.position === 'top' ? H * 0.07 + blockH / 2 : st.position === 'middle' ? H / 2 : H * 0.93 - blockH / 2;
  const lineWidths = lines.map(l => l.reduce((a, x) => a + x.w, 0) + spaceW * Math.max(0, l.length - 1));
  const box = st.bg === false ? null : {
    x: W / 2 - (Math.max(...lineWidths) + fs * 0.9) / 2, y: cy - blockH / 2,
    w: Math.max(...lineWidths) + fs * 0.9, h: blockH, r: fs * 0.25, fill: 'rgba(0,0,0,0.62)'
  };
  const outLines = lines.map((line, li) => {
    let x = W / 2 - lineWidths[li] / 2;
    const y = cy - blockH / 2 + lh * (li + 0.5) + fs * 0.25;
    const parts = line.map(part => {
      const p = { text: part.text, x, color: highlight && part.index === activeIdx ? hlColor : baseColor };
      x += part.w + spaceW;
      return p;
    });
    return { y, parts };
  });
  return { fontPx: fs, bold: st.bold !== false, box, lines: outLines, highlightColor: hlColor };
}

/* Draw one karaoke frame as a full-frame transparent PNG (browser only).
   GOLD RULE: this is a PNG overlay — ASS/libass is never used in the
   browser export path. Returns Promise<Uint8Array>. */
export async function drawWordCaptionPng(cap, activeIdx, style, W, H) {
  if (typeof document === 'undefined') throw new Error('drawWordCaptionPng needs a browser canvas.');
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const lay = layoutWordCaption(cap, activeIdx, style, W, H, (t) => {
    ctx.font = `${(style && style.bold === false) ? 400 : 700} ${((style && style.size) || 34) * (H / 720)}px Arial, sans-serif`;
    return ctx.measureText(t).width;
  });
  ctx.font = `${lay.bold ? 700 : 400} ${lay.fontPx}px Arial, sans-serif`;
  ctx.textBaseline = 'middle';
  if (lay.box) {
    ctx.fillStyle = lay.box.fill;
    ctx.beginPath();
    ctx.roundRect(lay.box.x, lay.box.y, lay.box.w, lay.box.h, lay.box.r);
    ctx.fill();
  }
  for (const line of lay.lines) {
    for (const part of line.parts) {
      ctx.fillStyle = part.color;
      ctx.fillText(part.text, part.x, line.y);
    }
  }
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

/* Namespace the coordinator/shell wires against. */
export const Captions = {
  buildFromScript,
  buildFromPhrases: buildCaptionsFromPhrases,
  buildCaptions,
  chunkScript,
  framePlan: captionFramePlan,
  layoutWordCaption,
  drawWordCaptionPng,
  activeWordIndexAt,
  getKaraokePreset,
  karaokePresetStyle,
  KARAOKE_PRESETS,
  MAX_KARAOKE_FRAMES
};
