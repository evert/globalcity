// The goods market (server/src/market.ts): mayors offer goods at their own price to the cities they are linked with, by
// rail between Grand Centrals and by sea between seaports, directly or through other cities. What is bought travels
// there on a train and a container ship, which everyone sees, and is the buyer's once it arrives.
import type { GoodId, GoodsStock } from './goods.ts';

/** Trade trains and container ships go at half the speed of the map’s other trains and ships, tiles a second. */
export const TRADE_SPEED = { rail: 2, sea: 1 } as const;
/** Moving goods between a train and a ship, or from one ship to another, takes this long. */
export const TRANSFER_MS = 15_000;
/** No leg is shorter than this. */
export const LEG_MIN_MS = 15_000;
/** A seaport loads trains from track within this many tiles of it. */
export const PORT_RAIL_RANGE = 20;
/** Offers a city may have up at once. */
export const OFFERS_MAX = 10;
/** The most a mayor may ask, $ a kg or tonne. */
export const PRICE_MAX = 100_000_000;

export type TradeMode = 'rail' | 'sea';
/** One leg of a shipment's way: a train or a ship along `pts` (tiles, x0,y0,x1,y1,...; x may run past the world's edge
 *  where a ship crosses the date line), server clock ms. */
export interface ShipmentLeg {
  mode: TradeMode;
  pts: number[];
  depart: number;
  arrive: number;
  /** how far along `pts` it starts (tiles): a train standing in a terminal has its wagons behind it */
  from?: number;
  /** at a container terminal's dock before it leaves and after it arrives (terminal.ts): how long (ms), and which way a
   *  ship lies there */
  load?: Dock;
  unload?: Dock;
}
export interface Dock {
  ms: number;
  vx: number;
  vy: number;
  /** a ship's: how far it slides sideways between its berth's water and the quay (tiles; absent: a train's) */
  close?: number;
}
export interface Shipment {
  id: string;
  good: GoodId;
  kg: number;
  fromId: string;
  toId: string;
  fromCity: string;
  toCity: string;
  legs: ShipmentLeg[];
}
/** When its goods are there: unloaded, at a terminal. */
export function shipmentArrives(s: Pick<Shipment, 'legs'>): number {
  const last = s.legs[s.legs.length - 1];
  return last.arrive + (last.unload?.ms ?? 0);
}

/** The point `d` tiles along a line, and the heading there (a unit vector). Before its start or past its end: null. */
export function alongLine(pts: readonly number[], d: number): { x: number; y: number; vx: number; vy: number } | null {
  if (d < 0) return null;
  for (let i = 2; i < pts.length; i += 2) {
    const dx = pts[i] - pts[i - 2],
      dy = pts[i + 1] - pts[i - 1],
      len = Math.hypot(dx, dy);
    if (!len) continue;
    if (d <= len + (i === pts.length - 2 ? 1e-6 : 0)) return { x: pts[i - 2] + (dx * d) / len, y: pts[i - 1] + (dy * d) / len, vx: dx / len, vy: dy / len };
    d -= len;
  }
  return null;
}
export function lineLength(pts: readonly number[]): number {
  let n = 0;
  for (let i = 2; i < pts.length; i += 2) n += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  return n;
}

export interface ShipmentNow {
  leg: ShipmentLeg;
  /** how far along it (tiles), of `len` */
  d: number;
  len: number;
  /** standing at a terminal, loading or unloading */
  dock?: Dock;
}
/** Every train and ship shipment `s` has on the map at `now`: the one it is on; while it changes at a terminal both (from
 *  ship to ship: the one). */
export function shipmentCraft(s: Pick<Shipment, 'legs'>, now: number): ShipmentNow[] {
  const out: ShipmentNow[] = [];
  for (const [i, leg] of s.legs.entries()) {
    const { depart, arrive, load, unload, from = 0 } = leg;
    if (now < depart - (load?.ms ?? 0) || now >= arrive + (unload?.ms ?? 0)) continue;
    if (now >= arrive && s.legs[i + 1]?.mode === leg.mode) continue;
    const len = lineLength(leg.pts);
    if (now < depart) out.push({ leg, len, d: from, dock: load });
    else if (now >= arrive) out.push({ leg, len, d: len, dock: unload });
    else out.push({ leg, len, d: from + ((now - depart) / (arrive - depart)) * (len - from) });
  }
  return out;
}
/** The leg shipment `s` is on at `now`, and how far along it; null while it is being moved from one to the next, or done. */
export const shipmentAt = (s: Pick<Shipment, 'legs'>, now: number): ShipmentNow | null => shipmentCraft(s, now)[0] ?? null;
/** Where shipment `s` is at `now` (tiles; x may run past the world's edge): its train or ship, else the terminal it is
 *  moved over at, waits at to start, or was unloaded at. */
export function shipmentSpot(s: Pick<Shipment, 'legs'>, now: number): { x: number; y: number } {
  const at = shipmentAt(s, now),
    p = at && alongLine(at.leg.pts, at.d);
  if (p) return { x: p.x, y: p.y };
  let done: ShipmentLeg | null = null;
  for (const l of s.legs) if (now >= l.arrive) done = l;
  if (!done) return { x: s.legs[0].pts[0], y: s.legs[0].pts[1] };
  return { x: done.pts[done.pts.length - 2], y: done.pts[done.pts.length - 1] };
}

export interface MarketOffer {
  id: string;
  sellerId: string;
  cityName: string;
  mayor: string;
  color: string;
  good: GoodId;
  /** left, kg */
  kg: number;
  /** $ a kg */
  price: number;
  /** how long it takes to get here, ms; absent on my own */
  ms?: number;
}
/** Why a city has no one to trade with, one for each way it could: nothing to trade from; its seaport or station has no
 *  power; no ship route to another city's seaport; no track to another city; no Grand Central at the other end. */
export type NoTrade = 'noStation' | 'portPower' | 'stationPower' | 'terminalPower' | 'noRoutes' | 'noTrack' | 'noStationThere';
export interface TradeCity {
  id: string;
  cityName: string;
  mayor: string;
  color: string;
  /** where its goods come in (tiles) */
  x: number;
  y: number;
  /** the time there from me, ms (0: me) */
  ms: number;
}
export interface TradeLink {
  mode: TradeMode;
  pts: number[];
}
/** The market as a mayor sees it. */
export interface MarketInfo {
  /** in the city's stock, and the room left for more, kg */
  stock: GoodsStock;
  room: GoodsStock;
  /** mine, and those of the cities I'm linked with */
  offers: MarketOffer[];
  /** me first, then the cities I'm linked with, the nearest first */
  cities: TradeCity[];
  /** the legs of the ways there, each once */
  links: TradeLink[];
  /** with no one to trade with: why */
  why: NoTrade[];
}

/** A freight train: an engine and its wagons, this far apart (tiles, middle to middle). */
export const TRAIN_CARS = 5,
  CAR_GAP = 1.38;
