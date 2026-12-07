/* CutMint project bundles — pure logic, no DOM.
   A bundle is a single .json file carrying ONE project's full edit state
   (project-list entry: name + saved time + the edit itself — clips and
   trim points, audio clips, captions, text overlays, caption style and
   settings, exactly as snapshot() in state.js produces them).
   The media FILES are never in a bundle: browsers cannot hand them to a
   file, and CutMint never uploads. On the other device the project opens
   with its files marked missing and the user re-selects them; a file
   re-links ONLY on an exact name + size match — the same rule the media
   bin has always used — and anything else is refused, never guessed. */

export const BUNDLE_KIND = 'cutmint-project';
export const BUNDLE_VERSION = 1;

/* Deep-clean one edit-state object for a bundle: media metadata only,
   session analysis stripped, and any accidental file/url handles removed
   so a bundle can never smuggle a File/Blob reference. */
function cleanData(data) {
  const d = JSON.parse(JSON.stringify(data || {}));
  if (Array.isArray(d.media)) {
    d.media = d.media.map(m => {
      const { analysis, file, url, ...meta } = m || {};
      return meta;
    });
  }
  return d;
}

/* Build the bundle object for a saved-project entry {id, name, savedAt, data}. */
export function makeBundle(entry, exportedAt = 0) {
  if (!entry || typeof entry.id !== 'string' || !entry.data || typeof entry.data !== 'object') return null;
  return {
    kind: BUNDLE_KIND,
    version: BUNDLE_VERSION,
    exportedAt,
    app: 'CutMint',
    note: 'Edit state only — no media files are in this bundle. Re-select the original files on the other device; they re-link by exact name + size.',
    project: {
      id: entry.id,
      name: entry.name || entry.data.name || 'Untitled project',
      savedAt: entry.savedAt || 0,
      data: cleanData(entry.data)
    }
  };
}

export function serializeBundle(bundle) {
  return JSON.stringify(bundle, null, 2);
}

export function bundleFilename(name) {
  const base = String(name || 'cutmint-project').trim().toLowerCase()
    .replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || 'cutmint-project';
  return base + '.cutmint.json';
}

/* Parse + validate bundle text. Returns { ok:true, entry } where entry is
   a saved-project entry {id, name, savedAt, data}, or { ok:false, error }
   with an honest reason. Nothing is partially accepted. */
export function parseBundle(text) {
  let b;
  try { b = JSON.parse(text); } catch (e) { return { ok: false, error: 'That file is not valid JSON — it is not a CutMint project bundle.' }; }
  if (!b || typeof b !== 'object') return { ok: false, error: 'That file is not a CutMint project bundle.' };
  if (b.kind !== BUNDLE_KIND) return { ok: false, error: 'That file is not a CutMint project bundle (missing the CutMint marker).' };
  if (b.version !== BUNDLE_VERSION) return { ok: false, error: 'This bundle uses format version ' + b.version + ', which this CutMint does not understand (expects ' + BUNDLE_VERSION + ').' };
  const p = b.project;
  if (!p || typeof p.id !== 'string' || !p.data || typeof p.data !== 'object') {
    return { ok: false, error: 'This bundle is missing its project edit state — nothing was imported.' };
  }
  const d = p.data;
  for (const k of ['media', 'clips', 'audioClips', 'captions', 'texts']) {
    if (d[k] !== undefined && !Array.isArray(d[k])) return { ok: false, error: 'This bundle\'s "' + k + '" is not a list — nothing was imported.' };
  }
  return {
    ok: true,
    entry: {
      id: p.id,
      name: p.name || d.name || 'Untitled project',
      savedAt: typeof p.savedAt === 'number' ? p.savedAt : 0,
      data: cleanData(d)
    }
  };
}

/* The files a project needs re-selected: every non-built-in media item,
   identified by the exact name + size the re-link rule matches on. */
export function requiredFiles(data) {
  const media = data && Array.isArray(data.media) ? data.media : [];
  return media.filter(m => m && !m.builtin).map(m => ({ id: m.id, name: m.name, size: m.size }));
}

/* Check candidate files [{name, size}] against a project's needs.
   A file links ONLY on exact name AND size. A same-name file with a
   different size is REFUSED (reported, never linked) — it may be a
   different video that happens to share a name. */
export function checkRelink(data, candidates) {
  const need = requiredFiles(data);
  const pool = Array.isArray(candidates) ? candidates : [];
  const matched = [], refused = [];
  const used = new Set();
  const missing = [];
  for (const m of need) {
    let linked = false;
    for (let i = 0; i < pool.length; i++) {
      if (used.has(i)) continue;
      const c = pool[i];
      if (c && c.name === m.name && c.size === m.size) { used.add(i); matched.push({ id: m.id, name: m.name, size: m.size }); linked = true; break; }
    }
    if (!linked) {
      missing.push({ id: m.id, name: m.name, size: m.size });
      const sameName = pool.find((c, i) => !used.has(i) && c && c.name === m.name && c.size !== m.size);
      if (sameName) refused.push({ name: m.name, expectedSize: m.size, gotSize: sameName.size, reason: 'same name but different size — not the file this edit was made with' });
    }
  }
  return { ok: missing.length === 0, matched, missing, refused };
}
