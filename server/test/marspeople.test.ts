// The Mars population ladder (marsmilestone.ts MARS_PEOPLE, docs/mars-colony.md): so many people at a base at once, each
// with a bed in a powered habitat, unlock a module for its city's rockets: the workshop first.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AHEAD,
  HABITAT_ROOM,
  MARS_BASE,
  MARS_PEOPLE,
  MODULES,
  ROVER_LANDING_MS,
  groundAt,
  landable,
  landingGoals,
  lightMs,
  marsModuleLock,
  type Heights,
  type Manifest,
} from '@globalcity/shared';
import { MarsRovers } from '../src/marsrovers.ts';
import type { PlayerRecord } from '../src/players.ts';
import { World } from '../src/world.ts';

const flat: Heights = { at: () => 0 };
const T0 = Date.UTC(2027, 0, 10, 12);
const MIN = 60_000;
const [FIRST] = MARS_PEOPLE;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** A mayor whose base has power and `habitats`, no one there yet. `told`: the steps its city heard of. */
function setup(habitats = 1, more: Manifest = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marspeople-'));
  dirs.push(dir);
  const file = path.join(dir, 'marsrovers.json'),
    world = new World(1024, 4096);
  const told: [number, boolean][] = [];
  const p = { id: 'a', name: 'a', cityName: 'aville', color: '#ff0000', funds: 1e9 } as unknown as PlayerRecord;
  p.roverYard = Object.fromEntries(Array.from({ length: 11 }, (_, i) => [i + 1, {}])) as never;
  let flying = true;
  const open = () => {
    const r = new MarsRovers(file, flat, [], { world });
    r.hooks.flight = () => (flying ? { arriveAt: 0, arrived: true } : null);
    r.hooks.landed = () => (flying = false);
    // (as game.ts does with it: players.ts grantMarsPeople)
    r.base.marsHooks.people = (_, people, news) => {
      told.push([people, news]);
      p.marsPeople = Math.max(p.marsPeople ?? 0, people);
    };
    return r;
  };
  const r = open();
  let x = 100;
  while (!(landable(flat, x, 1000) && groundAt(flat, x + 1, 1000) === AHEAD.clear && landingGoals(flat, x, 1000))) x++;
  expect(r.land(p, x, 1000, T0)).toBeNull();
  let t = T0 + lightMs(T0) + ROVER_LANDING_MS + MIN;
  r.tick(t);
  expect(r.devDone('a', t)).toBe(true);
  expect(r.base.devLand(p, { battery: 2, solar: 4, ...(habitats ? { habitat: habitats } : {}), ...more }, 0, t)).toBe(true);
  r.base.devSetUp('a', t);
  const w = {
    r,
    p,
    told,
    now: () => t,
    reopen: () => ((w.r.flush(), (w.r = open())), w),
    /** `n` more people land, a while passes */
    crew: (n: number) => {
      w.r.base.devStock('a', { kwh: 1e6, water: 3000, oxygen: 3000, food: 3000 });
      expect(w.r.base.devLand(p, {}, n, t)).toBe(true);
      w.tick();
    },
    tick: () => w.r.base.tick((t += MIN)),
    life: () => w.r.base.mine(p, t)!.life!,
    cant: (m: Manifest = { workshop: 1 }) => w.r.base.cantCargo(p, m),
    /** the base's record */
    rec: () => (w.r.base as unknown as { baseOf(id: string): { crew: number; people?: number; stock: Manifest; machines: { carry?: string }[] } }).baseOf('a'),
  };
  return w;
}

describe('the workshop’s lock', () => {
  it('is the first step of the ladder, and the only one on what a rocket brings', () => {
    expect([FIRST.people, FIRST.module]).toEqual([8, 'workshop']);
    expect(MARS_BASE.modules.filter((id) => marsModuleLock(id, []) && MODULES[id].packable)).toEqual(['workshop']);
    expect(marsModuleLock('workshop', [FIRST.id])).toBeNull();
  });

  it('7 people don’t open it, 8 do; it stays open after they leave', () => {
    const w = setup();
    expect(w.cant()).toBe(FIRST.unlock);
    expect(w.cant({ habitat: 1 }), 'other modules go').toBeNull();
    w.crew(4);
    w.crew(3);
    expect(w.life().housed).toBe(7);
    expect(w.told).toEqual([]);
    expect(w.cant()).toBe(FIRST.unlock);
    w.crew(1);
    expect(w.life().housed).toBe(8);
    expect(w.told).toEqual([[8, true]]);
    expect(w.cant()).toBeNull();
    w.rec().crew = 0;
    w.tick();
    expect(w.cant(), 'kept').toBeNull();
    w.crew(8);
    expect(w.told, 'told once').toHaveLength(1);
    // (and over a restart)
    w.reopen().tick();
    expect(w.told).toHaveLength(1);
  });

  it('40 at once open the large dome, for good', () => {
    const w = setup(4);
    for (let i = 0; i < 4; i++) w.crew(8);
    expect(w.told.map(([n]) => n)).toEqual([8, 16]);
    w.crew(8);
    expect(w.told.at(-1)).toEqual([40, true]);
    w.rec().crew = 0;
    w.tick();
    expect(w.rec().people).toBe(40);
  });

  it('8 people with too few beds don’t: in their lander, or with the habitat switched off', () => {
    const none = setup(0);
    none.crew(8);
    expect(none.life().housed).toBe(0);
    expect(none.cant()).toBe(FIRST.unlock);

    const off = setup();
    const home = off.life().modules.find((m) => m.id === 'habitat')!;
    const on = (v: boolean) => expect(off.r.base.setSwitch(off.p, home.x, home.y, v, undefined, undefined, undefined, off.now())).toBeNull();
    off.crew(1);
    on(false);
    off.crew(7);
    expect([off.life().crew, off.life().housed]).toEqual([8, 0]);
    expect(off.told).toEqual([]);
    expect(HABITAT_ROOM).toBeGreaterThanOrEqual(8);
    on(true);
    off.tick();
    expect(off.told, 'a bed each').toEqual([[8, true]]);
  });
});

describe('saves from before the lock', () => {
  it('8 people there already: opens on the next step', () => {
    const w = setup();
    w.crew(8);
    delete w.rec().people;
    delete w.p.marsPeople;
    w.told.length = 0;
    w.reopen();
    expect(w.cant()).toBe(FIRST.unlock);
    w.tick();
    expect(w.told).toEqual([[8, true]]);
    expect(w.cant()).toBeNull();
  });

  it('a workshop there, packed, in a rover’s arm or on its way: kept, open, with no news of 8 people', () => {
    const there = setup(1, { workshop: 1 });
    expect(there.life().modules.some((m) => m.id === 'workshop')).toBe(true);
    there.reopen().tick();
    expect(there.life().modules.some((m) => m.id === 'workshop')).toBe(true);

    const packed = setup();
    packed.rec().stock = { workshop: 1 };
    packed.tick();

    const held = setup(1, { rover: 1 });
    held.rec().machines[0].carry = 'workshop';
    held.tick();

    const coming = setup();
    coming.r.base.marsHooks.flights = () => [{ id: 'f', arriveAt: coming.now() + 1e9, arrived: false }];
    coming.r.base.launched(coming.p, 'f', { workshop: 1 }, coming.now());
    coming.tick();

    for (const w of [there, packed, held, coming]) {
      expect(w.told).toEqual([[8, false]]);
      expect(w.cant()).toBeNull();
    }
  });
});
