/* CutMint beat grid — pure logic, no DOM.
   The user sets a tempo (type a BPM or tap it in with the tap-tempo
   button) and, ONLY when the grid is switched on, cut points snap to the
   nearest beat and the grid is drawn on the timeline. The grid is OFF by
   default — nothing snaps and nothing is drawn until the user enables it. */

import { round3 } from './core.js';

export const MIN_BPM = 30;
export const MAX_BPM = 300;

export function validBpm(bpm) {
  return Number.isFinite(bpm) && bpm >= MIN_BPM && bpm <= MAX_BPM;
}

/* Seconds between beats at a tempo. 0 when the tempo is unusable. */
export function beatInterval(bpm) {
  return validBpm(bpm) ? 60 / bpm : 0;
}

/* Beat times from `offset` up to `duration` (inclusive of a beat landing
   exactly on the end). Empty when the tempo is unusable. */
export function gridBeats(bpm, offset = 0, duration = 0) {
  const step = beatInterval(bpm);
  if (!step || duration < 0) return [];
  const beats = [];
  const start = Number.isFinite(offset) && offset > 0 ? offset % step : 0;
  for (let t = start; t <= duration + 1e-9; t += step) beats.push(round3(t));
  return beats;
}

/* Nearest beat time to t on the grid defined by bpm + offset. */
export function snapToGrid(t, bpm, offset = 0) {
  const step = beatInterval(bpm);
  if (!step) return t;
  const off = Number.isFinite(offset) ? offset : 0;
  const k = Math.round((t - off) / step);
  return round3(off + k * step);
}

/* Snap only when the grid is enabled — the single rule every cut-point
   edit goes through, so "off" honestly means nothing moves. */
export function snapCut(t, beat) {
  if (!beat || !beat.enabled || !validBpm(beat.bpm)) return t;
  return snapToGrid(t, beat.bpm, beat.offset || 0);
}

/* BPM from tap-tempo timestamps (ms, e.g. performance.now()).
   Needs at least 2 taps; intervals outside 200ms..2000ms (i.e. outside
   30..300 BPM) are ignored as stray taps or long pauses. Averages the
   last 8 usable intervals. Returns null when no tempo can be read. */
export function bpmFromTaps(taps) {
  if (!Array.isArray(taps) || taps.length < 2) return null;
  const intervals = [];
  for (let i = 1; i < taps.length; i++) {
    const d = taps[i] - taps[i - 1];
    if (d >= 200 && d <= 2000) intervals.push(d);
  }
  if (!intervals.length) return null;
  const recent = intervals.slice(-8);
  const avg = recent.reduce((a, b) => a + b, 0) / recent.length;
  const bpm = 60000 / avg;
  return validBpm(bpm) ? Math.round(bpm * 10) / 10 : null;
}
