/* CutMint saved-projects store — pure logic, no DOM.
   A "project" is the editor's own edit state: project name, the source
   files' names/kinds/sizes (metadata only — the media files themselves
   are never stored), timeline clips with their trim points, audio clips,
   captions, text overlays, caption style and settings. Projects live in
   the visitor's browser storage, on this device only. */

export const PROJECTS_KEY = 'cutmint-projects-v2';
export const LEGACY_KEY = 'cutmint-project-v1'; // pre-multi-project single save
export const MAX_PROJECTS = 20;

export function emptyStore() {
  return { v: 2, activeId: null, projects: [] };
}

/* Parse stored JSON into a valid store; anything unusable becomes empty. */
export function parseStore(raw) {
  if (!raw) return emptyStore();
  try {
    const d = JSON.parse(raw);
    if (!d || !Array.isArray(d.projects)) return emptyStore();
    const projects = d.projects.filter(p => p && typeof p.id === 'string' && p.data && typeof p.data === 'object');
    return { v: 2, activeId: typeof d.activeId === 'string' ? d.activeId : null, projects };
  } catch (e) { return emptyStore(); }
}

export function serializeStore(store) {
  return JSON.stringify(store);
}

export function findProject(store, id) {
  return store.projects.find(p => p.id === id) || null;
}

/* Insert or refresh a project. Newest first. When the list grows past
   MAX_PROJECTS the oldest non-active projects are dropped. */
export function upsertProject(store, { id, name, data, now }) {
  const entry = { id, name: name || 'Untitled project', savedAt: now, data };
  const i = store.projects.findIndex(p => p.id === id);
  if (i >= 0) store.projects.splice(i, 1);
  store.projects.unshift(entry);
  store.activeId = id;
  while (store.projects.length > MAX_PROJECTS) {
    const drop = [...store.projects].reverse().find(p => p.id !== store.activeId);
    if (!drop) break;
    store.projects = store.projects.filter(p => p.id !== drop.id);
  }
  return entry;
}

export function removeProject(store, id) {
  const before = store.projects.length;
  store.projects = store.projects.filter(p => p.id !== id);
  if (store.activeId === id) store.activeId = store.projects.length ? store.projects[0].id : null;
  return store.projects.length !== before;
}

/* Display summary for the My Projects list — counts and file names come
   straight from the saved edit state, never invented. */
export function summarizeProject(p) {
  const d = p.data || {};
  const media = Array.isArray(d.media) ? d.media : [];
  return {
    id: p.id,
    name: p.name || 'Untitled project',
    savedAt: p.savedAt || 0,
    clipCount: Array.isArray(d.clips) ? d.clips.length : 0,
    captionCount: Array.isArray(d.captions) ? d.captions.length : 0,
    fileNames: media.filter(m => !m.builtin).map(m => m.name),
    fileCount: media.filter(m => !m.builtin).length
  };
}

export function listSummaries(store) {
  return store.projects.map(summarizeProject);
}

/* One-off migration: the old single-project save becomes the first entry
   in the multi-project store. Returns the migrated data, or null. */
export function migrateLegacy(raw) {
  if (!raw) return null;
  try {
    const d = JSON.parse(raw);
    if (!d || typeof d !== 'object') return null;
    return d;
  } catch (e) { return null; }
}
