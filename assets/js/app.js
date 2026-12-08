/* CutMint app boot + wiring. */
import { S, files, uid, changed, onChange, load, resetProject, mediaById, clipLen, clipStarts, timelineDuration, audioSpan, listSavedProjects, openProject, deleteSavedProject, exportBundleText, importBundleText, persistOk, clipCurveExportOnly } from './state.js';
import { clamp, fmtTime } from './core.js';
import { PRESETS, safeZoneRects } from './ffargs.js';
import { snapCut, bpmFromTaps, validBpm } from './beatgrid.js';
import { bundleFilename } from './bundle.js';
import { Preview } from './preview.js';
import { Timeline, escapeHtml } from './timeline.js';
import { addFiles, renderBin, BUILTIN_MUSIC } from './bin.js';
import { renderCaptionsPanel, wireCaptionsPanel, startSpeechCaptions, speechAvailable } from './captions.js';
import { runAutoEdit, removeSilence, TARGETS } from './autoedit.js';
import { runExport } from './export.js';
import { initShell } from './shell.js';
import * as ffw from './ffwrap.js';

const $ = (s) => document.querySelector(s);
const statusEl = $('#statusBar');
let statusTimer = null;
export function status(msg) {
  statusEl.textContent = msg;
  statusEl.title = msg;
  clearTimeout(statusTimer);
  statusTimer = setTimeout(() => { statusEl.textContent = ''; }, 9000);
}

/* ---------- preview + timeline ---------- */
const preview = new Preview({
  videoA: $('#vidA'), videoB: $('#vidB'), img: $('#stageImg'),
  caption: $('#capOverlay'), text: $('#textOverlay'), music: document.createElement('audio')
}, (t, playing) => {
  S.playhead = t;
  timeline.setPlayhead(t);
  $('#timeLabel').textContent = fmtTime(t) + ' / ' + fmtTime(timelineDuration());
  const sb = $('#seekBar');
  sb.max = Math.max(0, timelineDuration());
  if (document.activeElement !== sb) sb.value = t;
  $('#btnPlay').textContent = playing ? '⏸ Pause' : '▶ Play';
  $('#stageEmpty').style.display = S.clips.length ? 'none' : 'flex';
});
const timeline = new Timeline($('#timelineRoot'), preview);
preview.onEmptyPlay = status;

$('#btnPlay').addEventListener('click', () => { preview.playing ? preview.pause() : preview.play(); });
$('#seekBar').addEventListener('input', (e) => preview.seek(+e.target.value));
window.addEventListener('keydown', (e) => {
  if (e.target.matches('input,textarea,select')) return;
  if (e.code === 'Space') { e.preventDefault(); preview.playing ? preview.pause() : preview.play(); }
  if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
});

/* ---------- bin ---------- */
const binRoot = document;
$('#filePick').addEventListener('change', async (e) => { await addFiles(e.target.files, status); e.target.value = ''; });
for (const ev of ['dragover', 'dragleave', 'drop']) {
  window.addEventListener(ev, (e) => {
    e.preventDefault();
    $('#dropZone').classList.toggle('drag', ev === 'dragover');
    if (ev === 'drop' && e.dataTransfer.files.length) addFiles(e.dataTransfer.files, status);
  });
}

/* ---------- edit actions ---------- */
function deleteSelected() {
  const sel = S.selected;
  if (!sel) { status('Nothing selected — click a clip, caption or text first'); return; }
  if (sel.type === 'clip') S.clips = S.clips.filter(c => c.id !== sel.id);
  else if (sel.type === 'audio') S.audioClips = S.audioClips.filter(a => a.id !== sel.id);
  else if (sel.type === 'caption') S.captions = S.captions.filter(c => c.id !== sel.id);
  else if (sel.type === 'text') S.texts = S.texts.filter(x => x.id !== sel.id);
  S.selected = null;
  changed();
}
$('#btnDelete').addEventListener('click', deleteSelected);
$('#btnSplit').addEventListener('click', () => {
  let t = preview.t;
  // With the beat grid on, the split lands on the nearest beat.
  const snapped = snapCut(t, S.beat);
  if (snapped !== t) {
    const starts0 = clipStarts();
    const i0 = S.clips.findIndex((c, j) => snapped > starts0[j] + 0.05 && snapped < starts0[j] + clipLen(c) - 0.05);
    if (i0 >= 0) t = snapped;
  }
  const starts = clipStarts();
  const i = S.clips.findIndex((c, j) => t > starts[j] + 0.05 && t < starts[j] + clipLen(c) - 0.05);
  if (i < 0) { status('Put the playhead inside a clip to split it.'); return; }
  const c = S.clips[i];
  const cutSrc = c.in + (t - starts[i]) * (c.speed || 1);
  const second = { ...c, id: uid('c'), in: Math.round(cutSrc * 1000) / 1000 };
  c.out = Math.round(cutSrc * 1000) / 1000;
  const origTransition = c.transitionOut;
  c.transitionOut = 'none';
  second.transitionOut = origTransition;
  S.clips.splice(i + 1, 0, second);
  S.selected = { type: 'clip', id: second.id };
  changed();
  status('Clip split at ' + fmtTime(t) + '.');
});

/* ---------- captions / text ---------- */
wireCaptionsPanel(document, preview, status);
$('#txtAdd').addEventListener('click', () => {
  const t = preview.t;
  const x = { id: uid('x'), start: Math.round(t * 10) / 10, end: Math.round((t + 3) * 10) / 10, text: 'Your title', pos: 'middle', size: 46, color: '#FFFFFF' };
  S.texts.push(x);
  S.selected = { type: 'text', id: x.id };
  changed();
});

/* ---------- speech captions ---------- */
let speech = null;
$('#btnSpeech').addEventListener('click', () => {
  if (speech) { speech.stop(); speech = null; $('#btnSpeech').textContent = '🎙 Start speech captions'; return; }
  const clipId = $('#spClipSel').value;
  if (!clipId) { status('Pick a timeline clip for speech captions first.'); return; }
  speech = startSpeechCaptions({
    clipId, lang: $('#spLang').value, preview, status,
    onState: (on) => { $('#btnSpeech').textContent = on ? '⏹ Stop speech captions' : '🎙 Start speech captions'; if (!on) speech = null; }
  });
  if (!speech) return;
  $('#btnSpeech').textContent = '⏹ Stop speech captions';
});
if (!speechAvailable()) {
  $('#btnSpeech').disabled = true;
  $('#btnSpeech').textContent = '🎙 Not supported in this browser';
}

/* ---------- auto-edit ---------- */
function refreshAeMusic() {
  const sel = $('#aeMusicSel');
  const cur = sel.value;
  sel.innerHTML = '<option value="">No music</option>' +
    S.media.filter(m => m.kind === 'audio').map(m => `<option value="${m.id}">${escapeHtml(m.name)}</option>`).join('') +
    '<optgroup label="Built-in library">' + BUILTIN_MUSIC.map((t, i) => `<option value="builtin:${i}">${escapeHtml(t.name)}</option>`).join('') + '</optgroup>';
  sel.value = cur;
}
$('#btnAutoEdit').addEventListener('click', async () => {
  if (!S.media.some(m => m.kind === 'video')) { status('Add at least one video to the bin first.'); return; }
  let musicId = $('#aeMusicSel').value || '';
  if (musicId.startsWith('builtin:')) {
    const track = BUILTIN_MUSIC[+musicId.slice(8)];
    const { addBuiltinMusic } = await import('./bin.js');
    musicId = addBuiltinMusic(track);
  }
  const target = TARGETS.find(t => t.id === $('#aeTargetSel').value) || TARGETS[1];
  const modal = $('#aeModal');
  modal.style.display = 'flex';
  $('#aeClose').style.display = 'none';
  $('#aeBar').style.transform = 'scaleX(0)';
  const ok = await runAutoEdit({ musicId, targetSec: target.sec, modal, status }).catch(e => { status('Auto-Edit hit a problem: ' + e.message); return false; });
  if (ok) { $('#aeClose').style.display = 'inline-block'; preview.seek(0); }
  else modal.style.display = 'none';
});
$('#aeClose').addEventListener('click', () => { $('#aeModal').style.display = 'none'; });

/* ---------- silence remover ---------- */
$('#btnSilence').addEventListener('click', async () => {
  if (!S.clips.length) { status('The timeline is empty.'); return; }
  const pad = clamp(parseFloat($('#silPad').value) || 0.15, 0, 1);
  $('#btnSilence').disabled = true;
  try {
    await removeSilence({ padding: pad, status, onProgress: (m) => { $('#silStatus').textContent = m; } });
  } catch (e) { status('Silence remover hit a problem: ' + e.message); }
  $('#silStatus').textContent = '';
  $('#btnSilence').disabled = false;
});

/* ---------- export ---------- */
$('#expDuck').addEventListener('change', (e) => { S.duckMusic = e.target.checked; changed(); });
let exporting = false;
$('#btnExport').addEventListener('click', async () => {
  if (exporting) return;
  if (!S.clips.length) { status('Add clips to the timeline before exporting.'); return; }
  exporting = true;
  const wrap = $('#expProgressWrap');
  wrap.style.display = 'block';
  $('#btnExport').disabled = true;
  try {
    const res = await runExport({
      preset: $('#expPreset').value,
      burnCaptions: $('#expCaps').checked,
      duck: $('#expDuck').checked,
      filename: $('#expName').value.trim() || 'cutmint-video.mp4',
      ui: { progress: (f, label) => { $('#expBar').style.transform = 'scaleX(' + f + ')'; $('#expLabel').textContent = label; } }
    });
    status(`Exported ${res.duration.toFixed(1)}s MP4 (${(res.size / 1048576).toFixed(1)} MB)${res.usedAss ? ' with captions burned in' : ''}.`);
  } catch (e) {
    status(e.message === 'cancelled' ? 'Export cancelled.' : 'Export failed: ' + e.message);
    $('#expLabel').textContent = '';
  }
  $('#btnExport').disabled = false;
  exporting = false;
});
$('#btnExpCancel').addEventListener('click', () => ffw.cancelCurrent());

/* ---------- new project ---------- */
$('#btnNew').addEventListener('click', () => {
  if (confirm('Start a new project? Your current edit stays saved under My Projects on this device — you can resume it any time.')) {
    preview.pause(); resetProject(); preview.seek(0);
    status('New project started. Your previous edit is still saved under My Projects on this device.');
  }
});

/* ---------- saved projects (this device only) ---------- */
$('#projName').addEventListener('change', (e) => {
  S.name = e.target.value.trim() || 'Untitled project';
  changed();
  status('Project renamed to “' + S.name + '”.');
});
function renderProjects() {
  const card = $('#projectsCard');
  if (!card) return;
  const nameInput = $('#projName');
  if (document.activeElement !== nameInput) nameInput.value = S.name;
  const { activeId, projects } = listSavedProjects();
  const mine = projects.find(p => p.id === activeId);
  $('#projSavedNote').textContent = !persistOk
    ? "⚠ Couldn't save on this device — storage is full or blocked. Export a project bundle to keep your work."
    : mine
    ? 'Auto-saved on this device · last saved ' + new Date(mine.savedAt).toLocaleString()
    : 'Auto-saves on this device as you work.';
  const duckBox = $('#expDuck');
  if (duckBox && document.activeElement !== duckBox) duckBox.checked = !!S.duckMusic;
  const list = $('#projList');
  list.innerHTML = projects.map(p => {
    const bits = [];
    if (p.clipCount) bits.push(p.clipCount + ' clip' + (p.clipCount > 1 ? 's' : ''));
    if (p.captionCount) bits.push(p.captionCount + ' caption' + (p.captionCount > 1 ? 's' : ''));
    if (p.fileCount) bits.push(p.fileCount + ' file' + (p.fileCount > 1 ? 's' : '') + ' to re-select');
    return `<div class="proj-item${p.id === activeId ? ' active' : ''}" data-id="${p.id}">
      <b>${escapeHtml(p.name)}</b>
      <span>${p.savedAt ? 'Saved ' + escapeHtml(new Date(p.savedAt).toLocaleString()) : ''}${bits.length ? ' · ' + escapeHtml(bits.join(' · ')) : ' · empty project'}</span>
      ${p.fileNames.length ? `<span>Files: ${escapeHtml(p.fileNames.slice(0, 3).join(', '))}${p.fileNames.length > 3 ? ' +' + (p.fileNames.length - 3) + ' more' : ''}</span>` : ''}
      <div class="proj-actions">
        ${p.id === activeId ? '<button type="button" disabled>Open now</button>' : `<button type="button" data-act="open">Resume</button>`}
        <button type="button" data-act="del">Delete</button>
      </div></div>`;
  }).join('') || '<p class="bin-empty">No saved projects yet — your current edit will appear here as you work.</p>';
  list.querySelectorAll('.proj-item').forEach(item => {
    const id = item.dataset.id;
    item.querySelectorAll('button[data-act]').forEach(btn => btn.addEventListener('click', () => {
      if (btn.dataset.act === 'open') {
        preview.pause();
        if (openProject(id)) {
          preview.seek(0);
          status(S.media.some(m => m.missing)
            ? 'Project resumed. Its files are not stored on this device — re-select them in the media bin (red items, matched by name and size) and the edit is back in full.'
            : 'Project resumed from this device.');
        }
      } else if (btn.dataset.act === 'del') {
        const p = listSavedProjects().projects.find(x => x.id === id);
        if (confirm('Delete the saved project “' + (p ? p.name : '') + '” from this device? This cannot be undone.')) {
          if (deleteSavedProject(id)) { preview.seek(0); status('Saved project deleted from this device.'); }
        }
      }
    }));
  });
}

/* ---------- inspector ---------- */
function presetIsCrop() { const p = ($('#expPreset') || {}).value || S.exportPreset; return p === 'shorts' || p === 'square'; }
function num(v, d = 2) { return Math.round(v * 100) / 100; }
function renderInspector() {
  const el = $('#inspector');
  const sel = S.selected;
  if (!sel) { el.innerHTML = '<p class="hint">Click any clip, caption or text on the timeline to edit it here.</p>'; return; }
  const bind = (id, ev, fn) => { const n = el.querySelector('#' + id); if (n) n.addEventListener(ev, fn); };
  if (sel.type === 'clip') {
    const c = S.clips.find(x => x.id === sel.id);
    if (!c) { el.innerHTML = ''; return; }
    const m = mediaById(c.mediaId);
    el.innerHTML = `<p><b>${escapeHtml(m ? m.name : 'missing file')}</b></p>
      <div class="insp-grid">
      <label>Start (s)<input type="number" id="iIn" step="0.1" value="${num(c.in)}"></label>
      <label>End (s)<input type="number" id="iOut" step="0.1" value="${num(c.out)}"></label>
      <label>Volume<input type="range" id="iVol" min="0" max="1" step="0.05" value="${c.volume}"></label>
      <label>Speed
        <select id="iSpeed">${[0.5, 0.75, 1, 1.25, 1.5, 2].map(s => `<option value="${s}"${s === (c.speed || 1) ? ' selected' : ''}>${s}×</option>`).join('')}</select></label>
      <label>Transition out
        <select id="iTrans">
          <option value="none"${c.transitionOut === 'none' ? ' selected' : ''}>Cut (none)</option>
          <option value="fade"${c.transitionOut === 'fade' ? ' selected' : ''}>Crossfade</option>
          <option value="black"${c.transitionOut === 'black' ? ' selected' : ''}>Dip to black</option>
        </select></label>
      <label>Transition (s)<input type="number" id="iTransDur" step="0.1" min="0.1" max="2" value="${c.transitionDur || 0.5}"></label>
      </div>
      <label>Speed curve
        <select id="iCurve">${[['none','None — constant speed'],['montage','Montage'],['hero','Hero'],['bullet','Bullet'],['jumpcut','Jump cut'],['flashin','Flash in'],['flashout','Flash out']].map(([v,l]) => `<option value="${v}"${(c.speedCurve || 'none') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      ${clipCurveExportOnly(c) ? '<p class="hint curve-badge" id="curveBadge">⚠ Curve applies on export — the preview plays at one speed and cannot show the curve, but the timeline length stays truthful.</p>' : ''}
      ${(presetIsCrop() ? `<label>Focus X<input type="range" id="iFocusX" min="0" max="1" step="0.01" value="${c.focusX ?? 0.5}"></label>
      <label>Focus Y<input type="range" id="iFocusY" min="0" max="1" step="0.01" value="${c.focusY ?? 0.5}"></label>
      <label>Zoom<input type="range" id="iZoom" min="1" max="2" step="0.05" value="${c.zoom ?? 1}"></label>` : '')}
      <label><input type="checkbox" id="iMute"${c.muted ? ' checked' : ''}> Mute clip audio</label>
      <button class="btn" id="iDel" type="button">Delete clip</button>`;
    bind('iIn', 'change', e => { c.in = clamp(+e.target.value || 0, 0, c.out - 0.2); changed(); });
    bind('iOut', 'change', e => { const max = m && m.kind !== 'image' ? m.dur : c.in + 3600; c.out = clamp(+e.target.value || 0, c.in + 0.2, max); changed(); });
    bind('iVol', 'input', e => { c.volume = +e.target.value; preview.render(preview.t); changed(); });
    bind('iMute', 'change', e => { c.muted = e.target.checked; changed(); });
    bind('iSpeed', 'change', e => { c.speed = +e.target.value; changed(); });
    bind('iCurve', 'change', e => { c.speedCurve = e.target.value === 'none' ? null : e.target.value; changed(); });
    bind('iFocusX', 'input', e => { c.focusX = +e.target.value; preview.render(preview.t); changed(); });
    bind('iFocusY', 'input', e => { c.focusY = +e.target.value; preview.render(preview.t); changed(); });
    bind('iZoom', 'input', e => { c.zoom = +e.target.value; preview.render(preview.t); changed(); });
    bind('iTrans', 'change', e => { c.transitionOut = e.target.value; changed(); });
    bind('iTransDur', 'change', e => { c.transitionDur = clamp(+e.target.value || 0.5, 0.1, 2); changed(); });
    bind('iDel', 'click', deleteSelected);
  } else if (sel.type === 'audio') {
    const a = S.audioClips.find(x => x.id === sel.id);
    if (!a) { el.innerHTML = ''; return; }
    const m = mediaById(a.mediaId);
    el.innerHTML = `<p><b>♪ ${escapeHtml(m ? m.name : 'missing')}</b></p>
      <div class="insp-grid">
      <label>Starts at (s)<input type="number" id="iStart" step="0.5" value="${num(a.start)}"></label>
      <label>Length (s)<input type="number" id="iSpan" step="0.5" value="${num(audioSpan(a))}"></label>
      <label>Volume<input type="range" id="iVol" min="0" max="1" step="0.05" value="${a.volume}"></label>
      </div>
      <label><input type="checkbox" id="iLoop"${a.loop ? ' checked' : ''}> Loop to fill its length</label>
      <button class="btn" id="iDel" type="button">Delete music</button>`;
    bind('iStart', 'change', e => { a.start = Math.max(0, +e.target.value || 0); changed(); });
    bind('iSpan', 'change', e => { a.span = clamp(+e.target.value || 1, 0.3, a.loop ? 3600 : (a.out - a.in)); changed(); });
    bind('iVol', 'input', e => { a.volume = +e.target.value; preview.render(preview.t); changed(); });
    bind('iLoop', 'change', e => { a.loop = e.target.checked; changed(); });
    bind('iDel', 'click', deleteSelected);
  } else if (sel.type === 'caption') {
    const c = S.captions.find(x => x.id === sel.id);
    if (!c) { el.innerHTML = ''; return; }
    el.innerHTML = `<label>Caption text<textarea id="iText">${escapeHtml(c.text)}</textarea></label>
      <div class="insp-grid">
      <label>Start (s)<input type="number" id="iStart" step="0.1" value="${num(c.start)}"></label>
      <label>End (s)<input type="number" id="iEnd" step="0.1" value="${num(c.end)}"></label></div>
      <button class="btn" id="iDel" type="button">Delete caption</button>`;
    bind('iText', 'change', e => { c.text = e.target.value; changed(); });
    bind('iStart', 'change', e => { c.start = Math.max(0, +e.target.value || 0); S.captions.sort((a, b) => a.start - b.start); changed(); });
    bind('iEnd', 'change', e => { c.end = Math.max(c.start + 0.3, +e.target.value || 0); changed(); });
    bind('iDel', 'click', deleteSelected);
  } else if (sel.type === 'text') {
    const x = S.texts.find(v => v.id === sel.id);
    if (!x) { el.innerHTML = ''; return; }
    el.innerHTML = `<label>Text<textarea id="iText">${escapeHtml(x.text)}</textarea></label>
      <div class="insp-grid">
      <label>Start (s)<input type="number" id="iStart" step="0.1" value="${num(x.start)}"></label>
      <label>End (s)<input type="number" id="iEnd" step="0.1" value="${num(x.end)}"></label>
      <label>Position
        <select id="iPos">${['top', 'middle', 'bottom'].map(p => `<option value="${p}"${x.pos === p ? ' selected' : ''}>${p}</option>`).join('')}</select></label>
      <label>Size<input type="range" id="iSize" min="24" max="90" value="${x.size}"></label>
      <label>Colour<input type="color" id="iColor" value="${x.color}"></label>
      <label>Animation
        <select id="iAnimType">${[['none','None'],['fade','Fade in/out'],['slide-up','Slide up'],['slide-down','Slide down'],['zoom-in','Zoom in']].map(([v,l]) => `<option value="${v}"${((x.anim && x.anim.type) || 'none') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <label>Anim length (s)<input type="number" id="iAnimDur" step="0.1" min="0.05" max="5" value="${(x.anim && x.anim.dur) || 0.4}"></label>
      </div>
      ${x.styleId ? '<p class="hint">Style: ' + escapeHtml(x.styleId) + ' (Text panel changes it)</p>' : ''}
      <button class="btn" id="iDel" type="button">Delete text</button>`;
    bind('iText', 'change', e => { x.text = e.target.value; changed(); });
    bind('iStart', 'change', e => { x.start = Math.max(0, +e.target.value || 0); changed(); });
    bind('iEnd', 'change', e => { x.end = Math.max(x.start + 0.3, +e.target.value || 0); changed(); });
    bind('iPos', 'change', e => { x.pos = e.target.value; changed(); });
    bind('iSize', 'input', e => { x.size = +e.target.value; preview.render(preview.t); changed(); });
    bind('iColor', 'input', e => { x.color = e.target.value; preview.render(preview.t); changed(); });
    const bindAnim = () => {
      const t = el.querySelector('#iAnimType'); const d = el.querySelector('#iAnimDur');
      if (!t) return;
      if (t.value === 'none') x.anim = undefined;
      else x.anim = { type: t.value, dur: Math.min(5, Math.max(0.05, +((d && d.value) || 0.4))) };
      changed();
    };
    bind('iAnimType', 'change', bindAnim);
    bind('iAnimDur', 'change', bindAnim);
    bind('iDel', 'click', deleteSelected);
  }
}

/* ---------- speech clip picker ---------- */
function refreshSpeechClips() {
  const sel = $('#spClipSel');
  const starts = clipStarts();
  sel.innerHTML = '<option value="">— pick a timeline clip —</option>' + S.clips.map((c, i) => {
    const m = mediaById(c.mediaId);
    return `<option value="${c.id}">Clip ${i + 1} — ${escapeHtml(m ? m.name : '?')} (${fmtTime(starts[i])})</option>`;
  }).join('');
}

/* ---------- export shape + safe-zone guides ---------- */
function updateStageShape() {
  const preset = $('#expPreset').value || S.exportPreset || 'p720';
  if (S.exportPreset !== preset) S.exportPreset = preset;
  const dims = PRESETS[preset] || PRESETS.p720;
  const stage = $('#stage');
  stage.style.aspectRatio = dims.w + ' / ' + dims.h;
  /* Exact letterbox inside .stage-wrap (LAYOUT_SPEC §2.5): size the
     stage from the wrapper box so it never exceeds the zone, on any
     preset. Replaces the old 400px/560px maxWidth hacks. */
  const wrap = stage.parentElement;
  const pw = Math.max(0, wrap.clientWidth - 24), ph = Math.max(0, wrap.clientHeight - 24);
  if (pw > 0 && ph > 0) {
    const w = Math.min(pw, ph * dims.w / dims.h);
    stage.style.width = Math.floor(w) + 'px';
    stage.style.height = Math.floor(w * dims.h / dims.w) + 'px';
  }
  stage.style.maxWidth = '';
  stage.style.margin = '';
  const crop = preset === 'shorts' || preset === 'square';
  stage.dataset.fit = crop ? 'crop' : 'pad';
  $('#shapeLabel').textContent = 'Preview shape: ' + dims.label + ' — export renders exactly ' + dims.w + '×' + dims.h +
    (crop ? ' — centre-cropped to fill.' : ' — letterboxed, full frame kept.');
  const guides = $('#safeGuides');
  if ($('#guidesToggle').checked) {
    guides.style.display = 'block';
    guides.innerHTML = safeZoneRects(preset).map(r =>
      `<div class="safe-rect safe-${r.id}" style="left:${r.x * 100}%;top:${r.y * 100}%;width:${r.w * 100}%;height:${r.h * 100}%"><span>${r.label}</span></div>`).join('');
  } else {
    guides.style.display = 'none';
    guides.innerHTML = '';
  }
}
$('#expPreset').addEventListener('change', () => { updateStageShape(); changed(); });
if (window.ResizeObserver) new ResizeObserver(() => updateStageShape()).observe($('#stage').parentElement);
$('#guidesToggle').addEventListener('change', updateStageShape);

/* ---------- beat grid ---------- */
let taps = [];
function renderBeat() {
  const b = S.beat || { bpm: 120, enabled: false };
  const bpmInput = $('#beatBpm');
  if (document.activeElement !== bpmInput) bpmInput.value = b.bpm;
  const offInput = $('#beatOffset');
  if (offInput && document.activeElement !== offInput) offInput.value = b.offset || 0;
  $('#beatOn').checked = !!b.enabled;
  $('#beatStatus').textContent = b.enabled
    ? 'Beat grid: ON at ' + b.bpm + ' BPM' + ((b.offset || 0) > 0 ? ', first beat offset by ' + (b.offset || 0) + 's' : '') + ' — splits, clip end trims, caption and music moves snap to the beat, and the grid is drawn on the timeline.'
    : 'Beat grid: off (default). Your cuts stay exactly where you put them.';
}
const beatOffsetEl = $('#beatOffset');
if (beatOffsetEl) beatOffsetEl.addEventListener('change', (e) => {
  const v = parseFloat(e.target.value);
  S.beat.offset = clamp(Number.isFinite(v) ? v : 0, 0, 2);
  e.target.value = S.beat.offset;
  changed();
});
$('#beatBpm').addEventListener('change', (e) => {
  const v = parseFloat(e.target.value);
  if (validBpm(v)) { S.beat.bpm = Math.round(v * 10) / 10; changed(); }
  else { e.target.value = S.beat.bpm; status('Tempo must be between 30 and 300 BPM.'); }
});
$('#beatOn').addEventListener('change', (e) => { S.beat.enabled = e.target.checked; changed(); });
$('#btnTapTempo').addEventListener('click', () => {
  const now = performance.now();
  if (taps.length && now - taps[taps.length - 1] > 2000) taps = [];
  taps.push(now);
  if (taps.length > 12) taps = taps.slice(-12);
  const bpm = bpmFromTaps(taps);
  if (bpm) {
    S.beat.bpm = bpm;
    status('Tap tempo: ' + bpm + ' BPM from ' + taps.length + ' taps.' + (S.beat.enabled ? '' : ' Turn the beat grid on to snap cuts to it.'));
    changed();
  } else {
    status('Tap tempo: tap at least twice, in time with the music…');
  }
});

/* ---------- project bundles ---------- */
$('#btnBundleExport').addEventListener('click', () => {
  const text = exportBundleText();
  if (!text) { status('Nothing to export yet — start an edit first.'); return; }
  const blob = new Blob([text], { type: 'application/json' });
  const a = document.createElement('a');
  a.href = URL.createObjectURL(blob);
  a.download = bundleFilename(S.name);
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  status('Bundle saved: the full edit for “' + S.name + '” — no video files are in it, by design. On the other device, import it here and re-select the same files (exact name + size match).');
});
$('#bundleImport').addEventListener('change', async (e) => {
  const f = e.target.files[0];
  e.target.value = '';
  if (!f) return;
  let text;
  try { text = await f.text(); }
  catch (err) { status('Bundle not imported: that file could not be read.'); return; }
  const r = importBundleText(text);
  if (!r.ok) { status('Bundle not imported: ' + r.error); return; }
  preview.pause();
  if (openProject(r.id)) {
    preview.seek(0);
    status(S.media.some(m => m.missing)
      ? 'Bundle imported as “' + r.name + '” and added to My Projects (nothing else was changed). Its files are not in the bundle — re-select them in the media bin; only an exact name + size match re-links, a wrong file is refused.'
      : 'Bundle imported as “' + r.name + '” and added to My Projects.');
  } else {
    status('Bundle imported as “' + r.name + '” and added to My Projects, but it could not be opened — try Resume under My Projects.');
  }
});

/* ---------- render loop ---------- */
function renderAll() {
  const ae = document.activeElement;
  renderBin(binRoot, status);
  const projCard = $('#projectsCard');
  if (projCard && !projCard.contains(ae)) renderProjects();
  timeline.render();
  if (!$('#inspector').contains(ae)) renderInspector();
  const capCard = $('#capList');
  if (capCard && !capCard.closest('.card').contains(ae)) renderCaptionsPanel(document, preview, status);
  refreshAeMusic();
  refreshSpeechClips();
  const expSel = $('#expPreset');
  if (document.activeElement !== expSel && S.exportPreset && expSel.value !== S.exportPreset) expSel.value = S.exportPreset;
  renderBeat();
  updateStageShape();
  $('#stageEmpty').style.display = S.clips.length ? 'none' : 'flex';
  $('#seekBar').max = Math.max(0, timelineDuration());
  preview.render(preview.t);
}
onChange(renderAll);

/* ---------- shell ---------- */
initShell({ preview, status });

/* ---------- boot ---------- */
const restored = load();
renderAll();
preview.seek(0);
if (restored && S.media.some(m => m.missing)) {
  status('Project restored. Some files need re-linking (red items in the bin) — browsers cannot keep your files between visits, only the project structure.');
} else if (restored) {
  status('Project restored from your last session on this device.');
}
