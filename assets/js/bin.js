/* CutMint media bin: drag-and-drop / pick up to 200 files, lazy thumbnails,
   built-in licensed music library, re-linking after a reload. */
import { S, files, uid, changed, mediaById } from './state.js';
import { fmtClock } from './core.js';
import { escapeHtml } from './timeline.js';

export const MAX_FILES = 200;
export const BUILTIN_MUSIC = [
  { name: 'Carefree — Kevin MacLeod', file: 'carefree-loop.mp3', mood: 'Upbeat' },
  { name: 'Chill Wave — Kevin MacLeod', file: 'chill-wave-loop.mp3', mood: 'Chill' },
  { name: 'Call to Adventure — Kevin MacLeod', file: 'call-to-adventure-loop.mp3', mood: 'Epic' },
  { name: 'Bit Quest — Kevin MacLeod', file: 'bit-quest-loop.mp3', mood: 'Energetic' },
  { name: 'Airport Lounge — Kevin MacLeod', file: 'airport-lounge-loop.mp3', mood: 'Calm' },
  { name: 'Cut and Run — Kevin MacLeod', file: 'cut-and-run-loop.mp3', mood: 'Driving' },
  { name: 'Aces High — Kevin MacLeod', file: 'aces-high-loop.mp3', mood: 'Energetic' },
  { name: 'Big Mojo — Kevin MacLeod', file: 'big-mojo-loop.mp3', mood: 'Groovy' },
  { name: 'Ice Flow — Kevin MacLeod', file: 'ice-flow-loop.mp3', mood: 'Chill' },
  { name: 'Take the Lead — Kevin MacLeod', file: 'take-the-lead-loop.mp3', mood: 'Funky' }
];

function kindOf(file) {
  if (file.type.startsWith('video/')) return 'video';
  if (file.type.startsWith('audio/')) return 'audio';
  if (file.type.startsWith('image/')) return 'image';
  const ext = (file.name.split('.').pop() || '').toLowerCase();
  if (['mp4', 'webm', 'mov', 'mkv', 'm4v'].includes(ext)) return 'video';
  if (['mp3', 'wav', 'm4a', 'aac', 'ogg', 'flac'].includes(ext)) return 'audio';
  if (['jpg', 'jpeg', 'png', 'webp', 'gif'].includes(ext)) return 'image';
  return null;
}

function probe(file, kind, url) {
  return new Promise(resolve => {
    if (kind === 'image') {
      const img = new Image();
      img.onload = () => resolve({ dur: 0, w: img.naturalWidth, h: img.naturalHeight });
      img.onerror = () => resolve({ dur: 0, w: 0, h: 0, failed: true });
      img.src = url;
      return;
    }
    const el = document.createElement(kind);
    el.preload = 'metadata'; el.muted = true; el.src = url;
    let settled = false;
    const done = (failed) => {
      if (settled) return; settled = true;
      resolve({ dur: el.duration || 0, w: el.videoWidth || 0, h: el.videoHeight || 0, ...(failed ? { failed: true } : {}) });
    };
    el.onloadedmetadata = () => done(false);
    el.onerror = () => done(true);
    setTimeout(() => done(true), 5000);
  });
}

export async function addFiles(fileList, status) {
  const list = [...fileList];
  let added = 0, probeFailed = 0;
  let firstVideo = null;
  for (const file of list) {
    if (S.media.length >= MAX_FILES) { status(`Bin is full (${MAX_FILES} files max).`); break; }
    const kind = kindOf(file);
    if (!kind) { status('Skipped ' + file.name + ' — not a video, audio or image file.'); continue; }
    // Re-link: a missing item with same name + size adopts this file.
    const missing = S.media.find(m => m.missing && m.name === file.name && m.size === file.size);
    const url = URL.createObjectURL(file);
    if (missing) {
      files.set(missing.id, { file, url });
      missing.missing = false;
      added++;
      continue;
    }
    const id = uid('m');
    const meta = await probe(file, kind, url);
    if (meta.failed) probeFailed++;
    files.set(id, { file, url });
    S.media.push({ id, name: file.name, kind, dur: meta.dur, w: meta.w, h: meta.h, size: file.size, builtin: false, missing: false, hasAudio: kind !== 'image', probeFailed: !!meta.failed });
    if (kind === 'video' && !firstVideo) firstVideo = meta;
    added++;
  }
  // Ease: a first project that starts with a PORTRAIT video is a
  // Short in the making — pre-set the Shorts shape instead of letting
  // the first export come out letterboxed 16:9. Only when the user
  // has not chosen a shape themselves (preset still at the default).
  let shapeNote = '';
  if (firstVideo && firstVideo.h > firstVideo.w && !S.clips.length && S.exportPreset === 'p720') {
    S.exportPreset = 'shorts';
    shapeNote = ' Your video is portrait, so the shape is set to Shorts 9:16 — change it any time in Canvas.';
  }
  if (added) status(added + ' file' + (added > 1 ? 's' : '') + ' added. Nothing was uploaded — files stay on your device.' + shapeNote +
    (probeFailed ? ' ⚠ ' + probeFailed + ' file' + (probeFailed > 1 ? 's' : '') + ' couldn\'t be read — they may be corrupt (marked ⚠ in the bin).' : ''));
  changed();
  return added;
}

export function addBuiltinMusic(track) {
  const existing = S.media.find(m => m.builtin && m.name === track.name);
  const id = existing ? existing.id : uid('m');
  if (!existing) {
    const url = 'assets/music/' + track.file;
    files.set(id, { file: null, url });
    S.media.push({ id, name: track.name, kind: 'audio', dur: 90, w: 0, h: 0, size: 0, builtin: true, missing: false, hasAudio: true });
  }
  return id;
}

export function removeMedia(id) {
  const f = files.get(id);
  if (f && f.url && !S.media.find(m => m.id === id)?.builtin) URL.revokeObjectURL(f.url);
  files.delete(id);
  S.media = S.media.filter(m => m.id !== id);
  S.clips = S.clips.filter(c => c.mediaId !== id);
  S.audioClips = S.audioClips.filter(a => a.mediaId !== id);
  S.overlays = (S.overlays || []).filter(o => o.mediaId !== id);
  if (S.selected && S.selected.id === id) S.selected = null;
  changed();
}

export function renderBin(root, status) {
  const list = root.querySelector('#binList');
  list.innerHTML = S.media.map((m, i) => {
    const f = files.get(m.id);
    const thumb = m.kind === 'image' && f ? `<img src="${f.url}" alt="">`
      : m.kind === 'video' && f ? `<video src="${f.url}" preload="metadata" muted playsinline></video>`
      : `<span class="bin-icon">${m.kind === 'audio' ? '♪' : '▦'}</span>`;
    return `<div class="bin-item${m.missing ? ' missing' : ''}" data-id="${m.id}">
      <div class="bin-thumb">${thumb}</div>
      <div class="bin-meta"><b>${escapeHtml(m.name)}</b>
        <span>${m.kind}${m.dur ? ' · ' + fmtClock(m.dur) : ''}${m.size ? ' · ' + (m.size / 1048576).toFixed(1) + ' MB' : ''}${m.builtin ? ' · built-in' : ''}${m.missing ? ' · <em>re-link needed</em>' : ''}${m.probeFailed ? ' · <em>⚠ couldn\'t read this file — it may be corrupt</em>' : ''}</span></div>
      <div class="bin-actions">
        ${m.kind !== 'audio' ? `<button data-act="timeline" title="Add to timeline">+ Timeline</button>` : ''}
        ${m.kind === 'image' ? `<button data-act="overlay" title="Place this image over the video (logo, sticker, picture-in-picture still)">+ Overlay</button>` : ''}
        ${m.kind === 'audio' ? `<button data-act="music" title="Add as music">+ Music</button>` : ''}
        ${m.missing ? `<button data-act="relink">Re-link</button>` : ''}
        <button data-act="up" title="Move up">↑</button>
        <button data-act="down" title="Move down">↓</button>
        <button data-act="remove" title="Remove">✕</button>
      </div></div>`;
  }).join('') || '<p class="bin-empty">No media yet. Drop files anywhere on this page, or pick files above.</p>';

  list.querySelectorAll('.bin-item').forEach(item => {
    const id = item.dataset.id;
    item.querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => {
      const act = btn.dataset.act;
      const m = mediaById(id);
      if (!m) return;
      if (act === 'timeline') {
        S.clips.push({ id: uid('c'), mediaId: id, in: 0, out: m.kind === 'image' ? 4 : Math.max(0.2, m.dur || 4), volume: 1, muted: false, speed: 1, transitionOut: 'none', transitionDur: 0.5 });
        S.selected = { type: 'clip', id: S.clips[S.clips.length - 1].id };
        changed();
      } else if (act === 'music') {
        S.audioClips.push({ id: uid('a'), mediaId: id, in: 0, out: m.dur || 90, start: 0, span: m.dur || 90, loop: false, volume: 0.8 });
        changed();
      } else if (act === 'overlay') {
        const t = Math.round((S.playhead || 0) * 10) / 10;
        const ov = { id: uid('o'), mediaId: id, start: t, end: t + 5, x: 0.72, y: 0.06, scale: 0.25, opacity: 1 };
        S.overlays.push(ov);
        S.selected = { type: 'overlay', id: ov.id };
        status('Overlay added at ' + t.toFixed(1) + 's — drag it on the stage to place it, resize it in the inspector.');
        changed();
      } else if (act === 'remove') removeMedia(id);
      else if (act === 'relink') {
        const inp = document.createElement('input');
        inp.type = 'file';
        inp.onchange = async () => { if (inp.files[0]) { await addFiles([inp.files[0]], status); } };
        inp.click();
      } else if (act === 'up' || act === 'down') {
        const i = S.media.findIndex(x => x.id === id);
        const j = act === 'up' ? i - 1 : i + 1;
        if (j >= 0 && j < S.media.length) { [S.media[i], S.media[j]] = [S.media[j], S.media[i]]; changed(); }
      }
    }));
  });

  const lib = root.querySelector('#musicLib');
  lib.innerHTML = BUILTIN_MUSIC.map(t => `<div class="lib-item"><span><b>${escapeHtml(t.name.split(' — ')[0])}</b> · ${t.mood} · CC BY</span><button data-file="${t.file}">+ Music</button></div>`).join('');
  lib.querySelectorAll('button').forEach(btn => btn.addEventListener('click', () => {
    const track = BUILTIN_MUSIC.find(t => t.file === btn.dataset.file);
    const id = addBuiltinMusic(track);
    S.audioClips.push({ id: uid('a'), mediaId: id, in: 0, out: 90, start: 0, span: 90, loop: true, volume: 0.8 });
    status(track.name + ' added to the music track. Music by Kevin MacLeod (CC BY 4.0).');
    changed();
  }));
}
