/* CutMint preview engine.
   Two stacked video elements crossfade at transition boundaries (a single
   element cannot blend two clips); dip-to-black fades the front element.
   The music track plays through one audio element. Captions and text
   overlays are DOM layers rendered with the same style the export burns in. */
import { S, files, mediaById, clipStarts, clipLen, timelineDuration, audioSpan, changed } from './state.js';
import { clamp, transitionOverlap } from './core.js';
import { adjToCss, adjSvgParts } from './filters.js';
import { canvasFitMath, curveSourceAt, curveRateAt } from './ffargs.js';
import { activeWordIndexAt } from './captions.js';

/* Map a clip's timeline-local time to the source time the preview
   must show — the SAME map the export renders by: speed curves via
   ffargs.curveSourceAt (slice-table identical to the expansion),
   reverse by walking the span backwards. */
function mapSrcT(clip, local) {
  if (clip.reverse) return clip.out - local * (clip.speed || 1);
  return clip.in + curveSourceAt(clip, local);
}
function mapRate(clip, local) {
  if (clip.reverse) return clip.speed || 1;
  return curveRateAt(clip, local);
}
const esc = (t) => String(t).replace(/[&<>"]/g, ch => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[ch]));

export class Preview {
  constructor(els, onTick) {
    this.vA = els.videoA; this.vB = els.videoB; this.img = els.img;
    this.imgB = els.imgB || null;
    this.ovLayer = els.overlayLayer || null;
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

  _loadVideo(el, clip, sourceTime, local) {
    const { media, url } = this._srcFor(clip);
    if (!media || !url || media.kind === 'image') { el.dataset.cid = ''; return false; }
    if (el.dataset.cid !== clip.id) {
      el.dataset.cid = clip.id;
      el.src = url;
    }
    el.playbackRate = mapRate(clip, local || 0);
    el.muted = !!clip.muted;
    el.volume = clamp(clip.volume ?? 1, 0, 1);
    // Reversed clips are seek-scrubbed (an element cannot play
    // backwards), so they need a tight drift threshold; normal clips
    // free-run and only correct on coarse drift.
    const tol = clip.reverse ? 0.04 : 0.35;
    if (Math.abs(el.currentTime - sourceTime) > tol) {
      try { el.currentTime = clamp(sourceTime, 0, Math.max(0, (media.dur || sourceTime) - 0.02)); } catch (e) {}
    }
    return true;
  }

  /* Position all layers at timeline time t. */
  render(t) {
    this.t = t;
    const starts = clipStarts();
    const dur = this.duration();
    let cur = -1;
    for (let i = S.clips.length - 1; i >= 0; i--) if (t >= starts[i] - 1e-6) { cur = i; break; }
    if (!S.clips.length) { this._showEmpty(); this._overlays(t); this._imageOverlays(t); return; }
    if (cur < 0) cur = 0;

    /* Front/back assignment. Normally the front layer is the clip
       under the playhead. Inside a transition's overlap window the
       OUTGOING clip is still on screen with the incoming one
       blending over it, so the roles swap: front = outgoing (the
       previous clip, near its end), back = incoming (the current
       clip, near its start), progress k = local/d. (The overlap
       window belongs to the incoming clip's start in clipStarts()
       maths — checking only the outgoing clip's tail, the way a
       naive front=cur model does, can never fire.) */
    let front = { clip: S.clips[cur], local: t - starts[cur], idx: cur };
    let back = null, blendK = 0, blendType = null, blendD = 0;
    if (cur > 0) {
      const dIn = transitionOverlap(S.clips, cur - 1);
      if (dIn > 0 && front.local < dIn) {
        const prev = S.clips[cur - 1];
        back = { clip: front.clip, local: front.local, idx: cur };
        front = { clip: prev, local: clipLen(prev) - dIn + back.local, idx: cur - 1 };
        blendK = back.local / dIn;
        blendType = prev.transitionOut;
        blendD = dIn;
      }
    }
    const clip = front.clip;
    const local = front.local;
    const srcT = mapSrcT(clip, local);
    const { media } = this._srcFor(clip);
    const stageEl = this.vA.parentElement;
    const cropFit = stageEl && stageEl.dataset.fit === 'crop';

    /* Per-element look: CSS filter functions + (when temperature /
       tint / sharpen are active) the element's own SVG filter whose
       feColorMatrix carries the EXACT export channel gains and whose
       feConvolveMatrix carries PhotoMint's sharpen kernel — see
       filters.adjSvgParts. Plus focus-crop positioning and flips,
       mirroring segmentArgs (hflip/vflip run before the fit). */
    const applyLook = (el, cl, svgId) => {
      const parts = adjSvgParts(cl.adj);
      let filter = adjToCss(cl.adj);
      if (parts && svgId) {
        const svg = document.getElementById(svgId);
        if (svg) {
          const m = svg.querySelector('feColorMatrix');
          const k = svg.querySelector('feConvolveMatrix');
          if (m) m.setAttribute('values', parts.matrix);
          if (k) k.setAttribute('kernelMatrix', parts.kernel);
          filter = (filter === 'none' ? '' : filter + ' ') + 'url(#' + svgId + ')';
        }
      }
      el.style.filter = filter;
      const tf = [];
      if (cropFit) {
        const fx = ((cl.focusX ?? 0.5) * 100), fy = ((cl.focusY ?? 0.5) * 100);
        el.style.objectPosition = fx + '% ' + fy + '%';
        el.style.transformOrigin = fx + '% ' + fy + '%';
        if (cl.zoom && cl.zoom > 1) tf.push('scale(' + cl.zoom + ')');
      } else { el.style.objectPosition = ''; el.style.transformOrigin = ''; }
      if (cl.flipH) tf.push('scaleX(-1)');
      if (cl.flipV) tf.push('scaleY(-1)');
      el.style.transform = tf.join(' ');
      el.style.clipPath = '';
      el.style.zIndex = '';
    };

    // FRONT layer (video element or image element).
    const frontIsImg = !!(media && media.kind === 'image');
    const frontEl = frontIsImg ? this.img : this.vA;
    if (frontIsImg) {
      this.img.style.display = 'block';
      const f = files.get(media.id);
      if (f && this.img.dataset.mid !== media.id) { this.img.dataset.mid = media.id; this.img.src = f.url; }
      this.vA.style.opacity = '0';
    } else {
      this.img.style.display = 'none';
      this._loadVideo(this.vA, clip, srcT, local);
    }
    applyLook(frontEl, clip, frontIsImg ? 'adjSvgI' : 'adjSvgA');
    this._canvasBg(media, srcT);

    // BACK layer = the incoming clip, only inside the blend window.
    let backActive = false;
    let frontOpacity = 1;
    let backEl = null;
    if (stageEl) stageEl.style.background = '';
    if (back) {
      const nm = mediaById(back.clip.mediaId);
      const backIsImg = !!(nm && nm.kind === 'image');
      backEl = backIsImg ? this.imgB : this.vB;
      if (backEl) {
        backActive = true;
        if (backIsImg) {
          backEl.style.display = 'block';
          const f = files.get(nm.id);
          if (f && backEl.dataset.mid !== nm.id) { backEl.dataset.mid = nm.id; backEl.src = f.url; }
        } else {
          this._loadVideo(this.vB, back.clip, mapSrcT(back.clip, Math.max(0, back.local)), Math.max(0, back.local));
        }
        applyLook(backEl, back.clip, backIsImg ? 'adjSvgI2' : 'adjSvgB');
        const type = blendType;
        const k = blendK;
        const pct = (v) => Math.round(v * 1000) / 10 + '%';
        backEl.style.opacity = '1';
        frontEl.style.zIndex = '2'; backEl.style.zIndex = '1';
        if (type === 'fade' || type === 'dissolve' || type === 'pixelize') {
          // pixelize has no CSS equivalent — it previews as a fade;
          // the export renders the real pixelize xfade.
          backEl.style.opacity = String(k);
        } else if (type === 'black' || type === 'white') {
          if (type === 'white' && stageEl) stageEl.style.background = '#fff';
          if (k < 0.5) { frontOpacity = clamp(1 - k * 2, 0, 1); backEl.style.opacity = '0'; }
          else backEl.style.opacity = String(clamp((k - 0.5) * 2, 0, 1));
        } else if (type === 'wipeleft') backEl.style.clipPath = 'inset(0 0 0 ' + pct(1 - k) + ')';
        else if (type === 'wiperight') backEl.style.clipPath = 'inset(0 ' + pct(1 - k) + ' 0 0)';
        else if (type === 'wipeup') backEl.style.clipPath = 'inset(' + pct(1 - k) + ' 0 0 0)';
        else if (type === 'wipedown') backEl.style.clipPath = 'inset(0 0 ' + pct(1 - k) + ' 0)';
        else if (type === 'slideleft') backEl.style.transform = (backEl.style.transform ? backEl.style.transform + ' ' : '') + 'translateX(' + pct(1 - k) + ')';
        else if (type === 'slideright') backEl.style.transform = (backEl.style.transform ? backEl.style.transform + ' ' : '') + 'translateX(-' + pct(1 - k) + ')';
        else if (type === 'slideup') backEl.style.transform = (backEl.style.transform ? backEl.style.transform + ' ' : '') + 'translateY(' + pct(1 - k) + ')';
        else if (type === 'slidedown') backEl.style.transform = (backEl.style.transform ? backEl.style.transform + ' ' : '') + 'translateY(-' + pct(1 - k) + ')';
        else if (type === 'circleopen' || type === 'radial') {
          backEl.style.zIndex = '3'; frontEl.style.zIndex = '2';
          backEl.style.clipPath = 'circle(' + pct(k * 0.75) + ' at 50% 50%)';
        } else if (type === 'circleclose') {
          frontEl.style.clipPath = 'circle(' + pct((1 - k) * 0.75) + ' at 50% 50%)';
        }
      }
    }
    if (!backActive) {
      this.vB.style.opacity = '0';
      if (this.imgB) { this.imgB.style.opacity = '0'; this.imgB.style.display = 'none'; }
    }
    // Clip fade in/out (suppressed while a transition owns the
    // window — the transition IS the fade there).
    let fadeK = 1;
    const lenA = clipLen(clip);
    if (!backActive && clip.fadeIn && local < clip.fadeIn) {
      fadeK = Math.min(fadeK, clamp(local / clip.fadeIn, 0, 1));
    }
    if (!backActive && clip.fadeOut && lenA - local < clip.fadeOut) {
      fadeK = Math.min(fadeK, clamp((lenA - local) / clip.fadeOut, 0, 1));
    }
    frontEl.style.opacity = String(frontOpacity * fadeK);
    // Play/pause the elements (reversed clips never free-run: they
    // are scrubbed by the seek in _loadVideo on every frame).
    for (const [el, active, cl] of [[this.vA, !frontIsImg, clip], [this.vB, backActive && backEl === this.vB, back && back.clip]]) {
      if (!el.dataset.cid) continue;
      if (this.playing && active && !(cl && cl.reverse)) { el.play().catch(() => {}); }
      else { try { el.pause(); } catch (e) {} }
    }
    this.curIdx = cur;
    this._music(t);
    this._overlays(t);
    this._imageOverlays(t);
    if (t >= dur && dur > 0) this.pause();
  }

  /* Image overlays (logos / stickers / PIP stills): absolutely
     positioned <img>s over the stage, draggable. Geometry mirrors
     export.js exactly: width = scale × frame width; left/top are
     the overlay's x/y fractions of the FREE space (frame minus the
     overlay's own size), so x=0 pins left, x=1 pins right. */
  _imageOverlays(t) {
    const layer = this.ovLayer;
    if (!layer) return;
    const stageEl = this.vA.parentElement;
    const rect = stageEl.getBoundingClientRect();
    const seen = new Set();
    for (const ov of (S.overlays || [])) {
      if (t < ov.start || t >= ov.end) continue;
      const m = mediaById(ov.mediaId);
      const f = m && files.get(m.id);
      if (!m || !f || m.kind !== 'image') continue;
      seen.add(ov.id);
      let el = layer.querySelector('[data-ov="' + ov.id + '"]');
      if (!el) {
        el = document.createElement('img');
        el.dataset.ov = ov.id;
        el.alt = '';
        el.draggable = false;
        el.addEventListener('pointerdown', (e) => this._ovDragStart(e, ov.id));
        layer.appendChild(el);
      }
      if (el.dataset.mid !== m.id) { el.dataset.mid = m.id; el.src = f.url; }
      const wPx = ov.scale * rect.width;
      const hPx = (m.w && m.h) ? wPx * (m.h / m.w) : wPx;
      el.style.width = wPx + 'px';
      el.style.left = (ov.x * Math.max(0, rect.width - wPx)) + 'px';
      el.style.top = (ov.y * Math.max(0, rect.height - hPx)) + 'px';
      el.style.opacity = String(ov.opacity === undefined ? 1 : ov.opacity);
      el.classList.toggle('sel', !!(S.selected && S.selected.type === 'overlay' && S.selected.id === ov.id));
    }
    for (const el of [...layer.children]) if (!seen.has(el.dataset.ov)) el.remove();
  }

  _ovDragStart(e, id) {
    e.preventDefault();
    const ov = (S.overlays || []).find(o => o.id === id);
    const layer = this.ovLayer;
    if (!ov || !layer) return;
    S.selected = { type: 'overlay', id };
    changed();
    const el = layer.querySelector('[data-ov="' + id + '"]');
    const stageEl = this.vA.parentElement;
    const m = mediaById(ov.mediaId);
    const startX = e.clientX, startY = e.clientY;
    const ox = ov.x, oy = ov.y;
    const move = (ev) => {
      const rect = stageEl.getBoundingClientRect();
      const wPx = ov.scale * rect.width;
      const hPx = (m && m.w && m.h) ? wPx * (m.h / m.w) : wPx;
      const freeW = Math.max(1, rect.width - wPx), freeH = Math.max(1, rect.height - hPx);
      ov.x = clamp(ox + (ev.clientX - startX) / freeW, 0, 1);
      ov.y = clamp(oy + (ev.clientY - startY) / freeH, 0, 1);
      if (el) {
        el.style.left = (ov.x * freeW) + 'px';
        el.style.top = (ov.y * freeH) + 'px';
      }
    };
    const up = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      changed();
    };
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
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
    if (this.imgB) this.imgB.style.display = 'none';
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
