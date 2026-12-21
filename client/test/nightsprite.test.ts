// A craft under the night's shade (nightsprite.ts): its own pixels picked out of a sheet, the flame left out; and the
// shade's strength as the night layer draws it (night.ts nightShade).
import { describe, expect, it, vi } from 'vitest';

vi.stubGlobal('location', { search: '' });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
const { bodyPixels } = await import('../src/nightsprite.ts');
const { nightShade, NIGHT_MAX } = await import('../src/night.ts');
const { LOW_NIGHT } = await import('../src/lowgfx.ts');

/** A sheet `w` px wide of RGBA pixels, from [r, g, b, a] each. */
const sheet = (px: number[][]): Uint8ClampedArray => new Uint8ClampedArray(px.flat());

describe('night sprites', () => {
  it("keeps a firing frame's rocket pixels and leaves its flame out", () => {
    // two frames, 2 px each, 1 high: standing (grey, white), firing (grey, flame)
    const grey = [90, 90, 90, 255],
      white = [255, 255, 255, 255],
      flame = [255, 160, 0, 255],
      none = [0, 0, 0, 0];
    const px = sheet([grey, white, grey, flame]);
    const out = bodyPixels(px, 4, 1, (x, y) => (x >= 2 ? [x % 2, y] : null));
    expect([...out.slice(0, 4)]).toEqual(grey);
    expect([...out.slice(4, 8)]).toEqual(white);
    expect([...out.slice(8, 12)]).toEqual(grey);
    expect([...out.slice(12, 16)]).toEqual(none);
  });

  it('takes all of an unlit cell, and nothing of what is transparent', () => {
    const px = sheet([
      [10, 20, 30, 255],
      [0, 0, 0, 0],
    ]);
    const out = bodyPixels(px, 2, 1, () => null);
    expect([...out]).toEqual([10, 20, 30, 255, 0, 0, 0, 0]);
  });

  it('shades as the night layer: by the level, one flat shade in low graphics', () => {
    expect(nightShade(0, false)).toBe(0);
    expect(nightShade(1, false)).toBeCloseTo(NIGHT_MAX);
    expect(nightShade(0.5, false)).toBeCloseTo(NIGHT_MAX / 2);
    expect(nightShade(0.2, true)).toBe(0);
    expect(nightShade(0.9, true)).toBe(LOW_NIGHT);
  });
});
