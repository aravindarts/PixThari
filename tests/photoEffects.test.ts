import { describe, expect, it } from 'vitest';
import {
  DEFAULT_ADJUSTMENTS,
  applyPixelAdjustments,
  buildEffectOverlaySvg,
  buildMaskSvgMarkup,
  buildMaskSvgPath,
  buildTornPaperPoints,
  hasActiveAdjustments,
} from '../src/shared/photoEffects';
import { sanitizeSvgMarkup } from '../src/shared/decorations';
import { LAYOUT_PRESETS, createPresetFromFrames, parseCustomPresetsJson } from '../src/shared/layoutPresets';

describe('Photo Effects & Adjustments Engine', () => {
  it('detects neutral vs active adjustments accurately', () => {
    expect(hasActiveAdjustments(undefined)).toBe(false);
    expect(hasActiveAdjustments(DEFAULT_ADJUSTMENTS)).toBe(false);
    expect(hasActiveAdjustments({ brightness: 15 })).toBe(true);
    expect(hasActiveAdjustments({ sepia: 20 })).toBe(true);
  });

  it('leaves pixels unchanged when adjustments are neutral', () => {
    const px = new Uint8ClampedArray([100, 150, 200, 255]);
    applyPixelAdjustments(px, 1, 1, DEFAULT_ADJUSTMENTS);
    expect(Array.from(px)).toEqual([100, 150, 200, 255]);
  });

  it('applies grayscale, brightness, sepia, and clamps RGB safely to [0..255]', () => {
    const grayPx = new Uint8ClampedArray([220, 40, 20, 255]);
    applyPixelAdjustments(grayPx, 1, 1, { grayscale: 100 });
    expect(grayPx[0]).toBe(grayPx[1]);
    expect(grayPx[1]).toBe(grayPx[2]);
    expect(grayPx[3]).toBe(255);

    const brightPx = new Uint8ClampedArray([200, 200, 200, 255]);
    applyPixelAdjustments(brightPx, 1, 1, { brightness: 100, exposure: 100 });
    expect(brightPx[0]).toBe(255);
    expect(brightPx[1]).toBe(255);
    expect(brightPx[2]).toBe(255);

    const sepiaPx = new Uint8ClampedArray([100, 100, 100, 255]);
    applyPixelAdjustments(sepiaPx, 1, 1, { sepia: 100 });
    expect(sepiaPx[0]).toBeGreaterThan(sepiaPx[2]);
  });

  it('generates deterministic torn-paper polygons and valid mask SVG markup', () => {
    const a = buildTornPaperPoints('el_1', 300, 200);
    const b = buildTornPaperPoints('el_1', 300, 200);
    expect(a).toEqual(b);
    expect(a.length).toBeGreaterThan(20);

    for (const mask of ['rounded', 'circle', 'ellipse', 'arch', 'heart', 'diamond', 'soft-edge'] as const) {
      const svg = buildMaskSvgMarkup(mask, 'none', 300, 200, 10, 'seed');
      expect(svg).toContain('<svg');
      expect(buildMaskSvgPath(mask, 300, 200, 10)).toContain('M ');
    }

    expect(buildMaskSvgMarkup('none', 'torn-paper', 300, 200, 0, 'el_torn')).toContain('<polygon');
    expect(buildEffectOverlaySvg('film-strip', 300, 200)).toContain('<rect');
    expect(buildEffectOverlaySvg('photo-corners', 300, 200)).toContain('<polygon');
    expect(buildEffectOverlaySvg('hanging', 300, 200)).toContain('<circle');
  });
});

describe('SVG Sanitization Security', () => {
  it('strips scripts, foreignObject, event handlers, and javascript URIs', () => {
    const dirty = `<svg xmlns="http://www.w3.org/2000/svg" onload="alert(1)">
      <script>alert('xss')</script>
      <foreignObject><div>bad</div></foreignObject>
      <a href="javascript:alert(2)"><rect width="10" height="10" onclick="evil()" fill="red"/></a>
    </svg>`;
    const clean = sanitizeSvgMarkup(dirty);
    expect(clean).toContain('<svg');
    expect(clean).not.toMatch(/script/i);
    expect(clean).not.toMatch(/foreignObject/i);
    expect(clean).not.toMatch(/onload/i);
    expect(clean).not.toMatch(/onclick/i);
    expect(clean).not.toMatch(/javascript:/i);
  });

  it('rejects non-SVG markup', () => {
    expect(sanitizeSvgMarkup('<html><body>nope</body></html>')).toBe('');
  });
});

describe('Layout Presets 1-15 Photos & Custom JSON Import/Export', () => {
  it('covers every photo count from 1 through 15', () => {
    for (let c = 1; c <= 15; c++) {
      expect(LAYOUT_PRESETS.some((p) => p.photoCount === c), `Missing preset for ${c} photos`).toBe(true);
    }
  });

  it('round-trips custom presets through JSON validation', () => {
    const custom = createPresetFromFrames(
      'My Trio',
      [
        { x: 10, y: 10, w: 100, h: 100 },
        { x: 120, y: 10, w: 70, h: 45 },
        { x: 120, y: 65, w: 70, h: 45 },
      ],
      { x: 10, y: 10, w: 180, h: 100 }
    );
    expect(custom).not.toBeNull();
    const parsed = parseCustomPresetsJson(JSON.stringify([custom]));
    expect(parsed).toHaveLength(1);
    expect(parsed[0].name).toBe('My Trio');
    expect(parsed[0].photoCount).toBe(3);

    // Reject out-of-bounds invalid frame silently
    const invalid = parseCustomPresetsJson(JSON.stringify([{ name: 'Bad', frames: [{ x: 0.9, y: 0, w: 0.5, h: 0.5 }] }]));
    expect(invalid).toHaveLength(0);
  });
});
