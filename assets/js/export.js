/* CutMint export: render the timeline to a downloadable MP4, fully in the
   browser with FFmpeg.wasm. Segments are normalised, joined (concat or
   xfade), the music bed is mixed with optional ducking, and captions/text
   are burned in via canvas-rendered PNG overlays (identical styling to
   the preview). PNG overlays are ALWAYS the caption path here — never
   libass: the pinned @ffmpeg/core wasm build ships no font provider, so
   its subtitles filter silently renders zero caption pixels while the
   export "succeeds" (the ClipMint defect). See the note at the caption
   block in runExport. */
import { S, mediaById, clipLen } from './state.js';
import { clamp } from './core.js';
import { segmentArgs, joinArgs, finalPassArgs, expandSpeedCurve, PRESETS, targetSizePlan, compressArgs } from './ffargs.js';
import * as ffw from './ffwrap.js';
import { mediaBytes } from './analysis.js';
import { captionFramePlan, drawWordCaptionPng } from './captions.js';
import { drawStyledTextPng } from './textstyles.js';

function extOf(name, fallback) {
  const e = (String(name).split('.').pop() || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  return e && e.length <= 5 ? e : fallback;
}

function wrapText(ctx, text, maxW) {
  const words = String(text).split(/\s+/);
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (ctx.measureText(test).width > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}

async function canvasPng(draw, W, H) {
  const c = document.createElement('canvas');
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  draw(ctx, W, H);
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}

function drawCaptionPng(cap, style, W, H) {
  return canvasPng((ctx) => {
    const scale = H / 720;
    const fs = style.size * scale;
    ctx.font = `${style.bold === false ? 400 : 700} ${fs}px Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    const lines = wrapText(ctx, cap.text.replace(/\n/g, ' '), W * 0.88);
    const lh = fs * 1.25, blockH = lines.length * lh + fs * 0.5;
    let cy = style.position === 'top' ? H * 0.07 + blockH / 2 : style.position === 'middle' ? H / 2 : H * 0.93 - blockH / 2;
    if (style.bg) {
      const wMax = Math.max(...lines.map(l => ctx.measureText(l).width)) + fs * 0.9;
      ctx.fillStyle = 'rgba(0,0,0,0.62)';
      ctx.beginPath();
      ctx.roundRect(W / 2 - wMax / 2, cy - blockH / 2, wMax, blockH, fs * 0.25);
      ctx.fill();
    }
    ctx.fillStyle = style.color;
    lines.forEach((l, i) => ctx.fillText(l, W / 2, cy - blockH / 2 + lh * (i + 0.5) + fs * 0.25));
  }, W, H);
}

function drawTextPng(tx, W, H) {
  return canvasPng((ctx) => {
    const scale = H / 720;
    const fs = (tx.size || 44) * scale;
    ctx.font = `800 ${fs}px Arial, sans-serif`;
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.shadowColor = 'rgba(0,0,0,0.55)'; ctx.shadowBlur = fs * 0.18; ctx.shadowOffsetY = fs * 0.05;
    const lines = wrapText(ctx, tx.text, W * 0.9);
    const lh = fs * 1.22;
    const y0 = tx.pos === 'top' ? H * 0.1 : tx.pos === 'middle' ? H / 2 - (lines.length * lh) / 2 : H * 0.86 - lines.length * lh;
    ctx.fillStyle = tx.color || '#FFFFFF';
    lines.forEach((l, i) => ctx.fillText(l, W / 2, y0 + lh * (i + 0.5)));
  }, W, H);
}

export async function runExport({ preset, burnCaptions, duck, filename, ui, normalize = false, sizeTargetMB = 0 }) {
  const { w: W, h: H } = PRESETS[preset]; // PRESETS keys are lowercase w/h — the old {W,H} destructure was undefined, making every caption/text PNG a 0x0 canvas (toBlob -> null crash in the browser export path)
  const setP = (frac, label) => ui.progress(clamp(frac, 0, 1), label);
  const totalDur = S.clips.reduce((a, c) => a + clipLen(c), 0);
  if (!totalDur) throw new Error('The timeline is empty — add clips first.');
  ffw.setProgress(null);
  setP(0.01, 'Loading the video engine (one-time download, ~32 MB)…');
  await ffw.loadEngine();
  const written = [];
  const write = async (name, data) => { await ffw.writeFile(name, data); written.push(name); };

  try {
    // 1) inputs
    const mediaIndex = new Map();
    const usedMedia = [...new Set([...S.clips.map(c => c.mediaId), ...S.audioClips.map(a => a.mediaId), ...(S.overlays || []).map(o => o.mediaId)])];
    let n = 0;
    for (const mid of usedMedia) {
      const m = mediaById(mid);
      if (!m) throw new Error('A timeline file is missing — re-link it in the bin.');
      const name = `in${n}.${extOf(m.name, m.kind === 'audio' ? 'mp3' : 'mp4')}`;
      await write(name, await mediaBytes(m));
      mediaIndex.set(mid, name);
      n++;
      setP(0.03 + 0.05 * (n / usedMedia.length), 'Preparing ' + m.name + '…');
    }

    // 2) segments — a clip with a speed curve expands into
    // constant-speed sub-segments (ffargs.expandSpeedCurve; the
    // expansion is duration-normalised, so the joined duration and
    // every later caption/text time stay exactly as the timeline
    // shows). The clip's transition lives on its LAST sub-segment.
    const segInfos = [];
    const renderJobs = [];
    S.clips.forEach((clip, ci) => {
      const subs = expandSpeedCurve(clip);
      subs.forEach((sub, si) => renderJobs.push({ sub, clip, ci, first: si === 0, last: si === subs.length - 1, multi: subs.length > 1 }));
    });
    for (let j = 0; j < renderJobs.length; j++) {
      const { sub, clip, ci, first, last, multi } = renderJobs[j];
      const m = mediaById(clip.mediaId);
      const out = `seg${j}.mp4`;
      setP(0.08 + 0.55 * (j / renderJobs.length), `Rendering clip ${ci + 1} of ${S.clips.length}…`);
      ffw.setProgress(({ time }) => {
        const len = clipLen(sub);
        if (len > 0) setP(0.08 + 0.55 * ((j + Math.min(1, time / 1e6 / len)) / renderJobs.length), `Rendering clip ${ci + 1} of ${S.clips.length}…`);
      });
      // A curve expansion renders one clip as several sub-segments:
      // the clip's fades belong to its true edges only (fade-in on the
      // first sub-segment, fade-out on the last); flips/reverse/grade
      // ride on every sub-segment via the spread in expandSpeedCurve.
      const segClip = multi
        ? { ...sub, fadeIn: first ? clip.fadeIn : 0, fadeOut: last ? clip.fadeOut : 0 }
        : sub;
      await ffw.exec(segmentArgs(segClip, { kind: m.kind, hasAudio: m.hasAudio !== false, w: m.w, h: m.h }, mediaIndex.get(clip.mediaId), out, preset,
        { canvasBg: S.canvasBg, canvasColor: S.canvasColor }));
      written.push(out);
      segInfos.push({
        name: out, len: clipLen(sub),
        transitionOut: last ? clip.transitionOut : 'none',
        transitionDur: last ? clip.transitionDur : 0
      });
    }
    ffw.setProgress(null);

    // 3) join
    setP(0.66, 'Joining clips…');
    const join = joinArgs(segInfos, 'joined.mp4', 'list.txt');
    if (join.mode === 'concat') {
      await write('list.txt', new TextEncoder().encode(segInfos.map(s => `file '${s.name}'`).join('\n')));
    }
    await ffw.exec(join.args);
    written.push('joined.mp4');
    let current = 'joined.mp4';
    const joinedDur = join.duration;

    // 4) final pass (music + captions + text)
    const music = S.audioClips.map((a, i) => ({
      name: mediaIndex.get(a.mediaId), in: a.in, out: a.out, span: a.span || (a.out - a.in),
      start: a.start, volume: a.volume, loop: a.loop, fadeIn: a.fadeIn || 0, fadeOut: a.fadeOut || 0
    }));
    /* Image overlays: geometry in output pixels, mirroring the stage
       preview exactly (width = scale × frame width; x/y are
       fractions of the free space, so 0 pins an edge, 1 the other). */
    const overlayArgs = (S.overlays || []).map(o => {
      const m = mediaById(o.mediaId);
      const wPx = Math.max(2, Math.round(o.scale * W));
      const hPx = (m && m.w && m.h) ? wPx * (m.h / m.w) : wPx;
      return {
        name: mediaIndex.get(o.mediaId), w: wPx,
        x: o.x * Math.max(0, W - wPx), y: o.y * Math.max(0, H - hPx),
        opacity: o.opacity === undefined ? 1 : o.opacity, start: o.start, end: o.end
      };
    }).filter(o => o.name);
    /* Captions ALWAYS take the PNG-overlay path in the browser engine —
       never libass. probeFilters() reports a subtitles filter in the
       pinned @ffmpeg/core 0.12.10 wasm build, but that libass has NO font
       provider and renders zero caption pixels: the export succeeds with
       silently NO captions burned in. PNG overlays are verified to draw
       real pixels in wasm, so they are the only truthful path here.
       (finalPassArgs still supports ASS for the system-ffmpeg tooling,
       which uses its own path and a libass with real fonts.) */
    const assName = null;
    const captionPngs = [], textPngs = [];
    /* Frame plan (captions.js): plain cues -> one PNG via drawCaptionPng
       (unchanged path); word-timed cues -> one PNG PER WORD via
       drawWordCaptionPng with that word highlighted. Word frames are
       capped by the plan (240) and truncation is reported, never silent. */
    let captionsTruncated = false;
    if (burnCaptions && S.captions.length) {
      const plan = captionFramePlan(S.captions.slice(0, 200));
      captionsTruncated = plan.truncated || S.captions.length > 200;
      for (let i = 0; i < plan.frames.length; i++) {
        const f = plan.frames[i];
        const cue = S.captions[f.cueIndex];
        const name = `cap${i}.png`;
        await write(name, f.plain
          ? await drawCaptionPng(cue, S.capStyle, W, H)
          : await drawWordCaptionPng(cue, f.activeWordIndex, S.capStyle, W, H));
        captionPngs.push({ name, start: f.start, end: f.end });
      }
    }
    for (let i = 0; i < S.texts.length; i++) {
      const name = `txt${i}.png`;
      const tx = S.texts[i];
      await write(name, tx.styleId ? await drawStyledTextPng(tx, W, H) : await drawTextPng(tx, W, H));
      textPngs.push({ name, start: tx.start, end: tx.end, anim: (tx.anim && typeof tx.anim === 'object') ? tx.anim : null });
    }
    const fp = finalPassArgs({ base: current, music, assName, captionPngs, textPngs, duck, overlays: overlayArgs, normalize }, 'final.mp4', joinedDur);
    if (fp) {
      setP(0.8, 'Mixing music and burning captions…');
      ffw.setProgress(({ time }) => setP(0.8 + 0.15 * Math.min(1, time / 1e6 / Math.max(1, joinedDur)), 'Mixing music and burning captions…'));
      await ffw.exec(fp);
      ffw.setProgress(null);
      written.push('final.mp4');
      current = 'final.mp4';
    }

    // 5) optional target-size compression (WhatsApp / slow internet).
    // Fully local re-encode of the finished edit. If the render is
    // already under the cap we keep it untouched (better quality,
    // faster); otherwise encode to the plan, check the REAL bytes,
    // and retry once lower if x264 overshot — the size we report is
    // the size of the file that actually downloads.
    let sizeNote = '';
    const targetMB = [16, 25, 50].includes(+sizeTargetMB) ? +sizeTargetMB : 0;
    if (targetMB) {
      const before = await ffw.readFile(current);
      if (before.length <= targetMB * 1000000) {
        sizeNote = ` Already under ${targetMB} MB, so no compression was needed.`;
      } else {
        let scale = 1, done = false;
        for (let attempt = 0; attempt < 2 && !done; attempt++) {
          const plan = targetSizePlan(targetMB, joinedDur, preset, scale);
          setP(0.93, `Compressing for WhatsApp / slow internet — aiming under ${targetMB} MB (${plan.w}×${plan.h}, ${plan.videoKbps} kbps video)…`);
          ffw.setProgress(({ time }) => setP(0.93 + 0.04 * Math.min(1, time / 1e6 / Math.max(1, joinedDur)), `Compressing to under ${targetMB} MB…`));
          const outName = attempt ? 'compressed2.mp4' : 'compressed.mp4';
          await ffw.exec(compressArgs(current, outName, plan));
          ffw.setProgress(null);
          written.push(outName);
          const data = await ffw.readFile(outName);
          if (data.length <= targetMB * 1000000 || attempt === 1) {
            current = outName; done = true;
            sizeNote = data.length <= targetMB * 1000000
              ? ` Compressed locally to ${(data.length / 1000000).toFixed(1)} MB (under your ${targetMB} MB target).`
              : ` Compressed locally to ${(data.length / 1000000).toFixed(1)} MB — still over ${targetMB} MB after two tries; trim the video or pick a bigger target.`;
          } else {
            scale = Math.max(0.2, (targetMB * 1000000 / data.length) * 0.97);
          }
        }
      }
    }

    // 6) download
    setP(0.97, 'Preparing download…');
    const data = await ffw.readFile(current);
    const blob = new Blob([data.buffer], { type: 'video/mp4' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    const dlName = filename || 'cutmint-video.mp4';
    a.download = dlName.toLowerCase().endsWith('.mp4') ? dlName : dlName + '.mp4';
    a.click();
    /* Sponsored link: the site's Smartlink (same URL as the footer
       "Sponsored" link). Opens once per session in a new tab, only after
       the download has started — it never blocks or delays the export. */
    try {
      if (!sessionStorage.getItem('cm-smartlink')) {
        sessionStorage.setItem('cm-smartlink', '1');
        window.open('https://araplhn.org/4/3d489432820a54451eb9d65c98808cec', '_blank', 'noopener');
      }
    } catch (e) { /* storage or popups unavailable — download already underway */ }
    setTimeout(() => URL.revokeObjectURL(a.href), 8000);
    if (captionsTruncated) {
      setP(1, `Done — your MP4 is downloading.${sizeNote} Warning: some caption frames were not burned in (200-cue / 240-word-frame caps) — split the project to include them all.`);
    } else {
      setP(1, 'Done — your MP4 is downloading.' + sizeNote);
    }
    return { duration: joinedDur, size: blob.size, usedAss: false, sizeTargetMB: targetMB, sizeNote };
  } finally {
    for (const f of written) ffw.deleteFile(f);
    ffw.setProgress(null);
  }
}
