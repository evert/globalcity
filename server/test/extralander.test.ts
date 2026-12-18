// An extra lander (moonbases.ts parkLander): packed as cargo on a launch, then put on a free landing pad, where it's
// parked like one that flew in.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, PWRBIT, copy, moduleTool, nextSunChange, onPad, tileToLonLat, type Manifest } from '@globalcity/shared';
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

/** A base of `crew` with a lander on the pad at 20,20, a free pad at 30,20, and `cargo` waiting. */
function setup(cargo: Manifest, crew = 0, more: object = {}) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'extra-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', funds: 50_000_000, stats: {}, chunks: ['0,0'] } as unknown as PlayerRecord;
  const base = { id: 'b1', ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: CX, cy: CY, missions: [] };
  const stocks = { water: 400, oxygen: 300, hydrogen: 0, food: 500, he3: 0 };
  const landers = [{ pad: T(20, 20).join(','), n: 1 }];
  fs.writeFileSync(file, JSON.stringify([{ ...base, stock: { pad: 2, ...cargo }, crew, stocks, landers, lifeAt: DAY_T, ...more }]));
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 1e12, dirty: false } as unknown as Players;
  const mb = new MoonBases(file, { world, players }, { world: new World(512, 256) });
  mb.launches = { hasDone: () => true } as unknown as Launches;
  tickFlights(mb);
  mb.hooks = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: () => {} };
  const build = (id: Parameters<typeof moduleTool>[0], at: [number, number]) => mb.build(p, moduleTool(id), ...at, DAY_T);
  expect(build('pad', T(21, 21)).ok).toBe(true);
  expect(build('pad', T(31, 21)).ok).toBe(true);
  return { mb, p, build, mine: () => mb.mine(p, DAY_T)! };
}

describe('an extra lander', () => {
  it('goes on a free pad, clicked anywhere, in its middle', () => {
    for (const at of [T(30, 20), T(33, 23), T(31, 22)]) {
      const { build, mine } = setup({ lander: 1 });
      expect(mine().life).toMatchObject({ landers: 1, padsFree: 1 });
      expect(build('lander', at)).toMatchObject({ ok: true, cost: 0 });
      expect(mine().life).toMatchObject({ landers: 2, padsFree: 0 });
      expect(mine().stock.lander).toBeUndefined();
      const [x, y] = T(30, 20);
      expect(mine().parked).toContainEqual(onPad({ x, y }));
    }
  });

  it('nowhere else, and only from the cargo', () => {
    const { build, mine } = setup({ lander: 1 });
    expect(build('lander', T(40, 40))).toMatchObject({ ok: false, msg: copy.buildRules.applyBuildRules.landerGoesOnPad });
    expect(build('lander', T(21, 21))).toMatchObject({ ok: false, msg: copy.moonEvents.moonBases.theresLanderOnThisPad });
    expect(mine().stock.lander).toBe(1);
    expect(build('lander', T(31, 21)).ok).toBe(true);
    expect(build('lander', T(31, 21))).toMatchObject({ ok: false, msg: 'No extra lander at the base. Send one on a launch' });
  });

  it('then flies home or is scrapped like any other', () => {
    const { mb, p, build, mine } = setup({ lander: 1, habitat: 1, solar: 2 }, 4);
    expect(build('habitat', T(3, 3)).ok && build('solar', T(3, 6)).ok && build('solar', T(5, 6)).ok).toBe(true);
    const [x, y] = T(30, 20);
    expect(build('lander', [x, y]).ok).toBe(true);
    expect(mb.sendHome(p, 2, { x, y }, DAY_T)).toBeNull();
    expect(mine()).toMatchObject({ crew: 2, life: { landers: 1, padsFree: 1 } });
    expect(mine().homeward).toHaveLength(1);
  });

  it('takes a stranded crew home at once', () => {
    const { build, mine } = setup({ lander: 1 }, 3, {
      landers: [],
      stocks: { water: 0, oxygen: 0, hydrogen: 0, food: 0, he3: 0 },
      emergency: { resource: 'oxygen', since: DAY_T, until: DAY_T + 48 * 3_600_000 },
    });
    expect(mine().crew).toBe(3);
    expect(build('lander', T(31, 21)).ok).toBe(true);
    expect(mine()).toMatchObject({ crew: 0, stranded: null });
    expect(mine().homeward).toHaveLength(1);
  });
});
