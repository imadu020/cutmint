/* CutMint media analysis (browser side).
   Audio: the file's audio is extracted with FFmpeg.wasm to a small mono WAV
   (fast, streams, works for huge videos), decoded, and turned into loudness
   windows + silence regions by core.js. Motion: frames sampled on a canvas.
   Everything runs per-file with progress + cancel checks so a 200-file bin
   never freezes the page. */
import { loudnessWindows, silentRegions, detectBeats } from './core.js';
import * as ffw from './ffwrap.js';
import { extractAudioArgs } from './ffargs.js';
import { files } from './state.js';

/* Raw bytes of a media item: the user's File, or a fetch for built-ins. */
export async function mediaBytes(media) {
  const entry = files.get(media.id);
  if (entry && entry.file) return new Uint8Array(await entry.file.arrayBuffer());
  if (entry && entry.url) {
    const r = await fetch(entry.url);
    return new Uint8Array(await r.arrayBuffer());
  }
  throw new Error('File not linked: ' + media.name);
}

let actx = null;
function audioCtx() { if (!actx) actx = new (window.AudioContext || window.webkitAudioContext)(); return actx; }

async function decodePcm(arrayBuffer) {
  const buf = await audioCtx().decodeAudioData(arrayBuffer.slice(0));
  const ch0 = buf.getChannelData(0);
  if (buf.numberOfChannels > 1) {
    const ch1 = buf.getChannelData(1);
    const mix = new Float32Array(ch0.length);
    for (let i = 0; i < ch0.length; i++) mix[i] = (ch0[i] + ch1[i]) / 2;
    return { pcm: mix, sampleRate: buf.sampleRate, duration: buf.duration };
  }
  return { pcm: ch0, sampleRate: buf.sampleRate, duration: buf.duration };
}

const tick = () => new Promise(r => setTimeout(r, 0));

/* Motion sampling: step a muted video through the file, diff tiny frames. */
async function sampleMotion(url, duration, ctl) {
  const N = Math.max(6, Math.min(160, Math.floor(duration / 0.5)));
  const video = document.createElement('video');
  video.muted = true; video.playsInline = true; video.preload = 'auto'; video.src = url;
  const canvas = document.createElement('canvas');
  canvas.width = 64; canvas.height = 36;
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  const motion = [];
  try {
    await new Promise((res, rej) => { video.onloadedmetadata = res; video.onerror = () => rej(new Error('metadata')); setTimeout(res, 4000); });
    let prev = null;
    for (let i = 0; i < N; i++) {
      if (ctl && ctl.cancelled) throw new Error('cancelled');
      const t = (i + 0.5) * (duration / N);
      await new Promise(res => {
        let done = false;
        const fin = () => { if (!done) { done = true; res(); } };
        video.onseeked = fin;
        setTimeout(fin, 1500);
        try { video.currentTime = Math.min(t, Math.max(0, duration - 0.05)); } catch (e) { fin(); }
      });
      try {
        ctx.drawImage(video, 0, 0, 64, 36);
        const d = ctx.getImageData(0, 0, 64, 36).data;
        const gray = new Float32Array(64 * 36);
        for (let p = 0, j = 0; p < d.length; p += 4, j++) gray[j] = 0.299 * d[p] + 0.587 * d[p + 1] + 0.114 * d[p + 2];
        let v = 0;
        if (prev) { let s = 0; for (let j = 0; j < gray.length; j++) s += Math.abs(gray[j] - prev[j]); v = s / gray.length; }
        motion.push({ t: Math.round(t * 100) / 100, v: Math.round(v * 100) / 100 });
        prev = gray;
      } catch (e) { motion.push({ t: Math.round(t * 100) / 100, v: 8 }); }
      if (i % 4 === 3) await tick();
    }
  } finally { video.removeAttribute('src'); video.load(); }
  return motion;
}

/* Analyse one media item. Returns analysis object (also cached on media). */
export async function analyseMedia(media, ctl) {
  if (media.analysis && media.analysis.complete) return media.analysis;
  const entry = files.get(media.id);
  const result = { duration: media.dur || 0, windows: [], silences: [], motion: [], hasAudio: false, complete: false };
  if (media.kind === 'image') { result.complete = true; media.analysis = result; return result; }
  if (!entry || (!entry.file && !entry.url)) { media.analysis = result; return result; }

  // --- audio path ---
  try {
    let pcmInfo = null;
    if (media.kind === 'audio') {
      const buf = entry.file ? await entry.file.arrayBuffer() : await (await fetch(entry.url)).arrayBuffer();
      pcmInfo = await decodePcm(buf);
    } else {
      const safe = 'an_' + media.id.replace(/[^a-z0-9]/gi, '') + '.' + (media.name.split('.').pop() || 'mp4').replace(/[^a-z0-9]/gi, '');
      const wav = safe + '.wav';
      const data = new Uint8Array(await entry.file.arrayBuffer());
      await ffw.writeFile(safe, data);
      try {
        await ffw.exec(extractAudioArgs(safe, wav));
        const wavData = await ffw.readFile(wav);
        pcmInfo = await decodePcm(wavData.buffer);
        result.hasAudio = true;
      } catch (e) {
        result.hasAudio = false; // no audio stream (or unreadable): motion-only
      } finally {
        ffw.deleteFile(safe); ffw.deleteFile(wav);
      }
    }
    if (pcmInfo) {
      result.hasAudio = true;
      result.duration = media.dur || pcmInfo.duration;
      const hop = media.kind === 'audio' ? 0.02 : 0.05;
      result.windows = loudnessWindows(pcmInfo.pcm, pcmInfo.sampleRate, hop);
      result.silences = silentRegions(result.windows, -45, 0.35);
      if (media.kind === 'audio') result.beats = detectBeats(result.windows);
      media.hasAudio = true;
    }
  } catch (e) {
    if (e.message === 'cancelled') throw e;
    // analysis is best-effort: a failed file scores neutrally downstream
  }
  if (ctl && ctl.cancelled) throw new Error('cancelled');

  // --- motion path (video only) ---
  if (media.kind === 'video' && entry.url && result.duration > 0) {
    try { result.motion = await sampleMotion(entry.url, result.duration, ctl); }
    catch (e) { if (e.message === 'cancelled') throw e; result.motion = []; }
  }
  result.complete = true;
  media.analysis = result;
  return result;
}

/* Beat analysis for a chosen music media (audio or a video's audio track). */
export async function analyseMusic(media, ctl) {
  const a = await analyseMedia(media, ctl);
  if (a.beats) return a.beats;
  if (a.windows && a.windows.length) {
    // Recompute at fine hop if windows were coarse: decode again is wasteful;
    // detectBeats works on whatever hop the windows carry.
    a.beats = detectBeats(a.windows);
    return a.beats;
  }
  return { bpm: 0, beats: [], strength: 0 };
}
