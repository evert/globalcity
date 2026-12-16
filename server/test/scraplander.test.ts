// Scrapping a parked lander (moonbases.ts scrapLander): its pad is free again and the base gets a storage tank. It
// takes crew at the base, and none living in it that the other landers can't seat; helium 3 stays.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, PWRBIT, moduleTool, nextSunChange, tileToLonLat, type Manifest } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import { tickFlights } from './support/flights.ts';

const CX = 3,
  CY = 1;
const T = (dx: number, dy: number): [number, number] => [CX * CHUNK + dx, CY * CHUNK + dy];
/** a lunar day there, three days in */
const DAY_T = (() => {
  const { lat, lon } = tileToLonLat(CX * CHUNK + CHUNK / 2, CY * CHUNK + CHUNK / 2, 512, 256);
  let c = nextSunChange(lat, lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(lat, lon, c.at);
  return c.at + 3 * 86_400_000;
})();

/** A base of `crew` with a pad at 20,20 and a lander on it, and `bare` more on the bare ground. */
function setup(crew: number, stock: Manifest = {}, bare = 0) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'scrap-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', funds: 50_000_000, stats: {}, chunks: ['0,0'] } as unknown as PlayerRecord;
  const [px, py] = T(20, 20);
  const landers = [{ pad: `${px},${py}`, n: 1 }, ...Array.from({ length: bare }, (_, i) => ({ pad: null, n: i + 2 }))];
  const base = { id: 'b1', ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: CX, cy: CY, missions: [] };
  const stocks = { water: 400, oxygen: 300, hydrogen: 0, food: 500, he3: 2 };
  fs.writeFileSync(file, JSON.stringify([{ ...base, stock: { pad: 1, ...stock }, crew, stocks, landers, lifeAt: DAY_T }]));
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 1e12, dirty: false } as unknown as Players;
  const mb = new MoonBases(file, { world, players }, { world: new World(512, 256) });
  mb.launches = { hasDone: () => true } as unknown as Launches;
  tickFlights(mb);
  mb.hooks = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: () => {} };
  const build = (id: Parameters<typeof moduleTool>[0], at: [number, number]) => mb.build(p, moduleTool(id), ...at, DAY_T);
  expect(build('pad', T(21, 21)).ok).toBe(true);
  const mine = () => mb.mine(p, DAY_T)!;
  const pad = mine().life!.modules.find((m) => m.id === 'pad')!;
  expect(pad, 'the lander is on the pad').toMatchObject({ lander: 'parked' });
  return { mb, p, build, mine, pad, scrap: () => mb.scrapLander(p, pad.x, pad.y, DAY_T) };
}
/** With a habitat in the sun, so no one lives in the lander. */
function housed(crew: number) {
  const s = setup(crew, { habitat: 1, solar: 2 });
  for (const [id, at] of [
    ['habitat', T(3, 3)],
    ['solar', T(3, 6)],
    ['solar', T(5, 6)],
  ] as const)
    expect(s.build(id, at).ok).toBe(true);
  expect(s.mine().life!.inLander).toBe(0);
  return s;
}

describe('scrapping a lander', () => {
  it('frees its pad for a storage tank, and the next lander can fly', () => {
    const { mb, p, mine, scrap, build } = housed(4);
    expect(mb.cantLaunch(p)).toMatch(/Every landing pad is taken/);
    expect(scrap()).toBeNull();
    expect(mine().life).toMatchObject({ landers: 0, padsFree: 1, crew: 4 });
    expect(mine().life!.stocks.he3, 'helium 3 stays').toBe(2);
    expect(mine().stock).toEqual({ tank: 1 });
    expect(mine().homeward, 'nothing flies').toEqual([]);
    expect(mb.cantLaunch(p)).toBeNull();
    expect(build('tank', T(30, 30)).ok).toBe(true);
    expect(scrap(), 'only once').toBe('Your base has no lander parked');
  });

  it('needs crew at the base', () => {
    const { mine, scrap } = setup(0);
    expect(scrap()).toBe('Scrapping a lander takes crew at the base');
    expect(mine().life!.landers).toBe(1);
  });

  it('not one the crew has to live in', () => {
    const { mine, scrap } = setup(4);
    expect(scrap()).toBe('4 crew live in landers. Make room in a habitat with power first');
    expect(mine().life!.landers).toBe(1);
    expect(mine().stock.tank).toBeUndefined();
    // (with another to live in, it can go)
    const two = setup(4, {}, 1);
    expect(two.scrap()).toBeNull();
    expect(two.mine().life).toMatchObject({ landers: 1, inLander: 4 });
  });

  it('only a lander', () => {
    const { mb, p, mine } = housed(4);
    const hab = mine().life!.modules.find((m) => m.id === 'habitat')!;
    expect(mb.scrapLander(p, hab.x, hab.y, DAY_T)).toBe('That isn’t a lander');
    expect(mb.scrapLander(p, 0, 0, DAY_T)).toBe('No lander of your base there');
    expect(mine().life!.landers).toBe(1);
  });
});
