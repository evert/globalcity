// The Mars base's workshop (docs/mars-colony.md, stage 4): steel and glass land as goods, its queue makes modules and
// cable of them, only with crew and power, and what it makes is set down as a crate.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AHEAD,
  CABLE,
  MARS_BASE,
  SHOP_CABLE,
  SHOP_MAX,
  copy,
  crateOfKind,
  groundAt,
  landable,
  landingGoals,
  lightMs,
  ROVER_LANDING_MS,
  type Heights,
  type Manifest,
} from '@globalcity/shared';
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
  return { r, base: r.base, p, file, world, shop, staff, crates, run, now: () => t, state: () => r.base.stateOf('a')! };
}

describe('the Mars workshop', () => {
  it('makes a module of the materials brought, its crate set down by it', () => {
    const w = setup({ steel: 5, glass: 5 });
    expect(w.state().goods).toEqual({ steel: 5, glass: 5 });
    expect(w.state().stock.steel, 'goods, not cargo to set up').toBeUndefined();
    w.staff(2);
    expect(w.shop().state).toBe('idle');
    expect(w.base.setShop(w.p, 'hydroponics', undefined, w.now())).toBeNull();
    expect(w.shop().state).toBe('running');
    w.run(1);
    expect(w.state().shop).toEqual([{ id: 'hydroponics', done: 2 }]);
    expect(w.state().goods).toEqual({ steel: 3, glass: 1 });
    expect(w.base.mine(w.p, w.now())!.goods).toEqual({ steel: 3, glass: 1 });
    w.run(2);
    expect(w.state().shop).toBeUndefined();
    expect(w.state().stock.hydroponics).toBe(1);
    const [c] = w.crates('hydroponics'),
      s = w.shop();
    expect(Math.max(s.x - c.x, c.x - s.x - 3, s.y - c.y, c.y - s.y - 3), 'close by').toBeLessThanOrEqual(3);
    expect(w.shop().state).toBe('idle');
    expect(w.base.setShop(w.p, 'hydroponics', undefined, w.now())).toBeNull();
    expect(w.shop().state, 'too little for it').toBe('idle');
  });

  it('stands still without its crew, without power and without materials; nothing is lost', () => {
    const w = setup({ steel: 9, glass: 1 });
    expect(w.base.setShop(w.p, 'habitat', undefined, w.now())).toBeNull();
    w.run(3);
    expect(w.state().shop, 'no crew: not started').toEqual([{ id: 'habitat' }]);
    expect(w.shop().state).toBe('unstaffed');
    w.staff(2);
    w.run(1);
    expect(w.state().shop).toEqual([{ id: 'habitat', done: 2 }]);
    // (the arrays taken up: nothing but the empty batteries)
    for (const m of w.base.mine(w.p, w.now())!.life!.modules) if (m.id === 'solar') expect(w.base.build(w.p, 'bulldozer', m.x, m.y, w.now()).ok).toBe(true);
    w.run(1, false);
    const done = w.state().shop![0].done!;
    w.run(4, false);
    expect(w.state().shop![0].done, 'no power').toBe(done);
    expect(w.state().goods ?? {}).toEqual({});
    // materials short: the queue waits
    expect(w.base.setShop(w.p, 'habitat', 0, w.now())).toBeNull();
    expect(w.state().goods, 'what it had taken, back').toEqual({ steel: 9, glass: 1 });
    expect(w.base.setShop(w.p, 'hydroponics', undefined, w.now())).toBeNull();
    w.run(3);
    expect(w.state().shop).toEqual([{ id: 'hydroponics' }]);
  });

  it('makes cable into the base’s stock, no crate, up to what it holds', () => {
    const w = setup({ steel: 2, cable: CABLE.maxTiles - 2 * SHOP_CABLE });
    w.staff(2);
    for (let i = 0; i < 2; i++) expect(w.base.setShop(w.p, 'cable', undefined, w.now())).toBeNull();
    expect(w.base.setShop(w.p, 'cable', undefined, w.now())).toBe(copy.moonPanel.workshop.cableFull(CABLE.maxTiles));
    const crates = w.world.buildings.list().filter((b) => crateOfKind(b.kind)).length;
    w.run(1);
    expect(w.state().stock.cable).toBe(CABLE.maxTiles);
    expect(w.world.buildings.list().filter((b) => crateOfKind(b.kind))).toHaveLength(crates);
  });

  it('keeps its queue short, takes one of a kind once, and nothing it can’t make', () => {
    const w = setup();
    expect(w.base.setShop(w.p, 'lab', undefined, w.now())).toBeNull();
    expect(w.base.setShop(w.p, 'lab', undefined, w.now()), 'one a base').not.toBeNull();
    expect(w.base.cantCargo(w.p, { lab: 1 }), 'nor from the Earth').not.toBeNull();
    expect(w.base.setShop(w.p, 'lander', undefined, w.now())).not.toBeNull();
    for (let i = 1; i < SHOP_MAX; i++) expect(w.base.setShop(w.p, 'solar', undefined, w.now())).toBeNull();
    expect(w.base.setShop(w.p, 'solar', undefined, w.now())).toBe(copy.moonPanel.workshop.queueFull(SHOP_MAX));
    // (an item gone meanwhile: nothing else is taken out)
    expect(w.base.setShop(w.p, 'solar', 0, w.now())).toBeNull();
    expect(w.state().shop).toHaveLength(SHOP_MAX);
    expect(w.base.setShop(w.p, 'lab', 0, w.now())).toBeNull();
    expect(w.state().shop).toHaveLength(SHOP_MAX - 1);
  });

  it('holds only so much of each material, what is on its way too; glass comes out of the city’s stock', () => {
    const w = setup({ glass: 30 });
    const most = MARS_BASE.goodCaps.glass!.baseMax!;
    w.p.goods = { glass: 5 };
    expect(w.base.cantCargo(w.p, { glass: 6 })).toBe(copy.market.notInStock);
    expect(w.base.cantCargo(w.p, { glass: 5 })).toBeNull();
    w.p.goods = { glass: 100 };
    w.state().goods!.glass = most - 40;
    w.base.launched(w.p, 'f', { glass: 30 }, w.now());
    expect(w.base.cantCargo(w.p, { glass: 11 })).not.toBeNull();
    expect(w.base.cantCargo(w.p, { glass: 10 })).toBeNull();
  });

  it('is saved, a base without one as before', () => {
    const w = setup({ steel: 5, glass: 5 });
    w.staff(2);
    w.base.setShop(w.p, 'solar', undefined, w.now());
    w.base.setShop(w.p, 'solar', undefined, w.now());
    w.run(1);
    w.r.base.flush();
    const again = new MarsRovers(w.file, flat, [], { world: w.world });
    expect(again.base.stateOf('a')).toEqual(w.state());
    // (materials stay when its crew flies home)
    const goods = w.state().goods;
    w.base.devStock('a', { methane: 5000, oxygen: 20_000 });
    expect(w.base.sendHome(w.p, 4, undefined, w.now())).toBeNull();
    expect(w.state().goods).toEqual(goods);
  });
});
