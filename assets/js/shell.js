/* CutMint app shell — presentation only (LAYOUT_SPEC §7.2).
   Owns: tool panel swapping, mobile sheets, inspector presentation,
   and the small panel renderers that live outside app.js (transitions
   list, colour section, text styles/list, karaoke block, voiceover,
   canvas background controls).

   R6: panel swaps / sheet toggles / inspector collapse NEVER call
   changed(). The only places below that call changed() are genuine
   edit actions (selecting a clip from the transitions list, applying
   a look/slider/style, building karaoke cues, adding a voiceover) —
   each in its own clearly-named handler. */
import { S, uid, changed, onChange, mediaById } from './state.js';
import { PRESETS } from './ffargs.js';
import { ADJ_DEFAULTS, ADJ_RANGES, sanitizeAdj, adjToCss, LOOKS } from './filters.js';
import { Captions, KARAOKE_PRESETS, karaokePresetStyle } from './captions.js';
import { TEXT_STYLES, applyStyle } from './textstyles.js';
import { Voiceover, makeVoiceoverFile } from './voiceover.js';
import { addFiles } from './bin.js';
import { escapeHtml } from './timeline.js';

const $ = (s) => document.querySelector(s);
const shell = () => $('#editor');
const isMobile = () => window.matchMedia('(max-width: 760px)').matches;

const TOOL_TITLES = { media: 'Media', text: 'Text', captions: 'Captions', audio: 'Audio', effects: 'Effects', canvas: 'Canvas', auto: 'Auto-Edit', export: 'Export' };
let currentTool = 'media';

export function selectTool(name) {
  if (!TOOL_TITLES[name]) return;
  currentTool = name;
  document.querySelectorAll('[data-tool]').forEach(b => b.setAttribute('aria-pressed', String(b.dataset.tool === name)));
  document.querySelectorAll('[data-panel]').forEach(p => {
    if (p.dataset.panel === name) p.setAttribute('data-active', ''); else p.removeAttribute('data-active');
  });
  const t = $('#sheetTitle'); if (t) t.textContent = TOOL_TITLES[name];
  const sh = shell();
  if (isMobile()) { sh.classList.add('sheet-open'); sh.classList.remove('insp-open'); }
}

/* ---------------- init ---------------- */
export function initShell({ preview, status }) {
  /* rail / tool bar (one DOM set, repositioned by CSS on mobile) */
  document.querySelectorAll('[data-tool]').forEach(btn => btn.addEventListener('click', () => {
    const name = btn.dataset.tool;
    if (isMobile() && name === currentTool && shell().classList.contains('sheet-open')) {
      shell().classList.remove('sheet-open'); return; // tap again closes
    }
    selectTool(name);
  }));
  document.addEventListener('click', (e) => {
    const g = e.target.closest && e.target.closest('[data-goto-tool]');
    if (g) selectTool(g.dataset.gotoTool);
  });
  const jump = $('#btnExportJump');
  if (jump) jump.addEventListener('click', () => {
    selectTool('export');
    setTimeout(() => { const b = $('#btnExport'); if (b) b.focus(); }, 60);
  });
  const sc = $('#sheetClose');
  if (sc) sc.addEventListener('click', () => shell().classList.remove('sheet-open'));
  const ic = $('#inspClose');
  if (ic) ic.addEventListener('click', () => shell().classList.remove('insp-open'));
  const tog = $('#btnInspToggle');
  if (tog) tog.addEventListener('click', () => shell().classList.toggle('insp-closed'));

  buildAdjSliders(status);
  buildLookChips(status);
  buildTextStyles(preview, status);
  buildKaraoke(preview, status);
  buildCanvasControls();
  buildVoiceover(preview, status);

  let lastSelKey = '';
  onChange(() => {
    renderSelectionChrome();
    renderTransList();
    renderFx(preview);
    renderTextList(preview);
    renderShapeSummary();
    syncCanvasControls();
    applyPendingTextStyle();
    /* mobile: a fresh selection opens the inspector sheet (R2) */
    const key = S.selected ? S.selected.type + ':' + S.selected.id : '';
    if (key && key !== lastSelKey && isMobile()) {
      shell().classList.add('insp-open');
      shell().classList.remove('sheet-open');
    }
    lastSelKey = key;
  });
}

/* ---------------- selection chrome ---------------- */
function selLabel() {
  const sel = S.selected;
  if (!sel) return 'Nothing selected';
  if (sel.type === 'clip') {
    const i = S.clips.findIndex(c => c.id === sel.id);
    const c = S.clips[i]; if (!c) return 'Nothing selected';
    const m = mediaById(c.mediaId);
    return 'Clip ' + (i + 1) + ' · ' + (m ? m.name : 'missing file');
  }
  if (sel.type === 'audio') {
    const a = S.audioClips.find(x => x.id === sel.id); if (!a) return 'Nothing selected';
    const m = mediaById(a.mediaId);
    return 'Music · ' + (m ? m.name : 'missing file');
  }
  if (sel.type === 'caption') {
    const c = S.captions.find(x => x.id === sel.id); if (!c) return 'Nothing selected';
    return 'Caption · ' + c.text.split('\n')[0];
  }
  if (sel.type === 'text') {
    const x = S.texts.find(v => v.id === sel.id); if (!x) return 'Nothing selected';
    return 'Text · ' + x.text.split('\n')[0];
  }
  return 'Nothing selected';
}
function renderSelectionChrome() {
  const lbl = $('#tlSelLabel'); if (lbl) lbl.textContent = selLabel();
  const chip = $('#inspChip');
  if (chip) {
    if (S.selected) {
      chip.style.display = '';
      chip.textContent = { clip: 'Clip', audio: 'Music', caption: 'Caption', text: 'Text' }[S.selected.type] || 'Item';
    } else chip.style.display = 'none';
  }
  const del = $('#btnDelete'); if (del) del.disabled = !S.selected;
}
function renderShapeSummary() {
  const el = $('#expShapeSummary'); if (!el) return;
  const sel = $('#expPreset');
  const p = PRESETS[(sel && sel.value) || S.exportPreset] || PRESETS.p720;
  el.innerHTML = 'Shape: ' + escapeHtml(p.label) + ' (' + p.w + '×' + p.h + ') — <button type="button" class="mini" data-goto-tool="canvas">Change</button>';
}

/* ---------------- Effects: transitions list ---------------- */
function renderTransList() {
  const list = $('#transClipList'); if (!list) return;
  list.innerHTML = S.clips.map((c, i) => {
    const m = mediaById(c.mediaId);
    const sel = S.selected && S.selected.type === 'clip' && S.selected.id === c.id ? ' sel' : '';
    const badge = c.transitionOut === 'fade' ? 'Crossfade' : c.transitionOut === 'black' ? 'Dip to black' : 'Cut';
    return `<button class="cap-row${sel}" data-clip="${c.id}"><span class="cap-text">Clip ${i + 1} · ${escapeHtml(m ? m.name : 'missing file')}</span><span class="tag">${badge}</span></button>`;
  }).join('') || '<p class="bin-empty">No clips yet — add media and put a clip on the timeline.</p>';
  list.querySelectorAll('[data-clip]').forEach(row => row.addEventListener('click', () => {
    /* edit action (selection), not a shell toggle — changed() is correct here */
    S.selected = { type: 'clip', id: row.dataset.clip };
    changed();
  }));
}

/* ---------------- Effects: colour (looks + adjust sliders) ---------------- */
const ADJ_LABELS = { brightness: 'Brightness', contrast: 'Contrast', saturation: 'Saturation', hue: 'Hue', exposure: 'Exposure', temperature: 'Temperature', tint: 'Tint', blur: 'Blur', sharpen: 'Sharpen' };
function selectedClip() {
  return (S.selected && S.selected.type === 'clip') ? S.clips.find(c => c.id === S.selected.id) || null : null;
}
function buildLookChips(status) {
  const wrap = $('#lookChips'); if (!wrap) return;
  wrap.innerHTML = Object.keys(LOOKS).map(name =>
    `<button type="button" class="chip" data-look="${escapeHtml(name)}">${escapeHtml(name)}</button>`).join('');
  wrap.querySelectorAll('[data-look]').forEach(chip => chip.addEventListener('click', () => {
    const c = selectedClip();
    if (!c) { status('Select a clip on the timeline first — looks apply to the selected clip.'); return; }
    c.adj = { ...LOOKS[chip.dataset.look] };
    changed();
    status('Look “' + chip.dataset.look + '” applied to the selected clip — watch the stage.');
  }));
}
function buildAdjSliders(status) {
  const wrap = $('#adjSliders'); if (!wrap) return;
  wrap.innerHTML = Object.keys(ADJ_DEFAULTS).map(k => {
    const [lo, hi] = ADJ_RANGES[k];
    return `<label class="adj-row"><span>${ADJ_LABELS[k]}</span><input type="range" data-adj="${k}" min="${lo}" max="${hi}" step="1" value="${ADJ_DEFAULTS[k]}"><span class="adj-val" data-adj-val="${k}">${ADJ_DEFAULTS[k]}</span></label>`;
  }).join('');
  wrap.querySelectorAll('[data-adj]').forEach(inp => inp.addEventListener('input', () => {
    const c = selectedClip(); if (!c) return;
    c.adj = sanitizeAdj({ ...(c.adj || {}), [inp.dataset.adj]: +inp.value });
    const v = wrap.querySelector('[data-adj-val="' + inp.dataset.adj + '"]');
    if (v) v.textContent = inp.value;
    changed();
  }));
  const reset = $('#btnAdjReset');
  if (reset) reset.addEventListener('click', () => {
    const c = selectedClip(); if (!c) { status('Select a clip first.'); return; }
    c.adj = undefined;
    changed();
    status('Colour reset on the selected clip.');
  });
}
function renderFx(preview) {
  const c = selectedClip();
  const body = $('#fxBody'), note = $('#fxNoClip');
  if (body) body.style.display = c ? '' : 'none';
  if (note) note.style.display = c ? 'none' : '';
  if (!c) return;
  const adj = sanitizeAdj(c.adj || {});
  const wrap = $('#adjSliders');
  if (wrap && !wrap.contains(document.activeElement)) {
    wrap.querySelectorAll('[data-adj]').forEach(inp => {
      inp.value = adj[inp.dataset.adj];
      const v = wrap.querySelector('[data-adj-val="' + inp.dataset.adj + '"]');
      if (v) v.textContent = adj[inp.dataset.adj];
    });
  }
  const chips = $('#lookChips');
  if (chips) chips.querySelectorAll('[data-look]').forEach(chip => {
    const look = LOOKS[chip.dataset.look];
    chip.classList.toggle('active', !!look && Object.keys(ADJ_DEFAULTS).every(k => adj[k] === look[k]) && !!c.adj);
  });
  /* live preview of the grade on the stage */
  if (preview) preview.render(preview.t);
}

/* ---------------- Text: style gallery + list ---------------- */
let pendingStyleId = null;
const seenTextIds = new Set();
const ANIM_MAP = { pop: 'zoom-in', slide: 'slide-up', fade: 'fade', none: null, typewriter: null };
function styledItem(x, styleId) {
  const out = applyStyle(x, styleId);
  const mapped = ANIM_MAP[out.anim] !== undefined ? ANIM_MAP[out.anim] : null;
  out.anim = mapped ? { type: mapped, dur: 0.4 } : undefined;
  return out;
}
function buildTextStyles(preview, status) {
  const wrap = $('#textStyles'); if (!wrap) return;
  wrap.innerHTML = TEXT_STYLES.map(s =>
    `<button type="button" class="chip" data-style="${s.id}">${escapeHtml(s.name)}</button>`).join('');
  wrap.querySelectorAll('[data-style]').forEach(chip => chip.addEventListener('click', () => {
    const id = chip.dataset.style;
    const sel = (S.selected && S.selected.type === 'text') ? S.texts.find(x => x.id === S.selected.id) : null;
    if (sel) {
      const i = S.texts.indexOf(sel);
      S.texts[i] = styledItem(sel, id);
      changed();
      status('Style “' + chip.textContent + '” applied to the selected text.');
    } else {
      pendingStyleId = id;
      status('Style “' + chip.textContent + '” ready — it will be applied to the next text you add (or select a text first).');
    }
  }));
}
function applyPendingTextStyle() {
  for (const x of S.texts) {
    if (!seenTextIds.has(x.id)) {
      seenTextIds.add(x.id);
      if (pendingStyleId) {
        const id = pendingStyleId; pendingStyleId = null;
        const i = S.texts.indexOf(x);
        S.texts[i] = styledItem(x, id);
        changed();
      }
    }
  }
}
function renderTextList(preview) {
  const list = $('#textList'); if (!list) return;
  list.innerHTML = S.texts.map(x => {
    const sel = S.selected && S.selected.type === 'text' && S.selected.id === x.id ? ' sel' : '';
    return `<button class="cap-row${sel}" data-text="${x.id}"><span class="cap-time">${x.start.toFixed(1)}s</span><span class="cap-text">${escapeHtml(x.text.split('\n')[0])}</span></button>`;
  }).join('') || '<p class="bin-empty">No text yet. Add one above, or from the timeline.</p>';
  list.querySelectorAll('[data-text]').forEach(row => row.addEventListener('click', () => {
    const x = S.texts.find(v => v.id === row.dataset.text);
    if (x) { S.selected = { type: 'text', id: x.id }; preview.seek(x.start); changed(); }
  }));
}

/* ---------------- Captions: karaoke from script ---------------- */
function buildKaraoke(preview, status) {
  const presetSel = $('#karaPreset');
  if (presetSel) {
    presetSel.innerHTML = KARAOKE_PRESETS.map(p => `<option value="${p.id}">${escapeHtml(p.name)}</option>`).join('');
    if (S.capStyle.karaokePreset) presetSel.value = S.capStyle.karaokePreset;
    presetSel.addEventListener('change', () => {
      Object.assign(S.capStyle, karaokePresetStyle(presetSel.value));
      const col = $('#karaColor'); if (col) col.value = S.capStyle.highlightColor || '#A78BFA';
      changed();
      status('Karaoke style set — the spoken word highlights as captions play and export.');
    });
  }
  const col = $('#karaColor');
  if (col) {
    if (S.capStyle.highlightColor) col.value = S.capStyle.highlightColor;
    col.addEventListener('input', () => {
      S.capStyle.highlightColor = col.value;
      S.capStyle.highlight = true;
      changed();
    });
  }
  const build = $('#karaBuild');
  if (build) build.addEventListener('click', () => {
    const text = ($('#karaText') || {}).value || '';
    if (!text.trim()) { status('Paste a script first — karaoke captions are built from your words.'); return; }
    const cues = Captions.buildFromScript(text, { start: Math.round(preview.t * 10) / 10 });
    if (!cues.length) { status('No captions could be built from that script.'); return; }
    for (const c of cues) S.captions.push({ id: uid('cap'), ...c });
    S.captions.sort((a, b) => a.start - b.start);
    if (!S.capStyle.karaokePreset) Object.assign(S.capStyle, karaokePresetStyle(($('#karaPreset') || {}).value || 'karaoke'));
    changed();
    status(cues.length + ' karaoke caption cue' + (cues.length > 1 ? 's' : '') + ' built from your script at the playhead — word timings are estimates, drag cues to fix drift.');
  });
}

/* ---------------- Canvas background controls ---------------- */
function buildCanvasControls() {
  const sel = $('#canvasBgSel'), col = $('#canvasColorInp');
  if (sel) sel.addEventListener('change', () => { S.canvasBg = sel.value; changed(); });
  if (col) col.addEventListener('input', () => { S.canvasColor = col.value; if (S.canvasBg !== 'color') S.canvasBg = 'color'; changed(); });
}
function syncCanvasControls() {
  const sel = $('#canvasBgSel'), col = $('#canvasColorInp');
  if (sel && document.activeElement !== sel) sel.value = S.canvasBg || 'black';
  if (col && document.activeElement !== col) col.value = S.canvasColor || '#000000';
}

/* ---------------- Audio: voiceover ---------------- */
function buildVoiceover(preview, status) {
  const btn = $('#btnVoice'), note = $('#voStatus');
  if (!btn) return;
  if (!Voiceover.supported) {
    btn.disabled = true;
    btn.textContent = '● Voiceover not supported in this browser';
    if (note) note.textContent = 'Microphone recording (MediaRecorder) is unavailable here.';
    return;
  }
  let session = null;
  btn.addEventListener('click', async () => {
    if (session) {
      const take = await session.stop();
      session = null;
      btn.textContent = '● Record voiceover';
      if (!take) return;
      const ext = /mp4|m4a|aac/.test(take.mimeType) ? 'm4a' : /ogg/.test(take.mimeType) ? 'ogg' : /wav/.test(take.mimeType) ? 'wav' : 'webm';
      const file = makeVoiceoverFile(take, 'voiceover-' + Date.now() + '.' + ext);
      const before = new Set(S.media.map(m => m.id));
      await addFiles([file], status);
      const m = S.media.find(x => !before.has(x.id));
      if (!m) { if (note) note.textContent = 'Recording finished but the take could not be added to the bin.'; return; }
      const at = Math.round(preview.t * 10) / 10;
      const a = { id: uid('a'), mediaId: m.id, in: 0, out: Math.max(0.3, take.duration), start: at, span: Math.max(0.3, take.duration), loop: false, volume: 1 };
      S.audioClips.push(a);
      S.selected = { type: 'audio', id: a.id };
      changed();
      if (note) note.textContent = 'Voiceover added at ' + at.toFixed(1) + 's (' + take.duration.toFixed(1) + 's).';
      return;
    }
    try {
      session = await Voiceover.record();
      btn.textContent = '⏹ Stop recording';
      if (note) note.textContent = 'Recording… press Stop when you finish speaking.';
    } catch (e) {
      session = null;
      if (note) note.textContent = e.message;
      status(e.message);
    }
  });
}
