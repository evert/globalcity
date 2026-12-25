// The farms on the server (farms.ts): their plots among the cities', what a city pays for one, and the save.
import { describe, it, expect, beforeEach, afterAll } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  copy,
  farmStages,
  farmThingName,
  DIRT,
  CHUNK,
  CITY_FREEZE_MS,
  FARM_START_MONEY,
  LOT_W,
  RESBASE,
  RIVER,
  TREEBASE,
  ZONEBIT,
  chunkKey,
  claimCost,
  goodFarmClimate,
  isFieldTile,
  pastureOf,
  isTrack,
  isRoad,
  type FarmOp,
} from '@globalcity/shared';
import { Farms } from '../src/farms.ts';
import { Places } from '../src/places.ts';
import { Players, type PlayerRecord } from '../src/players.ts';
import type { SimToast } from '../src/sim.ts';
import { World } from '../src/world.ts';

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'farms-'));
afterAll(() => fs.rmSync(dir, { recursive: true, force: true }));

let world: World, players: Players, farms: Farms, farmer: PlayerRecord, mayor: PlayerRecord, toasts: SimToast[], file: string;
let n = 0;
const X = 5 * CHUNK,
  Y = 4 * CHUNK;
const ok = (p: PlayerRecord, op: FarmOp): void => expect(farms.act(p, op)).toEqual({ ok: true });
const refused = (p: PlayerRecord, op: FarmOp): void => expect(farms.act(p, op).ok).toBe(false);
const day = (k = 1): void => {
  for (let i = 0; i < k; i++) {
    const t = players.time;
    t.step = (t.step ?? 0) + 1;
    if (t.step === 30) {
      t.step = 0;
      if (++t.month === 12) {
        t.month = 0;
        t.year++;
      }
    }
    farms.tick();
  }
};
const count = (is: (v: number) => boolean): number => world.chunkView(5, 4).reduce((k, v) => k + (is(v) ? 1 : 0), 0);

beforeEach(() => {
  world = new World(16 * CHUNK, 8 * CHUNK);
  players = new Players(world, new Places());
  file = path.join(dir, `farms${n++}.json`);
  farms = new Farms(file, world, players, () => 0.5);
  toasts = [];
  farms.hooks.toast = (t) => toasts.push(t);
  farmer = players.create();
  mayor = players.create('Ada');
  mayor.funds = 1e6;
  players.time = { year: 2000, month: 8, step: 0 }; // (spring there: the plots are south of the equator)
});
/** The farm, on plot 5,4; its lot is the one its south-west corner is in. All is open to it, unless `level` says less. */
const found = (level = 9): { x: number; y: number; lot: number } => {
  ok(farmer, { op: 'found', x: X + LOT_W + 2, y: Y + 10 });
  farms.dev(farmer.id, 0, 0, level);
  const s = farms.mine(farmer.id)!.s;
  return { x: X + LOT_W, y: Y + 8, lot: s.lots[0] };
};

describe('a random plot for a farm', () => {
  it('has a good climate and open ground, where sowing comes first', () => {
    for (const [month, south] of [
      [2, false],
      [8, true],
    ] as const) {
      players.time = { year: 2000, month, step: 5 };
      const at = farms.findRandom()!;
      expect(at).not.toBeNull();
      const p = players.create();
      ok(p, { op: 'found', x: at.cx * CHUNK + 32, y: at.cy * CHUNK + 32 });
      const { place } = farms.farms.get(p.id)!.farm;
      expect(goodFarmClimate(place)).toBe(true);
      expect(!!place.south).toBe(south);
    }
  });

  it('is nowhere when all the land is woods', () => {
    world.tiles.fill(TREEBASE);
    expect(farms.findRandom()).toBeNull();
  });
});

describe('a place where a farm would fail', () => {
  it('is refused: the far north, and the desert unless there is water by the farm', () => {
    const big = new World(256 * CHUNK, 128 * CHUNK),
      all = new Players(big, new Places()),
      on = new Farms(path.join(dir, `farms${n++}.json`), big, all, () => 0.5);
    big.tiles.fill(DIRT);
    const at = (lat: number, lon: number): FarmOp & { op: 'found' } => ({
      op: 'found',
      x: Math.floor(((lon + 180) / 360) * big.W),
      y: Math.floor(((90 - lat) / 180) * big.H),
    });
    const yakutsk = at(62, 129.7),
      sahara = at(23, 10),
      norwich = at(52.6, 1.3),
      C = copy.farm.cant;
    expect(on.act(all.create(), yakutsk)).toMatchObject({ ok: false, msg: C.cold });
    expect(on.act(all.create(), sahara)).toMatchObject({ ok: false, msg: C.dry });
    expect(on.act(all.create(), norwich)).toEqual({ ok: true });
    for (let y = sahara.y - 32; y < sahara.y + 32; y++) big.tiles[y * big.W + sahara.x] = RIVER;
    expect(on.act(all.create(), sahara)).toEqual({ ok: true });
  });
});

describe('what is open to a farm', () => {
  it('is little at first; the rest is refused', () => {
    const { x, y, lot } = found(0);
    farms.dev(farmer.id, 1e6, 0);
    const locked = (op: FarmOp): void => expect(farms.act(farmer, op)).toEqual({ ok: false, msg: copy.farm.cant.locked });
    ok(farmer, { op: 'field', x0: x, y0: y + 4, x1: x + 7, y1: y + 7 });
    ok(farmer, { op: 'plan', id: 1, plan: ['wheat', 'clover', 'corn', 'rest'], at: 0 });
    ok(farmer, { op: 'lot', lot: lot + 1 });
    for (const c of ['canola', 'soy', 'potato'] as const) locked({ op: 'plan', id: 1, plan: ['wheat', c], at: 0 });
    for (const kind of ['silo', 'pump', 'cowbarn'] as const) locked({ op: 'place', kind, x, y });
    locked({ op: 'field', x0: x + 8, y0: y + 4, x1: x + 9, y1: y + 7, pasture: true });
    locked({ op: 'tractor' });
    expect(farms.build(farmer, 'road', x, y)).toMatchObject({ ok: false, msg: copy.farm.cant.locked });
    expect(farms.build(farmer, 'track', x, y).ok).toBe(true);
    expect(farms.day(farmer.id, 'pests')!.view).toBeUndefined();
    expect(farms.day(farmer.id, 'water')!.view).toBeUndefined();
  });
  it('grows with its first harvest, and says so once', () => {
    const { x, y } = found(0);
    ok(farmer, { op: 'field', x0: x, y0: y + 4, x1: x + 7, y1: y + 7 });
    day(360);
    expect(farms.mine(farmer.id)!.s.level).toBe(1);
    const said = toasts.filter((t) => t.playerId === farmer.id).map((t) => t.msg);
    expect(said).toEqual([copy.farm.told.opened(farmStages(farms.farms.get(farmer.id)!.farm.place)[1].opens.map(farmThingName))]);
    ok(farmer, { op: 'plan', id: 1, plan: ['canola'], at: 0 });
    expect(farms.day(farmer.id, 'water')!.view).toBeDefined();
  });
});

describe('a new player’s name', () => {
  const start = (p: PlayerRecord): string => {
    ok(p, { op: 'found', x: X + 20, y: Y + 10 });
    return p.name;
  };
  it('calls them a farmer instead of a mayor, with the same code', () => {
    const p = players.create();
    const code = p.name.slice(-4);
    expect(p.name).toBe(`Mayor-${code}`);
    expect(start(p)).toBe(`Farmer-${code}`);
  });
  it('stays when they chose it, or have a city', () => {
    expect(start(players.create('Mayor-Anna'))).toBe('Mayor-Anna');
    const own = players.create(),
      name = own.name;
    own.chunks.push('1,1');
    expect(farms.act(own, { op: 'found', x: 8 * CHUNK + 20, y: Y + 10 })).toEqual({ ok: true });
    expect(own.name).toBe(name);
  });
});

describe('a farm’s plot', () => {
  it('is nobody else’s: no city can claim it or found itself there, nor another farm', () => {
    found();
    expect(players.isClaimable(5, 4)).toBe(false);
    expect(players.claim(mayor, 5, 4).ok).toBe(false);
    expect(players.claim(mayor, 4, 4).ok).toBe(true);
    expect(players.claim(mayor, 5, 4).ok).toBe(false);
    expect(players.claims.has(chunkKey(5, 4))).toBe(false);
    refused(players.create(), { op: 'found', x: X, y: Y });
    refused(farmer, { op: 'found', x: 0, y: 0 });
    expect(farms.claims()).toHaveLength(1);
  });

  it('can’t be a city’s, nor where an abandoned city still stands', () => {
    players.claim(mayor, 5, 4);
    refused(farmer, { op: 'found', x: X, y: Y });
    world.set(3, 3, RESBASE | ZONEBIT);
    refused(farmer, { op: 'found', x: 5, y: 5 });
  });

  it('is kept: its farmer is never forgotten', () => {
    found();
    const visitor = players.create();
    const later = Date.now() + 100 * players.dayMs;
    players.prune(later);
    expect(players.players.has(farmer.id)).toBe(true);
    expect(players.players.has(visitor.id)).toBe(false);
  });

  it('is free again once given up, without its fields, tracks and house; its roads stay', () => {
    const { x, y } = found();
    ok(farmer, { op: 'field', x0: x, y0: y + 4, x1: x + 9, y1: y + 7 });
    expect(farms.build(farmer, 'track', x + 1, y + 1).ok).toBe(true);
    expect(farms.build(farmer, 'road', x + 1, y + 2).ok).toBe(true);
    expect(count(isFieldTile)).toBe(40);
    expect(world.buildings.size).toBe(1);
    ok(farmer, { op: 'leave' });
    expect(count(isFieldTile)).toBe(0);
    expect(count(isTrack)).toBe(0);
    expect(count(isRoad)).toBe(1);
    expect(world.buildings.size).toBe(0);
    expect(players.isClaimable(5, 4)).toBe(true);
    expect(farms.mine(farmer.id)).toBeNull();
  });
});

describe('a farmer’s work', () => {
  it('stays on their own lots', () => {
    const { x, y } = found();
    refused(farmer, { op: 'field', x0: X + 40, y0: Y + 40, x1: X + 45, y1: Y + 45 });
    refused(farmer, { op: 'field', x0: X - 40, y0: Y, x1: X - 30, y1: Y + 5 });
    refused(farmer, { op: 'place', kind: 'silo', x: X + 40, y: Y + 40 });
    refused(farmer, { op: 'place', kind: 'silo', x: 3, y: 3 });
    refused(farmer, { op: 'unfield', x0: x, y0: y, x1: x + 3, y1: y + 3 });
    refused(mayor, { op: 'field', x0: x, y0: y, x1: x + 3, y1: y + 3 });
    // (a box over its edge takes what is its own)
    ok(farmer, { op: 'field', x0: X, y0: Y, x1: X + 63, y1: Y + 63 });
    expect(count(isFieldTile)).toBe(16 * 8 - 12);
    for (const [tx, ty] of [
      [X + 40, Y + 40],
      [X - 1, Y + 10],
      [3, 3],
    ])
      for (const tool of ['road', 'track', 'bulldozer'] as const) expect(farms.build(farmer, tool, tx, ty).ok).toBe(false);
  });

  it('has none of a city’s tools, and no roads through its fields or house', () => {
    const { x, y } = found();
    for (const tool of ['residential', 'rail', 'wire', 'coal', 'park', 'query'] as const) expect(farms.build(farmer, tool, x + 1, y + 5).ok, tool).toBe(false);
    ok(farmer, { op: 'field', x0: x, y0: y + 5, x1: x + 3, y1: y + 6 });
    expect(farms.build(farmer, 'road', x + 1, y + 5).ok).toBe(false);
    expect(farms.build(farmer, 'bulldozer', x + 1, y + 5).ok).toBe(false);
    const b = farms.mine(farmer.id)!.s.buildings[0];
    for (const tool of ['road', 'track', 'bulldozer'] as const) expect(farms.build(farmer, tool, X + b.x, Y + b.y).ok).toBe(false);
  });

  it('stands still while they are away, and goes on from the same day', () => {
    found();
    day(5);
    const { s } = farms.mine(farmer.id)!,
      seen = farmer.lastSeen;
    farmer.lastSeen = Date.now() - CITY_FREEZE_MS;
    day(400);
    expect(farms.mine(farmer.id)!.s).toMatchObject({ day: s.day, money: s.money, behind: 400 });
    // (a restart in between changes nothing)
    farms.flush();
    farmer.lastSeen = seen;
    day(3);
    expect(farms.mine(farmer.id)!.s).toMatchObject({ day: s.day + 3, behind: 400 });
  });

  it('grows on the map', () => {
    const { x, y } = found();
    ok(farmer, { op: 'field', x0: x, y0: y, x1: x + 7, y1: y + 7 });
    const before = [...world.chunkView(5, 4)];
    let sown = 0;
    for (let k = 0; k < 90; k++) {
      day();
      sown = Math.max(sown, farms.day(farmer.id)!.fields[0][1]);
    }
    expect([...world.chunkView(5, 4)].filter((v, i) => v !== before[i]).length).toBeGreaterThan(40);
    expect(sown).toBeGreaterThan(40);
  });
});

describe('a city buying a farm', () => {
  const least = (): number => claimCost(1);
  beforeEach(() => {
    found();
    players.claim(mayor, 4, 4);
  });

  it('must border it, pay at least the plot’s price, and have the money', () => {
    const far = players.create('Bo');
    far.funds = 1e6;
    refused(far, { op: 'offer', cx: 5, cy: 4, price: 1e5 });
    players.claim(far, 10, 4);
    refused(far, { op: 'offer', cx: 5, cy: 4, price: 1e5 });
    refused(mayor, { op: 'offer', cx: 5, cy: 4, price: least() - 1 });
    refused(mayor, { op: 'offer', cx: 5, cy: 4, price: 2e6 });
    refused(mayor, { op: 'offer', cx: 6, cy: 4, price: 1e5 });
    ok(mayor, { op: 'offer', cx: 5, cy: 4, price: 1e5 });
    expect(mayor.funds).toBe(1e6);
    expect(farms.mine(farmer.id)!.offers).toEqual([{ from: mayor.id, city: mayor.cityName, price: 1e5 }]);
  });

  it('takes the farmer’s yes: the city has the plot, the farmer the money for the next farm', () => {
    ok(mayor, { op: 'offer', cx: 5, cy: 4, price: 100_000 });
    refused(farmer, { op: 'answer', from: mayor.id, price: 50_000, yes: true });
    refused(mayor, { op: 'answer', from: mayor.id, price: 100_000, yes: true });
    ok(farmer, { op: 'answer', from: mayor.id, price: 100_000, yes: true });
    expect(players.ownsChunk(mayor, 5, 4)).toBe(true);
    expect(mayor.funds).toBe(900_000);
    expect(farms.farms.size).toBe(0);
    expect(world.buildings.size).toBe(0);
    ok(farmer, { op: 'found', x: 8 * CHUNK + 20, y: Y + 10 });
    expect(farms.mine(farmer.id)!.s.money).toBe(FARM_START_MONEY + 100_000);
  });

  it('takes the farmer’s no', () => {
    ok(mayor, { op: 'offer', cx: 5, cy: 4, price: 100_000 });
    ok(farmer, { op: 'answer', from: mayor.id, price: 100_000, yes: false });
    expect(farms.offersOf(mayor.id)).toEqual([]);
    expect(players.ownsChunk(mayor, 5, 4)).toBe(false);
    expect(mayor.funds).toBe(1e6);
    expect(toasts.some((t) => t.playerId === mayor.id)).toBe(true);
  });

  it('falls through when the city can’t pay any more, or takes it back', () => {
    ok(mayor, { op: 'offer', cx: 5, cy: 4, price: 100_000 });
    mayor.funds = 99_999;
    refused(farmer, { op: 'answer', from: mayor.id, price: 100_000, yes: true });
    expect(farms.farms.size).toBe(1);
    expect(players.isClaimable(5, 4)).toBe(false);
    ok(mayor, { op: 'withdraw', cx: 5, cy: 4 });
    refused(farmer, { op: 'answer', from: mayor.id, price: 100_000, yes: true });
  });

  it('holds eight cities’ offers at most, one each', () => {
    const plots = [
      [5, 3],
      [6, 4],
      [5, 5],
    ];
    for (const [cx, cy] of plots) {
      const p = players.create();
      p.funds = 1e6;
      expect(players.claim(p, cx, cy).ok).toBe(true);
      for (const price of [50_000, 60_000]) ok(p, { op: 'offer', cx: 5, cy: 4, price });
    }
    expect(farms.mine(farmer.id)!.offers).toHaveLength(3);
    // (raising an offer isn't news again)
    expect(toasts.filter((t) => t.playerId === farmer.id)).toHaveLength(3);
  });
});

describe('the save', () => {
  it('brings a farm back as it was, and it goes on the same', () => {
    const { x, y } = found();
    ok(farmer, { op: 'field', x0: x, y0: y, x1: x + 7, y1: y + 7 });
    ok(farmer, { op: 'plan', id: 1, plan: ['potato', 'rest', 'wheat'], at: 0 });
    players.claim(mayor, 4, 4);
    ok(mayor, { op: 'offer', cx: 5, cy: 4, price: 100_000 });
    day(140);
    farms.flush();
    const was = { mine: farms.mine(farmer.id), day: farms.day(farmer.id), map: [...world.chunkView(5, 4)] };
    const again = new Farms(file, world, players);
    expect(again.mine(farmer.id)).toEqual(was.mine);
    expect(again.day(farmer.id)).toEqual(was.day);
    expect([...world.chunkView(5, 4)]).toEqual(was.map);
    expect(players.farms.get(chunkKey(5, 4))).toBe(farmer.id);
    farms = again;
    day(30);
    expect(farms.day(farmer.id)!.day).toBe(was.day!.day + 30);
  });

  it('puts a farm back on a map that was saved at another time', () => {
    const { x, y } = found();
    ok(farmer, { op: 'field', x0: x, y0: y, x1: x + 7, y1: y + 7 });
    farms.flush();
    const map = [...world.chunkView(5, 4)];
    world.resetToBoot();
    farms = new Farms(file, world, players);
    expect([...world.chunkView(5, 4)]).toEqual(map);
    expect(world.buildings.size).toBe(1);
  });

  it('plays on with farms saved before there were cows', () => {
    // (made by d5b7a691: three lots, fields in the middle of their year, a silo with wheat and clover)
    fs.copyFileSync(new URL('./fixtures/farms-d5b7a691.json', import.meta.url), file);
    const was = JSON.parse(fs.readFileSync(file, 'utf8')).farms[0];
    farms = new Farms(file, world, players);
    const { farm } = farms.farms.get(was.id)!;
    expect(farm.s).toMatchObject({ day: was.s.day, money: was.s.money, stock: was.s.stock, fields: was.s.fields });
    expect(farm.land.some((i) => farm.t.crop[i])).toBe(true);
    for (let d = 1; d <= 720; d++) farm.step(was.s.day + d);
    expect(farm.s.years.length).toBe(was.s.years.length + 2);
    expect(farm.s.fields[0].log.length).toBeGreaterThan(was.s.fields[0].log.length);
    expect(Number.isFinite(farm.s.money)).toBe(true);
    farms.dev(was.id, 1e6, 0);
    farms.flush();
    expect(new Farms(file, world, players).mine(was.id)).toEqual(farms.mine(was.id));
  });

  it('leaves a farm from before there were stages all it has', () => {
    // a silo, wheat and canola, a debt, and no harvest yet
    const { x, y } = found();
    farms.dev(farmer.id, 60_000, 0);
    ok(farmer, { op: 'field', x0: x, y0: y + 3, x1: x + 7, y1: y + 7 });
    ok(farmer, { op: 'plan', id: 1, plan: ['wheat', 'canola'], at: 0 });
    ok(farmer, { op: 'place', kind: 'silo', x, y });
    farms.dev(farmer.id, -210_000, 0);
    farms.flush();
    const saved = JSON.parse(fs.readFileSync(file, 'utf8'));
    for (const k of ['level', 'sold', 'herds']) delete saved.farms[0].s[k];
    fs.writeFileSync(file, JSON.stringify(saved));
    farms = new Farms(file, world, players);
    toasts = [];
    farms.hooks.toast = (t) => toasts.push(t);
    expect(farms.mine(farmer.id)!.s).toMatchObject({ level: 1, sold: 0 });
    ok(farmer, { op: 'plan', id: 1, plan: ['canola', 'wheat', 'canola', 'clover'], at: 0 });
    refused(farmer, { op: 'plan', id: 1, plan: ['wheat', 'potato'], at: 0 });
    day(1);
    expect(toasts, 'nothing is new to it').toHaveLength(0);
    // the same with potatoes: they stay, and what comes with them
    saved.farms[0].s.fields[0].plan = ['potato', 'wheat'];
    fs.writeFileSync(file, JSON.stringify(saved));
    farms = new Farms(file, world, players);
    expect(farms.mine(farmer.id)!.s.level).toBe(2);
    ok(farmer, { op: 'plan', id: 1, plan: ['wheat', 'potato'], at: 0 });
  });

  it('keeps cows, their pasture and their milk price through a save', () => {
    const { x, y } = found();
    farms.dev(farmer.id, 1e6, 0);
    ok(farmer, { op: 'field', x0: x, y0: y + 3, x1: x + 8, y1: y + 7, pasture: true });
    expect(count((v) => pastureOf(v) >= 0)).toBe(45);
    refused(farmer, { op: 'field', x0: x + 9, y0: y + 3, x1: x + 9, y1: y + 7, into: 1 });
    refused(farmer, { op: 'plan', id: 1, plan: ['wheat'], at: 0 });
    refused(farmer, { op: 'herd', animal: 'cow', n: 10 });
    ok(farmer, { op: 'place', kind: 'cowbarn', x, y });
    refused(farmer, { op: 'herd', animal: 'cow', n: 110 });
    ok(farmer, { op: 'herd', animal: 'cow', n: 50 });
    ok(farmer, { op: 'herd', animal: 'cow', n: -10 });
    day(60);
    const { farm, show } = farms.farms.get(farmer.id)!;
    expect(farm.s.herds[0]).toMatchObject({ n: 40, at: 1 });
    expect(show.cows!.slice(2)).toEqual([4, 45]);
    farms.flush();
    const was = farms.mine(farmer.id);
    farms = new Farms(file, world, players);
    expect(farms.mine(farmer.id)).toEqual(was);
    expect(farms.farms.get(farmer.id)!.show.cows).toEqual(show.cows);
  });

  it('doesn’t start without farms it can’t read', () => {
    fs.writeFileSync(file, '{"farms":[{');
    expect(() => new Farms(file, world, players)).toThrow();
  });
});
