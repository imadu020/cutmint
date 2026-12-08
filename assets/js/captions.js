/* CutMint captions: list + SRT import/export + style controls +
   speech-recognition auto-captions (Web Speech API). */
import { S, uid, changed, clipStarts, clipLen } from './state.js';
import { parseSrt, toSrt, clamp, fmtClock, applyCaptionPreset, CAPTION_STYLE_PRESETS } from './core.js';
import { escapeHtml } from './timeline.js';

export function renderCaptionsPanel(root, preview, status) {
  const list = root.querySelector('#capList');
  list.innerHTML = S.captions.map(c => {
    const sel = S.selected && S.selected.type === 'caption' && S.selected.id === c.id ? ' sel' : '';
    return `<button class="cap-row${sel}" data-id="${c.id}"><span class="cap-time">${fmtClock(c.start)}</span><span class="cap-text">${escapeHtml(c.text.split('\n')[0])}</span></button>`;
  }).join('') || '<p class="bin-empty">No captions yet. Add one at the playhead, import an .srt, or use speech captions.</p>';
  list.querySelectorAll('.cap-row').forEach(row => row.addEventListener('click', () => {
    const c = S.captions.find(x => x.id === row.dataset.id);
    if (c) { S.selected = { type: 'caption', id: c.id }; preview.seek(c.start); changed(); }
  }));

  const st = S.capStyle;
  const size = root.querySelector('#capSize'), color = root.querySelector('#capColor'),
        bg = root.querySelector('#capBg'), pos = root.querySelector('#capPos'),
        preset = root.querySelector('#capPreset');
  if (size) { size.value = st.size; color.value = st.color; bg.checked = !!st.bg; pos.value = st.position; }
  if (preset) preset.value = (st.preset && CAPTION_STYLE_PRESETS[st.preset]) ? st.preset : 'classic';
}

export function wireCaptionsPanel(root, preview, status) {
  const st = S.capStyle;
  const upd = () => { preview.render(preview.t); changed(); };
  root.querySelector('#capSize').addEventListener('input', e => { st.size = +e.target.value; upd(); });
  root.querySelector('#capColor').addEventListener('input', e => { st.color = e.target.value; upd(); });
  root.querySelector('#capBg').addEventListener('change', e => { st.bg = e.target.checked; upd(); });
  root.querySelector('#capPos').addEventListener('change', e => { st.position = e.target.value; upd(); });
  const presetSel = root.querySelector('#capPreset');
  if (presetSel) presetSel.addEventListener('change', e => {
    if (!e.target.value) return;
    Object.assign(S.capStyle, applyCaptionPreset(S.capStyle, e.target.value));
    upd();
  });
  root.querySelector('#capAdd').addEventListener('click', () => {
    const t = preview.t;
    const c = { id: uid('cap'), start: Math.round(t * 10) / 10, end: Math.round((t + 2.5) * 10) / 10, text: 'Caption text' };
    S.captions.push(c); S.captions.sort((a, b) => a.start - b.start);
    S.selected = { type: 'caption', id: c.id };
    changed();
  });
  root.querySelector('#capSrtImport').addEventListener('change', async e => {
    const f = e.target.files[0];
    if (!f) return;
    const caps = parseSrt(await f.text());
    for (const c of caps) S.captions.push({ id: uid('cap'), ...c });
    S.captions.sort((a, b) => a.start - b.start);
    status(caps.length + ' captions imported from ' + f.name + '.');
    e.target.value = '';
    changed();
  });
  root.querySelector('#capSrtExport').addEventListener('click', () => {
    if (!S.captions.length) { status('No captions to export yet'); return; }
    const blob = new Blob([toSrt(S.captions)], { type: 'text/plain' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob); a.download = 'captions.srt'; a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 4000);
    status('captions.srt downloaded — ' + S.captions.length + ' cue' + (S.captions.length > 1 ? 's' : '') + '.');
  });
}

/* ---------- Speech captions (Web Speech API) ----------
   Honest mechanics: the browser's recogniser listens through the microphone
   while the selected clip plays out loud. It cannot read a file directly.
   Timings are estimates from when each phrase was heard — cues stay editable. */
export const speechAvailable = () => !!(window.SpeechRecognition || window.webkitSpeechRecognition);

export function startSpeechCaptions({ clipId, lang, preview, status, onState }) {
  const SR = window.SpeechRecognition || window.webkitSpeechRecognition;
  if (!SR) { status('Speech recognition is not available in this browser. Chrome on desktop supports it best.'); return null; }
  const idx = S.clips.findIndex(c => c.id === clipId);
  if (idx < 0) { status('Pick a timeline clip first.'); return null; }
  const clip = S.clips[idx];
  const start = clipStarts()[idx];
  const end = start + clipLen(clip);
  const rec = new SR();
  rec.continuous = true; rec.interimResults = false; rec.lang = lang || 'en-US';
  let running = true, t0 = null, lastEnd = start;
  preview.seek(start);
  preview.play();
  t0 = performance.now();
  const poll = setInterval(() => {
    if (!running) { clearInterval(poll); return; }
    if (preview.t >= end - 0.05 || !preview.playing) stop();
  }, 250);
  rec.onresult = (ev) => {
    for (let i = ev.resultIndex; i < ev.results.length; i++) {
      const r = ev.results[i];
      if (!r.isFinal) continue;
      const text = r[0].transcript.trim();
      if (!text) continue;
      const now = start + (performance.now() - t0) / 1000;
      const cueEnd = clamp(now, lastEnd + 0.4, end);
      const words = text.split(/\s+/).length;
      const est = clamp(words / 2.6, 0.8, Math.max(0.8, cueEnd - lastEnd));
      const cue = { id: uid('cap'), start: Math.round(Math.max(lastEnd, cueEnd - est) * 10) / 10, end: Math.round(cueEnd * 10) / 10, text };
      S.captions.push(cue); S.captions.sort((a, b) => a.start - b.start);
      lastEnd = cueEnd;
      changed();
    }
  };
  rec.onend = () => { if (running) { try { rec.start(); } catch (e) {} } };
  rec.onerror = (e) => {
    if (!running) return;
    if (e.error === 'not-allowed' || e.error === 'service-not-allowed') {
      status('Microphone permission was blocked — speech captions need mic access because the browser listens while the clip plays.');
    } else {
      status('Speech captions stopped (' + (e.error || 'unknown error') + ') — the recogniser is no longer listening. Cues captured so far are kept.');
    }
    stop(true);
  };
  function stop(quiet) {
    if (!running) return;
    running = false;
    clearInterval(poll);
    try { rec.stop(); } catch (e) {}
    preview.pause();
    if (!quiet) status('Speech captions finished for this clip. Check the cues on the caption track — timings are approximate, drag to fix.');
    if (onState) onState(false);
  }
  try { rec.start(); } catch (e) { status('Could not start speech recognition: ' + e.message); return null; }
  if (onState) onState(true);
  return { stop };
}
