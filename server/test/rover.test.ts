// The rover and the ice (rover.ts, moonbases.ts): a base can't pack or place an ice mine until its rover has found ice.
// The rover garage, placed with power and given a driver, sends its rover out by day; every stretch it drives it may
// find ice (the dice injected here, to force a find or hold it off), and by ICE_SURE_MS it has. Then it drives on,
// surveying, for as long as it has a driver and power, its saved state no bigger however long. Bases from before the
// rovers that have an ice mine have found their ice.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CHUNK,
  ICE_LOCK,
  DEPOSITS_MAX,
  ICE_KG_DAY,
  ICE_SURE_MS,
  RICH_BONUS,
  ROVER_CYCLE_MS,
  SAMPLES,
  SURVEY_LOG_MAX,
  ROVER_MARGIN,
  ROVER_STRETCH_MS,
  moduleTool,
  nextSunChange,
  tileToLonLat,
  lunarSurface,
  PWRBIT,
  type Manifest,
} from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import { tickFlights } from './support/flights.ts';

const CX = 3,
  CY = 1;
const T = (dx: number, dy: number): [number, number] => [CX * CHUNK + dx, CY * CHUNK + dy];
const { lat, lon } = tileToLonLat(CX * CHUNK + CHUNK / 2, CY * CHUNK + CHUNK / 2, 512, 256);
const sunrise = (() => {
  let c = nextSunChange(lat, lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(lat, lon, c.at);
  return c.at;
})();
/** a lunar morning, on the step grid: a day of sun ahead */
const DAY_T = sunrise + 86_400_000;
const NIGHT_T = nextSunChange(lat, lon, sunrise).at + 3 * 86_400_000;
const H = 3_600_000;

/** A landed base of two crew with `stock` waiting, at `t`; `rand` the dice; `extra`: more of its save. */
function setup(stock: Manifest, t: number, rand: () => number = Math.random, extra: object = {}) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'rover-')), 'moonbases.json');
  const p = {
    id: 'p1',
    name: 'Mayor',
    cityName: 'Testville',
    color: '#f00',
    funds: 50_000_000,
    stats: { funds: 50_000_000 },
    chunks: ['0,0'],
  } as unknown as PlayerRecord;
  fs.writeFileSync(
    file,
    JSON.stringify([
      {
        id: 'b1',
        ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: CX, cy: CY, missions: [], stock, crew: 2 },
        stocks: { water: 400, oxygen: 300, hydrogen: 0, food: 500, he3: 0 },
        landers: [{ pad: null, n: 1 }],
        lifeAt: t,
        launches: 1,
        ...extra,
      },
    ]),
  );
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 1e15, dirty: false } as unknown as Players;
  const mb = new MoonBases(file, { world, players }, { world: new World(512, 256), players: { ownerOf: () => null } as unknown as Players }, rand);
  mb.launches = { hasDone: () => true, landed: () => false } as unknown as Launches;
  tickFlights(mb);
  const toasts: string[] = [];
  const big: string[] = [];
  let changed = 0,
    science = 0;
  mb.hooks = {
    changed: () => void changed++,
    changedFor: () => {},
    toast: (x) => {
      toasts.push(x.msg);
      if (x.big) big.push(x.msg);
    },
    science: (_id, n) => void (science += n),
  };
  const build = (id: Parameters<typeof moduleTool>[0], at: [number, number], now = t) => mb.build(p, moduleTool(id), ...at, now);
  const mine = (now = t) => mb.mine(p, now)!;
  const garage = (now = t) => mine(now).life!.modules.find((m) => m.id === 'garage')!;
  const drive = (now = t) => mb.setSwitch(p, garage(now).x, garage(now).y, undefined, undefined, 1, undefined, now);
  return { mb, p, file, build, mine, garage, drive, toasts, big, players, changes: () => changed, science: () => science };
}
/** A free landing pad on the plot (40..43 x 40..43): a lander needs one to fly to the base. */
function padUp(s: Pick<ReturnType<typeof setup>, 'mb' | 'p' | 'build'>): void {
  expect(s.mb.devCargo(s.p, { pad: 1 })).toBe(true);
  expect(s.build('pad', T(41, 41)).ok, 'the pad').toBe(true);
}
/** A habitat, two solar arrays and the garage, all touching (habitat 9..11 x 9..11, solar 12..15 x 9..10, garage
 *  16..18 x 9..10). */
function base(t: number, rand?: () => number) {
  const s = setup({ habitat: 1, solar: 2, garage: 1 }, t, rand);
  for (const [id, at] of [
    ['habitat', T(10, 10)],
    ['solar', T(13, 10)],
    ['solar', T(15, 10)],
    ['garage', T(17, 10)],
  ] as const)
    expect(s.build(id, at).ok, id).toBe(true);
  return s;
}

describe('the ice mine waits for ice', () => {
  it('the times', () => {
    expect(lunarSurface(lat, lon, DAY_T).sunUp).toBe(true);
    expect(lunarSurface(lat, lon, DAY_T + 13 * H).sunUp).toBe(true);
    expect(lunarSurface(lat, lon, NIGHT_T).sunUp).toBe(false);
  });

  it('can’t be packed, nor placed, until the base has found ice', () => {
    const s = setup({ habitat: 1 }, DAY_T);
    const { mb, p, mine, build } = s;
    padUp(s);
    expect(mine().ice).toBeUndefined();
    expect(mb.launch(p, { icemine: 1 }, 0, DAY_T)).toBe(ICE_LOCK);
    expect(mb.launch(p, { solar: 1 }, 0, DAY_T), 'the rest flies').toBeNull();
    // (one at the base somehow: it stays in the cargo)
    expect(mb.devCargo(p, { icemine: 1 })).toBe(true);
    (mb as unknown as { bases: Map<string, { ice?: unknown }> }).bases.get('b1')!.ice = undefined;
    const r = build('icemine', T(30, 30));
    expect(r).toMatchObject({ ok: false, msg: ICE_LOCK });
  });

  it('a base from before the rovers with an ice mine, placed, landed or on its way, has found its ice', () => {
    expect(setup({ icemine: 1 }, DAY_T).mine().ice, 'landed').toEqual({ at: 0 });
    const flying = setup({}, DAY_T, Math.random, { missions: [{ manifest: { icemine: 1 }, crew: 0, launchAt: DAY_T, landAt: DAY_T + H, n: 2 }] });
    expect(flying.mine().ice, 'on its way').toEqual({ at: 0 });
    const { p, mb } = flying;
    padUp(flying);
    expect(mb.launch(p, { icemine: 1 }, 0, DAY_T), 'more can be packed').toBeNull();
    expect(setup({ habitat: 1 }, DAY_T).mine().ice, 'none').toBeUndefined();
  });
});

describe('the rover', () => {
  it('drives out only from a garage with power and a driver, and only by day unless switched', () => {
    const { mb, mine, drive, garage } = base(DAY_T, () => 0.999);
    expect(garage().state, 'no driver').toBe('unstaffed');
    expect(mine().rover).toMatchObject({ out: false, driven: 0, x: T(16, 9)[0], y: T(16, 9)[1] });
    mb.tick(DAY_T + H);
    expect(mine(DAY_T + H).rover!.driven, 'parked without its driver').toBe(0);
    expect(drive(DAY_T + H)).toBeNull();
    expect(garage(DAY_T + H).state).toBe('running');
    expect(mine(DAY_T + H).rover).toMatchObject({ out: true, at: DAY_T + H });
    mb.tick(DAY_T + 3 * H);
    expect(mine(DAY_T + 3 * H).rover!.driven).toBe(2 * H);
    expect(mine(DAY_T + 3 * H).ice, 'not yet: the dice say no').toBeUndefined();
  });

  it('a garage with no power doesn’t send its rover out', () => {
    const s = setup({ habitat: 1, solar: 1, garage: 1 }, DAY_T, () => 0);
    expect(s.build('habitat', T(10, 10)).ok).toBe(true);
    expect(s.build('solar', T(13, 10)).ok).toBe(true);
    expect(s.build('garage', T(30, 30)).msg, 'apart from the power').toMatch(/Not powered yet/);
    expect(s.drive()).toBeNull();
    expect(s.garage().state).toBe('dark');
    s.mb.tick(DAY_T + 2 * H);
    expect(s.mine(DAY_T + 2 * H).rover).toMatchObject({ out: false, driven: 0 });
    expect(s.mine(DAY_T + 2 * H).ice).toBeUndefined();
  });

  it('parks at night, unless its garage is switched to run at night', () => {
    const { mb, p, mine, drive, garage } = base(NIGHT_T, () => 0.999);
    // (on the sun alone, the habitat houses no one at night: the crew lives in the lander, and gets no work)
    expect(drive()).toMatch(/^No one can work/);
    expect(garage().state).not.toBe('running');
    mb.tick(NIGHT_T + H);
    expect(mine(NIGHT_T + H).rover!.driven).toBe(0);
    // (on the fuel cells: none here, so it has no power at night anyway)
    expect(mb.setSwitch(p, garage().x, garage().y, undefined, true, undefined, undefined, NIGHT_T + H)).toBeNull();
    expect(mine(NIGHT_T + H).rover!.out).toBe(false);
  });

  it('a forced find: ice on its way, the ice mine unlocked, the news, and the rover drives on', () => {
    const { mb, p, mine, drive, toasts, changes, build } = base(DAY_T, () => 0);
    drive();
    const seen = changes();
    mb.tick(DAY_T + ROVER_STRETCH_MS);
    const b = mine(DAY_T + ROVER_STRETCH_MS);
    expect(b.ice).toMatchObject({ at: DAY_T + ROVER_STRETCH_MS, driven: ROVER_STRETCH_MS });
    expect(b.rover).toMatchObject({ out: true, driven: ROVER_STRETCH_MS });
    // on the plot, inside its margin, not under a module
    const { x, y } = b.ice as { x: number; y: number };
    expect(x - CX * CHUNK).toBeGreaterThanOrEqual(ROVER_MARGIN);
    expect(y - CY * CHUNK).toBeLessThan(CHUNK - ROVER_MARGIN);
    for (const m of b.life!.modules) {
      const inside = x >= m.x && y >= m.y && x < m.x + (m.id === 'habitat' ? 3 : m.id === 'garage' ? 3 : 2) && y < m.y + (m.id === 'habitat' ? 3 : 2);
      expect(inside, `under the ${m.id}`).toBe(false);
    }
    expect(toasts.join('\n')).toMatch(/Your rover found ice! The ice mine is unlocked/);
    expect(changes(), 'everyone sees the find').toBeGreaterThan(seen);
    expect(mb.list().bases[0].ice).toEqual(b.ice);
    padUp({ mb, p, build: (id, at) => build(id, at, DAY_T + ROVER_STRETCH_MS) });
    expect(mb.launch(p, { icemine: 1 }, 0, DAY_T + ROVER_STRETCH_MS), 'it can be packed now').toBeNull();
    // and it drives on, surveying; the find stays where it was
    mb.tick(DAY_T + 5 * H);
    expect(mine(DAY_T + 5 * H).rover).toMatchObject({ out: true, driven: 5 * H });
    expect(mine(DAY_T + 5 * H).ice).toEqual(b.ice);
  });

  it('always finds ice by ICE_SURE_MS of driving; the driving is saved', () => {
    const { mb, mine, drive, file } = base(DAY_T, () => 0.9999);
    drive();
    mb.tick(DAY_T + ICE_SURE_MS - ROVER_STRETCH_MS);
    expect(mine(DAY_T + ICE_SURE_MS - ROVER_STRETCH_MS).ice).toBeUndefined();
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'))[0];
    expect(saved.rover).toMatchObject({ driven: ICE_SURE_MS - ROVER_STRETCH_MS, out: true });
    mb.tick(DAY_T + ICE_SURE_MS);
    expect(mine(DAY_T + ICE_SURE_MS).ice).toMatchObject({ at: DAY_T + ICE_SURE_MS });
    expect(JSON.parse(fs.readFileSync(file, 'utf8'))[0].ice).toBeTruthy();
  });

  it('the public list shows the rover to everyone; no garage, no rover', () => {
    const { mb, drive } = base(DAY_T, () => 0.5);
    drive();
    expect(mb.list().bases[0].rover).toMatchObject({ x: T(16, 9)[0], y: T(16, 9)[1], out: true, at: DAY_T });
    expect(mb.list().bases[0].ice).toBeUndefined();
    expect(setup({}, DAY_T).mb.list().bases[0].rover).toBeUndefined();
  });
});

describe('after the ice', () => {
  /** A base whose rover found ice in its first stretch, its driver at work. */
  function found(t: number) {
    const s = base(t, () => 0);
    s.drive();
    s.mb.tick(t + ROVER_STRETCH_MS);
    expect(s.mine(t + ROVER_STRETCH_MS).ice).toBeTruthy();
    return s;
  }

  it('parks without its driver, and sets out again with one', () => {
    const { mb, p, mine, garage, drive } = found(DAY_T);
    const t1 = DAY_T + H;
    mb.tick(t1);
    expect(mb.setSwitch(p, garage(t1).x, garage(t1).y, undefined, undefined, 0, undefined, t1)).toBeNull();
    expect(mine(t1).rover).toMatchObject({ out: false, driven: H });
    mb.tick(t1 + 2 * H);
    expect(mine(t1 + 2 * H).rover!.driven, 'parked').toBe(H);
    expect(drive(t1 + 2 * H)).toBeNull();
    expect(mine(t1 + 2 * H).rover!.out).toBe(true);
    mb.tick(t1 + 3 * H);
    expect(mine(t1 + 3 * H).rover!.driven).toBe(2 * H);
  });

  it('parks at night, and drives again at sunrise', () => {
    const sunset = nextSunChange(lat, lon, DAY_T).at;
    const t0 = sunset - 2 * H;
    const { mb, mine, garage, drive } = found(t0);
    mb.tick(sunset + H);
    const night = mine(sunset + H).rover!;
    expect(night.out).toBe(false);
    expect(night.driven).toBeLessThanOrEqual(2 * H + ROVER_STRETCH_MS);
    expect(night.driven).toBeGreaterThanOrEqual(2 * H - ROVER_STRETCH_MS);
    // (the habitat on the sun alone: by night its crew lives in the lander, and the driver's work is freed)
    expect(garage(sunset + H).workers).toBe(0);
    const dawn = nextSunChange(lat, lon, sunset + H).at;
    expect(drive(dawn)).toBeNull();
    mb.tick(dawn + 2 * H);
    const day = mine(dawn + 2 * H).rover!;
    expect(day.out, 'out again by day').toBe(true);
    expect(day.driven - night.driven).toBeGreaterThanOrEqual(2 * H - ROVER_STRETCH_MS);
  });

  it('drives on for months: its saved state stays small, its driving time below the cycle', () => {
    const { mb, mine, file } = found(DAY_T);
    const size = () => fs.readFileSync(file, 'utf8').length;
    // (a base that has the power to drive day and night: its driving pushed on as if it had driven for a year)
    const rec = (mb as unknown as { bases: Map<string, { rover: { driven: number } }> }).bases.get('b1')!;
    rec.rover.driven = ROVER_CYCLE_MS - H / 2;
    mb.tick(DAY_T + 2 * H);
    const r = mine(DAY_T + 2 * H).rover!;
    expect(r.driven, 'came round').toBeLessThan(ROVER_CYCLE_MS);
    expect(r.driven).toBe(2 * H - ROVER_STRETCH_MS - H / 2);
    expect(r.out).toBe(true);
    const before = size();
    for (let d = 1; d <= 20; d++) mb.tick(DAY_T + 2 * H + d * 30 * 60_000);
    expect(size(), 'nothing piles up in the save').toBeLessThanOrEqual(before + 16);
    expect(Object.keys(JSON.parse(fs.readFileSync(file, 'utf8'))[0].rover).sort()).toEqual(['driven', 'out', 'seed']);
  });
});

describe('what it finds after the ice', () => {
  /** A base whose rover found ice in its first stretch; then the dice from `q`, and `dflt` once it's empty. */
  function scripted(dflt: number) {
    const q: number[] = [];
    const s = base(DAY_T, () => (q.length ? q.shift()! : dflt));
    q.push(0); // (the ice, first stretch)
    s.drive();
    s.mb.tick(DAY_T + ROVER_STRETCH_MS);
    expect(s.mine(DAY_T + ROVER_STRETCH_MS).ice).toBeTruthy();
    return { ...s, q };
  }
  const T2 = DAY_T + 2 * ROVER_STRETCH_MS;

  it('a rock sample: science to the world’s research, credited to the mayor, with the news', () => {
    const { mb, mine, q, science, toasts, big } = scripted(0.999);
    // a find, no rich patch, the rarest sample
    q.push(0, 0.9, 0.99);
    mb.tick(T2);
    const sv = mine(T2).survey!;
    const meteorite = SAMPLES.find((k) => k.name === 'a meteorite fragment')!;
    expect(sv).toMatchObject({ samples: 1, science: meteorite.science, deposits: [] });
    expect(sv.log).toEqual([{ kind: 'sample', what: meteorite.name, science: meteorite.science, at: T2 }]);
    expect(science()).toBe(meteorite.science);
    expect(toasts.at(-1)).toBe('🪨 Your rover found a meteorite fragment: +2,000 science. A rare find!');
    expect(big.at(-1), 'rare: bigger news').toBe(toasts.at(-1));
    // the next stretch nothing (the dice say no); then an anorthosite, small news
    q.push(0.999, 0, 0.9, 0);
    mb.tick(T2 + 2 * ROVER_STRETCH_MS);
    const after = mine(T2 + 2 * ROVER_STRETCH_MS).survey!;
    expect(after.samples).toBe(2);
    expect(after.log[0]).toMatchObject({ what: 'anorthosite', science: 250 });
    expect(toasts.at(-1)).toBe('🪨 Your rover found anorthosite: +250 science');
    expect(big.at(-1)).not.toBe(toasts.at(-1));
    expect(mb.list().bases[0].survey?.samples, 'everyone sees it').toBe(2);
  });

  it('a lab researcher’s science, a third of it: the odds times the samples', () => {
    const all = SAMPLES.reduce((t, k) => t + k.weight, 0);
    const avg = SAMPLES.reduce((t, k) => t + (k.science * k.weight) / all, 0);
    // (a find every 12 stretches, six stretches an hour)
    const hourly = (6 / 12) * avg;
    expect(hourly / 720).toBeGreaterThan(0.25);
    expect(hourly / 720).toBeLessThan(0.4);
  });

  it('an ice-rich patch: marked, the news, and an ice mine beside it digs more', () => {
    const { mb, p, mine, q, toasts, build } = scripted(0.999);
    q.push(0, 0, 0.1); // a find, a rich patch, of ice
    mb.tick(T2);
    const b = mine(T2);
    const d = b.survey!.deposits[0];
    expect(d).toMatchObject({ kind: 'ice', at: T2 });
    expect(b.survey!.log[0]).toMatchObject({ kind: 'ice', what: 'an ice-rich patch' });
    expect(toasts.at(-1)).toBe('🧊 Your rover found an ice-rich patch: an ice mine on it or beside it digs 50% faster');
    expect(mb.list().bases[0].survey?.deposits, 'on everyone’s map').toEqual([d]);
    // an ice mine (3x3) placed touching it: the footprint's corner by the patch
    expect(mb.devCargo(p, { icemine: 1 })).toBe(true);
    let placed = false;
    for (const [ox, oy] of [
      [1, 1],
      [-3, -3],
      [1, -3],
      [-3, 1],
      [0, 0],
      [-2, -2],
    ])
      if (!placed && build('icemine', [d.x + ox + 1, d.y + oy + 1], T2).ok) placed = true;
    expect(placed, 'an ice mine beside the patch').toBe(true);
    const m = mine(T2).life!.modules.find((x) => x.id === 'icemine')!;
    expect(m.rich).toBe(true);
    expect(Math.max(Math.abs(m.x + 1 - d.x), Math.abs(m.y + 1 - d.y)), 'on or beside it').toBeLessThanOrEqual(2);
    expect(RICH_BONUS * ICE_KG_DAY).toBe(50);
  });

  it('a helium 3-rich patch only once Helium 3 mining is known: till then it’s rock', () => {
    const { mb, mine, q, players } = scripted(0.999);
    (players as unknown as { science: number }).science = 0;
    q.push(0, 0, 0.9, 0); // a find, a rich patch, of helium 3: not known, so a sample (anorthosite)
    mb.tick(T2);
    expect(mine(T2).survey).toMatchObject({ samples: 1, deposits: [] });
    (players as unknown as { science: number }).science = 1e15;
    q.push(0, 0, 0.9);
    mb.tick(T2 + ROVER_STRETCH_MS);
    expect(mine(T2 + ROVER_STRETCH_MS).survey!.deposits.map((d) => d.kind)).toEqual(['he3']);
  });

  it('the caps hold however long it drives: rich patches, the log; samples only a running total', () => {
    // the dice: a find, a rich patch, of ice then of helium 3, and a sample's (a find mostly; after the patches, out
    // of step: some stretches nothing)
    const { mb, mine, file, q } = scripted(0);
    for (let k = 0; k < 400; k++) q.push(0, 0, k % 2 ? 0.9 : 0.1, 0.5);
    let size = 0;
    for (let h = 1; h <= 12; h++) {
      mb.tick(DAY_T + h * H);
      const sv = mine(DAY_T + h * H).survey!;
      expect(sv.deposits.length).toBeLessThanOrEqual(DEPOSITS_MAX);
      expect(sv.log.length).toBeLessThanOrEqual(SURVEY_LOG_MAX);
      if (h === 6) size = fs.readFileSync(file, 'utf8').length;
    }
    const sv = mine(DAY_T + 12 * H).survey!;
    expect(sv.deposits.length).toBe(DEPOSITS_MAX);
    expect(sv.deposits.filter((d) => d.kind === 'ice').length, 'half of each kind').toBe(DEPOSITS_MAX / 2);
    // (no two of a kind side by side)
    for (const a of sv.deposits)
      for (const b of sv.deposits) if (a !== b && a.kind === b.kind) expect(Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y))).toBeGreaterThan(4);
    expect(sv.samples).toBeGreaterThan(10);
    expect(sv.log.every((f) => f.kind === 'sample')).toBe(true);
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'))[0].survey;
    expect(Object.keys(saved).sort()).toEqual(['deposits', 'log', 'samples', 'science']);
    expect(fs.readFileSync(file, 'utf8').length, 'the save doesn’t grow with the finds').toBeLessThanOrEqual(size + 64);
  });
});
