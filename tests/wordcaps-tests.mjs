/* CutMint Wave-C tests — karaoke word captions (captions.js), text
   styles (textstyles.js), voiceover recorder (voiceover.js).
   Dual-mode: register(test, near) for run-tests.mjs, or standalone:
     node tests/wordcaps-tests.mjs
   The drawing tests inject stub canvases — they prove the layout/draw
   code runs and paints the right words in the right colours; real-pixel
   proof lives in tools/karaoke-proof.mjs (headless Chromium + ffmpeg). */
import assert from 'node:assert';
import * as CAP from '../assets/js/captions.js';
import * as TS from '../assets/js/textstyles.js';
import * as VO from '../assets/js/voiceover.js';
import * as C from '../assets/js/core.js';

const near = (a, b, tol) => Math.abs(a - b) <= tol;

/* ---- stub canvas: records draw calls, measures text at 0.5em/char ---- */
function stubCanvas() {
  const calls = [];
  const ctx = {
    calls, font: '', fillStyle: '', strokeStyle: '', lineWidth: 0, globalAlpha: 1,
    shadowColor: '', shadowBlur: 0, shadowOffsetY: 0, textAlign: '', textBaseline: '', lineJoin: '',
    measureText: (t) => ({ width: String(t).length * 10 }),
    beginPath() {}, roundRect() {}, fill() {}, save() {}, restore() {},
    fillText(text, x, y) { calls.push({ op: 'fillText', text, x, y, fillStyle: this.fillStyle }); },
    strokeText(text, x, y) { calls.push({ op: 'strokeText', text, x, y, strokeStyle: this.strokeStyle, lineWidth: this.lineWidth }); }
  };
  return {
    width: 0, height: 0,
    getContext: () => ctx,
    toBlob(cb) { cb(new Blob(['png-stub'], { type: 'image/png' })); },
    _ctx: ctx
  };
}

export default function register(test) {
  /* ---------- chunkScript ---------- */
  test('wordcaps: chunkScript caps chunks at 5 words / 40 chars, splits sentences', () => {
    const chunks = CAP.chunkScript('One two three four five six seven. A completely different and much longer sentence follows here now!');
    for (const ch of chunks) {
      assert.ok(ch.length <= 5, 'chunk ≤5 words: ' + ch.join(' '));
      assert.ok(ch.join(' ').length <= 40, 'chunk ≤40 chars: ' + ch.join(' '));
    }
    assert.equal(chunks[0].join(' '), 'One two three four five');
    assert.ok(chunks.flat().includes('seven.'));
  });
  test('wordcaps: chunkScript respects line breaks', () => {
    const chunks = CAP.chunkScript('First line here\nSecond line follows');
    assert.equal(chunks.length, 2);
    assert.equal(chunks[1][0], 'Second');
  });

  /* ---------- buildCaptions word timing ---------- */
  test('wordcaps: buildCaptions times words contiguously across the window, last end pinned', () => {
    const { chunks, events } = CAP.buildCaptions('Hello brave new world', 2, 6);
    assert.equal(chunks.length, 1);
    const ws = chunks[0].words;
    assert.equal(ws.length, 4);
    assert.ok(near(ws[0].start, 2, 1e-6));
    for (let i = 1; i < ws.length; i++) assert.ok(near(ws[i].start, ws[i - 1].end, 0.002), 'contiguous at ' + i);
    assert.ok(near(chunks[0].end, 6, 1e-6), 'chunk end pinned to window end');
    assert.ok(near(events[events.length - 1].end, 6, 1e-6), 'last event end pinned');
    assert.equal(events.length, 4);
    assert.deepEqual(events.map(e => e.wordIndex), [0, 1, 2, 3]);
  });
  test('wordcaps: word durations are weighted by character length (longer word = longer slot)', () => {
    const { chunks } = CAP.buildCaptions('a extraordinarily', 0, 10);
    const [w0, w1] = chunks[0].words;
    assert.ok((w1.end - w1.start) > (w0.end - w0.start) * 5, 'long word gets the long slot');
  });
  test('wordcaps: buildCaptionsFromPhrases keeps each phrase inside its own window', () => {
    const { chunks, events } = CAP.buildCaptionsFromPhrases([
      { text: 'first phrase words', start: 1, end: 3 },
      { text: 'second one', start: 5, end: 6.5 },
      { text: '   ', start: 7, end: 8 },
      { text: 'backwards', start: 9, end: 8 }
    ]);
    assert.equal(chunks.length, 2, 'empty/backwards phrases skipped');
    assert.ok(chunks[0].start >= 1 && chunks[0].end <= 3.001);
    assert.ok(chunks[1].start >= 5 && chunks[1].end <= 6.501);
    assert.equal(events[events.length - 1].chunk, 1, 'event chunk indices offset per phrase');
  });

  /* ---------- Captions.buildFromScript ---------- */
  test('wordcaps: buildFromScript returns cues WITH word timings spanning the given window', () => {
    const cues = CAP.Captions.buildFromScript('The quick brown fox jumps over the lazy dog again', { start: 1, end: 5 });
    assert.ok(cues.length >= 2, 'script chunked into multiple cues');
    for (const cue of cues) {
      assert.ok(Array.isArray(cue.words) && cue.words.length >= 1, 'cue carries words[]');
      assert.equal(cue.words.map(w => w.w).join(' '), cue.text, 'words reassemble to cue text');
      assert.ok(cue.words[0].start >= cue.start - 0.002 && cue.words[cue.words.length - 1].end <= cue.end + 0.002);
    }
    assert.ok(near(cues[0].start, 1, 1e-6) && near(cues[cues.length - 1].end, 5, 1e-6), 'window honoured');
    assert.ok(!('id' in cues[0]), 'no id minted — caller adds uid like other sources');
  });
  test('wordcaps: buildFromScript estimates the window at 2.6 wps when none is given', () => {
    const text = Array.from({ length: 26 }, (_, i) => 'word' + i).join(' ');
    const cues = CAP.Captions.buildFromScript(text, {});
    const total = cues[cues.length - 1].end - cues[0].start;
    assert.ok(near(total, 10, 0.05), '26 words / 2.6 wps ≈ 10s, got ' + total);
  });

  /* ---------- frame plan + regression ---------- */
  test('wordcaps: framePlan expands a word cue to one frame per word with the word windows', () => {
    const cue = { start: 0, end: 2, text: 'hi there', words: [{ w: 'hi', start: 0, end: 0.8 }, { w: 'there', start: 0.8, end: 2 }] };
    const { frames, truncated } = CAP.captionFramePlan([cue]);
    assert.equal(frames.length, 2);
    assert.deepEqual(frames.map(f => [f.start, f.end, f.activeWordIndex, f.plain]), [[0, 0.8, 0, false], [0.8, 2, 1, false]]);
    assert.equal(truncated, false);
  });
  test('wordcaps: REGRESSION — wordless cues plan exactly one plain frame over the cue window (byte-identical path)', () => {
    const srt = C.parseSrt('1\n00:00:01,000 --> 00:00:03,500\nHello world\n\n2\n00:01:00,250 --> 00:01:02,000\nSecond line\n');
    const { frames } = CAP.captionFramePlan(srt);
    assert.equal(frames.length, 2, 'one frame per SRT cue, no expansion');
    frames.forEach((f, i) => {
      assert.equal(f.plain, true);
      assert.equal(f.activeWordIndex, -1);
      assert.ok(near(f.start, srt[i].start, 1e-9) && near(f.end, srt[i].end, 1e-9), 'frame window == cue window');
    });
  });
  test('wordcaps: framePlan caps word frames at 240 and reports truncation honestly', () => {
    const words = Array.from({ length: 300 }, (_, i) => ({ w: 'w' + i, start: i * 0.1, end: i * 0.1 + 0.1 }));
    const { frames, truncated, wordFrames } = CAP.captionFramePlan([{ start: 0, end: 30, text: 'x', words }]);
    assert.equal(wordFrames, CAP.MAX_KARAOKE_FRAMES);
    assert.equal(frames.length, 240);
    assert.equal(truncated, true);
  });
  test('wordcaps: activeWordIndexAt finds the spoken word', () => {
    const cue = { words: [{ w: 'a', start: 0, end: 1 }, { w: 'b', start: 1, end: 2.5 }] };
    assert.equal(CAP.activeWordIndexAt(cue, 0.5), 0);
    assert.equal(CAP.activeWordIndexAt(cue, 2), 1);
    assert.equal(CAP.activeWordIndexAt(cue, 9), -1);
    assert.equal(CAP.activeWordIndexAt({ text: 'plain' }, 0.5), -1);
  });

  /* ---------- karaoke layout + PNG ---------- */
  const style = { size: 46, color: '#FFFFFF', bg: true, position: 'bottom', bold: true, highlight: true, highlightColor: '#A78BFA' };
  const kCue = { start: 0, end: 2, text: 'hello brave world', words: [{ w: 'hello', start: 0, end: 0.7 }, { w: 'brave', start: 0.7, end: 1.3 }, { w: 'world', start: 1.3, end: 2 }] };
  test('wordcaps: layout paints ONLY the active word in the highlight colour', () => {
    const lay = CAP.layoutWordCaption(kCue, 1, style, 1280, 720, t => t.length * 20);
    const parts = lay.lines.flatMap(l => l.parts);
    assert.deepEqual(parts.map(p => p.text), ['hello', 'brave', 'world']);
    assert.equal(parts[1].color, '#A78BFA');
    assert.equal(parts[0].color, '#FFFFFF');
    assert.equal(parts[2].color, '#FFFFFF');
    assert.ok(lay.box && lay.box.fill === 'rgba(0,0,0,0.62)', 'bg box matches plain-caption renderer');
    for (let i = 1; i < parts.length; i++) assert.ok(parts[i].x > parts[i - 1].x, 'words advance left→right');
  });
  test('wordcaps: layout with highlight off (clean-top preset) paints every word in the base colour', () => {
    const lay = CAP.layoutWordCaption(kCue, 1, { ...style, highlight: false }, 1280, 720, t => t.length * 20);
    assert.ok(lay.lines.flatMap(l => l.parts).every(p => p.color === '#FFFFFF'));
  });
  test('wordcaps: karaoke presets — 4 ClipMint presets mapped to capStyle terms', () => {
    assert.equal(CAP.KARAOKE_PRESETS.length, 4);
    assert.deepEqual(CAP.KARAOKE_PRESETS.map(p => p.id), ['bold-bottom', 'karaoke', 'clean-top', 'big-centre']);
    const s = CAP.karaokePresetStyle('karaoke');
    assert.equal(s.size, 56); assert.equal(s.position, 'bottom'); assert.equal(s.highlightColor, '#A78BFA');
    assert.equal(CAP.karaokePresetStyle('clean-top').highlight, false);
    assert.equal(CAP.getKaraokePreset('nope').id, 'bold-bottom', 'unknown id falls back to default preset');
  });
  test('wordcaps: drawWordCaptionPng renders a PNG without error (stub canvas)', async () => {
    const prevDoc = globalThis.document;
    globalThis.document = { createElement: () => stubCanvas() };
    try {
      const bytes = await CAP.drawWordCaptionPng(kCue, 0, style, 320, 180);
      assert.ok(bytes instanceof Uint8Array && bytes.length > 0);
    } finally {
      if (prevDoc === undefined) delete globalThis.document; else globalThis.document = prevDoc;
    }
  });

  /* ---------- text styles ---------- */
  test('textstyles: library has ≥10 uniquely-named complete styles', () => {
    assert.ok(TS.TEXT_STYLES.length >= 10, 'got ' + TS.TEXT_STYLES.length);
    const ids = new Set(TS.TEXT_STYLES.map(s => s.id));
    assert.equal(ids.size, TS.TEXT_STYLES.length, 'ids unique');
    for (const s of TS.TEXT_STYLES) {
      for (const f of ['name', 'fontWeight', 'size', 'color', 'strokeColor', 'strokeWidth', 'bg', 'bgColor', 'pos', 'anim']) {
        assert.ok(f in s, s.id + ' missing field ' + f);
      }
      assert.ok(['none', 'fade', 'slide', 'pop', 'typewriter'].includes(s.anim), s.id + ' anim is a known hint');
    }
  });
  test('textstyles: applyStyle applies every style fully and never mutates the input', () => {
    for (const s of TS.TEXT_STYLES) {
      const src = { id: 'x1', start: 0, end: 3, text: 'Hello' };
      const out = TS.applyStyle(src, s.id);
      assert.equal(out.styleId, s.id);
      assert.equal(out.size, s.size); assert.equal(out.color, s.color);
      assert.equal(out.fontWeight, s.fontWeight); assert.equal(out.anim, s.anim);
      assert.equal(out.strokeWidth, s.strokeWidth); assert.equal(out.bg, s.bg);
      assert.equal(out.pos, s.pos, 'position default applied when item has none');
      assert.equal(out.text, 'Hello', 'text preserved');
      assert.ok(!('styleId' in src), 'input not mutated');
    }
  });
  test('textstyles: applyStyle keeps an explicitly placed item position; unknown style is a no-op copy', () => {
    const out = TS.applyStyle({ text: 'T', pos: 'middle' }, 'bold-pop');
    assert.equal(out.pos, 'middle');
    const unk = TS.applyStyle({ text: 'T', size: 44 }, 'does-not-exist');
    assert.equal(unk.size, 44); assert.ok(!('styleId' in unk));
  });
  test('textstyles: every style renders a PNG without error (stub canvas)', async () => {
    for (const s of TS.TEXT_STYLES) {
      const item = TS.applyStyle({ text: 'Styled words here', start: 0, end: 3 }, s.id);
      const bytes = await TS.drawStyledTextPng(item, 320, 180, () => stubCanvas());
      assert.ok(bytes instanceof Uint8Array && bytes.length > 0, s.id + ' produced bytes');
    }
  });
  test('textstyles: styled layout honours stroke + background box fields', () => {
    const outline = TS.applyStyle({ text: 'Hi' }, 'outline');
    const lay = TS.layoutStyledText(outline, 1280, 720, t => t.length * 20);
    assert.ok(lay.stroke && lay.stroke.width > 0, 'outline style carries a stroke');
    assert.equal(lay.box, null, 'outline has no box');
    const boxLay = TS.layoutStyledText(TS.applyStyle({ text: 'Hi' }, 'caption-box'), 1280, 720, t => t.length * 20);
    assert.ok(boxLay.box && boxLay.box.fill === '#000000', 'caption-box carries its box');
    const hlLay = TS.layoutStyledText(TS.applyStyle({ text: 'Hi' }, 'highlight'), 1280, 720, t => t.length * 20);
    assert.equal(hlLay.box.fill, '#FFD60A', 'highlight style box is the marker colour');
    assert.equal(hlLay.fill, '#111111');
  });

  /* ---------- voiceover ---------- */
  function stubMic({ deny = false } = {}) {
    // Node exposes `navigator` as a getter-only global — defineProperty it.
    const prevNav = Object.getOwnPropertyDescriptor(globalThis, 'navigator');
    const prevMR = Object.getOwnPropertyDescriptor(globalThis, 'MediaRecorder');
    const set = (k, v) => Object.defineProperty(globalThis, k, { value: v, configurable: true, writable: true });
    const track = { stopped: false, stop() { this.stopped = true; } };
    set('navigator', { mediaDevices: { getUserMedia: async () => {
      if (deny) { const e = new Error('denied'); e.name = 'NotAllowedError'; throw e; }
      return { getTracks: () => [track] };
    } } });
    set('MediaRecorder', class {
      constructor() { this.mimeType = 'audio/webm'; this.ondataavailable = null; this.onstop = null; }
      start() { if (this.ondataavailable) this.ondataavailable({ data: new Blob(['chunk']) }); }
      stop() { if (this.onstop) this.onstop(); }
    });
    return { track, restore() {
      if (prevNav) Object.defineProperty(globalThis, 'navigator', prevNav); else delete globalThis.navigator;
      if (prevMR) Object.defineProperty(globalThis, 'MediaRecorder', prevMR); else delete globalThis.MediaRecorder;
    } };
  }
  test('voiceover: record → stop returns {blob, duration, mimeType} and walks the state machine', async () => {
    const mic = stubMic();
    try {
      const states = [];
      const rec = new VO.VoiceoverRecorder();
      rec.onStateChange = (s) => states.push(s);
      assert.equal(rec.state, 'idle');
      await rec.start();
      assert.equal(rec.state, 'recording');
      const take = await rec.stop();
      assert.ok(take.blob instanceof Blob && take.blob.size > 0);
      assert.equal(take.mimeType, 'audio/webm');
      assert.ok(typeof take.duration === 'number' && take.duration >= 0);
      assert.equal(rec.state, 'idle');
      assert.deepEqual(states, ['requesting', 'recording', 'stopping', 'idle']);
      assert.ok(mic.track.stopped, 'mic tracks stopped after stop()');
    } finally { mic.restore(); }
  });
  test('voiceover: permission denial is reported honestly (code denied, state error)', async () => {
    const mic = stubMic({ deny: true });
    try {
      const rec = new VO.VoiceoverRecorder();
      await assert.rejects(() => rec.start(), (e) => e instanceof VO.VoiceoverError && e.code === 'denied' && /permission was denied/i.test(e.message));
      assert.equal(rec.state, 'error');
      assert.equal(rec.lastError.code, 'denied');
    } finally { mic.restore(); }
  });
  test('voiceover: Voiceover.record() namespace + makeVoiceoverFile produces a bin-ready audio File', async () => {
    const mic = stubMic();
    try {
      const session = await VO.Voiceover.record();
      assert.equal(VO.Voiceover.state, 'recording');
      const take = await session.stop();
      const f = VO.makeVoiceoverFile(take);
      assert.equal(f.name, 'voiceover.webm');
      assert.ok(f.type.startsWith('audio/'), 'bin kindOf() will read it as audio: ' + f.type);
      assert.equal(VO.Voiceover.state, 'idle');
    } finally { mic.restore(); }
  });
  test('voiceover: double start is refused while recording', async () => {
    const mic = stubMic();
    try {
      const rec = new VO.VoiceoverRecorder();
      await rec.start();
      await assert.rejects(() => rec.start(), (e) => e.code === 'busy');
      rec.cancel();
      assert.equal(rec.state, 'idle');
    } finally { mic.restore(); }
  });
}

/* Standalone runner (run-tests.mjs imports register() instead). */
const isMain = process.argv[1] && import.meta.url === new URL('file://' + process.argv[1]).href;
if (isMain) {
  let pass = 0, fail = 0;
  const pending = [];
  const test = (name, fn) => {
    pending.push(Promise.resolve().then(fn).then(
      () => { pass++; console.log('  ok  ' + name); },
      (e) => { fail++; console.log('FAIL  ' + name + ' — ' + e.message); }
    ));
  };
  register(test);
  await Promise.all(pending);
  console.log(`\n${pass} passed, ${fail} failed`);
  process.exit(fail ? 1 : 0);
}
