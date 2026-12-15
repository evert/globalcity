// The rover's way over its base's plot (rover.ts): the same from the same seed, inside the plot's margin, never under a
// module, out of its garage's door and back by the trip's end; trips one after another for as long as it drives; and
// the odds of finding ice.
import { describe, it, expect } from 'vitest';
import {
  CHUNK,
  ICE_STRETCHES,
  ICE_SURE_MS,
  ROVER_CYCLE_MS,
  ROVER_MARGIN,
  ROVER_STRETCH_MS,
  ROVER_TRIP_MS,
  ROVER_TRIP_TILES,
  RoverRoute,
  iceOdds,
  roverDriven,
  roverTrip,
  type RoverBlock,
} from '../src/index.ts';

const CX = 3,
  CY = 1,
  X0 = CX * CHUNK,
  Y0 = CY * CHUNK;
/** the garage (3x2) and some modules round it, as placed on the plot */
const GARAGE = { x: X0 + 20, y: Y0 + 30, w: 3, h: 2 };
const BLOCKS: RoverBlock[] = [GARAGE, { x: X0 + 24, y: Y0 + 29, w: 3, h: 3 }, { x: X0 + 10, y: Y0 + 10, w: 4, h: 4 }, { x: X0 + 30, y: Y0 + 12, w: 4, h: 2 }];
const route = (seed: number, blocks = BLOCKS) => new RoverRoute(seed, GARAGE.x, GARAGE.y, CX, CY, blocks);
const under = (x: number, y: number, blocks = BLOCKS) => blocks.some((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h);
const inPlot = (x: number, y: number) => x >= X0 + ROVER_MARGIN && x < X0 + CHUNK - ROVER_MARGIN && y >= Y0 + ROVER_MARGIN && y < Y0 + CHUNK - ROVER_MARGIN;
const ALL = ROVER_TRIP_TILES;

describe('the rover’s way', () => {
  it('leaves by the garage’s door, west of its south-west tile', () => {
    expect(route(7).at(0)).toEqual({ x: GARAGE.x - 1, y: GARAGE.y + 1, facing: -1 });
  });

  it('is the same from the same seed, another from another', () => {
    const a = route(42),
      b = route(42),
      c = route(43);
    for (const d of [10, 250, 1000, 5000]) expect(b.at(d)).toEqual(a.at(d));
    expect([10, 250, 1000].some((d) => c.at(d).x !== a.at(d).x || c.at(d).y !== a.at(d).y)).toBe(true);
    // (asked for out of order: worked out as far as asked, the same)
    const late = route(42);
    expect(late.at(5000)).toEqual(a.at(5000));
    expect(late.at(250)).toEqual(a.at(250));
  });

  it('stays inside the plot’s margin and never drives under a module, all its trip', () => {
    for (const seed of [1, 2, 3, 99, 12345]) {
      const r = route(seed);
      for (let d = 0; d <= ALL; d += 0.5) {
        const p = r.at(d);
        for (const x of [Math.floor(p.x), Math.ceil(p.x)])
          for (const y of [Math.floor(p.y), Math.ceil(p.y)]) {
            expect(inPlot(x, y), `seed ${seed} at ${d}: ${x},${y} in the plot`).toBe(true);
            expect(under(x, y), `seed ${seed} at ${d}: ${x},${y} under a module`).toBe(false);
          }
      }
    }
  });

  it('drives at its speed, along the rows and columns, and gets all over the plot', () => {
    const r = route(5);
    const seen = new Set<string>();
    let prev = r.at(0);
    for (let d = 0.25; d <= r.length(); d += 0.25) {
      const p = r.at(d);
      // (a quarter tile further on: along a row or a column, or round a corner)
      expect(Math.abs(p.x - prev.x) + Math.abs(p.y - prev.y)).toBeCloseTo(0.25, 6);
      expect(p.x === prev.x || p.y === prev.y || (Number.isInteger(prev.x) && Number.isInteger(prev.y)) || Number.isInteger(p.x)).toBe(true);
      if (p.x !== prev.x) expect(p.facing).toBe(p.x > prev.x ? 1 : -1);
      seen.add(`${Math.floor((p.x - X0) / 16)},${Math.floor((p.y - Y0) / 16)}`);
      prev = p;
    }
    expect(seen.size, 'two hours of driving reach most of the plot’s quarters of quarters').toBeGreaterThanOrEqual(12);
  });

  it('boxed in, it stays at its door', () => {
    const wall: RoverBlock[] = [
      GARAGE,
      { x: X0, y: Y0, w: CHUNK, h: 29 },
      { x: X0, y: Y0 + 33, w: CHUNK, h: 31 },
      { x: X0, y: Y0, w: 18, h: CHUNK },
      { x: X0 + 23, y: Y0, w: 41, h: CHUNK },
    ];
    const r = route(3, wall);
    const door = r.at(0);
    expect(under(door.x, door.y, wall)).toBe(false);
    for (const d of [1, 10, 100]) {
      const p = r.at(d);
      expect(under(Math.round(p.x), Math.round(p.y), wall)).toBe(false);
    }
  });

  it('is back at its door by the end of its trip, by the shortest way round the modules', () => {
    for (const seed of [1, 7, 11, 99, 4242]) {
      const r = route(seed);
      const len = r.length();
      expect(len, `seed ${seed}: the trip fills most of its time`).toBeGreaterThan(ROVER_TRIP_TILES * 0.9);
      expect(len).toBeLessThanOrEqual(ROVER_TRIP_TILES);
      expect(r.at(len)).toMatchObject({ x: GARAGE.x - 1, y: GARAGE.y + 1 });
      expect(r.at(ROVER_TRIP_TILES + 100), 'and waits there').toMatchObject({ x: GARAGE.x - 1, y: GARAGE.y + 1 });
      expect(r.home(len - 1)).toBe(false);
      expect(r.home(len)).toBe(true);
      expect(r.home(0), 'setting out').toBe(false);
    }
    // (a short trip: out, and home in time)
    const short = new RoverRoute(3, GARAGE.x, GARAGE.y, CX, CY, BLOCKS, 60);
    expect(short.length()).toBeLessThanOrEqual(60);
    expect(short.at(short.length())).toMatchObject({ x: GARAGE.x - 1, y: GARAGE.y + 1 });
  });
});

describe('trips', () => {
  it('cut the driving into trips, each on its own way, one after the other', () => {
    expect(roverTrip(9, 0)).toEqual({ seed: roverTrip(9, ROVER_TRIP_MS - 1).seed, tiles: 0 });
    const a = roverTrip(9, ROVER_TRIP_MS / 2),
      b = roverTrip(9, ROVER_TRIP_MS * 1.5);
    expect(a.tiles).toBeCloseTo(ROVER_TRIP_TILES / 2);
    expect(b.tiles).toBeCloseTo(ROVER_TRIP_TILES / 2);
    expect(b.seed).not.toBe(a.seed);
    // (a hundred trips: as many ways)
    expect(new Set(Array.from({ length: 100 }, (_, k) => roverTrip(9, k * ROVER_TRIP_MS).seed)).size).toBe(100);
    // the ways come round again after the cycle: the server can take it off the driving time
    expect(roverTrip(9, ROVER_CYCLE_MS + 1234)).toEqual(roverTrip(9, 1234));
  });

  it('a rover that has driven for months is worked out as quickly as a new one: one trip’s way', () => {
    const at = (driven: number) => {
      const t = roverTrip(77, driven);
      return route(t.seed).at(t.tiles);
    };
    const t0 = performance.now();
    for (let k = 0; k < 50; k++) at(k * 3_600_000 * 24 * 30 + 1_234_567);
    const late = performance.now() - t0;
    // every point of a year of driving, sampled: on the plot, never under a module
    for (let ms = 0; ms < 365 * 86_400_000; ms += 86_400_000 / 7) {
      const p = at(ms);
      expect(inPlot(Math.round(p.x), Math.round(p.y))).toBe(true);
      expect(under(Math.round(p.x), Math.round(p.y))).toBe(false);
    }
    expect(late, 'fifty trips, months apart, in well under a second').toBeLessThan(1000);
  });

  it('drives on from one trip into the next without a jump: both at the door', () => {
    for (const seed of [3, 30, 300]) {
      const end = roverTrip(seed, ROVER_TRIP_MS - 1),
        start = roverTrip(seed, ROVER_TRIP_MS);
      const p = route(end.seed).at(end.tiles),
        q = route(start.seed).at(start.tiles);
      expect(p.x).toBeCloseTo(q.x, 2);
      expect(p.y).toBeCloseTo(q.y, 2);
    }
  });
});

describe('finding ice', () => {
  it('more likely every stretch, and certain by the last', () => {
    expect(iceOdds(1)).toBeCloseTo(1 / ICE_STRETCHES);
    expect(iceOdds(ICE_STRETCHES)).toBe(1);
    expect(ICE_SURE_MS).toBe(ICE_STRETCHES * ROVER_STRETCH_MS);
  });

  it('half the rovers find it within two hours, nine in ten within three', () => {
    let left = 1,
      half = 0,
      most = 0;
    for (let k = 1; k <= ICE_STRETCHES; k++) {
      left *= 1 - iceOdds(k);
      if (!half && left <= 0.5) half = k * ROVER_STRETCH_MS;
      if (!most && left <= 0.1) most = k * ROVER_STRETCH_MS;
    }
    const H = 3_600_000;
    expect(half).toBeGreaterThan(H);
    expect(half).toBeLessThanOrEqual(2 * H);
    expect(most).toBeLessThanOrEqual(3 * H);
  });

  it('how long it has driven, from what the server last said', () => {
    const r = { x: 0, y: 0, seed: 1, driven: 600_000, at: 1_000_000, out: true };
    expect(roverDriven(r, 1_300_000)).toBe(900_000);
    expect(roverDriven({ ...r, out: false }, 1_300_000)).toBe(600_000);
    expect(roverDriven(r, 1e12), 'for as long as it drives').toBe(600_000 + 1e12 - 1_000_000);
  });
});
