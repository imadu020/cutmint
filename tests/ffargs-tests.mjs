/* CutMint ffargs tests — the export argument builders. Run via run-tests.mjs */
import assert from 'node:assert';
import * as F from '../assets/js/ffargs.js';

export default function (test, near) {
  test('ffargs: segment args trim + fit a normal clip', () => {
    const a = F.segmentArgs({ in: 2, out: 7, speed: 1, volume: 1 }, { kind: 'video' }, 'in0.mp4', 'seg0.mp4', 'p720');
    const s = a.join(' ');
    assert.ok(s.includes('-ss 2 -to 7 -i in0.mp4'));
    assert.ok(s.includes('scale=1280:720'));
    assert.ok(s.includes('libx264'));
    assert.ok(a[a.length - 1] === 'seg0.mp4');
  });
  test('ffargs: image clip gets a silent stereo track', () => {
    const a = F.segmentArgs({ in: 0, out: 4, speed: 1 }, { kind: 'image' }, 'in0.jpg', 'seg0.mp4', 'p720');
    const s = a.join(' ');
    assert.ok(s.includes('-loop 1'));
    assert.ok(s.includes('anullsrc'));
    assert.ok(s.includes('-map 0:v') && s.includes('-map 1:a'));
  });
  test('ffargs: speed 2 clip uses setpts + atempo', () => {
    const a = F.segmentArgs({ in: 0, out: 8, speed: 2, volume: 0.5 }, { kind: 'video' }, 'i.mp4', 's.mp4', 'p1080');
    const s = a.join(' ');
    assert.ok(s.includes('setpts=PTS/2'));
    assert.ok(s.includes('atempo=2.000'));
    assert.ok(s.includes('volume=0.5'));
  });
  test('ffargs: shorts preset crops to 9:16', () => {
    assert.ok(F.fitFilter('shorts').includes('crop=1080:1920'));
    assert.ok(F.fitFilter('p720').includes('pad=1280:720'));
  });
  test('ffargs: join without transitions uses concat copy', () => {
    const j = F.joinArgs([{ name: 'a.mp4', len: 5 }, { name: 'b.mp4', len: 7 }], 'join.mp4', 'list.txt');
    assert.equal(j.mode, 'concat');
    assert.ok(near(j.duration, 12, 1e-9));
    assert.ok(j.args.join(' ').includes('-c copy'));
  });
  test('ffargs: join with a crossfade builds xfade at the right offset', () => {
    const j = F.joinArgs([
      { name: 'a.mp4', len: 5, transitionOut: 'fade', transitionDur: 0.5 },
      { name: 'b.mp4', len: 7, transitionOut: 'black', transitionDur: 0.4 },
      { name: 'c.mp4', len: 4 }
    ], 'join.mp4', 'list.txt');
    assert.equal(j.mode, 'xfade');
    const s = j.args.join(' ');
    assert.ok(s.includes('xfade=transition=fade:duration=0.500:offset=4.500'), s);
    assert.ok(s.includes('xfade=transition=fadeblack:duration=0.400:offset=11.100'), s);
    assert.ok(s.includes('acrossfade=d=0.500'));
    assert.ok(near(j.duration, 5 - 0.5 + 7 - 0.4 + 4, 1e-9), 'duration ' + j.duration);
  });
  test('ffargs: final pass mixes ducked music + burns ASS + overlays PNG', () => {
    const a = F.finalPassArgs({
      base: 'join.mp4',
      music: [{ name: 'mus.mp3', in: 0, out: 90, span: 30, start: 0, volume: 0.8, loop: true }],
      assName: 'caps.ass',
      textPngs: [{ name: 't0.png', start: 1, end: 4 }],
      duck: true
    }, 'out.mp4', 30);
    const s = a.join(' ');
    assert.ok(s.includes('-stream_loop -1'));
    assert.ok(s.includes('sidechaincompress'));
    assert.ok(s.includes('subtitles=caps.ass'));
    assert.ok(s.includes("overlay=0:0:enable='between(t,1.000,4.000)'"));
    assert.ok(s.includes('-t 30.000'));
    // input indices: base=0, music=1, png=2
    assert.ok(s.includes('[1:a]atrim=0:30.000'), s);
    assert.ok(s.includes('[2:v]overlay'), s);
  });
  test('ffargs: target-size plan fits 16MB WhatsApp cap math', () => {
    const plan = F.targetSizePlan(16, 60, 'shorts');
    assert.equal(plan.targetMB, 16);
    // 16MB decimal, 94% headroom, 60s -> ~2005 kbps total
    assert.ok(plan.totalKbps > 1900 && plan.totalKbps < 2100, 'total ' + plan.totalKbps);
    assert.equal(plan.audioKbps, 128);
    assert.equal(plan.videoKbps, plan.totalKbps - 128);
    assert.ok(plan.w < 1080 && plan.h < 1920, 'frame shrinks to feed bitrate: ' + plan.w + 'x' + plan.h);
    assert.equal(plan.w % 2, 0); assert.equal(plan.h % 2, 0);
    const a = F.compressArgs('final.mp4', 'compressed.mp4', plan).join(' ');
    assert.ok(a.includes('-b:v ' + plan.videoKbps + 'k'), a);
    assert.ok(a.includes('-maxrate') && a.includes('-bufsize'));
    assert.ok(a.includes('scale=' + plan.w + ':' + plan.h));
    assert.ok(a.endsWith('compressed.mp4'));
  });
  test('ffargs: target-size plan keeps frame when bitrate is plenty, rejects no target', () => {
    const plan = F.targetSizePlan(50, 30, 'p720');
    assert.equal(plan.w, 1280); assert.equal(plan.h, 720);
    assert.equal(F.targetSizePlan(0, 60, 'p720'), null);
    const low = F.targetSizePlan(16, 600, 'p1080');
    assert.ok(low.videoKbps >= 80 && low.audioKbps === 64, JSON.stringify(low));
    assert.ok(low.w >= 160 && low.h >= 160);
  });
  test('ffargs: final pass with nothing to do returns null', () => {
    assert.equal(F.finalPassArgs({ base: 'j.mp4' }, 'o.mp4', 10), null);
  });
  // Helper: every bracketed -map label must be a label the filtergraph
  // actually produces (a trailing [label] of some filter chain in -fc);
  // anything else aborts ffmpeg ("Output with label ... does not exist").
  const assertMapsValid = (a) => {
    const fc = a[a.indexOf('-filter_complex') + 1];
    const produced = new Set();
    for (const chain of fc.split(';')) {
      const m = chain.match(/\[([^\]]+)\]\s*$/);
      if (m) produced.add(m[1]);
    }
    for (let i = 0; i < a.length; i++) {
      if (a[i] !== '-map') continue;
      const v = a[i + 1];
      if (v.startsWith('[')) assert.ok(produced.has(v.slice(1, -1)), `-map ${v} is not produced by the filtergraph: ${fc}`);
      else assert.ok(/^\d+:[va]$/.test(v), `-map ${v} is not a valid stream specifier`);
    }
    return produced;
  };
  test('ffargs: final pass no-music + caption PNGs maps source audio as 0:a (no phantom label)', () => {
    const a = F.finalPassArgs({
      base: 'join.mp4',
      captionPngs: [{ name: 'cap0.png', start: 0, end: 2 }],
      duck: true
    }, 'out.mp4', 10);
    assertMapsValid(a);
    const s = a.join(' ');
    assert.ok(s.includes('-map [ov0] -map 0:a'), s);
    assert.ok(!s.includes('-map [0:a]') && !s.includes('-map [0:v]'), s);
  });
  test('ffargs: final pass no-music + text overlay only maps source audio as 0:a', () => {
    const a = F.finalPassArgs({
      base: 'join.mp4',
      textPngs: [{ name: 't0.png', start: 1, end: 4 }]
    }, 'out.mp4', 10);
    assertMapsValid(a);
    assert.ok(a.join(' ').includes('-map [ov0] -map 0:a'), a.join(' '));
  });
  test('ffargs: final pass no-music + ASS maps source audio as 0:a, video from [vburn]', () => {
    const a = F.finalPassArgs({ base: 'join.mp4', assName: 'caps.ass' }, 'out.mp4', 10);
    assertMapsValid(a);
    assert.ok(a.join(' ').includes('-map [vburn] -map 0:a'), a.join(' '));
  });
  test('ffargs: final pass music-only maps source video as 0:v, audio from [aout]', () => {
    const a = F.finalPassArgs({
      base: 'join.mp4',
      music: [{ name: 'mus.mp3', in: 0, out: 30, span: 30, start: 0, volume: 1 }],
      duck: false
    }, 'out.mp4', 30);
    assertMapsValid(a);
    const s = a.join(' ');
    assert.ok(s.includes('-map 0:v -map [aout]'), s);
    assert.ok(!s.includes('-map [0:v]'), s);
  });
  /* ---------- engine upgrades (Worker B) ---------- */
  const baseClip = { in: 2, out: 7, speed: 1, volume: 1 };
  const baseArgs = () => F.segmentArgs({ ...baseClip }, { kind: 'video' }, 'in0.mp4', 'seg0.mp4', 'p720');
  test('ffargs: neutral/absent adj is BYTE-IDENTICAL to pre-upgrade args', () => {
    assert.deepEqual(F.segmentArgs({ ...baseClip, adj: { brightness: 100, contrast: 100, saturation: 100, hue: 0, exposure: 0, temperature: 0, tint: 0, blur: 0, sharpen: 0 } }, { kind: 'video' }, 'in0.mp4', 'seg0.mp4', 'p720'), baseArgs());
    assert.deepEqual(F.segmentArgs({ ...baseClip, focusX: 0.5, focusY: 0.5, zoom: 1 }, { kind: 'video' }, 'in0.mp4', 'seg0.mp4', 'shorts'),
      F.segmentArgs({ ...baseClip }, { kind: 'video' }, 'in0.mp4', 'seg0.mp4', 'shorts'));
  });
  test('ffargs: adj chain is applied inside the segment, before fit', () => {
    const a = F.segmentArgs({ ...baseClip, adj: { saturation: 0, contrast: 120 } }, { kind: 'video' }, 'i.mp4', 's.mp4', 'p720');
    const vf = a[a.indexOf('-vf') + 1];
    assert.ok(vf.includes('eq=contrast=1.2:saturation=0'), vf);
    assert.ok(vf.indexOf('eq=') < vf.indexOf('scale='), 'adj before fit: ' + vf);
  });
  test('ffargs: speed curves expand to >=8 slices, duration = constant-speed equivalent within 1 frame @30fps', () => {
    for (const name of ['montage', 'hero', 'bullet', 'jumpcut', 'flashin', 'flashout']) {
      const clip = { in: 1, out: 11, speed: 1.25, speedCurve: name };
      const subs = F.expandSpeedCurve(clip);
      assert.ok(subs.length >= 8, name + ' slices ' + subs.length);
      assert.ok(near(F.expandedDuration(clip), 10 / 1.25, 1 / 30), name + ' dur ' + F.expandedDuration(clip));
      // slices tile the source span exactly, in order
      assert.ok(near(subs[0].in, 1, 1e-9) && near(subs[subs.length - 1].out, 11, 1e-9));
      for (let i = 1; i < subs.length; i++) assert.ok(near(subs[i].in, subs[i - 1].out, 1e-9), name + ' tiling');
      // every sub-segment renders through the normal segment builder
      for (const s of subs) assert.ok(F.segmentArgs(s, { kind: 'video' }, 'i.mp4', 'x.mp4', 'p720').includes('-vf'));
    }
    const custom = { in: 0, out: 6, speed: 1, speedCurve: 'custom', curvePoints: [{ t: 0, speed: 0.5 }, { t: 0.5, speed: 2 }, { t: 1, speed: 0.5 }] };
    assert.ok(near(F.expandedDuration(custom), 6, 1 / 30), 'custom dur ' + F.expandedDuration(custom));
    assert.deepEqual(F.expandSpeedCurve({ in: 0, out: 5, speed: 2 }), [{ in: 0, out: 5, speed: 2 }], 'no curve = identity');
  });
  test('ffargs: curve shapes differ (hero ends slow, flashin starts fast)', () => {
    const hero = F.expandSpeedCurve({ in: 0, out: 10, speed: 1, speedCurve: 'hero' });
    assert.ok(hero[hero.length - 1].speed < hero[0].speed, 'hero slows down');
    const fi = F.expandSpeedCurve({ in: 0, out: 10, speed: 1, speedCurve: 'flashin' });
    assert.ok(fi[0].speed > fi[fi.length - 1].speed, 'flashin starts fast');
    assert.ok(near(F.curveFactorAt({ speedCurve: 'custom', curvePoints: [{ t: 0, speed: 1 }, { t: 1, speed: 3 }] }, 0.5), 2, 1e-9));
  });
  test('ffargs: blur canvas builds a split/gblur/overlay graph; colour pads; black is historical', () => {
    const blur = F.fitFilter('p720', { canvasBg: 'blur', srcW: 360, srcH: 640 });
    assert.ok(blur.includes('split=2') && blur.includes('gblur=sigma=40') && blur.includes('overlay=(W-w)/2:(H-h)/2'), blur);
    // no letterbox (same aspect) → blur skipped, historical pad
    assert.equal(F.fitFilter('p720', { canvasBg: 'blur', srcW: 1280, srcH: 720 }), F.fitFilter('p720'));
    const col = F.fitFilter('p720', { canvasBg: 'color', canvasColor: '#FF8800', srcW: 360, srcH: 640 });
    assert.ok(col.includes('color=0xFF8800'), col);
    const viaSeg = F.segmentArgs({ ...baseClip }, { kind: 'video', w: 360, h: 640 }, 'i.mp4', 's.mp4', 'p720', { canvasBg: 'blur' });
    assert.ok(viaSeg.join(' ').includes('gblur=sigma=40'));
    const m = F.canvasFitMath(360, 640, 'p720');
    assert.ok(m.letterboxed && near(m.fg.w, 0.31640625, 1e-6) && near(m.fg.x, (1 - 0.31640625) / 2, 1e-6), JSON.stringify(m));
  });
  test('ffargs: focus crop window maths (even, clamped, zoom divides)', () => {
    const c = F.focusCropWindow(1920, 1080, 1080, 1920, 0.5, 0.5, 1);
    assert.ok(c.w === 606 && c.h === 1080 && c.x === 656 && c.y === 0, JSON.stringify(c));
    const left = F.focusCropWindow(1920, 1080, 1080, 1920, 0, 0.5, 1);
    assert.equal(left.x, 0);
    const right = F.focusCropWindow(1920, 1080, 1080, 1920, 1, 0.5, 1);
    assert.equal(right.x, 1920 - right.w);
    const z = F.focusCropWindow(1920, 1080, 1080, 1920, 0.5, 0.5, 2);
    assert.ok(z.w === 302 && z.h === 540, JSON.stringify(z));
    const vf = F.fitFilter('shorts', { focusX: 0, focusY: 0.5, zoom: 1 });
    assert.ok(vf.includes("crop=1080:1920:'(iw-1080)*0':'(ih-1920)*0.5'"), vf);
    assert.ok(F.fitFilter('shorts', { zoom: 2 }).includes("crop=w='iw/2'"), 'zoom crop stage');
  });
  test('ffargs: text anim — fade loops the PNG + fades alpha; slides move overlay y; window unchanged', () => {
    const a = F.finalPassArgs({ base: 'j.mp4', textPngs: [{ name: 't0.png', start: 1, end: 4, anim: { type: 'fade', dur: 0.5 } }] }, 'o.mp4', 10);
    const s = a.join(' ');
    assert.ok(s.includes('-loop 1 -t 10.000 -i t0.png'), s);
    assert.ok(s.includes('fade=t=in:st=1.000:d=0.500:alpha=1'), s);
    assert.ok(s.includes('fade=t=out:st=3.500:d=0.500:alpha=1'), s);
    assert.ok(s.includes("enable='between(t,1.000,4.000)'"), s);
    assertMapsValid(a);
    const sl = F.finalPassArgs({ base: 'j.mp4', textPngs: [{ name: 't0.png', start: 1, end: 4, anim: { type: 'slide-up', dur: 0.4 } }] }, 'o.mp4', 10);
    assert.ok(sl.join(' ').includes("overlay=0:'H*max(0"), sl.join(' '));
    assert.ok(sl.join(' ').includes("enable='between(t,1.000,4.000)'"));
    assertMapsValid(sl);
    const zm = F.finalPassArgs({ base: 'j.mp4', textPngs: [{ name: 't0.png', start: 1, end: 4, anim: { type: 'zoom-in', dur: 0.4 } }] }, 'o.mp4', 10);
    assert.ok(zm.join(' ').includes('eval=frame') && zm.join(' ').includes('overlay=(W-w)/2:(H-h)/2'), zm.join(' '));
    assertMapsValid(zm);
    // no anim → historical args (modulo +faststart)
    const plain = F.finalPassArgs({ base: 'j.mp4', textPngs: [{ name: 't0.png', start: 1, end: 4 }] }, 'o.mp4', 10);
    assert.ok(!plain.join(' ').includes('-loop'), 'plain overlay must not loop its PNG');
  });
  test('ffargs: +faststart on final pass and joins', () => {
    const fp = F.finalPassArgs({ base: 'j.mp4', captionPngs: [{ name: 'c.png', start: 0, end: 2 }] }, 'o.mp4', 10);
    assert.ok(fp.join(' ').includes('-movflags +faststart'));
    const j = F.joinArgs([{ name: 'a.mp4', len: 5 }, { name: 'b.mp4', len: 7 }], 'join.mp4', 'list.txt');
    assert.ok(j.args.join(' ').includes('+faststart'));
    const jx = F.joinArgs([{ name: 'a.mp4', len: 5, transitionOut: 'fade', transitionDur: 0.5 }, { name: 'b.mp4', len: 7 }], 'join.mp4', 'list.txt');
    assert.ok(jx.args.join(' ').includes('+faststart'));
  });
  test('ffargs: final pass music + captions maps only filter-produced labels', () => {
    const a = F.finalPassArgs({
      base: 'join.mp4',
      music: [{ name: 'mus.mp3', in: 0, out: 30, span: 30, start: 0, volume: 1 }],
      captionPngs: [{ name: 'cap0.png', start: 0, end: 2 }],
      duck: true
    }, 'out.mp4', 30);
    assertMapsValid(a);
    assert.ok(a.join(' ').includes('-map [ov0] -map [aout]'), a.join(' '));
  });
}
