// What the Venus landers teach a city's fire service, in a simulation of its own with the dice loaded: with the
// suits (lander 1) its stations hold a wildfire from its start, with the sensors (lander 2) none breaks out in reach of
// one, and their reach grows from 12 tiles to 14 (lander 3). (The helicopters, lander 4: firehelis.test.ts.)
import { afterEach, describe, expect, it, vi } from 'vitest';
import { FIRE, FIRE_SPREAD_P, FIRE_STATION_RANGE, LASTFIRE, LOMASK, WILDFIRE_SPREAD_P, WILDFIRE_SURGE_MS, type ToolId } from '@globalcity/shared';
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
  wildfireUntil: Map<string, number>;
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

describe('the sensors (lander 2), in reach of a fire station', () => {
  /** A city with a station at work (or, `cut`, one that has lost its power), then nothing to burn in it but a park `d`
   *  tiles from there (or `what`, built there instead). */
  const near = (landers: number, d: number, what: ToolId = 'park', cut = false) => {
    const c = city(landers);
    c.sim.tick(); // (the station gets its power, and its reach)
    expect(c.inside.stations).toHaveLength(1);
    if (cut) {
      for (let y = Y; y < Y + 5; y++) for (let x = X; x < SX - 1; x++) c.world.set(x, y, 0);
      c.sim.tick();
      expect(c.inside.stations).toHaveLength(0);
    }
    for (let y = 0; y < 64; y++) for (let x = 0; x < 64; x++) c.world.set(x, y, 0);
    const x = SX + d;
    c.build(what, x, SY);
    /** Did one of `n` outbreaks on this roll burn anything there? (each picks whatever there is to burn) */
    const burns = (r: number, n = 20): boolean => {
      roll(r);
      for (let k = 0; k < n; k++) c.inside.outbreak(c.p);
      for (let i = x - 4; i < x + 5; i++) for (let j = SY - 4; j < SY + 5; j++) if (c.burning(i, j)) return true;
      return false;
    };
    return { ...c, burns };
  };
  const ROLLS = [0.95, 0.97, 0.99, 0.999999];

  it('let none start, whatever the dice', () => {
    for (const r of ROLLS) expect(near(2, FIRE_STATION_RANGE).burns(r), `${r}`).toBe(false);
    for (const r of ROLLS) expect(near(3, FIRE_STATION_RANGE + 2).burns(r), `${r}, three landers`).toBe(false);
  });
  it('let one start just out of reach, or with one lander', () => {
    expect(near(2, FIRE_STATION_RANGE + 1).burns(0.999999)).toBe(true);
    expect(near(1, FIRE_STATION_RANGE).burns(0.999999)).toBe(true);
  });
  it('do nothing out of reach: one starts there on any roll, as without landers', () => {
    for (const n of [0, 2]) for (const r of [0, 0.5, ...ROLLS]) expect(near(n, FIRE_STATION_RANGE + 1).burns(r), `${n} landers, ${r}`).toBe(true);
  });
  it('cover a building that stands partly in reach', () => {
    // (its left column is the last in reach; the highest roll picks its bottom right tile)
    expect(near(2, FIRE_STATION_RANGE + 1, 'residential').burns(0.999999)).toBe(false);
    expect(near(2, FIRE_STATION_RANGE + 2, 'residential').burns(0.999999)).toBe(true);
  });
  it('need the station to have power', () => {
    expect(near(2, FIRE_STATION_RANGE, 'park', true).burns(0.5)).toBe(true);
  });
});

describe('the suits (lander 1), as a wildfire surges', () => {
  /** Does a fire `d` tiles from the station spread to the park beside it, on a roll that only a surging fire spreads on?
   *  (`cut`: the station lost its power.) */
  const spreads = (landers: number, d: number, cut = false): boolean => {
    const c = city(landers);
    const x = SX + d;
    c.build('park', x, SY);
    c.build('park', x, SY + 1);
    c.sim.tick();
    expect(c.inside.stations).toHaveLength(1);
    if (cut) c.inside.stations = [];
    c.inside.wildfireUntil.set(c.p.id, Date.now() + WILDFIRE_SURGE_MS);
    expect(c.sim.ignite(x, SY)).toBe(true);
    c.inside.fireStep(); // (a fire burns for a tick before it spreads)
    roll((FIRE_SPREAD_P + WILDFIRE_SPREAD_P) / 2);
    c.inside.fireStep();
    return c.burning(x, SY + 1);
  };
  it('hold it from its start in reach of a fire station, where it spreads without them', () => {
    expect(spreads(0, 6)).toBe(true);
    expect([1, 2, 3, 4].map((n) => spreads(n, 6))).toEqual([false, false, false, false]);
  });
  it('but not out of reach, nor without power', () => {
    expect(spreads(1, FIRE_STATION_RANGE)).toBe(false);
    expect(spreads(1, FIRE_STATION_RANGE + 1)).toBe(true);
    expect(spreads(1, 6, true)).toBe(true);
  });
});

describe('the pumps (lander 3)', () => {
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
    expect([0, 2, 3].map(reach)).toEqual([FIRE_STATION_RANGE, FIRE_STATION_RANGE, FIRE_STATION_RANGE + 2]);
  });
  it('hold fires 13 and 14 tiles out, which spread without them', () => {
    for (const d of [13, 14]) {
      expect(spreads(2, d), `${d} tiles out, two landers`).toBe(true);
      expect(spreads(3, d), `${d} tiles out, three landers`).toBe(false);
    }
    expect(spreads(2, 12), 'in reach all along').toBe(false);
    expect(spreads(3, 15), 'out of reach still').toBe(true);
  });
});
