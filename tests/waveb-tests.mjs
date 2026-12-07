/* CutMint Beyond-Winners Wave B tests — platform export presets + safe
   zones, beat-grid snapping, project bundles, caption burn-in styles.
   Run via run-tests.mjs. */
import assert from 'node:assert';
import * as F from '../assets/js/ffargs.js';
import * as B from '../assets/js/beatgrid.js';
import * as BU from '../assets/js/bundle.js';
import * as C from '../assets/js/core.js';

function editData(name) {
  return {
    media: [{ id: 'm_1', name: 'beach.mp4', kind: 'video', dur: 42, w: 1920, h: 1080, size: 12345, builtin: false, hasAudio: true },
            { id: 'm_2', name: 'song.mp3', kind: 'audio', dur: 90, size: 999, builtin: false, hasAudio: true },
            { id: 'm_3', name: 'Carefree — Kevin MacLeod', kind: 'audio', dur: 90, size: 0, builtin: true, hasAudio: true }],
    clips: [{ id: 'c_1', mediaId: 'm_1', in: 3.5, out: 11.25, volume: 1, muted: false, speed: 1, transitionOut: 'fade', transitionDur: 0.5 }],
    audioClips: [{ id: 'a_1', mediaId: 'm_2', in: 0, out: 30, start: 0, span: 30, loop: false, volume: 0.8 }],
    captions: [{ id: 'cap_1', start: 0, end: 2, text: 'Hello' }],
    texts: [{ id: 'x_1', start: 1, end: 4, text: 'Title', pos: 'middle', size: 46, color: '#FFFFFF' }],
    capStyle: { size: 46, color: '#FFD60A', bg: true, position: 'bottom', bold: true, preset: 'pop' },
    duckMusic: true, name,
    beat: { bpm: 128, offset: 0, enabled: true }, exportPreset: 'square'
  };
}

export default async function (test, near) {
  /* State module is imported once, up front, with a localStorage stub in
     place (its store functions touch localStorage; the stub is a Map). */
  const mem = new Map();
  globalThis.localStorage = {
    getItem: (k) => (mem.has(k) ? mem.get(k) : null),
    setItem: (k, v) => mem.set(k, String(v)),
    removeItem: (k) => mem.delete(k)
  };
  const ST = await import('../assets/js/state.js');
  /* --- (1) platform export presets --- */
  test('presets: 16:9, 1:1 and 9:16 all exist with exact output dimensions', () => {
    assert.deepEqual(F.presetDims('p720'), { w: 1280, h: 720 });
    assert.deepEqual(F.presetDims('p1080'), { w: 1920, h: 1080 });
    assert.deepEqual(F.presetDims('square'), { w: 1080, h: 1080 });
    assert.deepEqual(F.presetDims('shorts'), { w: 1080, h: 1920 });
  });
  test('presets: render plan changes with the preset (segment args carry the dims)', () => {
    const clip = { in: 0, out: 4, speed: 1, volume: 1 };
    const sq = F.segmentArgs(clip, { kind: 'video' }, 'in.mp4', 's.mp4', 'square').join(' ');
    assert.ok(sq.includes('scale=1080:1080'), sq);
    assert.ok(sq.includes('crop=1080:1080'), 'square fills the frame by centre-crop');
    const wide = F.segmentArgs(clip, { kind: 'video' }, 'in.mp4', 's.mp4', 'p720').join(' ');
    assert.ok(wide.includes('scale=1280:720') && wide.includes('pad=1280:720'), wide);
    const tall = F.segmentArgs(clip, { kind: 'video' }, 'in.mp4', 's.mp4', 'shorts').join(' ');
    assert.ok(tall.includes('crop=1080:1920'), tall);
  });
  test('presets: safe-zone guides are inside the frame; 9:16 + 1:1 mark the platform UI strip', () => {
    for (const p of ['p720', 'p1080', 'square', 'shorts']) {
      for (const r of F.safeZoneRects(p)) {
        assert.ok(r.x >= 0 && r.y >= 0 && r.x + r.w <= 1.0001 && r.y + r.h <= 1.0001, p + ' ' + r.id);
      }
    }
    const shorts = F.safeZoneRects('shorts');
    const ui = shorts.find(r => r.id === 'ui-bottom');
    assert.ok(ui && near(ui.y, 0.78, 1e-9) && near(ui.y + ui.h, 1, 1e-9), 'shorts UI strip hugs the bottom');
    assert.ok(F.safeZoneRects('square').some(r => r.id === 'ui-bottom'));
    assert.equal(F.safeZoneRects('p720').length, 2, '16:9 gets the two broadcast zones only');
  });

  /* --- (2) beat grid --- */
  test('beat: interval + grid maths at 120 BPM', () => {
    assert.ok(near(B.beatInterval(120), 0.5, 1e-9));
    assert.ok(near(B.beatInterval(60), 1, 1e-9));
    assert.equal(B.beatInterval(10), 0, 'out-of-range tempo is unusable');
    assert.deepEqual(B.gridBeats(120, 0, 2), [0, 0.5, 1, 1.5, 2]);
    assert.deepEqual(B.gridBeats(60, 0.25, 3.25), [0.25, 1.25, 2.25, 3.25]);
  });
  test('beat: cuts snap to the NEAREST beat at a given BPM + offset', () => {
    assert.equal(B.snapToGrid(1.13, 120, 0), 1, '1.13 is nearer 1.0 than 1.5');
    assert.equal(B.snapToGrid(1.31, 120, 0), 1.5);
    assert.equal(B.snapToGrid(0.9, 60, 0.25), 1.25, 'offset grid: beats at .25/1.25');
    assert.equal(B.snapToGrid(0.6, 60, 0.25), 0.25);
    assert.equal(B.snapToGrid(2.02, 120, 0), 2);
  });
  test('beat: snapping is OFF by default — snapCut only moves a cut when enabled', () => {
    assert.equal(B.snapCut(1.13, { bpm: 120, offset: 0, enabled: false }), 1.13);
    assert.equal(B.snapCut(1.13, null), 1.13);
    assert.equal(B.snapCut(1.13, { bpm: 120, offset: 0, enabled: true }), 1);
  });
  test('beat: tap tempo reads BPM from tap timestamps', () => {
    assert.equal(B.bpmFromTaps([0, 500, 1000, 1500, 2000]), 120);
    assert.equal(B.bpmFromTaps([0, 1000, 2000, 3000]), 60);
    assert.equal(B.bpmFromTaps([1000]), null, 'one tap is not a tempo');
    assert.equal(B.bpmFromTaps([0, 5000]), null, 'a 5s gap is not a tempo');
    assert.ok(near(B.bpmFromTaps([0, 468, 936, 1404]), 128.2, 0.2), '≈128 BPM taps');
  });

  /* --- (4) caption burn-in styles --- */
  test('captions: three named styles exist and applying one sets concrete fields, keeping position', () => {
    assert.deepEqual(Object.keys(C.CAPTION_STYLE_PRESETS).sort(), ['classic', 'minimal', 'pop']);
    const base = { size: 34, color: '#FFFFFF', bg: true, position: 'top', bold: true, preset: 'classic' };
    const pop = C.applyCaptionPreset(base, 'pop');
    assert.equal(pop.size, 46); assert.equal(pop.color, '#FFD60A'); assert.equal(pop.bg, true);
    assert.equal(pop.position, 'top', 'the user\'s placement survives a style change');
    assert.equal(pop.preset, 'pop');
    const min = C.applyCaptionPreset(base, 'minimal');
    assert.equal(min.bg, false); assert.equal(min.bold, false); assert.equal(min.size, 28);
  });
  test('captions: the burn-in path (ASS) renders each style differently', () => {
    const caps = [{ start: 0, end: 2, text: 'Hi' }];
    const mk = (id) => C.toAss(caps, C.applyCaptionPreset({ position: 'bottom' }, id));
    const classic = mk('classic'), pop = mk('pop'), minimal = mk('minimal');
    assert.ok(classic.includes('Arial,34'), 'classic size in the ASS style line');
    assert.ok(pop.includes('Arial,46') && pop.includes('&H000AD6FF'), 'pop size + yellow (AABBGGRR) in the ASS');
    assert.ok(minimal.includes('Arial,28'));
    assert.ok(minimal.includes(',1,1.5,0,2'), 'minimal: no background box (BorderStyle 1)');
    assert.ok(classic.includes(',3,1.5,0,2'), 'classic: background box (BorderStyle 3)');
    assert.ok(minimal.includes('&H96000000,0,'), 'minimal: not bold');
    assert.ok(classic.includes('&H96000000,-1,'), 'classic: bold');
    assert.ok(classic !== pop && pop !== minimal && classic !== minimal, 'three styles, three different burn-ins');
  });

  /* --- (3) project bundles --- */
  test('bundle: round-trip restores the identical edit state', () => {
    const data = editData('Trip');
    const entry = { id: 'p1', name: 'Trip', savedAt: 4242, data };
    const text = BU.serializeBundle(BU.makeBundle(entry, 5000));
    const r = BU.parseBundle(text);
    assert.ok(r.ok, r.error || '');
    assert.equal(r.entry.id, 'p1');
    assert.equal(r.entry.name, 'Trip');
    assert.deepEqual(r.entry.data, data, 'clips, captions, settings — everything identical');
  });
  test('bundle: never carries media files — file handles and analysis are stripped', () => {
    const data = editData('X');
    data.media[0].file = { fake: 'blob' };
    data.media[0].url = 'blob:http://x';
    data.media[0].analysis = { windows: [1, 2, 3] };
    const text = BU.serializeBundle(BU.makeBundle({ id: 'p2', name: 'X', savedAt: 1, data }, 2));
    assert.ok(!text.includes('blob:http://x'), 'no object URL leaks into the bundle');
    const r = BU.parseBundle(text);
    assert.ok(r.ok);
    assert.ok(!('file' in r.entry.data.media[0]) && !('url' in r.entry.data.media[0]) && !('analysis' in r.entry.data.media[0]));
    assert.equal(r.entry.data.media[0].name, 'beach.mp4', 'metadata (the re-link key) survives');
    assert.equal(r.entry.data.media[0].size, 12345);
  });
  test('bundle: junk, foreign and future-version files are refused honestly', () => {
    assert.equal(BU.parseBundle('not json').ok, false);
    assert.equal(BU.parseBundle('{"kind":"other-app","version":1,"project":{"id":"p","data":{}}}').ok, false);
    const future = JSON.stringify({ kind: 'cutmint-project', version: 99, project: { id: 'p', data: {} } });
    const rf = BU.parseBundle(future);
    assert.equal(rf.ok, false);
    assert.ok(rf.error.includes('99'), 'the refusal names the problem');
    assert.equal(BU.parseBundle('{"kind":"cutmint-project","version":1,"project":{"id":"p","data":{"clips":"nope"}}}').ok, false);
  });
  test('bundle: re-link matches ONLY on exact name + size; a wrong file is refused', () => {
    const data = editData('Trip');
    const good = BU.checkRelink(data, [{ name: 'beach.mp4', size: 12345 }, { name: 'song.mp3', size: 999 }]);
    assert.equal(good.ok, true);
    assert.equal(good.matched.length, 2, 'both user files link; built-in music needs none');
    const wrong = BU.checkRelink(data, [{ name: 'beach.mp4', size: 777 }, { name: 'song.mp3', size: 999 }]);
    assert.equal(wrong.ok, false);
    assert.equal(wrong.matched.length, 1, 'only the exact match links');
    assert.equal(wrong.missing.length, 1);
    assert.equal(wrong.refused.length, 1, 'same name, wrong size is refused, not guessed');
    assert.equal(wrong.refused[0].name, 'beach.mp4');
    assert.equal(BU.requiredFiles(data).length, 2, 'built-in tracks are never files to re-select');
  });
  test('bundle: filename is a safe .cutmint.json name', () => {
    assert.equal(BU.bundleFilename('My Beach Trip!'), 'my-beach-trip.cutmint.json');
    assert.equal(BU.bundleFilename(''), 'cutmint-project.cutmint.json');
  });

  /* --- state level: bundle export/import against the real store --- */
  test('bundle: state export → import ADDS a project and restores the edit identically', () => {
    ST.S.name = 'Bundle Trip';
    ST.S.media = [{ id: 'm_1', name: 'beach.mp4', kind: 'video', dur: 42, w: 1920, h: 1080, size: 12345, builtin: false, missing: false, hasAudio: true }];
    ST.S.clips = [{ id: 'c_1', mediaId: 'm_1', in: 3.5, out: 11.25, volume: 1, muted: false, speed: 1, transitionOut: 'fade', transitionDur: 0.5 }];
    ST.S.audioClips = [];
    ST.S.captions = [{ id: 'cap_1', start: 0, end: 2, text: 'Hello' }];
    ST.S.texts = [];
    ST.S.capStyle = C.applyCaptionPreset({ position: 'bottom' }, 'pop');
    ST.S.beat = { bpm: 128, offset: 0, enabled: true };
    ST.S.exportPreset = 'square';
    const text = ST.exportBundleText();
    assert.ok(text && text.includes('"kind": "cutmint-project"'), 'bundle carries the CutMint marker');
    assert.ok(!text.includes('"file"'), 'no file object in the bundle text');
    const before = ST.listSavedProjects().projects.length; // export saved the open edit first
    const r = ST.importBundleText(text);
    assert.ok(r.ok, r.error || '');
    const after = ST.listSavedProjects().projects;
    assert.equal(after.length, before + 1, 'import ADDS to the project list — nothing wiped');
    assert.ok(ST.openProject(r.id), 'imported project opens');
    assert.equal(ST.S.name, 'Bundle Trip');
    assert.equal(ST.S.clips[0].in, 3.5); assert.equal(ST.S.clips[0].out, 11.25);
    assert.equal(ST.S.captions[0].text, 'Hello');
    assert.equal(ST.S.capStyle.preset, 'pop'); assert.equal(ST.S.capStyle.size, 46);
    assert.equal(ST.S.beat.bpm, 128); assert.equal(ST.S.beat.enabled, true);
    assert.equal(ST.S.exportPreset, 'square');
    assert.equal(ST.S.media[0].missing, true, 'media arrives missing — it must be re-selected, never faked');
    const bad = ST.importBundleText('{"kind":"nope"}');
    assert.equal(bad.ok, false, 'a foreign file is refused at state level too');
    assert.equal(ST.listSavedProjects().projects.length, after.length, 'a refused import changes nothing');
  });
}
