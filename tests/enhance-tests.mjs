/* CutMint enhance-pass tests (9 Dec) — transitions set, curve preview
   mapping, SVG colour-filter parts, clip fades/flips/reverse args,
   music fades, image overlays, loudness normalisation, undo/redo and
   overlay normalisation. Run via run-tests.mjs. */
import assert from 'node:assert';
import * as F from '../assets/js/ffargs.js';
import * as FL from '../assets/js/filters.js';
import { TRANSITIONS, TRANSITION_IDS, transitionXfade, transitionOverlap } from '../assets/js/core.js';

const seg = (extra = {}) => ({ in: 0, out: 4, speed: 1, ...extra });
const vid = { kind: 'video', hasAudio: true, w: 1280, h: 720 };

export default function (test, near) {
  /* --- transitions: the full set, all real xfade names --- */
  test('transitions: 16 types + none, every one a real xfade name', () => {
    assert.equal(TRANSITION_IDS.length, 17);
    assert.equal(TRANSITIONS.length, 16);
    const realXfade = new Set(['fade', 'fadeblack', 'fadewhite', 'wipeleft', 'wiperight', 'wipeup', 'wipedown',
      'slideleft', 'slideright', 'slideup', 'slidedown', 'circleopen', 'circleclose', 'radial', 'dissolve', 'pixelize']);
    for (const t of TRANSITIONS) assert.ok(realXfade.has(t.xfade), t.id + ' maps to ' + t.xfade);
    assert.equal(transitionXfade('black'), 'fadeblack');
    assert.equal(transitionXfade('white'), 'fadewhite');
    assert.equal(transitionXfade('bogus'), null);
  });
  test('transitions: every type overlaps the EDL like the export does', () => {
    for (const t of TRANSITIONS) {
      const clips = [seg({ transitionOut: t.id, transitionDur: 0.5 }), seg()];
      assert.ok(near(transitionOverlap(clips, 0), 0.5, 1e-9), t.id + ' overlap');
    }
  });
  test('transitions: joinArgs emits the right xfade per type', () => {
    for (const t of TRANSITIONS) {
      const j = F.joinArgs([
        { name: 'a.mp4', len: 5, transitionOut: t.id, transitionDur: 0.5 },
        { name: 'b.mp4', len: 5 }
      ], 'o.mp4', 'list.txt');
      assert.equal(j.mode, 'xfade', t.id);
      assert.ok(j.args.join(' ').includes('xfade=transition=' + t.xfade + ':'), t.id + ' → ' + j.args.join(' '));
    }
  });

  /* --- curve preview mapping: the preview map IS the export map --- */
  test('curve map: endpoints exact for every preset and custom points', () => {
    for (const kind of ['montage', 'hero', 'bullet', 'jumpcut', 'flashin', 'flashout']) {
      const c = { in: 2, out: 12, speed: 1.5, speedCurve: kind };
      const len = 10 / 1.5;
      assert.ok(near(F.curveSourceAt(c, 0), 0, 1e-9), kind + ' start');
      assert.ok(near(F.curveSourceAt(c, len), 10, 1e-6), kind + ' end got ' + F.curveSourceAt(c, len));
    }
    const custom = { in: 0, out: 8, speed: 1, speedCurve: 'custom', curvePoints: [{ t: 0, speed: 0.5 }, { t: 0.5, speed: 3 }, { t: 1, speed: 0.5 }] };
    assert.ok(near(F.curveSourceAt(custom, 8), 8, 1e-6), 'custom end');
  });
  test('curve map: monotonic and matches the export expansion at slice boundaries', () => {
    const c = { in: 1, out: 11, speed: 2, speedCurve: 'hero' };
    let prev = -1;
    for (let i = 0; i <= 100; i++) {
      const v = F.curveSourceAt(c, (i / 100) * 5);
      assert.ok(v >= prev - 1e-9, 'monotonic at ' + i);
      prev = v;
    }
    const subs = F.expandSpeedCurve(c);
    let acc = 0;
    for (let j = 0; j < subs.length; j++) {
      assert.ok(near(F.curveSourceAt(c, acc), subs[j].in - c.in, 1e-4),
        'boundary ' + j + ': map ' + F.curveSourceAt(c, acc) + ' vs export ' + (subs[j].in - c.in));
      acc += (subs[j].out - subs[j].in) / subs[j].speed;
    }
    assert.ok(near(F.curveRateAt(c, 0), subs[0].speed, 1e-3), 'rate at 0 = first slice speed');
  });
  test('curve map: no curve = the historical linear map', () => {
    const c = { in: 3, out: 9, speed: 2 };
    assert.ok(near(F.curveSourceAt(c, 1.5), 3, 1e-9));
    assert.equal(F.curveRateAt(c, 1.5), 2);
  });

  /* --- SVG colour parts: exact export gains, PhotoMint kernel --- */
  test('svg parts: neutral adjustments give null (no filter)', () => {
    assert.equal(FL.adjSvgParts({ ...FL.ADJ_DEFAULTS }), null);
    assert.equal(FL.adjSvgParts(null), null);
  });
  test('svg parts: temperature/tint matrix carries the exact export gains', () => {
    const parts = FL.adjSvgParts({ ...FL.ADJ_DEFAULTS, temperature: 60, tint: -30 });
    const g = FL.tempTintGains(60, -30);
    const vals = parts.matrix.split(' ').map(Number);
    assert.equal(vals.length, 20);
    assert.ok(near(vals[0], g.r, 1e-3), 'r gain ' + vals[0] + ' vs ' + g.r);
    assert.ok(near(vals[6], g.g, 1e-3), 'g gain');
    assert.ok(near(vals[12], g.b, 1e-3), 'b gain');
    assert.ok(near(vals[18], 1, 1e-9), 'alpha untouched');
  });
  test('svg parts: sharpen kernel is the PhotoMint 3x3 unsharp kernel', () => {
    const parts = FL.adjSvgParts({ ...FL.ADJ_DEFAULTS, sharpen: 50 });
    const k = parts.kernel.split(' ').map(Number);
    assert.equal(k.length, 9);
    assert.ok(near(k[4], 1 + 4 * 0.5, 1e-3), 'centre 1+4k');
    assert.ok(near(k[1], -0.5, 1e-3) && near(k[3], -0.5, 1e-3), 'edges -k');
    assert.ok(near(k.reduce((a, b) => a + b, 0), 1, 1e-3), 'kernel sums to 1 (no brightness shift)');
  });

  /* --- segment args: flips, reverse, fades --- */
  test('segment: flipH/flipV emit hflip/vflip before the fit', () => {
    const a = F.segmentArgs(seg({ flipH: true, flipV: true }), vid, 's', 'o.mp4', 'p720');
    const vf = a[a.indexOf('-vf') + 1];
    assert.ok(vf.includes('hflip') && vf.includes('vflip'), vf);
    assert.ok(vf.indexOf('hflip') < vf.indexOf('scale='), 'flip before fit: ' + vf);
  });
  test('segment: reverse emits reverse + areverse; fades land on the output timeline', () => {
    const a = F.segmentArgs(seg({ reverse: true, fadeIn: 0.5, fadeOut: 1 }), vid, 's', 'o.mp4', 'p720');
    const vf = a[a.indexOf('-vf') + 1];
    const af = a[a.indexOf('-af') + 1];
    assert.ok(vf.startsWith('reverse'), vf);
    assert.ok(af.startsWith('areverse'), af);
    assert.ok(vf.includes('fade=t=in:st=0:d=0.500'), vf);
    assert.ok(vf.includes('fade=t=out:st=3.000:d=1.000'), vf);
    assert.ok(af.includes('afade=t=in:st=0:d=0.500'), af);
    assert.ok(af.includes('afade=t=out:st=3.000:d=1.000'), af);
  });
  test('segment: fades clamp to half the clip each', () => {
    const a = F.segmentArgs(seg({ fadeIn: 9, fadeOut: 9 }), vid, 's', 'o.mp4', 'p720');
    const vf = a[a.indexOf('-vf') + 1];
    assert.ok(vf.includes('fade=t=in:st=0:d=2.000'), vf);
    assert.ok(vf.includes('fade=t=out:st=2.000:d=2.000'), vf);
  });
  test('segment: extract-clip-audio args trim to the clip span', () => {
    const a = F.extractClipAudioArgs('src', 'out.m4a', { in: 2, out: 7 });
    assert.ok(a.join(' ').includes('-ss 2 -to 7'), a.join(' '));
    assert.ok(a.includes('aac'));
  });

  /* --- final pass: music fades, overlays, loudnorm --- */
  const baseInp = { base: 'joined.mp4', music: [], assName: null, captionPngs: [], textPngs: [] };
  test('final pass: music fades emit afade on the clip timeline', () => {
    const args = F.finalPassArgs({ ...baseInp, music: [{ name: 'm.mp3', in: 0, out: 30, start: 0, volume: 0.8, fadeIn: 1, fadeOut: 2 }] }, 'o.mp4', 20);
    const fc = args[args.indexOf('-filter_complex') + 1];
    assert.ok(fc.includes('afade=t=in:st=0:d=1.000'), fc);
    assert.ok(fc.includes('afade=t=out:st=28.000:d=2.000'), fc);
  });
  test('final pass: image overlay chains scale+opacity+enable window', () => {
    const args = F.finalPassArgs({ ...baseInp, overlays: [{ name: 'logo.png', w: 270, x: 700, y: 40, opacity: 0.5, start: 1, end: 9 }] }, 'o.mp4', 20);
    const fc = args[args.indexOf('-filter_complex') + 1];
    assert.ok(fc.includes('scale=270:-1'), fc);
    assert.ok(fc.includes('colorchannelmixer=aa=0.5'), fc);
    assert.ok(fc.includes("overlay=700:40:enable='between(t,1.000,9.000)'"), fc);
    assert.ok(args.join(' ').includes('-i logo.png'), 'overlay is an input');
  });
  test('final pass: captions chain AFTER overlays (words stay on top)', () => {
    const args = F.finalPassArgs({
      ...baseInp,
      overlays: [{ name: 'logo.png', w: 100, x: 0, y: 0, opacity: 1, start: 0, end: 9 }],
      captionPngs: [{ name: 'cap0.png', y: 1600, start: 0, end: 2 }]
    }, 'o.mp4', 20);
    const fc = args[args.indexOf('-filter_complex') + 1];
    // Caption PNGs are full-frame (position baked into the PNG), so
    // "on top" means the caption step consumes the overlay step's
    // output label as its base.
    assert.ok(fc.includes('[ovout0][2:v]overlay='), fc);
  });
  test('final pass: loudnorm alone still produces a pass; off by default', () => {
    const args = F.finalPassArgs({ ...baseInp, normalize: true }, 'o.mp4', 20);
    assert.ok(args, 'normalize-only pass exists');
    const fc = args[args.indexOf('-filter_complex') + 1];
    assert.ok(fc.includes('loudnorm=I=-14:TP=-1.5:LRA=11'), fc);
    assert.equal(F.finalPassArgs({ ...baseInp }, 'o.mp4', 20), null, 'nothing to do = null, as before');
  });

  /* --- presets: 4:5 and 3:4 are crop-fit shapes --- */
  test('presets: p45/p34 dims + crop fit; p720 stays pad', () => {
    assert.deepEqual(F.presetDims('p45'), { w: 1080, h: 1350 });
    assert.deepEqual(F.presetDims('p34'), { w: 1080, h: 1440 });
    assert.equal(F.presetFit('p45'), 'crop');
    assert.equal(F.presetFit('p720'), 'pad');
    assert.ok(F.fitFilter('p45', { srcW: 1280, srcH: 720 }).includes('crop=1080:1350'));
    assert.ok(F.safeZoneRects('p45').some(r => r.id === 'ui-bottom'), 'feed UI safe zone for 4:5');
  });
}
