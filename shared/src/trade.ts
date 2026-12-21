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
/** The least one offers or buys, and the step, kg. */
export const TRADE_STEP_KG = 0.1;
/** The most a mayor may ask, $ a kg. */
export const PRICE_MAX = 100_000_000;

export type TradeMode = 'rail' | 'sea';
/** One leg of a shipment's way: a train or a ship along `pts` (tiles, x0,y0,x1,y1,...; x may run past the world's edge
 *  where a ship crosses the date line), server clock ms. */
export interface ShipmentLeg {
  mode: TradeMode;
  pts: number[];
  depart: number;
  arrive: number;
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
export const shipmentArrives = (s: Pick<Shipment, 'legs'>): number => s.legs[s.legs.length - 1].arrive;

/** The point `d` tiles along a line, and the heading there (a unit vector). Before its start or past its end: null. */
export function alongLine(pts: readonly number[], d: number): { x: number; y: number; vx: number; vy: number } | null {
  if (d < 0) return null;
  for (let i = 2; i < pts.length; i += 2) {
    const dx = pts[i] - pts[i - 2],
      dy = pts[i + 1] - pts[i - 1],
      len = Math.hypot(dx, dy);
    if (!len) continue;
    if (d <= len) return { x: pts[i - 2] + (dx * d) / len, y: pts[i - 1] + (dy * d) / len, vx: dx / len, vy: dy / len };
    d -= len;
  }
  return null;
}
export function lineLength(pts: readonly number[]): number {
  let n = 0;
  for (let i = 2; i < pts.length; i += 2) n += Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
  return n;
}

/** The leg shipment `s` is on at `now`, and how far along it (tiles); null while it is being moved from one to the
 *  next, or done. */
export function shipmentAt(s: Shipment, now: number): { leg: ShipmentLeg; d: number; len: number } | null {
  const leg = s.legs.find((l) => l.depart <= now && now < l.arrive);
  if (!leg) return null;
  const len = lineLength(leg.pts);
  return { leg, len, d: ((now - leg.depart) / (leg.arrive - leg.depart)) * len };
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
export type NoTrade = 'noStation' | 'portPower' | 'stationPower' | 'noRoutes' | 'noTrack' | 'noStationThere';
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
