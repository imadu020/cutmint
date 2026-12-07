/* CutMint saved-projects tests — the store logic in assets/js/projects.js.
   Run via run-tests.mjs. Covers save (upsert), resume (find + round-trip
   through storage JSON), delete, summaries and legacy migration. */
import assert from 'node:assert';
import * as P from '../assets/js/projects.js';

function editData(name, extra = {}) {
  return {
    media: [{ id: 'm_1', name: 'beach.mp4', kind: 'video', dur: 42, size: 12345, builtin: false },
            { id: 'm_2', name: 'Carefree — Kevin MacLeod', kind: 'audio', dur: 90, size: 0, builtin: true }],
    clips: [{ id: 'c_1', mediaId: 'm_1', in: 3.5, out: 11.25, volume: 1, muted: false, speed: 1, transitionOut: 'fade', transitionDur: 0.5 }],
    audioClips: [], captions: [{ id: 'cap_1', start: 0, end: 2, text: 'Hello' }],
    texts: [], capStyle: { size: 34, color: '#FFFFFF', bg: true, position: 'bottom' },
    duckMusic: true, name, ...extra
  };
}

export default function (test, near) {
  test('projects: upsert saves a project and marks it active', () => {
    const s = P.emptyStore();
    P.upsertProject(s, { id: 'p1', name: 'Beach day', data: editData('Beach day'), now: 1000 });
    assert.equal(s.projects.length, 1);
    assert.equal(s.activeId, 'p1');
    assert.equal(s.projects[0].savedAt, 1000);
  });
  test('projects: saving again updates in place, newest first, no duplicate', () => {
    const s = P.emptyStore();
    P.upsertProject(s, { id: 'p1', name: 'One', data: editData('One'), now: 1000 });
    P.upsertProject(s, { id: 'p2', name: 'Two', data: editData('Two'), now: 2000 });
    const updated = editData('One', { clips: [] });
    P.upsertProject(s, { id: 'p1', name: 'One', data: updated, now: 3000 });
    assert.equal(s.projects.length, 2);
    assert.equal(s.projects[0].id, 'p1', 'most recently saved first');
    assert.equal(s.projects[0].savedAt, 3000);
    assert.equal(s.projects[0].data.clips.length, 0, 'data replaced, not merged');
  });
  test('projects: resume round-trip — serialise, parse, find, edit state intact', () => {
    const s = P.emptyStore();
    const data = editData('Trip');
    P.upsertProject(s, { id: 'p9', name: 'Trip', data, now: 5000 });
    const back = P.parseStore(P.serializeStore(s));
    const p = P.findProject(back, 'p9');
    assert.ok(p, 'project found after storage round-trip');
    assert.equal(back.activeId, 'p9');
    assert.equal(p.data.clips[0].in, 3.5, 'trim-in point preserved');
    assert.equal(p.data.clips[0].out, 11.25, 'trim-out point preserved');
    assert.equal(p.data.clips[0].transitionOut, 'fade', 'applied operation preserved');
    assert.equal(p.data.media[0].name, 'beach.mp4', 'source file name preserved');
    assert.equal(p.data.media[0].size, 12345, 'source file size preserved (re-link key)');
    assert.equal(p.data.captions[0].text, 'Hello');
    assert.equal(p.data.capStyle.size, 34, 'settings preserved');
    assert.ok(!('file' in p.data.media[0]), 'media files themselves are never stored');
  });
  test('projects: corrupt or missing storage parses to an empty store', () => {
    assert.deepEqual(P.parseStore(null), P.emptyStore());
    assert.deepEqual(P.parseStore('{not json'), P.emptyStore());
    assert.deepEqual(P.parseStore('{"projects":"nope"}'), P.emptyStore());
    const partial = P.parseStore('{"activeId":"x","projects":[{"id":7},{"id":"ok","data":{}}]}');
    assert.equal(partial.projects.length, 1, 'entries without a string id + data are dropped');
    assert.equal(partial.projects[0].id, 'ok');
  });
  test('projects: delete removes a project; deleting the active one re-points active', () => {
    const s = P.emptyStore();
    P.upsertProject(s, { id: 'p1', name: 'One', data: editData('One'), now: 1 });
    P.upsertProject(s, { id: 'p2', name: 'Two', data: editData('Two'), now: 2 });
    assert.equal(P.removeProject(s, 'nope'), false);
    assert.equal(P.removeProject(s, 'p2'), true);
    assert.equal(s.projects.length, 1);
    assert.equal(s.activeId, 'p1', 'active falls back to the remaining project');
    assert.equal(P.removeProject(s, 'p1'), true);
    assert.equal(s.activeId, null);
  });
  test('projects: summary reports real counts and user file names only', () => {
    const sum = P.summarizeProject({ id: 'p1', name: 'Beach day', savedAt: 42, data: editData('Beach day') });
    assert.equal(sum.clipCount, 1);
    assert.equal(sum.captionCount, 1);
    assert.equal(sum.fileCount, 1, 'built-in music is not a file to re-select');
    assert.deepEqual(sum.fileNames, ['beach.mp4']);
    assert.equal(sum.savedAt, 42);
  });
  test('projects: list is capped, oldest non-active dropped first', () => {
    const s = P.emptyStore();
    for (let i = 0; i < P.MAX_PROJECTS + 3; i++) {
      P.upsertProject(s, { id: 'p' + i, name: 'P' + i, data: editData('P' + i), now: i });
    }
    assert.equal(s.projects.length, P.MAX_PROJECTS);
    assert.ok(P.findProject(s, 'p' + (P.MAX_PROJECTS + 2)), 'newest kept');
    assert.ok(!P.findProject(s, 'p0'), 'oldest dropped');
  });
  test('projects: legacy single-project save migrates, junk does not', () => {
    const legacy = JSON.stringify(editData('Old save'));
    const d = P.migrateLegacy(legacy);
    assert.equal(d.name, 'Old save');
    assert.equal(d.clips[0].in, 3.5);
    assert.equal(P.migrateLegacy(null), null);
    assert.equal(P.migrateLegacy('{broken'), null);
    assert.equal(P.migrateLegacy('42'), null);
  });
}
