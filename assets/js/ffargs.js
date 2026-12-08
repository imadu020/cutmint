/* CutMint FFmpeg argument builders — pure functions (no DOM, no wasm).
   The browser export feeds these exact argument arrays to FFmpeg.wasm;
   the Node/CLI proof runs the same arrays through system ffmpeg. */
import { clamp } from './core.js';

export const PRESETS = {
  p720:  { w: 1280, h: 720,  label: 'HD 720p — 16:9' },
  p1080: { w: 1920, h: 1080, label: 'Full HD 1080p — 16:9' },
  square:{ w: 1080, h: 1080, label: 'Square 1:1 (1080×1080)' },
  shorts:{ w: 1080, h: 1920, label: 'Shorts 9:16 (1080×1920)' }
};

/* Output dimensions for a preset — the render plan the export follows. */
export function presetDims(preset) {
  const p = PRESETS[preset] || PRESETS.p720;
  return { w: p.w, h: p.h };
}

/* Safe-zone guides for the editor preview, as fractions of the output
   frame (x/y/w/h in 0..1). Two standard broadcast zones — action-safe
   (3.5% inset) and title-safe (8% inset) — plus, on 9:16, the bottom
   strip where Shorts/Reels/TikTok put their own UI (captions, buttons),
   so text kept out of it stays readable on the platform. */
export function safeZoneRects(preset) {
  const rects = [
    { id: 'action', label: 'Action safe', x: 0.035, y: 0.035, w: 0.93, h: 0.93 },
    { id: 'title', label: 'Title safe', x: 0.08, y: 0.08, w: 0.84, h: 0.84 }
  ];
  if (preset === 'shorts') {
    rects.push({ id: 'ui-bottom', label: 'Platform UI — keep text above', x: 0, y: 0.78, w: 1, h: 0.22 });
  }
  if (preset === 'square') {
    rects.push({ id: 'ui-bottom', label: 'Platform UI — keep text above', x: 0, y: 0.86, w: 1, h: 0.14 });
  }
  return rects;
}

/* Video filter that fits source into the preset frame.
   Landscape presets: scale down + pad (letterbox).
   Shorts + Square: scale + centre-crop to fill the frame. */
export function fitFilter(preset) {
  const { w, h } = PRESETS[preset];
  if (preset === 'shorts' || preset === 'square') {
    return `scale=${w}:${h}:force_original_aspect_ratio=increase,crop=${w}:${h},setsar=1,fps=30,format=yuv420p`;
  }
  return `scale=${w}:${h}:force_original_aspect_ratio=decrease,pad=${w}:${h}:(ow-iw)/2:(oh-ih)/2,setsar=1,fps=30,format=yuv420p`;
}

function atempoChain(speed) {
  // atempo accepts 0.5..100 in modern ffmpeg, but chain 0.5..2 steps for safety.
  const parts = [];
  let s = speed;
  while (s > 2) { parts.push('atempo=2'); s /= 2; }
  while (s < 0.5) { parts.push('atempo=0.5'); s /= 0.5; }
  parts.push('atempo=' + s.toFixed(3));
  return parts.join(',');
}

/* Args to render ONE timeline clip into a uniform segment file.
   clip: {in,out,volume,muted,speed}; media: {kind}; srcName/outName are FS names. */
export function segmentArgs(clip, media, srcName, outName, preset) {
  const vf = [];
  if (clip.speed && clip.speed !== 1) vf.push(`setpts=PTS/${clip.speed}`);
  vf.push(fitFilter(preset));
  if (media.kind === 'image' || media.hasAudio === false) {
    return segmentArgsSilent(clip, media, srcName, outName, preset, vf);
  }
  const args = ['-ss', String(clip.in), '-to', String(clip.out), '-i', srcName];
  args.push('-vf', vf.join(','));
  const af = [];
  if (clip.speed && clip.speed !== 1) af.push(atempoChain(clip.speed));
  af.push('aresample=48000', 'aformat=channel_layouts=stereo');
  if (clip.muted) af.push('volume=0');
  else if (clip.volume !== undefined && clip.volume !== 1) af.push('volume=' + clamp(clip.volume, 0, 2));
  args.push('-af', af.join(','));
  args.push('-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k',
            '-video_track_timescale', '90000', '-shortest', outName);
  return args;
}

function segmentArgsSilent(clip, media, srcName, outName, preset, vf) {
  const len = (clip.out - clip.in) / (clip.speed || 1);
  const args = [];
  if (media.kind === 'image') args.push('-loop', '1', '-t', String(len.toFixed(3)), '-i', srcName);
  else args.push('-ss', String(clip.in), '-to', String(clip.out), '-i', srcName);
  args.push('-f', 'lavfi', '-t', String(len.toFixed(3)), '-i', 'anullsrc=r=48000:cl=stereo');
  args.push('-vf', vf.join(','), '-map', '0:v', '-map', '1:a',
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k',
            '-video_track_timescale', '90000', '-shortest', outName);
  return args;
}

/* Args to join rendered segments.
   segments: [{name, len, transitionOut, transitionDur}] (len = timeline seconds)
   Returns { args, duration } — uses xfade/acrossfade when any transition is
   set, otherwise the concat demuxer list (written by the caller as listName). */
export function joinArgs(segments, outName, listName) {
  const hasT = segments.some((s, i) => i < segments.length - 1 && s.transitionOut && s.transitionOut !== 'none');
  if (!hasT) {
    return { args: ['-f', 'concat', '-safe', '0', '-i', listName, '-c', 'copy', outName], duration: segments.reduce((a, s) => a + s.len, 0), mode: 'concat' };
  }
  const args = [];
  for (const s of segments) args.push('-i', s.name);
  const fc = [];
  let vLabel = '[0:v]', aLabel = '[0:a]';
  let acc = segments[0].len; // duration of the chain so far
  for (let i = 1; i < segments.length; i++) {
    const prev = segments[i - 1];
    const isT = prev.transitionOut && prev.transitionOut !== 'none';
    const d = isT ? Math.min(prev.transitionDur || 0.5, prev.len / 2, segments[i].len / 2) : 0;
    const vOut = `[v${i}]`, aOut = `[a${i}]`;
    if (isT && d > 0.05) {
      const offset = Math.max(0, acc - d);
      const xf = prev.transitionOut === 'black' ? 'fadeblack' : 'fade';
      fc.push(`${vLabel}[${i}:v]xfade=transition=${xf}:duration=${d.toFixed(3)}:offset=${offset.toFixed(3)}${vOut}`);
      fc.push(`${aLabel}[${i}:a]acrossfade=d=${d.toFixed(3)}${aOut}`);
      acc = acc - d + segments[i].len;
    } else {
      fc.push(`${vLabel}[${i}:v]concat=n=2:v=1:a=0${vOut}`);
      fc.push(`${aLabel}[${i}:a]concat=n=2:v=0:a=1${aOut}`);
      acc = acc + segments[i].len;
    }
    vLabel = vOut; aLabel = aOut;
  }
  args.push('-filter_complex', fc.join(';'), '-map', vLabel, '-map', aLabel,
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k', outName);
  return { args, duration: acc, mode: 'xfade' };
}

/* Args for the final pass: burn captions (ASS via libass when available,
   else PNG overlays), overlay text PNGs, mix the music bed with ducking.
   inputs: { base, music: [{name,start,in,out,volume,loop}]|null, assName|null,
             captionPngs: [{name,start,end}] , textPngs: [{name,start,end}] }
   Everything is optional; returns args array or null when nothing to do. */
export function finalPassArgs(inp, outName, totalDur) {
  const { base, music, assName, captionPngs = [], textPngs = [], duck = true, musicVolume = 1 } = inp;
  const pngs = [...captionPngs, ...textPngs];
  if (!music?.length && !assName && !pngs.length) return null;
  const args = ['-i', base];
  const fc = [];
  let vLabel = '[0:v]', aLabel = '[0:a]';
  // A bracketed label may only be -map'ed if a filter in fc actually
  // produces it. Track which streams the filtergraph outputs; a stream
  // with no filter must be mapped by its plain stream specifier
  // ('0:v' / '0:a') instead — '-map [0:a]' aborts ffmpeg with
  // "Output with label '0:a' does not exist".
  let vFiltered = false, aFiltered = false;
  let inputCount = 1; // input 0 = base
  // Music bed: each clip delayed to its start, then mixed.
  if (music && music.length) {
    const mLabels = [];
    music.forEach((m, i) => {
      const idx = inputCount++;
      if (m.loop) args.push('-stream_loop', '-1');
      args.push('-i', m.name);
      const span = m.span || (m.out - m.in);
      const parts = [`atrim=${m.in}:${(m.in + span).toFixed(3)}`, 'asetpts=PTS-STARTPTS', 'aresample=48000', 'aformat=channel_layouts=stereo'];
      if (m.volume !== undefined && m.volume !== 1) parts.push('volume=' + clamp(m.volume * musicVolume, 0, 2));
      else if (musicVolume !== 1) parts.push('volume=' + musicVolume);
      if (m.start > 0) parts.push(`adelay=${Math.round(m.start * 1000)}:all=1`);
      parts.push(`apad=whole_dur=${totalDur.toFixed(3)}`, `atrim=0:${totalDur.toFixed(3)}`);
      fc.push(`[${idx}:a]${parts.join(',')}[mus${i}]`);
      mLabels.push(`[mus${i}]`);
    });
    if (mLabels.length > 1) { fc.push(`${mLabels.join('')}amix=inputs=${mLabels.length}:duration=longest:normalize=0[musbed]`); }
    else fc.push(`${mLabels[0]}anull[musbed]`);
    if (duck) {
      fc.push(`${aLabel}asplit=2[mainA][scA]`);
      fc.push(`[musbed][scA]sidechaincompress=threshold=0.02:ratio=8:attack=200:release=900[ducked]`);
      fc.push(`[mainA][ducked]amix=inputs=2:duration=first:normalize=0[aout]`);
    } else {
      fc.push(`${aLabel}[musbed]amix=inputs=2:duration=first:normalize=0[aout]`);
    }
    aLabel = '[aout]';
    aFiltered = true;
  }
  // Text + caption PNG overlays.
  pngs.forEach((p, i) => {
    const idx = inputCount++;
    args.push('-i', p.name);
    const out = `[ov${i}]`;
    fc.push(`${vLabel}[${idx}:v]overlay=0:0:enable='between(t,${p.start.toFixed(3)},${p.end.toFixed(3)})'${out}`);
    vLabel = out;
    vFiltered = true;
  });
  // ASS caption burn-in last (libass renders in video space; file read from FS).
  if (assName) {
    fc.push(`${vLabel}subtitles=${assName}[vburn]`);
    vLabel = '[vburn]';
    vFiltered = true;
  }
  args.push('-filter_complex', fc.join(';'), '-map', vFiltered ? vLabel : '0:v', '-map', aFiltered ? aLabel : '0:a',
            '-c:v', 'libx264', '-preset', 'veryfast', '-crf', '20', '-c:a', 'aac', '-b:a', '160k',
            '-t', totalDur.toFixed(3), outName);
  return args;
}

/* Extract-audio args for analysis: mono 16 kHz WAV, capped for speed. */
export function extractAudioArgs(srcName, outName, capSec = 3600) {
  return ['-i', srcName, '-vn', '-ac', '1', '-ar', '16000', '-t', String(capSec), outName];
}
