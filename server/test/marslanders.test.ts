// A Mars lander keeps the goods it brought till the base's stores have room (docs/mars-colony.md, Landers as stores):
// unloading, scrapping, flying home, an evacuation, two at once, saves.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AHEAD,
  CRATES_EACH,
  LANDER_STEEL,
  GOODS,
  MARS_BASE,
  MOON_BASE,
  ROVER_LANDING_MS,
  canisterOfKind,
  copy,
  crateOfKind,
  crewSupplies,
  groundAt,
  landable,
  landingGoals,
  lifeCaps,
  lightMs,
  type Heights,
  type Manifest,
} from '@globalcity/shared';
import type { LanderRec } from '../src/basecore.ts';
import type { MarsRec } from '../src/marsbase.ts';
import { MarsRovers } from '../src/marsrovers.ts';
import { scrappedText } from '../src/net.ts';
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
  const life = () => base.mine(p, t)!.life!;
  const cans = () => world.buildings.list().filter((q) => canisterOfKind(q.kind));
  /** the supply crates there, how many of each good */
  const crates = () => {
    const n: Record<string, number> = {};
    for (const q of cans()) n[canisterOfKind(q.kind)!] = (n[canisterOfKind(q.kind)!] ?? 0) + 1;
    return n;
  };
  const stores = () => lifeCaps(life().modules, false, MARS_BASE);
  const takeUp = (x: number, y: number) =>
    (base as unknown as { takeUp(b: MarsRec, x: number, y: number, now: number): { ok: boolean; msg?: string } }).takeUp(b(), x, y, t);
  const total = () => b().landers.reduce((n, l) => n + (l.aboard?.water ?? 0), 0);
  return { r, base, p, b, file, world, state, mods, land, at, run, total, life, cans, crates, stores, takeUp, now: () => t };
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
    // (its steel has no other room: it can't be switched; used up, it can, and the food moves in)
    expect(w.base.setTank(w.p, s2.x, s2.y, 'food', w.now())).toBe(copy.moonEvents.moonBases.noRoomFor(['steel']));
    expect(w.state().goods).toEqual({ steel: 25 });
    w.b().goods = { steel: 5 };
    expect(w.base.setTank(w.p, s2.x, s2.y, 'food', w.now())).toBeNull();
    expect(l.aboard).toEqual({ steel: 5 });
    expect(w.world.buildings.list().some((q) => canisterOfKind(q.kind))).toBe(false);
  });

  it('feed the crew; the lander can’t be scrapped, or flown home with no one, till it is empty', () => {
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

  it('a tank or store is emptied: the others take what they can, the rest is thrown away, and nothing refills it', () => {
    const w = setup({ tank: 3, icemine: 1, store: 1 });
    const [a, b, c] = w.mods('tank');
    const set = (m: { x: number; y: number }, k: 'water' | 'oxygen' | 'steel') => expect(w.base.setTank(w.p, m.x, m.y, k, w.now())).toBeNull();
    const empty = (m: { x: number; y: number }, k: 'water' | 'oxygen' | 'steel') => w.base.emptyTank(w.p, m.x, m.y, k, w.now());
    const holds = (m: { x: number; y: number }) => w.life().modules.find((q) => q.x === m.x && q.y === m.y)!.holds;
    set(a, 'water');
    set(b, 'water');
    const size = MARS_BASE.tankKg.water!;
    // (room in the other for 1 t of it)
    w.base.devStock('a', { water: w.stores().water - 1000 });
    expect(empty(a, 'oxygen'), 'not what it holds: nothing happens').toBeNull();
    expect(holds(a)).toBe('water');
    expect(empty(a, 'water')).toBeNull();
    expect(holds(a)).toBeUndefined();
    expect(w.state().stocks.water).toBe(w.stores().water);
    // a lander with more, and the ice mine: neither fills it again
    const l = w.land({ water: 3000 });
    expect(l.aboard).toEqual({ water: 3000 });
    const before = w.state().stocks.water;
    expect(empty(b, 'water')).toBeNull();
    expect(w.state().stocks.water).toBe(before - size);
    expect(l.aboard).toEqual({ water: 3000 });
    w.run(3);
    expect([holds(a), holds(b)]).toEqual([undefined, undefined]);
    expect(w.state().stocks.water).toBe(w.stores().water + 3000);
    expect(l.aboard).toEqual({ water: 3000 });
    // empty, it can be taken up; steel goes too, the lander's stays; a habitat can't be emptied
    expect(w.takeUp(a.x, a.y).ok).toBe(true);
    const [s] = w.mods('store');
    set(s, 'steel');
    const two = w.land({ steel: 25 });
    expect(empty(s, 'steel')).toBeNull();
    expect(w.state().goods).toEqual({ steel: 5 });
    expect(two.aboard).toEqual({ steel: 5 });
    const [hab] = w.mods('habitat');
    expect(empty(hab, 'water')).not.toBeNull();
    // the crew's fuel home goes as well
    set(c, 'oxygen');
    w.base.devStock('a', { oxygen: 5000 });
    expect(empty(c, 'oxygen')).toBeNull();
    expect(w.state().stocks.oxygen).toBeCloseTo(w.stores().oxygen, 6);
    // saved holding nothing
    w.r.base.flush();
    const again = new MarsRovers(w.file, flat, [], { world: w.world });
    expect(again.base.stateOf('a')).toEqual(w.state());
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

  it('an evacuation takes a loaded lander: its goods into the stores as far as they fit, the rest in crates by its pad', () => {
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
    expect(w.state().goods).toEqual({ glass: 10 });
    expect(w.crates()).toEqual({ glass: 10 / MARS_BASE.crateKg.glass! });
    expect(w.state().stocks.food).toBeGreaterThan(0);
  });

  it('an evacuation with full tanks and a lander full of everything loses nothing; the crates run down, never up', () => {
    const w = setup({ tank: 3, store: 1 });
    w.mods('tank').forEach((m, i) => w.base.setTank(w.p, m.x, m.y, (['water', 'oxygen', 'methane'] as const)[i], w.now()));
    w.base.setTank(w.p, w.mods('store')[0].x, w.mods('store')[0].y, 'steel', w.now());
    const cap = w.life().caps;
    w.base.devStock('a', { water: cap.water, oxygen: cap.oxygen, methane: cap.methane!, food: 0 });
    w.b().goods = { steel: 20 };
    const l = w.land({ water: 3000, oxygen: 3000, steel: 3, glass: 1 }, 4);
    expect(l.aboard).toMatchObject({ water: expect.any(Number), oxygen: expect.any(Number), steel: 3, glass: 1 });
    w.base.devStock('a', { food: 4 * 1.8 * 2 });
    const had = structuredClone(w.state().stocks);
    const at = w.at(l);
    w.run(1);
    expect(w.b().crew).toBe(0);
    expect(w.b().landers.some((q) => q === l)).toBe(false);
    const s = w.state();
    const breath = (kg: number) => (4 * kg) / 12; // (at most two hours of it)
    expect(s.goods).toEqual({ steel: 23, glass: 1 });
    expect(s.stocks.water).toBeGreaterThan(had.water - breath(0.5));
    expect(s.stocks.oxygen).toBeGreaterThan(had.oxygen - 4 * MARS_BASE.returnFuel!.oxygen - breath(0.84));
    // (the fuel home came out of the oxygen: nothing over the tanks is left of it)
    expect(w.crates()).toEqual({ water: Math.ceil((s.stocks.water - cap.water) / MARS_BASE.crateKg.water!), steel: 1, glass: 1 });
    expect(w.life().crated).toMatchObject({ steel: 3, glass: 1 });
    expect(w.life().crated!.water).toBeCloseTo(s.stocks.water - cap.water, 6);
    // (by where it stood)
    for (const q of w.cans()) expect(Math.max(at.x - q.x, q.x - (at.x + 2), at.y - q.y, q.y - (at.y + 2))).toBeLessThan(5);
    // saved, and loaded again
    w.r.base.flush();
    const again = new MarsRovers(w.file, flat, [], { world: w.world });
    expect(again.base.stateOf('a')).toEqual(w.state());
    // a crate can't be taken up; a store set up for glass takes the glass, and its crate goes
    const g = w.cans().find((q) => canisterOfKind(q.kind) === 'glass')!;
    expect(w.takeUp(g.x, g.y)).toMatchObject({ ok: false, msg: copy.moonEvents.moonBases.noRoomFor(['glass']) });
    w.b().goods = { steel: 15 };
    w.run(1);
    expect(w.crates().steel).toBeUndefined();
    expect(w.crates().glass).toBeUndefined();
    // (its water used to under the tanks': gone too, and more water brings none back)
    w.base.devStock('a', { water: 100 });
    w.run(1);
    expect(w.crates()).toEqual({});
  });

  it('a mayor’s flight home with crew leaves its goods in at most so many crates; its oxygen counts as fuel', () => {
    const w = setup();
    w.base.devStock('a', { water: 500, food: HAB_FOOD, oxygen: 100, methane: 5000 });
    const l = w.land({ water: 9000, oxygen: 1000 }, 1);
    const { x, y } = w.at(l);
    expect(w.base.sendHome(w.p, 1, { x, y }, w.now())).toBe(copy.marsBase.cant.crewFuel);
    expect(l.aboard, 'refused: as it was').toBeDefined();
    const two = w.land({ oxygen: 9000 }, 1);
    const had = structuredClone(w.state().stocks);
    expect(w.base.sendHome(w.p, 1, w.at(two), w.now())).toBeNull();
    const s = w.state().stocks;
    expect(s.water).toBe(had.water);
    expect(s.oxygen).toBeCloseTo(had.oxygen - 1750, 6);
    expect(w.b().crew).toBe(1);
    expect(w.b().landers).toContain(l);
    // (what is still on the other isn't in them)
    expect(w.life().crated!.oxygen).toBeCloseTo(s.oxygen - l.aboard!.oxygen! - w.stores().oxygen, 6);
    expect(w.crates().oxygen).toBeLessThanOrEqual(CRATES_EACH);
    w.base.devStock('a', { oxygen: 100_000 });
    const o2 = w.state().stocks.oxygen;
    expect(w.base.sendHome(w.p, 1, w.at(l), w.now())).toBeNull();
    expect(w.crates()).toMatchObject({ water: CRATES_EACH, oxygen: CRATES_EACH });
    expect(w.state().stocks.oxygen).toBeCloseTo(o2 - 1750, 6);
    expect(w.state().stocks.water).toBe(had.water);
  });

  it('a store, tank, habitat, ice mine or crate stays while the others can’t take what it holds, by hand or by rover', () => {
    const w = setup({ tank: 2, icemine: 1 });
    const [a, b] = w.mods('tank');
    w.base.setTank(w.p, a.x, a.y, 'water', w.now());
    w.base.setTank(w.p, b.x, b.y, 'methane', w.now());
    const full = w.stores();
    const no = (...k: string[]) => ({ ok: false, msg: copy.moonEvents.moonBases.noRoomFor(k) });
    w.base.devStock('a', { water: full.water, methane: 10, oxygen: 0, food: 0 });
    const before = structuredClone(w.state());
    for (const id of ['tank', 'icemine', 'habitat']) expect(w.takeUp(w.mods(id)[0].x, w.mods(id)[0].y), id).toMatchObject(no('water'));
    expect(w.takeUp(b.x, b.y)).toMatchObject(no('methane'));
    expect(w.base.setTank(w.p, b.x, b.y, 'water', w.now())).toBe(no('methane').msg);
    expect(w.state(), 'nothing changed').toEqual(before);
    // (what holds nothing goes as ever; so does an empty one)
    expect(w.takeUp(w.mods('solar')[0].x, w.mods('solar')[0].y).ok).toBe(true);
    w.base.devStock('a', { water: full.water - MARS_BASE.mineHoldsKg, methane: 0 });
    expect(w.takeUp(w.mods('icemine')[0].x, w.mods('icemine')[0].y).ok).toBe(true);
    expect(w.base.setTank(w.p, b.x, b.y, 'oxygen', w.now())).toBeNull();
    expect(w.state().stocks.water).toBe(full.water - MARS_BASE.mineHoldsKg);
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

  it('scrapped, says what it became: on the Moon, always a tank', () => {
    const { into } = copy.moonPanel.scrap;
    expect(scrappedText(MARS_BASE.scrap, 'steel')).toContain(into.steel(GOODS.steel.fmt(LANDER_STEEL)));
    expect(scrappedText(MARS_BASE.scrap, 'store')).toContain(into.store);
    expect(scrappedText(MARS_BASE.scrap)).toContain(into.tank);
    expect(scrappedText(MOON_BASE.scrap)).toBe(copy.replies.moonMessage.landerScrapped);
  });
});
