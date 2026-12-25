// The Mars workshop's loader (marsloader.ts): its way round what stands there, and where it is on it.
import { describe, expect, it } from 'vitest';
import { landOf } from '@globalcity/shared';
import { LOADER_PX_MS, loaderAt, loaderWay } from '../src/marsloader.ts';

const land = landOf([[1, 0]]);
const shop = { x: 100, y: 10, w: 4, h: 4 };

describe('the workshop’s loader', () => {
  it('drives from beside the workshop to beside the site, round what is in its way', () => {
    const site = { x: 110, y: 12, w: 2, h: 2 };
    const solid = (r: typeof shop, x: number, y: number) => x >= r.x && x < r.x + r.w && y >= r.y && y < r.y + r.h;
    const wall = (x: number, y: number) => x === 107 && y < 20;
    const way = loaderWay(land, shop, site, (x, y) => solid(shop, x, y) || solid(site, x, y) || wall(x, y))!;
    expect(way.some((p) => wall(p.x, p.y) || solid(shop, p.x, p.y))).toBe(false);
    for (let i = 1; i < way.length; i++) expect(Math.abs(way[i].x - way[i - 1].x) + Math.abs(way[i].y - way[i - 1].y)).toBe(1);
    expect(way.some((p) => p.y >= 20)).toBe(true);
    const end = way.at(-1)!;
    expect(
      [
        [-1, 0],
        [1, 0],
        [0, -1],
        [0, 1],
      ].some(([dx, dy]) => solid(site, end.x + dx, end.y + dy)),
    ).toBe(true);
    // (walled in: none)
    expect(loaderWay(land, shop, site, () => true)).toBeNull();
  });
  it('goes out loaded, comes back empty, an art pixel at a time', () => {
    const way = [0, 1, 2].map((x) => ({ x, y: 5 }));
    const at = (k: number) => loaderAt(way, k * LOADER_PX_MS);
    expect(at(0)).toEqual({ x: 0, y: 5, d: 1, loaded: true });
    let was = at(0);
    for (let k = 1; k < 400; k++) {
      const now = at(k);
      expect(Math.abs(now.x - was.x)).toBeLessThanOrEqual(1 / 16);
      was = now;
    }
    expect(at(24)).toMatchObject({ x: 1, loaded: true, d: 1 });
    expect(at(48 + 24)).toMatchObject({ x: 1, loaded: false, d: 3 });
  });
});
