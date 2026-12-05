/* CutMint end-to-end export proof (Node + system ffmpeg/ffprobe).
 *
 * The browser passes argument arrays built by assets/js/ffargs.js to
 * FFmpeg.wasm. This proof builds the SAME arrays and executes them with the
 * system ffmpeg binary, on generated media with known loud/silent/moving
 * regions, then verifies the rendered MP4 with ffprobe. It also exercises
 * the real analysis chain (loudness → silence → beats → segment scoring →
 * edit selection) on the generated files, decoding audio/motion the same
 * way the browser does (WAV decode + tiny-frame diffs).
 *
 * Run: node tools/export-proof.mjs   (needs ffmpeg + ffprobe on PATH)
 */
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import * as C from '../assets/js/core.js';
import * as F from '../assets/js/ffargs.js';

const W = '/tmp/cutmint-proof';
fs.rmSync(W, { recursive: true, force: true });
fs.mkdirSync(W, { recursive: true });
const run = (bin, args) => execFileSync(bin, args, { cwd: W, stdio: ['ignore', 'pipe', 'pipe'] });
const ff = (args) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; };

/* ---------- 1. Generate test media ---------- */
// clipA: moving test pattern; audio loud 0-2s, silent 2-5s, loud 5-8s
ff(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=8',
    '-f', 'lavfi', '-i', "aevalsrc='0.5*sin(2*PI*220*t)*(lt(t,2)+gte(t,5))':s=48000:duration=8",
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', 'clipA.mp4']);
// clipB: moving pattern, loud modulated audio throughout (speech-like)
ff(['-f', 'lavfi', '-i', 'testsrc2=size=640x360:rate=30:duration=8',
    '-f', 'lavfi', '-i', "aevalsrc='0.45*sin(2*PI*330*t)*(0.6+0.4*sin(2*PI*2*t))':s=48000:duration=8",
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', 'clipB.mp4']);
// clipC: static colour, silent except a loud burst 3-5s
ff(['-f', 'lavfi', '-i', 'color=c=teal:size=640x360:rate=30:duration=6',
    '-f', 'lavfi', '-i', "aevalsrc='0.5*sin(2*PI*262*t)*(gte(t,3)*lt(t,5))':s=48000:duration=6",
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', 'clipC.mp4']);
// music: 120 BPM click pulse + bass, 24 s
ff(['-f', 'lavfi', '-i', "aevalsrc='0.7*exp(-25*mod(t,0.5))*sin(2*PI*880*t)+0.25*sin(2*PI*110*t)':s=48000:duration=24",
    '-c:a', 'libmp3lame', 'music.mp3']);
check('test media generated', ['clipA.mp4', 'clipB.mp4', 'clipC.mp4', 'music.mp3'].every(f => fs.statSync(path.join(W, f)).size > 10000));

/* ---------- 2. Analyse with the app's own logic ---------- */
function readWavPcm(file) {
  ff(['-i', file, '-vn', '-ac', '1', '-ar', '16000', file + '.wav']);
  const buf = fs.readFileSync(path.join(W, file + '.wav'));
  let off = 12, dataOff = 0, dataLen = 0, sr = 16000;
  while (off < buf.length - 8) {
    const id = buf.toString('ascii', off, off + 4), len = buf.readUInt32LE(off + 4);
    if (id === 'fmt ') sr = buf.readUInt32LE(off + 12); // fmt: format(2)+channels(2)+sampleRate(4)
    if (id === 'data') { dataOff = off + 8; dataLen = len; break; }
    off += 8 + len + (len % 2);
  }
  const n = Math.floor(dataLen / 2);
  const pcm = new Float32Array(n);
  for (let i = 0; i < n; i++) pcm[i] = buf.readInt16LE(dataOff + i * 2) / 32768;
  return { pcm, sr };
}
function motionOf(file, dur) {
  const raw = run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-i', file, '-vf', 'fps=2,scale=64:36,format=gray', '-f', 'rawvideo', '-']);
  const FS = 64 * 36, frames = Math.floor(raw.length / FS), out = [];
  for (let i = 0; i < frames; i++) {
    let v = 0;
    if (i > 0) { let s = 0; for (let j = 0; j < FS; j++) s += Math.abs(raw[i * FS + j] - raw[(i - 1) * FS + j]); v = s / FS; }
    out.push({ t: (i + 0.5) / 2, v: Math.round(v * 100) / 100 });
  }
  return out;
}
function analyse(file, dur) {
  const { pcm, sr } = readWavPcm(file);
  const windows = C.loudnessWindows(pcm, sr, 0.05);
  return { duration: dur, windows, silences: C.silentRegions(windows), motion: motionOf(file, dur) };
}
const aA = analyse('clipA.mp4', 8), aB = analyse('clipB.mp4', 8), aC = analyse('clipC.mp4', 6);
check('analysis: clipA silence found at ~2-5s', aA.silences.some(r => Math.abs(r.start - 2) < 0.3 && Math.abs(r.end - 5) < 0.3), JSON.stringify(aA.silences));
check('analysis: clipC is silent outside its 3-5s burst', C.silenceFraction(aC.silences, 0, 2.8) > 0.8 && C.silenceFraction(aC.silences, 3.2, 4.8) < 0.2);
const { pcm: mPcm, sr: mSr } = readWavPcm('music.mp3');
const beats = C.detectBeats(C.loudnessWindows(mPcm, mSr, 0.02));
check('analysis: music beat ≈120 BPM', Math.abs(beats.bpm - 120) <= 6 || Math.abs(beats.bpm - 60) <= 4, 'bpm=' + beats.bpm + ' beats=' + beats.beats.length);

/* ---------- 3. Auto-edit selection (target 9 s) ---------- */
const clipsIn = [
  { mediaId: 'clipA.mp4', duration: 8, segments: C.scoreSegments(aA, 3, 0.75) },
  { mediaId: 'clipB.mp4', duration: 8, segments: C.scoreSegments(aB, 3, 0.75) },
  { mediaId: 'clipC.mp4', duration: 6, segments: C.scoreSegments(aC, 3, 0.75) }
];
const picks = C.selectEdit(clipsIn, 9, beats.beats);
const pickDur = picks.reduce((a, p) => a + (p.out - p.in), 0);
check('auto-edit: picks fill ~9s', picks.length >= 2 && pickDur >= 7 && pickDur <= 12, picks.length + ' picks, ' + pickDur.toFixed(1) + 's');
check('auto-edit: no pick is mostly silent', picks.every(p => {
  const src = { 'clipA.mp4': aA, 'clipB.mp4': aB, 'clipC.mp4': aC }[p.mediaId];
  return C.silenceFraction(src.silences, p.in, p.out) < 0.75;
}));

/* ---------- 4. Render with ffargs (the browser's exact builders) ---------- */
const segInfos = [];
picks.forEach((p, i) => {
  const out = `seg${i}.mp4`;
  const clip = { in: p.in, out: p.out, speed: 1, volume: 1, muted: false, transitionOut: i === 0 ? 'fade' : 'none', transitionDur: 0.4 };
  ff(F.segmentArgs(clip, { kind: 'video', hasAudio: true }, p.mediaId, out, 'p720'));
  segInfos.push({ name: out, len: p.out - p.in, transitionOut: clip.transitionOut, transitionDur: 0.4 });
});
const join = F.joinArgs(segInfos, 'joined.mp4', 'list.txt');
ff(join.args);
check('render: join used xfade path (first clip fades)', join.mode === 'xfade', 'dur=' + join.duration.toFixed(2));

const caps = [
  { start: 0.3, end: 2.8, text: 'Auto-Edit picked this moment' },
  { start: 3.2, end: 5.8, text: 'Captions burn in on export' },
  { start: 6.2, end: 8.6, text: 'Music ducks under the action' }
];
fs.writeFileSync(path.join(W, 'caps.ass'), C.toAss(caps, { size: 34, color: '#FFFFFF', bg: true, position: 'bottom' }));
const fp = F.finalPassArgs({
  base: 'joined.mp4',
  music: [{ name: 'music.mp3', in: 0, out: 24, span: join.duration, start: 0, volume: 0.8, loop: false }],
  assName: 'caps.ass', duck: true
}, 'final.mp4', join.duration);
ff(fp);

const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', 'final.mp4']).toString());
const v = probe.streams.find(s => s.codec_type === 'video');
const a = probe.streams.find(s => s.codec_type === 'audio');
const outDur = parseFloat(probe.format.duration);
check('output: MP4 has H.264 video + AAC audio', v && v.codec_name === 'h264' && a && a.codec_name === 'aac');
check('output: 1280x720', v.width === 1280 && v.height === 720, v.width + 'x' + v.height);
check('output: duration matches edit (±0.6s)', Math.abs(outDur - join.duration) <= 0.6, outDur.toFixed(2) + 's vs ' + join.duration.toFixed(2) + 's');

/* caption burn-in proof: frame at t=1.5 must differ from the uncaptioned join */
run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '1.5', '-i', 'final.mp4', '-frames:v', '1', 'f_final.png']);
run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', '-ss', '1.5', '-i', 'joined.mp4', '-frames:v', '1', 'f_join.png']);
const same = fs.readFileSync(path.join(W, 'f_final.png')).equals(fs.readFileSync(path.join(W, 'f_join.png')));
check('output: caption visibly burned in at t=1.5s (frame differs)', !same);

/* concat path proof (no transitions) */
const segInfos2 = segInfos.map(s => ({ ...s, transitionOut: 'none' }));
const join2 = F.joinArgs(segInfos2, 'joined2.mp4', 'list.txt');
fs.writeFileSync(path.join(W, 'list.txt'), segInfos2.map(s => `file '${s.name}'`).join('\n'));
ff(join2.args);
const probe2 = JSON.parse(run('ffprobe', ['-v', 'error', '-show_format', '-of', 'json', 'joined2.mp4']).toString());
check('render: concat path renders, duration = sum of segments', join2.mode === 'concat' && Math.abs(parseFloat(probe2.format.duration) - pickDur) <= 0.6, probe2.format.duration + 's');

console.log(`\nEXPORT PROOF: ${pass} passed, ${fail} failed — output at ${W}/final.mp4`);
process.exit(fail ? 1 : 0);
