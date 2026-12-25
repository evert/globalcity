// The Mars base on the Moon's base engine (docs/base-engine.md): cargo rockets land a light time after Land is sent, the
// first on the bare ground, the rest on a free pad; rovers pick crates up, set the modules up and lay cable by the same
// rules as a click, and scrap an empty cargo lander into a storage tank; machines break rock and fill sand anywhere once
// the first cargo is down; the base runs with no crew till its tanks hold the crew's fuel home; crew build by click and
// leave, a lander at a time, as their supplies run low.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AHEAD,
  CARGO_LANDING_MS,
  LANDER_UP_MS,
  CHUNK,
  DOSE_IN,
  NIGHT_DOSE,
  type FlareInfo,
  LANDER_SCRAP,
  LANDER_SEATS,
  MOON_BASE,
  MACHINES_MAX,
  MARS_BASE,
  MARS_LAUNCH_COST,
  PLANS_MAX,
  ROVER_CAP,
  ROVER_LANDING_MS,
  GOODS,
  applyBuildRules,
  checkManifest,
  cleanManifest,
  clearFootprint,
  copy,
  crateKind,
  canisterOfKind,
  crewSupplies,
  crateOfKind,
  defOf,
  groundAt,
  landable,
  landingGoals,
  lightMs,
  manifestTonnes,
  moduleOfKind,
  moduleTool,
  plotOf,
  siteMid,
  sunAt,
  tileKey,
  type BuildOpts,
  type BuildPlayer,
  type Dir,
  type Heights,
  type ModuleId,
  type ToolId,
  type NewsAt,
  type PlotAt,
} from '@globalcity/shared';
import { stormsFrom } from '../src/flares.ts';
import { MarsRovers } from '../src/marsrovers.ts';
import type { PlayerRecord } from '../src/players.ts';
import { World } from '../src/world.ts';

const flat: Heights = { at: () => 0 };
const T0 = Date.UTC(2027, 0, 10, 12);
const MIN = 60_000,
  H = 3_600_000,
  DAY = 86_400_000;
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
type W = { r: MarsRovers; world: World; file: string; flights: Map<string, Flight[]>; news: { playerId: string; msg: string; at?: NewsAt }[] };
function setup(file?: string, world = new World(1024, 4096)): W {
  if (!file) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marsbase-'));
    dirs.push(dir);
    file = path.join(dir, 'marsrovers.json');
  }
  const r = new MarsRovers(file, flat, [], { world });
  const orbiting = new Set<string>(['a', 'b']);
  const flights = new Map<string, Flight[]>();
  const news: { playerId: string; msg: string; at?: NewsAt }[] = [];
  r.hooks.flight = (id) => (orbiting.has(id) ? { arriveAt: 0, arrived: true } : null);
  r.hooks.landed = (id) => orbiting.delete(id);
  r.hooks.toast = (t) => news.push(t);
  r.base.marsHooks.toast = (t) => news.push(t);
  r.base.marsHooks.flights = (id) => flights.get(id) ?? [];
  r.base.marsHooks.landed = (fid) => {
    for (const l of flights.values()) {
      const i = l.findIndex((f) => f.id === fid);
      if (i >= 0) l.splice(i, 1);
    }
  };
  return { r, world, file, flights, news };
}
/** Mayor p's rover lands near (x0, y) and finishes its survey: the time after. */
function survey(r: MarsRovers, p: PlayerRecord, x0: number, y: number, t: number): number {
  let at: { x: number; y: number } | null = null;
  for (let x = x0; x < 1000 && !at; x++) if (landable(flat, x, y) && groundAt(flat, x + 1, y) === AHEAD.clear && landingGoals(flat, x, y)) at = { x, y };
  expect(r.land(p, at!.x, at!.y, t)).toBeNull();
  t += lightMs(t) + ROVER_LANDING_MS + MIN;
  r.tick(t);
  expect(r.devDone(p.id, t)).toBe(true);
  // (parked off the site's middle, out from under a first lander landed there: it would be crushed)
  const q = r as unknown as { rovers: Map<string, { m: { pose: { x: number; y: number } } }>; parked: { ownerId: string; x: number; y: number }[] };
  const pose = q.rovers.get(p.id)!.m.pose;
  pose.y += 4;
  for (const k of q.parked) if (k.ownerId === p.id) k.y = pose.y;
  return t;
}
/** Mayor p's rocket `fid` with `manifest` (and a crew), in orbit. */
function inOrbit(w: W, p: PlayerRecord, fid: string, manifest: Record<string, number>, t: number, crew?: number): void {
  if (crew) expect(w.r.base.cantCrew(p, crew, t)).toBeNull();
  else expect(w.r.base.cantCargo(p, manifest)).toBeNull();
  w.r.base.launched(p, fid, manifest, t, crew ? { n: crew, trip: 30 * DAY } : undefined);
  const l = w.flights.get(p.id) ?? [];
  l.push({ id: fid, arriveAt: t, arrived: true });
  w.flights.set(p.id, l);
}
/** Rocket fid sent down by (x, y): the time it is down. */
function landAt(w: W, p: PlayerRecord, fid: string, x: number, y: number, t: number): number {
  expect(w.r.base.land(p, fid, x, y, t)).toBeNull();
  const down = t + (w.r.base.mine(p, t)!.delay ? lightMs(t) : 0) + CARGO_LANDING_MS;
  w.r.tick(down);
  return down;
}
/** (tests) the base's record */
interface Rec {
  crew: number;
  stock: Record<string, number>;
  stocks: Record<string, number>;
  goods?: Record<string, number>;
  landers: { pad: string | null; cargo?: true }[];
  machines: { id: string; n: number; m: { pose: { x: number; y: number; dir: Dir }; regs: Record<string, number> }; carry?: string }[];
  home: unknown[];
  leaving?: { x: number; y: number }[];
  clean: boolean;
  emergency: unknown;
  cx: number;
  cy: number;
}
type Base = {
  bases: Map<string, Rec>;
  cleared: Set<number>;
  setUp(b: Rec, p: null, mod: ModuleId, tool: ToolId, x: number, y: number, now: number): { ok: boolean; msg?: string };
};
const internals = (w: W) => w.r.base as unknown as Base;
const rec = (w: W, id: string): Rec => [...internals(w).bases.values()].find((b) => (b as unknown as { ownerId: string }).ownerId === id)!;
/** Every tile of mayor id's plot clear (as if its machines had cleared them). */
function clearPlot(w: W, id: string): void {
  const p = plotOf(w.r.claimedSite(id)!);
  for (let y = p.y; y < p.y + CHUNK; y++) for (let x = p.x; x < p.x + CHUNK; x++) internals(w).cleared.add(tileKey(x, y));
}
/** Mayor id's landing zone (its drilled site's pad) taken away, as when none fits: its first cargo comes down on the
 *  bare ground. */
function noZone(w: W, id: string): void {
  const z = (rec(w, id) as unknown as { zone?: string | null }).zone;
  expect(z).toBeTruthy();
  const [x, y] = z!.split(',').map(Number);
  clearFootprint(w.world, { cx: x + 1, cy: y + 1, w: 5, h: 5 }, () => 0);
}
/** Mayor id's starter loads all sent. */
const packsFreely = (w: W, id: string): void => void ((rec(w, id) as unknown as { loads: number[] }).loads = [0, 1]);
const toolOf = (id: ModuleId): ToolId => (id === 'lander' ? 'mars_lander' : id === 'pad' ? 'mars_pad' : moduleTool(id));
/** Module `id` set up with its top-left on (x, y), as a rover would (its width back). */
function put(w: W, id: string, mod: ModuleId, x: number, y: number, t: number): number {
  const r = internals(w).setUp(rec(w, id), null, mod, toolOf(mod), x + 1, y + 1, t);
  expect(r.ok, `${mod} at ${x},${y}: ${r.msg}`).toBe(true);
  return defOf(mod, MARS_BASE).w;
}
/** The buildings of a kind on the Mars world. */
const kinds = (w: W, f: (k: string) => boolean) => w.world.buildings.list().filter((q) => f(q.kind));
/** Machine `mid` at (x, y) facing dir, with a full battery. */
function place(w: W, id: string, mid: string, x: number, y: number, dir: Dir): void {
  const m = rec(w, id).machines.find((q) => q.id === mid)!;
  m.m.pose = { x, y, dir };
  Object.assign(m.m.regs, { X: x, Y: y, H: dir, P: 400 });
}

describe('the Mars base', () => {
  it('opens only once the survey is complete', () => {
    const w = setup();
    const a = mayor('a');
    expect(w.r.base.cantCargo(a, { rover: 1 })).toBe(copy.marsBase.cant.noSite);
    const t = survey(w.r, a, 200, 2000, T0);
    expect(w.r.base.cantCargo(a, { rover: 1 })).toBeNull();
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    expect(w.r.base.has('a')).toBe(true);
    expect(rec(w, 'a')).toMatchObject({ cx: plotOf(w.r.baseSite('a')!).cx, cy: plotOf(w.r.baseSite('a')!).cy });
  });

  it('packs by the Moon’s rules with Mars’s payload and machine cap', () => {
    const w = setup();
    const a = mayor('a');
    const t = survey(w.r, a, 200, 2000, T0);
    expect(w.r.base.cantCargo(a, {})).not.toBeNull();
    expect(w.r.base.cantCargo(a, { icemine: 4 })).toBe(copy.moonBuildings.checkManifest.tooHeavy(MARS_BASE.payloadT, 32));
    expect(w.r.base.cantCargo(a, { rover: MACHINES_MAX + 1 })).not.toBeNull();
    inOrbit(w, a, 'f1', { rover: 6 }, t);
    expect(w.r.base.cantCargo(a, { rover: 3 })).toBe(copy.marsBase.cant.machines(MACHINES_MAX));
    expect(w.r.base.cantCargo(mayor('a', 0), { rover: 1 })).not.toBeNull();
  });

  it('with no landing zone, lands the first cargo on the bare ground a light time after Land; machines drive off, modules stay crates', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    expect(w.r.base.land(a, 'f1', 0, 0, t)).toBe(copy.marsBase.cant.notInOrbit);
    inOrbit(w, a, 'f1', { rover: 3, solar: 2, pad: 1, cable: 30 }, t);
    noZone(w, 'a');
    clearPlot(w, 'a');
    const mid = siteMid(w.r.baseSite('a')!);
    expect(w.r.base.land(a, 'f1', mid.x, mid.y, t)).toBeNull();
    expect(w.r.base.land(a, 'f1', mid.x, mid.y, t)).toBe(copy.marsBase.cant.notInOrbit); // (once)
    const down = t + lightMs(t) + CARGO_LANDING_MS;
    expect(w.r.base.mine(a, t)!.cargo[0]).toMatchObject({ stage: 'landing', landing: { down } });
    w.r.tick(down - 1);
    expect(rec(w, 'a').machines).toHaveLength(0);
    t = down;
    w.r.tick(t);
    const b = rec(w, 'a');
    // (the survey rover, parked, joins as Rover 1; the ones that came are Rovers 2 to 4)
    expect(b.machines.map((m) => m.n)).toEqual([1, 2, 3, 4]);
    expect(w.r.mine(a, t)!.joined).toBe(true);
    expect(kinds(w, (k) => k === 'mars_lander')).toHaveLength(1);
    expect(b.landers).toEqual([{ pad: null, at: expect.any(String), cargo: true }]);
    expect(
      kinds(w, (k) => !!crateOfKind(k))
        .map((q) => crateOfKind(q.kind))
        .sort(),
    ).toEqual(['pad', 'solar', 'solar']);
    expect(b.stock).toMatchObject({ solar: 2, pad: 1, cable: 30 });
    expect(b.clean).toBe(true);
    expect(w.flights.get('a')).toHaveLength(0);
    expect(w.news.some((n) => n.playerId === 'a' && n.msg === copy.marsBase.news.down(3, 3))).toBe(true);
    // (its news, and everyone's, goes to where it came down; the clean site's to the base)
    const landed = w.news.filter((n) => n.msg === copy.marsBase.news.down(3, 3) || n.msg === copy.marsBase.news.sDown(w.r.base.baseOf('a')!.cityName));
    expect(landed).toHaveLength(2);
    for (const n of landed) expect(n.at).toEqual({ world: 'mars', x: mid.x, y: mid.y });
    expect(w.news.find((n) => n.msg === copy.marsBase.news.clean)?.at).toMatchObject({ world: 'mars' });
    // (the next has no pad to land on: it comes down on the bare ground, and may crash; a starter load can't)
    expect(w.r.base.mine(a, t)!.nextBare).toBeUndefined();
    packsFreely(w, 'a');
    expect(w.r.base.mine(a, t)!.nextBare).toBe(true);
  });

  it('lands a later cargo with no pad on the bare ground, where 1 in 10 crash; a crew needs a pad', () => {
    for (const roll of [0.05, 0.5]) {
      const w = setup();
      const a = mayor('a');
      let t = survey(w.r, a, 200, 2000, T0);
      inOrbit(w, a, 'f1', { rover: 1 }, t);
      noZone(w, 'a');
      clearPlot(w, 'a');
      const plot = plotOf(w.r.baseSite('a')!);
      t = landAt(w, a, 'f1', plot.x + 50, plot.y + 50, t);
      expect(w.r.base.cantCrew(a, 1, t)).not.toBeNull();
      (w.r.base as unknown as { rand: () => number }).rand = () => roll;
      inOrbit(w, a, 'f2', { rover: 2 }, t);
      const before = rec(w, 'a').machines.length;
      t = landAt(w, a, 'f2', plot.x + 20, plot.y + 20, t);
      const b = rec(w, 'a');
      if (roll < MARS_BASE.bareCrashOdds) {
        expect(b.machines).toHaveLength(before);
        expect(b.landers).toHaveLength(1);
        expect(w.news.some((n) => n.playerId === 'a' && n.msg.includes('💥'))).toBe(true);
        // its wreck left there, on everyone's map: its 3x3 in the way, of machines and of the next lander
        const wreck = w.r.base.map(t).wrecks.find((q) => q.lander)!;
        expect(wreck).toMatchObject({ cityName: expect.any(String), at: t });
        for (const [dx, dy] of [
          [0, 0],
          [2, 2],
        ])
          expect(w.r.base.machineAt(wreck.x + dx, wreck.y + dy)).toBe(true);
        expect(w.r.base.machineAt(wreck.x + 3, wreck.y)).toBe(false);
        inOrbit(w, a, 'f3', { rover: 1 }, t);
        expect(w.r.base.land(a, 'f3', wreck.x, wreck.y, t)).toBeNull();
        const l = (b as unknown as { cargo: Record<string, { land?: { x: number; y: number } }> }).cargo.f3.land!;
        expect(Math.abs(l.x - wreck.x) >= 3 || Math.abs(l.y - wreck.y) >= 3).toBe(true);
        // Pick up on it clears it, free
        expect(w.r.base.build(a, 'bulldozer', wreck.x + 1, wreck.y + 2, t)).toMatchObject({ ok: true, cost: 0 });
        expect(w.r.base.map(t).wrecks.some((q) => q.lander)).toBe(false);
        expect(w.r.base.machineAt(wreck.x, wreck.y)).toBe(false);
      } else {
        expect(b.machines).toHaveLength(before + 2);
        expect(b.landers).toEqual([
          { pad: null, at: expect.any(String), cargo: true },
          { pad: null, at: expect.any(String), cargo: true },
        ]);
      }
      // (but the one sent down after the crash)
      expect(w.flights.get('a')).toHaveLength(roll < MARS_BASE.bareCrashOdds ? 1 : 0);
    }
  });

  it('keeps the starter loads sent; they come down whole with no pad, those from before Dec 23 too, and a twin of one may crash', () => {
    const [k1, k2] = MARS_BASE.kits!;
    const w = setup();
    const a = mayor('a');
    const next = () => w.r.base.nextLoad('a');
    let t = survey(w.r, a, 200, 2000, T0);
    expect(next()).toBe(0);
    // (a rover down first, as from the dev hooks: the next ones aren't the first)
    inOrbit(w, a, 'f0', { rover: 1 }, t);
    noZone(w, 'a');
    clearPlot(w, 'a');
    const plot = plotOf(w.r.baseSite('a')!);
    t = landAt(w, a, 'f0', plot.x + 50, plot.y + 50, t);
    // (every landing that can crash does)
    (w.r.base as unknown as { rand: () => number }).rand = () => 0;
    const b = rec(w, 'a') as unknown as { loads?: number[]; ready?: true; launches: number; cargo: Record<string, { load?: number }> };
    const crashed = () => w.r.base.map(t).wrecks.filter((q) => q.lander).length;
    const bare = (fid: string) => w.r.base.mine(a, t)!.cargo.find((c) => c.id === fid)!.bare;
    inOrbit(w, a, 'f1', k1, t);
    expect([next(), bare('f1')]).toEqual([1, undefined]);
    t = landAt(w, a, 'f1', plot.x + 20, plot.y + 20, t);
    expect([crashed(), rec(w, 'a').landers.length]).toEqual([0, 2]);
    inOrbit(w, a, 'f2', k2, t);
    expect(next()).toBeNull();
    // (under way in a save from before they were kept)
    delete b.cargo.f2.load;
    delete b.loads;
    b.launches = 2;
    w.r.base.oldLoads(() => [0, 1]);
    expect([next(), bare('f2')]).toEqual([null, undefined]);
    t = landAt(w, a, 'f2', plot.x + 20, plot.y + 5, t);
    expect([crashed(), rec(w, 'a').landers.length]).toEqual([0, 3]);
    inOrbit(w, a, 'f3', { ...k1, rover: 0 }, t);
    expect(bare('f3')).toBe(true);
    t = landAt(w, a, 'f3', plot.x + 5, plot.y + 5, t);
    expect(crashed()).toBe(1);
    // a base saved before they were kept: past them once anything else went, or a crew could come
    const old = (sent: number[], launches: number, ready?: true) => {
      delete b.loads;
      delete b.ready;
      Object.assign(b, { launches, cargo: {} }, ready ? { ready } : {});
      w.r.base.oldLoads(() => sent);
      return next();
    };
    expect(old([], 1)).toBeNull();
    expect(old([], 0, true)).toBeNull();
    expect(old([0, 1], 2)).toBeNull();
    expect(old([0], 1)).toBe(1);
  });

  it('gives a pad that comes free to the rockets under way with none, the first there first; till then they may crash', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    noZone(w, 'a');
    clearPlot(w, 'a');
    packsFreely(w, 'a');
    const plot = plotOf(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', plot.x + 50, plot.y + 50, t);
    w.flights.set('a', [
      { id: 'late', arriveAt: t + 2 * DAY, arrived: false },
      { id: 'soon', arriveAt: t + DAY, arrived: false },
    ]);
    for (const id of ['late', 'soon']) w.r.base.launched(a, id, { solar: 1 }, t);
    const seen = () => Object.fromEntries(w.r.base.mine(a, t)!.cargo.map((c) => [c.id, [!!c.pad, !!c.bare]]));
    expect(seen()).toEqual({ late: [false, true], soon: [false, true] });
    put(w, 'a', 'pad', plot.x + 1, plot.y + 20, t);
    w.r.tick(t + 1000);
    expect(seen()).toEqual({ late: [false, true], soon: [true, false] });
    expect(w.r.base.mine(a, t)!.nextBare, 'that pad is spoken for').toBe(true);
    put(w, 'a', 'pad', plot.x + 1, plot.y + 30, t);
    w.r.tick(t + 2000);
    expect(seen()).toEqual({ late: [true, false], soon: [true, false] });
    expect(w.r.base.mine(a, t)!.nextBare).toBe(true);
    put(w, 'a', 'pad', plot.x + 1, plot.y + 40, t);
    expect(w.r.base.mine(a, t)!.nextBare).toBeUndefined();
  });

  it('takes a free pad at liftoff and lands on it by itself once at Mars', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    clearPlot(w, 'a');
    const plot = plotOf(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', plot.x + 50, plot.y + 50, t);
    put(w, 'a', 'pad', plot.x + 1, plot.y + 20, t);
    const pad = `${plot.x + 1},${plot.y + 20}`;
    w.flights.set('a', [{ id: 'f2', arriveAt: t, arrived: false }]);
    w.r.base.launched(a, 'f2', { rover: 1 }, t);
    expect(w.r.base.mine(a, t)!.cargo[0]).toMatchObject({ id: 'f2', stage: 'flying', pad: true });
    packsFreely(w, 'a');
    expect(w.r.base.mine(a, t)!.nextBare).toBe(true); // (its pad is taken)
    w.flights.set('a', [{ id: 'f2', arriveAt: t, arrived: true }]);
    expect(w.r.base.arrived('a', 'f2', t)).toBe(true);
    expect(w.r.base.mine(a, t)!.cargo[0]).toMatchObject({ stage: 'landing', landing: { down: t + CARGO_LANDING_MS } });
    w.r.tick(t + CARGO_LANDING_MS);
    expect(rec(w, 'a').landers).toContainEqual({ pad, cargo: true });
    // (its pad gone before it gets there: it waits in orbit for Land)
    w.flights.set('a', [{ id: 'f3', arriveAt: t, arrived: true }]);
    w.r.base.launched(a, 'f3', { rover: 1 }, t);
    expect(w.r.base.mine(a, t)!.cargo[0].pad).toBeUndefined(); // (no pad free)
    expect(w.r.base.arrived('a', 'f3', t)).toBe(false);
  });

  it('tells its mayor of an idle machine’s battery as the sun charges it', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    clearPlot(w, 'a');
    const mid = siteMid(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', mid.x, mid.y, t);
    const rover = rec(w, 'a').machines.at(-1)!;
    const told: string[] = [];
    w.r.base.marsHooks.machine = (_id, rid) => told.push(rid);
    // (low, at night: it waits for the sun)
    while (sunAt(mid.x, mid.y, t) > 0) t += 10 * MIN;
    w.r.tick(t);
    rover.m.regs.P = 100;
    const before = w.r.base.machine(a, rover.id, t)!.last!.regs[5];
    while (sunAt(mid.x, mid.y, t) <= 0) t += 10 * MIN;
    t += 3 * H;
    for (let k = 0; k < 18; k++) w.r.tick((t += 10 * MIN));
    const after = w.r.base.machine(a, rover.id, t)!.last!.regs[5];
    expect(after).toBeGreaterThan(before);
    expect(w.r.base.mine(a, t)!.machines.find((m) => m.id === rover.id)!.P).toBe(after);
    expect(told.filter((q) => q === rover.id).length).toBeGreaterThan(0);
  });

  it('rovers set crates up and lay cable by the click’s rules; an empty cargo lander is scrapped into a tank', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1, solar: 1, cable: 5 }, t);
    noZone(w, 'a');
    clearPlot(w, 'a');
    const mid = siteMid(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', mid.x, mid.y, t);
    const b = rec(w, 'a');
    const rover = b.machines.at(-1)!;
    // (the crate moved right east of the rover, 8 tiles south of the lander)
    const crate = kinds(w, (k) => !!crateOfKind(k))[0];
    clearFootprint(w.world, { cx: crate.x + 1, cy: crate.y + 1, w: 1, h: 1 }, () => 0);
    const y = mid.y + 8;
    const base = w.r.base as unknown as { rules: BuildOpts; builder(b: Rec): BuildPlayer };
    expect(applyBuildRules(w.world, base.builder(b), crateKind('solar'), mid.x + 1, y, base.rules).ok).toBe(true);
    place(w, 'a', rover.id, mid.x, y, 1);
    // (a blueprint of it a row south of the crate: set down facing it from the west)
    expect(w.r.base.build(a, 'moon_solar', mid.x + 2, y + 2, t).ok).toBe(true);
    expect(w.r.base.uplink(a, rover.id, 'GRAB\nCABLE\nRGT\nFWD\nLFT\nDROP\nCABLE', t)).toBeNull();
    expect(w.r.base.machine(a, rover.id, t)!.ops).toContain('GRAB');
    const arrives = t + lightMs(t);
    w.r.tick(arrives - 1);
    expect(kinds(w, (k) => !!crateOfKind(k))).toHaveLength(1);
    t = arrives + 30 * MIN;
    w.r.tick(t);
    expect(kinds(w, (k) => !!crateOfKind(k))).toHaveLength(0);
    expect(rover.carry).toBeUndefined();
    expect(kinds(w, (k) => moduleOfKind(k) === 'solar').map((q) => [q.x, q.y])).toEqual([[mid.x + 1, y + 1]]);
    expect(w.r.base.mine(a, t)!.plans).toBeUndefined();
    expect(b.stock.solar ?? 0).toBe(0);
    expect(b.stock.cable).toBe(3);
    expect(w.r.base.machine(a, rover.id, t)!.log.map((e) => e.op)).toEqual(expect.arrayContaining(['UP', 'GRAB', 'CABLE', 'DROP']));
    // the empty cargo lander: grabbed, scrapped into a storage tank (the Moon's scrap), a crate where it stood
    const lander = kinds(w, (k) => k === 'mars_lander')[0];
    place(w, 'a', rover.id, lander.x - 1, lander.y + 1, 1);
    expect(w.r.base.uplink(a, rover.id, 'GRAB', t)).toBeNull();
    t += lightMs(t) + 10 * MIN;
    w.r.tick(t);
    expect(kinds(w, (k) => k === 'mars_lander')).toHaveLength(0);
    expect(b.landers).toHaveLength(0);
    expect(b.stock).toMatchObject(LANDER_SCRAP);
    expect(kinds(w, (k) => crateOfKind(k) === 'tank')).toHaveLength(1);
  });

  it('a base rover has the arm, no sensors; it breaks rock and fills sand anywhere once the first cargo is down, kept for everyone', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    clearPlot(w, 'a');
    const mid = siteMid(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', mid.x, mid.y, t);
    const rover = rec(w, 'a').machines.at(-1)!;
    for (const o of ['DRL', 'PIC', 'AIR']) expect(w.r.base.uplink(a, rover.id, o, t)).toBe(copy.marsRover.cant.line(1));
    expect(w.r.base.machine(a, rover.id, t)!.ops).toEqual(expect.arrayContaining(['GRAB', 'DROP', 'CABLE']));
    // (outside the plot: a clear tile with a rock east of it)
    const plot = plotOf(w.r.baseSite('a')!);
    let rock: { x: number; y: number } | null = null;
    for (let y = plot.y; y < plot.y + CHUNK && !rock; y++)
      for (let x = plot.x + CHUNK + 2; x < plot.x + CHUNK + 60 && !rock; x++)
        if (groundAt(w.r.heights!, x, y) === AHEAD.clear && groundAt(w.r.heights!, x + 1, y) === AHEAD.rock) rock = { x, y };
    place(w, 'a', rover.id, rock!.x, rock!.y, 1);
    expect(w.r.base.uplink(a, rover.id, 'SMASH\nFWD', t)).toBeNull();
    t += lightMs(t) + 30 * MIN;
    w.r.tick(t);
    expect(groundAt(w.r.heights!, rock!.x + 1, rock!.y)).toBe(AHEAD.clear);
    expect(groundAt(flat, rock!.x + 1, rock!.y)).toBe(AHEAD.rock);
    expect(rover.m.pose.x).toBe(rock!.x + 1);
    expect(w.r.base.clearedTiles()).toEqual([rock!.x + 1, rock!.y]);
    w.r.flush();
    const w2 = setup(w.file);
    expect(groundAt(w2.r.heights!, rock!.x + 1, rock!.y)).toBe(AHEAD.clear);
  });

  it('gives the parked survey rover the clean-up once B3 is solved, before any cargo: everyone’s ground, on the map', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    expect(w.r.mine(a, t)).toMatchObject({ stage: 'parked' });
    expect(w.r.mine(a, t)!.ops).not.toContain('SMASH');
    expect(w.r.uplink(a, 'SMASH', t)).toBe(copy.marsRover.cant.line(1));
    const b3 = { ...a, roverYard: { ...a.roverYard, 23: {} } } as unknown as PlayerRecord;
    expect(w.r.mine(b3, t)!.ops).toEqual(expect.arrayContaining(['SMASH', 'FILL']));
    expect(w.r.base.has('a')).toBe(false);
    // (a clear tile with `kind` east of it, away from the site)
    const site = w.r.baseSite('a')!;
    const beside = (kind: number): { x: number; y: number } => {
      for (let y = site.y + 80; y < site.y + 200; y++)
        for (let x = site.x; x < site.x + 200; x++)
          if (groundAt(w.r.heights!, x, y) === AHEAD.clear && groundAt(w.r.heights!, x + 1, y) === kind) return { x, y };
      throw new Error('none');
    };
    const rover = (
      w.r as unknown as { rovers: Map<string, { m: { pose: { x: number; y: number; dir: Dir }; regs: Record<string, number> }; wear: number }> }
    ).rovers.get('a')!;
    const moveTo = (p: { x: number; y: number }): void => {
      rover.m.pose = { x: p.x, y: p.y, dir: 1 };
      Object.assign(rover.m.regs, { X: p.x, Y: p.y, H: 1, P: 600 });
    };
    let told = 0;
    w.r.base.marsHooks.bases = () => told++;
    const rock = beside(AHEAD.rock);
    moveTo(rock);
    expect(w.r.uplink(b3, 'SMASH; FWD', t)).toBeNull();
    t += lightMs(t) + 30 * MIN;
    w.r.tick(t);
    expect(groundAt(w.r.heights!, rock.x + 1, rock.y)).toBe(AHEAD.clear);
    expect(groundAt(flat, rock.x + 1, rock.y)).toBe(AHEAD.rock);
    expect(rover.m.pose.x).toBe(rock.x + 1);
    expect(rover.m.regs.P).toBeLessThan(600);
    const sand = beside(AHEAD.sand);
    moveTo(sand);
    expect(w.r.uplink(b3, 'FILL; FWD', t)).toBeNull();
    t += lightMs(t) + 30 * MIN;
    w.r.tick(t);
    expect(groundAt(w.r.heights!, sand.x + 1, sand.y)).toBe(AHEAD.clear);
    expect(rover.m.pose.x).toBe(sand.x + 1);
    expect(rover.wear).toBe(0);
    expect(w.r.mine(b3, t)!.log.map((e) => e.op)).toEqual(expect.arrayContaining(['SMASH', 'FILL']));
    // (everyone's map: the bases' message carries the tiles cleared)
    expect(told).toBeGreaterThanOrEqual(2);
    expect(w.r.base.clearedTiles()).toEqual([rock.x + 1, rock.y, sand.x + 1, sand.y]);
    expect(w.r.base.has('a')).toBe(false);
    // (no rock ahead now: the run stops, nothing cleared)
    expect(w.r.uplink(b3, 'SMASH', t)).toBeNull();
    t += lightMs(t) + 30 * MIN;
    w.r.tick(t);
    expect(w.r.mine(b3, t)!.last).toMatchObject({ op: 'SMASH', why: 'noRock' });
    w.r.flush();
    const w2 = setup(w.file);
    expect(groundAt(w2.r.heights!, rock.x + 1, rock.y)).toBe(AHEAD.clear);
    expect(groundAt(w2.r.heights!, sand.x + 1, sand.y)).toBe(AHEAD.clear);
  });

  it('runs with no crew: a powered ice mine and fuel plant fill the tanks; the crew rocket unlocks with a powered habitat', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    clearPlot(w, 'a');
    const plot = plotOf(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', plot.x + 40, plot.y + 40, t);
    expect(w.r.base.cantCrew(a, 4, t)).toBe(copy.marsBase.cant.crewFuel);
    // (a row of modules, touching: one grid)
    let x = plot.x + 1;
    const y = plot.y + 1;
    for (let i = 0; i < 8; i++) x += put(w, 'a', 'solar', x, y, t);
    x += put(w, 'a', 'battery', x, y, t);
    x += put(w, 'a', 'icemine', x, y, t);
    x += put(w, 'a', 'fuelplant', x, y, t);
    const tanks = [x];
    x += put(w, 'a', 'tank', x, y, t);
    tanks.push(x);
    x += put(w, 'a', 'tank', x, y, t);
    expect(w.r.base.setTank(a, tanks[0], y, 'methane', t)).toBeNull();
    expect(w.r.base.setTank(a, tanks[1], y, 'oxygen', t)).toBeNull();
    const b = rec(w, 'a');
    const earned: string[] = [];
    w.r.base.marsHooks.milestone = (id) => earned.push(id);
    let hours = 0;
    while (w.r.base.cantCrew(a, 4, t) === copy.marsBase.cant.crewFuel && hours < 72) {
      t += H;
      hours++;
      w.r.tick(t);
    }
    expect(b.stocks.methane).toBeGreaterThanOrEqual(2000);
    expect(hours, 'hours to a crew’s fuel').toBeLessThanOrEqual(36);
    expect(w.r.base.cantCrew(a, 4, t)).toBe(copy.marsBase.cant.habitat);
    expect(earned, 'fuel but no habitat: no milestone').toEqual([]);
    put(w, 'a', 'habitat', x, y, t);
    // (and a free landing pad for it)
    expect(w.r.base.cantCrew(a, 4, t)).not.toBeNull();
    put(w, 'a', 'pad', plot.x + 1, plot.y + 20, t);
    expect(w.r.base.cantCrew(a, 4, t)).toBeNull();
    expect(w.r.base.cantCrew(a, MARS_BASE.crewSeats + 1, t)).toBe(copy.marsBase.cant.seats(MARS_BASE.crewSeats));
    // the Mars base milestone: the first time the base can take a crew, once
    w.r.tick((t += MIN));
    expect(earned).toEqual(['a']);
    w.r.tick((t += H));
    expect(earned, 'told once').toEqual(['a']);
    // kept: the fuel gone, and across a restart, it isn't told again
    w.r.base.devStock('a', { methane: 0, oxygen: 0 });
    expect(w.r.base.cantCrew(a, 1, t)).toBe(copy.marsBase.cant.crewFuel);
    w.r.flush();
    const w2 = setup(w.file, w.world);
    const again: string[] = [];
    w2.r.base.marsHooks.milestone = (id) => again.push(id);
    w2.r.base.devStock('a', { methane: 2000, oxygen: 7000 });
    w2.r.tick(t + H);
    expect(again).toEqual([]);
  });

  it('keeps its bases across a restart, and drops bases from before the engine', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 2, battery: 1 }, t);
    clearPlot(w, 'a');
    const mid = siteMid(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', mid.x, mid.y, t);
    w.r.flush();
    const w2 = setup(w.file, w.world);
    expect(rec(w2, 'a').machines).toHaveLength(3);
    expect(w2.r.base.mine(a, t)!.machines).toHaveLength(3);
    // (a v1 save: its bases dropped, its cleared tiles kept, its survey rovers parked again)
    const file = path.join(path.dirname(w.file), 'marsbase.json');
    fs.writeFileSync(file, JSON.stringify({ bases: [{ ownerId: 'a' }], cleared: [[tileKey(5, 6), 'a']] }));
    const w3 = setup(w.file);
    expect(w3.r.base.has('a')).toBe(false);
    expect(w3.r.base.clearedTiles()).toEqual([5, 6]);
    expect(w3.r.mine(a, t)!.joined).toBeUndefined();
  });

  it('a city ending takes its base and what it built', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1, solar: 1 }, t);
    clearPlot(w, 'a');
    const mid = siteMid(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', mid.x, mid.y, t);
    expect(w.world.buildings.list().length).toBeGreaterThan(0);
    w.r.cityEnded('a');
    expect(w.r.base.has('a')).toBe(false);
    expect(w.world.buildings.list()).toHaveLength(0);
  });
});

describe('blueprints', () => {
  /** a base with a rover and `manifest`'s crates, its plot clear; a crate of `mod` moved to (x, y) */
  function blueprintBase(manifest: Record<string, number>) {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1, ...manifest }, t);
    clearPlot(w, 'a');
    const plot = plotOf(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', plot.x + 50, plot.y + 50, t);
    const b = rec(w, 'a');
    const rover = b.machines.at(-1)!;
    const base = w.r.base as unknown as { rules: BuildOpts; builder(b: Rec): BuildPlayer };
    const crateAt = (mod: ModuleId, x: number, y: number): void => {
      const c = kinds(w, (k) => crateOfKind(k) === mod)[0];
      clearFootprint(w.world, { cx: c.x + 1, cy: c.y + 1, w: 1, h: 1 }, () => 0);
      expect(applyBuildRules(w.world, base.builder(b), crateKind(mod), x, y, base.rules).ok).toBe(true);
    };
    /** rover runs `text` from (x, y) facing dir: the time after */
    const run = (text: string, x: number, y: number, dir: Dir, at: number): number => {
      place(w, 'a', rover.id, x, y, dir);
      expect(w.r.base.uplink(a, rover.id, text, at)).toBeNull();
      at += lightMs(at) + 30 * MIN;
      w.r.tick(at);
      return at;
    };
    const last = (at: number) => w.r.base.machine(a, rover.id, at)!.last!;
    return { w, a, t, plot, b, rover, crateAt, run, last };
  }
  /** the click that places module mod's footprint with its top-left on (x, y) */
  const click = (mod: ModuleId, x: number, y: number) => {
    const d = defOf(mod, MARS_BASE);
    return d.w === 1 && d.h === 1 ? { x, y } : { x: x + 1, y: y + 1 };
  };
  const plan = (w: W, a: PlayerRecord, mod: ModuleId, x: number, y: number, t: number) => {
    const c = click(mod, x, y);
    return w.r.base.build(a, toolOf(mod), c.x, c.y, t);
  };

  it('are placed only for crates on the ground, one each, where a module could go; Pick up takes one away', () => {
    const { w, a, t, plot, b } = blueprintBase({ solar: 2 });
    const x = plot.x + 10,
      y = plot.y + 10;
    // (no crate of it: no)
    expect(plan(w, a, 'battery', x, y, t).ok).toBe(false);
    expect(plan(w, a, 'solar', x, y, t).ok).toBe(true);
    // (on another blueprint: no)
    expect(plan(w, a, 'solar', x + 1, y + 1, t).ok).toBe(false);
    expect(plan(w, a, 'solar', x + 2, y, t).ok).toBe(true);
    // (two crates, two blueprints)
    expect(plan(w, a, 'solar', x + 4, y, t).ok).toBe(false);
    // (off the plot, on a module: no)
    expect(plan(w, a, 'solar', plot.x + CHUNK - 1, y, t).ok).toBe(false);
    expect(w.r.base.mine(a, t)!.plans).toHaveLength(2);
    expect(w.r.base.build(a, 'bulldozer', x + 3, y + 1, t).ok).toBe(true);
    expect(w.r.base.mine(a, t)!.plans).toEqual([{ id: 'solar', x, y }]);
    // (a crate gone, used or scrapped: a blueprint it backed goes too)
    expect(plan(w, a, 'solar', x + 2, y, t).ok).toBe(true);
    b.stock.solar = 1;
    w.r.tick(t + 1000);
    expect(w.r.base.mine(a, t)!.plans).toEqual([{ id: 'solar', x, y }]);
    // (at most PLANS_MAX)
    b.stock.solar = PLANS_MAX + 5;
    for (let i = 1; i < PLANS_MAX; i++) expect(plan(w, a, 'solar', plot.x + 2 + (i % 20) * 2, plot.y + 20 + Math.floor(i / 20) * 2, t).ok).toBe(true);
    expect(plan(w, a, 'solar', plot.x + 2, plot.y + 40, t)).toMatchObject({ ok: false, msg: copy.marsBase.cant.plans(PLANS_MAX) });
  });

  it('are seen only by their own mayor, and kept across a restart', () => {
    const { w, a, t, plot } = blueprintBase({ solar: 1 });
    expect(plan(w, a, 'solar', plot.x + 10, plot.y + 10, t).ok).toBe(true);
    expect(w.r.base.mine(a, t)!.plans).toHaveLength(1);
    expect(JSON.stringify(w.r.base.infos())).not.toContain('plans');
    expect(w.r.base.mine(mayor('b'), t)).toBeNull();
    w.r.flush();
    const w2 = setup(w.file, w.world);
    expect(w2.r.base.mine(a, t)!.plans).toEqual([{ id: 'solar', x: plot.x + 10, y: plot.y + 10 }]);
  });

  it('a rover builds one facing any of its tiles; with no blueprint ahead the crate is set down, packed', () => {
    const o = blueprintBase({ solar: 1 });
    const { w, a, plot, b, rover, crateAt, run, last } = o;
    let t = o.t;
    const x = plot.x + 10,
      y = plot.y + 10;
    crateAt('solar', x, y);
    // (no blueprint: picked up, set down again a tile on, still a crate in the cargo)
    t = run('GRAB\nRGT\nDROP', x - 1, y, 1, t);
    expect(rover.carry).toBeUndefined();
    expect(kinds(w, (k) => crateOfKind(k) === 'solar').map((q) => [q.x, q.y])).toEqual([[x - 1, y + 1]]);
    expect(b.stock.solar).toBe(1);
    // (a blueprint south-east: facing its north-east tile from the north)
    expect(plan(w, a, 'solar', x + 3, y + 4, t).ok).toBe(true);
    t = run('GRAB\nFWD\nFWD\nFWD\nFWD\nFWD\nFWD\nRGT\nFWD\nFWD\nDROP', x - 2, y + 1, 1, t);
    expect(last(t).why).toBe('end');
    expect(rover.carry).toBeUndefined();
    expect(kinds(w, (k) => moduleOfKind(k) === 'solar').map((q) => [q.x, q.y])).toEqual([[x + 3, y + 4]]);
    expect(w.r.base.mine(a, t)!.plans).toBeUndefined();
    expect(b.stock.solar ?? 0).toBe(0);
  });

  it('a rover carries a crate over to the base’s next plot, and builds on the seam and past it', () => {
    const o = blueprintBase({ solar: 2 });
    const { w, a, plot, b, crateAt, run, last } = o;
    let t = o.t;
    const x = plot.x + CHUNK,
      y = plot.y + 10;
    const { cleared } = w.r.base as unknown as { cleared: Set<number> };
    for (let i = 0; i < 100; i++) cleared.add(tileKey(x + (i % 10), y - 2 + Math.floor(i / 10)));
    expect(plan(w, a, 'solar', x - 1, y, t).ok, 'not its land yet').toBe(false);
    (b as { plots?: PlotAt[] }).plots = [[b.cx! + 1, b.cy!]];
    for (const [to, drive] of [
      [x + 4, 'FWD\nFWD\nFWD\nFWD\nFWD\nFWD\nFWD'],
      [x - 1, 'FWD\nFWD'],
    ] as const) {
      crateAt('solar', x - 3, y);
      expect(plan(w, a, 'solar', to, y, t).ok).toBe(true);
      t = run(`GRAB\n${drive}\nDROP`, x - 4, y, 1, t);
      expect(last(t).why).toBe('end');
      expect(kinds(w, (k) => moduleOfKind(k) === 'solar').some((q) => q.x === to && q.y === y)).toBe(true);
    }
    expect(w.r.base.mine(a, t)!.life!.modules.filter((m) => m.id === 'solar' && m.x >= x - 1)).toHaveLength(2);
  });

  it('a rover stops at a store the others can’t take the goods of, and at a supply crate', () => {
    const { w, a, t: t0, plot, b, rover, run, last } = blueprintBase({ solar: 1 });
    const x = plot.x + 10,
      y = plot.y + 10;
    put(w, 'a', 'tank', x, y, t0);
    expect(w.r.base.setTank(a, x, y, 'methane', t0)).toBeNull();
    w.r.base.devStock('a', { methane: 100 });
    let t = run('GRAB', x - 1, y, 1, t0);
    expect(last(t)).toMatchObject({ op: 'GRAB', why: 'blocked' });
    expect(rover.carry).toBeUndefined();
    expect(b.stocks.methane).toBe(100);
    const base = w.r.base as unknown as { rules: BuildOpts; builder(b: Rec): BuildPlayer };
    expect(applyBuildRules(w.world, base.builder(b), 'moon_canister_steel', x + 6, y - 6, base.rules)).toMatchObject({ ok: true });
    b.goods = { steel: 3 };
    t = run('GRAB', x + 5, y - 6, 1, t);
    expect(last(t)).toMatchObject({ op: 'GRAB', why: 'nothing' });
    expect(b.goods).toEqual({ steel: 3 });
    // (empty, the tank goes with it as ever)
    w.r.base.devStock('a', { methane: 0 });
    run('GRAB', x - 1, y, 1, t);
    expect(rover.carry).toBe('tank');
  });

  it('a rover stops safely holding the wrong crate, or standing on the blueprint', () => {
    const o = blueprintBase({ solar: 1, tank: 1 });
    const { w, a, plot, rover, crateAt, run, last } = o;
    let t = o.t;
    const x = plot.x + 10,
      y = plot.y + 10;
    crateAt('solar', x, y);
    expect(plan(w, a, 'tank', x + 2, y, t).ok).toBe(true);
    expect(plan(w, a, 'solar', x + 2, y + 3, t).ok).toBe(true);
    // (a solar array facing the tank's blueprint)
    t = run('GRAB\nFWD\nFWD\nDROP', x - 1, y, 1, t);
    expect(last(t)).toMatchObject({ op: 'DROP', why: 'wrong' });
    expect(rover.carry).toBe('solar');
    // (on the solar array's blueprint, facing another of its tiles)
    t = run('DROP', x + 2, y + 3, 1, t);
    expect(last(t)).toMatchObject({ op: 'DROP', why: 'blocked' });
    expect(rover.carry).toBe('solar');
    expect(w.r.base.mine(a, t)!.plans).toHaveLength(2);
  });
});

describe('kits and milestone steps (Dec 22)', () => {
  it('each kit fits a cargo rocket', () => {
    expect(MARS_BASE.kits).toHaveLength(2);
    for (const k of MARS_BASE.kits!) {
      expect(manifestTonnes(k, 0, MARS_BASE)).toBeLessThanOrEqual(MARS_BASE.payloadT);
      expect(checkManifest(k, 0, () => false, MARS_BASE)).toBeNull();
    }
  });

  it('two kits: Power on, First fuel, Return fuel, then the Mars base, each told once, kept across a restart', () => {
    const w = setup();
    const a = mayor('a');
    const [k1, k2] = MARS_BASE.kits!;
    let t = survey(w.r, a, 200, 2000, T0);
    const told: (number | 'base')[] = [];
    w.r.base.marsHooks.step = (id, k) => id === 'a' && told.push(k);
    w.r.base.marsHooks.milestone = (id) => id === 'a' && told.push('base');
    // kit 1 on the landing zone
    inOrbit(w, a, 'f1', k1, t);
    clearPlot(w, 'a');
    const plot = plotOf(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', plot.x + 40, plot.y + 40, t);
    expect(told).toEqual([]);
    // (a row of modules, touching: one grid) solar arrays and the ice mine: power on, by day
    let x = plot.x + 1;
    const y = plot.y + 1;
    for (let i = 0; i < k1.solar!; i++) x += put(w, 'a', 'solar', x, y, t);
    x += put(w, 'a', 'icemine', x, y, t);
    const until = (what: () => boolean, hours: number): void => {
      for (let h = 0; h < hours && !what(); h++) w.r.tick((t += H));
    };
    until(() => told.length > 0, 30);
    expect(told, 'power on').toEqual([0]);
    // the fuel plant and tanks: its first methane, then a crew member's fuel home
    x += put(w, 'a', 'fuelplant', x, y, t);
    const tanks = [x];
    x += put(w, 'a', 'tank', x, y, t);
    tanks.push(x);
    x += put(w, 'a', 'tank', x, y, t);
    expect(w.r.base.setTank(a, tanks[0], y, 'methane', t)).toBeNull();
    expect(w.r.base.setTank(a, tanks[1], y, 'oxygen', t)).toBeNull();
    until(() => told.length > 1, 30);
    expect(told, 'first fuel').toEqual([0, 1]);
    expect(rec(w, 'a').stocks.methane).toBeLessThan(MARS_BASE.returnFuel!.methane);
    until(() => told.length > 2, 72);
    expect(told, 'return fuel').toEqual([0, 1, 2]);
    // kit 2 on a second pad: a powered habitat, and the Mars base
    put(w, 'a', 'pad', plot.x + 1, plot.y + 20, t);
    inOrbit(w, a, 'f2', k2, t);
    t = landAt(w, a, 'f2', plot.x + 3, plot.y + 22, t);
    expect(rec(w, 'a').landers.filter((l) => l.pad)).toHaveLength(2);
    x += put(w, 'a', 'battery', x, y, t);
    for (let i = 0; i < k2.solar!; i++) x += put(w, 'a', 'solar', x, y, t);
    put(w, 'a', 'habitat', x, y, t);
    until(() => told.length > 3, 30);
    expect(told).toEqual([0, 1, 2, 'base']);
    w.r.tick((t += H));
    expect(told, 'told once').toEqual([0, 1, 2, 'base']);
    // kept across a restart
    w.r.flush();
    const w2 = setup(w.file, w.world);
    const again: unknown[] = [];
    w2.r.base.marsHooks.step = (id, k) => again.push(k);
    w2.r.base.marsHooks.milestone = (id) => again.push(id);
    w2.r.tick(t + H);
    expect(again).toEqual([]);
  });

  it('a step reached with those before it untold tells the last (they come with it), once, across a restart', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1, tank: 2 }, t);
    clearPlot(w, 'a');
    const plot = plotOf(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', plot.x + 40, plot.y + 40, t);
    const told: number[] = [];
    w.r.base.marsHooks.step = (_id, k) => told.push(k);
    w.r.base.devStock('a', { methane: 500, oxygen: 1750 });
    w.r.tick((t += MIN));
    expect(told).toEqual([2]);
    w.r.flush();
    const w2 = setup(w.file, w.world);
    const again: number[] = [];
    w2.r.base.marsHooks.step = (_id, k) => again.push(k);
    w2.r.tick(t + H);
    expect(again).toEqual([]);
  });
});

describe('storage tanks hold nothing till picked (Dec 22)', () => {
  it('a new one adds no room till picked; in a save from before (v 3) one with none picked holds water, once', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    clearPlot(w, 'a');
    const plot = plotOf(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', plot.x + 40, plot.y + 40, t);
    const y = plot.y + 56;
    const xs = [plot.x + 1, plot.x + 1 + put(w, 'a', 'tank', plot.x + 1, y, t)];
    const life = (ww: W) => ww.r.base.mine(a, t)!.life!;
    const tanks = (ww: W) => life(ww).modules.filter((m) => m.id === 'tank');
    expect(tanks(w).map((m) => m.holds)).toEqual([undefined]);
    const none = { ...life(w).caps };
    expect(none).toMatchObject({ water: 0, oxygen: 0, methane: 0 });
    for (const k of MARS_BASE.tankHolds) {
      expect(w.r.base.setTank(a, xs[0], y, k, t)).toBeNull();
      expect(tanks(w)[0].holds).toBe(k);
      expect(life(w).caps[k], k).toBe(none[k]! + MARS_BASE.tankKg[k]!);
    }
    expect(w.r.base.setTank(a, xs[0], y, 'water', t)).toBeNull();
    put(w, 'a', 'tank', xs[1], y, t);
    w.r.flush();
    // (as saved before: v 3, a tank with none picked held water)
    const file = path.join(path.dirname(w.file), 'marsbase.json');
    const f = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(f.v).toBe(7);
    for (const sw of Object.values(f.bases[0].switches as Record<string, { holds?: string }>)) delete sw.holds;
    f.v = 3;
    fs.writeFileSync(file, JSON.stringify(f));
    const w2 = setup(w.file, w.world);
    expect(tanks(w2).map((m) => m.holds)).toEqual(['water', 'water']);
    expect(life(w2).caps.water).toBe(2 * MARS_BASE.tankKg.water!);
    w2.r.flush();
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).v).toBe(7);
    // (a new one after: nothing, across a restart)
    put(w2, 'a', 'tank', xs[1] + defOf('tank', MARS_BASE).w, y, t);
    w2.r.flush();
    const w3 = setup(w.file, w.world);
    expect(tanks(w3).map((m) => m.holds ?? null)).toEqual(['water', 'water', null]);
  });
});

describe('the drilled site becomes a landing zone (Dec 22)', () => {
  type Z = { zone?: string | null };
  const zoneOf = (w: W, id: string): string | null | undefined => (rec(w, id) as unknown as Z).zone;
  const pads = (w: W) => kinds(w, (k) => moduleOfKind(k) === 'pad');
  const covers = (q: { x: number; y: number }, s: { x: number; y: number; w: number; h: number }): boolean =>
    q.x <= s.x && q.y <= s.y && q.x + 5 >= s.x + s.w && q.y + 5 >= s.y + s.h;
  type SR = { m: { pose: { x: number; y: number; dir: Dir } }; tracks: number[]; log: { op: string }[]; lost: boolean };
  const surveyRover = (w: W, id: string): SR => (w.r as unknown as { rovers: Map<string, SR> }).rovers.get(id)!;
  /** Mayor id's parked survey rover moved to (x, y). */
  function park(w: W, id: string, x: number, y: number): void {
    surveyRover(w, id).m.pose = { x, y, dir: 0 };
    for (const k of (w.r as unknown as { parked: { ownerId: string; x: number; y: number }[] }).parked) if (k.ownerId === id) Object.assign(k, { x, y });
  }
  /** A base whose zone was never made (saved before it), and its first rocket gone. */
  function savedBefore(w: W, a: PlayerRecord, t: number): void {
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    w.flights.set(a.id, []);
    w.r.base.cargoGone(a.id, 'f1');
    noZone(w, a.id);
    delete (rec(w, a.id) as unknown as Z).zone;
  }

  it('at the base’s start: a free pad over the site; the first rocket takes it and lands by itself', () => {
    const w = setup();
    const a = mayor('a');
    const t = survey(w.r, a, 200, 2000, T0);
    const site = w.r.baseSite('a')!;
    let told = 0;
    w.r.hooks.sites = () => told++;
    expect(w.r.sites()[0].zone).toBeUndefined();
    inOrbit(w, a, 'f1', { rover: 1, solar: 2 }, t);
    expect(pads(w)).toHaveLength(1);
    // (everyone's map: the site's square gone under it)
    expect(told).toBeGreaterThan(0);
    expect(w.r.sites()[0].zone).toBe(true);
    const [pad] = pads(w);
    // (the site is a pad's size, Dec 22: just on it)
    expect(pad).toMatchObject({ x: site.x, y: site.y });
    expect(zoneOf(w, 'a')).toBe(`${pad.x},${pad.y}`);
    expect(rec(w, 'a').stock.pad ?? 0).toBe(0);
    expect(w.r.base.mine(a, t)!.cargo[0]).toMatchObject({ id: 'f1', pad: true });
    expect(w.r.base.arrived('a', 'f1', t)).toBe(true);
    w.r.tick(t + CARGO_LANDING_MS);
    expect(rec(w, 'a').landers).toEqual([{ pad: `${pad.x},${pad.y}`, cargo: true }]);
    // (once: the next rocket finds it taken, and no second is made)
    inOrbit(w, a, 'f2', { rover: 1 }, t + CARGO_LANDING_MS);
    expect(pads(w)).toHaveLength(1);
    expect(w.r.base.mine(a, t + CARGO_LANDING_MS)!.cargo[0].pad).toBeUndefined();
  });

  it('over a site of before (4x4), a pad over it', () => {
    const w = setup();
    const a = mayor('a');
    const t = survey(w.r, a, 200, 2000, T0);
    type Rep = { reports?: { site?: { w: number; h: number } }[] };
    for (const q of (w.r as unknown as { cities: Map<string, Rep> }).cities.get('a')!.reports ?? []) if (q.site) Object.assign(q.site, { w: 4, h: 4 });
    const site = w.r.baseSite('a')!;
    expect([site.w, site.h]).toEqual([4, 4]);
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    const [pad] = pads(w);
    expect(covers(pad, site)).toBe(true);
    expect(zoneOf(w, 'a')).toBe(`${pad.x},${pad.y}`);
  });

  it('a rover on it drives off to the nearest free tile, with its tracks, not crushed', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    const site = w.r.baseSite('a')!;
    park(w, 'a', site.x + 1, site.y + 1);
    const r = surveyRover(w, 'a');
    const tracks = r.tracks.length;
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    const [pad] = pads(w);
    const { x, y } = r.m.pose;
    expect(x >= pad.x && x < pad.x + 5 && y >= pad.y && y < pad.y + 5).toBe(false);
    expect(Math.max(pad.x - x, x - (pad.x + 4), pad.y - y, y - (pad.y + 4))).toBe(1); // (just beside it)
    expect(r.tracks.length).toBeGreaterThan(tracks);
    expect(r.log.at(-1)!.op).toBe('FWD');
    expect(w.r.map(t + MIN).rovers).toContainEqual(expect.objectContaining({ ownerId: 'a', x, y }));
    // (the first lander comes down on it: the rover beside it is whole, and joins the base)
    expect(w.r.base.arrived('a', 'f1', t)).toBe(true);
    w.r.tick((t += CARGO_LANDING_MS));
    expect(r.lost).toBe(false);
    expect(w.r.mine(a, t)!.joined).toBe(true);
    expect(rec(w, 'a').machines.find((m) => m.n === 1)!.m.pose).toMatchObject({ x, y });
  });

  it('a base saved before gets it on load, once; over the site, else touching it', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    const site = w.r.baseSite('a')!;
    savedBefore(w, a, t);
    // (a module on a corner of the site)
    put(w, 'a', 'battery', site.x + site.w - 1, site.y + site.h - 1, t);
    w.r.flush();
    const w2 = setup(w.file, w.world);
    expect(pads(w2)).toHaveLength(0);
    w2.r.tick((t += MIN));
    expect(pads(w2)).toHaveLength(1);
    const [pad] = pads(w2);
    expect(covers(pad, site)).toBe(false);
    const ox = Math.min(pad.x + 5, site.x + site.w) - Math.max(pad.x, site.x),
      oy = Math.min(pad.y + 5, site.y + site.h) - Math.max(pad.y, site.y);
    expect(ox >= 0 && oy >= 0 && ox + oy > 0).toBe(true);
    expect(zoneOf(w2, 'a')).toBe(`${pad.x},${pad.y}`);
    // (once: gone again, it stays gone, across a restart too; the site's square back)
    clearFootprint(w2.world, { cx: pad.x + 1, cy: pad.y + 1, w: 5, h: 5 }, () => 0);
    expect(w2.r.sites()[0].zone).toBeUndefined();
    w2.r.tick((t += MIN));
    w2.r.flush();
    const w3 = setup(w.file, w.world);
    w3.r.tick((t += MIN));
    expect(pads(w3)).toHaveLength(0);
  });

  it('a rocket launched after takes it and lands by itself; a pad over the site already is it', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    savedBefore(w, a, t);
    w.r.tick((t += MIN));
    const [zone] = pads(w);
    expect(covers(zone, w.r.baseSite('a')!)).toBe(true);
    inOrbit(w, a, 'f2', { rover: 1 }, t);
    expect(w.r.base.arrived('a', 'f2', t)).toBe(true);
    w.r.tick((t += CARGO_LANDING_MS));
    expect(rec(w, 'a').landers).toEqual([{ pad: `${zone.x},${zone.y}`, cargo: true }]);
    delete (rec(w, 'a') as unknown as Z).zone;
    w.r.tick((t += MIN));
    expect(pads(w)).toHaveLength(1);
    expect(zoneOf(w, 'a')).toBe(`${zone.x},${zone.y}`);
  });

  it('waits for its site to be drilled; with no room by it, none', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    const site = w.r.baseSite('a')!;
    savedBefore(w, a, t);
    // (no drilled site: none yet)
    const siteOf = w.r.base.marsHooks.site;
    w.r.base.marsHooks.site = () => null;
    w.r.tick((t += MIN));
    expect(pads(w)).toHaveLength(0);
    expect(zoneOf(w, 'a')).toBeUndefined();
    w.r.base.marsHooks.site = siteOf;
    w.r.tick((t += MIN));
    expect(pads(w)).toHaveLength(1);
    // (no room: crates every few tiles round the site, no 5x5 by it free)
    noZone(w, 'a');
    delete (rec(w, 'a') as unknown as Z).zone;
    const base = w.r.base as unknown as { rules: BuildOpts; builder(b: Rec): BuildPlayer };
    for (let y = site.y - 6; y < site.y + site.h + 6; y++)
      for (let x = site.x - 6; x < site.x + site.w + 6; x++)
        if ((x + y) % 4 === 0) applyBuildRules(w.world, base.builder(rec(w, 'a')), crateKind('solar'), x + 1, y + 1, base.rules);
    w.r.tick((t += MIN));
    expect(pads(w)).toHaveLength(0);
    expect(zoneOf(w, 'a')).toBeNull();
  });
});

describe('a base before the survey is complete (Dec 22)', () => {
  it('lands by the claimed site; the survey goes on; the survey rover joins once it is complete', () => {
    const w = setup();
    const a = mayor('a');
    // (the rover lands, and drills its base site only: claimed, the survey not complete)
    let at: { x: number; y: number } | null = null;
    for (let x = 200; x < 1000 && !at; x++)
      if (landable(flat, x, 2000) && groundAt(flat, x + 1, 2000) === AHEAD.clear && landingGoals(flat, x, 2000)) at = { x, y: 2000 };
    expect(w.r.land(a, at!.x, at!.y, T0)).toBeNull();
    let t = T0 + lightMs(T0) + ROVER_LANDING_MS + MIN;
    w.r.tick(t);
    expect(w.r.base.cantCargo(a, MARS_BASE.kits![0])).toBe(copy.marsBase.cant.noSite);
    expect(w.r.devDone('a', t, ['site'])).toBe(true);
    expect(w.r.surveyDone('a')).toBe(false);
    expect(w.r.baseSite('a')).toBeNull();
    const site = w.r.claimedSite('a')!;
    expect(site).not.toBeNull();
    expect(w.r.base.cantCargo(a, MARS_BASE.kits![0])).toBeNull();
    inOrbit(w, a, 'f1', MARS_BASE.kits![0], t);
    // (the site pinned: no other claimed now)
    expect(w.r.claim(a, 'elsewhere', t)).not.toBeNull();
    clearPlot(w, 'a');
    const plot = plotOf(site);
    expect(rec(w, 'a')).toMatchObject({ cx: plot.cx, cy: plot.cy });
    t = landAt(w, a, 'f1', plot.x + 40, plot.y + 40, t);
    // its own rover only: the survey rover still at work, not joined
    expect(rec(w, 'a').machines.map((m) => m.n)).toEqual([1]);
    expect(w.r.mine(a, t)!.joined).toBeUndefined();
    expect(w.r.mine(a, t)!.stage).toBe('ground');
    expect(w.r.surveyDone('a')).toBe(false);
    // its survey complete: it joins
    expect(w.r.devDone('a', (t += MIN))).toBe(true);
    expect(w.r.surveyDone('a')).toBe(true);
    expect(w.r.mine(a, t)!.joined).toBe(true);
    expect(rec(w, 'a').machines).toHaveLength(2);
    expect(w.r.baseSite('a')).toEqual(site);
  });
});

describe('the crew', () => {
  /** a powered base with a pad and a habitat, its tanks holding fuel for `fuel` crew (the second lander on the pad) */
  function crewBase(fuel: number) {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1, solar: 1 }, t);
    clearPlot(w, 'a');
    const plot = plotOf(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', plot.x + 50, plot.y + 50, t);
    let x = plot.x + 1;
    const y = plot.y + 1;
    for (let i = 0; i < 8; i++) x += put(w, 'a', 'solar', x, y, t);
    x += put(w, 'a', 'battery', x, y, t);
    x += put(w, 'a', 'battery', x, y, t);
    x += put(w, 'a', 'habitat', x, y, t);
    x += put(w, 'a', 'hydroponics', x, y, t);
    const tanks = [x];
    x += put(w, 'a', 'tank', x, y, t);
    tanks.push(x);
    x += put(w, 'a', 'tank', x, y, t);
    tanks.push(x);
    x += put(w, 'a', 'tank', x, y, t);
    w.r.base.setTank(a, tanks[0], y, 'methane', t);
    w.r.base.setTank(a, tanks[1], y, 'oxygen', t);
    w.r.base.setTank(a, tanks[2], y, 'oxygen', t);
    put(w, 'a', 'pad', plot.x + 1, plot.y + 20, t);
    w.r.base.devStock('a', { methane: 500 * fuel, oxygen: 1750 * fuel, kwh: 400, water: 400 });
    t += 20 * MIN;
    w.r.tick(t);
    return { w, a, t, plot };
  }
  /** a crew rocket of `n`, in orbit, sent down: the time it is down */
  function crewDown(w: W, a: PlayerRecord, n: number, t: number, fid = 'c1'): number {
    inOrbit(w, a, fid, {}, t, n);
    const site = siteMid(w.r.baseSite('a')!);
    return landAt(w, a, fid, site.x, site.y, t);
  }

  it('needs fuel home for everyone; lands on the pad with its supplies, and the light delay is gone', () => {
    const { w, a, t, plot } = crewBase(4);
    expect(w.r.base.cantCrew(a, 4, t)).toBeNull();
    inOrbit(w, a, 'c1', {}, t, 4);
    // (the four on the way count: no fuel for a fifth)
    expect(w.r.base.cantCrew(a, 1, t)).toBe(copy.marsBase.cant.crewFuel);
    const down = landAt(w, a, 'c1', plot.x, plot.y, t);
    const b = rec(w, 'a');
    expect(b.crew).toBe(4);
    expect(b.landers).toContainEqual({ pad: `${plot.x + 1},${plot.y + 20}` });
    expect(b.stocks.food).toBeCloseTo(crewSupplies(4, MARS_BASE.crewSupplyDays).food, 0);
    expect(w.r.base.mine(a, down)!.delay).toBe(0);
    const rover = b.machines.at(-1)!;
    expect(w.r.base.uplink(a, rover.id, 'FWD', down)).toBeNull();
    expect((b.machines.find((m) => m.id === rover.id) as unknown as { uplink: { arrives: number } }).uplink.arrives).toBe(down);
  });

  it('seats 8: fuel and room for all of them; their days of supplies into the stores; 8 fly home in one lander', () => {
    expect(MARS_BASE.crewSeats).toBe(8);
    // (the Moon's as it was)
    expect(MOON_BASE.crewSeats).toBe(LANDER_SEATS);
    expect(LANDER_SEATS).toBe(4);
    expect(MOON_BASE.crewSupplyDays).toBe(0);
    {
      const { w, a, t } = crewBase(7);
      expect(w.r.base.cantCrew(a, 7, t)).toBeNull();
      expect(w.r.base.cantCrew(a, 8, t)).toBe(copy.marsBase.cant.crewFuel);
    }
    const { w, a, t } = crewBase(8);
    expect(w.r.base.cantCrew(a, 8, t)).toBeNull();
    expect(w.r.base.cantCrew(a, 9, t)).toBe(copy.marsBase.cant.seats(8));
    expect(w.r.base.cantCrew(a, 0, t)).toBe(copy.marsBase.cant.seats(8));
    const b = rec(w, 'a');
    const before = { ...b.stocks };
    const down = crewDown(w, a, 8, t);
    expect(b.crew).toBe(8);
    expect(b.landers.filter((l) => !l.cargo)).toHaveLength(1);
    const brought = crewSupplies(8, MARS_BASE.crewSupplyDays);
    for (const k of ['water', 'oxygen', 'food'] as const) {
      expect(brought[k], k).toBeGreaterThan(0);
      expect(b.stocks[k] - before[k], k).toBeCloseTo(brought[k], 0);
    }
    expect(w.r.base.sendHome(a, 9, undefined, down)).not.toBeNull();
    expect(w.r.base.sendHome(a, 8, undefined, down)).toBeNull();
    expect(b.crew).toBe(0);
  });

  it('crew and cargo share the payload; it lands as crates, the lander a crew lander', () => {
    const { w, a, t } = crewBase(4);
    const W = MARS_BASE;
    // (all eight leave 10 t)
    expect(W.payloadT - W.crewSeats * W.seatT).toBe(10);
    // (the most solar arrays that fit beside four, and one more)
    const most = Math.floor((W.payloadT - 4 * W.seatT) / manifestTonnes({ solar: 1 }, 0, W));
    expect(w.r.base.cantCrew(a, 4, t, { solar: most + 1 })).toBe(
      copy.moonBuildings.checkManifest.tooHeavy(W.payloadT, manifestTonnes({ solar: most + 1 }, 4, W)),
    );
    expect(w.r.base.cantCrew(a, 4, t, { solar: most })).toBeNull();
    a.funds = MARS_LAUNCH_COST - 1;
    expect(w.r.base.cantCrew(a, 4, t, { solar: 1 })).toBe(copy.launchEvents.cantLaunch.thisLaunchCosts(MARS_LAUNCH_COST));
    a.funds = 1e9;
    const b = rec(w, 'a');
    const stocked = b.stock.solar ?? 0;
    inOrbit(w, a, 'c1', { solar: most }, t, 4);
    const site = siteMid(w.r.baseSite('a')!);
    landAt(w, a, 'c1', site.x, site.y, t);
    expect(b.crew).toBe(4);
    expect(b.stock.solar).toBe(stocked + most);
    expect(b.landers.filter((l) => !l.cargo)).toHaveLength(1);
  });

  it('builds by click with crew there only, using up a crate (before: a blueprint)', () => {
    const { w, a, t, plot } = crewBase(4);
    // (the solar array that came is a crate still: before crew, a click places a blueprint of it, Pick up takes it away)
    expect(w.r.base.build(a, 'moon_solar', plot.x + 31, plot.y + 31, t).ok).toBe(true);
    expect(w.r.base.mine(a, t)!.plans).toEqual([{ id: 'solar', x: plot.x + 30, y: plot.y + 30 }]);
    expect(w.r.base.build(a, 'bulldozer', plot.x + 30, plot.y + 30, t).ok).toBe(true);
    expect(w.r.base.mine(a, t)!.plans).toBeUndefined();
    expect(kinds(w, (k) => moduleOfKind(k) === 'solar')).toHaveLength(8);
    expect(w.r.base.build(a, 'wire', plot.x + 31, plot.y + 31, t)).toMatchObject({ ok: false, msg: copy.marsBase.cant.noCrew });
    const down = crewDown(w, a, 4, t);
    expect(kinds(w, (k) => crateOfKind(k) === 'solar')).toHaveLength(1);
    expect(w.r.base.build(a, 'moon_solar', plot.x + 31, plot.y + 31, down).ok).toBe(true);
    expect(kinds(w, (k) => crateOfKind(k) === 'solar')).toHaveLength(0);
    expect(w.r.base.build(a, 'moon_solar', plot.x + 35, plot.y + 31, down).ok).toBe(false);
    // (outside the plot: no)
    expect(w.r.base.build(a, 'bulldozer', plot.x + 31, plot.y + 31, down).ok).toBe(true);
    expect(w.r.base.build(a, 'moon_solar', plot.x + CHUNK + 3, plot.y + 31, down).ok).toBe(false);
  });

  it('flies four home at 3 days of a supply left, on the tanks’ fuel; sends a lander home when asked', () => {
    const { w, a, t } = crewBase(8);
    const down = crewDown(w, a, 4, t);
    const b = rec(w, 'a');
    // (three days and a bit of food left)
    const flown: number[] = [];
    w.r.base.marsHooks.flyHome = (_id, crew) => (flown.push(crew), 'h1');
    w.r.base.devStock('a', { food: 4 * 1.2 * 2.5 });
    w.r.tick(down + 20 * MIN);
    expect(b.crew).toBe(0);
    expect(flown).toEqual([4]);
    expect(b.stocks.methane).toBeCloseTo(2000, 0);
    expect(w.news.find((n) => n.msg === copy.marsBase.news.evac(4))?.at, 'at the base').toMatchObject({ world: 'mars' });
  });

  it('gives a crew flying home a flight in space, whose splashdown says they are home', () => {
    const { w, a, t } = crewBase(8);
    const down = crewDown(w, a, 4, t);
    const flown: unknown[] = [];
    w.r.base.marsHooks.flyHome = (id, crew, from, now, at) => (flown.push({ id, crew, from, ms: at - now }), 'h1');
    w.r.base.devStock('a', { food: 4 * 1.2 * 2.5 });
    w.r.tick(down + 20 * MIN);
    const b = rec(w, 'a');
    const { x, y } = b.leaving![0];
    expect(flown).toEqual([{ id: 'a', crew: 4, from: { x, y }, ms: 30 * DAY }]);
    w.r.base.marsHooks.homeward = () => [{ n: 4, at: t }];
    expect(w.r.base.mine(a)!.home).toEqual([{ n: 4, at: t }]);
  });

  it('gives crews on their way home in an older save flights of their own, once', () => {
    const { w, a, t } = crewBase(8);
    const down = crewDown(w, a, 4, t);
    const flown: unknown[] = [];
    w.r.base.marsHooks.flyHome = (id, crew, from, now, at) => (flown.push({ id, crew, from, now, at }), 'h1');
    const b = rec(w, 'a');
    b.home = [
      { n: 4, at: down + DAY },
      { n: 8, at: down + DAY, flight: 'has-one' },
    ];
    w.r.tick(down + MIN);
    w.r.tick(down + 2 * MIN);
    expect(flown).toEqual([{ id: 'a', crew: 4, from: undefined, now: expect.any(Number), at: down + DAY }]);
    expect(b.home).toBeUndefined();
  });

  it('gives a lander sent home empty its flight too, with no news of a crew', () => {
    const { w, a, t } = crewBase(3);
    const down = crewDown(w, a, 3, t);
    const flown: number[] = [];
    w.r.base.marsHooks.flyHome = (_id, crew) => (flown.push(crew), 'h1');
    const had = w.news.length;
    expect(w.r.base.sendHome(a, 0, undefined, down)).toBeNull();
    expect(flown).toEqual([0]);
    expect(rec(w, 'a').crew).toBe(3);
    expect(w.news.slice(had).some((n) => n.msg === copy.marsBase.news.leave(0))).toBe(false);
  });

  it('sends a lander home when asked, burning its fuel; not with too little', () => {
    const { w, a, t } = crewBase(3);
    const down = crewDown(w, a, 3, t);
    const b = rec(w, 'a');
    w.r.base.devStock('a', { methane: 500 * 2 });
    expect(w.r.base.sendHome(a, 3, undefined, down)).toBe(copy.marsBase.cant.crewFuel);
    const info = () => w.r.base.infos().find((q) => q.ownerId === 'a')!;
    // (where its landers stand: on pads, and bare)
    const stand = [...(info().parked ?? []), ...w.r.base.mine(a, down)!.life!.modules.filter((m) => m.id === 'lander')].map((q) => `${q.x},${q.y}`);
    expect(w.r.base.sendHome(a, 2, undefined, down)).toBeNull();
    expect(b.crew).toBe(1);
    expect(b.stocks.methane).toBeCloseTo(0, 3);
    // everyone sees it lift off from where it stood, for the way down's time backwards
    const [l] = info().leaving!;
    expect(l).toMatchObject({ up: down, crew: true });
    expect(stand).toContain(`${l.x},${l.y}`);
    expect(info().leaving).toHaveLength(1);
    (w.r.base as unknown as { now: () => number }).now = () => down + LANDER_UP_MS;
    expect(info().leaving).toBeUndefined();
  });

  describe('solar storms', () => {
    /** a flare flashed at `at`, its storm on `world` from an hour later for 6 h */
    const flare = (world: 'earth' | 'mars', at: number): FlareInfo => ({
      id: 1,
      at,
      lon: 0,
      lat: 0,
      half: 20,
      hits: [{ world, start: at + H, end: at + 7 * H }],
    });
    /** crewBase with four down, one of them growing food */
    function farm() {
      const { w, a, t } = crewBase(8);
      const down = crewDown(w, a, 4, t);
      const m = w.r.base.mine(a, down)!.life!.modules.find((q) => q.id === 'hydroponics')!;
      expect(w.r.base.setSwitch(a, m.x, m.y, true, true, 1, undefined, down)).toBeNull();
      w.news.length = 0;
      return { w, a, down };
    }
    const doses = (w: W) => (rec(w, 'a') as unknown as { dose?: number[] }).dose ?? [];
    const run = (w: W, from: number, hours: number) => {
      for (let q = 1; q <= hours * 4; q++) w.r.tick(from + q * 15 * MIN);
    };
    const title = (w: W) => w.news.filter((n) => n.playerId === 'a' && n.msg.startsWith('☀')).map((n) => n.msg);

    it('one at Mars: the crew at work take a dose, those in the habitat none; their mayor hears of it, once each', () => {
      const { w, a, down } = farm();
      w.r.base.flares = () => [flare('mars', down)];
      run(w, down, 2);
      expect(w.r.base.mine(a, down + 2 * H)!.life!.storm).toMatchObject({ outside: 0, modules: 1, landers: 0 });
      run(w, down + 2 * H, 6);
      const d = [...doses(w)].sort((p, q) => q - p);
      expect(d[0], 'half by night, whole by day').toBeGreaterThan(6 * DOSE_IN * NIGHT_DOSE - 5);
      expect(d[0]).toBeLessThanOrEqual(6 * DOSE_IN);
      expect(d.slice(1)).toEqual([0, 0, 0]);
      expect(title(w)).toEqual([copy.marsBase.events.stormIn(0, 30), copy.marsBase.events.stormFor(6)]);
    });

    it('with the solar watch probe, heard of at the flare', () => {
      const { w, down } = farm();
      w.r.base.watching = () => true;
      w.r.base.flares = () => [flare('mars', down)];
      w.r.base.flaresChanged(down);
      expect(title(w)).toEqual([copy.marsBase.events.stormIn(0, 60)]);
    });

    it('one at the Earth only: nothing', () => {
      const { w, a, down } = farm();
      w.r.base.flares = () => [flare('earth', down)];
      run(w, down, 8);
      expect(doses(w)).toEqual([]);
      expect(w.r.base.mine(a, down + 3 * H)!.life!.storm).toBeUndefined();
      expect(title(w)).toEqual([]);
    });

    it('with no crew: no news; its machines and mine go on, its ice mine with no storm switch', () => {
      const go = (storm: boolean) => {
        const { w, a, t, plot } = crewBase(4);
        put(w, 'a', 'icemine', plot.x + 1, plot.y + 8, t);
        w.r.base.watching = () => true;
        if (storm) w.r.base.flares = () => [flare('mars', t)];
        run(w, t, 3);
        return { w, a, t };
      };
      const { w, a, t } = go(true),
        calm = go(false).w;
      expect(title(w)).toEqual([]);
      expect(rec(w, 'a').stocks).toEqual(rec(calm, 'a').stocks);
      expect(rec(w, 'a').machines.map((m) => m.m.regs)).toEqual(rec(calm, 'a').machines.map((m) => m.m.regs));
      const mine = w.r.base.mine(a, t + 3 * H)!.life!.modules.find((m) => m.id === 'icemine')!;
      expect(mine.storm).toBeUndefined();
      expect(w.r.base.setSwitch(a, mine.x, mine.y, undefined, undefined, undefined, undefined, t + 3 * H, 'shelter')).not.toBeNull();
    });

    it('one over before the server started: no dose as the base catches up', () => {
      const { w, down } = farm();
      const boot = down + 9 * H;
      const all = [flare('mars', down)];
      w.r.base.flares = () => stormsFrom(all, boot);
      w.r.tick(boot);
      expect(doses(w)).toEqual([]);
      // (one still on is taken from where the base's life had got to)
      expect(stormsFrom(all, down + 3 * H)).toEqual(all);
    });
  });
});

describe('one machine kind (Dec 21)', () => {
  it('loads a base from before as rovers: robots numbered on, no name twice, their rockets’ robots rovers', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 2, solar: 1 }, t);
    clearPlot(w, 'a');
    const mid = siteMid(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', mid.x, mid.y, t);
    inOrbit(w, a, 'f2', { rover: 1 }, t);
    w.r.flush();
    // (as saved before: a rover and two robots, numbered by kind; a robot's wreck; robots on a rocket in orbit)
    const file = path.join(path.dirname(w.file), 'marsbase.json');
    const f = JSON.parse(fs.readFileSync(file, 'utf8'));
    const b = f.bases[0];
    expect(b.machines).toHaveLength(3);
    for (const [k, [kind, n]] of [
      ['rover', 1],
      ['robot', 1],
      ['robot', 2],
    ].entries())
      Object.assign(b.machines[k], { kind, n });
    b.machines[1].m.cap = 400;
    b.wrecks.push({ kind: 'robot', x: mid.x, y: mid.y + 5, dir: 1, at: t });
    expect(Object.keys(b.cargo)).toEqual(['f2']);
    b.cargo.f2.manifest = { robot: 2, rover: 1, solar: 1 };
    fs.writeFileSync(file, JSON.stringify(f));
    const w2 = setup(w.file);
    const r2 = rec(w2, 'a') as unknown as Rec & { wrecks: object[]; cargo: Record<string, { manifest: object }> };
    expect(r2.machines.map((q) => q.n)).toEqual([1, 2, 3]);
    for (const q of r2.machines) {
      expect(q).not.toHaveProperty('kind');
      expect((q.m as unknown as { cap: number }).cap).toBe(ROVER_CAP);
    }
    expect(r2.wrecks[0]).not.toHaveProperty('kind');
    expect(r2.cargo.f2.manifest).toEqual({ rover: 3, solar: 1 });
    // (each a rover with the arm, named as one)
    const names = r2.machines.map((q) => copy.marsBase.machine.rover(q.n));
    expect(new Set(names).size).toBe(3);
    for (const q of r2.machines) {
      const m = w2.r.base.machine(a, q.id, t)!;
      expect(m.ops).toContain('GRAB');
      expect(m.ops).not.toContain('DRL');
      expect(m.machine).toEqual({ id: q.id, n: q.n });
    }
    // (a new one numbered past the highest, even with one lost)
    r2.machines.splice(0, 1);
    w2.flights.set('a', [{ id: 'f2', arriveAt: t, arrived: true }]);
    (w2.r.base as unknown as { rand: () => number }).rand = () => 0.5;
    landAt(w2, a, 'f2', mid.x + 12, mid.y, t);
    expect(r2.machines.map((q) => q.n)).toEqual([2, 3, 4, 5, 6]);
  });

  it('takes a robot from an old page as a rover', () => {
    expect(cleanManifest({ robot: 2, rover: 1, solar: 1 }, MARS_BASE)).toEqual({ rover: 3, solar: 1 });
    expect(cleanManifest({ robot: 1 }, MARS_BASE)).toEqual({ rover: 1 });
    expect(cleanManifest({ robot: -1 }, MARS_BASE)).toBeNull();
  });
});

describe('supplies are goods (Dec 22)', () => {
  it('packs them by the kg, free, up to 10,000 kg of each; no hydrogen', () => {
    const w = setup();
    const a = mayor('a', MARS_LAUNCH_COST);
    const t = survey(w.r, a, 200, 2000, T0);
    expect(w.r.base.cantCargo(a, { water: 10_000, oxygen: 5_000 })).toBeNull();
    expect(w.r.base.cantCargo(a, { food: 10_001 })).toBe(copy.moonBuildings.checkManifest.landerCarriesAtMostKg(10_000, GOODS.food.name.toLowerCase()));
    expect(w.r.base.cantCargo(a, { hydrogen: 100 })).toBe(copy.moonBuildings.checkManifest.cantBePacked('hydrogen'));
    expect(w.r.base.cantCargo(a, { water: 10_000, oxygen: 10_000, food: 10_000, rover: 1 })).toBe(
      copy.moonBuildings.checkManifest.tooHeavy(MARS_BASE.payloadT, 31),
    );
    expect(cleanManifest({ water: 10_000, rover: 1 }, MARS_BASE)).toEqual({ water: 10_000, rover: 1 });
    // (they land into the stocks the base lives on)
    a.funds = 1e9;
    inOrbit(w, a, 'f1', { rover: 1, water: 3_000, food: 2_000 }, t);
    clearPlot(w, 'a');
    const mid = siteMid(w.r.baseSite('a')!);
    landAt(w, a, 'f1', mid.x, mid.y, t);
    const b = rec(w, 'a');
    expect(b.stocks.water).toBeCloseTo(3_000, 0);
    expect(b.stocks.food).toBeCloseTo(2_000, 0);
    expect(b.stock).not.toHaveProperty('water');
  });

  it('loads rockets saved by the tonne with their supplies in kg, once', () => {
    const w = setup();
    const a = mayor('a');
    const t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1, solar: 1 }, t);
    w.r.flush();
    // (as saved before: v 2, supplies in 1 t units)
    const file = path.join(path.dirname(w.file), 'marsbase.json');
    const f = JSON.parse(fs.readFileSync(file, 'utf8'));
    expect(f.v).toBe(7);
    f.v = 2;
    f.bases[0].cargo.f1.manifest = { rover: 1, solar: 1, water: 1, oxygen: 2, food: 10 };
    fs.writeFileSync(file, JSON.stringify(f));
    const w2 = setup(w.file);
    const cargo = () => (rec(w2, 'a') as unknown as { cargo: Record<string, { manifest: object }> }).cargo.f1.manifest;
    expect(cargo()).toEqual({ rover: 1, solar: 1, water: 1_000, oxygen: 2_000, food: 10_000 });
    w2.r.flush();
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).v).toBe(7);
    // (saved as kg: not again)
    const w3 = setup(w.file);
    expect((rec(w3, 'a') as unknown as { cargo: Record<string, { manifest: object }> }).cargo.f1.manifest).toEqual({
      rover: 1,
      solar: 1,
      water: 1_000,
      oxygen: 2_000,
      food: 10_000,
    });
  });
});

describe('rovers in each other’s way (Dec 22)', () => {
  type Survey = { id: string; lost: boolean; parked?: boolean; m: { pose: { x: number; y: number; dir: Dir }; regs: Record<string, number> } };
  const surveyRover = (w: W, id: string): Survey => (w.r as unknown as { rovers: Map<string, Survey> }).rovers.get(id)!;
  /** Mayor p's rover lands near (x0, 2000) and drills its base site only: claimed, the survey still going on. */
  function siteOnly(w: W, p: PlayerRecord, x0: number, t: number): number {
    let at: { x: number; y: number } | null = null;
    for (let x = x0; x < x0 + 800 && !at; x++)
      if (landable(flat, x, 2000) && groundAt(flat, x + 1, 2000) === AHEAD.clear && landingGoals(flat, x, 2000)) at = { x, y: 2000 };
    expect(w.r.land(p, at!.x, at!.y, t)).toBeNull();
    t += lightMs(t) + ROVER_LANDING_MS + MIN;
    w.r.tick(t);
    expect(w.r.devDone(p.id, t, ['site'])).toBe(true);
    return t;
  }
  function putSurvey(w: W, id: string, x: number, y: number, dir: Dir): Survey {
    const r = surveyRover(w, id);
    r.m.pose = { x, y, dir };
    Object.assign(r.m.regs, { X: x, Y: y, H: dir, P: 600 });
    return r;
  }
  /** a's base (its first cargo, one rover, on the bare ground) with its survey rover still at work */
  function withSurvey() {
    const w = setup();
    const a = mayor('a');
    let t = siteOnly(w, a, 200, T0);
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    clearPlot(w, 'a');
    const plot = plotOf(w.r.claimedSite('a')!);
    t = landAt(w, a, 'f1', plot.x + 40, plot.y + 40, t);
    expect(surveyRover(w, 'a').parked).toBeUndefined();
    return { w, a, t, plot, base: rec(w, 'a').machines[0] };
  }
  const run = (w: W, t: number): number => {
    t += lightMs(t) + 10 * MIN;
    w.r.tick(t);
    return t;
  };

  it('a survey rover and a base rover stop safely at each other, and LOOK sees each other as a rock', () => {
    const { w, a, plot, base, ...o } = withSurvey();
    let t = o.t;
    const x = plot.x + 5,
      y = plot.y + 55;
    place(w, 'a', base.id, x, y, 1);
    const s = putSurvey(w, 'a', x + 1, y, 3);
    // the base rover drives east into the survey rover
    expect(w.r.base.uplink(a, base.id, 'LOOK\nFWD', t)).toBeNull();
    t = run(w, t);
    expect(base.m.pose).toMatchObject({ x, y });
    expect(base.m.regs.L).toBe(AHEAD.rock);
    expect(w.r.base.machine(a, base.id, t)!.last).toMatchObject({ op: 'FWD', why: 'rock' });
    // the survey rover drives west into the base rover
    expect(w.r.uplink(a, 'LOOK\nFWD', t)).toBeNull();
    t = run(w, t);
    expect(s.m.pose).toMatchObject({ x: x + 1, y });
    expect(s.m.regs.L).toBe(AHEAD.rock);
    expect(w.r.mine(a, t)!.last).toMatchObject({ op: 'FWD', why: 'rock' });
    // with nothing in its way, it drives on
    putSurvey(w, 'a', x + 3, y, 1);
    expect(w.r.base.uplink(a, base.id, 'FWD', t)).toBeNull();
    t = run(w, t);
    expect(base.m.pose).toMatchObject({ x: x + 1, y });
  });

  it('base rovers of two cities, and a wreck, are in each other’s way', () => {
    const w = setup();
    const a = mayor('a'),
      b = mayor('b');
    let t = survey(w.r, a, 200, 2000, T0);
    t = survey(w.r, b, 600, 2000, t);
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    inOrbit(w, b, 'g1', { rover: 1 }, t);
    clearPlot(w, 'a');
    clearPlot(w, 'b');
    const pa = plotOf(w.r.baseSite('a')!),
      pb = plotOf(w.r.baseSite('b')!);
    t = landAt(w, a, 'f1', pa.x + 40, pa.y + 40, t);
    t = landAt(w, b, 'g1', pb.x + 40, pb.y + 40, t);
    const ra = rec(w, 'a').machines.find((m) => m.n === 2)!,
      rb = rec(w, 'b').machines.find((m) => m.n === 2)!;
    const x = pa.x + 5,
      y = pa.y + 55;
    place(w, 'a', ra.id, x, y, 1);
    place(w, 'b', rb.id, x + 1, y, 3);
    expect(w.r.base.uplink(a, ra.id, 'FWD', t)).toBeNull();
    expect(w.r.base.uplink(b, rb.id, 'LOOK\nFWD', t)).toBeNull();
    t = run(w, t);
    expect(ra.m.pose).toMatchObject({ x, y });
    expect(rb.m.pose).toMatchObject({ x: x + 1, y });
    expect(rb.m.regs.L).toBe(AHEAD.rock);
    // a survey rover's wreck too
    (w.r as unknown as { wrecks: { x: number; y: number }[] }).wrecks.push({
      ...{ ownerId: 'b', cityName: 'b', color: '#fff', dir: 1, at: t, seen: t },
      x,
      y: y + 1,
    });
    place(w, 'a', ra.id, x, y, 2);
    expect(w.r.base.uplink(a, ra.id, 'FWD', t)).toBeNull();
    t = run(w, t);
    expect(ra.m.pose).toMatchObject({ x, y });
  });
});

describe('a lander crushes the rovers it comes down on (Dec 22)', () => {
  const wrecksOf = (w: W, id: string): { x: number; y: number }[] => (rec(w, id) as unknown as { wrecks: { x: number; y: number }[] }).wrecks;
  const name = (n: number): string => copy.marsBase.machine.rover(n);

  it('on the bare ground: any city’s base rover a wreck, its crate back as cargo; its mayor told; also when it crashes', () => {
    for (const roll of [0.5, 0.01]) {
      const w = setup();
      const a = mayor('a'),
        b = mayor('b');
      let t = survey(w.r, a, 200, 2000, T0);
      t = survey(w.r, b, 600, 2000, t);
      inOrbit(w, a, 'f1', { rover: 2, solar: 1 }, t);
      inOrbit(w, b, 'g1', { rover: 1 }, t);
      clearPlot(w, 'a');
      clearPlot(w, 'b');
      const pa = plotOf(w.r.baseSite('a')!),
        pb = plotOf(w.r.baseSite('b')!);
      t = landAt(w, a, 'f1', pa.x + 40, pa.y + 40, t);
      t = landAt(w, b, 'g1', pb.x + 40, pb.y + 40, t);
      const mine = rec(w, 'a').machines,
        [r1, r2] = mine.filter((m) => m.n > 1),
        rb = rec(w, 'b').machines.find((m) => m.n === 2)!;
      // (a crate in r1's arm)
      (r1 as { carry?: string }).carry = 'solar';
      const stock = rec(w, 'a').stock.solar ?? 0;
      const x = pa.x + 10,
        y = pa.y + 10;
      place(w, 'a', r1.id, x + 1, y + 1, 1);
      place(w, 'b', rb.id, x + 2, y, 1);
      place(w, 'a', r2.id, x + 3, y, 1); // (beside it: whole)
      (w.r.base as unknown as { rand: () => number }).rand = () => roll;
      inOrbit(w, a, 'f2', { rover: 1 }, t);
      const before = w.news.length;
      t = landAt(w, a, 'f2', x, y, t);
      expect(rec(w, 'a').machines.map((m) => m.id)).not.toContain(r1.id);
      expect(rec(w, 'a').machines.map((m) => m.id)).toContain(r2.id);
      expect(rec(w, 'b').machines.map((m) => m.id)).not.toContain(rb.id);
      expect(wrecksOf(w, 'a')).toContainEqual(expect.objectContaining({ x: x + 1, y: y + 1 }));
      expect(wrecksOf(w, 'b')).toContainEqual(expect.objectContaining({ x: x + 2, y }));
      expect(rec(w, 'a').stock.solar).toBe(stock + 1);
      const news = w.news.slice(before);
      expect(news).toContainEqual(expect.objectContaining({ playerId: 'a', kind: 'error', msg: copy.marsBase.news.crushed(name(r1.n)) }));
      expect(news).toContainEqual(expect.objectContaining({ playerId: 'b', kind: 'error', msg: copy.marsBase.news.crushed(name(rb.n)) }));
      expect(news.some((n) => n.msg === copy.marsBase.news.crushed(name(r2.n)))).toBe(false);
      // (the wreck is in the way after)
      expect(w.r.base.machineAt(x + 1, y + 1)).toBe(true);
      if (roll === 0.5) {
        // (Pick up clears a wreck of its own mayor's, not another city's)
        w.r.base.build(a, 'bulldozer', x + 2, y, t);
        expect(wrecksOf(w, 'b')).toContainEqual(expect.objectContaining({ x: x + 2, y }));
        expect(w.r.base.build(a, 'bulldozer', x + 1, y + 1, t).ok).toBe(true);
        expect(wrecksOf(w, 'a')).not.toContainEqual(expect.objectContaining({ x: x + 1, y: y + 1 }));
        expect(w.r.base.machineAt(x + 1, y + 1)).toBe(false);
      }
    }
  });

  it('on a pad: what stands under the lander, not on the pad’s edge', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 2 }, t);
    clearPlot(w, 'a');
    const plot = plotOf(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', plot.x + 50, plot.y + 50, t);
    put(w, 'a', 'pad', plot.x + 1, plot.y + 20, t);
    const [r1, r2] = rec(w, 'a').machines.filter((m) => m.n > 1);
    place(w, 'a', r1.id, plot.x + 4, plot.y + 23, 1); // (the pad's middle 3x3: x+2..x+4)
    place(w, 'a', r2.id, plot.x + 5, plot.y + 23, 1); // (its edge)
    inOrbit(w, a, 'f2', { rover: 1 }, t);
    t = landAt(w, a, 'f2', plot.x + 3, plot.y + 22, t);
    expect(rec(w, 'a').landers).toContainEqual({ pad: `${plot.x + 1},${plot.y + 20}`, cargo: true });
    const ids = rec(w, 'a').machines.map((m) => m.id);
    expect(ids).not.toContain(r1.id);
    expect(ids).toContain(r2.id);
    expect(wrecksOf(w, 'a')).toContainEqual(expect.objectContaining({ x: plot.x + 4, y: plot.y + 23 }));
    expect(w.news).toContainEqual(expect.objectContaining({ playerId: 'a', msg: copy.marsBase.news.crushed(name(r1.n)) }));
  });

  it('a survey rover at work is lost (the next goes on with its survey); another city’s parked one a wreck', () => {
    const w = setup();
    const a = mayor('a'),
      b = mayor('b');
    // (b's survey done, parked; a's still going on)
    let t = survey(w.r, b, 600, 2000, T0);
    let at: { x: number; y: number } | null = null;
    for (let x = 200; x < 1000 && !at; x++)
      if (landable(flat, x, 2000) && groundAt(flat, x + 1, 2000) === AHEAD.clear && landingGoals(flat, x, 2000)) at = { x, y: 2000 };
    expect(w.r.land(a, at!.x, at!.y, t)).toBeNull();
    t += lightMs(t) + ROVER_LANDING_MS + MIN;
    w.r.tick(t);
    expect(w.r.devDone('a', t, ['site'])).toBe(true);
    inOrbit(w, a, 'f1', { rover: 1 }, t);
    noZone(w, 'a');
    clearPlot(w, 'a');
    const plot = plotOf(w.r.claimedSite('a')!);
    type S = { m: { pose: { x: number; y: number; dir: Dir } } };
    const rovers = (w.r as unknown as { rovers: Map<string, S>; parked: { ownerId: string; x: number; y: number }[] }).rovers;
    const parked = (w.r as unknown as { parked: { ownerId: string; x: number; y: number; dir: Dir }[] }).parked;
    const x = plot.x + 20,
      y = plot.y + 20;
    rovers.get('a')!.m.pose = { x: x + 1, y: y + 2, dir: 1 };
    // (b's parked rover there, as if it had driven in)
    rovers.get('b')!.m.pose = { x: x + 2, y: y + 1, dir: 1 };
    parked[parked.findIndex((q) => q.ownerId === 'b')]!.x = x + 2;
    parked[parked.findIndex((q) => q.ownerId === 'b')]!.y = y + 1;
    const before = w.news.length;
    t = landAt(w, a, 'f1', x, y, t);
    expect(w.r.mine(a, t)).toMatchObject({ stage: 'lost', last: { op: 'LOST', why: 'crushed' } });
    expect(w.r.hasRover('a')).toBe(false);
    expect(w.r.surveyDone('a')).toBe(false);
    expect(w.r.mine(b, t)).toMatchObject({ stage: 'lost' });
    expect(w.r.surveyDone('b')).toBe(true);
    const map = w.r.map(t);
    expect(map.wrecks).toEqual(expect.arrayContaining([expect.objectContaining({ x: x + 1, y: y + 2 }), expect.objectContaining({ x: x + 2, y: y + 1 })]));
    expect(map.rovers.some((q) => q.ownerId === 'b' && q.parked)).toBe(false);
    const news = w.news.slice(before);
    for (const id of ['a', 'b']) expect(news.filter((n) => n.playerId === id && n.msg === copy.marsRover.news.crushed)).toHaveLength(1);
    // (told once, not again as lost)
    w.r.tick(t + MIN);
    expect(w.news.some((n) => n.msg === copy.marsRover.news.lost)).toBe(false);
    // (the base has no survey rover to join)
    expect(rec(w, 'a').machines.map((m) => m.n)).toEqual([1]);
    // a's next rover goes on with the survey
    const old = (w.r as unknown as { rovers: Map<string, { goals: unknown; id: string }> }).rovers.get('a')!;
    w.r.hooks.flight = () => ({ arriveAt: 0, arrived: true });
    expect(w.r.land(a, at!.x + 3, at!.y, t + MIN)).toBeNull();
    expect((w.r as unknown as { rovers: Map<string, { id: string }> }).rovers.get('a')!.id).toBe(old.id);
  });
});

describe('the store (Dec 22)', () => {
  it('flies as cargo; set up, it holds nothing till picked; in a save from before (v 4) it held food; not taken up while the others can’t hold what it holds', () => {
    const w = setup();
    const a = mayor('a');
    let t = survey(w.r, a, 200, 2000, T0);
    inOrbit(w, a, 'f1', { rover: 1, store: 2 }, t);
    clearPlot(w, 'a');
    const plot = plotOf(w.r.baseSite('a')!);
    t = landAt(w, a, 'f1', plot.x + 50, plot.y + 50, t);
    expect(kinds(w, (k) => crateOfKind(k) === 'store')).toHaveLength(2);
    const y = plot.y + 1,
      x = plot.x + 1;
    put(w, 'a', 'store', x, y, t);
    put(w, 'a', 'store', x + 2, y, t);
    const caps = (q: W) => q.r.base.mine(a, t)!.life!.caps.food;
    expect(caps(w)).toBe(0);
    expect(w.r.base.setTank(a, x, y, 'water', t), 'a store, not a tank').not.toBeNull();
    w.r.flush();
    const file = path.join(path.dirname(w.file), 'marsbase.json');
    const f = JSON.parse(fs.readFileSync(file, 'utf8'));
    f.v = 4;
    fs.writeFileSync(file, JSON.stringify(f));
    const w2 = setup(w.file, w.world);
    const kg = MARS_BASE.storeKg.food!;
    expect(caps(w2)).toBe(2 * kg);
    // full, it can't be taken up; with room in the other, it's back in the cargo
    w2.r.base.devStock('a', { food: 2 * kg });
    const takeUp = (internals(w2) as unknown as { takeUp(b: Rec, x: number, y: number, now: number): { ok: boolean; msg?: string } }).takeUp.bind(
      internals(w2),
    );
    const had = rec(w2, 'a').stock.store ?? 0;
    expect(takeUp(rec(w2, 'a'), x + 1, y + 1, t)).toMatchObject({ ok: false, msg: copy.moonEvents.moonBases.noRoomFor(['food']) });
    expect(rec(w2, 'a').stock.store ?? 0).toBe(had);
    expect(rec(w2, 'a').stocks.food).toBe(2 * kg);
    w2.r.base.devStock('a', { food: kg });
    expect(takeUp(rec(w2, 'a'), x + 1, y + 1, t).ok).toBe(true);
    expect(rec(w2, 'a').stock.store).toBe(had + 1);
    expect(rec(w2, 'a').stocks.food).toBeCloseTo(kg);
    expect(kinds(w2, (k) => canisterOfKind(k) !== null)).toHaveLength(0);
  });
});
