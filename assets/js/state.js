/* CutMint project state + autosave.
   Media FILES live only in memory (Map below) — browsers cannot persist
   File objects across reloads, so the saved project keeps metadata and
   asks the user to re-link files (matched by name + size). */
import { transitionOverlap } from './core.js';

let seq = 1;
export const uid = (p) => p + '_' + (seq++) + '_' + Math.random().toString(36).slice(2, 7);

export const files = new Map(); // mediaId -> { file, url }

export const S = {
  media: [],        // {id,name,kind,dur,w,h,size,builtin,missing,hasAudio,analysis}
  clips: [],        // {id,mediaId,in,out,volume,muted,speed,transitionOut,transitionDur}
  audioClips: [],   // {id,mediaId,in,out,start,span,loop,volume}
  captions: [],     // {id,start,end,text}
  texts: [],        // {id,start,end,text,pos,size,color}
  capStyle: { size: 34, color: '#FFFFFF', bg: true, position: 'bottom' },
  duckMusic: true,
  selected: null,   // {type:'clip'|'audio'|'caption'|'text'|'media', id}
  playhead: 0,
  name: 'Untitled project'
};

const listeners = new Set();
export function onChange(fn) { listeners.add(fn); return () => listeners.delete(fn); }
let saveTimer = null;
export function changed() {
  for (const fn of listeners) fn();
  clearTimeout(saveTimer);
  saveTimer = setTimeout(save, 400);
}

export function mediaById(id) { return S.media.find(m => m.id === id) || null; }
export function clipLen(c) { return Math.max(0, (c.out - c.in) / (c.speed || 1)); }
export function audioSpan(a) { return a.span || (a.out - a.in); }

/* Timeline start time of each video clip, honouring crossfade overlaps. */
export function clipStarts() {
  const starts = [];
  let t = 0;
  S.clips.forEach((c, i) => {
    starts.push(t);
    t += clipLen(c) - (i < S.clips.length - 1 ? transitionOverlap(S.clips, i) : 0);
  });
  return starts;
}
export function timelineDuration() {
  if (!S.clips.length) return 0;
  const starts = clipStarts();
  return starts[starts.length - 1] + clipLen(S.clips[S.clips.length - 1]);
}
export function clipAtTime(t) {
  const starts = clipStarts();
  for (let i = S.clips.length - 1; i >= 0; i--) {
    if (t >= starts[i] - 1e-6) return { clip: S.clips[i], index: i, start: starts[i] };
  }
  return null;
}

const KEY = 'cutmint-project-v1';
export function save() {
  try {
    const data = {
      media: S.media.map(({ analysis, ...m }) => ({ ...m, analysis: analysis ? { ...analysis, windows: undefined, motion: undefined } : undefined })),
      clips: S.clips, audioClips: S.audioClips, captions: S.captions, texts: S.texts,
      capStyle: S.capStyle, duckMusic: S.duckMusic, name: S.name
    };
    localStorage.setItem(KEY, JSON.stringify(data));
  } catch (e) { /* storage full/blocked — project still lives in memory */ }
}
export function load() {
  try {
    const raw = localStorage.getItem(KEY);
    if (!raw) return false;
    const d = JSON.parse(raw);
    S.media = (d.media || []).map(m => ({ ...m, missing: !m.builtin && !files.has(m.id) }));
    S.clips = d.clips || []; S.audioClips = d.audioClips || [];
    S.captions = d.captions || []; S.texts = d.texts || [];
    S.capStyle = d.capStyle || S.capStyle;
    S.duckMusic = d.duckMusic !== false;
    S.name = d.name || S.name;
    return true;
  } catch (e) { return false; }
}
export function resetProject() {
  for (const [, f] of files) if (f.url) URL.revokeObjectURL(f.url);
  files.clear();
  Object.assign(S, { media: [], clips: [], audioClips: [], captions: [], texts: [], selected: null, playhead: 0, name: 'Untitled project' });
  localStorage.removeItem(KEY);
  changed();
}
