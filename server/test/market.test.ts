// The goods market (market.ts, goodsnet.ts): the ways between cities by rail and sea, offers, purchases that travel, and
// goods on a lander to the Moon and back.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  CAR_GAP,
  CHUNK,
  GOODS,
  FIRST_FUEL_KG,
  PWRBIT,
  TERMINAL_TRANSFER_MS,
  TRADE_MILESTONE,
  TRAIN_CARS,
  TRANSFER_MS,
  copy,
  shipmentArrives,
  railLine,
  shipmentAt,
  shipmentSpot,
  shipmentCraft,
  steelDay,
  madeDay,
  MARKET_GOOD_IDS,
  checkManifest,
  techById,
  type PortInfo,
  type SeaRoute,
  type Shipment,
  type ShipmentLeg,
} from '@globalcity/shared';
import { waysFrom, type NetWorld, type Station } from '../src/goodsnet.ts';
import { GoodsMarket, legsAt } from '../src/market.ts';
import { MoonBases } from '../src/moonbases.ts';
import type { Launches } from '../src/launches.ts';
import { unlockedOf, type Players, type PlayerRecord } from '../src/players.ts';
import type { Sim, SimToast } from '../src/sim.ts';
import type { World } from '../src/world.ts';
import { tickFlights } from './support/flights.ts';

/** A world of rows of track: each [x0, x1, y] its own line. */
function net(lines: [number, number, number][], stations: Station[], ports: PortInfo[] = [], routes: SeaRoute[] = []): NetWorld {
  const track = (x: number, y: number): number | undefined => {
    const i = lines.findIndex(([a, b, r]) => y === r && x >= a && x <= b);
    return i < 0 ? undefined : i;
  };
  return { W: 1000, H: 500, stations: () => stations, ports: () => ports, routes: () => routes, track, joined: () => true };
}
const gc = (ownerId: string, x: number, y: number): Station => ({ ownerId, x, y });

describe('the trade network', () => {
  it('joins Grand Centrals on the same track, and no others', () => {
    const w = net(
      [
        [0, 100, 10],
        [0, 100, 20],
      ],
      [gc('a', 5, 10), gc('b', 95, 10), gc('c', 50, 20)],
    );
    const ways = waysFrom(w, 'a');
    expect(ways.map((x) => x.cityId)).toEqual(['b']);
    expect(ways[0].legs.map((l) => l.mode)).toEqual(['rail']);
    expect(ways[0].legs[0].pts).toEqual([5.5, 10.5, 95.5, 10.5]);
  });

  it('goes through another city’s seaport, from train to ship, though that city has no Grand Central', () => {
    const ports = [
      { x: 98, y: 12, ownerId: 'm' },
      { x: 400, y: 200, ownerId: 'c' },
    ];
    const w = net([[0, 100, 10]], [gc('a', 5, 10)], ports, [{ a: 0, b: 1, pts: [98, 12, 400, 200] }]);
    const c = waysFrom(w, 'a').find((x) => x.cityId === 'c')!;
    expect(c.legs.map((l) => l.mode)).toEqual(['rail', 'sea']);
    expect(c.ms).toBeCloseTo(c.legs[0].ms + c.legs[1].ms + TRANSFER_MS, 5);
    // the city in between takes no delivery by train without a station of its own; it still trades by sea
    expect(waysFrom(w, 'a').some((x) => x.cityId === 'm')).toBe(false);
    expect(waysFrom(w, 'm').map((x) => x.cityId)).toEqual(['c']);
    // and back
    expect(
      waysFrom(w, 'c')
        .find((x) => x.cityId === 'a')!
        .legs.map((l) => l.mode),
    ).toEqual(['sea', 'rail']);
  });

  it('loads no trains at a city’s own seaport: it needs its Grand Central', () => {
    const w = net([[0, 100, 10]], [gc('b', 5, 10)], [{ x: 98, y: 12, ownerId: 'a' }]);
    expect(waysFrom(w, 'a')).toEqual([]);
  });

  it('stands a train in a container terminal as it loads and unloads, and changes to its ships there quicker', () => {
    const t = (ownerId: string, x: number, y: number): Station => ({ ownerId, x, y, terminal: true });
    // m's terminal: its track at (90, 10), its quay to the south
    const ports: PortInfo[] = [
      { x: 90, y: 16, ownerId: 'm', terminal: { side: 's', close: 0.5, x: 90, y: 10 } },
      { x: 400, y: 200, ownerId: 'c' },
    ];
    const w = net([[0, 100, 10]], [t('a', 10, 10), t('m', 90, 10)], ports, [{ a: 0, b: 1, pts: [90, 16, 400, 200] }]);
    const ways = waysFrom(w, 'a');
    // the terminal is m's own station too
    const rail = ways.find((x) => x.cityId === 'm')!.legs[0];
    const train = (TRAIN_CARS - 1) * CAR_GAP;
    expect(rail.from).toBeCloseTo(train, 9);
    expect(rail.pts[0]).toBeCloseTo(10 - train / 2, 9); // its middle at the track's
    expect(rail.pts.at(-2)).toBeCloseTo(90 + train / 2, 9);
    expect(rail.load && rail.unload).toBeTruthy();
    const c = ways.find((x) => x.cityId === 'c')!;
    expect(c.legs.map((l) => l.mode)).toEqual(['rail', 'sea']);
    expect(c.legs[1].load).toMatchObject({ vx: 1, vy: 0 }); // along the quay
    expect(c.legs[1].pts.slice(0, 4), 'closed in on it').toEqual([90, 15.5, 90, 16]);
    expect(c.legs[1].unload).toBeUndefined(); // (c's is a seaport)
    expect(c.ms).toBeCloseTo(c.legs[0].ms + c.legs[1].ms + 2 * TERMINAL_TRANSFER_MS, 5);
    // on the clock: both the train and the ship are at the terminal while it changes over
    const legs = legsAt(c, 1000, 1);
    expect(legs[0].depart).toBe(1000 + TERMINAL_TRANSFER_MS);
    const s = { legs } as Shipment;
    expect(shipmentCraft(s, 1000)).toMatchObject([{ d: train, dock: {} }]);
    expect(shipmentCraft(s, legs[0].arrive + 100).map((x) => [x.leg.mode, !!x.dock])).toEqual([
      ['rail', true],
      ['sea', true],
    ]);
    expect(shipmentCraft(s, legs[1].depart + 10).map((x) => x.leg.mode)).toEqual(['sea']);
    expect(shipmentSpot(s, legs[0].arrive + 100), 'the train at the terminal').toEqual({ x: legs[0].pts.at(-2), y: legs[0].pts.at(-1) });
    // moved from one ship to the next, with neither on the map: at the port between
    const sea = (pts: number[], depart: number): ShipmentLeg => ({ mode: 'sea', pts, depart, arrive: depart + 1000 });
    const two = { legs: [sea([0, 0, 10, 0], 0), sea([10, 0, 10, 10], 5000)] };
    expect(shipmentAt(two, 3000)).toBeNull();
    expect(shipmentSpot(two, 3000)).toEqual({ x: 10, y: 0 });
    expect(shipmentSpot(two, 5500)).toEqual({ x: 10, y: 5 });
    expect(shipmentArrives(s)).toBeCloseTo(1000 + c.ms, -1);
  });

  it('follows the track’s curves', () => {
    // a staircase is one slanting line between its ends' middles
    expect(
      railLine([
        [0, 0],
        [1, 0],
        [1, 1],
        [2, 1],
        [2, 2],
      ]),
    ).toEqual([0.5, 0.5, 1, 0.5, 2.5, 2, 2.5, 2.5]);
    const l = railLine([
      [0, 0],
      [1, 0],
      [2, 0],
    ]);
    expect(l).toEqual([0.5, 0.5, 2.5, 0.5]);
  });
});

const T0 = Date.UTC(2027, 0, 10);
const mayor = (id: string, funds: number, cx: number): PlayerRecord =>
  ({
    id,
    name: `Mayor ${id}`,
    cityName: `City ${id}`,
    color: '#f00',
    funds,
    stats: { funds, unlocked: [], built: {} },
    chunks: [`${cx},0`],
  }) as unknown as PlayerRecord;

function setup() {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'market-')), 'market.json');
  const a = mayor('a', 0, 0),
    b = mayor('b', 1_000_000, 1),
    c = mayor('c', 1_000_000, 2);
  a.goods = { he3: 20 };
  const list = [a, b, c];
  const players = {
    players: new Map(list.map((p) => [p.id, p])),
    science: 0,
    dirty: false,
    ownerOf: (cx: number, cy: number) => list.find((p) => p.chunks.includes(`${cx},${cy}`)),
  } as unknown as Players;
  // a and b have stations on one line; c has one with no track
  const at = (cx: number, y: number) => ({ kind: 'grandcentral', x: cx * CHUNK + 4, y });
  const world = { W: 1000, H: 500, buildings: { list: () => [at(0, 8), at(1, 8), at(2, 30)] }, get: () => PWRBIT } as unknown as World;
  const sim = {
    shipping: { ports: [], routes: [] },
    trackAt: (_x: number, y: number) => (y === 10 ? 0 : undefined),
    trackCities: () => [],
  } as unknown as Sim;
  const boot = (): GoodsMarket => new GoodsMarket(file, world, players, sim);
  return { a, b, c, players, boot, m: boot() };
}

describe('the goods market', () => {
  it('shows offers only to the cities linked with the seller', () => {
    const { a, b, c, m } = setup();
    expect(m.offer(a, 'he3', 12, 1000)).toBeNull();
    expect(a.goods).toEqual({ he3: 8 });
    expect(m.info(b).offers).toMatchObject([{ sellerId: 'a', kg: 12, price: 1000 }]);
    expect(m.info(b).cities.map((x) => x.id)).toEqual(['b', 'a']);
    expect(m.info(c).offers).toEqual([]);
    expect(m.info(c).why).toEqual(['noTrack']);
    expect(m.buy(c, m.info(b).offers[0].id, 1, T0)).toBe(copy.market.noWay);
    expect(c.funds).toBe(1_000_000);
  });

  it('is paid at once, delivered on arrival, and kept over a restart', () => {
    const { a, b, m, boot } = setup();
    m.offer(a, 'he3', 12, 1000);
    expect(m.buy(b, m.info(b).offers[0].id, 5, T0)).toBeNull();
    expect([a.funds, b.funds]).toEqual([5000, 995_000]);
    expect(b.goods?.he3 ?? 0, 'not here yet').toBe(0);
    expect(m.info(b).offers[0].kg).toBe(7);
    const again = boot();
    const s = again.shipments[0],
      end = shipmentArrives(s);
    expect(shipmentAt(s, (T0 + end) / 2)!.leg.mode).toBe('rail');
    again.tick(end - 1);
    expect(b.goods?.he3 ?? 0).toBe(0);
    expect(b.helium3).toBeFalsy();
    again.tick(end);
    expect(b.goods).toEqual({ he3: 5 });
    expect(b.helium3, 'the first delivery unlocks the fusion plant').toBe(true);
    expect(again.shipments).toEqual([]);
    again.tick(end + 1);
    expect(b.goods, 'once').toEqual({ he3: 5 });
  });

  it('news of a sale follows the goods; once there, goes to the buyer’s end or the seller’s', () => {
    const { a, b, m } = setup();
    const news: SimToast[] = [];
    m.toast = (t) => void news.push(t);
    m.offer(a, 'he3', 12, 1000);
    m.buy(b, m.info(b).offers[0].id, 5, T0);
    const s = m.shipments[0],
      first = s.legs[0].pts,
      last = s.legs.at(-1)!.pts;
    const sold = news.filter((t) => t.open);
    expect(sold.map((t) => [t.playerId, t.open, t.at])).toEqual([
      ['b', { shipment: s.id }, { x: Math.floor(last.at(-2)!), y: Math.floor(last.at(-1)!) }],
      ['a', { shipment: s.id }, { x: Math.floor(first[0]), y: Math.floor(first[1]) }],
    ]);
    // where it is, all the way: at the start, on its way, at the end
    expect(shipmentSpot(s, T0 - 1)).toEqual({ x: first[0], y: first[1] });
    const mid = shipmentSpot(s, (s.legs[0].depart + s.legs[0].arrive) / 2);
    expect(mid.x).toBeGreaterThan(Math.min(first[0], last.at(-2)!));
    expect(mid.x).toBeLessThan(Math.max(first[0], last.at(-2)!));
    expect(shipmentSpot(s, shipmentArrives(s) + 1)).toEqual({ x: last.at(-2), y: last.at(-1) });
  });

  it('unlocks the container terminal for buyer and seller, which then holds more', () => {
    const { a, b, m } = setup();
    m.offer(a, 'he3', 12, 1000);
    m.buy(b, m.info(b).offers[0].id, 5, T0);
    expect(unlockedOf(a).concat(unlockedOf(b)), 'not before it is delivered').not.toContain(TRADE_MILESTONE.id);
    m.tick(shipmentArrives(m.shipments[0]));
    for (const p of [a, b]) expect(unlockedOf(p)).toContain(TRADE_MILESTONE.id);
    b.goods = { he3: GOODS.he3.cityMax };
    expect(m.room(b, 'he3')).toBe(0);
    b.stats.built = { terminal: 1 };
    expect(m.room(b, 'he3')).toBe(GOODS.he3.terminalMax - GOODS.he3.cityMax);
  });

  it('refuses what can’t be: too much, no money, no room, bad numbers; a taken back offer is whole', () => {
    const { a, b, m } = setup();
    expect(m.offer(a, 'he3', 21, 1000)).toBe(copy.market.notInStock);
    expect(m.offer(a, 'he3', -1, 1000)).toBe(copy.market.badAmount);
    expect(m.offer(a, 'he3', NaN, 1000)).toBe(copy.market.badAmount);
    expect(m.offer(a, 'he3', 1, 0.5)).toBe(copy.market.badPrice);
    m.offer(a, 'he3', 20, 100_000);
    const { id } = m.info(b).offers[0];
    expect(m.buy(b, id, 25, T0)).not.toBeNull();
    expect(m.buy(b, id, 11, T0)).not.toBeNull(); // ($1,100,000)
    expect(m.buy(b, id, -3, T0)).toBe(copy.market.badAmount);
    expect(m.buy(a, id, 1, T0), 'one’s own').toBe(copy.market.gone);
    b.goods = { he3: GOODS.he3.cityMax - 2 };
    expect(m.buy(b, id, 3, T0)).not.toBeNull();
    expect(m.cancel(b, id), 'someone else’s').toBe(copy.market.gone);
    expect(m.cancel(a, id)).toBeNull();
    expect(a.goods).toEqual({ he3: 20 });
    expect([a.funds, b.funds]).toEqual([0, 1_000_000]);
  });

  it('a city that ends takes its offers with it, and what was on its way to it', () => {
    const { a, b, m } = setup();
    m.offer(a, 'he3', 12, 1000);
    m.buy(b, m.info(b).offers[0].id, 5, T0);
    m.cityEnded(b);
    expect(m.shipments).toEqual([]);
    m.cityEnded(a);
    expect(m.info(b).offers).toEqual([]);
  });
});

describe('steel', () => {
  const HOUR = 3_600_000;
  /** Tick for `ms`, a minute at a time. */
  const run = (m: GoodsMarket, from: number, ms: number): void => {
    for (let t = 0; t <= ms; t += 60_000) m.tick(from + t);
  };
  it('is made by industry, until the city is full', () => {
    const { a, b, m } = setup();
    a.stats.indPop = 1200;
    b.stats.indPop = 0;
    run(m, T0, 24 * HOUR);
    expect(a.goods!.steel).toBeCloseTo(steelDay(1200), 1);
    expect(a.stats.made!.steel!.day).toBe(steelDay(1200));
    expect(b.goods?.steel ?? 0).toBe(0);
    a.goods = { steel: GOODS.steel.cityMax - 1 };
    m.offer(a, 'steel', 400, 100);
    run(m, T0 + 25 * HOUR, 24 * HOUR);
    expect(a.goods.steel, 'what is on offer takes room too').toBeCloseTo(GOODS.steel.cityMax - 400, 5);
  });
  it('is there from the start for a city with a spaceport, once', () => {
    const { a, b, m, boot } = setup();
    a.stats.built = { spaceport: 1 };
    m.tick(T0);
    expect(a.goods).toEqual({ he3: 20, steel: GOODS.steel.startWith, hydrogen: FIRST_FUEL_KG });
    expect(b.goods?.hydrogen, 'no spaceport').toBeUndefined();
    expect(b.goods?.steel).toBeUndefined();
    a.goods = {};
    boot().tick(T0 + HOUR);
    expect(a.goods, 'not again after a restart').toEqual({});
    // (b's first spaceport brings its fuel then, once)
    b.goods = { hydrogen: 300 };
    b.stats.built = { spaceport: 1 };
    const again = boot();
    again.tick(T0 + 2 * HOUR);
    expect(b.goods.hydrogen).toBe(FIRST_FUEL_KG);
    b.goods = {};
    again.tick(T0 + 3 * HOUR);
    boot().tick(T0 + 4 * HOUR);
    expect(b.goods.hydrogen).toBeUndefined();
  });
  it('a save from before rockets burned hydrogen: topped up once, but no steel again', () => {
    const { a, m, boot } = setup();
    a.stats.built = { spaceport: 1 };
    m.tick(T0);
    const file = (m as unknown as { file: string }).file;
    fs.writeFileSync(file, JSON.stringify({ offers: [], shipments: [], steel: true, stocked: ['steel', 'hydrogen'] }));
    a.goods = { hydrogen: 500 };
    delete a.fuelled;
    boot().tick(T0 + HOUR);
    expect(a.goods).toEqual({ hydrogen: FIRST_FUEL_KG });
  });
});

describe('hydrogen', () => {
  const HOUR = 3_600_000;
  it('is made by industry as steel is, until the city is full, and sold by the kg', () => {
    const { a, b, m } = setup();
    a.stats.indPop = 1000;
    for (let t = 0; t <= 24 * HOUR; t += 60_000) m.tick(T0 + t);
    expect(a.goods!.hydrogen).toBeCloseTo(madeDay('hydrogen', 1000), 0);
    expect(a.stats.made!.hydrogen).toEqual({ t: 24_000, day: 24_000 });
    a.goods = { hydrogen: GOODS.hydrogen.cityMax };
    m.tick(T0 + 25 * HOUR);
    expect(a.goods.hydrogen, 'full').toBe(GOODS.hydrogen.cityMax);
    expect(m.offer(a, 'hydrogen', 20_000, 20)).toBeNull();
    expect(m.buy(b, m.info(b).offers[0].id, 12_000, T0)).toBeNull();
    m.tick(shipmentArrives(m.shipments[0]));
    expect(b.goods!.hydrogen).toBe(12_000);
  });
  it('glass is made, kept and sold as steel is, with none to start with', () => {
    const { a, b, m } = setup();
    a.stats.indPop = 1000;
    a.stats.built = { ...a.stats.built, spaceport: 1 };
    m.tick(T0);
    expect(a.goods?.steel).toBeGreaterThan(0);
    expect(a.goods?.glass ?? 0).toBe(0);
    for (let t = 60_000; t <= 24 * HOUR; t += 60_000) m.tick(T0 + t);
    expect(a.goods!.glass).toBeCloseTo(madeDay('glass', 1000), 0);
    expect(a.stats.made!.glass!.day).toBe(10);
    a.goods = { glass: 200 };
    expect(m.offer(a, 'glass', 100, 1000)).toBeNull();
    expect(m.buy(b, m.info(b).offers[0].id, 60, T0 + 25 * HOUR)).toBeNull();
    m.tick(shipmentArrives(m.shipments[0]));
    expect(b.goods!.glass).toBe(60);
  });
  it('is the only supply sold: water, oxygen and food are free on the Earth', () => {
    const { a, b, m } = setup();
    expect(MARKET_GOOD_IDS).toEqual(['he3', 'steel', 'glass', 'hydrogen']);
    a.goods = { water: 100 };
    expect(m.offer(a, 'water', 10, 1)).not.toBeNull();
    expect(Object.keys(m.info(b).stock)).toEqual(MARKET_GOOD_IDS);
  });
  it('is sold by the tonne, and its arrival is no helium 3', () => {
    const { a, b, m } = setup();
    a.goods = { steel: 300 };
    expect(m.offer(a, 'steel', 0.5, 1000)).toBe(copy.market.badAmount);
    expect(m.offer(a, 'steel', 100, 1000)).toBeNull();
    expect(m.buy(b, m.info(b).offers[0].id, 60, T0)).toBeNull();
    expect(b.funds).toBe(940_000);
    m.tick(shipmentArrives(m.shipments[0]));
    expect(b.goods!.steel).toBe(60);
    expect([b.helium3 ?? false, b.traded]).toEqual([false, true]);
  });
});

describe('what a lander takes', () => {
  it('no steel to the Moon; helium 3 and the supplies by the kg', () => {
    expect(checkManifest({ steel: 1 }, 0)).not.toBeNull();
    expect(checkManifest({ he3: 1 }, 0)).toBeNull();
    expect(checkManifest({ water: 100, hydrogen: 60 }, 0)).toBeNull();
  });
});

describe('goods on a lander', () => {
  function base(mined: number, stock: number) {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'goods-')), 'moonbases.json');
    const p = { ...mayor('p1', 50_000_000, 0), goods: { he3: stock } } as PlayerRecord;
    const rec = { id: 'b1', ownerId: p.id, cityName: 'T', mayor: 'M', color: '#f00', cx: 3, cy: 3, stock: {}, crew: 0, lifeAt: T0 };
    fs.writeFileSync(
      file,
      JSON.stringify([
        { ...rec, stocks: { water: 0, oxygen: 0, hydrogen: 0, food: 0, he3: mined }, landers: [{ pad: `${3 * CHUNK + 20},${3 * CHUNK + 10}`, n: 1 }] },
      ]),
    );
    const world = { buildings: { list: () => [{ kind: 'spaceport', x: 2, y: 2 }] }, get: () => PWRBIT } as unknown as World;
    const players = { players: new Map([[p.id, p]]), science: techById('he3')!.cost, dirty: false } as unknown as Players;
    const pads = [20, 10].map((d) => ({ kind: 'moon_pad', x: 3 * CHUNK + d, y: 3 * CHUNK + 10 }));
    const moon = {
      buildings: { list: () => pads, resized: () => [], at: () => undefined, add: () => {}, remove: () => {} },
      get: () => 0,
      set: () => {},
      W: 1024,
      H: 512,
      CX: 16,
      CY: 8,
    } as unknown as World;
    const mb = new MoonBases(file, { world, players }, { world: moon });
    mb.launches = { hasDone: () => true, landed: () => false } as unknown as Launches;
    tickFlights(mb);
    return { p, mb };
  }

  it('goes from the city’s stock into the base’s, and stays when a lander leaves unless it is told to take it', () => {
    const { p, mb } = base(4, 30);
    expect(mb.launch(p, { he3: 31 }, 0, T0)).not.toBeNull();
    expect(mb.launch(p, { he3: 22 }, 0, T0), 'the base holds 25 kg, 4 of them there').not.toBeNull();
    expect(p.goods).toEqual({ he3: 30 });
    expect(mb.launch(p, { he3: 10 }, 0, T0)).toBeNull();
    expect(p.goods).toEqual({ he3: 20 });
    const down = mb.mine(p, T0)!.inFlight[0].arriveAt;
    mb.tick(down);
    expect(mb.mine(p, down)!.goods).toEqual({ he3: 10 });
    expect(mb.mine(p, down)!.goodsHeld, 'with the 4 mined there').toEqual({ he3: 14 });
    // home: only what was mined
    expect(mb.sendHome(p, 0, undefined, down)).toBeNull();
    expect(mb.mine(p, down)!.homeward.map((f) => f.goods)).toEqual([{ he3: 4 }]);
    expect(mb.mine(p, down)!.goods).toEqual({ he3: 10 });
    // and as much as asked
    expect(mb.sendHome(p, 0, undefined, down, { he3: 7 })).toBeNull();
    expect(mb.mine(p, down)!.goods).toEqual({ he3: 3 });
    mb.tick(mb.mine(p, down)!.homeward[1].arriveAt);
    expect(p.goods).toEqual({ he3: 31 });
    expect(mb.list().bases[0].he3Home, 'what came from the Earth wasn’t mined').toBe(4);
  });

  it('hydrogen comes out of the city’s stock, water, oxygen and food from nowhere; all into the base’s stocks', () => {
    const { p, mb } = base(0, 0);
    expect(mb.launch(p, { water: 100, hydrogen: 100 }, 0, T0)).toBe(copy.market.notInStock);
    p.goods = { hydrogen: 150 };
    expect(mb.launch(p, { water: 100, oxygen: 100, food: 100, hydrogen: 100 }, 0, T0)).toBeNull();
    expect(p.goods).toEqual({ hydrogen: 50 });
    expect(p.stats.made?.hydrogen?.t).toBe(50);
    const down = mb.mine(p, T0)!.inFlight[0].arriveAt;
    const before = mb.mine(p, T0)!.life!.stocks;
    mb.tick(down);
    const after = mb.mine(p, down)!;
    for (const id of ['water', 'oxygen', 'food', 'hydrogen'] as const) expect(after.life!.stocks[id] - before[id], id).toBeCloseTo(100, 5);
    expect(after.goods ?? {}, 'none kept apart').toEqual({});
    expect(after.stock).toEqual({});
  });
});
