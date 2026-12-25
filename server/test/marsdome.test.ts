// The first dome at a Mars base (docs/mars-colony.md, stage 5): built on its spot by the workshop from 16 people on, its
// rooms inside, its life support by an air plant and a train, its people among the crew, and taking it down.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AHEAD,
  CHUNK,
  CONDBIT,
  CUSTOMCENTRE,
  CUSTOMFILL,
  LOMASK,
  copy,
  DOMES_MAX,
  MARS_BASE,
  MARS_PEOPLE,
  METEORITE,
  MODULES,
  SMELTER,
  SOIL_MINE,
  STEEL_MILESTONE,
  ironShare,
  ROOMS,
  ROVER_LANDING_MS,
  defOf,
  domeHolds,
  groundAt,
  isPipe,
  isRail,
  landable,
  landingGoals,
  lightMs,
  moduleOfKind,
  moduleTool,
  claimClash,
  plotOf,
  plotOwner,
  roomTool,
  settled,
  tileKey,
  type Heights,
  type Manifest,
  type ModuleId,
} from '@globalcity/shared';
import { cleanSteel, roomsToSpots, type MarsRec } from '../src/marsbase.ts';
import { config } from '../src/config.ts';
import { MarsRovers } from '../src/marsrovers.ts';
import type { PlayerRecord } from '../src/players.ts';
import { World } from '../src/world.ts';

const flat: Heights = { at: () => 0 };
const T0 = Date.UTC(2027, 0, 10, 12);
const H = 3_600_000;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** A mayor whose base has a workshop and power, `habitats`, dry stores of steel and glass, and `crew` people. */
function setup({ crew = 16, habitats = 2, cargo = {} }: { crew?: number; habitats?: number; cargo?: Manifest } = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marsdome-'));
  dirs.push(dir);
  const file = path.join(dir, 'marsrovers.json'),
    world = new World(1024, 4096);
  let flying = true;
  const told: string[] = [];
  const open = () => {
    const q = new MarsRovers(file, flat, [], { world });
    q.hooks.flight = () => (flying ? { arriveAt: 0, arrived: true } : null);
    q.hooks.landed = () => (flying = false);
    q.base.marsHooks.sustained = () => told.push('sustained');
    q.base.marsHooks.steel = () => told.push('steel');
    return q;
  };
  let r = open();
  const p = {
    id: 'a',
    name: 'a',
    cityName: 'aville',
    color: '#ff0000',
    funds: 1e9,
    roverYard: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [i + 1, {}])),
  } as unknown as PlayerRecord;
  let x = 100;
  while (!(landable(flat, x, 1000) && groundAt(flat, x + 1, 1000) === AHEAD.clear && landingGoals(flat, x, 1000))) x++;
  expect(r.land(p, x, 1000, T0)).toBeNull();
  let t = T0 + lightMs(T0) + ROVER_LANDING_MS + 60_000;
  r.tick(t);
  expect(r.devDone('a', t)).toBe(true);
  expect(r.base.devLand(p, { workshop: 1, habitat: habitats, battery: 3, solar: 8, store: 6, tank: 7 }, 0, t)).toBe(true);
  r.base.devSetUp('a', t);
  const mods = (id: string) => r.base.mine(p, t)!.life!.modules.filter((m) => m.id === id);
  mods('store').forEach((m, i) => r.base.setTank(p, m.x, m.y, i < 2 ? 'steel' : i < 5 ? 'glass' : 'food', t));
  mods('tank').forEach((m, i) => r.base.setTank(p, m.x, m.y, i < 2 ? 'water' : 'oxygen', t));
  expect(r.base.devLand(p, { cable: 60, tank: 1, ...cargo }, crew, t)).toBe(true);
  const full = () => r.base.devStock('a', { kwh: 1e6, water: 10_000, oxygen: 40_000, food: 3_000 });
  full();
  r.base.tick((t += 60_000));
  const shop = () => r.base.mine(p, t)!.life!.modules.find((m) => m.id === 'workshop')!;
  const staff = (n: number) => expect(r.base.setSwitch(p, shop().x, shop().y, undefined, undefined, n, undefined, t)).toBeNull();
  /** `h` hours on, an hour at a time, the stocks kept up, or as `keep` has it */
  const run = (h: number, keep = full) => {
    for (let i = 0; i < h; i++) {
      keep();
      t += H;
      r.base.tick(t);
    }
  };
  const plot = plotOf(r.baseSite('a')!);
  // (its ground clear, as if its machines had cleared it: that of the plot `k` east of it)
  const clear = (k: number) => {
    const { cleared } = r.base as unknown as { cleared: Set<number> };
    for (let i = 0; i < CHUNK * CHUNK; i++) cleared.add(tileKey(plot.x + k * CHUNK + (i % CHUNK), plot.y + Math.floor(i / CHUNK)));
  };
  clear(0);
  /** a click with a tool at (x, y) on the plot */
  const click = (tool: string, x: number, y: number) => r.base.build(p, tool as never, plot.x + x, plot.y + y, t);
  /** ... that places module `id` with its top-left there */
  const put = (id: ModuleId, x: number, y: number) => {
    const d = defOf(id, MARS_BASE);
    return click(id === 'pad' ? 'mars_pad' : moduleTool(id), x + (d.w > 1 ? 1 : 0), y + (d.h > 1 ? 1 : 0));
  };
  const plans = () => r.base.mine(p, t)!.plans ?? [];
  const built = (id: string) =>
    world.buildings
      .list()
      .filter((b) => moduleOfKind(b.kind) === id)
      .map((b) => world.buildings.at(b.x, b.y)!);
  /** all it needs of a dome's own, in store: steel and glass at these, tonnes */
  const rec = () => (r.base as unknown as { baseOf(id: string): MarsRec }).baseOf('a');
  const goods = (steel: number, glass: number) => (rec().goods = { steel, glass });
  const dome = () => r.base.mine(p, t)!.domeLife?.[0];
  /** the dome outlined at (10, 20) and built, on the base's power; all of it `dx` further on (west: over the seam) */
  const withDome = (dx = 0) => {
    for (let y = 1; y <= 20; y++) click('wire', 9 + dx, y);
    for (let x = 9 + dx; x < 1; x++) click('wire', x, 1);
    goods(40, 60);
    staff(2);
    expect(put('dome7', 10 + dx, 20)).toEqual({ ok: true, cost: 0 });
    run(31);
    expect(built('dome7')).toHaveLength(1);
  };
  /** ... with an air plant and a pipe from it past the water tanks, a station at its east gate and the base's, and track */
  const pipe = (dx: number) => {
    for (let x = 7 + dx; x <= 9 + dx; x++) expect(click('pipe', x, 23)).toEqual({ ok: true, cost: 0 });
  };
  const withTrain = (dx = 0) => {
    withDome(dx);
    goods(40, 60);
    expect(put('airplant', 6 + dx, 20).ok).toBe(true);
    // (a click by its gate: turned to it; and one away from it)
    expect(click('moon_freight', 17 + dx, 23)).toEqual({ ok: true, cost: 0 });
    expect(put('freight', 20 + dx, 28)).toEqual({ ok: true, cost: 0 });
    for (let x = 16; x <= 20; x++) expect(click('wire', x + dx, 27).ok).toBe(true);
    for (const [x, y] of [
      [18, 26],
      [18, 27],
      [18, 28],
      [19, 28],
    ])
      expect(click('rail', x + dx, y).ok).toBe(true);
    expect(put('tank', 6 + dx, 24).ok).toBe(true);
    r.base.setTank(p, plot.x + 6 + dx, plot.y + 24, 'water', t);
    pipe(dx);
    run(13);
    expect(built('airplant')).toHaveLength(1);
    expect(built('freight').map((s) => [s.kind, s.x - dx - plot.x, s.y - plot.y, s.w, s.h])).toEqual([
      ['mars_station_e', 17, 21, 2, 5],
      ['moon_freight', 20, 28, 5, 2],
    ]);
  };
  const reopen = () => {
    r.flush();
    r = open();
  };
  return {
    get base() {
      return r.base;
    },
    ...{ p, file, world, plot, clear, click, put, plans, built, staff, run, full, mods, rec, goods, dome, withDome, withTrain, reopen, told },
    now: () => t,
    life: () => r.base.mine(p, t)!.life!,
  };
}

const QUARTERS = roomTool('quarters'),
  GREENHOUSE = roomTool('greenhouse');

describe('the first dome', () => {
  it('waits for 16 people with beds, with its air plant, station and track', () => {
    const w = setup({ crew: 8 });
    const step = MARS_PEOPLE.find((s) => s.people === 16)!;
    for (const [tool, x] of [
      ['dome7', 11],
      ['airplant', 30],
      ['freight', 40],
    ] as const)
      expect(w.click(moduleTool(tool), x, 30)).toMatchObject({ ok: false, msg: step.unlock });
    for (const line of ['rail', 'pipe']) expect(w.click(line, 30, 40)).toMatchObject({ ok: false, msg: step.unlock });
    expect(w.base.devLand(w.p, {}, 8, w.now())).toBe(true);
    w.run(1);
    expect(w.rec().people).toBe(16);
    expect(w.put('dome7', 10, 30)).toEqual({ ok: true, cost: 0 });
    expect(w.click('rail', 30, 40)).toEqual({ ok: true, cost: 0 });
  });

  it('is outlined, takes its steel and glass as it starts, and stands empty; at most so many', () => {
    const w = setup();
    w.withDome();
    expect(w.rec().goods).toEqual({ steel: 20, glass: 20 });
    expect(w.dome()).toMatchObject({ id: 'dome7', people: 0, open: false, rooms: [] });
    expect(w.base.infos()[0].domes).toMatchObject([{ x: w.plot.x + 10, y: w.plot.y + 20, id: 'dome7' }]);
    for (let i = 1; i < DOMES_MAX; i++) expect(w.put('dome7', 10 + 8 * i, 52).ok).toBe(true);
    expect(w.put('dome7', 50, 52).ok).toBe(false);
    // a save, and back
    const was = w.dome();
    w.reopen();
    expect(w.dome()).toEqual(was);
  });

  it('comes in two sizes, the large one from 40 people: side by side, so many together, over a restart', () => {
    const w = setup();
    const step = MARS_PEOPLE.find((s) => s.module === 'dome11')!;
    expect(step.people).toBe(40);
    w.withDome();
    expect(w.put('dome11', 20, 20)).toMatchObject({ ok: false, msg: step.unlock });
    w.rec().people = 40;
    w.goods(80, 120);
    expect(w.put('dome11', 20, 20)).toEqual({ ok: true, cost: 0 });
    w.run(51);
    expect(w.built('dome11')).toHaveLength(1);
    // (a room on the nearest of its spots, never in its middle)
    for (let i = 0; i < 8; i++) expect(w.click(i % 2 ? GREENHOUSE : QUARTERS, 25, 25), `room ${i}`).toEqual({ ok: true, cost: 0 });
    expect(w.click(QUARTERS, 25, 25).ok, 'full').toBe(false);
    w.run(17);
    const large = () => w.base.mine(w.p, w.now())!.domeLife!.find((d) => d.id === 'dome11')!;
    expect(large().rooms).toHaveLength(8);
    expect(large().stocks.air.holds).toBe(domeHolds('dome11', 'air'));
    // (at most so many of both)
    for (let i = 2; i < DOMES_MAX; i++) expect(w.put('dome7', 8 * i, 52).ok).toBe(true);
    for (const id of ['dome7', 'dome11'] as const) expect(w.put(id, 42, 36)).toMatchObject({ ok: false, msg: copy.marsBase.cant.domes(DOMES_MAX) });
    const was = w.base.mine(w.p, w.now())!.domeLife;
    w.reopen();
    expect(w.base.mine(w.p, w.now())!.domeLife).toEqual(was);
  });

  it('has its rooms built on its floor only, and no two on one spot', () => {
    const w = setup();
    expect(w.click(QUARTERS, 13, 23).ok, 'no dome').toBe(false);
    w.withDome();
    // (each to the free spot nearest the click)
    expect(w.click(QUARTERS, 11, 20)).toEqual({ ok: true, cost: 0 });
    expect(w.click(QUARTERS, 13, 22).ok, 'on its outline').toBe(false);
    expect(w.click(GREENHOUSE, 12, 24)).toEqual({ ok: true, cost: 0 });
    w.run(5);
    expect(w.plans()).toEqual([]);
    expect(w.dome()!.rooms).toEqual([
      { id: 'quarters', x: 2, y: 1 },
      { id: 'greenhouse', x: 1, y: 3 },
    ]);
    // (one is taken up by a click on it: what it was made of comes back)
    const goods = { ...w.rec().goods };
    expect(w.click('bulldozer', 12, 24).ok).toBe(true);
    expect(w.dome()!.rooms.map((r) => r.id)).toEqual(['quarters']);
    expect(w.rec().goods).toEqual({ steel: goods.steel! + 1.5, glass: goods.glass! + 2.5 });
  });

  it('has the rooms of a save from before spots put on them, a 4x2 greenhouse as two', () => {
    const w = setup();
    w.withDome();
    const [x, y] = [w.plot.x + 10, w.plot.y + 20];
    const spots = (id: string, ...at: [number, number][]) => at.map(([i, j]) => ({ id, x: i, y: j }));
    const b = {
      crew: 0,
      domes: { [`${x},${y}`]: { ...w.rec().domes![`${x},${y}`], rooms: spots('quarters', [2, 4]) } },
      plans: [
        { id: 'solar', x: 0, y: 0, shop: true },
        { id: 'greenhouse', x: x + 2, y: y + 2, shop: true, done: 5 },
      ],
    } as unknown as MarsRec;
    expect(roomsToSpots(b)).toBe(true);
    expect(b.domes![`${x},${y}`].rooms).toEqual(spots('quarters', [3, 4]));
    expect(b.plans).toEqual([
      { id: 'solar', x: 0, y: 0, shop: true },
      { id: 'greenhouse', x: x + 2, y: y + 1, shop: true, done: 2.5 },
      { id: 'greenhouse', x: x + 4, y: y + 2, shop: true, done: 2.5 },
    ]);
    // (four quarters as they stood stay)
    const four = spots('quarters', [2, 1], [4, 2], [3, 4], [1, 3]);
    b.domes![`${x},${y}`].rooms = four as never;
    b.plans = [];
    roomsToSpots(b);
    expect(b.domes![`${x},${y}`].rooms).toEqual(four);
    expect(roomsToSpots({ crew: 0 } as MarsRec)).toBe(false);
  });

  it('fills with air and water by pipe and food by train, and its people move in', () => {
    const w = setup();
    w.withTrain();
    expect(w.click(QUARTERS, 13, 23).ok).toBe(true);
    expect(w.base.infos()[0].freight).toHaveLength(1);
    expect(w.dome()).toMatchObject({ piped: { pipe: true, air: true, water: true }, train: 'runs' });
    expect(w.base.mine(w.p, w.now())!.air).toMatchObject([{ x: w.plot.x + 6, y: w.plot.y + 20, domes: 1 }]);
    w.run(24);
    const d = w.dome()!;
    expect(d.stocks.air.kg).toBeGreaterThan(500);
    expect([d.open, d.people], 'not full of air yet').toEqual([false, 0]);
    w.run(24 * 6);
    expect(w.dome()).toMatchObject({ open: true, people: 16 });
    expect(w.life()).toMatchObject({ crew: 16, housed: 16, room: 20 + ROOMS.quarters.beds });
    // (they live on the dome's own)
    expect(w.life().rates).toMatchObject({ food: 0 });
    expect(w.dome()!.stocks.food.used).toBeGreaterThan(5);
  });

  it('fills AIR_SPEED times faster on a test server', () => {
    const w = setup();
    w.withTrain();
    const was = config.airSpeed;
    config.airSpeed = 300;
    try {
      w.run(1);
      expect(w.dome()!.stocks.air.kg).toBeGreaterThan(4_900);
      expect(w.base.mine(w.p, w.now())!.air![0].kg).toBeLessThanOrEqual(1_000);
    } finally {
      config.airSpeed = was;
    }
  });

  it('gets no air or water without a pipe, whatever its train; its air plant fills up and stops', () => {
    const w = setup();
    w.withTrain();
    expect(w.click('bulldozer', 9, 23).ok, 'the pipe at its gate').toBe(true);
    const had = w.dome()!.stocks;
    w.run(24 * 2);
    expect(w.dome()).toMatchObject({ piped: { pipe: false, air: false, water: false }, train: 'runs' });
    expect(w.dome()!.stocks.air.kg).toBeLessThan(had.air.kg);
    expect(w.dome()!.stocks.water.kg).toBeLessThanOrEqual(had.water.kg);
    expect(w.dome()!.stocks.food.kg, 'its train still comes').toBeCloseTo(600, 6);
    const [plant] = w.base.mine(w.p, w.now())!.air!;
    expect(plant).toMatchObject({ holds: 1_000, made: 0, domes: 0 });
    expect(plant.kg).toBeCloseTo(1_000, 3);
    expect(w.life().modules.find((m) => m.id === 'airplant')!.state).toBe('full');
  });

  it('keeps the air plants’ air of a save from before pipes', () => {
    const w = setup();
    w.withTrain();
    w.click('bulldozer', 9, 23);
    w.run(1);
    const rec = w.rec(),
      k = Object.keys(rec.airs!)[0];
    delete rec.airs;
    rec.air = { kg: 700, earth: 100 };
    w.reopen();
    expect(w.base.mine(w.p, w.now())!.air).toMatchObject([{ kg: 700 }]);
    w.run(1);
    expect(w.rec().air).toBeUndefined();
    expect(w.rec().airs![k].kg).toBeCloseTo(750, 6);
  });

  it('is home: no oxygen is kept, nor a crew rocket’s fuel waited for, for the flight back of its people', () => {
    const w = setup();
    w.withTrain();
    // (fuel home for eight, less than the crew's; room for eight more)
    const little = () => w.base.devStock('a', { kwh: 1e6, water: 10_000, oxygen: 8 * 1_750 + 500, methane: 8 * 500 + 50, food: 3_000 });
    little();
    expect(w.base.cantCrew(w.p, 8, w.now())).toBe(copy.marsBase.cant.crewFuel);
    expect(w.life().runsOut?.resource, 'none of it to breathe').toBe('oxygen');
    w.click(QUARTERS, 13, 23);
    w.run(24 * 7);
    expect(w.dome()!.people).toBe(16);
    little();
    expect(w.base.cantCrew(w.p, 8, w.now())).not.toBe(copy.marsBase.cant.crewFuel);
    expect(w.life().runsOut).toBeNull();
    // (eight more to fly back: too little for a ninth's)
    expect(settled(w.base.mine(w.p, w.now())!.domeLife!)).toBe(16);
    w.base.devStock('a', { oxygen: 8 * 1_750 - 500 });
    expect(w.base.cantCrew(w.p, 8, w.now())).toBe(copy.marsBase.cant.crewFuel);
  });

  it('without power, or air, its people go back to the base, and no one is lost', () => {
    const w = setup();
    w.withTrain();
    w.click(QUARTERS, 13, 23);
    w.run(24 * 7);
    expect(w.dome()!.people).toBe(16);
    w.rec().domes![`${w.plot.x + 10},${w.plot.y + 20}`].life.stock.air.kg = domeHolds('dome7', 'air') * 0.5;
    w.run(1);
    expect(w.dome()).toMatchObject({ open: false, people: 0 });
    expect(w.life()).toMatchObject({ crew: 16, housed: 16 });
  });

  it('sustains itself on what Mars makes: its milestone after five sols', () => {
    const w = setup();
    w.withTrain();
    w.click(QUARTERS, 13, 22);
    w.click(GREENHOUSE, 12, 24);
    w.run(24 * 9);
    expect(w.dome()).toMatchObject({ people: 16, workers: 2 });
    expect(w.dome()!.stocks.food.made).toBeGreaterThan(w.dome()!.stocks.food.used);
    expect(w.told).toEqual([]);
    w.run(24 * 6);
    expect(w.told).toEqual(['sustained']);
    // (fewer of them left: the dome's people are never more than the crew)
    const { crew } = w.rec();
    (w.base as unknown as { crewLeave(b: MarsRec, n: number): void }).crewLeave(w.rec(), crew - 3);
    expect(w.dome()!.people).toBe(3);
  });

  it('is emptied by an evacuation like the rest of the base: all of them fly home', () => {
    const w = setup();
    w.withTrain();
    w.click(QUARTERS, 13, 22);
    w.run(24 * 7);
    expect(w.dome()!.people).toBe(16);
    // (the base's food runs out, with nothing the domes can do)
    let left = 16;
    w.run(24 * 14, () => {
      w.base.devStock('a', { kwh: 1e6, water: 10_000, oxygen: 40_000, methane: 8_000, food: 1 });
      const d = w.dome();
      expect(d!.people).toBeLessThanOrEqual(w.rec().crew);
      if (w.rec().crew < 16 && d) d.stocks.food.kg = 0;
      left = w.rec().crew;
    });
    expect(w.dome()!.people).toBeLessThanOrEqual(left);
    expect(w.life().crew).toBe(w.rec().crew);
  });

  it('is emptied by an evacuation to the last of them, a lander at a time, as far as the fuel goes', () => {
    const w = setup();
    w.withTrain();
    w.click(QUARTERS, 13, 22);
    w.run(24 * 7);
    expect(w.dome()!.people).toBe(16);
    const landers = w.rec().landers.filter((l) => !l.cargo).length;
    expect(landers).toBeGreaterThan(0);
    const key = Object.keys(w.rec().domes!)[0];
    // (no water nor food anywhere; fuel home for eight)
    const cut = (seats: number) => () => {
      w.base.devStock('a', { kwh: 1e6, water: 0, oxygen: seats * 1_750 + 200, methane: seats * 500 + 10, food: 0 });
      const { stock } = w.rec().domes![key].life;
      stock.water = { kg: 0, earth: 0 };
      stock.food = { kg: 0, earth: 0 };
    };
    w.run(2, cut(8));
    expect(w.rec().crew).toBe(8);
    expect(w.dome()!.people).toBeLessThanOrEqual(8);
    // (as many landers as it takes for the rest)
    expect(w.base.devLand(w.p, {}, 1, w.now())).toBe(true);
    w.run(3, cut(16));
    expect(w.rec().crew).toBeLessThanOrEqual(1);
    expect(w.dome()!.people).toBeLessThanOrEqual(w.rec().crew);
  });

  it('shelters its people in a solar storm, those in its greenhouses too; the crew at work outside it take the dose', () => {
    const w = setup();
    w.withTrain();
    w.click(QUARTERS, 13, 22);
    w.click(GREENHOUSE, 12, 24);
    w.run(24 * 9);
    expect(w.dome()).toMatchObject({ people: 16, workers: 2 });
    // (work for the workshop, all through it)
    w.goods(40, 60);
    let more = 0;
    for (let y = 30; y < 44 && more < 3; y += 3) for (let x = 24; x < 44 && more < 3; x += 5) if (w.put('habitat', x, y).ok) more++;
    expect(more).toBe(3);
    const from = w.now();
    w.base.flares = () => [{ id: 1, at: from, lon: 0, lat: 0, half: 20, hits: [{ world: 'mars', start: from + H, end: from + 7 * H }] }];
    w.run(3);
    expect(w.life().storm).toMatchObject({ outside: 0, landers: 0 });
    w.run(5);
    const dose = (w.rec() as unknown as { dose?: number[] }).dose ?? [];
    expect(dose).toHaveLength(w.rec().crew);
    expect(
      dose.filter((d) => d > 0),
      'the two in the workshop',
    ).toHaveLength(2);
    expect(w.dome()).toMatchObject({ people: 16, workers: 2, open: true });
  });

  it('keeps its people through a storm’s grounding: those over the limit fly home, the dome holds no more than are left', () => {
    const w = setup();
    w.withTrain();
    w.click(QUARTERS, 13, 22);
    w.run(24 * 7);
    expect(w.dome()!.people).toBe(16);
    const b = w.rec() as unknown as { dose?: number[]; doseAt?: string[] };
    b.dose = Array.from({ length: 16 }, (_, i) => (i < 4 ? 700 : 0));
    b.doseAt = b.dose.map(() => '');
    const fuel = () => w.base.devStock('a', { kwh: 1e6, water: 10_000, oxygen: 40_000, methane: 8_000, food: 3_000 });
    w.run(2, fuel);
    expect(w.rec().crew).toBe(12);
    expect(w.dome()).toMatchObject({ open: true, people: 12 });
    expect(w.life()).toMatchObject({ crew: 12, housed: 12 });
  });

  it('leaves a base without one as it was: a save from before loads the same, with nothing of domes in it', () => {
    const w = setup({ crew: 8 });
    w.run(5);
    // (kept from the start: what of its stocks came from the Earth)
    for (const k of ['domes', 'air', 'airs', 'sustained']) expect(w.rec()).not.toHaveProperty(k);
    const was = { life: w.life() };
    delete (w.rec() as Partial<MarsRec>).earth;
    w.reopen();
    expect(w.life()).toEqual(was.life);
    expect(w.base.infos()[0]).not.toHaveProperty('domes');
    expect(w.base.mine(w.p, w.now())).not.toHaveProperty('domeLife');
  });

  it('is taken down only empty, and only with room for its steel and glass', () => {
    const w = setup();
    w.withDome();
    w.click(QUARTERS, 13, 23);
    w.run(3);
    expect(w.click('bulldozer', 15, 25).ok, 'a room in it').toBe(false);
    expect(w.click('bulldozer', 13, 22).ok).toBe(true);
    w.goods(40, 60);
    expect(w.click('bulldozer', 15, 25).ok, 'stores full').toBe(false);
    w.goods(10, 0);
    expect(w.click('bulldozer', 15, 25).ok).toBe(true);
    expect(w.rec().goods).toEqual({ steel: 30, glass: 40 });
    expect(w.built('dome7')).toEqual([]);
    expect(w.rec().domes).toEqual({});
  });
});

describe('the stations', () => {
  it('say what a dome’s train is short of', () => {
    const w = setup();
    w.withDome();
    expect(w.dome()!.train).toBe('none');
    w.goods(40, 60);
    expect(w.click('moon_freight', 13, 28).ok).toBe(true);
    w.run(6);
    expect(w.dome()!.train).toBe('track');
    // (the base's under it, its track along that of the dome's: a tile between)
    expect(w.put('freight', 19, 28).ok).toBe(true);
    w.click('rail', 16, 28);
    w.run(6);
    expect(w.built('freight').map((s) => s.kind)).toEqual(['mars_station_s', 'moon_freight']);
    expect(w.dome()!.train, 'its end is at x 15').toBe('track');
    for (const x of [16, 17, 18]) w.click('rail', x, 28);
    w.run(1);
    expect(w.dome()!.train, 'the base’s has no power').toBe('dark');
    for (const [x, y] of [
      [16, 27],
      [17, 27],
      [18, 27],
      [19, 27],
    ])
      expect(w.click('wire', x, y).ok).toBe(true);
    w.run(1);
    expect(w.dome()!.train).toBe('runs');
    expect(w.base.infos()[0].freight![0].stops).toHaveLength(2);
    const at = w.built('freight').find((s) => s.kind === 'mars_station_s')!;
    expect(w.base.setSwitch(w.p, at.x, at.y, false, undefined, undefined, undefined, w.now())).toBeNull();
    w.run(1);
    expect(w.dome()!.train).toBe('off');
  });

  it('go at a gate without a pipe, at most two of the base’s own besides, and keep their dome', () => {
    const w = setup();
    w.withDome();
    w.goods(40, 60);
    w.click('pipe', 9, 23);
    w.run(1);
    expect(w.click('moon_freight', 9, 23)).toMatchObject({ ok: false, msg: copy.marsBase.cant.gatePiped });
    for (const [x, y] of [
      [13, 18],
      [18, 23],
      [13, 28],
    ])
      expect(w.click('moon_freight', x, y).ok).toBe(true);
    expect(w.plans().map((k) => k.side)).toEqual(['n', 'e', 's']);
    for (const x of [30, 36]) expect(w.put('freight', x, 50)).toEqual({ ok: true, cost: 0 });
    expect(w.put('freight', 42, 50)).toMatchObject({ ok: false, msg: copy.marsBase.cant.stations(2) });
    w.run(4);
    expect(w.built('freight').map((s) => s.kind)).toEqual(['mars_station_n']);
    // (its dome is taken up after it, the outlines at its gates with it)
    w.goods(0, 0);
    expect(w.click('bulldozer', 13, 23)).toMatchObject({ ok: false, msg: copy.marsBase.cant.domeStations });
    expect(w.click('bulldozer', 13, 18).ok).toBe(true);
    expect(w.rec().goods).toMatchObject({ steel: 5, glass: 1 });
    expect(w.click('bulldozer', 13, 22).ok).toBe(true);
    expect(w.plans().map((k) => k.side)).toEqual([undefined, undefined]);
  });
});

/** A base with a station of before Dec 24 at (30, 30), 3x2, and track along its south side; opened again. */
function oldStation(block: (w: ReturnType<typeof setup>) => void = () => {}) {
  const w = setup(),
    { plot, world } = w;
  w.goods(30, 10);
  w.staff(2);
  for (let x = 28; x <= 36; x++) expect(w.click('rail', x, 32).ok).toBe(true);
  block(w);
  w.run(3);
  const was = { ...w.rec().goods };
  world.buildings.load([...world.buildings.saveList(), { kind: 'moon_freight', x: plot.x + 30, y: plot.y + 30, w: 3, h: 2 }] as never);
  for (let y = 30; y < 32; y++) for (let x = 30; x < 33; x++) world.set(plot.x + x, plot.y + y, x === 31 && y === 31 ? CUSTOMCENTRE : CUSTOMFILL);
  w.reopen();
  return { w, was, tiles: (y: number) => Array.from({ length: 9 }, (_, i) => (isRail(world.get(plot.x + 28 + i, plot.y + y)) ? '=' : '.')).join('') };
}

describe('a freight station of before it was a hall', () => {
  it('is one over its track, the rest of it joined to both ends, its steel back', () => {
    const { w, was, tiles } = oldStation();
    expect(w.built('freight')).toMatchObject([{ kind: 'moon_freight', x: w.plot.x + 29, y: w.plot.y + 32, w: 5, h: 2 }]);
    expect(tiles(32)).toBe('=.....===');
    expect(w.world.get(w.plot.x + 31, w.plot.y + 30) & LOMASK).toBe(0);
    expect(w.rec().goods!.steel).toBeCloseTo(was.steel! + 0.5, 6);
    expect(w.world.buildings.resized()).toEqual([]);
    w.reopen();
    expect(w.built('freight')).toHaveLength(1);
    expect(w.rec().goods!.steel).toBeCloseTo(was.steel! + 0.5, 6);
  });
  it('keeps its power: the cable that came to its side goes on to the hall', () => {
    const { w } = oldStation((q) => {
      for (let y = 27; y <= 30; y++) expect(q.click('wire', 29, y).ok).toBe(true);
    });
    const { x, y } = w.built('freight')[0];
    expect(y).toBe(w.plot.y + 32);
    expect(w.world.get(w.plot.x + 29, w.plot.y + 31) & CONDBIT).toBeTruthy();
    expect(x).toBe(w.plot.x + 29);
  });
  it('is on its own ground where its track turns off under it', () => {
    const { w, tiles } = oldStation((q) => {
      for (const x of [29, 33]) q.click('rail', x, 33);
    });
    expect(tiles(32)).toBe('=========');
    expect(w.built('freight')).toMatchObject([{ y: w.plot.y + 30, w: 5, h: 2 }]);
  });
  it('comes back as steel where none fits', () => {
    const { w, was, tiles } = oldStation((q) => {
      for (const x of [29, 33]) q.click('rail', x, 33);
      for (const x of [29, 33]) for (const y of [30, 31]) expect(q.click('wire', x, y).ok).toBe(true);
    });
    expect(tiles(32)).toBe('=========');
    expect(w.built('freight')).toEqual([]);
    expect(w.rec().goods!.steel).toBeCloseTo(was.steel! + 4, 6);
  });
});

describe('pipe', () => {
  it('is made by the workshop, crosses track, and gives its steel back', () => {
    const w = setup();
    w.goods(20, 0);
    w.staff(2);
    for (let x = 28; x < 33; x++) expect(w.click('pipe', x, 32).ok).toBe(true);
    w.run(1);
    for (const y of [30, 31, 32, 33]) expect(w.click('rail', 30, y).ok).toBe(true);
    w.run(1);
    const at = w.world.get(w.plot.x + 30, w.plot.y + 32);
    expect([isPipe(at), isRail(at)]).toEqual([true, true]);
    const steel = w.rec().goods!.steel!;
    expect(steel).toBeCloseTo(20 - 0.9, 9);
    expect(w.click('bulldozer', 30, 32).ok, 'both of them').toBe(true);
    expect(w.rec().goods!.steel).toBeCloseTo(steel + 0.2, 9);
  });
});

describe('track', () => {
  it('joins track, crosses a power line at a right angle, and gives its steel back', () => {
    const w = setup();
    w.goods(20, 0);
    w.staff(2);
    for (let y = 30; y < 35; y++) expect(w.click('wire', 30, y).ok).toBe(true);
    for (let x = 28; x < 33; x++) expect(w.click('rail', x, 32).ok).toBe(true);
    expect(w.click('rail', 30, 30), 'the end of a line: straight, so it may cross').toMatchObject({ ok: true });
    w.run(1);
    for (let x = 28; x < 33; x++) expect(isRail(w.world.get(w.plot.x + x, w.plot.y + 32))).toBe(true);
    const steel = w.rec().goods!.steel!;
    expect(w.click('bulldozer', 28, 32).ok).toBe(true);
    expect(w.rec().goods!.steel).toBeCloseTo(steel + 0.1, 9);
  });
});

describe('a second plot', () => {
  const C = copy.marsBase.plots.cant;
  const { people } = MARS_PEOPLE.find((s) => s.plots)!;
  /** a base with the people for one; its plot */
  const grown = () => {
    const w = setup({ crew: people, habitats: Math.ceil(people / 8) + 1, cargo: { cable: 40 } });
    const at = w.rec();
    return { w, cx: at.cx!, cy: at.cy!, claim: (x: number, y: number) => w.base.claimPlot(w.p, x, y) };
  };

  it('is one of the four beside the first, for good, once enough people live there', () => {
    const few = setup({ crew: 16 });
    expect(few.base.claimPlot(few.p, few.rec().cx! - 1, few.rec().cy!)).toBe(C.none);
    expect(few.base.mine(few.p, few.now())!.plotsLeft).toBeUndefined();
    expect('plots' in few.rec(), 'saved as before').toBe(false);

    const { w, cx, cy, claim } = grown();
    expect(w.base.mine(w.p, w.now())!.plotsLeft).toBe(1);
    expect(w.click('wire', -1, 1).ok, 'not its yet').toBe(false);
    for (const [x, y] of [
      [cx - 1, cy - 1],
      [cx + 2, cy],
      [-1, cy],
    ])
      expect(claim(x, y)).toBe(C.beside);
    expect(claim(cx, cy), 'its own: nothing').toBeNull();
    expect(w.rec().plots).toBeUndefined();
    w.rec().crew = 0;
    expect(claim(cx - 1, cy)).toBeNull();
    expect(w.base.mine(w.p, w.now())!.plotsLeft).toBeUndefined();
    expect(claim(cx + 1, cy)).toBe(C.none);
    expect(w.base.infos()[0].plots).toEqual([[cx - 1, cy]]);
    w.reopen();
    expect(w.rec().plots).toEqual([[cx - 1, cy]]);
    expect(w.base.infos()[0].plots).toEqual([[cx - 1, cy]]);
  });

  it('can’t be another city’s: its site’s, or one more of its base’s; nor the poles', () => {
    const { w, cx, cy, claim } = grown();
    const site = {
      reportId: 'r',
      ownerId: 'b',
      cityName: 'bville',
      color: '#00ff00',
      x: (cx + 1) * CHUNK + 5,
      y: cy * CHUNK + 5,
      w: 7,
      h: 7,
      plots: [[cx, cy + 1]],
    };
    w.base.marsHooks.plotOwner = (x, y) => plotOwner([site as never], x, y);
    expect(claim(cx + 1, cy)).toBe(C.taken('bville'));
    expect(claim(cx, cy + 1)).toBe(C.taken('bville'));
    // (and the other way round: a site in one of mine)
    expect(claimClash([{ ...site, ownerId: 'a' } as never], 'b', { x: cx * CHUNK + 9, y: (cy + 1) * CHUNK + 9, w: 7, h: 7 })).toBeDefined();
    w.rec().cy = 3;
    expect(claim(cx, 2)).toBe(C.pole);
    expect(claim(cx, 4)).toBeNull();
  });

  it('is gone with the base, all that stood on it', () => {
    const { w, cx, cy, claim } = grown();
    expect(claim(cx - 1, cy)).toBeNull();
    w.clear(-1);
    for (let x = -5; x < 1; x++) expect(w.click('wire', x, 1).ok).toBe(true);
    expect(w.world.get(w.plot.x - 5, w.plot.y + 1) & CONDBIT).toBeTruthy();
    w.base.devClear('a');
    expect(w.world.get(w.plot.x - 5, w.plot.y + 1) & CONDBIT).toBe(0);
  });

  // (the dome on both plots; the track from one to the other)
  it.each([-13, -19])('is one piece of land with the first: power, pipe, track and train over the seam (%i)', (dx) => {
    const { w, cx, cy, claim } = grown();
    expect(claim(cx - 1, cy)).toBeNull();
    w.clear(-1);
    w.rec().crew = 16; // (the water for more isn't there)
    w.withTrain(dx);
    expect(w.base.infos()[0].freight).toHaveLength(1);
    expect(w.dome()).toMatchObject({ piped: { pipe: true, air: true, water: true }, train: 'runs' });
    // (its air plant, over there, runs on the base's power)
    w.run(24);
    expect(w.dome()!.stocks.air.kg).toBeGreaterThan(500);
    w.reopen();
    expect(w.dome()).toMatchObject({ piped: { pipe: true, air: true, water: true }, train: 'runs' });
  });
});

describe('steel made on Mars', () => {
  type W = ReturnType<typeof setup>;
  const rock = (w: W) => w.base.infos()[0].meteorite;
  /** a rover of the base's beside tile (x, y), facing it from the west, does `op` */
  const arm = (w: W, op: 'GRAB' | 'DROP', x: number, y: number) => {
    const m = w.rec().machines.find((q) => !q.lost)!;
    Object.assign(m.m.pose, { x: x - 1, y, dir: 1 });
    expect(w.base.uplink(w.p, m.id, op, w.now())).toBeNull();
    w.run(1);
    return m;
  };
  /** the meteorite brought to the workshop */
  const bring = (w: W) => {
    const at = rock(w)!;
    expect(arm(w, 'GRAB', at.x, at.y).carry).toBe('meteorite');
    expect(rock(w)).toBeUndefined();
    const shop = w.mods('workshop')[0];
    expect(arm(w, 'DROP', shop.x, shop.y).carry).toBeUndefined();
  };
  /** a mine, a smelter and the base's station on one line, all on its power, with their crews */
  const plant = (w: W, track = true) => {
    w.goods(60, 5);
    w.staff(2);
    expect(w.put('soilmine', 8, 16)).toEqual({ ok: true, cost: 0 });
    expect(w.put('smelter', 20, 25)).toEqual({ ok: true, cost: 0 });
    expect(w.put('freight', 26, 34)).toEqual({ ok: true, cost: 0 });
    for (let y = 1; y <= 15; y++) w.click('wire', 9, y);
    for (let x = 10; x <= 19; x++) w.click('wire', x, 15);
    for (let y = 16; y <= 32; y++) w.click('wire', 19, y);
    for (let x = 20; x <= 27; x++) w.click('wire', x, 32);
    w.click('wire', 27, 33);
    // (the mine's dock along its south row, the smelter's down its east column)
    if (track) {
      for (let x = 17; x <= 23; x++) w.click('rail', x, 24);
      for (let y = 29; y <= 34; y++) w.click('rail', 23, y);
      for (let x = 24; x <= 25; x++) w.click('rail', x, 34);
    }
    w.run(24);
    for (const id of ['soilmine', 'smelter', 'freight'] as const) expect(w.built(id), id).toHaveLength(1);
    w.staff(0);
    for (const id of ['soilmine', 'smelter'] as const) {
      const m = w.mods(id)[0];
      expect(w.base.setSwitch(w.p, m.x, m.y, undefined, true, 2, undefined, w.now())).toBeNull();
    }
  };
  const has = (w: W, id: string) => w.base.mine(w.p, w.now())!.works!.find((q) => q.id === id)!;

  it('starts with a meteorite a rover brings to the workshop: a milestone, that unlocks the mine, the smelter and track', () => {
    const w = setup({ crew: 8 });
    expect(rock(w)).toBeDefined();
    for (const id of ['soilmine', 'smelter'] as const) expect(w.put(id, 10, 30)).toMatchObject({ ok: false, msg: STEEL_MILESTONE.unlock });
    const had = w.rec().goods?.steel ?? 0;
    bring(w);
    expect(w.told).toEqual([]);
    w.run(METEORITE.hours + 1);
    expect(w.told, 'no one at the workshop').toEqual([]);
    w.staff(2);
    w.run(1);
    expect(w.base.mine(w.p, w.now())!.melting).toBeGreaterThan(0);
    expect(w.base.infos()[0].melts).toEqual({ x: w.mods('workshop')[0].x, y: w.mods('workshop')[0].y });
    w.reopen();
    w.run(METEORITE.hours);
    expect(w.told).toEqual(['steel']);
    expect(w.rec().goods?.steel).toBeCloseTo(had + METEORITE.steel);
    expect(w.base.mine(w.p, w.now())!.melting).toBeUndefined();
    w.goods(40, 5);
    w.clear(0);
    for (const [id, x] of [
      ['soilmine', 10],
      ['smelter', 20],
      ['freight', 1],
    ] as const)
      expect(w.put(id, x, 50), id).toEqual({ ok: true, cost: 0 });
    expect(w.click('rail', 30, 40).ok).toBe(true);
    expect(w.click('pipe', 32, 40).ok, 'pipe is the dome’s').toBe(false);
    // (once)
    w.run(12);
    expect(w.told).toEqual(['steel']);
    expect(rock(w)).toBeUndefined();
  });

  it('has the meteorite put down on open ground, and not lost with the rover that held it', () => {
    const w = setup({ crew: 8 });
    const at = rock(w)!;
    arm(w, 'GRAB', at.x, at.y);
    arm(w, 'DROP', at.x + 3, at.y);
    expect(rock(w)).toEqual({ x: at.x + 3, y: at.y });
    const m = arm(w, 'GRAB', at.x + 3, at.y);
    w.reopen();
    expect(w.rec().meteorite).toEqual({ at: 'rover' });
    const mach = w.rec().machines.find((q) => q.id === m.id)!;
    (w.base as unknown as { wreck(b: MarsRec, r: typeof mach, t: number): void }).wreck(w.rec(), mach, w.now());
    const now = rock(w)!;
    expect(Math.max(Math.abs(now.x - at.x), Math.abs(now.y - at.y))).toBeLessThanOrEqual(8);
    // (a save of before, or one gone wrong: it is where it was)
    delete w.rec().meteorite;
    w.run(1);
    expect(rock(w)).toEqual(at);
    w.rec().meteorite = { at: 'rover' };
    cleanSteel(w.rec());
    expect(w.rec().meteorite).toBeUndefined();
  });

  it('is dug, smelted and brought by train to the stores: the ground decides how much', () => {
    const w = setup();
    bring(w);
    w.staff(2);
    w.run(METEORITE.hours + 1);
    plant(w);
    w.goods(0, 0);
    const from = has(w, 'smelter').steel + (w.rec().goods?.steel ?? 0);
    w.run(48);
    const made = has(w, 'smelter').steel + (w.rec().goods?.steel ?? 0) - from;
    const mine = w.mods('soilmine')[0],
      iron = ironShare(mine.x + (MODULES.soilmine.w >> 1), mine.y + (MODULES.soilmine.h >> 1));
    expect(has(w, 'soilmine').train).toBe('runs');
    expect(w.rec().goods?.steel, 'in the stores').toBeGreaterThan(3);
    expect(made).toBeGreaterThan(2 * SMELTER.day * SMELTER.yield * Math.min(1, iron) * 0.9);
    expect(made).toBeLessThanOrEqual(2 * SMELTER.day * SMELTER.yield + 1e-6);
    // (away for a while: the same as with someone looking on; and a restart keeps what they hold)
    w.run(1);
    const was = w.base.mine(w.p, w.now())!.works;
    w.reopen();
    expect(w.base.mine(w.p, w.now())!.works).toEqual(was);
  });

  it('waits where it is without track, in heaps that end; the smelter taken up gives back its steel', () => {
    const w = setup();
    bring(w);
    w.staff(2);
    w.run(METEORITE.hours + 1);
    plant(w, false);
    w.run(24 * 3);
    expect(has(w, 'soilmine')).toMatchObject({ soil: SOIL_MINE.holds, train: 'track' });
    expect(w.mods('soilmine')[0].state).toBe('idle');
    expect(has(w, 'smelter')).toMatchObject({ soil: 0, steel: 0 });
    const s = w.mods('smelter')[0];
    w.rec().works![`${s.x},${s.y}`] = { soil: 5, steel: 4 };
    w.goods(1e4, 0);
    expect(w.base.build(w.p, 'bulldozer', s.x + 1, s.y + 1, w.now()).ok, 'no room for its steel').toBe(false);
    w.goods(0, 0);
    expect(w.base.build(w.p, 'bulldozer', s.x + 1, s.y + 1, w.now()).ok).toBe(true);
    expect(w.rec().goods?.steel).toBeGreaterThanOrEqual(4);
    expect(Object.keys(w.rec().works!)).toHaveLength(1);
  });

  it('comes over the seam of a base’s plots too', () => {
    const w = setup();
    bring(w);
    w.staff(2);
    w.run(METEORITE.hours + 1);
    w.rec().people = 40;
    w.clear(1);
    expect(w.base.claimPlot(w.p, w.rec().cx! + 1, w.rec().cy!)).toBeNull();
    w.goods(60, 5);
    expect(w.put('soilmine', CHUNK - 12, 16).ok).toBe(true);
    expect(w.put('smelter', CHUNK + 2, 25).ok).toBe(true);
    expect(w.put('freight', CHUNK + 8, 34).ok).toBe(true);
    for (let x = CHUNK - 3; x <= CHUNK + 5; x++) w.click('rail', x, 24);
    for (let y = 29; y <= 34; y++) w.click('rail', CHUNK + 5, y);
    for (let x = CHUNK + 6; x <= CHUNK + 7; x++) w.click('rail', x, 34);
    w.run(24);
    expect(w.base.infos()[0].freight).toMatchObject([{ stops: [{}, { works: 'smelter' }, { works: 'soilmine' }] }]);
  });
});
