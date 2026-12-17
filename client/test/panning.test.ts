// Panning moves the map's picture by whole pixels and changes nothing in it: a plot or a building is as wide, and as far
// from the next, wherever the camera is, at any zoom and screen; and a place on the screen is where it is drawn.
import { describe, expect, it, vi } from 'vitest';
import { CHUNK, EARTH_H, EARTH_W, configureWorld } from '@globalcity/shared';

vi.mock('../src/globe.ts', () => ({ DESCEND_MS: 2000 }));
vi.stubGlobal(
  'Image',
  class {
    src = '';
  },
);
vi.stubGlobal('location', { search: '', hash: '', pathname: '/' });
vi.stubGlobal('localStorage', { getItem: () => null, setItem: () => {} });
vi.stubGlobal('__BUILD_VERSION__', 'dev');
const { Renderer } = await import('../src/renderer.ts');
configureWorld(EARTH_W, EARTH_H);

interface View {
  cam: { x: number; y: number; zoom: number };
  dx(tx: number): number;
  dy(ty: number): number;
  tileToScreen(x: number, y: number): { x: number; y: number };
  screenToTile(x: number, y: number): { x: number; y: number };
}
const view = (zoom: number, dpr: number, cssW = 1001, cssH = 643): View =>
  Object.assign(Object.create(Renderer.prototype), { cam: { x: 3780, y: 2690, zoom }, cssW, cssH, dpr }) as View;
const ZOOMS = [0.11, 0.25, 0.5, 0.6, 0.8, 1, 1.3, 1.7, 2, 3],
  DPRS = [1, 1.1, 1.25, 1.5, 2];
const each = (fn: (v: View, s: number) => void): void => {
  for (const zoom of ZOOMS) for (const dpr of DPRS) fn(view(zoom, dpr), 16 * zoom * dpr);
};

describe('panning', () => {
  it('moves every edge on the map by the same whole number of pixels', () =>
    each((v, s) => {
      const edges = [58, 59, 60, 61].flatMap((c) => [c * CHUNK, c * CHUNK + 3, c * CHUNK + 7.5]);
      const at = (): number[] => edges.flatMap((t) => [v.dx(t), v.dy(t)]);
      const from = at();
      for (let i = 1; i < 40; i++) {
        v.cam.x += 0.37 / s;
        v.cam.y += 0.81 / s;
        const moved = at().map((p, k) => p - from[k]);
        expect(new Set(moved.filter((_, k) => k % 2 === 0)).size).toBe(1);
        expect(new Set(moved.filter((_, k) => k % 2 === 1)).size).toBe(1);
        expect(Math.abs(moved[0] + i * 0.37)).toBeLessThanOrEqual(1);
      }
    }));

  it('keeps clicks within half a pixel of what is drawn', () =>
    each((v, s) => {
      for (let i = 0; i < 40; i++) {
        v.cam.x += 0.013;
        v.cam.y += 0.029;
        const [x, y] = [3781 + i, 2688 - i],
          dpr = (v as unknown as { dpr: number }).dpr,
          p = v.tileToScreen(x, y),
          back = v.screenToTile(p.x, p.y);
        expect(Math.abs(p.x * dpr - v.dx(x))).toBeLessThanOrEqual(0.5 + 1e-6);
        expect(Math.abs(p.y * dpr - v.dy(y))).toBeLessThanOrEqual(0.5 + 1e-6);
        expect(back.x).toBeCloseTo(x, 6);
        expect(back.y).toBeCloseTo(y, 6);
        // (and the picture within a pixel of the camera)
        expect(Math.abs((x - v.cam.x) * s + (1001 * dpr) / 2 - v.dx(x))).toBeLessThanOrEqual(1 + 1e-6);
      }
    }));

  it('is the same picture as ever at the zoom levels', () => {
    for (const zoom of [0.5, 1, 2, 3])
      for (const dpr of [1, 2]) {
        const v = view(zoom, dpr);
        for (let i = 0; i < 50; i++) {
          v.cam.x += 0.0137;
          expect(v.dx(3790)).toBe(Math.round(((3790 - v.cam.x) * 16 * zoom + 1001 / 2) * dpr));
        }
      }
  });
});
