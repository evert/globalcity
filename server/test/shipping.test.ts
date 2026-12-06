// Sea routes (shipping.ts): ships keep to open water, tile by tile, even past land too thin for the coarse grid to see.
import { describe, it, expect } from 'vitest';
import { RIVER, isWater, type PortInfo } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { ShippingPlanner } from '../src/shipping.ts';

/** A 512 x 256 sea with two walls of land, 3 tiles thick, from the top nearly to the bottom (a gap at y 228..247), and a
 *  little island at each end of the voyage. */
function seaWorld(): World {
  const w = new World(512, 256);
  for (let y = 0; y < w.H; y++)
    for (let x = 0; x < w.W; x++) {
      const wall = (x >= 201 && x <= 203) || (x >= 449 && x <= 451);
      const gap = y >= 228 && y < 248;
      const island = (x >= 96 && x < 104 && y >= 96 && y < 104) || (x >= 296 && x < 304 && y >= 96 && y < 104);
      if (!(wall && !gap) && !island) w.tiles[y * w.W + x] = RIVER;
    }
  return w;
}

describe('sea routes', () => {
  it('go round land, never over it', () => {
    const world = seaWorld();
    const planner = new ShippingPlanner(world);
    const ports: PortInfo[] = [
      { x: 100, y: 100, ownerId: 'a' },
      { x: 300, y: 100, ownerId: 'b' },
    ];
    planner.setPorts(ports);
    while (planner.routes.length === 0) planner.step(1e9);
    const [r] = planner.routes;
    const p = r.pts;
    // every tile a ship passes is water (sampled finely along each leg)
    let deepest = 0;
    for (let i = 2; i < p.length; i += 2) {
      const n = Math.ceil(Math.hypot(p[i] - p[i - 2], p[i + 1] - p[i - 1]) * 8);
      for (let s = 0; s <= n; s++) {
        const x = Math.round(p[i - 2] + ((p[i] - p[i - 2]) * s) / n),
          y = Math.round(p[i - 1] + ((p[i + 1] - p[i - 1]) * s) / n);
        expect(isWater(world.tiles[y * world.W + (((x % world.W) + world.W) % world.W)]), `${x},${y}`).toBe(true);
        deepest = Math.max(deepest, y);
      }
    }
    expect(deepest).toBeGreaterThanOrEqual(228); // through the gap
    // and from the water by one port to the water by the other
    expect(Math.hypot(p[0] - 100, p[1] - 100)).toBeLessThan(8);
    expect(Math.hypot(p[p.length - 2] - 300, p[p.length - 1] - 100)).toBeLessThan(8);
  });

  it('give a port with no way to the sea no routes', () => {
    const world = seaWorld();
    // a pond in the middle of a big island
    for (let y = 20; y < 90; y++) for (let x = 20; x < 90; x++) world.tiles[y * world.W + x] = 0;
    for (let y = 50; y < 56; y++) for (let x = 50; x < 56; x++) world.tiles[y * world.W + x] = RIVER;
    const planner = new ShippingPlanner(world);
    planner.setPorts([
      { x: 48, y: 48, ownerId: 'a' },
      { x: 300, y: 100, ownerId: 'b' },
    ]);
    planner.step(1e9);
    expect(planner.routes).toEqual([]);
  });
});
