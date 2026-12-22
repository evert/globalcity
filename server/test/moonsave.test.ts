// The Moon's bases, pinned (docs/base-engine.md: the Moon must not change). A save as the live server keeps it, legacy
// fields and all, is loaded, built on, lived in for a few days, switched, set, sent home and scrapped; what the pages
// are told (list, mine) and what is saved (moonbases.json, every key) are snapshotted at each step. A refactor that
// shares the base code with Mars must leave every snapshot as it was.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, PWRBIT, moduleTool, nextSunChange, tileToLonLat, type ToolId } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import { tickFlights } from './support/flights.ts';

const CX = 3,
  CY = 1;
const T = (dx: number, dy: number): [number, number] => [CX * CHUNK + dx, CY * CHUNK + dy];
/** a lunar morning there */
const DAY_T = (() => {
  const { lat, lon } = tileToLonLat(CX * CHUNK + CHUNK / 2, CY * CHUNK + CHUNK / 2, 512, 256);
  let c = nextSunChange(lat, lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(lat, lon, c.at);
  return c.at + 3_600_000;
})();
const H = 3_600_000;

/** A seeded die (mulberry32). */
function seeded(seed: number): () => number {
  let a = seed;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Random ids (flights) as their order of first sight, numbers to 9 digits, so a snapshot holds still. */
function stable(v: unknown): unknown {
  const ids = new Map<string, string>();
  const walk = (x: unknown): unknown => {
    if (typeof x === 'string' && /^[0-9a-f]{8}-[0-9a-f]{4}-/.test(x)) {
      if (!ids.has(x)) ids.set(x, `uuid-${ids.size + 1}`);
      return ids.get(x);
    }
    if (typeof x === 'number' && Number.isFinite(x) && !Number.isInteger(x)) return Number(x.toPrecision(9));
    if (Array.isArray(x)) return x.map(walk);
    if (x && typeof x === 'object') return Object.fromEntries(Object.entries(x).map(([k, y]) => [k, walk(y)]));
    return x;
  };
  return walk(v);
}

/** Every key path in `v` (arrays as []), sorted: the save's shape. */
function keys(v: unknown, at = ''): string[] {
  if (Array.isArray(v)) return [...new Set(v.flatMap((x) => keys(x, `${at}[]`)))].sort();
  if (v && typeof v === 'object') return [...new Set(Object.entries(v).flatMap(([k, x]) => [`${at}.${k}`, ...keys(x, `${at}.${k}`)]))].sort();
  return [];
}

describe('a Moon save, pinned', () => {
  it('loads, builds, lives, switches, sends home and scraps as it always has', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'moonsave-'));
    const file = path.join(dir, 'moonbases.json');
    const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', funds: 50_000_000, stats: {}, chunks: ['0,0'] } as unknown as PlayerRecord;
    const q = { id: 'p2', name: 'Other', cityName: 'Elsewhere', color: '#0f0', funds: 50_000_000, stats: {}, chunks: ['1,0'] } as unknown as PlayerRecord;
    // (as an older server saved them: missions kept with the base, no helium 3 stock, a control centre in the stock, a
    // lander on the bare ground; a monument; a first lander waiting in lunar orbit)
    fs.writeFileSync(
      file,
      JSON.stringify([
        {
          id: 'b1',
          ownerId: p.id,
          cityName: 'Testville',
          mayor: 'Mayor',
          color: '#f00',
          cx: CX,
          cy: CY,
          stock: { habitat: 2, solar: 5, fuelcell: 1, hydroponics: 1, tank: 1, pad: 2, lab: 1, cable: 20, control: 1, garage: 1, lander: 1 },
          crew: 6,
          stocks: { water: 900, oxygen: 400, hydrogen: 30, food: 800 },
          landers: [{ pad: null, n: 1 }],
          lifeAt: DAY_T,
          launches: 2,
          missions: [{ manifest: { solar: 1, water: 1 }, crew: 0, launchAt: DAY_T - H, landAt: DAY_T + 30 * H, n: 2 }],
          switches: {},
          emergency: null,
          lost: 0,
        },
        {
          id: 'b2',
          ownerId: null,
          cityName: 'Gone',
          mayor: 'Old',
          color: '#00f',
          cx: CX + 1,
          cy: CY,
          stock: {},
          crew: 0,
          stocks: {},
          lifeAt: DAY_T,
          launches: 1,
        },
        {
          id: 'b3',
          ownerId: q.id,
          cityName: 'Elsewhere',
          mayor: 'Other',
          color: '#0f0',
          cx: null,
          cy: null,
          stock: {},
          launches: 1,
          lifeAt: DAY_T,
          missions: [{ manifest: { habitat: 1 }, crew: 2, launchAt: DAY_T - 100 * H, landAt: DAY_T - 10 * H, n: 1, arrived: true }],
        },
      ]),
    );
    const earth = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT, W: 1024 } as unknown as World;
    const players = { players: new Map([[p.id, p]]), science: 1e15, dirty: false } as unknown as Players;
    const moon = { world: new World(512, 256) };
    const toasts: string[] = [];
    const open = () => {
      const mb = new MoonBases(file, { world: earth, players }, moon, seeded(7));
      mb.launches = { hasDone: () => true, landed: () => false } as unknown as Launches;
      tickFlights(mb);
      mb.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => toasts.push(`${t.playerId}:${t.kind}`), science: () => {} };
      return mb;
    };
    let mb = open();
    const shots: Record<string, unknown> = {};
    const shot = (name: string, now: number) => {
      const saved = JSON.parse(fs.readFileSync(file, 'utf8')) as unknown;
      shots[name] = stable({ list: mb.list(), mine: mb.mine(p, now), saved, keys: keys(saved), toasts: [...toasts] });
    };
    shot('loaded', DAY_T);

    const build = (tool: ToolId, at: [number, number], now = DAY_T) => mb.build(p, tool, ...at, now);
    const results = [
      build(moduleTool('habitat'), T(10, 10)),
      build(moduleTool('habitat'), T(10, 13)),
      build(moduleTool('solar'), T(13, 10)),
      build(moduleTool('solar'), T(15, 10)),
      build(moduleTool('solar'), T(17, 10)),
      build(moduleTool('fuelcell'), T(13, 12)),
      build(moduleTool('hydroponics'), T(17, 13)),
      build(moduleTool('tank'), T(19, 10)),
      build(moduleTool('pad'), T(31, 21)),
      build(moduleTool('pad'), T(41, 21)),
      build(moduleTool('lab'), T(30, 30)),
      build(moduleTool('garage'), T(8, 20)),
      build(moduleTool('lander'), T(31, 21)),
      ...[30, 31, 32].map((y) => build('wire', T(28, y))),
      build(moduleTool('solar'), T(25, 30)),
    ].map((r) => (r.ok ? true : r.msg));
    // (a new tank holds nothing till picked, Dec 22: water, as one did before)
    results.push(mb.setTank(p, ...T(18, 9), 'water', DAY_T) ?? true);
    shot('built', DAY_T);

    const sets = [
      mb.setSwitch(p, ...T(12, 11), undefined, undefined, 1, 'auto', DAY_T + 1000),
      mb.setSwitch(p, ...T(16, 12), undefined, undefined, 2, undefined, DAY_T + 1000),
      mb.setSwitch(p, ...T(29, 29), undefined, true, 1, undefined, DAY_T + 1000),
      mb.setTank(p, ...T(18, 9), 'oxygen', DAY_T + 2000),
    ];
    shot('set', DAY_T + 2000);

    // two days on, an hour at a time: the lander on its way lands
    for (let h = 1; h <= 48; h++) mb.tick(DAY_T + h * H);
    shot('two days', DAY_T + 48 * H);

    // a restart: the same
    mb = open();
    shot('restarted', DAY_T + 48 * H);

    const now = DAY_T + 49 * H;
    const home = mb.sendHome(p, 2, undefined, now);
    shot('sent home', now);
    const bare = mb.mine(p, now)!.life!.modules.find((m) => m.id === 'lander')!;
    const scrap = mb.scrapLander(p, bare.x, bare.y, now + 1000);
    shot('scrapped', now + 1000);
    const picked = [build('bulldozer', T(25, 30), now + 2000), build('bulldozer', T(28, 31), now + 2000)].map((r) => (r.ok ? true : r.msg));
    shot('picked up', now + 2000);
    for (let h = 1; h <= 24 * 20; h += 6) mb.tick(now + h * H);
    shot('three weeks', now + 24 * 20 * H);
    expect(stable({ results, sets, home, scrap, picked, shots })).toMatchSnapshot();
  });
});
