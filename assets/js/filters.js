/* CutMint per-clip colour adjustments — PhotoMint's adjustment model
   ported to video (FLEET_INVENTORY §4.2). Pure functions, no DOM.

   One model, two renderers:
   - adjToFfmpeg(adj) — the export chain, applied per segment in
     ffargs.segmentArgs BEFORE the fit filter.
   - adjToCss(adj) — the preview approximation (CSS filter string for
     the preview <video>/<img> elements).

   Field ranges/defaults are PhotoMint's exactly (color.mjs DEFAULT_ADJ
   + presets.mjs ADJ_RANGES):
     brightness 0..200 (%), contrast 0..200 (%), saturation 0..200 (%),
     hue -180..180 (deg), exposure -100..100, temperature -100..100,
     tint -100..100, blur 0..20 (px), sharpen 0..100.

   Approximations (documented, own-result proof in tools/export-proof.mjs):
   - brightness+exposure: PhotoMint multiplies pixels by
     gain = brightness/100 * 2^(exposure/50). FFmpeg `eq` brightness is
     ADDITIVE (-1..1), not multiplicative, so we fold the gain in as
     eq brightness = (gain-1)*0.5, clamped to -0.9..0.9. Close for the
     mid-tones creators actually use; extreme gains saturate earlier
     than PhotoMint's bake. This is the inventory-flagged approximation.
   - temperature/tint: EXACT, not approximate — PhotoMint's own
     tempTintGains() channel gains are applied verbatim via
     colorchannelmixer=rr:gg:bb (the inventory's preferred route).
   - blur: gblur sigma = blur/2 (PhotoMint's blur is a CSS/canvas px
     radius; sigma≈px/2 is the standard visual match).
   - sharpen: unsharp amount = sharpen/100 (PhotoMint's bake uses a
     3x3 unsharp convolution with k=sharpen/100; unsharp=5:5:a is the
     closest stock-filter equivalent).
   - CSS preview: brightness/contrast/saturate/hue-rotate/blur map 1:1
     (PhotoMint's buildFilterString). temperature/tint/sharpen have no
     CSS *function* equivalent, so adjToCss omits them — but the
     preview ALSO applies an SVG filter (adjSvgParts below):
     feColorMatrix with the EXACT tempTintGains diagonal (identical
     maths to the export colorchannelmixer — not an approximation),
     and feConvolveMatrix with PhotoMint's own 3×3 unsharp kernel
     (k = sharpen/100 — the same kernel PhotoMint bakes with; the
     export's unsharp=5:5 is the closest stock-filter equivalent, so
     preview and export are siblings, not strangers). Where SVG
     filters are unsupported the url() is dropped by the browser and
     the preview simply lacks those two components — the export is
     always the ground truth. */
import { clamp } from './core.js';

export const ADJ_DEFAULTS = Object.freeze({
  brightness: 100, contrast: 100, saturation: 100, hue: 0,
  exposure: 0, temperature: 0, tint: 0, blur: 0, sharpen: 0
});

export const ADJ_RANGES = Object.freeze({
  brightness: [0, 200], contrast: [0, 200], saturation: [0, 200],
  hue: [-180, 180], exposure: [-100, 100], temperature: [-100, 100],
  tint: [-100, 100], blur: [0, 20], sharpen: [0, 100]
});

/* Keep only known keys, coerce to finite numbers, clamp to range,
   fill missing from defaults. (PhotoMint presets.sanitizeAdj.) */
export function sanitizeAdj(adj) {
  const out = { ...ADJ_DEFAULTS };
  if (!adj || typeof adj !== 'object') return out;
  for (const k of Object.keys(ADJ_DEFAULTS)) {
    const v = Number(adj[k]);
    if (Number.isFinite(v)) {
      const [lo, hi] = ADJ_RANGES[k];
      out[k] = clamp(v, lo, hi);
    }
  }
  return out;
}

export function isNeutralAdj(adj) {
  if (!adj || typeof adj !== 'object') return true;
  const a = sanitizeAdj(adj);
  return Object.keys(ADJ_DEFAULTS).every(k => a[k] === ADJ_DEFAULTS[k]);
}

/* PhotoMint tempTintGains, verbatim. */
export function tempTintGains(temperature, tint) {
  const t = (temperature || 0) / 100, n = (tint || 0) / 100;
  return {
    r: 1 + 0.22 * t + 0.10 * n,
    g: 1 - 0.06 * t - 0.14 * n,
    b: 1 - 0.26 * t + 0.10 * n
  };
}

const f3 = (v) => Math.round(v * 1000) / 1000;

/* FFmpeg filter chain for an adjustment set (no leading/trailing
   comma). Returns '' for a neutral adjustment — callers must add
   NOTHING in that case (the neutral path stays byte-identical). */
export function adjToFfmpeg(adj) {
  if (isNeutralAdj(adj)) return '';
  const a = sanitizeAdj(adj);
  const parts = [];
  // eq: brightness (folded gain, approx) + contrast + saturation
  const eq = [];
  const gain = (a.brightness / 100) * Math.pow(2, a.exposure / 50);
  if (gain !== 1) eq.push('brightness=' + f3(clamp((gain - 1) * 0.5, -0.9, 0.9)));
  if (a.contrast !== 100) eq.push('contrast=' + f3(a.contrast / 100));
  if (a.saturation !== 100) eq.push('saturation=' + f3(a.saturation / 100));
  if (eq.length) parts.push('eq=' + eq.join(':'));
  if (a.hue !== 0) parts.push('hue=h=' + f3(a.hue));
  if (a.temperature !== 0 || a.tint !== 0) {
    const g = tempTintGains(a.temperature, a.tint);
    parts.push(`colorchannelmixer=rr=${f3(g.r)}:gg=${f3(g.g)}:bb=${f3(g.b)}`);
  }
  if (a.blur > 0) parts.push('gblur=sigma=' + f3(a.blur / 2));
  if (a.sharpen > 0) parts.push('unsharp=5:5:' + f3(a.sharpen / 100));
  return parts.join(',');
}

/* CSS filter string for the preview. Mirrors PhotoMint's
   buildFilterString: the multiplicative gain is expressed directly
   (CSS brightness() IS multiplicative, so preview is actually closer
   to PhotoMint's bake than the eq approximation is). temperature,
   tint and sharpen are omitted — no CSS filter equivalent exists;
   see the header note. Returns 'none' when nothing applies. */
export function adjToCss(adj) {
  if (!adj || typeof adj !== 'object') return 'none';
  const a = sanitizeAdj(adj);
  const parts = [];
  const bright = (a.brightness / 100) * Math.pow(2, a.exposure / 50);
  if (bright !== 1) parts.push(`brightness(${f3(bright)})`);
  if (a.contrast !== 100) parts.push(`contrast(${f3(a.contrast / 100)})`);
  if (a.saturation !== 100) parts.push(`saturate(${f3(a.saturation / 100)})`);
  if (a.hue !== 0) parts.push(`hue-rotate(${f3(a.hue)}deg)`);
  if (a.blur > 0) parts.push(`blur(${f3(a.blur)}px)`);
  return parts.length ? parts.join(' ') : 'none';
}

/* SVG preview filter parts for the components CSS functions cannot
   express. Returns null when neither component is active; otherwise
   { matrix, kernel } — feColorMatrix `values` (row-major 4×5) and
   feConvolveMatrix `kernelMatrix` (3×3), ready to stamp onto the
   stage's hidden SVG filter elements (preview.js owns the elements).
   - matrix: diagonal channel gains from tempTintGains — EXACTLY the
     gains adjToFfmpeg feeds colorchannelmixer, so preview == export.
   - kernel: PhotoMint's 3×3 unsharp convolution, k = sharpen/100:
     centre 1+4k, edges −k. Identity kernel when sharpen is 0. */
export function adjSvgParts(adj) {
  if (!adj || typeof adj !== 'object') return null;
  const a = sanitizeAdj(adj);
  const hasTT = a.temperature !== 0 || a.tint !== 0;
  const hasSharp = a.sharpen > 0;
  if (!hasTT && !hasSharp) return null;
  const g = hasTT ? tempTintGains(a.temperature, a.tint) : { r: 1, g: 1, b: 1 };
  const matrix = [
    g.r, 0, 0, 0, 0,
    0, g.g, 0, 0, 0,
    0, 0, g.b, 0, 0,
    0, 0, 0, 1, 0
  ].map(v => Math.round(v * 10000) / 10000).join(' ');
  const k = hasSharp ? a.sharpen / 100 : 0;
  const kernel = [0, -k, 0, -k, 1 + 4 * k, -k, 0, -k, 0]
    .map(v => Math.round(v * 10000) / 10000).join(' ');
  return { matrix, kernel };
}

const look = (partial) => Object.freeze({ ...ADJ_DEFAULTS, ...partial });

/* Built-in looks. The first six are PhotoMint's BUILT_IN_PRESETS
   verbatim (editor.js); the rest are video-standard grades expressed
   in the same adj model. Values are PARTIAL in PhotoMint; here every
   look is a full adj object (defaults filled) so the shell can assign
   clip.adj = LOOKS[name] directly. */
export const LOOKS = Object.freeze({
  // PhotoMint's six
  'Vivid Pop':    look({ saturation: 135, contrast: 112 }),
  'Warm Sun':     look({ temperature: 45, saturation: 112, brightness: 104 }),
  'Cool Shade':   look({ temperature: -45, saturation: 105 }),
  'Mono':         look({ saturation: 0, contrast: 110 }),
  'Vintage Fade': look({ saturation: 68, contrast: 88, brightness: 110, temperature: 25 }),
  'Drama':        look({ contrast: 138, saturation: 115, exposure: -8 }),
  // Video-standard additions
  'Vivid':        look({ saturation: 130, contrast: 108, sharpen: 15 }),
  'Warm':         look({ temperature: 35, saturation: 110, brightness: 103 }),
  'Cool':         look({ temperature: -35, saturation: 108, contrast: 104 }),
  'Vintage':      look({ saturation: 72, contrast: 90, brightness: 108, temperature: 30, hue: -6 })
});
