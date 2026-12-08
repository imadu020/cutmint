/* CutMint text-style library — CapCut-style named presets for texts[]
   overlays, in the spirit of CapCut's text templates (CAPCUT_TEARDOWN §4
   item 12: fonts, colour, outline, shadow, background box, alignment,
   in/out animations — all FEASIBLE as canvas-rendered overlays).

   A style is a COMPLETE record. The fields split in two:
   - Fields the CURRENT export renderer consumes (export.js drawTextPng):
     size, color (fill), pos. applyStyle always maps these, so every
     style changes today's exports truthfully in size/fill/position.
   - Extended fields the current renderer does NOT consume yet:
     fontWeight (renderer hard-codes 800), strokeColor/strokeWidth
     (renderer has no stroke pass), bgColor/bgOpacity/bgPadding
     (renderer has no background box for texts), shadow* (renderer uses
     one fixed shadow), letterSpacing. They are stored on the texts[]
     item by applyStyle and rendered faithfully by drawStyledTextPng
     below; wiring export.js to that drawer (or teaching drawTextPng
     these fields) is the coordinator/engine worker's step — until then
     stroke/box/weight differences are PREVIEW-ONLY via this module's
     drawer and must not be claimed as export behaviour.
   - anim: the style's default in/out animation hint. Engine support
     lands via ffargs.finalPassArgs reading texts[].anim (worker B);
     values: 'none' | 'fade' | 'slide' | 'pop' | 'typewriter'.

   State fields a styled texts[] item carries:
     { id, start, end, text, pos, size, color,            // existing
       styleId, anim, fontWeight, strokeColor, strokeWidth,
       bg, bgColor, bgOpacity, bgPadding,
       shadowColor, shadowBlur, shadowOffsetY, letterSpacing }
*/

/* measure() is injected into layout so the maths is Node-testable. */
export const TEXT_STYLES = [
  { id: 'bold-pop', name: 'Bold Pop', fontWeight: 800, size: 54, color: '#FFD60A', strokeColor: '#000000', strokeWidth: 0, bg: false, bgColor: '#000000', bgOpacity: 0.62, bgPadding: 0.45, shadowColor: 'rgba(0,0,0,0.55)', shadowBlur: 0.18, shadowOffsetY: 0.06, letterSpacing: 0, pos: 'bottom', anim: 'pop' },
  { id: 'outline', name: 'Outline', fontWeight: 800, size: 50, color: '#FFFFFF', strokeColor: '#000000', strokeWidth: 0.09, bg: false, bgColor: '#000000', bgOpacity: 0.62, bgPadding: 0.45, shadowColor: 'rgba(0,0,0,0)', shadowBlur: 0, shadowOffsetY: 0, letterSpacing: 0, pos: 'bottom', anim: 'fade' },
  { id: 'neon', name: 'Neon', fontWeight: 700, size: 48, color: '#7DF9FF', strokeColor: '#0B3B4D', strokeWidth: 0.03, bg: false, bgColor: '#000000', bgOpacity: 0.62, bgPadding: 0.45, shadowColor: 'rgba(125,249,255,0.9)', shadowBlur: 0.45, shadowOffsetY: 0, letterSpacing: 0.02, pos: 'middle', anim: 'fade' },
  { id: 'shadow', name: 'Shadow', fontWeight: 800, size: 50, color: '#FFFFFF', strokeColor: '#000000', strokeWidth: 0, bg: false, bgColor: '#000000', bgOpacity: 0.62, bgPadding: 0.45, shadowColor: 'rgba(0,0,0,0.85)', shadowBlur: 0.08, shadowOffsetY: 0.14, letterSpacing: 0, pos: 'bottom', anim: 'slide' },
  { id: 'caption-box', name: 'Caption Box', fontWeight: 700, size: 40, color: '#FFFFFF', strokeColor: '#000000', strokeWidth: 0, bg: true, bgColor: '#000000', bgOpacity: 0.62, bgPadding: 0.5, shadowColor: 'rgba(0,0,0,0)', shadowBlur: 0, shadowOffsetY: 0, letterSpacing: 0, pos: 'bottom', anim: 'none' },
  { id: 'minimal', name: 'Minimal', fontWeight: 400, size: 36, color: '#FFFFFF', strokeColor: '#000000', strokeWidth: 0, bg: false, bgColor: '#000000', bgOpacity: 0.62, bgPadding: 0.45, shadowColor: 'rgba(0,0,0,0.35)', shadowBlur: 0.1, shadowOffsetY: 0.04, letterSpacing: 0.06, pos: 'bottom', anim: 'fade' },
  { id: 'retro', name: 'Retro', fontWeight: 800, size: 52, color: '#FF9F1C', strokeColor: '#5C2E00', strokeWidth: 0.05, bg: false, bgColor: '#000000', bgOpacity: 0.62, bgPadding: 0.45, shadowColor: 'rgba(92,46,0,0.7)', shadowBlur: 0.05, shadowOffsetY: 0.1, letterSpacing: 0.03, pos: 'middle', anim: 'slide' },
  { id: 'highlight', name: 'Highlight', fontWeight: 800, size: 46, color: '#111111', strokeColor: '#000000', strokeWidth: 0, bg: true, bgColor: '#FFD60A', bgOpacity: 1, bgPadding: 0.4, shadowColor: 'rgba(0,0,0,0)', shadowBlur: 0, shadowOffsetY: 0, letterSpacing: 0, pos: 'bottom', anim: 'pop' },
  { id: 'sticker', name: 'Sticker', fontWeight: 800, size: 48, color: '#111111', strokeColor: '#FFFFFF', strokeWidth: 0.14, bg: false, bgColor: '#000000', bgOpacity: 0.62, bgPadding: 0.45, shadowColor: 'rgba(0,0,0,0.3)', shadowBlur: 0.12, shadowOffsetY: 0.05, letterSpacing: 0, pos: 'top', anim: 'pop' },
  { id: 'cinema', name: 'Cinema', fontWeight: 400, size: 38, color: '#F5F0E6', strokeColor: '#000000', strokeWidth: 0, bg: false, bgColor: '#000000', bgOpacity: 0.62, bgPadding: 0.45, shadowColor: 'rgba(0,0,0,0.6)', shadowBlur: 0.14, shadowOffsetY: 0.05, letterSpacing: 0.22, pos: 'bottom', anim: 'fade' },
  { id: 'typewriter', name: 'Typewriter', fontWeight: 700, size: 40, color: '#E8E8E8', strokeColor: '#000000', strokeWidth: 0, bg: true, bgColor: '#1A1A1A', bgOpacity: 0.85, bgPadding: 0.45, shadowColor: 'rgba(0,0,0,0)', shadowBlur: 0, shadowOffsetY: 0, letterSpacing: 0.04, pos: 'bottom', anim: 'typewriter' },
  { id: 'headline', name: 'Headline', fontWeight: 800, size: 64, color: '#FFFFFF', strokeColor: '#000000', strokeWidth: 0.04, bg: false, bgColor: '#000000', bgOpacity: 0.62, bgPadding: 0.45, shadowColor: 'rgba(0,0,0,0.55)', shadowBlur: 0.16, shadowOffsetY: 0.06, letterSpacing: 0.01, pos: 'top', anim: 'slide' }
];

export function getTextStyle(id) {
  return TEXT_STYLES.find(s => s.id === id) || null;
}

/* Apply a named style to a texts[] item. Returns a NEW item (the input
   is not mutated). size/color/fontWeight/stroke/bg/shadow/anim/styleId
   come from the style; pos is the style's position DEFAULT — an item
   that already carries a pos keeps it, so restyling never yanks a
   placed overlay to a new spot. Unknown styleId: returns an unchanged
   copy (no fake styling). */
export function applyStyle(text, styleId) {
  const s = getTextStyle(styleId);
  const item = { ...(text || {}) };
  if (!s) return item;
  return {
    ...item,
    size: s.size,
    color: s.color,
    pos: item.pos || s.pos,
    styleId: s.id,
    anim: s.anim,
    fontWeight: s.fontWeight,
    strokeColor: s.strokeColor,
    strokeWidth: s.strokeWidth,
    bg: s.bg,
    bgColor: s.bgColor,
    bgOpacity: s.bgOpacity,
    bgPadding: s.bgPadding,
    shadowColor: s.shadowColor,
    shadowBlur: s.shadowBlur,
    shadowOffsetY: s.shadowOffsetY,
    letterSpacing: s.letterSpacing
  };
}

/* ---------- Styled text layout (pure) + PNG drawer ----------
   Full-fidelity rendering of the complete style record, including the
   fields export.js's drawTextPng does not consume yet (see header).
   Geometry anchors match drawTextPng (top 10% / middle / bottom 86%)
   so swapping drawers does not move existing overlays. */
function wrapWords(words, maxW, measure) {
  const lines = [];
  let line = '';
  for (const w of words) {
    const test = line ? line + ' ' + w : w;
    if (measure(test) > maxW && line) { lines.push(line); line = w; }
    else line = test;
  }
  if (line) lines.push(line);
  return lines.slice(0, 4);
}

export function layoutStyledText(tx, W, H, measure) {
  const scale = H / 720;
  const fs = (tx.size || 44) * scale;
  const lines = wrapWords(String(tx.text || '').split(/\s+/).filter(Boolean), W * 0.9, measure);
  const lh = fs * 1.22;
  const y0 = tx.pos === 'top' ? H * 0.1 : tx.pos === 'middle' ? H / 2 - (lines.length * lh) / 2 : H * 0.86 - lines.length * lh;
  const widths = lines.map(l => measure(l));
  const pad = fs * (tx.bgPadding != null ? tx.bgPadding : 0.45);
  const box = tx.bg ? {
    x: W / 2 - (Math.max(...widths) / 2) - pad, y: y0 - pad * 0.4,
    w: Math.max(...widths) + pad * 2, h: lines.length * lh + pad * 0.8, r: fs * 0.18,
    fill: tx.bgColor || '#000000', opacity: tx.bgOpacity != null ? tx.bgOpacity : 0.62
  } : null;
  return {
    fontPx: fs, fontWeight: tx.fontWeight || 800, box,
    stroke: tx.strokeWidth ? { color: tx.strokeColor || '#000000', width: tx.strokeWidth * fs } : null,
    shadow: { color: tx.shadowColor || 'rgba(0,0,0,0.55)', blur: (tx.shadowBlur || 0) * fs, offsetY: (tx.shadowOffsetY || 0) * fs },
    fill: tx.color || '#FFFFFF',
    lines: lines.map((text, i) => ({ text, x: W / 2, y: y0 + lh * (i + 0.5) }))
  };
}

/* Draw a styled text overlay as a full-frame transparent PNG.
   Browser path uses a real canvas; tests may inject canvasFactory. */
export async function drawStyledTextPng(tx, W, H, canvasFactory) {
  const make = canvasFactory || (() => {
    if (typeof document === 'undefined') throw new Error('drawStyledTextPng needs a browser canvas (or an injected canvasFactory).');
    return document.createElement('canvas');
  });
  const c = make();
  c.width = W; c.height = H;
  const ctx = c.getContext('2d');
  const lay = layoutStyledText(tx, W, H, (t) => {
    ctx.font = `${tx.fontWeight || 800} ${(tx.size || 44) * (H / 720)}px Arial, sans-serif`;
    return ctx.measureText(t).width;
  });
  ctx.font = `${lay.fontWeight} ${lay.fontPx}px Arial, sans-serif`;
  ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
  if (lay.box) {
    ctx.save();
    ctx.globalAlpha = lay.box.opacity;
    ctx.fillStyle = lay.box.fill;
    ctx.beginPath();
    ctx.roundRect(lay.box.x, lay.box.y, lay.box.w, lay.box.h, lay.box.r);
    ctx.fill();
    ctx.restore();
  }
  ctx.shadowColor = lay.shadow.color; ctx.shadowBlur = lay.shadow.blur; ctx.shadowOffsetY = lay.shadow.offsetY;
  for (const line of lay.lines) {
    if (lay.stroke) {
      ctx.lineWidth = lay.stroke.width; ctx.strokeStyle = lay.stroke.color; ctx.lineJoin = 'round';
      ctx.strokeText(line.text, line.x, line.y);
    }
    ctx.fillStyle = lay.fill;
    ctx.fillText(line.text, line.x, line.y);
  }
  const blob = await new Promise(r => c.toBlob(r, 'image/png'));
  return new Uint8Array(await blob.arrayBuffer());
}
