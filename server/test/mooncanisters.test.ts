// Supply canisters on a Moon base (lunar.ts MODULES.canister, lunarlife.ts canisterChange, moonbases.ts stow): what
// lands, and what the base's stores can't hold, goes into 1x1 canisters by the pad it came down on. They count in the
// base's caps, empty first and go by themselves; taking one up vents its share; past CANISTERS_MAX, or with no open
// ground, the rest is vented.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CANISTER_KG,
  CANISTERS_MAX,
  CHUNK,
  CONDBIT,
  FLIGHT_MS,
  LHPOWER,
  PWRBIT,
  canisterKind,
  copy,
  moduleTool,
  nextSunChange,
  tileToLonLat,
  type LifeStocks,
  type Manifest,
  type ToolId,
} from '@globalcity/shared';
import { MoonBases } from '../src/moonbases.ts';
import { config } from '../src/config.ts';
import { World } from '../src/world.ts';
import type { Launches } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';
import { tickFlights } from './support/flights.ts';

const CX = 3,
  CY = 1,
  H = 3_600_000,
  DAY = 86_400_000;
const T = (dx: number, dy: number): [number, number] => [CX * CHUNK + dx, CY * CHUNK + dy];
const { lat, lon } = tileToLonLat(CX * CHUNK + CHUNK / 2, CY * CHUNK + CHUNK / 2, 512, 256);
/** well inside a lunar day there, on the step grid */
const DAY_T = (() => {
  let c = nextSunChange(lat, lon, Date.UTC(2027, 0, 1));
  if (!c.sunUp) c = nextSunChange(lat, lon, c.at);
  return c.at + 2 * DAY;
})();
/** the pad's top-left tile (built at T(10, 10): its hot-spot is (1, 1) in) */
const PAD = T(9, 9);
const PAD_KEY = PAD.join(',');
const FLIGHT = Math.round(FLIGHT_MS / Math.max(1e-6, config.missionSpeed));

/** A base of 4 crew with `stock` waiting, `stocks` in store and a lander on its way to the pad with `cargo` (supplies
 *  by the 100 kg: more of them than a lander may take now, for bigger sums); a habitat with its array and the pad
 *  placed. `world`: the Moon's (a restart keeps it). */
function setup(stock: Manifest, stocks: Partial<LifeStocks>, cargo: Manifest | null = null, world = new World(512, 256), file = '') {
  file ||= path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mooncans-')), 'moonbases.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#f00', funds: 50_000_000, chunks: ['0,0'] } as unknown as PlayerRecord;
  if (!fs.existsSync(file))
    fs.writeFileSync(
      file,
      JSON.stringify([
        {
          id: 'b1',
          ...{ ownerId: p.id, cityName: 'Testville', mayor: 'Mayor', color: '#f00', cx: CX, cy: CY, stock, crew: 4 },
          // (it lands at DAY_T + H: the server times its flight)
          missions: cargo ? [{ manifest: cargo, crew: 0, launchAt: DAY_T + H - FLIGHT, landAt: DAY_T + H, n: 2, pad: PAD_KEY }] : [],
          stocks: { water: 100, oxygen: 50, hydrogen: 0, food: 400, he3: 0, ...stocks },
          landers: [{ pad: null, n: 1 }],
          lifeAt: DAY_T,
        },
      ]),
    );
  const earth = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
  const players = { players: new Map([[p.id, p]]), science: 0, dirty: false } as unknown as Players;
  const mb = new MoonBases(file, { world: earth, players }, { world });
  mb.launches = { hasDone: () => true, landed: () => false } as unknown as Launches;
  tickFlights(mb);
  const toasts: string[] = [];
  mb.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => toasts.push(t.msg), science: () => {} };
  const build = (tool: ToolId | Parameters<typeof moduleTool>[0], at: [number, number], now = DAY_T) =>
    mb.build(p, tool === 'bulldozer' || tool.startsWith('moon_') ? (tool as ToolId) : moduleTool(tool as Parameters<typeof moduleTool>[0]), ...at, now);
  const life = (now = DAY_T) => mb.mine(p, now)!.life!;
  const cans = (now = DAY_T) => life(now).modules.filter((m) => m.id === 'canister');
  const count = (k: string, now = DAY_T) => cans(now).filter((m) => m.contents === k).length;
  return { mb, p, world, file, build, life, cans, count, toasts };
}
/** setup, with a habitat (500 kg of water, 100 of oxygen, 1,000 of food) and its array, and the pad, placed (100 kg
 *  of water, 50 of oxygen and 400 of food in store unless said). */
function base(stock: Manifest, stocks: Partial<LifeStocks>, cargo: Manifest | null = null) {
  const s = setup({ habitat: 1, solar: 1, pad: 1, ...stock }, stocks, cargo);
  expect(s.build('habitat', T(3, 3)).ok).toBe(true);
  expect(s.build('solar', T(3, 6)).ok).toBe(true);
  expect(s.build('pad', T(10, 10)).ok).toBe(true);
  return s;
}
/** Chebyshev distance from tile (x, y) to the pad's 4x4. */
const fromPad = (m: { x: number; y: number }): number => Math.max(PAD[0] - m.x, m.x - (PAD[0] + 3), PAD[1] - m.y, m.y - (PAD[1] + 3));

describe('supply canisters', () => {
  it('take what a lander brings that the stores can’t hold, beside its pad', () => {
    const { mb, life, cans, count, toasts } = base({}, {}, { water: 10, oxygen: 10 });
    mb.tick(DAY_T + H);
    const l = life(DAY_T + H);
    expect(count('water', DAY_T + H), '600 kg over the habitat’s 500').toBe(3);
    expect(count('oxygen', DAY_T + H), '950 kg over its 100').toBe(4);
    expect(
      cans(DAY_T + H).every((m) => fromPad(m) === 1),
      'in a ring round the pad',
    ).toBe(true);
    expect(l.stocks.water).toBeCloseTo(1100, 0);
    expect(l.caps.water).toBe(500 + 3 * CANISTER_KG.water);
    expect(l.caps.oxygen).toBeCloseTo(100 + 4 * CANISTER_KG.oxygen, 9);
    expect(toasts.some((t) => /7 supply canisters put down by the lander/.test(t))).toBe(true);
    expect(toasts.some((t) => /Vented/.test(t))).toBe(false);
    // (not modules in the Moon stats, nor cargo to place)
    expect(mb.list().bases[0].modules).toBe(3);
    expect(mb.mine({ id: 'p1' } as PlayerRecord, DAY_T + H)!.stock).toEqual({});
  });

  it('take hydrogen too; fuel cell charge still on its way lands as it was packed', () => {
    const h2 = base({}, {}, { hydrogen: 1 });
    h2.mb.tick(DAY_T + H);
    expect(h2.life(DAY_T + H).stocks).toMatchObject({ hydrogen: 100 });
    expect(h2.count('hydrogen', DAY_T + H), '30 kg each, no plant to hold it').toBe(4);
    const old = base({}, {}, { charge: 2 } as Manifest);
    old.mb.tick(DAY_T + H);
    const s = old.life(DAY_T + H).stocks;
    expect(s.hydrogen).toBeCloseTo(2000 / 9, 6);
    expect(s.oxygen).toBeCloseTo(50 + 16000 / 9, 0);
    expect(old.mb.mine({ id: 'p1' } as PlayerRecord, DAY_T + H)!.stock).toEqual({});
  });

  it('can’t be placed by hand', () => {
    const { build } = base({}, {});
    expect(build('canister', T(20, 20)).msg).toBe(copy.moonEvents.moonBases.supplyCanistersArentPlaced);
    expect(build(canisterKind('food'), T(20, 20)).ok).toBe(false);
  });

  it('empty first and go by themselves; production doesn’t fill them again', () => {
    // 20 kg of oxygen over the habitat's 100: one canister, gone once the crew of 4 has breathed it (about 6 days)
    const { mb, count, life } = base({}, { oxygen: 120, water: 400 });
    expect(count('oxygen'), 'put down on load').toBe(1);
    expect(life().caps.oxygen).toBeCloseTo(350, 9);
    mb.tick(DAY_T + 3 * DAY);
    expect(count('oxygen', DAY_T + 3 * DAY), 'still some in it').toBe(1);
    for (let d = 4; d <= 8; d++) mb.tick(DAY_T + d * DAY);
    expect(count('oxygen', DAY_T + 8 * DAY)).toBe(0);
    expect(life(DAY_T + 8 * DAY).caps.oxygen).toBeCloseTo(100, 9);
    expect(life(DAY_T + 8 * DAY).stocks.oxygen).toBeLessThanOrEqual(100);
  });

  it('go when a store with room for them is placed', () => {
    const { mb, p, build, count, life } = base({ tank: 1 }, {}, { water: 10 });
    mb.tick(DAY_T + H);
    expect(count('water', DAY_T + H)).toBe(3);
    expect(build('tank', T(20, 3), DAY_T + H).ok).toBe(true);
    expect(count('water', DAY_T + H), 'a tank holds nothing till picked').toBe(3);
    const tank = life(DAY_T + H).modules.find((m) => m.id === 'tank')!;
    expect(mb.setTank(p, tank.x, tank.y, 'water', DAY_T + H)).toBeNull();
    expect(count('water', DAY_T + H)).toBe(0);
    expect(life(DAY_T + H).caps.water).toBe(1500);
  });

  it('vent their share when taken up, and say so first', () => {
    const { mb, build, cans, life } = base({}, {}, { oxygen: 10 });
    mb.tick(DAY_T + H);
    const now = DAY_T + H;
    expect(cans(now)).toHaveLength(4);
    const o2 = life(now).stocks.oxygen; // (1,050 kg, less a little breathed)
    const c = cans(now)[0];
    const r = build('bulldozer', [c.x, c.y], now);
    expect(r.ok).toBe(true);
    // (the other three and the habitat hold 850 kg: the rest goes)
    expect(r.msg).toMatch(/Vented (19\d|200) kg of oxygen/);
    expect(life(now).stocks.oxygen).toBeCloseTo(850, 6);
    expect(life(now).caps.oxygen).toBeCloseTo(850, 9);
    expect(o2 - 850).toBeGreaterThan(190);
    expect(mb.mine({ id: 'p1' } as PlayerRecord, now)!.stock, 'a canister isn’t cargo').toEqual({});
  });

  it('take what a store held when it’s taken up, where it stood', () => {
    const { build, count } = base({}, { water: 450, oxygen: 90, food: 400 });
    const r = build('bulldozer', T(3, 3));
    expect(r.ok).toBe(true);
    expect(r.msg).toMatch(/in 5 supply canisters where it stood/);
    expect([count('water'), count('oxygen'), count('food')]).toEqual([2, 1, 2]);
  });

  it('stop at CANISTERS_MAX: the rest is vented', () => {
    const { mb, count, life, toasts } = base({}, {}, { water: 300 });
    mb.tick(DAY_T + H);
    expect(count('water', DAY_T + H)).toBe(CANISTERS_MAX);
    expect(life(DAY_T + H).stocks.water).toBeCloseTo(500 + CANISTERS_MAX * CANISTER_KG.water, 6);
    expect(toasts.find((t) => /Vented/.test(t))).toMatch(/Vented 19,\d\d\d kg of water: no room for more canisters/);
  });

  it('go only on open ground: with none left the rest is vented', () => {
    const { mb, world, count, life, toasts } = base({}, {}, { food: 20 });
    // power lines over all the plot's open ground but two tiles
    let left = 2;
    for (let dy = 0; dy < CHUNK; dy++)
      for (let dx = 0; dx < CHUNK; dx++) {
        const [x, y] = T(dx, dy);
        if (world.buildings.at(x, y) || world.get(x, y) !== 0) continue;
        if (dx > 0 && dy > 0 && dx < CHUNK - 1 && dy < CHUNK - 1 && left > 0) left--;
        else world.set(x, y, LHPOWER | CONDBIT);
      }
    mb.tick(DAY_T + H);
    // (2,400 kg of food: the habitat holds 1,000, two crates 500)
    expect(count('food', DAY_T + H)).toBe(2);
    expect(life(DAY_T + H).stocks.food).toBeCloseTo(1500, 6);
    expect(toasts.find((t) => /Vented/.test(t))).toMatch(/Vented 9\d\d kg of food/);
  });

  it('take a base’s surplus from before them once, on load', () => {
    // 624 kg of oxygen over the habitat's 100, as an old save had it
    const a = base({}, {});
    const save = JSON.parse(fs.readFileSync(a.file, 'utf8'));
    save[0].stocks.oxygen = 724;
    fs.writeFileSync(a.file, JSON.stringify(save));
    const b = setup({}, {}, null, a.world, a.file);
    expect(b.count('oxygen'), '624 kg: three canisters').toBe(3);
    expect(b.life().caps.oxygen).toBeCloseTo(850, 9);
    expect(b.life().stocks.oxygen, 'nothing vented').toBe(724);
    expect(
      b.cans().every((m) => fromPad(m) === 1),
      'by the pad',
    ).toBe(true);
    const where = b.cans().map((m) => `${m.x},${m.y}`);
    const c = setup({}, {}, null, a.world, a.file);
    expect(
      c.cans().map((m) => `${m.x},${m.y}`),
      'loaded again: as they were',
    ).toEqual(where);
  });
});
