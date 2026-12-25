// When a Moon base last got supplies (moonbases.ts suppliedAt): a lander that brings food, water, oxygen or hydrogen
// sets it, one with only modules doesn't; bases from before it was kept take theirs from resupplied.json, once.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, moduleTool, nextSunChange, tileToLonLat, PWRBIT, type Manifest, homeward } from '@globalcity/shared';
import { MoonBases, RESUPPLIED_FILE } from '../src/moonbases.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import { tickFlights } from './support/flights.ts';

const CX = 3,
  CY = 1;
const T = (dx: number, dy: number): [number, number] => [CX * CHUNK + dx, CY * CHUNK + dy];
const { lat, lon } = tileToLonLat(CX * CHUNK + CHUNK / 2, CY * CHUNK + CHUNK / 2, 512, 256);
const DAY_T = (() => {
  let c = nextSunChange(lat, lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(lat, lon, c.at);
  return c.at + 86_400_000;
})();

/** A landed base of four with a lander parked and a free pad; `backfill` as resupplied.json beside its save. */
function setup(backfill?: Record<string, number>, more: object = {}) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'resupplied-'));
  const file = path.join(dir, 'moonbases.json');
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
        ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: CX, cy: CY, stock: { pad: 1 }, crew: 4 },
        stocks: { water: 400, oxygen: 300, hydrogen: 0, food: 500, he3: 0 },
        landers: [{ pad: null, n: 1 }],
        lifeAt: DAY_T,
        launches: 1,
        ...more,
      },
    ]),
  );
  if (backfill) fs.writeFileSync(path.join(dir, RESUPPLIED_FILE), JSON.stringify(backfill));
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 1e15, dirty: false } as unknown as Players;
  const load = () => {
    const mb = new MoonBases(file, { world, players }, { world: new World(512, 256) }, () => 0.5);
    mb.launches = { hasDone: () => true, landed: () => false } as unknown as Launches;
    tickFlights(mb);
    mb.hooks = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: () => {} };
    return mb;
  };
  const mb = load();
  expect(mb.build(p, moduleTool('pad'), ...T(41, 41), DAY_T).ok).toBe(true);
  const supplied = (m = mb) => m.list().bases[0].suppliedAt;
  /** launch `cargo` and tick till it has landed: when it did */
  const land = (cargo: Manifest): number => {
    expect(mb.launch(p, cargo, 0, DAY_T)).toBeNull();
    const f = mb.flights.all().find((x) => x.kind === 'lander' && !homeward(x))!;
    mb.tick(f.arriveAt + 1000);
    expect(mb.flights.all().filter((x) => x.kind === 'lander')).toHaveLength(0);
    return f.arriveAt + 1000;
  };
  return { mb, supplied, land, load };
}

describe('a Moon base’s last supplies', () => {
  it('a lander with water sets them', () => {
    const s = setup();
    expect(s.supplied()).toBeUndefined();
    const at = s.land({ water: 1, solar: 1 });
    expect(s.supplied()).toBe(at);
    expect(s.supplied(s.load()), 'kept in the save').toBe(at);
  });

  it('one with modules only doesn’t', () => {
    const s = setup(undefined, { suppliedAt: 123 });
    s.land({ solar: 1 });
    expect(s.supplied()).toBe(123);
  });

  it('from resupplied.json by the base’s name, only where none is kept', () => {
    expect(setup({ Testville: 456 }).supplied()).toBe(456);
    expect(setup({ Elsewhere: 456 }).supplied()).toBeUndefined();
    expect(setup({ Testville: 456 }, { suppliedAt: 789 }).supplied()).toBe(789);
  });
});
