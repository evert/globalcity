// A world smaller than the configured one (the Moon beside the Earth: setup.ts configures the fixture Earth's size)
// keeps to its own size: a zone's route at its east edge stops there, it doesn't wrap round to the next row's west
// edge as it would in the bigger world's rows.
import { describe, it, expect, beforeAll } from 'vitest';
import { ROADS, RESBASE, COMBASE, ZONEBIT, WORLD_W } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players } from '../src/players.ts';
import { Places } from '../src/places.ts';
import { Sim } from '../src/sim.ts';

const W = 512,
  H = 256;

/** A small empty world and its sim, with a 3x3 zone of `base` centred at (x, y). */
function smallWorld(): { world: World; sim: Sim; zone: (base: number, x: number, y: number) => void } {
  const world = new World(W, H);
  const sim = new Sim(world, new Players(world, new Places()), { randomFires: false });
  const zone = (base: number, x: number, y: number): void => {
    for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) world.set(x + dx, y + dy, base + (dy + 1) * 3 + dx + 1);
    world.set(x, y, world.get(x, y) | ZONEBIT);
  };
  return { world, sim, zone };
}

describe('a smaller world', () => {
  beforeAll(() => {
    expect(WORLD_W, 'the configured world is bigger').toBeGreaterThan(W);
  });

  it('a zone at the east edge has no route through the next row’s west edge', () => {
    const { world, sim, zone } = smallWorld();
    zone(RESBASE, W - 2, 10);
    // what the configured world's rows would put beside it: (W, 10) there is (0, 11) here, and its neighbour (W + 1,
    // 10) is (1, 11)
    world.set(0, 11, ROADS);
    zone(COMBASE, 2, 12);
    expect(sim.findRoute(W - 2, 10, 'res')).toBe('noRoad');
    expect(sim.findTripMode(W - 2, 10, 'res')).toBe('car');
  });

  it('a route along the east edge is found', () => {
    const { world, sim, zone } = smallWorld();
    zone(RESBASE, W - 2, 10);
    for (let y = 10; y <= 13; y++) world.set(W - 4, y, ROADS);
    zone(COMBASE, W - 2, 14);
    expect(sim.findRoute(W - 2, 10, 'res')).toBe('ok');
    expect(sim.findTripMode(W - 2, 10, 'res'), 'a short walk').toBe('walk');
  });
});
