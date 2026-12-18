// Dust on a Moon base's solar arrays (lunardust.ts), as the server keeps it, sends it and warns of it.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, PWRBIT, moduleTool, nextSunChange, tileToLonLat, type LifeStocks, type Manifest, type ModuleId, type MoonBaseInfo } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { config } from '../src/config.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';

const HOUR = 3_600_000,
  DAY = 24 * HOUR;
const T = (dx: number, dy: number): [number, number] => [3 * CHUNK + dx, CHUNK + dy];
const { lat, lon } = tileToLonLat(3.5 * CHUNK, 1.5 * CHUNK, 512, 256);
const SUNRISE = (() => {
  let c = nextSunChange(lat, lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(lat, lon, c.at);
  return c.at;
})();

/** A base of `crew`, as a save from before dust has it, with a lander on the bare ground and `stock` to place. */
function setup(stock: Manifest, crew = 4, stocks: Partial<LifeStocks> = {}) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'lunardust-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', funds: 50_000_000, chunks: ['0,0'] } as unknown as PlayerRecord;
  const rec = {
    id: 'b1',
    ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: 3, cy: 1, missions: [], crew, stock },
    stocks: { water: 400, oxygen: 400, hydrogen: 0, food: 900, he3: 0, ...stocks },
    ...{ landers: [{ pad: null, n: 1 }], complete: true },
    lifeAt: SUNRISE,
  };
  fs.writeFileSync(file, JSON.stringify([rec]));
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 0, dirty: false } as unknown as Players;
  const moon = { world: new World(512, 256) };
  const g = { now: SUNRISE, changed: 0, toasts: [] as { msg: string; push?: { title: string } }[] };
  const open = (): MoonBases => {
    const m = new MoonBases(file, { world, players }, moon);
    m.launches = { hasDone: () => true, landed: () => false } as unknown as Launches;
    m.hooks = { changed: () => void g.changed++, changedFor: () => {}, toast: (t) => void g.toasts.push(t), science: () => {} };
    (m as unknown as { now: () => number }).now = () => g.now;
    return m;
  };
  let mb = open();
  const put = (id: ModuleId, at: [number, number]) => {
    const r = mb.build(p, moduleTool(id), ...at, g.now);
    expect(r.ok, `${id} ${r.msg}`).toBe(true);
    return r.msg;
  };
  const key = ([x, y]: [number, number]) => `${x - 1},${y - 1}`;
  const saved = () =>
    (JSON.parse(fs.readFileSync(file, 'utf8')) as { switches: Record<string, { dust?: number }>; stockDust?: number; dustTold?: number }[])[0];
  return {
    g,
    p,
    put,
    key,
    saved,
    mb: () => mb,
    take: (at: [number, number]) => expect(mb.build(p, 'bulldozer', ...at, g.now).ok).toBe(true),
    dust: (at: [number, number]) => saved().switches[key(at)]?.dust ?? 0,
    life: () => mb.mine(p, g.now)!.life!,
    /** what every other player gets */
    seen: (): MoonBaseInfo => mb.list().bases[0],
    go: (ms: number, step = HOUR) => {
      for (const end = g.now + ms; g.now < end;) {
        g.now = Math.min(end, g.now + step);
        mb.tick();
      }
    },
    work: (id: ModuleId, n: number) => {
      const m = mb.mine(p, g.now)!.life!.modules.find((q) => q.id === id)!;
      expect(mb.setSwitch(p, m.x, m.y, undefined, undefined, n, undefined, g.now)).toBeNull();
    },
    /** a lander touches down now: on the pad at `pad`, or beside the base */
    land: (pad: [number, number] | null) => {
      mb.flights.add({
        ...{ id: `f${g.now}`, kind: 'lander', ownerId: p.id, base: 'b1', launchAt: g.now - HOUR, arriveAt: g.now, leaveAt: null, endAt: null, n: 2, crew: 0 },
        ...{ manifest: {}, ...(pad ? { landPad: key(pad) } : { bare: true }) },
      });
      mb.flights.tick(g.now);
    },
    restart: () => void (mb = open()),
  };
}
const HAB = T(3, 3),
  PAD = T(20, 20);
// (the pad covers 19..22: an array beside it, then 3, 7, 8 and 20 tiles away)
const NEAR = [T(24, 20), T(27, 20), T(31, 20), T(32, 23), T(44, 20)];

describe('dust on the server', () => {
  it('starts at nothing for a base from before it, then gathers, and stays through a restart', () => {
    const s = setup({ habitat: 1, solar: 2, lab: 1, fuelcell: 1 });
    s.put('habitat', HAB);
    s.put('solar', T(3, 6));
    s.put('solar', T(5, 6));
    s.put('lab', T(6, 3));
    s.put('fuelcell', T(9, 3)); // (not a garage: its rover's finds, at random, are news too)
    s.work('lab', 3);
    s.work('fuelcell', 1);
    expect(s.life().power.solar).toBe(20);
    expect(s.seen().dust).toBeUndefined();
    s.go(4 * DAY);
    expect(s.dust(T(3, 6))).toBeCloseTo(0.038, 3);
    expect(s.seen().dust).toBeUndefined();
    const before = s.g.changed;
    s.go(3 * DAY);
    expect(s.dust(T(3, 6))).toBeCloseTo(0.0641, 3);
    expect(s.life().power.solar).toBeCloseTo(20 * (1 - 0.0641), 1);
    expect(s.life().modules.find((m) => m.id === 'solar')?.dust).toBeCloseTo(0.064, 3);
    // (everyone hears once, as both start to look dusty; no one is free to clean)
    const [x, y] = T(3, 6);
    expect(s.seen().dust).toEqual([
      [x - 1, y - 1, 1],
      [x + 1, y - 1, 1],
    ]);
    expect(s.seen().cleaning).toBeUndefined();
    expect(s.g.changed - before).toBe(1);
    const was = s.dust(T(3, 6));
    s.restart();
    expect(s.life().modules.find((m) => m.id === 'solar')?.dust).toBeCloseTo(was, 3);
    s.go(DAY);
    expect(s.dust(T(3, 6))).toBeGreaterThan(was);
  });

  it('is the same however the server ticks', () => {
    const runs = [10 * 60_000, 5 * HOUR, 9 * DAY].map((step) => {
      const s = setup({ habitat: 1, solar: 3, lab: 1, pad: 1 });
      s.put('habitat', HAB);
      for (const x of [3, 5, 7]) s.put('solar', T(x, 6));
      s.put('lab', T(6, 3));
      s.put('pad', T(11, 6));
      s.work('lab', 3);
      s.land(T(11, 6));
      s.go(9 * DAY, step);
      return JSON.stringify(s.saved().switches);
    });
    expect(new Set(runs).size).toBe(1);
  });

  it('is thrown by landings and launches close by, on or off a pad', () => {
    const s = setup({ pad: 1, solar: 5 });
    expect(s.put('pad', PAD)).toBeUndefined();
    expect(s.put('solar', NEAR[4])).toBeUndefined();
    // (nothing said of it on placing: for the mayor to find out)
    expect(s.put('solar', NEAR[0])).toBeUndefined();
    for (const at of NEAR.slice(1, 4)) s.put('solar', at);
    s.land(PAD);
    const gaps = NEAR.map(s.dust);
    expect(gaps.map((d) => +d.toFixed(4))).toEqual([0.1, 0.0625, 0.0125, 0, 0]);
    const [x, y] = NEAR[0];
    expect(s.seen().dust?.[0]).toEqual([x - 1, y - 1, 1]);
    // home again: as much once more, less on what's dusty already
    expect(s.mb().sendHome(s.p, 0, { x: PAD[0] - 1, y: PAD[1] - 1 }, s.g.now)).toBeNull();
    expect(s.dust(NEAR[0])).toBeCloseTo(0.1 + 0.1 * 0.75, 9);
    // on the bare ground, 12 tiles off: twice as far
    expect(s.dust(NEAR[4])).toBe(0);
    const odds = config.bareCrashOdds;
    config.bareCrashOdds = 0;
    s.land(null);
    config.bareCrashOdds = odds;
    expect(s.dust(NEAR[4])).toBeCloseTo(0.1 * (1 - 12 / 16), 9);
    const lander = s.life().modules.find((m) => m.id === 'lander')!;
    expect(s.mb().sendHome(s.p, 0, lander, s.g.now)).toBeNull();
    expect(s.dust(NEAR[4])).toBeCloseTo(0.025 + 0.025 * (1 - 0.025 / 0.4), 9);
  });

  it('is thrown by a helium 3 mine while it works', () => {
    // (the mine covers 2..9 by 7..14: an array beside it, then 4 and 13 tiles away; more by the habitat for power)
    const BY = [T(3, 6), T(15, 9), T(24, 9)];
    const s = setup({ habitat: 1, he3mine: 1, solar: 6 }, 3);
    Object.assign(s.p, { stats: {}, built: {} }); // (its first helium 3 is a milestone)
    s.put('habitat', HAB);
    for (const x of [6, 8, 10]) s.put('solar', T(x, 3));
    for (const at of BY) s.put('solar', at);
    s.put('he3mine', T(3, 8));
    // (standing idle, its crew cleaning)
    s.go(DAY);
    expect(BY.map(s.dust)).toEqual([0, 0, 0]);
    s.work('he3mine', 3);
    expect(s.life().modules.find((m) => m.id === 'he3mine')?.state).toBe('running');
    s.go(DAY);
    const [beside, near, far] = BY.map(s.dust);
    expect(beside).toBeCloseTo(0.038, 3);
    expect(near).toBeCloseTo(0.0242, 3);
    expect(far).toBeCloseTo(0.0099, 3);
  });

  it('shows everyone which modules stand still, as the panel has them: a helium 3 mine at work, then not', () => {
    const s = setup({ habitat: 1, he3mine: 1, solar: 6 }, 3);
    Object.assign(s.p, { stats: {}, built: {} });
    s.put('habitat', HAB);
    for (const x of [6, 8, 10]) s.put('solar', T(x, 3));
    for (const at of [T(3, 6), T(15, 9), T(24, 9)]) s.put('solar', at);
    s.put('he3mine', T(3, 8));
    /** what the panel has standing still: those that need power or crew and don't run */
    const still = () =>
      s
        .life()
        .modules.filter((m) => m.state !== 'running' && ['habitat', 'he3mine'].includes(m.id))
        .map((m) => [m.x, m.y]);
    const mine = s.life().modules.find((m) => m.id === 'he3mine')!;
    const at = [mine.x, mine.y];
    expect(mine.state).toBe('unstaffed');
    expect(s.seen().stopped).toEqual(still());
    expect(s.seen().stopped).toContainEqual(at);
    let told = s.g.changed;
    s.work('he3mine', 3);
    expect(s.life().modules.find((m) => m.id === 'he3mine')?.state).toBe('running');
    expect(s.seen().stopped ?? [], 'all at work').toEqual(still());
    expect(s.seen().stopped ?? []).not.toContainEqual(at);
    expect(s.g.changed, 'everyone hears').toBeGreaterThan(told);
    // (a day on: as it was)
    told = s.g.changed;
    s.go(DAY);
    expect(s.seen().stopped ?? []).toEqual(still());
    expect(s.seen().stopped ?? []).not.toContainEqual(at);
    // switched off: it stands still, and everyone hears
    told = s.g.changed;
    expect(s.mb().setSwitch(s.p, mine.x, mine.y, false, undefined, undefined, undefined, s.g.now)).toBeNull();
    expect(s.seen().stopped).toContainEqual(at);
    expect(s.seen().stopped).toEqual(still());
    expect(s.g.changed).toBeGreaterThan(told);
    // (nothing new: nothing to hear)
    told = s.g.changed;
    expect(s.mb().setSwitch(s.p, mine.x, mine.y, false, undefined, undefined, undefined, s.g.now)).toBeNull();
    expect(s.g.changed).toBe(told);
  });

  it('is cleaned by the crew with no job, where everyone can see', () => {
    const s = setup({ habitat: 1, solar: 2, lab: 1, pad: 1 });
    s.put('habitat', HAB);
    s.put('solar', T(3, 6));
    s.put('solar', T(7, 6));
    s.put('lab', T(6, 3));
    s.put('pad', T(9, 6));
    s.work('lab', 3);
    s.land(T(9, 6));
    const first = T(7, 6);
    expect(s.dust(first)).toBeGreaterThan(s.dust(T(3, 6)));
    expect(s.seen().cleaning).toEqual({ x: first[0] - 1, y: first[1] - 1 });
    s.go(3 * HOUR);
    expect(s.dust(first)).toBeCloseTo(0.1 - 0.08 + 0.001, 2);
    expect(s.life().idle).toBe(1);
    // (done with the one, they go on to the other, then stop)
    s.go(HOUR);
    expect(s.seen().cleaning).toEqual({ x: first[0] - 5, y: first[1] - 1 });
    s.go(12 * HOUR);
    expect(s.seen().cleaning).toBeUndefined();
    expect(s.seen().dust).toBeUndefined();
  });

  it('goes with an array that’s taken up, and comes back with it', () => {
    const s = setup({ pad: 1, solar: 2 });
    s.put('pad', PAD);
    s.put('solar', NEAR[0]);
    s.put('solar', NEAR[4]);
    s.land(PAD);
    expect(s.dust(NEAR[0])).toBeCloseTo(0.1, 9);
    s.take(NEAR[0]);
    expect(s.saved().stockDust).toBeCloseTo(0.1, 9);
    s.put('solar', NEAR[3]);
    expect(s.dust(NEAR[3])).toBeCloseTo(0.1, 9);
    expect(s.saved().stockDust).toBeUndefined();
    // (two in the stock, one of them clean: half each)
    s.take(NEAR[3]);
    s.take(NEAR[4]);
    s.put('solar', NEAR[0]);
    s.put('solar', NEAR[4]);
    expect([s.dust(NEAR[0]), s.dust(NEAR[4])].map((d) => +d.toFixed(6))).toEqual([0.05, 0.05]);
    // a switch message for it changes nothing
    const [x, y] = NEAR[0];
    s.mb().setSwitch(s.p, x - 1, y - 1, undefined, undefined, undefined, undefined, s.g.now);
    expect(s.dust(NEAR[0])).toBeCloseTo(0.05, 9);
  });

  it('warns its mayor weeks before dust leaves the base short of power, once', () => {
    // (a farmer, a plant's worker and two researchers: no one free; the stores last, but for the power)
    const s = setup({ habitat: 1, solar: 3, lab: 1, hydroponics: 1, fuelcell: 1, tank: 1 }, 4, { water: 2900, oxygen: 1300, hydrogen: 130, food: 1000 });
    s.put('habitat', HAB);
    for (const x of [3, 5, 7]) s.put('solar', T(x, 6));
    s.put('fuelcell', T(6, 3));
    s.put('lab', T(9, 3));
    s.put('hydroponics', T(10, 6));
    s.put('tank', T(12, 3));
    s.work('fuelcell', 1);
    s.work('lab', 2);
    s.work('hydroponics', 1);
    const bay = s.life().modules.find((m) => m.id === 'hydroponics')!;
    expect(s.mb().setSwitch(s.p, bay.x, bay.y, undefined, false)).toBeNull();
    const warned = () => s.g.toasts.filter((t) => t.msg.includes('Dust on'));
    let at: number | null = null;
    while (!warned().length && s.g.now < SUNRISE + 90 * DAY) s.go(6 * HOUR);
    expect(warned()).toHaveLength(1);
    at = s.g.now;
    const days = Number(/in (\d+) days?$/.exec(warned()[0].msg)![1]);
    expect(warned()[0].msg).toBe(`⚠ Dust on your Moon base’s solar arrays: power runs short in ${days} days`);
    expect(warned()[0].push?.title).toBe('Moon base');
    expect(days).toBeGreaterThan(14);
    // (said again only half a lunar day later; a restart doesn't repeat it)
    s.restart();
    s.go(10 * DAY);
    expect(warned()).toHaveLength(1);
    // and it comes true then: the habitat goes dark
    while (!s.life().inLander && s.g.now < at + 40 * DAY) s.go(6 * HOUR);
    expect(Math.abs((s.g.now - at) / DAY - days)).toBeLessThan(1.5);
  });
});
