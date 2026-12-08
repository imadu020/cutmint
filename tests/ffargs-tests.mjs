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
