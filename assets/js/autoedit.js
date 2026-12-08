/* CutMint Auto-Edit + one-click silence remover.
   Auto-Edit: analyse every video (loudness, silence, motion), analyse the
   music (beats), then build an edit with core.selectEdit and drop it on the
   timeline as ordinary clips the user can keep editing by hand. */
import { S, uid, changed, clipLen } from './state.js';
import { scoreSegments, selectEdit, keepRanges, meanDb, clamp } from './core.js';
import { analyseMedia, analyseMusic } from './analysis.js';
import { escapeHtml } from './timeline.js';

export const TARGETS = [
  { id: '30', label: 'Short — 30 seconds', sec: 30 },
  { id: '60', label: 'Short — 60 seconds', sec: 60 },
  { id: '180', label: '3 minutes', sec: 180 },
  { id: 'full', label: 'Best of everything (no target)', sec: Infinity }
];

export async function runAutoEdit({ musicId, targetSec, modal, status }) {
  const ctl = { cancelled: false };
  const listEl = modal.querySelector('#aeProgress');
  const barEl = modal.querySelector('#aeBar');
  const setRow = (id, text, cls) => {
    let row = listEl.querySelector(`[data-mid="${id}"]`);
    if (!row) { row = document.createElement('div'); row.dataset.mid = id; listEl.appendChild(row); }
    row.className = 'ae-row ' + (cls || '');
    row.textContent = text;
  };
  modal.querySelector('#aeCancel').onclick = () => { ctl.cancelled = true; };
  listEl.innerHTML = '';
  const videos = S.media.filter(m => m.kind === 'video');
  if (!videos.length) { status('Add at least one video to the bin first.'); return false; }
  if (S.clips.length && !confirm('Auto-Edit replaces your current timeline. Your clips stay in the bin, and the current edit will be lost unless it\'s saved in My Projects. Continue?')) {
    status('Auto-Edit cancelled — your current timeline is untouched.');
    return false;
  }

  const analysed = [];
  let done = 0;
  for (const m of videos) {
    if (ctl.cancelled) { status('Auto-Edit cancelled.'); return false; }
    setRow(m.id, 'Analysing ' + m.name + ' …');
    try {
      const a = await analyseMedia(m, ctl);
      const segs = scoreSegments(a, 3, 0.75);
      analysed.push({ mediaId: m.id, duration: a.duration || m.dur || 0, segments: segs, windows: a.windows });
      setRow(m.id, '✓ ' + m.name + ' — ' + segs.length + ' moments scored', 'done');
    } catch (e) {
      if (e.message === 'cancelled') { status('Auto-Edit cancelled.'); return false; }
      setRow(m.id, '⚠ ' + m.name + ' — analysis failed, skipped', 'warn');
    }
    done++;
    barEl.style.transform = 'scaleX(' + ((done / videos.length) * 0.85) + ')';
  }
  const usable = analysed.filter(a => a.segments.length);
  if (!usable.length) { status('Auto-Edit found no usable moments — the clips may be unreadable.'); return false; }

  // Music + beats
  let beats = [], musicMedia = null;
  if (musicId) {
    musicMedia = S.media.find(m => m.id === musicId) || null;
    if (musicMedia) {
      setRow('music', 'Finding the beat in ' + musicMedia.name + ' …');
      try {
        const b = await analyseMusic(musicMedia, ctl);
        beats = b.beats || [];
        setRow('music', '✓ Beat found' + (b.bpm ? ' — about ' + Math.round(b.bpm) + ' BPM' : '') + ', ' + beats.length + ' beats', 'done');
      } catch (e) { setRow('music', '⚠ Beat analysis failed — cuts will not snap to beats', 'warn'); }
    }
  }
  barEl.style.transform = 'scaleX(0.92)';

  const target = isFinite(targetSec) ? targetSec : usable.reduce((a, c) => a + c.segments.reduce((x, s) => x + (s.end - s.start), 0), 0);
  const picks = selectEdit(usable, target, beats);
  if (!picks.length) { status('Auto-Edit could not build an edit from these clips.'); return false; }

  S.clips = picks.map(p => ({
    id: uid('c'), mediaId: p.mediaId, in: p.in, out: p.out,
    volume: 1, muted: false, speed: 1, transitionOut: 'none', transitionDur: 0.5
  }));
  const editDur = S.clips.reduce((a, c) => a + clipLen(c), 0);

  // Music bed + ducking when clips carry speech-level audio.
  S.audioClips = [];
  if (musicMedia) {
    const hasSpeech = usable.some(a => a.windows && a.windows.length && meanDb(a.windows, 0, a.duration) > -42);
    S.duckMusic = hasSpeech;
    S.audioClips.push({
      id: uid('a'), mediaId: musicMedia.id, in: 0, out: musicMedia.dur || 90,
      start: 0, span: editDur, loop: (musicMedia.dur || 90) < editDur, volume: 0.8
    });
  }
  S.selected = S.clips[0] ? { type: 'clip', id: S.clips[0].id } : null;
  barEl.style.transform = 'scaleX(1)';
  changed();
  status('Auto-Edit built a ' + Math.round(editDur) + 's edit from ' + picks.length + ' moments' +
    (musicMedia ? ', music underneath' + (S.duckMusic ? ' with ducking where voices are loud' : '') : '') +
    '. It is a normal edit — trim, move or delete anything.');
  return true;
}

/* One-click silence remover: cut silent/dead ranges out of every timeline
   clip (using its analysis map), keeping `padding` seconds around each cut. */
export async function removeSilence({ padding, status, onProgress }) {
  const ctl = { cancelled: false };
  let removed = 0, touched = 0, failed = 0, skippedImages = 0, totalNew = [];
  for (const clip of [...S.clips]) {
    const m = S.media.find(x => x.id === clip.mediaId);
    if (!m || m.kind !== 'video') { if (m && m.kind === 'image') skippedImages++; totalNew.push(clip); continue; }
    if (onProgress) onProgress('Checking ' + m.name + ' for silence…');
    let a;
    try { a = await analyseMedia(m, ctl); } catch (e) { failed++; totalNew.push(clip); continue; }
    if (!a || !a.silences) { failed++; totalNew.push(clip); continue; }
    const local = a.silences
      .filter(r => r.end > clip.in && r.start < clip.out)
      .map(r => ({ start: Math.max(clip.in, r.start) - clip.in, end: Math.min(clip.out, r.end) - clip.in }));
    const keeps = keepRanges(clip.out - clip.in, local, padding, 0.4);
    const before = clip.out - clip.in;
    const after = keeps.reduce((x, k) => x + (k.end - k.start), 0);
    if (keeps.length === 1 && Math.abs(after - before) < 0.05) { totalNew.push(clip); continue; }
    touched++;
    removed += before - after;
    keeps.forEach((k, i) => {
      totalNew.push({ ...clip, id: i === 0 ? clip.id : uid('c'), in: Math.round((clip.in + k.start) * 1000) / 1000, out: Math.round((clip.in + k.end) * 1000) / 1000, transitionOut: i === keeps.length - 1 ? clip.transitionOut : 'none' });
    });
  }
  S.clips = totalNew;
  changed();
  let msg;
  if (touched) msg = `Silence remover cut ${removed.toFixed(1)}s of dead air from ${touched} clip${touched > 1 ? 's' : ''}.`;
  else if (failed) msg = `Couldn't analyse ${failed} clip${failed > 1 ? 's' : ''} — no changes made to them.`;
  else msg = 'No silence found to remove in the timeline clips.';
  if (touched && failed) msg += ` Couldn't analyse ${failed} clip${failed > 1 ? 's' : ''} — no changes made to them.`;
  if (skippedImages) msg += ` ${skippedImages} image clip${skippedImages > 1 ? 's were' : ' was'} skipped — images have no audio to check.`;
  status(msg);
  return { removed, touched, failed, skippedImages };
}
