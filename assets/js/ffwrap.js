/* CutMint FFmpeg.wasm wrapper.
   The engine (~32 MB) is loaded LAZILY from the pinned jsDelivr CDN only when
   a feature needs it (analysis or export). The editor shell, timeline and
   preview work fully without it. If the CDN is unreachable, features that
   need the engine show a clear error instead of breaking the app. */
const CDN = 'https://cdn.jsdelivr.net/npm';
export const FF_VERSIONS = { ffmpeg: '0.12.15', util: '0.12.2', core: '0.12.10' };

let ff = null, loadPromise = null, cancelled = false;
export let filtersCache = null;
let progressCb = null;
export function setProgress(cb) {
  progressCb = cb;
  if (ff) { try { ff.on('progress', (e) => progressCb && progressCb(e)); } catch (e) {} }
}

export function engineReady() { return !!ff; }
export function cancelCurrent() { cancelled = true; if (ff) { try { ff.terminate(); } catch (e) {} ff = null; loadPromise = null; } }

export async function loadEngine(onProgress) {
  if (ff) return ff;
  if (loadPromise) return loadPromise;
  cancelled = false;
  loadPromise = (async () => {
    const [{ FFmpeg }, { toBlobURL }] = await Promise.all([
      import(/* @vite-ignore */ `${CDN}/@ffmpeg/ffmpeg@${FF_VERSIONS.ffmpeg}/dist/esm/index.js`),
      import(/* @vite-ignore */ `${CDN}/@ffmpeg/util@${FF_VERSIONS.util}/dist/esm/index.js`)
    ]);
    const inst = new FFmpeg();
    if (onProgress) inst.on('progress', onProgress);
    const baseC = `${CDN}/@ffmpeg/core@${FF_VERSIONS.core}/dist/esm`;
    await inst.load({
      /* The class worker is vendored same-origin (assets/js/ffworker/):
         @ffmpeg/ffmpeg's ESM worker.js uses RELATIVE imports, which cannot
         resolve inside a blob: module worker — a blob classWorkerURL leaves
         the worker dead on arrival and load() never resolves (proven
         headlessly on the fleet's ToonMint build). A real same-origin URL
         makes its imports resolve. The core has no relative imports, so
         blob URLs are fine for it. */
      classWorkerURL: new URL('./ffworker/worker.js', import.meta.url).href,
      coreURL: await toBlobURL(`${baseC}/ffmpeg-core.js`, 'text/javascript'),
      wasmURL: await toBlobURL(`${baseC}/ffmpeg-core.wasm`, 'application/wasm')
    });
    if (cancelled) { try { inst.terminate(); } catch (e) {} throw new Error('cancelled'); }
    ff = inst;
    return ff;
  })();
  try { return await loadPromise; }
  catch (e) { loadPromise = null; throw e; }
}

/* Run one ffmpeg command; logs collected; throws on non-zero exit. */
export async function exec(args, onLog) {
  const inst = await loadEngine();
  const logs = [];
  const handler = ({ message }) => { logs.push(message); if (onLog) onLog(message); };
  inst.on('log', handler);
  let code;
  try { code = await inst.exec(args); }
  finally { inst.off('log', handler); }
  if (cancelled) throw new Error('cancelled');
  if (code !== 0) {
    const tail = logs.slice(-6).join('\n');
    throw new Error('FFmpeg failed (code ' + code + ')' + (tail ? ':\n' + tail : ''));
  }
  return logs;
}

export async function writeFile(name, data) { const inst = await loadEngine(); return inst.writeFile(name, data); }
export async function readFile(name) { const inst = await loadEngine(); return inst.readFile(name); }
export async function deleteFile(name) { const inst = await loadEngine(); try { return await inst.deleteFile(name); } catch (e) { return false; } }
export async function fileExists(name) {
  const inst = await loadEngine();
  try { const d = await inst.readFile(name); return !!d; } catch (e) { return false; }
}

/* Probe the filter list once. NOTE: a reported `subtitles: true` does NOT
   mean libass can draw anything in the pinned wasm core — it ships no
   font provider, so the filter silently renders zero caption pixels.
   The browser export therefore never selects libass on this result and
   always uses PNG-overlay captions (see export.js). */
export async function probeFilters() {
  if (filtersCache) return filtersCache;
  const inst = await loadEngine();
  const logs = [];
  const handler = ({ message }) => logs.push(message);
  inst.on('log', handler);
  try { await inst.exec(['-hide_banner', '-filters']); } finally { inst.off('log', handler); }
  const text = logs.join('\n');
  const has = (name) => new RegExp('^\\s*\\S+\\s+' + name + '\\s', 'm').test(text);
  filtersCache = { subtitles: has('subtitles'), drawtext: has('drawtext'), xfade: has('xfade') };
  return filtersCache;
}
