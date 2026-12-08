/* CutMint filters tests — PhotoMint adj model → ffmpeg/CSS. Run via run-tests.mjs */
import assert from 'node:assert';
import * as FL from '../assets/js/filters.js';

export default function (test, near) {
  test('filters: defaults match PhotoMint DEFAULT_ADJ exactly', () => {
    assert.deepEqual({ ...FL.ADJ_DEFAULTS }, {
      brightness: 100, contrast: 100, saturation: 100, hue: 0,
      exposure: 0, temperature: 0, tint: 0, blur: 0, sharpen: 0
    });
    assert.deepEqual(FL.ADJ_RANGES.brightness, [0, 200]);
    assert.deepEqual(FL.ADJ_RANGES.hue, [-180, 180]);
    assert.deepEqual(FL.ADJ_RANGES.blur, [0, 20]);
  });
  test('filters: sanitize clamps to PhotoMint ranges and fills defaults', () => {
    const a = FL.sanitizeAdj({ brightness: 999, hue: -999, blur: 3 });
    assert.equal(a.brightness, 200); assert.equal(a.hue, -180);
    assert.equal(a.blur, 3); assert.equal(a.contrast, 100);
    assert.deepEqual(FL.sanitizeAdj(null), { ...FL.ADJ_DEFAULTS });
    assert.deepEqual(FL.sanitizeAdj({ contrast: 'x' }), { ...FL.ADJ_DEFAULTS });
  });
  test('filters: neutral adj → empty ffmpeg chain + CSS none', () => {
    assert.equal(FL.adjToFfmpeg(null), '');
    assert.equal(FL.adjToFfmpeg({ ...FL.ADJ_DEFAULTS }), '');
    assert.equal(FL.adjToCss(null), 'none');
    assert.equal(FL.adjToCss({ ...FL.ADJ_DEFAULTS }), 'none');
    assert.ok(FL.isNeutralAdj(undefined) && FL.isNeutralAdj({ brightness: 100 }));
    assert.ok(!FL.isNeutralAdj({ brightness: 101 }));
  });
  test('filters: each param lands in the ffmpeg chain', () => {
    assert.ok(FL.adjToFfmpeg({ brightness: 150 }).includes('eq=brightness=0.25'), FL.adjToFfmpeg({ brightness: 150 }));
    assert.ok(FL.adjToFfmpeg({ exposure: 50 }).includes('eq=brightness=0.5'), 'exposure folds as gain 2 → (2-1)*0.5');
    assert.ok(FL.adjToFfmpeg({ contrast: 120 }).includes('contrast=1.2'));
    assert.ok(FL.adjToFfmpeg({ saturation: 0 }).includes('saturation=0'));
    assert.ok(FL.adjToFfmpeg({ hue: 45 }).includes('hue=h=45'));
    assert.ok(FL.adjToFfmpeg({ blur: 10 }).includes('gblur=sigma=5'));
    assert.ok(FL.adjToFfmpeg({ sharpen: 50 }).includes('unsharp=5:5:0.5'));
  });
  test('filters: temperature/tint use PhotoMint gains via colorchannelmixer (exact)', () => {
    const g = FL.tempTintGains(100, 0);
    assert.ok(near(g.r, 1.22, 1e-9) && near(g.g, 0.94, 1e-9) && near(g.b, 0.74, 1e-9));
    const s = FL.adjToFfmpeg({ temperature: 100 });
    assert.ok(s.includes('colorchannelmixer=rr=1.22:gg=0.94:bb=0.74'), s);
    const s2 = FL.adjToFfmpeg({ tint: -100 });
    const g2 = FL.tempTintGains(0, -100);
    assert.ok(s2.includes(`rr=${Math.round(g2.r * 1000) / 1000}`), s2);
  });
  test('filters: CSS string mirrors PhotoMint buildFilterString', () => {
    const css = FL.adjToCss({ brightness: 110, contrast: 90, saturation: 130, hue: 20, blur: 4, exposure: 50 });
    // brightness folds exposure multiplicatively: 1.1 * 2 = 2.2
    assert.ok(css.includes('brightness(2.2)'), css);
    assert.ok(css.includes('contrast(0.9)') && css.includes('saturate(1.3)'));
    assert.ok(css.includes('hue-rotate(20deg)') && css.includes('blur(4px)'));
    // temp/tint/sharpen have no CSS equivalent — omitted, never faked
    assert.equal(FL.adjToCss({ temperature: 80, tint: 40, sharpen: 60 }), 'none');
  });
  test('filters: LOOKS carry PhotoMint’s six + video-standard looks, all full adj', () => {
    for (const name of ['Vivid Pop', 'Warm Sun', 'Cool Shade', 'Mono', 'Vintage Fade', 'Drama', 'Vivid', 'Warm', 'Cool', 'Vintage']) {
      assert.ok(FL.LOOKS[name], 'missing look ' + name);
      assert.deepEqual(Object.keys(FL.LOOKS[name]).sort(), Object.keys(FL.ADJ_DEFAULTS).sort(), name + ' is a full adj');
    }
    assert.equal(FL.LOOKS['Vivid Pop'].saturation, 135);
    assert.equal(FL.LOOKS['Warm Sun'].temperature, 45);
    assert.equal(FL.LOOKS['Mono'].saturation, 0);
    assert.equal(FL.LOOKS['Drama'].exposure, -8);
    assert.equal(FL.LOOKS['Vintage Fade'].contrast, 88);
  });
}
