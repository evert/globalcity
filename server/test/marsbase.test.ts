// The Mars base (docs/mars-colony.md, stage 3): cargo rockets land where the mayor picks near the claimed site, a light
// time later; robots pick up, set down and lay cable; the grids make water, methane and oxygen; machines break rocks
// and fill sand once the first cargo is down, on their own city's ground only.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AHEAD,
  CARGO_LANDING_MS,
  CREW_FUEL,
  MACHINES_MAX,
  ROVER_LANDING_MS,
  aheadOf,
  copy,
  crewFuelled,
  groundAt,
  landable,
  landingGoals,
  lightMs,
  siteMid,
  tileKey,
  type BaseMod,
  type Dir,
  type Heights,
} from '@globalcity/shared';
import { MarsRovers } from '../src/marsrovers.ts';
import type { PlayerRecord } from '../src/players.ts';

const flat: Heights = { at: () => 0 };
const T0 = Date.UTC(2027, 0, 10, 12);
const MIN = 60_000;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

const mayor = (id: string, funds = 1e9): PlayerRecord =>
  ({
    id,
    name: id,
    cityName: `${id}ville`,
    color: '#ff0000',
    funds,
    roverYard: Object.fromEntries(Array.from({ length: 11 }, (_, i) => [i + 1, {}])),
  }) as unknown as PlayerRecord;

interface Flight {
  id: string;
  arriveAt: number;
  arrived: boolean;
}
function world(file?: string): { r: MarsRovers; file: string; flights: Map<string, Flight[]>; news: { playerId: string; msg: string }[] } {
  if (!file) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marsbase-'));
    dirs.push(dir);
    file = path.join(dir, 'marsrovers.json');
  }
  const r = new MarsRovers(file, flat);
  const orbiting = new Set<string>(['a', 'b']);
  const flights = new Map<string, Flight[]>();
  const news: { playerId: string; msg: string }[] = [];
  r.hooks.flight = (id) => (orbiting.has(id) ? { arriveAt: 0, arrived: true } : null);
  r.hooks.landed = (id) => orbiting.delete(id);
  r.hooks.toast = (t) => news.push(t);
  r.base.hooks.toast = (t) => news.push(t);
  r.base.hooks.flights = (id) => flights.get(id) ?? [];
  r.base.hooks.landed = (fid) => {
    for (const l of flights.values()) {
      const i = l.findIndex((f) => f.id === fid);
      if (i >= 0) l.splice(i, 1);
    }
  };
  return { r, file, flights, news };
}
/** Mayor p's rover lands near (x0, y) and finishes its survey: the time after. */
function survey(r: MarsRovers, p: PlayerRecord, x0: number, y: number, t: number): number {
  let at: { x: number; y: number } | null = null;
  for (let x = x0; x < 8000 && !at; x++) if (landable(flat, x, y) && groundAt(flat, x + 1, y) === AHEAD.clear && landingGoals(flat, x, y)) at = { x, y };
  expect(r.land(p, at!.x, at!.y, t)).toBeNull();
  t += lightMs(t) + ROVER_LANDING_MS + MIN;
  r.tick(t);
  expect(r.devDone(p.id, t)).toBe(true);
  return t;
}
/** Mayor p's cargo rocket `fid` with `manifest`, in orbit. */
function inOrbit(w: ReturnType<typeof world>, p: PlayerRecord, fid: string, manifest: Record<string, number>, t: number): void {
  expect(w.r.base.cantCargo(p, manifest)).toBeNull();
  w.r.base.launched(p, fid, manifest, t);
  const l = w.flights.get(p.id) ?? [];
  l.push({ id: fid, arriveAt: t, arrived: true });
  w.flights.set(p.id, l);
}
/** Where a 2x2 lander can come down near the site's middle. */
function spot(w: ReturnType<typeof world>, p: PlayerRecord): { x: number; y: number } {
  const site = w.r.baseSite(p.id)!;
  const mid = siteMid(site);
  for (let d = 0; d < 12; d++)
    for (let dy = -d; dy <= d; dy++)
      for (let dx = -d; dx <= d; dx++) {
        const x = mid.x + dx,
          y = mid.y + dy;
        void 0;
        let ok = true;
        for (let j = 0; j < 2; j++) for (let i = 0; i < 2; i++) ok &&= groundAt(flat, x + i, y + j) === AHEAD.clear;
        if (ok) return { x, y };
      }
  throw new Error('no spot');
}
/** (tests) the base's insides */
type Inside = {
  machines: { id: string; kind: string; m: { pose: { x: number; y: number; dir: Dir }; regs: Record<string, number> }; carry?: string }[];
  mods: BaseMod[];
  crates: { id: number; kind: string; x: number; y: number }[];
  cables: number[];
  stock: { h2o: number; ch4: number; o2: number; cable: number };
  clean: boolean;
};
const inside = (r: MarsRovers, id: string): Inside => (r.base as unknown as { bases: Map<string, Inside> }).bases.get(id)!;
const ground = (r: MarsRovers, id: string) => (r.base as unknown as { ground(b: Inside): Parameters<typeof aheadOf>[0] }).ground(inside(r, id));
/** Put machine `mid` at (x, y) facing dir, with a full battery. */
function put(r: MarsRovers, id: string, mid: string, x: number, y: number, dir: Dir): void {
  const m = inside(r, id).machines.find((q) => q.id === mid)!;
  m.m.pose = { x, y, dir };
  Object.assign(m.m.regs, { X: x, Y: y, H: dir, P: 400 });
  (r.base as unknown as { grounds: Map<string, unknown> }).grounds.delete(id);
}

describe('the Mars base', () => {
  it('opens only once the survey is complete; then no more survey rovers, and the site stays', () => {
    const w = world();
    const a = mayor('a');
    expect(w.r.base.cantCargo(a, { robot: 1 })).toBe(copy.marsBase.cant.noSite);
    const t = survey(w.r, a, 1000, 2000, T0);
    expect(w.r.surveyDone('a')).toBe(true);
    expect(w.r.base.cantCargo(a, { robot: 1 })).toBeNull();
    inOrbit(w, a, 'f1', { robot: 1 }, t);
    expect(w.r.base.has('a')).toBe(true);
    const rep = w.r.mine(a, t)!.reports[0];
    expect(w.r.claim(a, rep.id)).toBeNull(); // (the same site: nothing to move)
  });

  it('refuses a manifest too heavy, empty, or past the machine cap', () => {
    const w = world();
    const a = mayor('a');
    const t = survey(w.r, a, 1000, 2000, T0);
    expect(w.r.base.cantCargo(a, {})).toBe(copy.marsBase.cant.empty);
    expect(w.r.base.cantCargo(a, { icemine: 3 })).toBe(copy.marsBase.cant.tooHeavy);
    expect(w.r.base.cantCargo(a, { robot: MACHINES_MAX + 1 })).toBe(copy.marsBase.cant.machines(MACHINES_MAX));
    inOrbit(w, a, 'f1', { robot: 6 }, t);
    expect(w.r.base.cantCargo(a, { robot: 3 })).toBe(copy.marsBase.cant.machines(MACHINES_MAX));
    expect(w.r.base.cantCargo(mayor('a', 0), { robot: 1 })).not.toBeNull();
  });

  it('lands a light time after Land is sent, where picked; what it brought comes off round it', () => {
    const w = world();
    const a = mayor('a');
    let t = survey(w.r, a, 1000, 2000, T0);
    expect(w.r.base.land(a, 'f1', 0, 0, t)).toBe(copy.marsBase.cant.notInOrbit);
    inOrbit(w, a, 'f1', { robot: 2, rover: 1, solar: 2, cable: 1 }, t);
    const site = w.r.baseSite('a')!;
    expect(w.r.base.land(a, 'f1', site.x + 40, site.y, t)).toBe(copy.marsBase.cant.land.far);
    const at = spot(w, a);
    expect(w.r.base.land(a, 'f1', at.x, at.y, t)).toBeNull();
    expect(w.r.base.land(a, 'f1', at.x, at.y, t)).toBe(copy.marsBase.cant.notInOrbit); // (once)
    const down = t + lightMs(t) + CARGO_LANDING_MS;
    const mine = w.r.base.mine(a, t)!;
    expect(mine.cargo[0].stage).toBe('landing');
    expect(mine.cargo[0].landing!.down).toBe(down);
    w.r.tick(down - 1);
    expect(inside(w.r, 'a').machines).toHaveLength(0);
    t = down;
    w.r.tick(t);
    const b = inside(w.r, 'a');
    // (the survey rover, parked, joins as Rover 1; the one that came is Rover 2)
    expect(b.machines.map((m) => m.kind).sort()).toEqual(['robot', 'robot', 'rover', 'rover']);
    expect(
      w.r.base
        .mine(a, t)!
        .machines.filter((m) => m.kind === 'rover')
        .map((m) => m.n),
    ).toEqual([1, 2]);
    expect(w.r.mine(a, t)!.joined).toBe(true);
    expect(w.r.map(t).rovers.filter((r) => r.parked !== undefined)).toHaveLength(0);
    expect(b.crates.map((c) => c.kind)).toEqual(['solar', 'solar']);
    expect(b.stock.cable).toBe(50);
    expect(b.clean).toBe(true);
    expect(w.flights.get('a')).toHaveLength(0);
    expect(w.r.base.mine(a, t)!.cargo).toHaveLength(0);
    expect(w.news.some((n) => n.playerId === 'a' && n.msg === copy.marsBase.news.down(3, 2))).toBe(true);
    // (the lander stands there: nothing else lands on it)
    expect(aheadOf(ground(w.r, 'a'), at.x, at.y)).toBe(AHEAD.rock);
  });

  it('runs a robot program a light time after it is sent: pick up a crate, set it down, lay cable', () => {
    const w = world();
    const a = mayor('a');
    let t = survey(w.r, a, 1000, 2000, T0);
    inOrbit(w, a, 'f1', { robot: 1, solar: 1, cable: 1 }, t);
    const at = spot(w, a);
    w.r.base.land(a, 'f1', at.x, at.y, t);
    t += lightMs(t) + CARGO_LANDING_MS;
    w.r.tick(t);
    const b = inside(w.r, 'a');
    const robot = b.machines.find((m) => m.kind === 'robot')!;
    // (the crate right east of the robot, the ground beyond clear)
    let x0 = -1;
    const y = siteMid(w.r.baseSite('a')!).y + 6;
    for (let x = siteMid(w.r.baseSite('a')!).x - 8; x < siteMid(w.r.baseSite('a')!).x + 4 && x0 < 0; x++) {
      let ok = true;
      for (let k = 0; k < 6; k++) for (let j = -1; j <= 1; j++) ok &&= groundAt(flat, x + k, y + j) === AHEAD.clear;
      if (ok) x0 = x;
    }
    expect(x0).toBeGreaterThan(0);
    b.crates[0].x = x0 + 1;
    b.crates[0].y = y;
    put(w.r, 'a', robot.id, x0, y, 1);
    expect(w.r.base.uplink(a, robot.id, 'GRAB\nCABLE\nDROP', t)).toBeNull();
    const ok = w.r.base.machine(a, robot.id, t)!;
    expect(ok.machine?.kind).toBe('robot');
    expect(ok.ops).toContain('GRAB');
    expect(ok.ops).not.toContain('DRL');
    const arrives = t + lightMs(t);
    w.r.tick(arrives - 1);
    expect(b.crates).toHaveLength(1);
    t = arrives + 30 * MIN;
    w.r.tick(t);
    expect(b.crates).toHaveLength(0);
    expect(robot.carry).toBeUndefined();
    expect(b.cables).toEqual([tileKey(x0, y)]);
    expect(b.stock.cable).toBe(49);
    expect(b.mods).toHaveLength(1);
    expect(b.mods[0]).toMatchObject({ kind: 'solar', x: x0 + 1, w: 2, h: 2 });
    const log = w.r.base.machine(a, robot.id, t)!.log.map((e) => e.op);
    expect(log).toEqual(expect.arrayContaining(['UP', 'GRAB', 'CABLE', 'DROP']));
  });

  it('a rover has no arm; an uplink with an op it lacks is refused', () => {
    const w = world();
    const a = mayor('a');
    let t = survey(w.r, a, 1000, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    const at = spot(w, a);
    w.r.base.land(a, 'f1', at.x, at.y, t);
    t += lightMs(t) + CARGO_LANDING_MS;
    w.r.tick(t);
    const rover = inside(w.r, 'a').machines.find((m) => m.kind === 'rover')!;
    expect(w.r.base.uplink(a, rover.id, 'GRAB', t)).toBe(copy.marsRover.cant.line(1));
    expect(w.r.base.machine(a, rover.id, t)!.ops).toContain('SMASH');
  });

  it('breaks a rock and fills sand in its own base only, once the first cargo is down', () => {
    const w = world();
    const a = mayor('a'),
      b = mayor('b');
    let t = survey(w.r, a, 1000, 2000, T0);
    t = survey(w.r, b, 3000, 2000, t);
    inOrbit(w, a, 'f1', { robot: 1 }, t);
    const at = spot(w, a);
    w.r.base.land(a, 'f1', at.x, at.y, t);
    t += lightMs(t) + CARGO_LANDING_MS;
    w.r.tick(t);
    const robot = inside(w.r, 'a').machines.find((m) => m.kind === 'robot')!;
    // (a clear tile with a rock east of it, and one with sand east, in the base)
    const mid = siteMid(w.r.baseSite('a')!);
    const find = (want: number): { x: number; y: number } => {
      for (let y = mid.y - 8; y <= mid.y + 8; y++)
        for (let x = mid.x - 8; x <= mid.x + 8; x++)
          if (aheadOf(ground(w.r, 'a'), x, y) === AHEAD.clear && groundAt(flat, x + 1, y) === want && aheadOf(ground(w.r, 'a'), x + 1, y) === want)
            return { x, y };
      throw new Error('none');
    };
    const rock = find(AHEAD.rock);
    put(w.r, 'a', robot.id, rock.x, rock.y, 1);
    expect(w.r.base.uplink(a, robot.id, 'SMASH\nFWD', t)).toBeNull();
    t += lightMs(t) + 30 * MIN;
    w.r.tick(t);
    expect(aheadOf(ground(w.r, 'a'), rock.x + 1, rock.y, robot.id)).toBe(AHEAD.clear);
    expect(robot.m.pose.x).toBe(rock.x + 1);
    // (everyone's ground: every city's rovers and maps see it clear, Dec 20)
    expect(groundAt(w.r.heights!, rock.x + 1, rock.y)).toBe(AHEAD.clear);
    expect(groundAt(flat, rock.x + 1, rock.y)).toBe(AHEAD.rock);
    const sand = find(AHEAD.sand);
    put(w.r, 'a', robot.id, sand.x, sand.y, 1);
    expect(w.r.base.uplink(a, robot.id, 'FILL', t)).toBeNull();
    t += lightMs(t) + 30 * MIN;
    w.r.tick(t);
    expect(aheadOf(ground(w.r, 'a'), sand.x + 1, sand.y)).toBe(AHEAD.clear);
    expect(w.r.base.clearedTiles()).toHaveLength(4);
    // (SMASH where there is no rock: the run stops)
    put(w.r, 'a', robot.id, sand.x, sand.y, 1);
    expect(w.r.base.uplink(a, robot.id, 'SMASH', t)).toBeNull();
    t += lightMs(t) + 30 * MIN;
    w.r.tick(t);
    expect(w.r.base.machine(a, robot.id, t)!.last?.why).toBe('noRock');
    expect(w.r.base.has('b')).toBe(false);
    // (kept across a restart)
    w.r.flush();
    const w2 = world(w.file);
    expect(groundAt(w2.r.heights!, rock.x + 1, rock.y)).toBe(AHEAD.clear);
    expect(groundAt(w2.r.heights!, sand.x + 1, sand.y)).toBe(AHEAD.clear);
  });

  it('makes water, methane and oxygen on a powered grid; the crew rocket unlocks at a crew of fuel', () => {
    const w = world();
    const a = mayor('a');
    const t0 = survey(w.r, a, 1000, 2000, T0);
    inOrbit(w, a, 'f1', { robot: 1 }, t0);
    const b = inside(w.r, 'a');
    const mid = siteMid(w.r.baseSite('a')!);
    // (a row of modules touching: arrays, a battery, an ice mine, a fuel plant, tanks)
    let x = mid.x - 10,
      id = 100;
    const add = (kind: BaseMod['kind'], wd: number, h: number): void => {
      b.mods.push({ id: id++, kind, x, y: mid.y, w: wd, h, ...(kind === 'battery' ? { kwh: 0 } : {}) });
      x += wd;
    };
    // (a modest first base: about a day to a crew's fuel home, Dec 20)
    for (let i = 0; i < 4; i++) add('solar', 2, 2);
    add('battery', 3, 2);
    add('icemine', 5, 5);
    add('fuelplant', 3, 3);
    add('tankch4', 2, 2);
    add('tanko2', 2, 2);
    add('tankh2o', 2, 2);
    let t = t0;
    const days: number[] = [];
    for (let d = 0; d < 24 * 4 && !crewFuelled(b.stock); d++) {
      t += 60 * MIN;
      w.r.tick(t);
      days.push(Math.round(b.stock.ch4));
    }
    expect(b.stock.h2o).toBeGreaterThan(0);
    expect(crewFuelled(b.stock)).toBe(true);
    expect(days.length, 'hours to fill').toBeLessThanOrEqual(36);
    expect(b.stock.ch4).toBeLessThanOrEqual(2000);
    expect(b.stock.ch4).toBeGreaterThanOrEqual(CREW_FUEL.ch4);
    expect(w.r.base.stockOf('a')!.o2).toBeGreaterThanOrEqual(CREW_FUEL.o2);
  });

  it('nothing works off the grid: a fuel plant on its own makes nothing', () => {
    const w = world();
    const a = mayor('a');
    const t0 = survey(w.r, a, 1000, 2000, T0);
    inOrbit(w, a, 'f1', { robot: 1 }, t0);
    const b = inside(w.r, 'a');
    const mid = siteMid(w.r.baseSite('a')!);
    b.mods.push({ id: 1, kind: 'solar', x: mid.x - 8, y: mid.y, w: 2, h: 2 });
    b.mods.push({ id: 2, kind: 'icemine', x: mid.x, y: mid.y, w: 5, h: 5 });
    w.r.tick(t0 + 48 * 60 * MIN);
    expect(b.stock.h2o).toBe(0);
    // (cable between them: it works)
    for (let x = mid.x - 6; x < mid.x; x++) b.cables.push(tileKey(x, mid.y));
    (w.r.base as unknown as { grounds: Map<string, unknown> }).grounds.delete('a');
    w.r.tick(t0 + 96 * 60 * MIN);
    expect(b.stock.h2o).toBeGreaterThan(0);
  });

  it('keeps its bases across a restart', () => {
    const w = world();
    const a = mayor('a');
    let t = survey(w.r, a, 1000, 2000, T0);
    inOrbit(w, a, 'f1', { robot: 2, battery: 1 }, t);
    const at = spot(w, a);
    w.r.base.land(a, 'f1', at.x, at.y, t);
    t += lightMs(t) + CARGO_LANDING_MS;
    w.r.tick(t);
    w.r.flush();
    const w2 = world(w.file);
    w2.r.base.hooks.flights = () => [];
    const b = inside(w2.r, 'a');
    expect(b.machines).toHaveLength(3);
    expect(b.crates).toHaveLength(1);
    expect(w2.r.base.mine(a, t)!.machines).toHaveLength(3);
  });

  it('a city ending takes its base', () => {
    const w = world();
    const a = mayor('a');
    const t = survey(w.r, a, 1000, 2000, T0);
    inOrbit(w, a, 'f1', { robot: 1 }, t);
    w.r.cityEnded('a');
    expect(w.r.base.has('a')).toBe(false);
  });
});
