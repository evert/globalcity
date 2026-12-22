// Storage tanks on a Moon base (lunar.ts MODULES.tank, lunarlife.ts lifeCaps, moonbases.ts setTank): each holds water,
// oxygen or hydrogen, as its mayor picks; a new one nothing till then (Dec 22; a save's from before, water). Switching
// one, or taking it up, vents what the base's other stores can't hold of what it held.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, PWRBIT, TANK_KG, moduleTool, nextSunChange, tileToLonLat, type LifeStocks, type Manifest, type TankHolds } from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';

const CX = 3,
  CY = 1;
const T = (dx: number, dy: number): [number, number] => [CX * CHUNK + dx, CY * CHUNK + dy];
const { lat, lon } = tileToLonLat(CX * CHUNK + CHUNK / 2, CY * CHUNK + CHUNK / 2, 512, 256);
/** well inside a lunar day there, on the step grid */
const DAY_T = (() => {
  let c = nextSunChange(lat, lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(lat, lon, c.at);
  return c.at + 3 * 86_400_000;
})();

/** A base of 4 with a lander parked, `stock` waiting to be placed and `stocks` in store, at DAY_T. */
function setup(stock: Manifest, stocks: Partial<LifeStocks>) {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'moontanks-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', funds: 50_000_000, chunks: ['0,0'] } as unknown as PlayerRecord;
  fs.writeFileSync(
    file,
    JSON.stringify([
      {
        id: 'b1',
        ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: CX, cy: CY, missions: [], stock, crew: 4 },
        stocks: { water: 0, oxygen: 0, hydrogen: 0, food: 500, he3: 0, ...stocks },
        landers: [{ pad: null, n: 1 }],
        lifeAt: DAY_T,
      },
    ]),
  );
  const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 0, dirty: false } as unknown as Players;
  const moon = { world: new World(512, 256) };
  const mb = new MoonBases(file, { world, players }, moon);
  mb.launches = { hasDone: () => true } as unknown as Launches;
  const toasts: string[] = [];
  mb.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => toasts.push(t.msg), science: () => {} };
  const build = (id: Parameters<typeof moduleTool>[0] | 'bulldozer', at: [number, number]) =>
    mb.build(p, id === 'bulldozer' ? 'bulldozer' : moduleTool(id), ...at, DAY_T);
  const life = () => mb.mine(p, DAY_T)!.life!;
  const tank = () => life().modules.find((m) => m.id === 'tank')!;
  const setTank = (holds: TankHolds) => mb.setTank(p, tank().x, tank().y, holds, DAY_T);
  // a habitat (500 kg of water, 100 of oxygen) with its arrays, touching; the tank beside them
  expect(build('habitat', T(3, 3)).ok).toBe(true);
  expect(build('solar', T(3, 6)).ok).toBe(true);
  expect(build('tank', T(6, 3)).ok).toBe(true);
  return { mb, p, build, life, tank, setTank, toasts, file, world, players, moon };
}

describe('storage tanks', () => {
  it('are placed from what landed, hold nothing till picked, then add to its store; one not placed adds nothing', () => {
    const { life, tank, mb, setTank, toasts } = setup({ habitat: 1, solar: 1, tank: 2 }, {});
    expect(mb.mine({ id: 'p1' } as PlayerRecord, DAY_T)!.stock).toEqual({ tank: 1 });
    expect(tank()).toMatchObject({ id: 'tank', workers: 0 });
    expect(tank().holds, 'nothing picked yet').toBeUndefined();
    expect(life().caps).toMatchObject({ water: 500, hydrogen: 0 });
    expect(life().caps.oxygen).toBeCloseTo(100, 9);
    expect(setTank('water')).toBeNull();
    expect(toasts, 'nothing to vent').toEqual([]);
    expect(tank().holds).toBe('water');
    expect(life().modules.find((m) => m.id === 'habitat')!.holds, 'only a tank has contents').toBeUndefined();
    expect(life().caps).toMatchObject({ water: 500 + TANK_KG.water, hydrogen: 0 });
    expect(life().caps.oxygen).toBeCloseTo(100, 9);
    expect(life().power.load, 'it draws nothing').toBe(5);
  });

  it('switches what it holds: its room goes to the other stock, and what still fits is kept', () => {
    const { life, tank, setTank, toasts } = setup({ habitat: 1, solar: 1, tank: 1 }, { water: 400, oxygen: 50 });
    expect(setTank('oxygen')).toBeNull();
    expect(tank().holds).toBe('oxygen');
    expect(life().caps.water).toBe(500);
    expect(life().caps.oxygen).toBeCloseTo(100 + TANK_KG.oxygen, 9);
    expect(life().stocks, 'the habitat holds all the water: nothing vented').toMatchObject({ water: 400, oxygen: 50 });
    expect(toasts).toEqual([]);
    expect(setTank('hydrogen')).toBeNull();
    expect(life().caps.hydrogen).toBe(TANK_KG.hydrogen);
    expect(setTank('hydrogen'), 'already: nothing to do').toBeNull();
  });

  it('vents what the other stores can’t hold, and says so', () => {
    const { life, setTank, toasts } = setup({ habitat: 1, solar: 1, tank: 1 }, { water: 1200, oxygen: 300 });
    expect(setTank('water')).toBeNull();
    expect(setTank('oxygen')).toBeNull();
    expect(life().stocks.water, '700 kg over the habitat’s 500').toBe(500);
    expect(toasts).toEqual(['💨 Vented 700 kg of water: the base’s other stores couldn’t hold it']);
    // back to water: the habitat holds 100 kg of the oxygen, the rest goes
    expect(setTank('water')).toBeNull();
    expect(life().stocks.oxygen).toBeCloseTo(100, 9);
    expect(toasts[1]).toMatch(/Vented 200 kg of oxygen/);
  });

  it('refuses what isn’t water, oxygen or hydrogen, and switches only a tank', () => {
    const { mb, p, life, tank, setTank } = setup({ habitat: 1, solar: 1, tank: 1 }, {});
    expect(setTank('helium' as TankHolds)).toBe('A storage tank holds water, oxygen or hydrogen');
    expect(tank().holds).toBeUndefined();
    const hab = life().modules.find((m) => m.id === 'habitat')!;
    expect(mb.setTank(p, hab.x, hab.y, 'oxygen', DAY_T)).toBe('The habitat isn’t a storage tank');
    expect(mb.setSwitch(p, tank().x, tank().y, false, undefined, undefined, undefined, DAY_T)).toBe('The storage tank doesn’t use power');
    expect(mb.setSwitch(p, tank().x, tank().y, undefined, undefined, 1, undefined, DAY_T)).toBe('No one works in the storage tank');
  });

  it('keeps what it holds through the other switches, and taking it up vents it too', () => {
    const { mb, p, build, life, tank, setTank } = setup({ habitat: 1, solar: 1, tank: 1 }, { hydrogen: 100 });
    expect(setTank('hydrogen')).toBeNull();
    // (a fuel cell plant's mode message to a tank is refused, and leaves it as it was)
    expect(mb.setSwitch(p, tank().x, tank().y, undefined, undefined, undefined, 'power', DAY_T)).toMatch(/has no modes/);
    expect(tank().holds).toBe('hydrogen');
    const r = build('bulldozer', T(6, 3));
    expect(r.ok).toBe(true);
    expect(r.msg).toMatch(/Vented 100 kg of hydrogen/);
    expect(life().stocks.hydrogen).toBe(0);
    expect(mb.mine(p, DAY_T)!.stock).toEqual({ tank: 1 });
    expect(build('tank', T(6, 3)).ok).toBe(true);
    expect(tank().holds, 'placed again: nothing, as a new one').toBeUndefined();
  });

  it('in a save from before hold water, once: a new one after holds nothing', () => {
    const { file, world, players, moon } = setup({ habitat: 1, solar: 1, tank: 2 }, { water: 900 });
    // (the save as it was: no version, the tank's switch without what it holds)
    const old = JSON.parse(fs.readFileSync(file, 'utf8')) as { v?: number; switches: Record<string, { holds?: string }> }[];
    expect(old[0].v).toBe(1);
    delete old[0].v;
    for (const sw of Object.values(old[0].switches)) delete sw.holds;
    fs.writeFileSync(file, JSON.stringify(old));
    const load = () => {
      const mb = new MoonBases(file, { world: world as never, players }, moon);
      mb.launches = { hasDone: () => true } as unknown as Launches;
      return mb;
    };
    const p = { id: 'p1' } as PlayerRecord;
    let mb = load();
    const tanks = () => mb.mine(p, DAY_T)!.life!.modules.filter((m) => m.id === 'tank');
    expect(tanks().map((m) => m.holds)).toEqual(['water']);
    expect(mb.mine(p, DAY_T)!.life!.caps.water).toBe(500 + TANK_KG.water);
    expect(mb.mine(p, DAY_T)!.life!.stocks.water, 'nothing lost').toBe(900);
    const owner = players.players.get('p1')!;
    expect(mb.build(owner, moduleTool('tank'), ...T(8, 3), DAY_T).ok).toBe(true);
    mb = load();
    expect(
      tanks().map((m) => m.holds ?? null),
      'the old one water, the new one nothing',
    ).toEqual(['water', null]);
  });
});
