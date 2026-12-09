/* CutMint unit tests — pure logic in assets/js/core.js. Run: npm test */
import assert from 'node:assert';
import * as C from '../assets/js/core.js';

let pass = 0, fail = 0;
function test(name, fn) {
  try { fn(); pass++; console.log('  ok  ' + name); }
  catch (e) { fail++; console.log('FAIL  ' + name + ' — ' + e.message); }
}
const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* --- Silence detection: synthetic PCM, loud 0-2s, silent 2-5s, loud 5-8s --- */
function synthPcm() {
  const sr = 8000, dur = 8, n = sr * dur;
  const x = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    const t = i / sr;
    const loud = t < 2 || t >= 5;
    x[i] = loud ? 0.5 * Math.sin(2 * Math.PI * 220 * t) : 0.00001 * Math.sin(2 * Math.PI * 220 * t);
  }
  return { x, sr };
}
test('silence: finds the 2s–5s silent region', () => {
  const { x, sr } = synthPcm();
  const w = C.loudnessWindows(x, sr, 0.05);
  const regs = C.silentRegions(w, -45, 0.35);
  assert.equal(regs.length, 1, 'expected exactly 1 silent region, got ' + JSON.stringify(regs));
  assert.ok(near(regs[0].start, 2, 0.15), 'start ~2, got ' + regs[0].start);
  assert.ok(near(regs[0].end, 5, 0.15), 'end ~5, got ' + regs[0].end);
});
test('silence: loud parts measure about -9 dB, silent below -45 dB', () => {
  const { x, sr } = synthPcm();
  const w = C.loudnessWindows(x, sr, 0.05);
  assert.ok(C.meanDb(w, 0.2, 1.8) > -14, 'loud mean should be > -14 dB');
  assert.ok(C.meanDb(w, 2.5, 4.5) < -45, 'silent mean should be < -45 dB');
  assert.ok(near(C.silenceFraction(C.silentRegions(w), 2, 5), 1, 0.06));
  assert.ok(near(C.silenceFraction(C.silentRegions(w), 0, 2), 0, 0.06));
});

/* --- Beat detection: click track, 120 BPM for 16 s --- */
function clickWindows(bpm, dur) {
  const sr = 8000, n = sr * dur, x = new Float32Array(n);
  const period = 60 / bpm;
  for (let t = 0; t < dur; t += period) {
    const start = Math.floor(t * sr);
    for (let i = 0; i < 400 && start + i < n; i++) x[start + i] = 0.9 * (1 - i / 400);
  }
  return C.loudnessWindows(x, sr, 0.02);
}
test('beats: detects 120 BPM click track within ±6 BPM', () => {
  const r = C.detectBeats(clickWindows(120, 16));
  assert.ok(near(r.bpm, 120, 6) || near(r.bpm, 60, 4), 'bpm got ' + r.bpm);
  assert.ok(r.beats.length >= 20, 'expected >=20 beats, got ' + r.beats.length);
  const diffs = [];
  for (let i = 1; i < r.beats.length; i++) diffs.push(r.beats[i] - r.beats[i - 1]);
  const avg = diffs.reduce((a, b) => a + b, 0) / diffs.length;
  assert.ok(near(avg, 0.5, 0.06) || near(avg, 1.0, 0.06), 'beat spacing ~0.5s, got ' + avg);
});
test('beats: detects 90 BPM', () => {
  const r = C.detectBeats(clickWindows(90, 20));
  assert.ok(near(r.bpm, 90, 6) || near(r.bpm, 180, 8) || near(r.bpm, 45, 4), 'bpm got ' + r.bpm);
});
test('beats: steady tone has no confident beat grid requirement (no crash)', () => {
  const sr = 8000, x = new Float32Array(sr * 6).map((_, i) => 0.4 * Math.sin(2 * Math.PI * 220 * i / sr));
  const r = C.detectBeats(C.loudnessWindows(x, sr, 0.02));
  assert.ok(r && Array.isArray(r.beats));
});

/* --- Segment scoring + selection on synthetic analyses --- */
function fakeClip(mediaId, dur, loudRanges, motionLevel) {
  const windows = [];
  for (let t = 0; t < dur; t += 0.05) {
    const loud = loudRanges.some(([a, b]) => t >= a && t < b);
    windows.push({ t, db: loud ? -12 : -70 });
  }
  const silences = [];
  let cur = null;
  for (const w of windows) { if (w.db < -45) { if (!cur) cur = { start: w.t, end: w.t }; cur.end = w.t + 0.05; } else if (cur) { silences.push(cur); cur = null; } }
  if (cur) silences.push(cur);
  const motion = [];
  for (let t = 0; t < dur; t += 0.25) motion.push({ t, v: motionLevel });
  return { mediaId, duration: dur, windows, silences, motion };
}
test('segments: loud+moving segment scores above silent+static one', () => {
  const a = fakeClip('a', 10, [[0, 10]], 20);
  const segs = C.scoreSegments({ duration: 10, windows: a.windows, silences: a.silences, motion: a.motion }, 3, 1);
  assert.ok(segs.length >= 7);
  const b = fakeClip('b', 10, [], 0);
  const segsB = C.scoreSegments({ duration: 10, windows: b.windows, silences: b.silences, motion: b.motion }, 3, 1);
  assert.ok(segs[0].score > segsB[0].score + 0.3, `loud ${segs[0].score} vs silent ${segsB[0].score}`);
});
test('selectEdit: fills target, strongest opens, no overlap within a clip', () => {
  const c1 = fakeClip('c1', 20, [[0, 4], [10, 20]], 22);
  const c2 = fakeClip('c2', 20, [[5, 15]], 18);
  for (const c of [c1, c2]) c.segments = C.scoreSegments(c, 3, 0.75);
  const edit = C.selectEdit([c1, c2], 12, []);
  const total = edit.reduce((a, e) => a + (e.out - e.in), 0);
  assert.ok(total >= 9 && total <= 15, 'total ~12, got ' + total);
  assert.ok(edit[0].score >= Math.max(...edit.slice(1).map(e => e.score)) - 1e-9, 'opener is strongest');
  for (const id of ['c1', 'c2']) {
    const mine = edit.filter(e => e.mediaId === id).sort((a, b) => a.in - b.in);
    for (let i = 1; i < mine.length; i++) assert.ok(mine[i].in >= mine[i - 1].out - 0.3, 'no overlap in ' + id);
  }
});
test('selectEdit: beat snapping keeps durations sane', () => {
  const c1 = fakeClip('c1', 30, [[0, 30]], 20);
  c1.segments = C.scoreSegments(c1, 3, 0.75);
  const beats = []; for (let t = 0; t < 40; t += 0.5) beats.push(t);
  const edit = C.selectEdit([c1], 9, beats);
  assert.ok(edit.length >= 2);
  for (const e of edit) assert.ok(e.out - e.in >= 0.5 && e.out - e.in <= 4.5, 'segment len sane: ' + (e.out - e.in));
});

/* --- SRT round-trip --- */
test('srt: parse + serialise round-trip', () => {
  const src = '1\n00:00:01,000 --> 00:00:03,500\nHello world\n\n2\n00:01:00,250 --> 00:01:02,000\nSecond line\n';
  const caps = C.parseSrt(src);
  assert.equal(caps.length, 2);
  assert.ok(near(caps[0].start, 1, 1e-6) && near(caps[0].end, 3.5, 1e-6));
  assert.ok(near(caps[1].start, 60.25, 1e-6));
  const back = C.parseSrt(C.toSrt(caps));
  assert.equal(back.length, 2);
  assert.ok(near(back[1].end, 62, 1e-6));
});
test('ass: styling maps position + colour', () => {
  const ass = C.toAss([{ start: 0, end: 2, text: 'Hi {there}' }], { size: 40, color: '#FF0000', position: 'top', bg: true });
  assert.ok(ass.includes('Hi \\N') === false); // braces stripped, no newline present
  assert.ok(!ass.includes('{there}'));
  assert.ok(ass.includes(',8,'), 'alignment 8 = top');
  assert.ok(ass.includes('&H000000FF'), 'red in AABBGGRR');
});

/* --- EDL helpers --- */
test('edl: duration + locate across clips with speed', () => {
  const clips = [{ in: 0, out: 4, speed: 1 }, { in: 2, out: 8, speed: 2 }, { in: 0, out: 3, speed: 1 }];
  assert.ok(near(C.edlDuration(clips), 4 + 3 + 3, 1e-9));
  const loc = C.edlLocate(clips, 5);
  assert.equal(loc.index, 1);
  assert.ok(near(loc.sourceTime, 4, 1e-9), 'source time 4, got ' + loc.sourceTime);
});

/* --- Silence removal --- */
test('keepRanges: cuts the silent middle, keeps padding', () => {
  const keeps = C.keepRanges(8, [{ start: 2, end: 5 }], 0.2, 0.4);
  assert.equal(keeps.length, 2);
  assert.ok(near(keeps[0].end, 2.2, 1e-6), 'pad after loud start: ' + keeps[0].end);
  assert.ok(near(keeps[1].start, 4.8, 1e-6), 'pad before loud end: ' + keeps[1].start);
});
test('keepRanges: all-silent clip keeps its longest range instead of vanishing', () => {
  const keeps = C.keepRanges(6, [{ start: 0, end: 6 }], 0.15, 0.4);
  assert.equal(keeps.length, 1);
  assert.ok(keeps[0].end - keeps[0].start > 0);
});
test('keepRanges: no silence returns the whole clip', () => {
  assert.deepEqual(C.keepRanges(5, [], 0.15, 0.4), [{ start: 0, end: 5 }]);
});

/* --- Transitions --- */
test('transitions: crossfade AND dip-to-black overlaps shorten EDL (export is truth)', () => {
  const clips = [
    { in: 0, out: 4, speed: 1, transitionOut: 'fade', transitionDur: 0.5 },
    { in: 0, out: 4, speed: 1, transitionOut: 'black', transitionDur: 0.5 },
    { in: 0, out: 4, speed: 1 }
  ];
  // joinArgs renders 'black' as an overlapping fadeblack xfade, so the
  // dip overlaps just like the crossfade: 12 − 0.5 − 0.5.
  assert.ok(near(C.edlDurationT(clips), 12 - 0.5 - 0.5, 1e-9), 'got ' + C.edlDurationT(clips));
  assert.equal(C.transitionOverlap(clips, 2), 0);
});
test('transitions: two 4s clips with a 0.5s black dip give edlDurationT 7.5', () => {
  const clips = [
    { in: 0, out: 4, speed: 1, transitionOut: 'black', transitionDur: 0.5 },
    { in: 0, out: 4, speed: 1 }
  ];
  assert.ok(near(C.transitionOverlap(clips, 0), 0.5, 1e-9), 'overlap got ' + C.transitionOverlap(clips, 0));
  assert.ok(near(C.edlDurationT(clips), 7.5, 1e-9), 'got ' + C.edlDurationT(clips));
});

/* --- ffargs (export argument builders) --- */
const { default: ffargsTests } = await import('./ffargs-tests.mjs');
ffargsTests(test, near);

/* --- filters (colour adjustments) --- */
const { default: filtersTests } = await import('./filters-tests.mjs');
filtersTests(test, near);

/* --- saved projects (store logic) --- */
const { default: projectsTests } = await import('./projects-tests.mjs');
projectsTests(test, near);

/* --- Beyond-Winners Wave B (presets / beat grid / bundles / caption styles) --- */
const { default: waveBTests } = await import('./waveb-tests.mjs');
await waveBTests(test, near);

/* --- Wave C (karaoke word captions / text styles / voiceover) --- */
const { default: wordcapsTests } = await import('./wordcaps-tests.mjs');
wordcapsTests(test, near);

/* --- Enhance pass (transitions / curve preview / overlays / fades) --- */
const { default: enhanceTests } = await import('./enhance-tests.mjs');
enhanceTests(test, near);

/* --- State (undo/redo history / overlays) — awaited (timer burst) --- */
const { default: stateTests } = await import('./state-tests.mjs');
await stateTests(test, near);

console.log(`\n${pass} passed, ${fail} failed`);
process.exit(fail ? 1 : 0);
