/* CutMint app boot + wiring. */
import { S, files, uid, changed, onChange, load, resetProject, mediaById, clipLen, clipStarts, timelineDuration, audioSpan, listSavedProjects, openProject, deleteSavedProject, exportBundleText, importBundleText, persistOk, undo, redo, canUndo, canRedo, historyInit } from './state.js';
import { clamp, fmtTime, TRANSITIONS } from './core.js';
import { PRESETS, safeZoneRects, curveFactorAt, extractClipAudioArgs, presetFit } from './ffargs.js';
import { mediaBytes } from './analysis.js';
import { snapCut, bpmFromTaps, validBpm } from './beatgrid.js';
import { bundleFilename } from './bundle.js';
import { Preview } from './preview.js';
import { Timeline, escapeHtml } from './timeline.js';
import { addFiles, renderBin, BUILTIN_MUSIC, addBuiltinMusic } from './bin.js';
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
  videoA: $('#vidA'), videoB: $('#vidB'), img: $('#stageImg'), imgB: $('#imgB'),
  overlayLayer: $('#ovLayer'),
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
  const mod = e.ctrlKey || e.metaKey;
  if (mod && e.key.toLowerCase() === 'z') { e.preventDefault(); (e.shiftKey ? redo() : undo()); return; }
  if (mod && e.key.toLowerCase() === 'y') { e.preventDefault(); redo(); return; }
  if (mod && e.key.toLowerCase() === 'b') { e.preventDefault(); splitAtPlayhead(); return; }
  if (mod && e.key.toLowerCase() === 'd') { e.preventDefault(); duplicateSelected(); return; }
  if (e.code === 'Space') { e.preventDefault(); preview.playing ? preview.pause() : preview.play(); }
  if (e.key === 'Delete' || e.key === 'Backspace') deleteSelected();
});
$('#btnUndo').addEventListener('click', () => { if (!undo()) status('Nothing to undo.'); });
$('#btnRedo').addEventListener('click', () => { if (!redo()) status('Nothing to redo.'); });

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
  else if (sel.type === 'overlay') S.overlays = (S.overlays || []).filter(o => o.id !== sel.id);
  S.selected = null;
  changed();
}
$('#btnDelete').addEventListener('click', deleteSelected);
function splitAtPlayhead() {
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
}
$('#btnSplit').addEventListener('click', splitAtPlayhead);

function duplicateSelected() {
  const sel = S.selected;
  if (!sel) { status('Select a clip or item first, then duplicate.'); return; }
  const clone = (o) => JSON.parse(JSON.stringify(o));
  if (sel.type === 'clip') {
    const i = S.clips.findIndex(c => c.id === sel.id);
    if (i < 0) return;
    const copy = { ...clone(S.clips[i]), id: uid('c') };
    S.clips.splice(i + 1, 0, copy);
    S.selected = { type: 'clip', id: copy.id };
    status('Clip duplicated.');
  } else if (sel.type === 'audio') {
    const a = S.audioClips.find(x => x.id === sel.id);
    if (!a) return;
    const copy = { ...clone(a), id: uid('a'), start: a.start + audioSpan(a) };
    S.audioClips.push(copy); S.selected = { type: 'audio', id: copy.id };
    status('Music clip duplicated after the original.');
  } else if (sel.type === 'caption' || sel.type === 'text') {
    const arr = sel.type === 'caption' ? S.captions : S.texts;
    const it = arr.find(x => x.id === sel.id);
    if (!it) return;
    const len = it.end - it.start;
    const copy = { ...clone(it), id: uid(sel.type === 'caption' ? 'k' : 'x'), start: it.end, end: it.end + len };
    arr.push(copy); S.selected = { type: sel.type, id: copy.id };
    status('Duplicated right after the original.');
  } else if (sel.type === 'overlay') {
    const o = (S.overlays || []).find(x => x.id === sel.id);
    if (!o) return;
    const copy = { ...clone(o), id: uid('o'), start: o.end, end: o.end + (o.end - o.start) };
    S.overlays.push(copy); S.selected = { type: 'overlay', id: copy.id };
    status('Overlay duplicated right after the original.');
  }
  changed();
}

/* Freeze frame: capture the frame on stage right now as a PNG, add
   it to the bin, and insert it as a 2-second still clip at the
   playhead (splitting the current clip). The captured frame is the
   real rendered frame — grade and flips included. */
async function freezeFrame() {
  const t = preview.t;
  const starts = clipStarts();
  const i = S.clips.findIndex((c, j) => t >= starts[j] - 1e-6 && t < starts[j] + clipLen(c));
  if (i < 0) { status('Play or scrub to a frame first — Freeze captures the frame under the playhead.'); return; }
  const clip = S.clips[i];
  const m = mediaById(clip.mediaId);
  const el = (m && m.kind === 'image') ? $('#stageImg') : $('#vidA');
  const w = el.videoWidth || el.naturalWidth || 0, h = el.videoHeight || el.naturalHeight || 0;
  if (!w || !h) { status('The frame is not ready yet — let the preview load, then try again.'); return; }
  const cv = document.createElement('canvas');
  cv.width = w; cv.height = h;
  cv.getContext('2d').drawImage(el, 0, 0, w, h);
  const blob = await new Promise(r => cv.toBlob(r, 'image/png'));
  if (!blob) { status('Could not capture the frame.'); return; }
  const file = new File([blob], 'freeze-' + (Math.round(t * 10) / 10) + 's.png', { type: 'image/png' });
  const before = new Set(S.media.map(x => x.id));
  await addFiles([file], status);
  const nm = S.media.find(x => !before.has(x.id));
  if (!nm) return;
  const still = { id: uid('c'), mediaId: nm.id, in: 0, out: 2, volume: 1, muted: false, speed: 1, transitionOut: 'none', transitionDur: 0.5 };
  if (t > starts[i] + 0.05 && t < starts[i] + clipLen(clip) - 0.05) {
    const cutSrc = clip.in + (t - starts[i]) * (clip.speed || 1);
    const second = { ...clip, id: uid('c'), in: Math.round(cutSrc * 1000) / 1000 };
    const origTransition = clip.transitionOut;
    clip.out = Math.round(cutSrc * 1000) / 1000;
    clip.transitionOut = 'none';
    second.transitionOut = origTransition;
    S.clips.splice(i + 1, 0, still, second);
  } else {
    S.clips.splice(i + 1, 0, still);
  }
  S.selected = { type: 'clip', id: still.id };
  status('Frame frozen — a 2-second still was inserted at the playhead. Trim it like any clip.');
  changed();
}
$('#btnFreeze').addEventListener('click', () => { freezeFrame(); });

/* Extract a clip's audio onto the music track as its own bin file,
   so it can be trimmed, faded and moved independently. */
async function extractAudio(clip) {
  const m = mediaById(clip.mediaId);
  if (!m || m.kind === 'image' || m.hasAudio === false) { status('This clip has no audio to extract.'); return; }
  try {
    status('Loading the engine to extract the audio…');
    await ffw.loadEngine((p, msg) => status(msg));
    const bytes = await mediaBytes(m);
    await ffw.writeFile('extract-src', bytes);
    await ffw.exec(extractClipAudioArgs('extract-src', 'extract-out.m4a', clip));
    const out = await ffw.readFile('extract-out.m4a');
    const file = new File([out], m.name.replace(/\.[^.]+$/, '') + ' (audio).m4a', { type: 'audio/mp4' });
    const before = new Set(S.media.map(x => x.id));
    await addFiles([file], status);
    const nm = S.media.find(x => !before.has(x.id));
    if (!nm) return;
    const starts = clipStarts();
    const ci = S.clips.findIndex(c => c.id === clip.id);
    const span = clip.out - clip.in;
    S.audioClips.push({ id: uid('a'), mediaId: nm.id, in: 0, out: span, start: ci >= 0 ? starts[ci] : 0, span, loop: false, volume: 1 });
    status('Audio extracted to the music track at the clip position' + ((clip.speed || 1) !== 1 ? ' — at its natural speed (the clip itself plays at ' + clip.speed + '×).' : '.'));
    changed();
  } catch (err) {
    status('Extract audio failed: ' + (err && err.message ? err.message : err));
  }
}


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
const sizeSel = $('#expSizeTarget');
if (sizeSel) sizeSel.addEventListener('change', (e) => { S.exportSizeTargetMB = +e.target.value || 0; changed(); });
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
      normalize: $('#expNorm') ? $('#expNorm').checked : false,
      sizeTargetMB: $('#expSizeTarget') ? +$('#expSizeTarget').value || 0 : 0,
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
  const sizeBox = $('#expSizeTarget');
  if (sizeBox && document.activeElement !== sizeBox) sizeBox.value = String(S.exportSizeTargetMB || 0);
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
function presetIsCrop() { const p = ($('#expPreset') || {}).value || S.exportPreset; return presetFit(p) === 'crop'; }
function num(v, d = 2) { return Math.round(v * 100) / 100; }

/* Speed-curve graph + custom-points editor. The graph plots the
   curve's relative factor over the clip (curveFactorAt — the same
   function the export expands from). Custom points: drag to move,
   double-click empty space to add, double-click a point to remove
   it. Points are stored as clip.curvePoints [{t, speed}] and the
   export/preview read them through the same factor function. */
function wireCurveEditor(el, c) {
  const box = el.querySelector('#curveBox');
  const cv = el.querySelector('#curveCanvas');
  const hint = el.querySelector('#curveHint');
  if (!box || !cv) return;
  const kind = c.speedCurve;
  if (!kind || kind === 'none') { box.style.display = 'none'; return; }
  box.style.display = 'block';
  const custom = kind === 'custom';
  hint.textContent = custom
    ? 'Drag the points to shape the ramp. Double-click the graph to add a point, double-click a point to remove it. The preview plays your curve live.'
    : 'This preset\'s speed shape across the clip. The preview now plays curves live — what you see is what exports.';
  const W = cv.width, H = cv.height, PAD = 8;
  const x2px = (t) => PAD + t * (W - 2 * PAD);
  const yMax = 3;
  const y2px = (v) => H - PAD - (Math.min(v, yMax) / yMax) * (H - 2 * PAD);
  const px2t = (x) => clamp((x - PAD) / (W - 2 * PAD), 0, 1);
  const px2v = (y) => clamp((1 - (y - PAD) / (H - 2 * PAD)) * yMax, 0.1, 4);
  function draw() {
    const g = cv.getContext('2d');
    g.clearRect(0, 0, W, H);
    g.strokeStyle = 'rgba(255,255,255,.18)';
    g.beginPath(); g.moveTo(0, y2px(1)); g.lineTo(W, y2px(1)); g.stroke();
    g.strokeStyle = '#2dd4bf'; g.lineWidth = 2; g.beginPath();
    for (let i = 0; i <= 60; i++) {
      const t = i / 60, x = x2px(t), y = y2px(curveFactorAt(c, t));
      i ? g.lineTo(x, y) : g.moveTo(x, y);
    }
    g.stroke();
    if (custom && Array.isArray(c.curvePoints)) {
      g.fillStyle = '#fff';
      for (const pt of c.curvePoints) {
        g.beginPath(); g.arc(x2px(pt.t), y2px(pt.speed), 4.5, 0, 7); g.fill();
      }
    }
  }
  draw();
  if (!custom) return;
  if (!Array.isArray(c.curvePoints) || c.curvePoints.length < 2) c.curvePoints = [{ t: 0, speed: 1 }, { t: 1, speed: 1 }];
  let dragPt = null;
  const pos = (e) => { const r = cv.getBoundingClientRect(); return { x: (e.clientX - r.left) * (W / r.width), y: (e.clientY - r.top) * (H / r.height) }; };
  const nearPt = (p) => c.curvePoints.findIndex(pt => Math.abs(x2px(pt.t) - p.x) < 10 && Math.abs(y2px(pt.speed) - p.y) < 10);
  cv.addEventListener('pointerdown', (e) => {
    const i = nearPt(pos(e));
    if (i >= 0) { dragPt = i; cv.setPointerCapture(e.pointerId); }
  });
  cv.addEventListener('pointermove', (e) => {
    if (dragPt === null) return;
    const p = pos(e);
    const pt = c.curvePoints[dragPt];
    const prev = c.curvePoints[dragPt - 1], next = c.curvePoints[dragPt + 1];
    pt.t = Math.round(clamp(px2t(p.x), prev ? prev.t + 0.02 : 0, next ? next.t - 0.02 : 1) * 100) / 100;
    pt.speed = Math.round(px2v(p.y) * 20) / 20;
    draw();
    preview.render(preview.t);
  });
  const endDrag = () => { if (dragPt !== null) { dragPt = null; changed(); } };
  cv.addEventListener('pointerup', endDrag);
  cv.addEventListener('dblclick', (e) => {
    const p = pos(e);
    const i = nearPt(p);
    if (i >= 0) {
      if (c.curvePoints.length > 2) { c.curvePoints.splice(i, 1); draw(); changed(); }
    } else {
      c.curvePoints.push({ t: Math.round(px2t(p.x) * 100) / 100, speed: Math.round(px2v(p.y) * 20) / 20 });
      c.curvePoints.sort((a, b) => a.t - b.t);
      draw(); changed();
    }
  });
}

function renderInspector() {
  const el = $('#inspector');
  const sel = S.selected;
  if (!sel) { el.innerHTML = '<p class="hint">Click any clip, caption or text on the timeline to edit it here.</p>'; return; }
  const bind = (id, ev, fn) => { const n = el.querySelector('#' + id); if (n) n.addEventListener(ev, fn); };
  if (sel.type === 'clip') {
    const c = S.clips.find(x => x.id === sel.id);
    if (!c) { el.innerHTML = ''; return; }
    const m = mediaById(c.mediaId);
    const transOpts = [['none', 'Cut (none)'], ...TRANSITIONS.map(t => [t.id, t.label])]
      .map(([v, l]) => `<option value="${v}"${(c.transitionOut || 'none') === v ? ' selected' : ''}>${l}</option>`).join('');
    const span = c.out - c.in;
    const revTooLong = span > 20;
    el.innerHTML = `<p><b>${escapeHtml(m ? m.name : 'missing file')}</b></p>
      <div class="insp-grid">
      <label>Start (s)<input type="number" id="iIn" step="0.1" value="${num(c.in)}"></label>
      <label>End (s)<input type="number" id="iOut" step="0.1" value="${num(c.out)}"></label>
      <label>Volume<input type="range" id="iVol" min="0" max="1" step="0.05" value="${c.volume}"></label>
      <label>Speed
        <select id="iSpeed">${[0.25, 0.5, 0.75, 1, 1.25, 1.5, 2, 3, 4].map(v => `<option value="${v}"${v === (c.speed || 1) ? ' selected' : ''}>${v}×</option>`).join('')}</select></label>
      <label>Custom speed (×)<input type="number" id="iSpeedNum" step="0.05" min="0.1" max="8" value="${c.speed || 1}"></label>
      <label>Transition to next clip
        <select id="iTrans">${transOpts}</select></label>
      <label>Transition (s)<input type="number" id="iTransDur" step="0.1" min="0.1" max="2" value="${c.transitionDur || 0.5}"></label>
      <label>Fade in (s)<input type="number" id="iFadeIn" step="0.1" min="0" max="5" value="${c.fadeIn || 0}"></label>
      <label>Fade out (s)<input type="number" id="iFadeOut" step="0.1" min="0" max="5" value="${c.fadeOut || 0}"></label>
      </div>
      <label>Speed curve
        <select id="iCurve">${[['none','None — constant speed'],['montage','Montage'],['hero','Hero'],['bullet','Bullet'],['jumpcut','Jump cut'],['flashin','Flash in'],['flashout','Flash out'],['custom','Custom — draw your own']].map(([v,l]) => `<option value="${v}"${(c.speedCurve || 'none') === v ? ' selected' : ''}>${l}</option>`).join('')}</select></label>
      <div class="curve-box" id="curveBox" style="display:none">
        <canvas id="curveCanvas" width="260" height="96"></canvas>
        <p class="hint" id="curveHint"></p>
      </div>
      ${(presetIsCrop() ? `<label>Focus X<input type="range" id="iFocusX" min="0" max="1" step="0.01" value="${c.focusX ?? 0.5}"></label>
      <label>Focus Y<input type="range" id="iFocusY" min="0" max="1" step="0.01" value="${c.focusY ?? 0.5}"></label>
      <label>Zoom<input type="range" id="iZoom" min="1" max="2" step="0.05" value="${c.zoom ?? 1}"></label>` : '')}
      <label><input type="checkbox" id="iFlipH"${c.flipH ? ' checked' : ''}> Mirror (flip horizontal)</label>
      <label><input type="checkbox" id="iFlipV"${c.flipV ? ' checked' : ''}> Flip vertical</label>
      <label><input type="checkbox" id="iReverse"${c.reverse ? ' checked' : ''}${revTooLong ? ' disabled' : ''}> Play in reverse${revTooLong ? ' (needs a clip of 20s or less)' : ''}</label>
      ${c.reverse ? '<p class="hint">Reverse previews frame-by-frame (a browser video cannot play backwards) — the export plays it fully reversed.</p>' : ''}
      <label><input type="checkbox" id="iMute"${c.muted ? ' checked' : ''}> Mute clip audio</label>
      <div class="insp-actions">
        <button class="btn" id="iDup" type="button">Duplicate</button>
        <button class="btn" id="iExtract" type="button">Extract audio</button>
        <button class="btn" id="iDel" type="button">Delete clip</button>
      </div>`;
    bind('iIn', 'change', e => { c.in = clamp(+e.target.value || 0, 0, c.out - 0.2); changed(); });
    bind('iOut', 'change', e => { const max = m && m.kind !== 'image' ? m.dur : c.in + 3600; c.out = clamp(+e.target.value || 0, c.in + 0.2, max); changed(); });
    bind('iVol', 'input', e => { c.volume = +e.target.value; preview.render(preview.t); changed(); });
    bind('iMute', 'change', e => { c.muted = e.target.checked; changed(); });
    bind('iSpeed', 'change', e => { c.speed = +e.target.value; changed(); });
    bind('iSpeedNum', 'change', e => { c.speed = clamp(+e.target.value || 1, 0.1, 8); changed(); });
    bind('iCurve', 'change', e => {
      c.speedCurve = e.target.value === 'none' ? null : e.target.value;
      if (c.speedCurve === 'custom' && (!Array.isArray(c.curvePoints) || c.curvePoints.length < 2)) {
        c.curvePoints = [{ t: 0, speed: 1 }, { t: 0.5, speed: 2 }, { t: 1, speed: 1 }];
      }
      if (c.speedCurve) c.reverse = undefined;
      changed();
    });
    bind('iFocusX', 'input', e => { c.focusX = +e.target.value; preview.render(preview.t); changed(); });
    bind('iFocusY', 'input', e => { c.focusY = +e.target.value; preview.render(preview.t); changed(); });
    bind('iZoom', 'input', e => { c.zoom = +e.target.value; preview.render(preview.t); changed(); });
    bind('iTrans', 'change', e => { c.transitionOut = e.target.value; changed(); });
    bind('iTransDur', 'change', e => { c.transitionDur = clamp(+e.target.value || 0.5, 0.1, 2); changed(); });
    bind('iFadeIn', 'change', e => { c.fadeIn = clamp(+e.target.value || 0, 0, 5) || undefined; changed(); });
    bind('iFadeOut', 'change', e => { c.fadeOut = clamp(+e.target.value || 0, 0, 5) || undefined; changed(); });
    bind('iFlipH', 'change', e => { c.flipH = e.target.checked || undefined; preview.render(preview.t); changed(); });
    bind('iFlipV', 'change', e => { c.flipV = e.target.checked || undefined; preview.render(preview.t); changed(); });
    bind('iReverse', 'change', e => {
      c.reverse = e.target.checked || undefined;
      if (c.reverse) { c.speedCurve = null; status('Reverse on — any speed curve was removed (the two never combine).'); }
      changed();
    });
    bind('iDup', 'click', duplicateSelected);
    bind('iExtract', 'click', () => extractAudio(c));
    bind('iDel', 'click', deleteSelected);
    wireCurveEditor(el, c);
  } else if (sel.type === 'audio') {
    const a = S.audioClips.find(x => x.id === sel.id);
    if (!a) { el.innerHTML = ''; return; }
    const m = mediaById(a.mediaId);
    el.innerHTML = `<p><b>♪ ${escapeHtml(m ? m.name : 'missing')}</b></p>
      <div class="insp-grid">
      <label>Starts at (s)<input type="number" id="iStart" step="0.5" value="${num(a.start)}"></label>
      <label>Length (s)<input type="number" id="iSpan" step="0.5" value="${num(audioSpan(a))}"></label>
      <label>Volume<input type="range" id="iVol" min="0" max="1" step="0.05" value="${a.volume}"></label>
      <label>Fade in (s)<input type="number" id="iFadeIn" step="0.1" min="0" max="10" value="${a.fadeIn || 0}"></label>
      <label>Fade out (s)<input type="number" id="iFadeOut" step="0.1" min="0" max="10" value="${a.fadeOut || 0}"></label>
      </div>
      <label><input type="checkbox" id="iLoop"${a.loop ? ' checked' : ''}> Loop to fill its length</label>
      <button class="btn" id="iDel" type="button">Delete music</button>`;
    bind('iStart', 'change', e => { a.start = Math.max(0, +e.target.value || 0); changed(); });
    bind('iSpan', 'change', e => { a.span = clamp(+e.target.value || 1, 0.3, a.loop ? 3600 : (a.out - a.in)); changed(); });
    bind('iVol', 'input', e => { a.volume = +e.target.value; preview.render(preview.t); changed(); });
    bind('iLoop', 'change', e => { a.loop = e.target.checked; changed(); });
    bind('iFadeIn', 'change', e => { a.fadeIn = clamp(+e.target.value || 0, 0, 10) || undefined; changed(); });
    bind('iFadeOut', 'change', e => { a.fadeOut = clamp(+e.target.value || 0, 0, 10) || undefined; changed(); });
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
  } else if (sel.type === 'overlay') {
    const o = (S.overlays || []).find(v => v.id === sel.id);
    if (!o) { el.innerHTML = ''; return; }
    const m = mediaById(o.mediaId);
    el.innerHTML = `<p><b>▣ ${escapeHtml(m ? m.name : 'missing file')}</b></p>
      <div class="insp-grid">
      <label>Start (s)<input type="number" id="iStart" step="0.1" value="${num(o.start)}"></label>
      <label>End (s)<input type="number" id="iEnd" step="0.1" value="${num(o.end)}"></label>
      <label>Size (% of width)<input type="range" id="iScale" min="5" max="100" step="1" value="${Math.round((o.scale || 0.25) * 100)}"></label>
      <label>Opacity<input type="range" id="iOpacity" min="0.05" max="1" step="0.05" value="${o.opacity === undefined ? 1 : o.opacity}"></label>
      </div>
      <p class="hint">Drag the image on the stage to place it. It stays on top of the video between its start and end times — a logo, a sticker, or a picture-in-picture still.</p>
      <div class="insp-actions">
        <button class="btn" id="iDup" type="button">Duplicate</button>
        <button class="btn" id="iDel" type="button">Delete overlay</button>
      </div>`;
    bind('iStart', 'change', e => { o.start = Math.max(0, +e.target.value || 0); if (o.end <= o.start) o.end = o.start + 0.3; changed(); });
    bind('iEnd', 'change', e => { o.end = Math.max(o.start + 0.3, +e.target.value || 0); changed(); });
    bind('iScale', 'input', e => { o.scale = (+e.target.value) / 100; preview.render(preview.t); changed(); });
    bind('iOpacity', 'input', e => { o.opacity = +e.target.value; preview.render(preview.t); changed(); });
    bind('iDup', 'click', duplicateSelected);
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
  const crop = presetFit(preset) === 'crop';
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
  const ub = $('#btnUndo'), rb = $('#btnRedo');
  if (ub) ub.disabled = !canUndo();
  if (rb) rb.disabled = !canRedo();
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

/* ---------- one-tap templates ----------
   Templates only SET UP a project (shape, starter text, music,
   beat grid, slideshow clips from the user's own photos). They
   never invent media, and every choice stays editable. */
document.querySelectorAll('[data-template]').forEach(btn => btn.addEventListener('click', () => {
  const kind = btn.dataset.template;
  const note = $('#tplStatus');
  const say = (msg) => { if (note) note.textContent = msg; status(msg); };
  if (kind === 'shorts') {
    S.exportPreset = 'shorts';
    if (!S.texts.length) {
      const x = { id: uid('x'), start: 0, end: 3, text: 'My first Short', pos: 'middle', size: 64, color: '#FFFFFF', styleId: 'bold-pop' };
      S.texts.push(x);
    }
    say('Shorts starter ready: 9:16 shape' + (S.clips.length ? '' : ' — now add a portrait clip from Media') + '. A title text sits at the start; edit or delete it on the timeline.');
  } else if (kind === 'montage') {
    S.beat = { ...(S.beat || {}), bpm: (S.beat && S.beat.bpm) || 120, enabled: true };
    if (!S.audioClips.length) {
      const track = BUILTIN_MUSIC[0];
      const id = addBuiltinMusic(track);
      S.audioClips.push({ id: uid('a'), mediaId: id, in: 0, out: 90, start: 0, span: 90, loop: true, volume: 0.8 });
      say('Beat montage ready: beat grid on at ' + S.beat.bpm + ' BPM and "' + track.name.split(' — ')[0] + '" on the music track. Add clips, then trim their ends — cuts snap to the beat.');
    } else {
      say('Beat montage ready: beat grid on at ' + S.beat.bpm + ' BPM. Trim clip ends and they snap to the beat.');
    }
  } else if (kind === 'slideshow') {
    const imgs = S.media.filter(m => m.kind === 'image' && !m.missing);
    if (!imgs.length) { say('Add some photos in Media first — the slideshow is built from your own pictures.'); return; }
    imgs.forEach((m, i) => {
      S.clips.push({ id: uid('c'), mediaId: m.id, in: 0, out: 3, volume: 1, muted: false, speed: 1, transitionOut: i < imgs.length - 1 ? 'fade' : 'none', transitionDur: 0.5 });
    });
    S.selected = S.clips.length ? { type: 'clip', id: S.clips[S.clips.length - imgs.length].id } : S.selected;
    say('Slideshow built: ' + imgs.length + ' photos, 3 seconds each with crossfades. Press play, then Export.');
  }
  changed();
}));

/* ---------- shell ---------- */
initShell({ preview, status });

/* ---------- boot ---------- */
const restored = load();
historyInit();
renderAll();
/* Guide-page deep links: /#preset=shorts&tool=captions opens the
   editor with that shape and panel ready (the SEO guide pages link
   here). Hash only — the canonical URL stays /. */
try {
  const h = new URLSearchParams((location.hash || '').replace(/^#/, ''));
  const p = h.get('preset');
  if (p && PRESETS[p]) { S.exportPreset = p; updateStageShape(); changed(); }
  const tool = h.get('tool');
  if (tool) { const b = document.querySelector('[data-tool="' + tool + '"]'); if (b) b.click(); }
} catch (e) {}
preview.seek(0);
if (restored && S.media.some(m => m.missing)) {
  status('Project restored. Some files need re-linking (red items in the bin) — browsers cannot keep your files between visits, only the project structure.');
} else if (restored) {
  status('Project restored from your last session on this device.');
}
