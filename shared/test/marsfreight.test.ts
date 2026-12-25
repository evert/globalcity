// Mars' freight trains (marsfreight.ts): which line runs where, where its train is, and what it moves.
import { describe, expect, it } from 'vitest';
import {
  AIR_PLANT,
  LVRAIL,
  LHPOWER,
  STATION_SIDES,
  gateAt,
  gateStation,
  hallTrack,
  isRail,
  portTiles,
  stationDome,
  stationKind,
  stationSize,
  stationStop,
  PIPEBASE,
  PIPEHRAILV,
  LHRAIL,
  CHUNK,
  landOf,
  CUSTOM_BUILDINGS,
  fillDomes,
  trackNet,
  CAR_KG,
  FOOD_FILL,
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
  lineLength,
  mustLeave,
  newDomeLife,
  type DomeLife,
  type DomeRoom,
  type FreightStop,
  type RailNet,
} from '../src/index.ts';

/** An engine and a car of food. */
const CARS = 2;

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
// the base's station at (0, 10), its track on row 10; domes at (6, 1) and (16, 1), each with a station at its south gate,
// their track on row 9
const station: FreightStop = { id: 's', x: 2, y: 10 },
  a: FreightStop = { id: 'a', dome: 'A', x: 9, y: 9 },
  b: FreightStop = { id: 'b', dome: 'B', x: 19, y: 9 };
const grid = (): string[][] => {
  const g = blank(30, 14);
  put(g, 0, 10, 6, 10);
  put(g, 6, 9, 24, 9);
  return g;
};
const lines = (g: string[][], stops = [a, b]) => freightLines(net(g.map((r) => r.join(''))), [station, ...stops]);

describe('the lines', () => {
  it('start at the base’s station and take in those at every dome on the track, the nearest first', () => {
    expect(lines(grid(), [b, a]).map((l) => l.stops.map((s) => s.id))).toEqual([['s', 'a', 'b']]);
  });
  it('are none without a station of the base’s on the track, or one at a dome', () => {
    const g = grid();
    g[10][5] = '.';
    expect(lines(g)).toEqual([]);
    expect(lines(grid(), [])).toEqual([]);
    expect(freightLines(net(grid().map((r) => r.join(''))), [a, b])).toEqual([]);
  });
  it('are one a piece of track, however many stations', () => {
    const two = freightLines(net(grid().map((r) => r.join(''))), [station, { id: 't', x: 4, y: 10 }, a, b]);
    expect(two.map((l) => l.stops[0].id)).toEqual(['s']);
  });
});

const PLOT = landOf([[0, 0]]);
/** Tiles and buildings by "x,y", a building on every tile of its footprint. */
const world = (tiles: Record<string, number>, stations: { kind: string; x: number; y: number }[] = []) => {
  const on = new Map<string, { kind: string; x: number; y: number }>();
  for (const s of stations) {
    const { w, h } = CUSTOM_BUILDINGS[s.kind];
    for (let j = 0; j < h; j++) for (let i = 0; i < w; i++) on.set(`${s.x + i},${s.y + j}`, s);
  }
  return { W: 1024, H: 1024, get: (x: number, y: number) => tiles[`${x},${y}`] ?? 0, buildings: { at: (x: number, y: number) => on.get(`${x},${y}`) } };
};

describe('track that crosses', () => {
  it('goes straight over a pipe', () => {
    const n = trackNet(world({ '5,4': LVRAIL, '5,5': PIPEHRAILV, '5,6': LVRAIL, '6,5': LHRAIL, '4,5': PIPEBASE + 10, '7,5': LHPOWER }), PLOT);
    expect(n.track(5, 4)).toBe(n.track(5, 6));
    expect(n.track(6, 5)).not.toBe(n.track(5, 5));
    expect(n.track(4, 5)).toBeUndefined();
    expect(n.track(CHUNK, 5)).toBeUndefined();
  });
  it('goes on over the seam of a base’s plots', () => {
    const row = world(Object.fromEntries([-2, -1, 0, 1].map((d) => [`${CHUNK + d},5`, LHRAIL])));
    const n = trackNet(
      row,
      landOf([
        [1, 0],
        [0, 0],
      ]),
    );
    expect(n.track(CHUNK - 2, 5)).toBeDefined();
    expect(n.track(CHUNK - 2, 5)).toBe(n.track(CHUNK + 1, 5));
    expect(trackNet(row, PLOT).track(CHUNK, 5)).toBeUndefined();
  });
});

describe('a station', () => {
  const dome = { kind: 'moon_dome7', id: 'dome7' as const, x: 20, y: 20 };
  const none = (): boolean => false;
  it('goes at the gate the pointer is near, its door on the gate, and elsewhere is the base’s', () => {
    portTiles('dome7', dome.x, dome.y).forEach((port, i) => {
      const side = STATION_SIDES[i],
        { w, h } = stationSize(side);
      const g = gateAt([dome], port.x, port.y, none)!;
      expect(g).toMatchObject({ side, port, ...gateStation(7, dome.x, dome.y, side) });
      // (against the dome, the gate behind its middle, and its track on the far side)
      expect([w, h]).toEqual(i % 2 ? [2, 5] : [5, 2]);
      expect(port.x >= g.x && port.x < g.x + w && port.y >= g.y && port.y < g.y + h).toBe(true);
      const s = stationStop(side);
      expect(Math.hypot(g.x + s.x - port.x, g.y + s.y - port.y)).toBe(1);
      expect(stationDome(world({}, [dome, { kind: stationKind(side), x: g.x, y: g.y }]).buildings, { kind: stationKind(side), x: g.x, y: g.y })).toEqual({
        x: 20,
        y: 20,
      });
      // (one gate taken: from inside the dome, the next nearest)
      expect(gateAt([dome], port.x, port.y, (x, y) => x === port.x && y === port.y)).toBeNull();
    });
    expect(gateAt([dome], 23, 25, none)!.side).toBe('s');
    expect(gateAt([dome], 23, 25, (_, y) => y === 27)!.side).not.toBe('s');
    expect(gateAt([dome], 40, 23, none)).toBeNull();
    expect(stationDome(world({}).buildings, { kind: 'mars_station_n', x: 21, y: 18 })).toBeNull();
  });
  it('has track through its outer row, joined at its ends only', () => {
    const at = { kind: 'mars_station_e', x: 27, y: 21 },
      w = world({ '28,20': LVRAIL, '28,26': LVRAIL, '29,23': LHRAIL, '27,26': LHRAIL }, [dome, at]);
    expect([hallTrack(w.buildings, 28, 23), hallTrack(w.buildings, 27, 23), hallTrack(w.buildings, 22, 22)]).toEqual(['ns', undefined, undefined]);
    const n = trackNet(w, PLOT);
    expect(n.track(28, 20)).toBe(n.track(28, 26));
    expect(n.track(28, 23)).toBe(n.track(28, 20));
    expect(n.track(29, 23)).not.toBe(n.track(28, 23));
    expect(isRail(w.get(28, 23))).toBe(false);
  });
});

describe('the train', () => {
  const cars = (l: ReturnType<typeof lines>[number], t: number) => {
    const at = freightAt(l, t)!;
    const c = Array.from({ length: CARS }, (_, i) => alongLine(at.pts, at.d - i * FREIGHT_GAP)!);
    // (in the same order whichever way it goes: the engine first)
    return at.back ? c.reverse() : c;
  };
  it('never jumps, stands inside each station, and comes round to where it began', () => {
    // (through one station and out by the other end, and back out of the last by the end it came in at)
    const c: FreightStop = { id: 'c', dome: 'C', x: 27, y: 4 },
      g = grid();
    put(g, 24, 9, 27, 9);
    put(g, 27, 2, 27, 9);
    for (const l of [...lines(grid()), ...lines(grid(), [a]), ...lines(g, [a, b, c])]) {
      const ms = freightRoundMs(l);
      expect(ms).toBeGreaterThan(2 * (l.stops.length - 1) * FREIGHT_STOP_MS);
      let was = cars(l, 0);
      for (let t = 50; t <= ms; t += 50) {
        const now = cars(l, t),
          at = freightAt(l, t)!;
        // (standing: its cars all in the hall, 2.5 tiles to either side)
        if (at.left > ((lineLength(at.pts) - FREIGHT_GAP * (CARS - 1)) / FREIGHT_SPEED) * 1000 + 100)
          for (const p of now) expect(Math.hypot(p.x - at.from.x - 0.5, p.y - at.from.y - 0.5)).toBeLessThan(2.5 - 10 / 16);
        now.forEach((p, i) => {
          expect(p, `car ${i} at ${t}`).toBeTruthy();
          expect(Math.hypot(p.x - was[i].x, p.y - was[i].y), `car ${i} at ${t} of ${ms}`).toBeLessThan((FREIGHT_SPEED * 50) / 1000 + 1e-6);
        });
        was = now;
      }
      expect(freightAt(l, ms + 1234)).toEqual(freightAt(l, 1234));
    }
  });
  it('leaves the base’s station with its engine in front, and pushes where it came in', () => {
    const [l] = lines(grid()),
      ms = freightRoundMs(l);
    expect(freightAt(l, FREIGHT_STOP_MS + 1)!.back).toBe(false);
    expect(freightAt(l, ms - 1)!.back).toBe(true);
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
    { id: 'greenhouse', x: 4, y: 2 },
    { id: 'greenhouse', x: 1, y: 3 },
    { id: 'quarters', x: 3, y: 4 },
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
