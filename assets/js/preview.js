/* CutMint preview engine.
   Two stacked video elements crossfade at transition boundaries (a single
   element cannot blend two clips); dip-to-black fades the front element.
   The music track plays through one audio element. Captions and text
   overlays are DOM layers rendered with the same style the export burns in. */
import { S, files, mediaById, clipStarts, clipLen, timelineDuration, audioSpan } from './state.js';
import { clamp } from './core.js';
import { adjToCss } from './filters.js';
import { canvasFitMath } from './ffargs.js';
import { activeWordIndexAt } from './captions.js';
const esc = (t) => String(t).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

export class Preview {
  constructor(els, onTick) {
    this.vA = els.videoA; this.vB = els.videoB; this.img = els.img;
    this.capEl = els.caption; this.textEl = els.text;
    this.mus = els.music;
    this.onTick = onTick || (() => {});
    this.playing = false;
    this.onEmptyPlay = null; // app wires this to the status bar
    this.t = 0;
    this.raf = null;
    this.lastTs = 0;
    this.curIdx = -1; this.nextIdx = -1; this.musKey = '';
    for (const v of [this.vA, this.vB]) { v.playsInline = true; v.preload = 'auto'; }
    this.mus.preload = 'auto';
  }

  duration() { return timelineDuration(); }

  _srcFor(clip) {
    const m = mediaById(clip.mediaId);
    const f = m && files.get(m.id);
    return { media: m, url: f ? f.url : null };
  }

  _loadVideo(el, clip, sourceTime) {
    const { media, url } = this._srcFor(clip);
    if (!media || !url || media.kind === 'image') { el.dataset.cid = ''; return false; }
    if (el.dataset.cid !== clip.id) {
      el.dataset.cid = clip.id;
      el.src = url;
      el.playbackRate = clip.speed || 1;
    }
    el.muted = !!clip.muted;
    el.volume = clamp(clip.volume ?? 1, 0, 1);
    if (Math.abs(el.currentTime - sourceTime) > 0.35) {
      try { el.currentTime = clamp(sourceTime, 0, Math.max(0, (media.dur || sourceTime) - 0.02)); } catch (e) {}
    }
    return true;
  }

  /* Position all layers at timeline time t. */
  render(t) {
    this.t = t;
    const starts = clipStarts();
    const dur = this.duration();
    // find current + next
    let cur = -1;
    for (let i = S.clips.length - 1; i >= 0; i--) if (t >= starts[i] - 1e-6) { cur = i; break; }
    if (!S.clips.length) { this._showEmpty(); this._overlays(t); return; }
    if (cur < 0) cur = 0;
    const clip = S.clips[cur];
    const local = t - starts[cur];
    const srcT = clip.in + local * (clip.speed || 1);
    const { media } = this._srcFor(clip);
    // front layer
    let frontOpacity = 1;
    if (media && media.kind === 'image') {
      this.img.style.display = 'block';
      const f = files.get(media.id);
      if (f && this.img.dataset.mid !== media.id) { this.img.dataset.mid = media.id; this.img.src = f.url; }
      this.vA.style.opacity = '0';
    } else {
      this.img.style.display = 'none';
      this._loadVideo(this.vA, clip, srcT);
      this.vA.style.opacity = '1';
    }
    // per-clip colour grade + focus crop (preview mirrors export)
    const adjCss = adjToCss(clip.adj);
    const stageEl = this.vA.parentElement;
    const cropFit = stageEl && stageEl.dataset.fit === 'crop';
    const applyLook = (el, cl) => {
      el.style.filter = adjToCss(cl.adj);
      if (cropFit) {
        const fx = ((cl.focusX ?? 0.5) * 100), fy = ((cl.focusY ?? 0.5) * 100);
        el.style.objectPosition = fx + '% ' + fy + '%';
        el.style.transformOrigin = fx + '% ' + fy + '%';
        el.style.transform = (cl.zoom && cl.zoom > 1) ? 'scale(' + cl.zoom + ')' : '';
      } else { el.style.objectPosition = ''; el.style.transform = ''; }
    };
    if (media && media.kind === 'image') applyLook(this.img, clip); else applyLook(this.vA, clip);
    this._canvasBg(media, srcT);
    // transition layer
    const nxt = cur + 1 < S.clips.length ? S.clips[cur + 1] : null;
    let backOpacity = 0;
    if (nxt && clip.transitionOut && clip.transitionOut !== 'none') {
      const d = Math.min(clip.transitionDur || 0.5, clipLen(clip) / 2, clipLen(nxt) / 2);
      const remain = clipLen(clip) - local;
      if (clip.transitionOut === 'fade' && remain < d && d > 0) {
        const k = 1 - remain / d; // 0..1 progress into the fade
        const nsrc = nxt.in + (local - (clipLen(clip) - d)) * (nxt.speed || 1);
        const nm = mediaById(nxt.mediaId);
        if (nm && nm.kind !== 'image') { this._loadVideo(this.vB, nxt, Math.max(nxt.in, nsrc)); this.vB.style.filter = adjToCss(nxt.adj); this.vB.style.opacity = String(k); backOpacity = k; }
        frontOpacity = 1;
      } else if (clip.transitionOut === 'black' && remain < d && d > 0) {
        const half = d / 2;
        frontOpacity = remain > half ? clamp((remain - half) / half, 0, 1) : 0;
        if (remain <= half) {
          const nsrc = nxt.in + (d - remain) * (nxt.speed || 1);
          const nm = mediaById(nxt.mediaId);
          if (nm && nm.kind !== 'image') { this._loadVideo(this.vB, nxt, Math.max(nxt.in, nsrc)); this.vB.style.opacity = String(clamp((half - remain) / half, 0, 1)); backOpacity = 1; }
        }
      }
    }
    this.vA.style.opacity = String(frontOpacity);
    if (!backOpacity) this.vB.style.opacity = '0';
    // play/pause the elements
    for (const [el, active] of [[this.vA, true], [this.vB, backOpacity > 0]]) {
      if (!el.dataset.cid) continue;
      if (this.playing && active) { el.play().catch(() => {}); }
      else if (!this.playing || !active) { try { el.pause(); } catch (e) {} }
    }
    this.curIdx = cur;
    this._music(t);
    this._overlays(t);
    if (t >= dur && dur > 0) this.pause();
  }

  /* Canvas background mirroring (pad presets only): the stage's bars
     show black / the chosen colour / a blurred copy of the user's own
     video — the same three modes ffargs bakes into the export. */
  _canvasBg(media, srcT) {
    const bg = document.getElementById('stageBg');
    if (!bg) return;
    const vid = document.getElementById('vidBg'), img = document.getElementById('imgBg');
    const stageEl = this.vA.parentElement;
    const cropFit = stageEl && stageEl.dataset.fit === 'crop';
    const mode = S.canvasBg || 'black';
    let show = false;
    if (!cropFit && media && mode !== 'black') {
      const fit = canvasFitMath(media.w, media.h, S.exportPreset || 'p720');
      show = fit.letterboxed;
    }
    if (!show) { bg.style.display = 'none'; return; }
    bg.style.display = 'block';
    if (mode === 'color') {
      bg.style.background = S.canvasColor || '#000000';
      vid.style.display = 'none'; img.style.display = 'none';
      return;
    }
    bg.style.background = '#000';
    const f = files.get(media.id);
    if (media.kind === 'image' && f) {
      vid.style.display = 'none'; img.style.display = 'block';
      if (img.dataset.mid !== media.id) { img.dataset.mid = media.id; img.src = f.url; }
    } else if (f) {
      img.style.display = 'none'; vid.style.display = 'block';
      if (vid.dataset.mid !== media.id) { vid.dataset.mid = media.id; vid.src = f.url; }
      if (Math.abs(vid.currentTime - srcT) > 0.6) { try { vid.currentTime = Math.max(0, srcT); } catch (e) {} }
      if (this.playing) vid.play().catch(() => {}); else { try { vid.pause(); } catch (e) {} }
    } else { bg.style.display = 'none'; }
  }

  _showEmpty() {
    const bg = document.getElementById('stageBg');
    if (bg) bg.style.display = 'none';
    this.vA.style.opacity = '0'; this.vB.style.opacity = '0';
    this.img.style.display = 'none';
    this.musKey = '';
    try { this.mus.pause(); } catch (e) {}
  }

  _music(t) {
    const act = S.audioClips.find(a => t >= a.start && t < a.start + audioSpan(a));
    const key = act ? act.id : '';
    if (key !== this.musKey) {
      this.musKey = key;
      if (!act) { try { this.mus.pause(); } catch (e) {} return; }
      const f = files.get(act.mediaId);
      if (!f) return;
      if (this.mus.dataset.mid !== act.mediaId) { this.mus.dataset.mid = act.mediaId; this.mus.src = f.url; }
      this.mus.loop = !!act.loop;
    }
    if (!act) return;
    const f = files.get(act.mediaId);
    if (!f) return;
    const srcLen = act.out - act.in;
    let off = t - act.start;
    if (act.loop && srcLen > 0) off = off % srcLen;
    const want = act.in + off;
    if (Math.abs(this.mus.currentTime - want) > 0.4) { try { this.mus.currentTime = want; } catch (e) {} }
    this.mus.volume = clamp(act.volume ?? 0.8, 0, 1);
    if (this.playing) this.mus.play().catch(() => {}); else this.mus.pause();
  }

  _overlays(t) {
    const cap = S.captions.find(c => t >= c.start && t < c.end);
    if (cap) {
      const st = S.capStyle;
      this.capEl.style.display = 'block';
      if (cap.words && cap.words.length && st.highlight) {
        const ai = activeWordIndexAt(cap, t);
        this.capEl.innerHTML = cap.words.map((w, i) =>
          i === ai ? '<span style="color:' + esc(st.highlightColor || '#A78BFA') + '">' + esc(w.w) + '</span>' : esc(w.w)
        ).join(' ');
      } else this.capEl.textContent = cap.text;
      this.capEl.style.fontSize = Math.max(13, st.size * 0.52) + 'px';
      this.capEl.style.fontWeight = st.bold === false ? '400' : '700';
      this.capEl.style.color = st.color;
      this.capEl.style.background = st.bg ? 'rgba(0,0,0,0.62)' : 'transparent';
      this.capEl.style.top = st.position === 'top' ? '5%' : st.position === 'middle' ? '44%' : 'auto';
      this.capEl.style.bottom = st.position === 'bottom' ? '6%' : 'auto';
    } else this.capEl.style.display = 'none';
    const tx = S.texts.find(x => t >= x.start && t < x.end);
    if (tx) {
      this.textEl.style.display = 'block';
      this.textEl.textContent = tx.text;
      this.textEl.style.fontSize = Math.max(14, tx.size * 0.55) + 'px';
      this.textEl.style.fontWeight = tx.fontWeight ? String(tx.fontWeight) : '800';
      this.textEl.style.color = tx.color || '#FFFFFF';
      if (tx.bg) {
        const hex = /^#([0-9a-f]{6})$/i.exec(tx.bgColor || '#000000');
        const a = tx.bgOpacity != null ? tx.bgOpacity : 0.62;
        this.textEl.style.background = hex ? `rgba(${parseInt(hex[1].slice(0,2),16)},${parseInt(hex[1].slice(2,4),16)},${parseInt(hex[1].slice(4,6),16)},${a})` : (tx.bgColor || '#000000');
        this.textEl.style.borderRadius = '6px';
      } else { this.textEl.style.background = 'transparent'; this.textEl.style.borderRadius = ''; }
      if (tx.letterSpacing) this.textEl.style.letterSpacing = (tx.letterSpacing * tx.size * 0.55) + 'px';
      this.textEl.style.top = tx.pos === 'top' ? '6%' : tx.pos === 'middle' ? '42%' : 'auto';
      this.textEl.style.bottom = tx.pos === 'bottom' ? '10%' : 'auto';
    } else this.textEl.style.display = 'none';
  }

  play() {
    if (this.playing) return;
    if (!S.clips.length) { if (this.onEmptyPlay) this.onEmptyPlay('Add clips to the timeline first — use + Timeline in the bin'); return; }
    if (this.t >= this.duration() - 0.03) this.t = 0;
    this.playing = true;
    this.lastTs = performance.now();
    const step = (ts) => {
      if (!this.playing) return;
      const dt = Math.min(0.1, (ts - this.lastTs) / 1000);
      this.lastTs = ts;
      this.t += dt;
      this.render(this.t);
      this.onTick(this.t, true);
      if (this.t < this.duration()) this.raf = requestAnimationFrame(step);
      else { this.playing = false; this.onTick(this.t, false); }
    };
    this.raf = requestAnimationFrame(step);
  }
  pause() {
    this.playing = false;
    if (this.raf) cancelAnimationFrame(this.raf);
    for (const v of [this.vA, this.vB]) { try { v.pause(); } catch (e) {} }
    try { this.mus.pause(); } catch (e) {}
    this.onTick(this.t, false);
  }
  seek(t) {
    this.t = clamp(t, 0, Math.max(0, this.duration()));
    this.render(this.t);
    this.onTick(this.t, this.playing);
  }
}
