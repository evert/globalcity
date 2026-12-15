// The rover and the ice (rover.ts, moonbases.ts): a base can't pack or place an ice mine until its rover has found ice.
// The rover garage, placed with power and given a driver, sends its rover out by day; every stretch it drives it may
// find ice (the dice injected here, to force a find or hold it off), and by ROVER_MAX_MS it has. Bases from before the
// rovers that have an ice mine have found their ice.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CHUNK,
  ICE_LOCK,
  ROVER_MARGIN,
  ROVER_MAX_MS,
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
  const toasts: string[] = [];
  let changed = 0;
  mb.hooks = { changed: () => void changed++, changedFor: () => {}, toast: (x) => void toasts.push(x.msg), science: () => {} };
  const build = (id: Parameters<typeof moduleTool>[0], at: [number, number], now = t) => mb.build(p, moduleTool(id), ...at, now);
  const mine = (now = t) => mb.mine(p, now)!;
  const garage = (now = t) => mine(now).life!.modules.find((m) => m.id === 'garage')!;
  const drive = (now = t) => mb.setSwitch(p, garage(now).x, garage(now).y, undefined, undefined, 1, undefined, now);
  return { mb, p, file, build, mine, garage, drive, toasts, changes: () => changed };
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
    const { mb, p, mine, build } = setup({ habitat: 1 }, DAY_T);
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
    expect(drive()).toBeNull();
    expect(garage().state).not.toBe('running');
    mb.tick(NIGHT_T + H);
    expect(mine(NIGHT_T + H).rover!.driven).toBe(0);
    // (on the fuel cells: none here, so it has no power at night anyway)
    expect(mb.setSwitch(p, garage().x, garage().y, undefined, true, undefined, undefined, NIGHT_T + H)).toBeNull();
    expect(mine(NIGHT_T + H).rover!.out).toBe(false);
  });

  it('a forced find: ice on its way, the ice mine unlocked, the news, the rover home', () => {
    const { mb, p, mine, drive, toasts, changes } = base(DAY_T, () => 0);
    drive();
    const seen = changes();
    mb.tick(DAY_T + ROVER_STRETCH_MS);
    const b = mine(DAY_T + ROVER_STRETCH_MS);
    expect(b.ice).toMatchObject({ at: DAY_T + ROVER_STRETCH_MS });
    expect(b.rover).toMatchObject({ out: false, driven: ROVER_STRETCH_MS });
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
    expect(mb.launch(p, { icemine: 1 }, 0, DAY_T + ROVER_STRETCH_MS), 'it can be packed now').toBeNull();
    // and it drives no more
    mb.tick(DAY_T + 2 * H);
    expect(mine(DAY_T + 2 * H).rover!.driven).toBe(ROVER_STRETCH_MS);
  });

  it('always finds ice by ROVER_MAX_MS of driving; the driving is saved', () => {
    const { mb, mine, drive, file } = base(DAY_T, () => 0.9999);
    drive();
    mb.tick(DAY_T + ROVER_MAX_MS - ROVER_STRETCH_MS);
    expect(mine(DAY_T + ROVER_MAX_MS - ROVER_STRETCH_MS).ice).toBeUndefined();
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'))[0];
    expect(saved.rover).toMatchObject({ driven: ROVER_MAX_MS - ROVER_STRETCH_MS, out: true });
    mb.tick(DAY_T + ROVER_MAX_MS);
    expect(mine(DAY_T + ROVER_MAX_MS).ice).toMatchObject({ at: DAY_T + ROVER_MAX_MS });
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
