// A Mars lander keeps the goods it brought till the base's stores have room (docs/mars-colony.md, Landers as stores):
// unloading, scrapping, flying home, an evacuation, two at once, saves.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AHEAD,
  LANDER_STEEL,
  MARS_BASE,
  ROVER_LANDING_MS,
  canisterOfKind,
  copy,
  crateOfKind,
  crewSupplies,
  groundAt,
  landable,
  landingGoals,
  lightMs,
  type Heights,
  type Manifest,
} from '@globalcity/shared';
import type { LanderRec } from '../src/basecore.ts';
import type { MarsRec } from '../src/marsbase.ts';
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

/** A mayor whose base has a habitat, power and `more`, no crew. */
function setup(more: Manifest = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marslander-'));
  dirs.push(dir);
  const file = path.join(dir, 'marsrovers.json'),
    world = new World(1024, 4096);
  const r = new MarsRovers(file, flat, [], { world });
  let flying = true;
  r.hooks.flight = () => (flying ? { arriveAt: 0, arrived: true } : null);
  r.hooks.landed = () => (flying = false);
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
  expect(r.base.devLand(p, { habitat: 1, battery: 2, solar: 4, ...more }, 0, t)).toBe(true);
  expect(r.base.devSetUp('a', t)).toBeGreaterThan(6);
  const base = r.base;
  const b = () => (base as unknown as { bases: Map<string, MarsRec> }).bases.values().next().value!;
  const state = () => base.stateOf('a')!;
  const mods = (id: string) => base.mine(p, t)!.life!.modules.filter((m) => m.id === id);
  const land = (cargo: Manifest, crew = 0): LanderRec => {
    expect(base.devLand(p, cargo, crew, t)).toBe(true);
    return b().landers.at(-1)!;
  };
  /** its top-left tile, as clicked */
  const at = (l: LanderRec) => {
    const [lx, ly] = (l.pad ?? l.at)!.split(',').map(Number);
    return { x: lx, y: ly };
  };
  const run = (h: number) => {
    for (let i = 0; i < h; i++) {
      base.devStock('a', { kwh: 1e6 });
      t += H;
      base.tick(t);
    }
  };
  const total = () => b().landers.reduce((n, l) => n + (l.aboard?.water ?? 0), 0);
  return { r, base, p, b, file, world, state, mods, land, at, run, total, now: () => t };
}

const HAB_FOOD = 1000;

describe('goods aboard the landers', () => {
  it('stay where the stores are full, and come off as stores are set up or switched; no canisters', () => {
    const w = setup({ store: 2 });
    const l = w.land({ food: 6000, steel: 25 });
    expect(l.aboard).toEqual({ food: 6000 - HAB_FOOD, steel: 25 });
    expect(w.state().stocks.food).toBe(6000);
    expect(w.state().goods).toEqual({ steel: 25 });
    const life = w.base.mine(w.p, w.now())!.life!;
    expect(life.aboard).toEqual(l.aboard);
    expect(life.modules.find((m) => m.x === w.at(l).x && m.y === w.at(l).y)!.aboard).toEqual(l.aboard);
    const [s1, s2] = w.mods('store');
    expect(w.base.setTank(w.p, s1.x, s1.y, 'food', w.now())).toBeNull();
    expect(l.aboard).toEqual({ food: 2000, steel: 25 });
    expect(w.base.setTank(w.p, s2.x, s2.y, 'steel', w.now())).toBeNull();
    expect(l.aboard).toEqual({ food: 2000, steel: 5 });
    // (switched: what its steel has no other room for is lost; the food moves in)
    expect(w.base.setTank(w.p, s2.x, s2.y, 'food', w.now())).toBeNull();
    expect(w.state().goods).toEqual({ steel: 5 });
    expect(l.aboard).toEqual({ steel: 5 });
    expect(w.world.buildings.list().some((q) => canisterOfKind(q.kind))).toBe(false);
  });

  it('feed the crew; the lander can’t be scrapped or flown home till it is empty', () => {
    const w = setup();
    w.base.devStock('a', { food: HAB_FOOD, water: 400, oxygen: 100, methane: 5000 });
    const l = w.land({}, 4);
    const brought = crewSupplies(4, MARS_BASE.crewSupplyDays);
    expect(l.aboard).toEqual({ food: brought.food, oxygen: brought.oxygen });
    const { x, y } = w.at(l);
    expect(w.base.sendHome(w.p, 0, { x, y }, w.now())).toBe(copy.moonEvents.scrapLander.loaded);
    expect(w.base.scrapLander(w.p, x, y, w.now())).toBe(copy.moonEvents.scrapLander.loaded);
    const before = w.state().stocks.food;
    w.run(24);
    expect(w.state().stocks.food).toBeCloseTo(before - 4 * 1.8, 1);
    expect(before - w.state().stocks.food).toBeCloseTo(brought.food - l.aboard!.food!, 1);
    expect(w.b().crew).toBe(4);
  });

  it('two full landers: the first empties first, nothing lost', () => {
    const w = setup({ tank: 1 });
    const one = w.land({ water: 3000 }),
      two = w.land({ water: 3000 });
    expect(w.total()).toBe(6000 - 500);
    const [tank] = w.mods('tank');
    expect(w.base.setTank(w.p, tank.x, tank.y, 'water', w.now())).toBeNull();
    expect(w.state().stocks.water).toBe(6000);
    expect(one.aboard).toBeUndefined();
    expect(two.aboard).toEqual({ water: 500 });
    // (each its own: only the empty one can go)
    expect(w.base.mine(w.p, w.now())!.life!.modules.filter((m) => m.aboard)).toHaveLength(1);
  });

  it('scrapped empty: a tank, a store, or steel the stores have room for; crates beside it don’t matter', () => {
    const w = setup({ store: 1 });
    // (a habitat for the crew, who scrap them)
    w.base.devStock('a', { food: 300, water: 300, oxygen: 20 });
    w.land({}, 1);
    const ls = [w.land({ solar: 1 }), w.land({}), w.land({ steel: 1 })];
    const scrap = (l: LanderRec, into?: 'tank' | 'store' | 'steel') => w.base.scrapLander(w.p, w.at(l).x, w.at(l).y, w.now(), into);
    const had = { ...w.state().stock };
    expect(scrap(ls[0], 'store')).toBeNull();
    expect(w.state().stock.store ?? 0).toBe((had.store ?? 0) + 1);
    expect(w.world.buildings.list().some((q) => crateOfKind(q.kind) === 'store')).toBe(true);
    expect(scrap(ls[1], 'steel'), 'no store for it').toBe(copy.moonEvents.scrapLander.noRoom(`${LANDER_STEEL} t`));
    expect(scrap(ls[2]), 'steel aboard').toBe(copy.moonEvents.scrapLander.loaded);
    const [s] = w.mods('store');
    expect(w.base.setTank(w.p, s.x, s.y, 'steel', w.now())).toBeNull();
    expect(scrap(ls[1], 'steel')).toBeNull();
    expect(w.state().goods).toEqual({ steel: 1 + LANDER_STEEL });
    expect(scrap(ls[2])).toBeNull();
    expect(w.state().stock.tank ?? 0).toBe((had.tank ?? 0) + 1);
  });

  it('an evacuation takes a loaded lander: its goods into the stores as far as they fit, the rest lost', () => {
    const w = setup({ tank: 2 });
    const [a, b] = w.mods('tank');
    w.base.setTank(w.p, a.x, a.y, 'oxygen', w.now());
    w.base.setTank(w.p, b.x, b.y, 'methane', w.now());
    w.base.devStock('a', { water: 400, oxygen: 1750 * 4 + 200, methane: 2000, food: 0 });
    const l = w.land({ glass: 10 }, 4);
    expect(l.aboard).toEqual({ glass: 10 });
    // (three days of food left)
    w.base.devStock('a', { food: 4 * 1.8 * 2 });
    w.run(1);
    expect(w.b().crew).toBe(0);
    expect(w.b().landers.some((q) => !q.cargo)).toBe(false);
    expect(w.state().goods?.glass ?? 0).toBe(0);
    expect(w.state().stocks.food).toBeGreaterThan(0);
  });

  it('only the oxygen in the stores is fuel home', () => {
    const w = setup();
    w.base.devStock('a', { methane: 5000 });
    w.land({ oxygen: 9000 });
    const fuel = (w.base as unknown as { fuelFor(b: MarsRec): number }).fuelFor(w.b());
    expect(w.state().stocks.oxygen).toBe(9000);
    expect(fuel).toBe(0);
  });

  it('is saved; a base from before, its landers empty and its canisters there, loads as it was', () => {
    const w = setup();
    w.land({ food: 4000 });
    w.r.base.flush();
    const again = new MarsRovers(w.file, flat, [], { world: w.world });
    expect(again.base.stateOf('a')).toEqual(w.state());
    const file = path.join(path.dirname(w.file), 'marsbase.json');
    const f = JSON.parse(fs.readFileSync(file, 'utf8'));
    f.v = 4;
    for (const l of f.bases[0].landers) for (const k of ['aboard', 'at']) delete l[k];
    fs.writeFileSync(file, JSON.stringify(f));
    const old = new MarsRovers(w.file, flat, [], { world: w.world });
    const s = old.base.stateOf('a')!;
    expect(s.landers.every((l) => !l.aboard)).toBe(true);
    expect(s.stocks).toEqual(w.state().stocks);
  });
});
