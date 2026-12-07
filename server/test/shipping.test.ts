// Sea routes (shipping.ts): ships keep to open water, tile by tile, even past land too thin for the coarse grid to see.
import { describe, it, expect } from 'vitest';
import { RIVER, VBRIDGE, VRAIL, HPOWER, BULLBIT, LOMASK, isWater, type PortInfo } from '@globalcity/shared';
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

/** The sea of seaWorld with its walls closed (the sea wraps round the date line: no way round them) but for a channel
 *  through the first at y 120..(120 + width - 1), and a north-south bridge across it down the middle of the wall (x 202). */
function bridgedWorld(width: number, under = false): World {
  const w = seaWorld();
  for (let y = 0; y < w.H; y++) for (let x = 449; x <= 451; x++) w.tiles[y * w.W + x] = 0;
  for (let y = 0; y < w.H; y++)
    for (let x = 201; x <= 203; x++) {
      const channel = y >= 120 && y < 120 + width;
      // (under: a rail tunnel and a power line under the water beside the bridge, as a city lays them: x 201, 202, the
      // bridge at 203 with open water east of it, where its raised halves go)
      const deck = under ? 203 : 202;
      w.tiles[y * w.W + x] = !channel ? 0 : x === deck ? VBRIDGE | BULLBIT : under ? (x === 201 ? VRAIL : HPOWER) | BULLBIT : RIVER;
    }
  return w;
}

/** Plan the route between the two islands' ports (null: none). */
function routeAcross(world: World): number[] | null {
  const planner = new ShippingPlanner(world);
  planner.setPorts([
    { x: 100, y: 100, ownerId: 'a' },
    { x: 300, y: 100, ownerId: 'b' },
  ]);
  for (let i = 0; i < 20 && planner.routes.length === 0; i++) planner.step(1e9);
  return planner.routes[0]?.pts ?? null;
}

describe('sea routes', () => {
  it('pass a bridge that opens for ships, through its middle, and not one too short to', () => {
    const world = bridgedWorld(7); // the deck 120..126: opens at 122..124
    const p = routeAcross(world);
    expect(p, 'a route through the drawbridge').not.toBeNull();
    // where the route crosses the bridge's column: one of the three middle tiles
    let crossed = -1;
    for (let i = 2; i < p!.length; i += 2) {
      const n = Math.ceil(Math.hypot(p![i] - p![i - 2], p![i + 1] - p![i - 1]) * 8);
      for (let s = 0; s <= n; s++) {
        const x = Math.round(p![i - 2] + ((p![i] - p![i - 2]) * s) / n),
          y = Math.round(p![i - 1] + ((p![i + 1] - p![i - 1]) * s) / n);
        if (x === 202) crossed = y;
        const t = world.tiles[y * world.W + x] & LOMASK;
        expect(isWater(world.tiles[y * world.W + x]) || t === VBRIDGE, `${x},${y}`).toBe(true);
      }
    }
    expect(crossed).toBeGreaterThanOrEqual(122);
    expect(crossed).toBeLessThanOrEqual(124);
    // a 4-tile bridge never opens: no way through
    expect(routeAcross(bridgedWorld(4))).toBeNull();
  });

  it('pass over rail tunnels and power lines under the water (beside a drawbridge here)', () => {
    expect(routeAcross(bridgedWorld(7, true)), 'through the drawbridge, over the tunnel and the cable').not.toBeNull();
  });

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
