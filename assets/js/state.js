/* CutMint project state + autosave.
   Media FILES live only in memory (Map below) — browsers cannot persist
   File objects across reloads, so saved projects keep the edit state and
   file metadata only, and ask the user to re-select the files (matched
   by name + size) when a project is reopened. Projects are saved in this
   browser, on this device only — see projects.js for the store logic. */
import { transitionOverlap } from './core.js';
import { PROJECTS_KEY, LEGACY_KEY, emptyStore, parseStore, serializeStore, findProject, upsertProject, removeProject, listSummaries, migrateLegacy } from './projects.js';
import { makeBundle, serializeBundle, parseBundle } from './bundle.js';

let seq = 1;
export const uid = (p) => p + '_' + (seq++) + '_' + Math.random().toString(36).slice(2, 7);

export const files = new Map(); // mediaId -> { file, url }

export const S = {
  media: [],        // {id,name,kind,dur,w,h,size,builtin,missing,hasAudio,analysis}
  clips: [],        // {id,mediaId,in,out,volume,muted,speed,transitionOut,transitionDur}
  audioClips: [],   // {id,mediaId,in,out,start,span,loop,volume}
  captions: [],     // {id,start,end,text}
  texts: [],        // {id,start,end,text,pos,size,color}
  capStyle: { size: 34, color: '#FFFFFF', bg: true, position: 'bottom', bold: true, preset: 'classic' },
  duckMusic: true,
  beat: { bpm: 120, offset: 0, enabled: false }, // beat grid — OFF by default; nothing snaps until enabled
  exportPreset: 'p720',
  selected: null,   // {type:'clip'|'audio'|'caption'|'text'|'media', id}
  playhead: 0,
  name: 'Untitled project',
  projectId: null   // id of this edit in the saved-projects store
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

/* ---------- saved projects (this browser, this device only) ---------- */
let store = null;
function loadStore() {
  if (store) return store;
  try { store = parseStore(localStorage.getItem(PROJECTS_KEY)); }
  catch (e) { store = emptyStore(); }
  // One-off migration of the old single-project save.
  if (!store.projects.length) {
    try {
      const legacy = migrateLegacy(localStorage.getItem(LEGACY_KEY));
      if (legacy) {
        const id = uid('p');
        upsertProject(store, { id, name: legacy.name || 'Untitled project', data: legacy, now: Date.now() });
        persistStore();
        localStorage.removeItem(LEGACY_KEY);
      }
    } catch (e) { /* migration is best-effort */ }
  }
  return store;
}
export let persistOk = true;
function persistStore() {
  try { localStorage.setItem(PROJECTS_KEY, serializeStore(store)); persistOk = true; }
  catch (e) { persistOk = false; /* storage full/blocked — renderProjects says so honestly */ }
  return persistOk;
}

/* The serialisable edit state — the editor's own terms: source file
   metadata, timeline clips with trim points, audio clips, captions,
   text overlays and settings. Analysis is session-only and excluded. */
export function snapshot() {
  return {
    media: S.media.map(({ analysis, ...m }) => m),
    clips: S.clips, audioClips: S.audioClips, captions: S.captions, texts: S.texts,
    capStyle: S.capStyle, duckMusic: S.duckMusic, name: S.name,
    beat: S.beat, exportPreset: S.exportPreset
  };
}
function applyData(d) {
  S.media = (d.media || []).map(m => ({ ...m, missing: !m.builtin && !files.has(m.id) }));
  S.clips = d.clips || []; S.audioClips = d.audioClips || [];
  S.captions = d.captions || []; S.texts = d.texts || [];
  S.capStyle = { size: 34, color: '#FFFFFF', bg: true, position: 'bottom', bold: true, preset: 'classic', ...(d.capStyle || {}) };
  S.duckMusic = d.duckMusic !== false;
  S.beat = { bpm: 120, offset: 0, enabled: false, ...((d.beat && typeof d.beat === 'object') ? d.beat : {}) };
  S.exportPreset = typeof d.exportPreset === 'string' ? d.exportPreset : 'p720';
  S.name = d.name || 'Untitled project';
  S.selected = null;
  S.playhead = 0;
}

export function save() {
  const st = loadStore();
  if (!S.projectId) S.projectId = uid('p');
  upsertProject(st, { id: S.projectId, name: S.name, data: snapshot(), now: Date.now() });
  persistStore();
}
export function load() {
  const st = loadStore();
  if (!st.projects.length) return false;
  const active = findProject(st, st.activeId) || st.projects[0];
  S.projectId = active.id;
  applyData(active.data);
  return true;
}
export function listSavedProjects() {
  const st = loadStore();
  return { activeId: S.projectId || st.activeId, projects: listSummaries(st) };
}
/* Resume a saved project. In-memory file handles cannot survive, so the
   caller re-selects files afterwards; non-built-in media arrive marked
   missing until re-linked by name + size. */
export function openProject(id) {
  const st = loadStore();
  const p = findProject(st, id);
  if (!p) return false;
  for (const [, f] of files) if (f.url) URL.revokeObjectURL(f.url);
  files.clear();
  S.projectId = p.id;
  st.activeId = p.id;
  applyData(p.data);
  persistStore();
  changed();
  return true;
}
export function deleteSavedProject(id) {
  const st = loadStore();
  if (!removeProject(st, id)) return false;
  persistStore();
  if (id === S.projectId) {
    // The open edit was deleted: fall back to the newest remaining
    // project, or a fresh empty one.
    for (const [, f] of files) if (f.url) URL.revokeObjectURL(f.url);
    files.clear();
    if (st.projects.length) {
      S.projectId = st.projects[0].id;
      applyData(st.projects[0].data);
    } else {
      S.projectId = uid('p');
      applyData({});
    }
  }
  changed();
  return true;
}
/* ---------- project bundles (.json files, edit state only) ---------- */
/* Serialised bundle for a saved project (defaults to the open one).
   Contains the full edit state — never any media file. */
export function exportBundleText(id) {
  save(); // make sure the open edit is in the store first
  const st = loadStore();
  const p = findProject(st, id || S.projectId) || st.projects[0];
  if (!p) return null;
  const b = makeBundle(p, Date.now());
  return b ? serializeBundle(b) : null;
}
/* Import a bundle: validates, then ADDS the project to the store under a
   fresh id (an existing project with the same id is never overwritten and
   the store is never wiped). Returns { ok, id } or { ok:false, error }. */
export function importBundleText(text) {
  const r = parseBundle(text);
  if (!r.ok) return r;
  const st = loadStore();
  const id = uid('p');
  upsertProject(st, { id, name: r.entry.name, data: r.entry.data, now: Date.now() });
  persistStore();
  return { ok: true, id, name: r.entry.name };
}

export function resetProject() {
  for (const [, f] of files) if (f.url) URL.revokeObjectURL(f.url);
  files.clear();
  // The previous edit stays in My Projects (it auto-saved as you worked);
  // this just starts a fresh, empty project alongside it.
  S.projectId = uid('p');
  Object.assign(S, { media: [], clips: [], audioClips: [], captions: [], texts: [], selected: null, playhead: 0, name: 'Untitled project' });
  changed();
}
