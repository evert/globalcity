// What the Venus landers teach a city's fire service, in a simulation of its own with the dice loaded: the sensors
// (lander 3) catch outbreaks far from any station, and a station's reach grows from 12 tiles to 14 (lander 4).
// (The gear, lander 2, against a wildfire: wildfire.test.ts.)
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FIRE, FIRE_PREVENTED_P, FIRE_SPREAD_P, FIRE_STATION_RANGE, LASTFIRE, LOMASK, type ToolId } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players, type PlayerRecord } from '../src/players.ts';
import { Places } from '../src/places.ts';
import { Sim } from '../src/sim.ts';
import { applyBuild } from '../src/tools.ts';

/** The parts of the simulation tested on their own. */
interface Inside {
  outbreak(p: PlayerRecord): void;
  fireStep(): void;
  stations: { i: number; range: number }[];
}

const X = 8,
  Y = 8;
/** The fire station's middle. */
const SX = X + 5,
  SY = Y + 1;

/** A city with a powered fire station, which `landers` Venus landers have taught. */
function city(landers: number) {
  const world = new World(256, 128);
  const players = new Players(world, new Places());
  const sim = new Sim(world, players, { randomFires: false });
  const p = players.create('Firewatch');
  p.funds = 1_000_000;
  p.peakPop = 1_000_000; // (fires spread into a city big enough for fire stations)
  p.fireLevel = landers;
  expect(players.claim(p, 0, 0).ok).toBe(true);
  const build = (tool: ToolId, x: number, y: number): void => {
    const r = applyBuild({ world, players } as never, p, tool, x, y, { ignoreMilestones: true });
    expect(r, `${tool} at ${x},${y}`).toMatchObject({ ok: true });
  };
  build('coal', X + 1, Y + 1);
  build('fire', SX, SY);
  const inside = sim as unknown as Inside;
  const burning = (x: number, y: number): boolean => {
    const id = world.get(x, y) & LOMASK;
    return id >= FIRE && id <= LASTFIRE;
  };
  return { world, sim, inside, p, build, burning };
}

/** Every roll of the dice comes out `r` (chance(p) is r < p). */
const roll = (r: number) => vi.spyOn(Math, 'random').mockReturnValue(r);
afterEach(() => void vi.restoreAllMocks());

describe('the sensors (lander 3)', () => {
  // the only thing to burn: a park far out of the station's reach
  const PX = SX + 40,
    PY = SY + 40;
  const outbreak = (landers: number, r: number): boolean => {
    const c = city(landers);
    c.sim.tick(); // (the station gets its power, and its reach)
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) c.world.set(x, y, 0);
    c.build('park', PX, PY);
    roll(r);
    c.inside.outbreak(c.p);
    return c.burning(PX, PY);
  };

  it('catch most outbreaks anywhere in the city', () => {
    expect(outbreak(2, 0), 'two landers: no station near, it breaks out').toBe(true);
    expect(outbreak(3, 0), 'three: caught').toBe(false);
    expect(outbreak(3, FIRE_PREVENTED_P - 0.01)).toBe(false);
  });
  it('but not every one', () => {
    expect(outbreak(3, FIRE_PREVENTED_P)).toBe(true);
  });
});

describe('the pumps (lander 4)', () => {
  /** Does a fire `d` tiles from the station spread to the park beside it, on a roll that a station in reach stops? */
  const spreads = (landers: number, d: number): boolean => {
    const c = city(landers);
    const x = SX + d;
    c.build('park', x, SY);
    c.build('park', x, SY + 1);
    c.sim.tick();
    expect(c.inside.stations, 'the station is at work').toHaveLength(1);
    expect(c.sim.ignite(x, SY)).toBe(true);
    c.inside.fireStep(); // (a fire burns for a tick before it spreads)
    roll(FIRE_SPREAD_P * 0.75); // (it spreads on its own, not at half the odds)
    c.inside.fireStep();
    return c.burning(x, SY + 1);
  };

  it('give a station two tiles more reach', () => {
    const reach = (landers: number): number => {
      const c = city(landers);
      c.sim.tick();
      return c.inside.stations[0].range;
    };
    expect([0, 3, 4].map(reach)).toEqual([FIRE_STATION_RANGE, FIRE_STATION_RANGE, FIRE_STATION_RANGE + 2]);
  });
  it('hold fires 13 and 14 tiles out, which spread without them', () => {
    for (const d of [13, 14]) {
      expect(spreads(3, d), `${d} tiles out, three landers`).toBe(true);
      expect(spreads(4, d), `${d} tiles out, four landers`).toBe(false);
    }
    expect(spreads(3, 12), 'in reach all along').toBe(false);
    expect(spreads(4, 15), 'out of reach still').toBe(true);
  });
});
