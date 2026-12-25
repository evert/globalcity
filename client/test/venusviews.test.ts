// Venus' map views (venusviews.ts): a top a square wide is still there zoomed out, and each world has its own views.
import { describe, expect, it } from 'vitest';
import { venusGroundMap } from '@globalcity/shared';
import { OVERLAY_INFO, viewsOf } from '../src/overlays.ts';
import { IRON_STEPS, ironSteps } from '../src/marsviews.ts';
import { GROUND_MODES, GROUND_STEPS, VenusViews, groundSteps, topsOf } from '../src/venusviews.ts';
import { WORLD_DEFS } from '../src/worlddefs.ts';

const W = 16,
  H = 8;
/** A plain at 500 m, with a top of one square and one that lies over the date line. */
const ground = () => {
  const e = new Int16Array(W * H).fill(500);
  e[3 * W + 5] = 9000;
  e[6 * W] = e[6 * W + W - 1] = 8200;
  const rough = new Uint8Array(W * H).fill(1);
  rough[3 * W + 5] = 5;
  return venusGroundMap(e, rough, W, H);
};

describe("Venus' map views", () => {
  it('keep a top of one square at every zoom, as the highest and the coolest', () => {
    for (const level of [0, 1, 2]) {
      const at = (mode: 'height' | 'heat' | 'rough', x: number, y: number) => {
        const s = groundSteps(ground(), mode, level);
        expect(s.w).toBe(W >> level);
        return s.steps[(y >> level) * s.w + (x >> level)];
      };
      expect(at('height', 5, 3)).toBe(GROUND_STEPS.height.from.length);
      expect(at('heat', 5, 3)).toBe(0);
      expect(at('height', 10, 1)).toBe(2); // 0 to 1 km
    }
    expect(groundSteps(ground(), 'rough', 0).steps[3 * W + 5]).toBe(4);
    expect(groundSteps(ground(), 'rough', 2).steps[1]).toBe(0); // (one rough square in sixteen)
  });

  it('show ground that counts as below −1 km, at every zoom', () => {
    const e = new Int16Array(W * H).fill(-400);
    e[3 * W + 5] = -960; // (−1.0 km on its card)
    e[3 * W + 9] = -940;
    for (const level of [0, 1, 2]) {
      const s = groundSteps(venusGroundMap(e, null, W, H), 'height', level);
      const at = (x: number, y: number) => s.steps[(y >> level) * s.w + (x >> level)];
      expect([at(5, 3), at(9, 3)]).toEqual([0, 1]);
    }
    expect(OVERLAY_INFO.height.legend.slice(0, 3).map((l) => l.label)).toEqual(['Below −1 km', '−1 to 0 km', '0–1 km']);
  });

  it('count a top over the date line once', () => {
    expect(topsOf(ground(), 8000)).toEqual([
      { x: 5.5, y: 3.5, w: 1, h: 1 },
      { x: 0, y: 6.5, w: 2, h: 1 },
    ]);
  });

  it('draw a pixel of the image no smaller than one of the screen', () => {
    // (a pixel is a square, four tiles)
    expect([8, 0.25, 0.19, 0.095].map((px) => VenusViews.levelFor(px))).toEqual([0, 0, 1, 2]);
  });

  it("are Venus' only, and the others are not shown there", () => {
    expect(viewsOf(WORLD_DEFS.venus)).toEqual(['none', ...GROUND_MODES]);
    expect(viewsOf(WORLD_DEFS.earth)).toContain('wind');
    expect(viewsOf(WORLD_DEFS.mars)).toEqual(['none', 'iron']);
    expect(OVERLAY_INFO.iron.legend).toHaveLength(IRON_STEPS.colour.length);
    expect(new Set(ironSteps().steps).size, 'every step is somewhere').toBe(IRON_STEPS.colour.length);
    for (const w of ['earth', 'moon', 'mars'] as const) for (const m of GROUND_MODES) expect(viewsOf(WORLD_DEFS[w])).not.toContain(m);
    for (const m of GROUND_MODES) expect(OVERLAY_INFO[m].legend).toHaveLength(GROUND_STEPS[m].colour.length);
  });
});
