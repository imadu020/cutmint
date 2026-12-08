/* CutMint preview engine.
   Two stacked video elements crossfade at transition boundaries (a single
   element cannot blend two clips); dip-to-black fades the front element.
   The music track plays through one audio element. Captions and text
   overlays are DOM layers rendered with the same style the export burns in. */
import { S, files, mediaById, clipStarts, clipLen, timelineDuration, audioSpan } from './state.js';
import { clamp } from './core.js';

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
        if (nm && nm.kind !== 'image') { this._loadVideo(this.vB, nxt, Math.max(nxt.in, nsrc)); this.vB.style.opacity = String(k); backOpacity = k; }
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

  _showEmpty() {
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
      this.capEl.textContent = cap.text;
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
      this.textEl.style.color = tx.color || '#FFFFFF';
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
