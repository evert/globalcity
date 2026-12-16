// A Moon base's hydroponics and its water (lunarlife.ts), as the server keeps it and sends it: the bay's state, what it
// uses, when it stops, and no water taken for the time before the base's stocks were last saved.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, LIFE_STEP_MS, PWRBIT, moduleTool, nextSunChange, tileToLonLat, type LifeStocks } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';

const DAY = 86_400_000;
const T = (dx: number, dy: number): [number, number] => [3 * CHUNK + dx, CHUNK + dy];
const { lat, lon } = tileToLonLat(3.5 * CHUNK, 1.5 * CHUNK, 512, 256);
const T0 = (() => {
  let c = nextSunChange(lat, lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(lat, lon, c.at);
  return c.at + DAY;
})();

function setup(stocks: Partial<LifeStocks>) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'hydrowater-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', funds: 50_000_000, chunks: ['0,0'] } as unknown as PlayerRecord;
  const rec = {
    id: 'b1',
    ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: 3, cy: 1, missions: [], crew: 6 },
    stock: { habitat: 1, hydroponics: 1, solar: 3 },
    stocks: { water: 0, oxygen: 90, hydrogen: 0, food: 500, he3: 0, ...stocks },
    landers: [{ pad: null, n: 1 }],
    lifeAt: T0,
  };
  fs.writeFileSync(file, JSON.stringify([rec]));
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 0, dirty: false } as unknown as Players;
  let now = T0;
  const mb = new MoonBases(file, { world, players }, { world: new World(512, 256) });
  mb.launches = { hasDone: () => true } as unknown as Launches;
  mb.hooks = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: () => {} };
  (mb as unknown as { now: () => number }).now = () => now;
  const build = (id: 'habitat' | 'hydroponics' | 'solar', at: [number, number]) => expect(mb.build(p, moduleTool(id), ...at, now).ok).toBe(true);
  build('habitat', T(3, 3));
  build('solar', T(3, 6));
  build('solar', T(5, 6));
  build('solar', T(7, 6));
  build('hydroponics', T(6, 4));
  const life = () => mb.mine(p, now)!.life!;
  const bay = () => life().modules.find((m) => m.id === 'hydroponics')!;
  const go = (ms: number) => {
    now += ms;
    mb.tick(now);
  };
  return { mb, p, life, bay, go, staff: () => mb.setSwitch(p, bay().x, bay().y, undefined, undefined, 3, undefined, now) };
}

describe('a hydroponics bay’s water on the server', () => {
  it('says what it uses and when it stops, then that it’s dry; no water before it was running', () => {
    const { life, bay, go, staff } = setup({ water: 60 });
    expect(bay()).toMatchObject({ state: 'unstaffed' });
    go(DAY);
    expect(life().stocks.water).toBeCloseTo(60 - 3, 6);
    expect(staff()).toBeNull();
    expect(life().stocks.water, 'nothing taken for the time before').toBeCloseTo(57, 6);
    expect(bay()).toMatchObject({ state: 'running', workers: 3, water: 15 });
    expect(life().rates.water).toBeCloseTo(-18 / 24, 9);
    const at = life().toDry!;
    expect((at - T0 - DAY) / DAY).toBeCloseTo(51 / 18, 1);
    go(at - T0 - DAY - LIFE_STEP_MS);
    expect(bay().state).toBe('running');
    go(2 * LIFE_STEP_MS);
    expect(bay()).toMatchObject({ state: 'dry', workers: 3 });
    expect(bay().water).toBeUndefined();
    expect(life()).toMatchObject({ toDry: null, free: 3, power: { load: 5 } });
    expect(life().runsOut?.resource).toBe('water');
  });
});
