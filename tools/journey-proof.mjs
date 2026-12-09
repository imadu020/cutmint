/* CutMint owner-journey proof — the five journeys from LAYOUT_SPEC §6,
   run headlessly in the REAL app (served from this repo) at desktop
   1440×900 and mobile 390×844:
     1. Add captions (plain + one karaoke cue from a script)
     2. Change a clip's speed (constant, then a curve — preview must map it live, NO badge)
     3. Add music (a built-in loop)
     4. Apply a look (Drama) to a clip — stage filter must change
     5. Export 9:16 — a real MP4, ffprobe-verified 1080×1920
   At every step: window.scrollY stays 0, no horizontal page overflow,
   and the stage element is visible with non-zero size.
   The FFmpeg.wasm CDN is shimmed from local npm tarballs exactly like
   tools/browser-proof.mjs (the sandbox Chromium cannot use the proxy
   for the CDN); the app still requests its normal CDN URLs.
   Run: node tools/journey-proof.mjs */
import http from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import { execFileSync } from 'node:child_process';
import path from 'node:path';
import os from 'node:os';

let chromium;
try { ({ chromium } = await import('playwright-core')); }
catch (e) {
  const req = createRequire('/tmp/sm-net/package.json');
  ({ chromium } = req('playwright-core'));
}

const ROOT = path.resolve(path.dirname(new URL(import.meta.url).pathname), '..');
const SHOTS = '/tmp/cutmint-journey-shots';
fs.mkdirSync(SHOTS, { recursive: true });

/* test media: WebM (VP8) — decodable by stock Chromium, unlike H.264 */
const MEDIA = '/tmp/cutmint-journey-clip.webm';
const PNG = '/tmp/cutmint-journey-logo.png';
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y',
  '-f', 'lavfi', '-i', 'color=c=0xFFCC00:size=200x200', '-frames:v', '1', PNG]);
execFileSync('ffmpeg', ['-hide_banner', '-loglevel', 'error', '-y',
  '-f', 'lavfi', '-i', 'testsrc2=size=320x180:rate=30:duration=3',
  '-f', 'lavfi', '-i', "aevalsrc='0.45*sin(2*PI*330*t)':s=48000:duration=3",
  '-c:v', 'libvpx', '-b:v', '600k', '-c:a', 'libopus', '-shortest', MEDIA]);

const MIME = { '.html': 'text/html', '.js': 'text/javascript', '.css': 'text/css', '.svg': 'image/svg+xml', '.mp3': 'audio/mpeg', '.txt': 'text/plain', '.xml': 'application/xml', '.md': 'text/plain', '.png': 'image/png', '.ico': 'image/x-icon' };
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
await new Promise(r => server.listen(8985, r));

const exe = process.env.CHROME || path.join(os.homedir(), '.cache/ms-playwright/chromium_headless_shell-1255/chrome-headless-shell-linux64/chrome-headless-shell');
const args = ['--no-sandbox', '--autoplay-policy=no-user-gesture-required', '--mute-audio'];
const proxyRaw = process.env.https_proxy || process.env.HTTPS_PROXY || process.env.http_proxy;
if (proxyRaw) args.push('--proxy-server=' + proxyRaw.replace(/\/\/[^@]*@/, '//'));
const browser = await chromium.launch({ executablePath: exe, args });

const FFCDN = '/tmp/ffcdn/pkg';
const PKG_MAP = { 'ffmpeg@0.12.15': 'ffmpeg-ffmpeg-0.12.15', 'util@0.12.2': 'ffmpeg-util-0.12.2', 'core@0.12.10': 'ffmpeg-core-0.12.10' };

let pass = 0, fail = 0;
const check = (vp, name, ok, extra = '') => { console.log((ok ? '  ok  ' : 'FAIL  ') + '[' + vp + '] ' + name + (extra ? ' — ' + extra : '')); ok ? pass++ : fail++; };

async function runViewport(vp, width, height, mobile) {
  const ctx = await browser.newContext({ viewport: { width, height }, isMobile: mobile, hasTouch: mobile, acceptDownloads: true });
  const page = await ctx.newPage();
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
  page.on('console', m => { if (m.type() === 'error' && !m.text().includes('Failed to load resource')) errors.push('console: ' + m.text()); }); // external font/analytics fetches may fail through the sandbox proxy — not app errors

  const stageOk = async (step) => {
    const r = await page.evaluate(() => {
      const st = document.querySelector('#stage');
      const b = st.getBoundingClientRect();
      return { scrollY: window.scrollY, w: b.width, h: b.height, top: b.top, bottom: b.bottom,
               hOverflow: document.documentElement.scrollWidth > window.innerWidth + 1 };
    });
    check(vp, step + ': no page scroll, no h-overflow, stage visible non-zero',
      r.scrollY === 0 && !r.hOverflow && r.w > 10 && r.h > 10 && r.top >= -1 && r.bottom <= height + 1,
      JSON.stringify(r));
  };
  const S = (fn) => page.evaluate(fn);
  /* A real tap on an on-screen element does not scroll the window;
     Playwright's click/fill scrollIntoView does (it scrolls every
     ancestor, incl. the document) — a harness artifact. On mobile we
     therefore tap/set via evaluate, which is exactly the DOM event a
     finger tap on the visible sheet produces. */
  const tap = async (sel) => { if (mobile) await page.evaluate((q) => document.querySelector(q).click(), sel); else await page.click(sel); };
  const setValue = async (sel, val) => { if (mobile) await page.evaluate(([q, v]) => { const el = document.querySelector(q); el.value = v; el.dispatchEvent(new Event('change', { bubbles: true })); }, [sel, val]); else await page.selectOption(sel, val); };

  await page.goto('http://127.0.0.1:8985/', { waitUntil: 'networkidle' });
  await page.waitForTimeout(600);
  check(vp, 'boot: no page errors', errors.length === 0, errors.join(' | '));
  check(vp, 'boot: no ad node inside the shell', await S(() => !document.querySelector('.app-shell .ad-slot')));
  check(vp, 'boot: exactly one #expPreset', await S(() => document.querySelectorAll('#expPreset').length === 1));
  await stageOk('boot');

  /* setup: add the clip and put it on the timeline */
  await page.setInputFiles('#filePick', MEDIA);
  if (mobile) await page.click('[data-tool="media"]'); // opens the Media sheet so the bin is visible
  await page.waitForSelector('.bin-item', { timeout: 15000 });
  await tap('.bin-item button[data-act="timeline"]');
  await page.waitForSelector('#laneVideo .blk', { timeout: 10000 });
  check(vp, 'setup: clip on timeline', await S(async () => (await import('/assets/js/state.js')).S.clips.length === 1));
  await stageOk('setup');
  await page.screenshot({ path: path.join(SHOTS, vp + '-setup.png') });

  /* Journey 1 — captions: karaoke from script + a plain cue */
  await page.click('[data-tool="captions"]');
  await page.waitForSelector('#karaText', { state: 'visible', timeout: 8000 });
  if (mobile) await page.evaluate(() => { document.querySelector('#karaText').value = 'Hello brave new world today'; }); else await page.fill('#karaText', 'Hello brave new world today');
  await tap('#karaBuild');
  await page.waitForFunction(async () => (await import('/assets/js/state.js')).S.captions.some(c => c.words && c.words.length), null, { timeout: 8000 });
  check(vp, 'J1: karaoke cue built with word timings', true);
  await tap('#capAdd');
  check(vp, 'J1: plain caption added at playhead', await S(async () => (await import('/assets/js/state.js')).S.captions.length >= 2));
  /* karaoke highlight is live in the preview overlay at a word time */
  const hl = await S(async () => {
    const st = await import('/assets/js/state.js');
    const cue = st.S.captions.find(c => c.words);
    document.querySelectorAll('#capList .cap-row').forEach(r => { if (r.textContent.includes(cue.text.split(' ')[0])) r.click(); });
    await new Promise(r => setTimeout(r, 350));
    const ov = document.querySelector('#capOverlay');
    return { display: ov.style.display, html: ov.innerHTML, highlight: st.S.capStyle.highlight };
  });
  check(vp, 'J1: preview overlay highlights the active word', hl.display === 'block' && hl.html.includes('<span') && hl.highlight === true, hl.html.slice(0, 90));
  await stageOk('J1 captions');

  /* Journey 2 — speed: constant then curve */
  if (mobile) await page.click('#inspClose').catch(() => {});
  await page.click('#laneVideo .blk');
  await page.waitForSelector('#iSpeed', { state: 'visible', timeout: 8000 });
  await setValue('#iSpeed', '1.5');
  check(vp, 'J2: constant speed 1.5x applied', await S(async () => (await import('/assets/js/state.js')).S.clips[0].speed === 1.5));
  await setValue('#iCurve', 'hero');
  check(vp, 'J2: speed curve set, export-only badge GONE, curve graph shown', await S(async () => {
    const st = await import('/assets/js/state.js');
    return st.S.clips[0].speedCurve === 'hero' && !document.querySelector('#curveBadge')
      && document.querySelector('#curveBox').style.display !== 'none';
  }));
  /* The preview must show the CURVED source frame: seek to local 1.0s
     of the 2s (3s @1.5x) clip and compare the video element's time
     against ffargs.curveSourceAt — and against the linear map, which
     it must clearly differ from (hero races through the middle). */
  const curveChk = await S(async () => {
    const st = await import('/assets/js/state.js');
    const F = await import('/assets/js/ffargs.js');
    const clip = st.S.clips[0];
    const seek = document.querySelector('#seekBar');
    seek.value = '1.0';
    seek.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 450));
    const el = document.querySelector('#vidA');
    return { got: el.currentTime, want: F.curveSourceAt(clip, 1.0), linear: 1.0 * (clip.speed || 1), rate: el.playbackRate, wantRate: F.curveRateAt(clip, 1.0) };
  });
  check(vp, 'J2: preview maps the curve (element time = curveSourceAt, not linear)',
    Math.abs(curveChk.got - curveChk.want) < 0.45 && Math.abs(curveChk.want - curveChk.linear) > 0.25,
    JSON.stringify(curveChk));
  check(vp, 'J2: preview playbackRate follows the curve rate',
    Math.abs(curveChk.rate - curveChk.wantRate) < 0.35, JSON.stringify(curveChk));
  await stageOk('J2 speed');

  /* Journey 3 — music: a built-in loop */
  if (mobile) await page.click('#inspClose').catch(() => {});
  await page.click('[data-tool="audio"]');
  await page.waitForSelector('#musicLib button', { state: 'visible', timeout: 8000 });
  await page.click('#musicLib button[data-file="aces-high-loop.mp3"]');
  check(vp, 'J3: built-in loop (Aces High) added as music', await S(async () => {
    const st = await import('/assets/js/state.js');
    return st.S.audioClips.length >= 1 && st.S.media.some(m => m.name.includes('Aces High'));
  }));
  await stageOk('J3 music');

  /* Journey 4 — look: Drama on the selected clip */
  await page.click('[data-tool="effects"]');
  await page.waitForSelector('#lookChips [data-look="Drama"]', { state: 'visible', timeout: 8000 });
  await page.click('#transClipList [data-clip]');
  await page.click('#lookChips [data-look="Drama"]');
  const look = await S(async () => {
    const st = await import('/assets/js/state.js');
    const fl = await import('/assets/js/filters.js');
    const adj = st.S.clips[0].adj;
    const same = adj && Object.keys(fl.ADJ_DEFAULTS).every(k => adj[k] === fl.LOOKS['Drama'][k]);
    return { same, filter: document.querySelector('#vidA').style.filter };
  });
  check(vp, 'J4: Drama look stored on clip + stage filter mirrors it', look.same && look.filter.includes('contrast(1.38)'), JSON.stringify(look));
  await stageOk('J4 look');
  await page.screenshot({ path: path.join(SHOTS, vp + '-look.png') });

  /* Journey 5 — export 9:16 */
  await page.click('[data-tool="canvas"]');
  await page.waitForSelector('#expPreset', { state: 'visible', timeout: 8000 });
  await setValue('#expPreset', 'shorts');
  await page.waitForTimeout(300);
  const shape = await page.evaluate(() => {
    const b = document.querySelector('#stage').getBoundingClientRect();
    return { w: b.width, h: b.height };
  });
  check(vp, 'J5: stage turns portrait for 9:16', shape.h > shape.w, shape.w.toFixed(0) + 'x' + shape.h.toFixed(0));
  await stageOk('J5 canvas');
  if (mobile) { await page.click('#btnExportJump'); } else { await page.click('[data-tool="export"]'); }
  await page.waitForSelector('#btnExport', { state: 'visible', timeout: 8000 });
  const dlPromise = page.waitForEvent('download', { timeout: 420000 });
  await page.click('#btnExport');
  const dl = await dlPromise;
  const outPath = path.join(SHOTS, vp + '-export.mp4');
  await dl.saveAs(outPath);
  const probe = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', outPath]).toString());
  const v = probe.streams.find(s => s.codec_type === 'video');
  const dur = parseFloat(probe.format.duration);
  check(vp, 'J5: exported MP4 is 1080x1920 with sane duration', v && v.width === 1080 && v.height === 1920 && dur > 1 && dur < 5,
    (v ? v.width + 'x' + v.height : 'no video') + ' ' + dur.toFixed(2) + 's');
  await stageOk('J5 export');
  await page.screenshot({ path: path.join(SHOTS, vp + '-export.png') });
  check(vp, 'journeys: no page errors throughout', errors.length === 0, errors.join(' | '));

  /* Journey 6 — transitions: add a second clip, wipe into it */
  if (mobile) await page.click('#inspClose').catch(() => {});
  await page.click('[data-tool="media"]');
  await tap('.bin-item button[data-act="timeline"]');
  await page.waitForFunction(async () => (await import('/assets/js/state.js')).S.clips.length === 2, null, { timeout: 8000 });
  if (mobile) await page.click('#inspClose').catch(() => {});
  await page.click('#laneVideo .blk');
  await page.waitForSelector('#iTrans', { state: 'visible', timeout: 8000 });
  await setValue('#iTrans', 'wipeleft');
  check(vp, 'J6: wipeleft transition stored', await S(async () => (await import('/assets/js/state.js')).S.clips[0].transitionOut === 'wipeleft'));
  const wipeChk = await S(async () => {
    const st = await import('/assets/js/state.js');
    const starts = st.clipStarts();
    const seek = document.querySelector('#seekBar');
    seek.value = String(starts[1] + 0.25); // inside the wipe window (the overlap belongs to the incoming clip's start)
    seek.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 450));
    const b = document.querySelector('#vidB');
    return { clipPath: b.style.clipPath, opacity: b.style.opacity };
  });
  check(vp, 'J6: preview shows the wipe (back layer clipped with inset)', wipeChk.clipPath.includes('inset'), JSON.stringify(wipeChk));
  await stageOk('J6 transitions');

  /* Journey 7 — clip essentials: duplicate, mirror, fade */
  if (mobile) await page.click('#inspClose').catch(() => {});
  await page.click('#laneVideo .blk');
  await page.waitForSelector('#iDup', { state: 'attached', timeout: 8000 });
  await tap('#iDup');
  check(vp, 'J7: duplicate adds a clip', await S(async () => (await import('/assets/js/state.js')).S.clips.length === 3));
  // Re-select the FIRST clip explicitly so the inspector's target is
  // deterministic on both platforms (Duplicate selects the copy, and
  // a focus-guarded inspector may lag a selection behind).
  if (mobile) await page.click('#inspClose').catch(() => {});
  await page.click('#laneVideo .blk');
  await page.waitForSelector('#iFlipH', { state: 'attached', timeout: 8000 });
  await tap('#iFlipH');
  const flipChk = await S(async () => {
    const st = await import('/assets/js/state.js');
    await new Promise(r => setTimeout(r, 250));
    return { state: st.S.clips[0].flipH === true, tf: document.querySelector('#vidA').style.transform };
  });
  check(vp, 'J7: mirror stored + stage transform mirrors it', flipChk.state && flipChk.tf.includes('scaleX(-1)'), JSON.stringify(flipChk));
  await page.evaluate(() => { const el = document.querySelector('#iFadeIn'); el.value = '0.5'; el.dispatchEvent(new Event('change', { bubbles: true })); });
  check(vp, 'J7: fade-in stored', await S(async () => (await import('/assets/js/state.js')).S.clips[0].fadeIn === 0.5));
  await stageOk('J7 essentials');

  /* Journey 8 — image overlay: add a logo, it appears on stage */
  await page.setInputFiles('#filePick', PNG);
  await page.waitForFunction(async () => (await import('/assets/js/state.js')).S.media.some(m => m.kind === 'image'), null, { timeout: 10000 });
  if (mobile) await page.click('[data-tool="media"]');
  await tap('.bin-item[data-id] button[data-act="overlay"]');
  check(vp, 'J8: overlay added to state', await S(async () => (await import('/assets/js/state.js')).S.overlays.length === 1));
  const ovChk = await S(async () => {
    const st = await import('/assets/js/state.js');
    const seek = document.querySelector('#seekBar');
    seek.value = String(st.S.overlays[0].start + 0.2); // inside the overlay's own window
    seek.dispatchEvent(new Event('input', { bubbles: true }));
    await new Promise(r => setTimeout(r, 400));
    const img = document.querySelector('#ovLayer img');
    if (!img) return { found: false };
    const r = img.getBoundingClientRect();
    const sr = document.querySelector('#stage').getBoundingClientRect();
    return { found: true, inside: r.left >= sr.left - 1 && r.top >= sr.top - 1 && r.right <= sr.right + 1 && r.bottom <= sr.bottom + 1, w: r.width };
  });
  check(vp, 'J8: overlay image renders on stage inside the frame', ovChk.found && ovChk.inside && ovChk.w > 10, JSON.stringify(ovChk));
  await stageOk('J8 overlay');

  /* Journey 9 — undo / redo round-trip (its own edit first, so the
     step being undone is unambiguous) */
  if (mobile) await page.click('#inspClose').catch(() => {});
  await page.click('#laneVideo .blk');
  await page.waitForSelector('#iDup', { state: 'attached', timeout: 8000 });
  const before9 = await S(async () => (await import('/assets/js/state.js')).S.clips.length);
  await tap('#iDup');
  const dupped = await S(async () => (await import('/assets/js/state.js')).S.clips.length);
  await tap('#btnUndo');
  await page.waitForTimeout(150);
  const afterUndo = await S(async () => (await import('/assets/js/state.js')).S.clips.length);
  await tap('#btnRedo');
  await page.waitForTimeout(150);
  const afterRedo = await S(async () => (await import('/assets/js/state.js')).S.clips.length);
  check(vp, 'J9: duplicate, undo steps back, redo restores', dupped === before9 + 1 && afterUndo === before9 && afterRedo === before9 + 1,
    before9 + ' → dup ' + dupped + ' → undo ' + afterUndo + ' → redo ' + afterRedo);
  await stageOk('J9 undo');

  /* Journey 10 — templates: Shorts starter + slideshow from bin photos */
  if (mobile) await page.click('#inspClose').catch(() => {});
  await page.click('[data-tool="media"]');
  await tap('[data-template="shorts"]');
  check(vp, 'J10: Shorts starter sets 9:16 + a title text', await S(async () => {
    const st = await import('/assets/js/state.js');
    return st.S.exportPreset === 'shorts' && st.S.texts.length >= 1;
  }));
  const clipsBeforeShow = await S(async () => (await import('/assets/js/state.js')).S.clips.length);
  await tap('[data-template="slideshow"]');
  const clipsAfterShow = await S(async () => (await import('/assets/js/state.js')).S.clips.length);
  check(vp, 'J10: slideshow template adds the bin photo as a clip', clipsAfterShow === clipsBeforeShow + 1,
    clipsBeforeShow + ' → ' + clipsAfterShow);
  await stageOk('J10 templates');
  check(vp, 'journeys (extended): no page errors throughout', errors.length === 0, errors.join(' | '));
  await ctx.close();
}

await runViewport('desktop', 1440, 900, false);
await runViewport('mobile', 390, 844, true);

await browser.close();
server.close();
console.log('\nJOURNEY PROOF: ' + pass + ' passed, ' + fail + ' failed — shots + exports in ' + SHOTS);
process.exit(fail ? 1 : 0);
