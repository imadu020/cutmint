/* CutMint headless browser proof — serves the repo, boots the site in
   Chromium, then proves the FFmpeg.wasm engine actually loads and encodes
   through CutMint's own wrapper (assets/js/ffwrap.js).

   Why this exists: @ffmpeg/ffmpeg's ESM class worker uses relative imports,
   which cannot resolve inside a blob: module worker — with a blob
   classWorkerURL the worker dies on arrival and load() NEVER resolves
   (export hangs forever). CutMint originally passed the worker as a blob
   URL. The fix vendors the worker same-origin (assets/js/ffworker/) and
   passes a real URL. This proof includes a negative control: the old blob
   approach is raced against a timeout and must NOT resolve, while the
   fixed wrapper must load and produce a real MP4.

   The sandbox's Chromium cannot reach the public CDN (proxy auth), so the
   exact pinned jsDelivr files are served from local npm tarballs — the app
   still requests its normal CDN URLs; only the transport is shimmed.
   Needs playwright-core (repo-external) and a local Chromium build.
   Run: node tools/browser-proof.mjs */
import http from 'node:http';
import { readFile } from 'node:fs/promises';
import { createRequire } from 'node:module';
import path from 'node:path';
import os from 'node:os';

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch (e) {
  const req = createRequire('/tmp/sm-net/package.json');
  ({ chromium } = req('playwright-core'));
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.txt': 'text/plain', '.xml': 'application/xml', '.md': 'text/plain', '.png': 'image/png' };
const server = http.createServer(async (req, res) => {
  try {
    let p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
    if (p.endsWith('/')) p += 'index.html';
    const file = path.join(ROOT, p);
    if (!file.startsWith(ROOT)) { res.writeHead(403); return res.end(); }
    const data = await readFile(file);
    res.writeHead(200, { 'Content-Type': MIME[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  } catch (e) { res.writeHead(404); res.end('nf'); }
});
await new Promise(r => server.listen(8981, r));

const exe = process.env.CHROME || path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell');
const args = ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'];
const proxyRaw = process.env.https_proxy || process.env.HTTPS_PROXY || process.env.http_proxy;
if (proxyRaw) args.push('--proxy-server=' + proxyRaw.replace(/\/\/[^@]*@/, '//'));
const browser = await chromium.launch({ executablePath: exe, args });
const page = await browser.newPage();

const FFCDN = '/tmp/ffcdn/pkg';
const PKG_MAP = { 'ffmpeg@0.12.15': 'ffmpeg-ffmpeg-0.12.15', 'util@0.12.2': 'ffmpeg-util-0.12.2', 'core@0.12.10': 'ffmpeg-core-0.12.10' };
await page.route('https://cdn.jsdelivr.net/npm/@ffmpeg/**', async route => {
  try {
    const u = new URL(route.request().url());
    const rest = decodeURIComponent(u.pathname).replace('/npm/@ffmpeg/', '');
    const slash = rest.indexOf('/');
    const dir = PKG_MAP[rest.slice(0, slash)];
    if (!dir) throw new Error('unmapped ' + rest);
    const file = path.join(FFCDN, dir, rest.slice(slash + 1));
    const data = await readFile(file);
    await route.fulfill({ status: 200, contentType: file.endsWith('.wasm') ? 'application/wasm' : 'text/javascript', body: data });
  } catch (e) { await route.abort(); }
});
const errors = [];
page.on('pageerror', e => errors.push('pageerror: ' + e.message));
page.on('console', m => { if (m.type() === 'error') errors.push('console: ' + m.text()); });

let pass = 0, fail = 0;
const check = (name, ok, extra = '') => { console.log((ok ? '  ok  ' : 'FAIL  ') + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; };

await page.goto('http://127.0.0.1:8981/', { waitUntil: 'networkidle' });
await page.waitForTimeout(500);
check('boot: site served, no page errors', errors.length === 0, errors.join(' | '));

/* Negative control: the OLD blob classWorkerURL must NOT resolve load(). */
const control = await page.evaluate(async () => {
  const CDN = 'https://cdn.jsdelivr.net/npm';
  const [{ FFmpeg }, { toBlobURL }] = await Promise.all([
    import(/* @vite-ignore */ `${CDN}/@ffmpeg/ffmpeg@0.12.15/dist/esm/index.js`),
    import(/* @vite-ignore */ `${CDN}/@ffmpeg/util@0.12.2/dist/esm/index.js`)
  ]);
  const inst = new FFmpeg();
  const baseF = `${CDN}/@ffmpeg/ffmpeg@0.12.15/dist/esm`;
  const baseC = `${CDN}/@ffmpeg/core@0.12.10/dist/esm`;
  const loadP = inst.load({
    classWorkerURL: await toBlobURL(`${baseF}/worker.js`, 'text/javascript'),
    coreURL: await toBlobURL(`${baseC}/ffmpeg-core.js`, 'text/javascript'),
    wasmURL: await toBlobURL(`${baseC}/ffmpeg-core.wasm`, 'application/wasm')
  }).then(() => 'resolved').catch(e => 'rejected: ' + e.message);
  const timeout = new Promise(r => setTimeout(() => r('timeout'), 20000));
  const result = await Promise.race([loadP, timeout]);
  try { inst.terminate(); } catch (e) {}
  return result;
});
check('negative control: blob classWorkerURL load() does NOT resolve in 20s', control === 'timeout', control);

/* The fix: CutMint's own wrapper must load and encode. */
console.log('  … loading engine via ffwrap (vendored same-origin worker)');
const enc = await page.evaluate(async () => {
  const wrap = await import('/assets/js/ffwrap.js');
  const loadP = wrap.loadEngine();
  const timeout = new Promise((_, rej) => setTimeout(() => rej(new Error('load timeout 180s')), 180000));
  await Promise.race([loadP, timeout]);
  const ready = wrap.engineReady();
  await wrap.exec(['-f', 'lavfi', '-i', 'testsrc=duration=1:size=320x240:rate=10', '-c:v', 'libx264', '-pix_fmt', 'yuv420p', 'proof.mp4']);
  const data = await wrap.readFile('proof.mp4');
  const head = Array.from(data.subarray(4, 8)).map(c => String.fromCharCode(c)).join('');
  return { ready, size: data.length, head };
});
check('fixed wrapper: loadEngine() resolves, engineReady()', enc.ready === true);
check('fixed wrapper: tiny encode produced an MP4', enc.size > 1000 && enc.head === 'ftyp', enc.size + ' bytes, ftyp=' + enc.head);
check('no page errors during engine load/encode', errors.length === 0, errors.join(' | '));

await browser.close();
server.close();
console.log('\n' + pass + ' passed, ' + fail + ' failed');
process.exit(fail ? 1 : 0);
