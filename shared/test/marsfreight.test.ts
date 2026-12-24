// Mars' freight trains (marsfreight.ts): which line runs where, where its train is, and what it moves.
import { describe, expect, it } from 'vitest';
import {
  AIR_PLANT,
  LVRAIL,
  LHPOWER,
  PIPEBASE,
  PIPEHRAILV,
  LHRAIL,
  CHUNK,
  fillDomes,
  trackNet,
  CAR_KG,
  FOOD_FILL,
  FREIGHT_CARS,
  FREIGHT_GAP,
  FREIGHT_SPEED,
  FREIGHT_STOP_MS,
  addKept,
  airMade,
  alongLine,
  bedsOpen,
  domeHolds,
  domeStep,
  freightAt,
  freightLines,
  freightRoundMs,
  freightRounds,
  haul,
  isSustained,
  kept,
  mustLeave,
  newDomeLife,
  portTiles,
  stationTile,
  type DomeLife,
  type DomeRoom,
  type RailNet,
} from '../src/index.ts';

/** Track drawn as '#': connected pieces by flood fill. */
function net(rows: string[]): RailNet {
  const on = (x: number, y: number): boolean => rows[y]?.[x] === '#';
  const piece = new Map<string, number>();
  let n = 0;
  rows.forEach((row, y) =>
    [...row].forEach((_, x) => {
      if (!on(x, y) || piece.has(`${x},${y}`)) return;
      const q = [[x, y]];
      piece.set(`${x},${y}`, ++n);
      for (const [a, b] of q)
        for (const [i, j] of [
          [a + 1, b],
          [a - 1, b],
          [a, b + 1],
          [a, b - 1],
        ])
          if (on(i, j) && !piece.has(`${i},${j}`)) {
            piece.set(`${i},${j}`, n);
            q.push([i, j]);
          }
    }),
  );
  return { W: rows[0].length, H: rows.length, track: (x, y) => piece.get(`${x},${y}`), joined: () => true };
}
const blank = (w: number, h: number): string[][] => Array.from({ length: h }, () => Array<string>(w).fill('.'));
const put = (g: string[][], x0: number, y0: number, x1: number, y1: number): void => {
  for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++) for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) g[y][x] = '#';
};
// a station at (1, 8), its stop (2, 10); domes at (6, 1) and (16, 1), their south ports (9, 8) and (19, 8)
const station = { id: 's', x: 1, y: 8 },
  a = { id: 'a', dome: 'dome7' as const, x: 6, y: 1 },
  b = { id: 'b', dome: 'dome7' as const, x: 16, y: 1 };
const grid = (): string[][] => {
  const g = blank(30, 14);
  put(g, 2, 10, 19, 10);
  put(g, 9, 8, 9, 10);
  put(g, 19, 8, 19, 10);
  return g;
};
const lines = (g: string[][], domes = [a, b]) => freightLines(net(g.map((r) => r.join(''))), [station], domes);

describe('the lines', () => {
  it('start at the station and take in every dome on the track, the nearest first', () => {
    expect(stationTile(1, 8)).toEqual({ x: 2, y: 10 });
    expect(portTiles('dome7', 6, 1)[2]).toEqual({ x: 9, y: 8 });
    expect(lines(grid(), [b, a]).map((l) => l.stops.map((s) => s.id))).toEqual([['s', 'a', 'b']]);
  });
  it('are none without a station on the track, or a dome', () => {
    const g = grid();
    g[10][5] = '.';
    expect(lines(g)).toEqual([]);
    expect(lines(grid(), [])).toEqual([]);
    expect(freightLines(net(grid().map((r) => r.join(''))), [], [a])).toEqual([]);
  });
  it('are one a piece of track, however many stations', () => {
    const two = freightLines(net(grid().map((r) => r.join(''))), [station, { id: 't', x: 4, y: 8 }], [a, b]);
    expect(two.map((l) => l.stops[0].id)).toEqual(['s']);
  });
});

describe('track that crosses', () => {
  const world = (tiles: Record<string, number>) => ({ W: 1024, H: 1024, get: (x: number, y: number) => tiles[`${x},${y}`] ?? 0 });
  it('goes straight over a pipe, and past a gate with a pipe into it', () => {
    const n = trackNet(world({ '5,4': LVRAIL, '5,5': PIPEHRAILV, '5,6': LVRAIL, '6,5': LHRAIL, '4,5': PIPEBASE + 10, '7,5': LHPOWER }), 0, 0);
    expect(n.track(5, 4)).toBe(n.track(5, 6));
    expect(n.track(6, 5)).not.toBe(n.track(5, 5));
    expect(n.past!(5, 5, true)).toBe(true);
    expect(n.past!(5, 5, false)).toBe(false);
    expect(n.track(4, 5)).toBeUndefined();
    expect(n.track(CHUNK, 5)).toBeUndefined();
  });
});

describe('the train', () => {
  const cars = (l: ReturnType<typeof lines>[number], t: number) => {
    const at = freightAt(l, t)!;
    const c = Array.from({ length: FREIGHT_CARS }, (_, i) => alongLine(at.pts, at.d - i * FREIGHT_GAP)!);
    // (in the same order whichever way it goes: the engine first)
    return at.back ? c.reverse() : c;
  };
  it('never jumps, stands at each stop, and comes round to where it began', () => {
    // (straight on past a dome's port as well as in and out of one: dome c's north port on the line itself)
    const c = { id: 'c', dome: 'dome7' as const, x: 10, y: 11 },
      g = [...grid(), ...blank(30, 6)];
    for (const l of [...lines(grid()), ...freightLines(net(g.map((r) => r.join(''))), [station], [c, b])]) {
      const ms = freightRoundMs(l);
      expect(ms).toBeGreaterThan(2 * (l.stops.length - 1) * FREIGHT_STOP_MS);
      let was = cars(l, 0);
      for (let t = 50; t <= ms; t += 50) {
        const now = cars(l, t);
        now.forEach((p, i) => {
          expect(p, `car ${i} at ${t}`).toBeTruthy();
          expect(Math.hypot(p.x - was[i].x, p.y - was[i].y), `car ${i} at ${t} of ${ms}`).toBeLessThan((FREIGHT_SPEED * 50) / 1000 + 1e-6);
        });
        was = now;
      }
      expect(freightAt(l, ms + 1234)).toEqual(freightAt(l, 1234));
    }
  });
  it('counts its rounds by the clock, the same in one step or many', () => {
    const [l] = lines(grid()),
      ms = freightRoundMs(l);
    expect(freightRounds(l, 0, ms * 3.5)).toBe(3);
    let n = 0;
    for (let t = 0; t < ms * 3.5; t += 600_000) n += freightRounds(l, t, Math.min(ms * 3.5, t + 600_000));
    expect(n).toBe(3);
  });
});

describe('what it moves', () => {
  const dome = (air: number, water: number, food: number, earth = 0): { id: 'dome7'; life: DomeLife } => ({
    id: 'dome7',
    life: { ...newDomeLife(), stock: { air: kept(air), water: kept(water), food: kept(food, earth) } },
  });
  it('fills the domes by a car a round, the emptier ones more, and loses nothing', () => {
    const r = haul({ food: kept(9_000, 9_000) }, [dome(0, 0, 300), dome(0, 0, 0)], 2, 0);
    const [a1, b1] = r.domes.map((d) => d.stock.food);
    expect(b1.kg).toBeGreaterThan(a1.kg - 300);
    expect(a1.kg + b1.kg).toBeCloseTo(300 + CAR_KG.food * 2, 6);
    expect(a1.earth + b1.earth).toBeCloseTo(CAR_KG.food * 2, 6);
    expect(r.spare.food.kg).toBeCloseTo(9_000 - CAR_KG.food * 2, 6);
  });
  it('brings no more than there is room for', () => {
    const r = haul({ food: kept(9e6) }, [dome(0, 0, 0)], 1_000, 0);
    expect(r.domes[0].stock.food.kg).toBeCloseTo(domeHolds('dome7', 'food') * FOOD_FILL, 6);
  });
  it('leaves its air and water alone', () => {
    const r = haul({ food: kept(9e6) }, [dome(10, 20, 0)], 5, 0);
    expect(r.domes[0].stock).toMatchObject({ air: { kg: 10 }, water: { kg: 20 } });
  });
  it('takes what a dome grew too much of back to the base, as far as it has room', () => {
    const r = haul({ food: kept() }, [dome(5_000, 3_000, 950)], 1, 100);
    expect(r.spare.food.kg).toBeCloseTo(100, 9);
    expect(r.domes[0].stock.food.kg).toBeCloseTo(850, 9);
    expect(haul({ food: kept() }, [dome(5_000, 3_000, 700)], 1, 100).spare.food.kg).toBe(0);
  });
  it('moves nothing between rounds', () => {
    const d = dome(1, 2, 3);
    expect(haul({ food: kept(9) }, [d], 0, 9).domes).toEqual([d.life]);
  });
});

describe('the first dome, all of it', () => {
  const rooms: DomeRoom[] = [
    { id: 'greenhouse', x: 1, y: 2 },
    { id: 'quarters', x: 2, y: 4 },
  ];
  /** `days` of a base with one air plant, a dome, its pipe and its train; the ice left by a fuel plant */
  function run(days: number, people: number, earthFood: number, workers = 4) {
    const [line] = lines(grid(), [a]);
    let life = newDomeLife(),
      base = { air: kept(), water: kept(), food: kept() },
      oxygen = kept(8_000),
      opened = 0,
      lived = 0;
    base.food = kept(earthFood, earthFood);
    for (let m = 0; m < days * 144; m++) {
      const made = airMade(oxygen, 1, AIR_PLANT.holds - base.air.kg, 1 / 6);
      oxygen = addKept(made.oxygen, kept(5));
      base = { ...base, air: addKept(base.air, made.air), water: kept(Math.min(5_000, base.water.kg + 970 / 144)) };
      const piped = [{ id: 'dome7' as const, life }];
      base.air = fillDomes(base.air, 'air', piped);
      base.water = fillDomes(base.water, 'water', piped);
      const moved = haul(base, piped, freightRounds(line, m * 600_000, (m + 1) * 600_000), 1_000);
      base.food = moved.spare.food;
      const here = life.open ? Math.min(people, lived + bedsOpen('dome7', moved.domes[0], rooms, lived, workers)) : 0;
      life = domeStep('dome7', moved.domes[0], rooms, here, here ? workers : 0, 1 / 6).life;
      lived = here - mustLeave('dome7', life, rooms, here, workers);
      if (life.open && !opened) opened = (m + 1) / 144;
    }
    return { life, base, opened, lived };
  }
  it('fills in days, and keeps itself with a greenhouse', () => {
    const { life, opened, lived, base } = run(14, 24, 500);
    expect(opened).toBeGreaterThan(3);
    expect(opened).toBeLessThan(6);
    expect(lived).toBe(24);
    expect(isSustained(life)).toBe(true);
    expect(base.food.kg + life.stock.food.kg).toBeGreaterThan(750);
  });
  it('isn’t sustained on food from the Earth, and empties without any', () => {
    const fed = run(14, 24, 2_000, 0);
    expect(fed.lived).toBe(24);
    expect(fed.life.alone).toBe(0);
    expect(run(14, 24, 0, 0).lived).toBe(0);
  });
});
