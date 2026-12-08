/* CutMint karaoke-caption export proof (headless Chromium + system ffmpeg).
 *
 * Proves the Wave-C karaoke path end to end with REAL pixels:
 *   1. In Chromium, Captions.buildFromScript chunks a script into a cue
 *      with estimated word timings, and drawWordCaptionPng renders one
 *      full-frame PNG per word event (the currently-spoken word in the
 *      highlight colour) using a real canvas.
 *   2. Those PNGs are fed to ffargs.finalPassArgs — the exact builder
 *      the browser export uses — as captionPngs timed to the word
 *      windows, and system ffmpeg renders the MP4.
 *   3. Frames extracted inside word 1's and word 2's windows must both
 *      (a) differ from the uncaptioned base in the caption region,
 *      (b) contain highlight-coloured (#A78BFA) pixels, and
 *      (c) show the highlight in DIFFERENT places (it moved with the
 *      spoken word).
 *
 * Run: node tools/karaoke-proof.mjs   (needs ffmpeg, ffprobe, python3+PIL,
 * playwright-core + a local Chromium build — same harness as
 * tools/browser-proof.mjs) */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import * as CAP from '../assets/js/captions.js';
import * as F from '../assets/js/ffargs.js';

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch (e) {
  const req = createRequire('/tmp/sm-net/package.json');
  ({ chromium } = req('playwright-core'));
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const W = '/tmp/cutmint-karaoke-proof';
fs.rmSync(W, { recursive: true, force: true });
fs.mkdirSync(W, { recursive: true });
let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; };
const run = (bin, args) => execFileSync(bin, args, { cwd: W, stdio: ['ignore', 'pipe', 'pipe'] });
const ff = (args) => run('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y', ...args]);

/* ---------- 1. Serve the repo + a virtual proof page ---------- */
const PROOF_PAGE = `<!doctype html><meta charset="utf-8"><title>karaoke proof</title>`;
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.png': 'image/png', '.mp3': 'audio/mpeg' };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p === '/__karaoke_proof.html') { res.writeHead(200, { 'Content-Type': 'text/html' }); return res.end(PROOF_PAGE); }
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) { res.writeHead(404); res.end('nf'); }
});
await new Promise(r => server.listen(8983, r));

/* ---------- 2. Render per-word PNGs in a real browser canvas ---------- */
const exe = process.env.CHROME || path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell');
const browser = await chromium.launch({ executablePath: exe, args: ['--no-sandbox', '--mute-audio'] });
const page = await browser.newPage();
await page.goto('http://127.0.0.1:8983/__karaoke_proof.html');
const rendered = await page.evaluate(async () => {
  const CAP = await import('/assets/js/captions.js');
  const cues = CAP.Captions.buildFromScript('Karaoke words light up', { start: 0, end: 3 });
  const cue = cues[0];
  const style = { size: 34, color: '#FFFFFF', bg: true, position: 'bottom', bold: true, ...CAP.karaokePresetStyle('karaoke') };
  const toB64 = (bytes) => { let s = ''; for (let i = 0; i < bytes.length; i += 8192) s += String.fromCharCode(...bytes.subarray(i, i + 8192)); return btoa(s); };
  const frames = [];
  for (let i = 0; i < cue.words.length; i++) {
    const png = await CAP.drawWordCaptionPng(cue, i, style, 1280, 720);
    frames.push({ activeIdx: i, start: cue.words[i].start, end: cue.words[i].end, b64: toB64(png) });
  }
  return { cue, frames };
});
await browser.close();
server.close();

check('script chunked into one cue with word timings', rendered.cue.words.length === 4 && rendered.frames.length === 4,
  'words=' + rendered.cue.words.map(w => w.w + '@' + w.start + '-' + w.end).join(' '));
rendered.frames.forEach((f, i) => fs.writeFileSync(path.join(W, `cap${i}.png`), Buffer.from(f.b64, 'base64')));
check('per-word PNGs rendered by the browser canvas', rendered.frames.every((f, i) => fs.statSync(path.join(W, `cap${i}.png`)).size > 2000));

/* ---------- 3. Base video + final pass with the plan's timings ---------- */
ff(['-f', 'lavfi', '-i', 'testsrc2=size=1280x720:rate=30:duration=3',
    '-f', 'lavfi', '-i', "aevalsrc='0.4*sin(2*PI*220*t)':s=48000:duration=3",
    '-c:v', 'libx264', '-pix_fmt', 'yuv420p', '-c:a', 'aac', '-shortest', 'base.mp4']);
const plan = CAP.captionFramePlan([rendered.cue]);
check('frame plan yields one frame per word (no plain frames)', plan.frames.length === 4 && plan.frames.every(f => !f.plain));
const captionPngs = plan.frames.map((f, i) => ({ name: `cap${i}.png`, start: f.start, end: f.end }));
const fp = F.finalPassArgs({ base: 'base.mp4', music: null, assName: null, captionPngs, textPngs: [], duck: false }, 'final.mp4', 3);
ff(fp);
const probe = JSON.parse(run('ffprobe', ['-v', 'error', '-show_streams', '-of', 'json', 'final.mp4']).toString());
check('final MP4 rendered with the karaoke overlays', probe.streams.some(s => s.codec_name === 'h264'));

/* ---------- 4. Pixel checks inside two word windows ---------- */
const mid = (w) => ((w.start + w.end) / 2).toFixed(3);
ff(['-ss', mid(rendered.cue.words[0]), '-i', 'final.mp4', '-frames:v', '1', 'f_word0.png']);
ff(['-ss', mid(rendered.cue.words[1]), '-i', 'final.mp4', '-frames:v', '1', 'f_word1.png']);
ff(['-ss', mid(rendered.cue.words[0]), '-i', 'base.mp4', '-frames:v', '1', 'f_base0.png']);
const py = `
from PIL import Image
import json, sys
def load(p):
    im = Image.open(p).convert('RGB'); return im
def region_mae(a, b):
    # caption region: bottom 45% of the frame
    h = a.height; y0 = int(h*0.55)
    pa, pb = a.load(), b.load()
    tot, n = 0, 0
    for y in range(y0, h, 2):
        for x in range(0, a.width, 2):
            r1,g1,b1 = pa[x,y]; r2,g2,b2 = pb[x,y]
            tot += (abs(r1-r2)+abs(g1-g2)+abs(b1-b2))/3; n += 1
    return tot/n
def hl_stats(im):
    # pixels near the karaoke highlight #A78BFA = (167,139,250)
    px = im.load(); cnt = 0; sx = 0
    for y in range(int(im.height*0.5), im.height):
        for x in range(im.width):
            r,g,b = px[x,y]
            if abs(r-167)<45 and abs(g-139)<45 and abs(b-250)<45:
                cnt += 1; sx += x
    return cnt, (sx/cnt if cnt else -1)
f0, f1, fb = load('f_word0.png'), load('f_word1.png'), load('f_base0.png')
c0, x0 = hl_stats(f0); c1, x1 = hl_stats(f1)
print(json.dumps({
  'mae_word0_vs_base': round(region_mae(f0, fb), 3),
  'mae_word0_vs_word1': round(region_mae(f0, f1), 3),
  'hl_px_word0': c0, 'hl_centroid_x_word0': round(x0, 1),
  'hl_px_word1': c1, 'hl_centroid_x_word1': round(x1, 1)
}))
`;
fs.writeFileSync(path.join(W, 'check.py'), py);
const stats = JSON.parse(run('python3', ['check.py']).toString());
console.log('    stats: ' + JSON.stringify(stats));
check('caption region differs from uncaptioned base (MAE > 1)', stats.mae_word0_vs_base > 1, 'MAE=' + stats.mae_word0_vs_base);
check('highlight colour present in word 1 window (>200 px)', stats.hl_px_word0 > 200, stats.hl_px_word0 + ' px');
check('highlight colour present in word 2 window (>200 px)', stats.hl_px_word1 > 200, stats.hl_px_word1 + ' px');
check('highlight MOVED with the spoken word (centroid shifts right > 40 px)', stats.hl_centroid_x_word1 > stats.hl_centroid_x_word0 + 40,
  stats.hl_centroid_x_word0 + ' → ' + stats.hl_centroid_x_word1);
check('the two word frames differ from each other in the caption region', stats.mae_word0_vs_word1 > 0.3, 'MAE=' + stats.mae_word0_vs_word1);

console.log(`\nKARAOKE PROOF: ${pass} passed, ${fail} failed — output at ${W}/final.mp4`);
process.exit(fail ? 1 : 0);
