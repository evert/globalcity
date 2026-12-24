// The Mars base's workshop (docs/mars-colony.md, stage 4): steel and glass land as goods, and it builds the modules and
// power cable outlined on the plot of them, on the spot, only with crew and power.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AHEAD,
  MARS_BASE,
  defOf,
  CHUNK,
  CONDBIT,
  PLANS_MAX,
  SHOP_CABLE_MAX,
  copy,
  crateOfKind,
  groundAt,
  landable,
  landingGoals,
  lightMs,
  ROVER_LANDING_MS,
  type Heights,
  moduleOfKind,
  moduleTool,
  plotOf,
  tileKey,
  type Manifest,
  type ModuleId,
} from '@globalcity/shared';
import { config } from '../src/config.ts';
import { MarsRovers } from '../src/marsrovers.ts';
import { rocketShort, type PlayerRecord } from '../src/players.ts';
import { World } from '../src/world.ts';

const flat: Heights = { at: () => 0 };
const T0 = Date.UTC(2027, 0, 10, 12);
const H = 3_600_000;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** A mayor whose base has a workshop, a habitat and power, `cargo` besides, and a crew of 4. */
function setup(cargo: Manifest = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marsshop-'));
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
  expect(r.base.devLand(p, { workshop: 1, habitat: 1, battery: 2, solar: 4 }, 0, t)).toBe(true);
  expect(r.base.devSetUp('a', t)).toBe(8);
  expect(r.base.devLand(p, cargo, 4, t)).toBe(true);
  const full = () => r.base.devStock('a', { kwh: 1e6, water: 3000, oxygen: 3000, food: 3000 });
  full();
  const shop = () => r.base.mine(p, t)!.life!.modules.find((m) => m.id === 'workshop')!;
  const staff = (n: number) => expect(r.base.setSwitch(p, shop().x, shop().y, undefined, undefined, n, undefined, t)).toBeNull();
  const crates = (id: string) => world.buildings.list().filter((b) => crateOfKind(b.kind) === id);
  /** `h` hours on, an hour at a time, the stocks kept up (`power` false: the batteries empty, the arrays off) */
  const run = (h: number, power = true) => {
    for (let i = 0; i < h; i++) {
      if (power) full();
      else r.base.devStock('a', { kwh: 0, water: 3000, oxygen: 3000, food: 3000 });
      t += H;
      r.base.tick(t);
    }
  };
  const plot = plotOf(r.baseSite('a')!);
  // (its ground clear, as if its machines had cleared it)
  const { cleared } = r.base as unknown as { cleared: Set<number> };
  for (let i = 0; i < CHUNK * CHUNK; i++) cleared.add(tileKey(plot.x + (i % CHUNK), plot.y + Math.floor(i / CHUNK)));
  /** a click with a tool at (x, y) on the plot */
  const click = (tool: string, x: number, y: number) => r.base.build(p, tool as never, plot.x + x, plot.y + y, t);
  /** ... that places module `id` with its top-left there */
  const put = (id: ModuleId, x: number, y: number) => {
    const d = defOf(id, MARS_BASE);
    return click(id === 'pad' ? 'mars_pad' : moduleTool(id), x + (d.w > 1 ? 1 : 0), y + (d.h > 1 ? 1 : 0));
  };
  const plans = () => r.base.mine(p, t)!.plans ?? [];
  const built = (id: string) => world.buildings.list().filter((b) => moduleOfKind(b.kind) === id);
  const wired = (x: number, y: number) => (world.get(plot.x + x, plot.y + y) & CONDBIT) !== 0;
  return { r, base: r.base, p, file, world, plot, click, put, plans, built, wired, shop, staff, crates, run, now: () => t, state: () => r.base.stateOf('a')! };
}

describe('the Mars workshop', () => {
  it('builds a module where it is outlined, of the materials brought; it does nothing till it stands', () => {
    const w = setup({ steel: 5, glass: 5 });
    expect(w.state().stock.steel, 'goods, not cargo to set up').toBeUndefined();
    w.staff(2);
    expect(w.shop().state).toBe('idle');
    expect(w.put('hydroponics', 40, 20)).toEqual({ ok: true, cost: 0 });
    expect(w.shop().state).toBe('running');
    w.run(1);
    const at = { x: w.plot.x + 40, y: w.plot.y + 20 };
    expect(w.plans()).toEqual([{ id: 'hydroponics', ...at, shop: true, done: 2 }]);
    expect(w.state().goods).toEqual({ steel: 3, glass: 5 });
    expect(w.built('hydroponics')).toEqual([]);
    expect(w.base.mine(w.p, w.now())!.life!.modules.some((m) => m.id === 'hydroponics')).toBe(false);
    // (its footprint is held: nothing else goes there)
    expect(w.put('battery', 41, 21).ok).toBe(false);
    expect(w.click('wire', 40, 20).ok).toBe(false);
    w.run(2);
    expect(w.plans()).toEqual([]);
    expect(w.built('hydroponics')).toMatchObject([at]);
    expect(w.crates('hydroponics'), 'no crate').toEqual([]);
    expect(w.state().stock.hydroponics ?? 0).toBe(0);
    expect(w.shop().state).toBe('idle');
    expect(w.put('hydroponics', 46, 20).ok).toBe(true);
    expect(w.shop().state).toBe('running');
    w.run(5);
    expect(w.plans(), 'as far as its glass goes').toMatchObject([{ id: 'hydroponics', done: 3 }]);
    expect(w.shop().state).toBe('idle');
    expect(w.put('battery', 52, 20).ok).toBe(true);
    expect(w.shop().state, 'on to the next').toBe('running');
  });

  it('builds SHOP_SPEED times faster on a test server, bit by bit', () => {
    const w = setup({ steel: 9, glass: 1 });
    w.staff(2);
    expect(w.put('habitat', 40, 20).ok).toBe(true);
    const was = config.shopSpeed;
    config.shopSpeed = 61;
    try {
      const t = w.now();
      w.base.tick(t);
      for (let s = 1; s <= 60; s++) w.base.tick(t + s * 1000);
      expect(w.plans()[0].done).toBeCloseTo(2, 6);
      expect(w.base.mine(w.p, t)!.shopSpeed).toBe(61);
    } finally {
      config.shopSpeed = was;
    }
  });

  it('stands still without its crew, without power and without materials; nothing is lost', () => {
    const w = setup({ steel: 9, glass: 1 });
    expect(w.put('habitat', 40, 20).ok).toBe(true);
    w.run(3);
    expect(w.plans()[0].done, 'no crew: not started').toBeUndefined();
    expect(w.shop().state).toBe('unstaffed');
    w.staff(2);
    w.run(1);
    expect(w.plans()[0].done).toBe(2);
    // (the arrays taken up: nothing but the empty batteries)
    for (const m of w.base.mine(w.p, w.now())!.life!.modules) if (m.id === 'solar') expect(w.base.build(w.p, 'bulldozer', m.x, m.y, w.now()).ok).toBe(true);
    w.run(1, false);
    const done = w.plans()[0].done!;
    w.run(4, false);
    expect(w.plans()[0].done, 'no power').toBe(done);
    expect((w.state().goods?.steel ?? 0) + (w.state().goods?.glass ?? 0) + done).toBeCloseTo(10, 6);
    // its outline removed: what it had taken, back
    expect(w.click('bulldozer', 41, 21).ok).toBe(true);
    expect(w.plans()).toEqual([]);
    expect(w.state().goods).toEqual({ steel: 9, glass: 1 });
  });

  it('uses what is in stock first, and gives back a crate for that, its materials for its own', () => {
    const w = setup({ steel: 20, glass: 5, battery: 1 });
    w.staff(2);
    expect(w.put('battery', 40, 20).ok).toBe(true);
    expect(w.plans(), 'from its crate: at once').toEqual([]);
    expect(w.put('battery', 44, 20).ok).toBe(true);
    w.run(3);
    expect(w.built('battery').filter((b) => b.y === w.plot.y + 20)).toHaveLength(2);
    expect(w.state().goods!.steel).toBe(17);
    // the workshop's own
    expect(w.click('bulldozer', 44, 20).ok).toBe(true);
    expect(w.state().goods!.steel).toBe(20);
    expect(w.crates('battery')).toEqual([]);
    // the one flown in
    expect(w.click('bulldozer', 40, 20).ok).toBe(true);
    expect(w.state().goods!.steel).toBe(20);
    expect(w.crates('battery')).toHaveLength(1);
    // (set up again where the workshop's stood: a crate again)
    expect(w.put('battery', 44, 20).ok).toBe(true);
    expect(w.click('bulldozer', 44, 20).ok).toBe(true);
    expect(w.crates('battery')).toHaveLength(1);
  });

  it('lays cable where it is drawn: from the stock first, the rest of steel by the tile', () => {
    const w = setup({ steel: 2, cable: 2 });
    w.staff(2);
    for (let x = 40; x < 46; x++) expect(w.click('wire', x, 20).ok).toBe(true);
    expect([40, 41, 42].map((x) => w.wired(x, 20))).toEqual([true, true, false]);
    expect(w.plans().map((q) => q.id)).toEqual(['cable', 'cable', 'cable', 'cable']);
    w.run(1);
    expect(w.plans()).toEqual([]);
    expect([42, 45].map((x) => w.wired(x, 20))).toEqual([true, true]);
    expect(w.state().goods!.steel).toBeCloseTo(1.8, 9);
  });

  it('a rover standing where a module is made drives off first; one at work there is waited for', () => {
    const w = setup({ steel: 5, rover: 1 });
    w.staff(2);
    const [rover] = (w.base as unknown as { bases: Map<string, { machines: { m: { pose: { x: number; y: number } }; running: boolean }[] }> }).bases
      .values()
      .next()
      .value!.machines.slice(-1);
    expect(w.put('battery', 40, 20).ok).toBe(true);
    rover.m.pose = { ...rover.m.pose, x: w.plot.x + 41, y: w.plot.y + 21 };
    rover.running = true;
    // (a tick a minute later: at work still)
    const raise = () =>
      (w.base as unknown as { raiseMade(b: unknown, t: number): void }).raiseMade(
        (w.base as unknown as { bases: Map<string, unknown> }).bases.values().next().value,
        w.now(),
      );
    const k = (w.base as unknown as { bases: Map<string, { plans: { done?: number }[] }> }).bases.values().next().value!.plans[0];
    k.done = 3;
    raise();
    expect(w.plans()).toMatchObject([{ id: 'battery', done: 3 }]);
    rover.running = false;
    raise();
    expect(w.plans()).toEqual([]);
    expect(w.built('battery').some((b) => b.x === w.plot.x + 40)).toBe(true);
    const { w: bw, h: bh } = defOf('battery', MARS_BASE),
      { x, y } = rover.m.pose;
    expect(x >= w.plot.x + 40 && x < w.plot.x + 40 + bw && y >= w.plot.y + 20 && y < w.plot.y + 20 + bh).toBe(false);
  });

  it('keeps its outlines few, builds one of a kind once, and nothing it can’t make', () => {
    const w = setup();
    expect(w.put('lab', 10, 40).ok).toBe(true);
    expect(w.put('lab', 20, 40).ok, 'one a base').toBe(false);
    expect(w.base.cantCargo(w.p, { lab: 1 }), 'nor from the Earth').not.toBeNull();
    expect(w.put('lander', 20, 40).ok).toBe(false);
    const spot = (i: number) => [2 + (i % 20) * 3, 20 + Math.floor(i / 20) * 3] as const;
    for (let i = 1; i < PLANS_MAX; i++) expect(w.put('tank', ...spot(i)).ok).toBe(true);
    expect(w.put('tank', 50, 50)).toMatchObject({ ok: false, msg: copy.marsBase.cant.plans(PLANS_MAX) });
    for (let i = 0; i < SHOP_CABLE_MAX; i++) expect(w.click('wire', 2 + (i % 50), 50 + 2 * Math.floor(i / 50)).ok).toBe(true);
    expect(w.click('wire', 2, 56)).toMatchObject({ ok: false, msg: copy.marsBase.cant.cablePlans(SHOP_CABLE_MAX) });
    // (removed: the lab can be had again)
    expect(w.click('bulldozer', 10, 40).ok).toBe(true);
    expect(w.base.cantCargo(w.p, { lab: 1 })).toBeNull();
    // (off the plot, on a module)
    expect(w.put('tank', CHUNK + 2, 20).ok).toBe(false);
    expect(w.base.build(w.p, 'moon_tank', w.shop().x + 1, w.shop().y + 1, w.now()).ok).toBe(false);
  });

  it('a crate set on an outline builds it, what the workshop had taken for it back', () => {
    const w = setup({ steel: 9, glass: 1 });
    w.staff(2);
    expect(w.put('habitat', 40, 20).ok).toBe(true);
    w.run(1);
    expect(w.plans()[0].done).toBe(2);
    expect(w.base.devLand(w.p, { habitat: 1 }, 0, w.now())).toBe(true);
    expect(w.put('habitat', 40, 20).ok).toBe(true);
    expect(w.plans()).toEqual([]);
    expect(w.state().goods).toEqual({ steel: 9, glass: 1 });
    w.base.devStock('a', { water: 0, oxygen: 0, food: 0 }); // (what is in it has nowhere else to go)
    expect(w.click('bulldozer', 41, 21).ok).toBe(true);
    expect(w.crates('habitat')).toHaveLength(1);
  });

  it('its glass comes out of the city’s stock; the base takes any amount', () => {
    const w = setup({ glass: 30 });
    w.p.goods = { glass: 5 };
    expect(rocketShort(w.p, 'marscargo', { glass: 6 })).toBe(copy.market.notInStock);
    expect(rocketShort(w.p, 'marscargo', { glass: 5 })).toBeNull();
    expect(w.base.cantCargo(w.p, { glass: 5 })).toBeNull();
  });

  it('a save from when all its materials went in at once: what isn’t in it yet back in the stores, once', () => {
    const w = setup({ steel: 9, glass: 1 });
    w.staff(2);
    w.put('habitat', 40, 20);
    w.run(1);
    w.r.base.flush();
    const saved = path.join(
      path.dirname(w.file),
      fs.readdirSync(path.dirname(w.file)).find((n) => n.startsWith('marsbase'))!,
    );
    const f = JSON.parse(fs.readFileSync(saved, 'utf8'));
    expect(f.v).toBe(6);
    f.v = 5;
    delete f.bases[0].goods;
    fs.writeFileSync(saved, JSON.stringify(f));
    for (let i = 0; i < 2; i++) {
      const r = new MarsRovers(w.file, flat, [], { world: w.world });
      expect(r.base.stateOf('a')!.goods).toEqual({ steel: 7, glass: 1 });
      r.base.flush();
    }
  });

  it('is saved, what it built with it; a queue from before it built on the spot goes, its materials back', () => {
    const w = setup({ steel: 5, glass: 5 });
    w.staff(2);
    w.put('solar', 40, 20);
    w.put('solar', 44, 20);
    w.run(1);
    w.r.base.flush();
    const load = () => new MarsRovers(w.file, flat, [], { world: w.world });
    expect(load().base.stateOf('a')).toEqual(w.state());
    const saved = path.join(
      path.dirname(w.file),
      fs.readdirSync(path.dirname(w.file)).find((n) => n.startsWith('marsbase'))!,
    );
    const f = JSON.parse(fs.readFileSync(saved, 'utf8'));
    expect(f.bases[0].made).toHaveLength(1);
    delete f.bases[0].plans;
    f.bases[0].shop = [{ id: 'habitat', done: 3 }, { id: 'cable' }];
    fs.writeFileSync(saved, JSON.stringify(f));
    const again = load().base.stateOf('a')!;
    const g = w.state().goods!;
    expect(again.goods).toEqual({ steel: g.steel! + 9, glass: g.glass! + 1 });
    expect(again).not.toHaveProperty('shop');
    expect(again.plans).toBeUndefined();
  });
});
