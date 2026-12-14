/* CutMint timeline UI: ruler + video / music / caption / text tracks.
   Pointer interactions: click = select, drag body = move/reorder,
   edge handles = trim. All edits mutate state and fire changed(). */
import { S, mediaById, clipStarts, clipLen, timelineDuration, audioSpan, changed } from './state.js';
import { clamp, fmtClock } from './core.js';
import { gridBeats, snapCut } from './beatgrid.js';

export class Timeline {
  constructor(root, preview) {
    this.root = root;
    this.preview = preview;
    this.px = 14; // px per second
    this.build();
  }

  build() {
    this.root.innerHTML = `
      <div class="tl-tools">
        <label>Zoom <input type="range" id="tlZoom" min="2" max="80" value="14"></label>
        <button class="mini" id="tlFit" type="button">Fit</button>
        <span class="tl-dur" id="tlDur"></span>
      </div>
      <div class="tl-scroll" id="tlScroll">
        <div class="tl-inner" id="tlInner">
          <div class="tl-ruler" id="tlRuler"></div>
          <div class="tl-track" data-track="video"><div class="tl-label">Video</div><div class="tl-lane" id="laneVideo"></div></div>
          <div class="tl-track" data-track="overlay"><div class="tl-label">Overlay</div><div class="tl-lane" id="laneOverlay"></div></div>
          <div class="tl-track" data-track="audio"><div class="tl-label">Music</div><div class="tl-lane" id="laneAudio"></div></div>
          <div class="tl-track" data-track="caption"><div class="tl-label">Captions</div><div class="tl-lane" id="laneCap"></div></div>
          <div class="tl-track" data-track="text"><div class="tl-label">Text</div><div class="tl-lane" id="laneText"></div></div>
          <div class="tl-beats" id="tlBeats"></div>
          <div class="tl-playhead" id="tlHead"></div>
        </div>
      </div>`;
    this.el = {
      zoom: this.root.querySelector('#tlZoom'), dur: this.root.querySelector('#tlDur'),
      scroll: this.root.querySelector('#tlScroll'), inner: this.root.querySelector('#tlInner'),
      ruler: this.root.querySelector('#tlRuler'), head: this.root.querySelector('#tlHead'),
      beats: this.root.querySelector('#tlBeats'),
      video: this.root.querySelector('#laneVideo'), audio: this.root.querySelector('#laneAudio'),
      overlay: this.root.querySelector('#laneOverlay'),
      cap: this.root.querySelector('#laneCap'), text: this.root.querySelector('#laneText')
    };
    this.el.zoom.addEventListener('input', () => { this.px = +this.el.zoom.value; this.render(); });
    this.root.querySelector('#tlFit').addEventListener('click', () => this.fit());
    this.el.ruler.addEventListener('pointerdown', (e) => {
      const t = this.xToTime(e);
      this.preview.seek(t);
    });
  }

  fit() {
    const dur = Math.max(10, timelineDuration());
    const w = this.el.scroll.clientWidth - 90;
    this.px = clamp(w / dur, 2, 80);
    this.el.zoom.value = this.px;
    this.render();
  }

  xToTime(e) {
    const r = this.el.inner.getBoundingClientRect();
    return clamp((e.clientX - r.left - 76) / this.px, 0, Math.max(0, timelineDuration()));
  }

  render() {
    const dur = timelineDuration();
    const width = 76 + Math.max(dur * this.px + 120, this.el.scroll.clientWidth - 8);
    this.el.inner.style.width = width + 'px';
    this.el.dur.textContent = dur ? 'Length ' + fmtClock(dur) : '';
    // ruler ticks
    const step = this.px > 40 ? 1 : this.px > 16 ? 5 : this.px > 7 ? 10 : 30;
    let rh = '';
    for (let t = 0; t <= dur + step; t += step) {
      rh += `<span class="tick" style="left:${76 + t * this.px}px">${fmtClock(t)}</span>`;
    }
    this.el.ruler.innerHTML = rh;
    // Beat grid overlay — drawn only when the user has switched the grid
    // on (it is off by default, and then this stays empty).
    if (this.el.beats) {
      const beat = S.beat || {};
      this.el.beats.innerHTML = beat.enabled
        ? gridBeats(beat.bpm, beat.offset || 0, dur).map(t => `<span class="beat-line" style="left:${76 + t * this.px}px"></span>`).join('')
        : '';
    }
    const starts = clipStarts();
    this.el.video.innerHTML = S.clips.map((c, i) => {
      const m = mediaById(c.mediaId);
      const sel = S.selected && S.selected.type === 'clip' && S.selected.id === c.id ? ' sel' : '';
      const missing = !m || m.missing ? ' missing' : '';
      return `<div class="blk clip${sel}${missing}" data-type="clip" data-id="${c.id}" data-idx="${i}"
        style="left:${starts[i] * this.px}px;width:${Math.max(14, clipLen(c) * this.px)}px">
        ${m && m.kind === 'image' ? '' : '<span class="trim l" data-edge="l"></span>'}
        <span class="blk-name">${m ? escapeHtml(m.name) : 'missing file'}</span>
        <span class="blk-sub">${(c.out - c.in).toFixed(1)}s${c.transitionOut && c.transitionOut !== 'none' ? ' · ' + c.transitionOut : ''}</span>
        <span class="trim r" data-edge="r"></span></div>`;
    }).join('');
    this.el.audio.innerHTML = S.audioClips.map(a => {
      const m = mediaById(a.mediaId);
      const sel = S.selected && S.selected.type === 'audio' && S.selected.id === a.id ? ' sel' : '';
      return `<div class="blk audio${sel}" data-type="audio" data-id="${a.id}"
        style="left:${a.start * this.px}px;width:${Math.max(14, audioSpan(a) * this.px)}px">
        <span class="blk-name">♪ ${m ? escapeHtml(m.name) : 'missing'}</span>
        <span class="trim r" data-edge="r"></span></div>`;
    }).join('');
    this.el.overlay.innerHTML = (S.overlays || []).map(o => {
      const m = mediaById(o.mediaId);
      const sel = S.selected && S.selected.type === 'overlay' && S.selected.id === o.id ? ' sel' : '';
      return `<div class="blk overlay${sel}" data-type="overlay" data-id="${o.id}"
        style="left:${o.start * this.px}px;width:${Math.max(12, (o.end - o.start) * this.px)}px">
        <span class="blk-name">▣ ${m ? escapeHtml(m.name) : 'missing'}</span>
        <span class="trim r" data-edge="r"></span></div>`;
    }).join('');
    this.el.cap.innerHTML = S.captions.map(c => {
      const sel = S.selected && S.selected.type === 'caption' && S.selected.id === c.id ? ' sel' : '';
      return `<div class="blk cap${sel}" data-type="caption" data-id="${c.id}"
        style="left:${c.start * this.px}px;width:${Math.max(12, (c.end - c.start) * this.px)}px">
        <span class="blk-name">${escapeHtml(c.text.split('\n')[0])}</span>
        <span class="trim r" data-edge="r"></span></div>`;
    }).join('');
    this.el.text.innerHTML = S.texts.map(x => {
      const sel = S.selected && S.selected.type === 'text' && S.selected.id === x.id ? ' sel' : '';
      return `<div class="blk txt${sel}" data-type="text" data-id="${x.id}"
        style="left:${x.start * this.px}px;width:${Math.max(12, (x.end - x.start) * this.px)}px">
        <span class="blk-name">T ${escapeHtml(x.text.split('\n')[0])}</span>
        <span class="trim r" data-edge="r"></span></div>`;
    }).join('');
    for (const blk of this.root.querySelectorAll('.blk')) this.attachDrag(blk);
    this.setPlayhead(S.playhead || 0);
  }

  setPlayhead(t) {
    this.el.head.style.transform = `translateX(${76 + t * this.px}px)`;
  }

  attachDrag(blk) {
    blk.addEventListener('pointerdown', (e) => {
      if (e.button !== 0) return;
      e.preventDefault();
      const type = blk.dataset.type, id = blk.dataset.id;
      S.selected = { type, id };
      const edge = e.target.dataset ? e.target.dataset.edge : null;
      const startX = e.clientX;
      const item = this.findItem(type, id);
      if (!item) { changed(); return; }
      const orig = JSON.parse(JSON.stringify(item));
      const starts = clipStarts();
      const idx = type === 'clip' ? S.clips.findIndex(c => c.id === id) : -1;
      const move = (ev) => {
        const dt = (ev.clientX - startX) / this.px;
        this.applyDrag(type, item, orig, edge, dt, idx, starts);
        this.render();
        if (type === 'clip' && edge && idx >= 0) {
          // Preview follows the edge being trimmed, so the user sees the
          // exact frame they are cutting to while they drag.
          const st = clipStarts()[idx];
          this.preview.seek(Math.max(0, edge === 'l' ? st : st + clipLen(item) - 0.05));
        } else {
          this.preview.render(S.playhead || 0);
        }
      };
      const up = () => {
        window.removeEventListener('pointermove', move);
        window.removeEventListener('pointerup', up);
        window.removeEventListener('pointercancel', up);
        changed();
      };
      window.addEventListener('pointermove', move);
      window.addEventListener('pointerup', up);
      window.addEventListener('pointercancel', up);
      changed();
    });
  }

  findItem(type, id) {
    if (type === 'clip') return S.clips.find(c => c.id === id);
    if (type === 'audio') return S.audioClips.find(a => a.id === id);
    if (type === 'caption') return S.captions.find(c => c.id === id);
    if (type === 'text') return S.texts.find(x => x.id === id);
    if (type === 'overlay') return (S.overlays || []).find(o => o.id === id);
    return null;
  }

  applyDrag(type, item, orig, edge, dt, idx, starts) {
    const m = mediaById(item.mediaId);
    if (type === 'clip') {
      if (edge === 'l') {
        if (m && m.kind === 'image') return;
        item.in = clamp(orig.in + dt * (item.speed || 1), 0, orig.out - 0.2);
      } else if (edge === 'r') {
        const maxOut = m && m.kind !== 'image' ? m.dur : orig.in + 3600;
        item.out = clamp(orig.out + dt * (item.speed || 1), orig.in + 0.2, maxOut);
        // The clip's end is a cut point: snap it to the beat grid when on.
        if (S.beat && S.beat.enabled && idx >= 0) {
          const endT = starts[idx] + (item.out - item.in) / (item.speed || 1);
          const snapped = snapCut(endT, S.beat);
          item.out = clamp(item.in + (snapped - starts[idx]) * (item.speed || 1), orig.in + 0.2, maxOut);
        }
      } else {
        // reorder: find target index by centre position
        const myStart = starts[idx] + dt;
        let target = idx;
        S.clips.forEach((c, i) => {
          const mid = starts[i] + clipLen(c) / 2;
          if (idx < i && myStart > mid) target = i;
          if (idx > i && myStart < mid) target = i;
        });
        if (target !== idx) {
          const [mv] = S.clips.splice(idx, 1);
          S.clips.splice(target, 0, mv);
        }
      }
    } else if (type === 'audio') {
      if (edge === 'r') {
        const maxSpan = item.loop ? 3600 : (item.out - item.in);
        item.span = clamp((orig.span || (orig.out - orig.in)) + dt, 0.3, maxSpan);
      } else {
        item.start = snapCut(clamp(orig.start + dt, 0, 86400), S.beat);
      }
    } else if (type === 'caption' || type === 'text' || type === 'overlay') {
      if (edge === 'r') item.end = snapCut(clamp(orig.end + dt, orig.start + 0.3, 86400), S.beat);
      else { const len = orig.end - orig.start; item.start = snapCut(clamp(orig.start + dt, 0, 86400), S.beat); item.end = item.start + len; }
    }
  }
}

export function escapeHtml(s) {
  return String(s ?? '').replace(/[&<>"']/g, c => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c]));
}
