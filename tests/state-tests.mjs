/* CutMint state tests (9 Dec) — undo/redo history and overlay
   normalisation in assets/js/state.js. Run via run-tests.mjs
   (awaited like the Wave B suite, because the burst-commit path is
   timer-based). localStorage is stubbed before the module loads. */
import assert from 'node:assert';

const mem = new Map();
globalThis.localStorage = {
  getItem: (k) => (mem.has(k) ? mem.get(k) : null),
  setItem: (k, v) => mem.set(k, String(v)),
  removeItem: (k) => mem.delete(k)
};
const ST = await import('../assets/js/state.js');

const sleep = (ms) => new Promise(r => setTimeout(r, ms));

export default async function (test, near) {
  test('state: normalizeOverlay clamps geometry and orders times', () => {
    const o = ST.normalizeOverlay({ start: -2, end: 1, x: 4, y: -1, scale: 9, opacity: 3 });
    assert.equal(o.start, 0);
    assert.ok(o.end >= o.start + 0.3);
    assert.equal(o.x, 1); assert.equal(o.y, 0);
    assert.equal(o.scale, 1); assert.equal(o.opacity, 1);
  });
  test('state: snapshot round-trips overlays', () => {
    ST.S.overlays = [{ id: 'o1', mediaId: 'm1', start: 1, end: 6, x: 0.5, y: 0.5, scale: 0.3, opacity: 0.8 }];
    const snap = ST.snapshot();
    assert.equal(snap.overlays.length, 1);
    assert.equal(snap.overlays[0].id, 'o1');
    ST.S.overlays = [];
  });

  /* Burst-commit path: an edit, a settle wait, then undo/redo. */
  ST.S.clips = [];
  ST.historyInit();
  ST.S.clips = [{ id: 'c1', mediaId: 'm1', in: 0, out: 4, speed: 1 }];
  ST.changed();
  await sleep(700);
  test('state: undo restores the pre-edit state, redo reapplies it', () => {
    assert.equal(ST.canUndo(), true, 'one undo step recorded');
    assert.equal(ST.undo(), true);
    assert.equal(ST.S.clips.length, 0, 'edit undone');
    assert.equal(ST.canRedo(), true);
    assert.equal(ST.redo(), true);
    assert.equal(ST.S.clips.length, 1, 'edit redone');
  });
  ST.S.clips = [];
  ST.historyReset();

  test('state: undo with an uncommitted burst still works (flush)', () => {
    ST.S.texts = [];
    ST.historyInit();
    ST.S.texts = [{ id: 'x1', start: 0, end: 2, text: 'hi' }];
    ST.changed();
    // No settle wait: the burst has not committed yet, undo flushes it.
    assert.equal(ST.undo(), true);
    assert.equal(ST.S.texts.length, 0);
    ST.S.texts = [];
    ST.historyReset();
  });
}
