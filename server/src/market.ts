// The goods market (shared/src/trade.ts): mayors' offers, what is on its way, and the network they trade over
// (goodsnet.ts). Offered goods leave the city's stock at once; a purchase is paid at once and is the buyer's when its
// train or ship gets there. Kept beside the Earth's save (market.json). Bounded: OFFERS_MAX offers a city, and
// shipments last as long as their journey.
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  CUSTOM_BUILDINGS,
  GOODS,
  MADE_GOOD_IDS,
  MARKET_GOOD_IDS,
  isGoodId,
  isMarketGood,
  madeDay,
  LOMASK,
  OFFERS_MAX,
  PORT,
  PRICE_MAX,
  PWRBIT,
  TERMINAL_TRANSFER_MS,
  TRANSFER_MS,
  CHUNK,
  addGood,
  withFirstFuel,
  chunkOf,
  cityHolds,
  copy,
  isResearched,
  isTerminal,
  parseChunkKey,
  shipmentArrives,
  ZONEBIT,
  type Dock,
  type GoodId,
  type GoodsStock,
  type MarketInfo,
  type MarketOffer,
  type NewsAt,
  type NoTrade,
  type PassengerStop,
  type Shipment,
  type ShipmentLeg,
  type TradeLink,
  railJoined,
} from '@globalcity/shared';
import { config } from './config.ts';
import { waysFrom, type NetWorld, type Station, type Way, type WayLeg } from './goodsnet.ts';
import { atomicWrite } from './persist.ts';
import { earn, madeStats, refreshMilestoneStats, spend, type PlayerRecord, type Players } from './players.ts';
import type { Sim, SimToast } from './sim.ts';
import { log, warn } from './util.ts';
import type { World } from './world.ts';

interface OfferRec {
  id: string;
  sellerId: string;
  good: GoodId;
  kg: number;
  price: number;
}

const dollars = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const cityOf = (p: PlayerRecord): string => p.cityName || p.name;
/** the ways from a city are worked out again at most this often, for its open market */
const WAYS_MS = 10_000;
const MAKE_STEP_MS = 5000;

export class GoodsMarket implements NetWorld {
  private offers: OfferRec[] = [];
  shipments: Shipment[] = [];
  /** what's on its way changed */
  changed: () => void = () => {};
  toast: (t: SimToast) => void = () => {};
  /** the goods the cities with a spaceport have had what they start with of (GOODS startWith: steel, Dec 21
   *  2026, when launches came to use it; for hydrogen, PlayerRecord.fuelled) */
  private stocked: GoodId[] = [];
  private madeAt = 0;
  private readonly ways = new Map<string, { at: number; list: Way[] }>();
  readonly W: number;
  readonly H: number;

  constructor(
    private readonly file: string,
    private readonly world: World,
    private readonly players: Players,
    private readonly sim: Pick<Sim, 'shipping' | 'trackAt' | 'trackCities' | 'trackVersion'>,
  ) {
    this.W = world.W;
    this.H = world.H;
    try {
      if (fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as { offers?: OfferRec[]; shipments?: Shipment[]; steel?: boolean; stocked?: unknown[] };
        this.offers = f.offers ?? [];
        this.shipments = f.shipments ?? [];
        // (saves from before hydrogen was made: `steel`, for the steel)
        this.stocked = [...(f.steel ? (['steel'] as const) : []), ...(f.stocked ?? []).filter(isGoodId)];
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
  }

  private save(): void {
    atomicWrite(
      this.file,
      JSON.stringify({ offers: this.offers, shipments: this.shipments, steel: this.stocked.includes('steel'), stocked: [...new Set(this.stocked)] }),
    );
  }
  reset(): void {
    this.offers = [];
    this.shipments = [];
    this.ways.clear();
    fs.rmSync(this.file, { force: true });
  }

  // ---- the network (NetWorld) ----
  /** Every Grand Central and container terminal: its owner, a tile of its track, and whether it has power. */
  private allStations(): (Station & { powered: boolean })[] {
    return this.world.buildings.list().flatMap((b) => {
      const def = CUSTOM_BUILDINGS[b.kind],
        terminal = isTerminal(b.kind);
      if (!terminal && b.kind !== 'grandcentral') return [];
      const c = chunkOf(b.x + 1, b.y + 1),
        owner = this.players.ownerOf(c.cx, c.cy);
      if (!owner || owner.monument) return [];
      const powered = (this.world.get(b.x + 1, b.y + 1) & PWRBIT) !== 0;
      return [{ ownerId: owner.id, x: b.x + (def.w >> 1), y: b.y + def.railRow!, powered, ...(terminal ? { terminal } : {}) }];
    });
  }
  stations(): Station[] {
    return this.allStations().filter((s) => s.powered);
  }
  /** The powered Grand Centrals, for the passenger trains (passengers.ts). */
  passengerStops(): PassengerStop[] {
    return this.stations().flatMap((s) => (s.terminal ? [] : [{ cityName: cityOf(this.players.players.get(s.ownerId)!), x: s.x, y: s.y }]));
  }
  get trackVersion(): number {
    return this.sim.trackVersion;
  }
  ports() {
    return this.sim.shipping.ports;
  }
  routes() {
    return this.sim.shipping.routes;
  }
  track(x: number, y: number): number | undefined {
    return this.sim.trackAt(x, y);
  }
  joined(x: number, y: number, nx: number, ny: number): boolean {
    return railJoined(this.world, x, y, nx, ny);
  }
  /** The ways from p's city to the others: worked out now (`fresh`: a purchase), or lately. */
  private waysOf(p: PlayerRecord, fresh = false, now = Date.now()): Way[] {
    const had = this.ways.get(p.id);
    if (had && !fresh && now - had.at < WAYS_MS) return had.list;
    // (a monument's port still lets goods through, but nobody trades there)
    const list = waysFrom(this, p.id).filter((w) => {
      const q = this.players.players.get(w.cityId);
      return q && !q.monument && q.chunks.length > 0;
    });
    this.ways.set(p.id, { at: now, list });
    return list;
  }
  /** Why p's city has no one to trade with: what's the matter with each of its seaport and its Grand Central. */
  private why(p: PlayerRecord): NoTrade[] {
    const out: NoTrade[] = [];
    const ports = this.ports().filter((q) => q.ownerId === p.id);
    if (ports.length) out.push('noRoutes');
    else if (this.hasSeaport(p)) out.push(this.seaportPowered(p) ? 'noRoutes' : 'portPower');
    for (const st of this.allStations().filter((q) => q.ownerId === p.id)) {
      const cities = st.powered ? this.sim.trackCities(st.x, st.y) : [];
      out.push(!st.powered ? (st.terminal ? 'terminalPower' : 'stationPower') : cities.some((id) => id !== p.id) ? 'noStationThere' : 'noTrack');
    }
    return out.length ? [...new Set(out)] : ['noStation'];
  }
  private *seaportsOf(p: PlayerRecord): Generator<number> {
    for (const key of p.chunks) {
      const { cx, cy } = parseChunkKey(key);
      for (let y = cy * CHUNK; y < (cy + 1) * CHUNK; y++)
        for (let x = cx * CHUNK; x < (cx + 1) * CHUNK; x++) {
          const v = this.world.get(x, y);
          if (v & ZONEBIT && (v & LOMASK) === PORT) yield v;
        }
    }
  }
  private hasSeaport(p: PlayerRecord): boolean {
    return !this.seaportsOf(p).next().done;
  }
  private seaportPowered(p: PlayerRecord): boolean {
    for (const v of this.seaportsOf(p)) if (v & PWRBIT) return true;
    return false;
  }

  // ---- stock ----
  /** What p's city has offered and has coming of `good`, kg: its tanks keep room for it. */
  spokenFor(id: string, good: GoodId): number {
    let kg = 0;
    for (const o of this.offers) if (o.sellerId === id && o.good === good) kg += o.kg;
    for (const s of this.shipments) if (s.toId === id && s.good === good) kg += s.kg;
    return kg;
  }
  room(p: PlayerRecord, good: GoodId): number {
    return Math.max(0, cityHolds(good, p.stats.built) - (p.goods?.[good] ?? 0) - this.spokenFor(p.id, good));
  }

  // ---- what a mayor sees ----
  info(p: PlayerRecord): MarketInfo {
    const ways = this.waysOf(p);
    const far = new Map(ways.map((w) => [w.cityId, w]));
    const offers: MarketOffer[] = [];
    for (const o of this.offers) {
      const seller = this.players.players.get(o.sellerId),
        way = far.get(o.sellerId);
      if (!seller || (seller !== p && !way)) continue;
      offers.push({ ...o, cityName: cityOf(seller), mayor: seller.name, color: seller.color, ...(way ? { ms: this.time(way) } : {}) });
    }
    offers.sort((a, b) => a.price - b.price || (a.ms ?? 0) - (b.ms ?? 0));
    const links = new Map<string, TradeLink>();
    for (const w of ways) for (const l of w.legs) links.set(l.pts.join(), { mode: l.mode, pts: l.pts });
    const home = this.home(p, ways);
    const stock: GoodsStock = {},
      room: GoodsStock = {};
    for (const id of MARKET_GOOD_IDS) {
      stock[id] = p.goods?.[id] ?? 0;
      room[id] = this.room(p, id);
    }
    return {
      stock,
      room,
      offers,
      cities: [
        { id: p.id, cityName: cityOf(p), mayor: p.name, color: p.color, ...home, ms: 0 },
        ...ways.map((w) => {
          const q = this.players.players.get(w.cityId)!;
          return { id: q.id, cityName: cityOf(q), mayor: q.name, color: q.color, x: w.x, y: w.y, ms: this.time(w) };
        }),
      ],
      links: [...links.values()],
      // (with others to trade with, only what is broken: a station without power)
      why: this.why(p).filter((w) => !ways.length || w.endsWith('Power')),
    };
  }
  /** Where p's city is on the network: where its goods leave from, else its first plot. */
  private home(p: PlayerRecord, ways: readonly Way[]): { x: number; y: number } {
    const pts = ways[0]?.legs[0]?.pts;
    if (pts) return { x: pts[0], y: pts[1] };
    const { cx, cy } = parseChunkKey(p.chunks[0] ?? '0,0');
    return { x: (cx + 0.5) * CHUNK, y: (cy + 0.5) * CHUNK };
  }
  private time(w: Way): number {
    return Math.round(w.ms / config.tradeSpeed);
  }

  // ---- what a mayor does (each returns why not, or null) ----
  offer(p: PlayerRecord, good: GoodId, kg: number, price: number): string | null {
    const T = copy.market;
    if (!isMarketGood(good)) return T.notInStock;
    if (!(kg >= GOODS[good].step - 1e-9)) return T.badAmount;
    if (!Number.isInteger(price) || price < 1 || price > PRICE_MAX) return T.badPrice;
    const had = p.goods?.[good] ?? 0;
    if (kg > had + GOODS[good].step / 2) return T.notInStock;
    if (this.offers.filter((o) => o.sellerId === p.id).length >= OFFERS_MAX) return T.tooManyOffers(OFFERS_MAX);
    kg = Math.min(kg, had);
    p.goods = addGood(p.goods, good, -kg);
    madeStats(p);
    this.offers.push({ id: crypto.randomUUID(), sellerId: p.id, good, kg, price });
    this.kept();
    log(`market: ${p.name} (${p.cityName}) offers ${GOODS[good].fmt(kg)} of ${good} at $${price}`);
    return null;
  }
  cancel(p: PlayerRecord, id: string): string | null {
    const o = this.offers.find((x) => x.id === id && x.sellerId === p.id);
    if (!o) return copy.market.gone;
    this.offers = this.offers.filter((x) => x !== o);
    p.goods = addGood(p.goods, o.good, o.kg);
    madeStats(p);
    this.kept();
    return null;
  }
  buy(p: PlayerRecord, id: string, kg: number, now = Date.now()): string | null {
    const T = copy.market;
    const o = this.offers.find((x) => x.id === id),
      seller = o && this.players.players.get(o.sellerId);
    if (!o || !seller || seller === p) return T.gone;
    const def = GOODS[o.good];
    if (!(kg >= def.step - 1e-9) && kg < o.kg) return T.badAmount;
    if (kg > o.kg + def.step / 2) return T.onlyLeft(def.fmt(o.kg));
    // (no crumbs left behind)
    if (o.kg - kg < def.step / 2) kg = o.kg;
    const room = this.room(p, o.good);
    if (kg > room + 1e-9) return T.noRoom(def.fmt(room));
    const cost = Math.round(kg * o.price);
    if (p.funds < cost) return T.noFunds(dollars(cost));
    // (the way from them to here, as it is now)
    const way = this.waysOf(seller, true, now).find((w) => w.cityId === p.id);
    if (!way) return T.noWay;
    spend(p, 'goodsBought', cost);
    earn(seller, 'goodsSold', cost);
    o.kg -= kg;
    if (o.kg <= 1e-9) this.offers = this.offers.filter((x) => x !== o);
    const s: Shipment = {
      id: crypto.randomUUID(),
      good: o.good,
      kg,
      fromId: seller.id,
      toId: p.id,
      fromCity: cityOf(seller),
      toCity: cityOf(p),
      legs: legsAt(way, now),
    };
    this.shipments.push(s);
    this.kept();
    log(`market: ${p.name} (${p.cityName}) bought ${def.fmt(kg)} of ${o.good} from ${seller.name} (${seller.cityName}) for ${dollars(cost)}`);
    // (a click follows it; once it's there, goes to the buyer's end of the way, or the seller's)
    const open = { shipment: s.id };
    this.toast({ playerId: p.id, kind: 'success', msg: T.bought(def.fmt(kg), def.name, s.fromCity), open, at: this.endOf(s, true) });
    this.toast({ playerId: seller.id, kind: 'success', msg: T.sold(s.toCity, def.fmt(kg), def.name, dollars(cost)), open, at: this.endOf(s, false) });
    this.changed();
    return null;
  }

  /** Every city's industry makes its goods (steel, hydrogen), as far as there is room for them: also while its mayor
   *  is away. */
  private makeGoods(now: number): void {
    if (now - this.madeAt < MAKE_STEP_MS) return;
    const days = this.madeAt ? Math.min(60_000, now - this.madeAt) / 86_400_000 : 0; // (after a long pause: a minute's)
    this.madeAt = now;
    const first = MADE_GOOD_IDS.filter((id) => GOODS[id].startWith && !this.stocked.includes(id));
    this.stocked.push(...first);
    for (const p of this.players.players.values()) {
      if (p.monument || !p.chunks.length) continue;
      // (a city with a spaceport gets its first rocket fuel, once)
      if (!p.fuelled && (p.stats.built?.spaceport ?? 0) > 0) {
        p.goods = withFirstFuel(p.goods);
        p.fuelled = true;
      }
      for (const id of MADE_GOOD_IDS) {
        if (first.includes(id) && (p.stats.built?.spaceport ?? 0) > 0) p.goods = { ...p.goods, [id]: Math.max(p.goods?.[id] ?? 0, GOODS[id].startWith!) };
        const more = Math.min(madeDay(id, p.stats.indPop ?? 0) * days, this.room(p, id));
        if (more > 0) p.goods = addGood(p.goods, id, more);
      }
      madeStats(p);
    }
    this.players.progress = true;
    if (first.length) this.kept();
  }

  /** The tile shipment s ends at (`last`), or starts from. */
  private endOf(s: Shipment, last: boolean): NewsAt {
    const pts = last ? s.legs[s.legs.length - 1].pts : s.legs[0].pts,
      i = last ? pts.length - 2 : 0;
    return { x: Math.floor(((pts[i] % this.W) + this.W) % this.W), y: Math.floor(pts[i + 1]) };
  }

  /** What has arrived is its buyer's. */
  tick(now = Date.now()): void {
    this.makeGoods(now);
    const here = this.shipments.filter((s) => shipmentArrives(s) <= now);
    if (!here.length) return;
    this.shipments = this.shipments.filter((s) => !here.includes(s));
    const news = new Set<PlayerRecord>();
    for (const s of here) {
      const p = this.players.players.get(s.toId);
      if (!p) continue;
      const def = GOODS[s.good];
      p.goods = addGood(p.goods, s.good, s.kg);
      // a city's first helium 3, bought, is its helium 3 milestone as its own mine's would be (helium3.ts)
      const first = s.good === 'he3' && !p.helium3;
      if (first) {
        p.helium3 = true;
        refreshMilestoneStats(p);
      }
      log(`market: ${def.fmt(s.kg)} of ${s.good} arrived at ${p.cityName}`);
      news.add(p);
      const from = this.players.players.get(s.fromId);
      if (from?.chunks.length) news.add(from);
      this.toast({
        playerId: p.id,
        kind: 'success',
        msg: copy.market.arrived(def.fmt(s.kg), def.name, s.fromCity, first && isResearched('fusion', this.players.science)),
        at: this.endOf(s, true),
      });
    }
    // a city's first trade, bought or sold, brings it the container terminal
    for (const p of news) {
      if (p.traded) continue;
      p.traded = true;
      refreshMilestoneStats(p);
      this.toast({ playerId: p.id, kind: 'success', msg: copy.market.terminalNews });
    }
    this.kept();
    this.changed();
  }

  /** Mayor p's city is gone: its offers, and what was on its way to it. */
  cityEnded(p: PlayerRecord): void {
    const n = this.shipments.length;
    this.offers = this.offers.filter((o) => o.sellerId !== p.id);
    this.shipments = this.shipments.filter((s) => s.toId !== p.id);
    this.ways.clear();
    this.save();
    if (this.shipments.length !== n) this.changed();
  }

  private kept(): void {
    this.players.dirty = true;
    this.save();
  }
}

/** A way's legs, leaving at `now` (once loaded, from a terminal): each as the last gets in, with the time to move the
 *  goods across. */
export function legsAt(way: Pick<Way, 'legs'>, now: number, speed = config.tradeSpeed): ShipmentLeg[] {
  let t = now;
  const dock = (d: WayLeg['load']): Dock | undefined => d && { ...d, ms: Math.round(TERMINAL_TRANSFER_MS / speed) };
  return way.legs.map(({ mode, pts, ms, from, load, unload }, i) => {
    t += (load || (i > 0 && way.legs[i - 1].unload) ? TERMINAL_TRANSFER_MS : i > 0 ? TRANSFER_MS : 0) / speed;
    const depart = Math.round(t);
    t += ms / speed;
    return {
      mode,
      pts,
      depart,
      arrive: Math.round(t),
      ...(from ? { from } : {}),
      ...(load ? { load: dock(load) } : {}),
      ...(unload ? { unload: dock(unload) } : {}),
    };
  });
}
