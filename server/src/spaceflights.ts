// Every flight in space (docs/rockets.md): the Moon base landers out to their bases and home again, the probe, the
// weather and communications satellites (at work too, as long as they last), crewed orbit and the Mars probe. One
// store, kept with the Earth's save (flights.json), with the times each flight's steps come at: the failed climb, the
// arrival in orbit round where it's going (a lander: lunar orbit), the arrival there, the end of its stay and the end
// of its flight. What a step does is its mission's (FlightSteps): moonbases.ts for the landers (a touchdown, a
// splashdown with crew and helium 3, a crash), launches.ts for the rest (orbit, science, milestones, splashdown).
// Everyone sees every flight in one shape (FlightInfo, ServerMsg 'moonBases').
//
// Saves from before the store (Dec 14) had the landers in moonbases.json (each base's missions and homeward) and the
// other flights in launches.json: those modules hand them over as they load (adopt), and save without them.
import fs from 'node:fs';
import {
  FAIL_AFTER_MS,
  BURST_MS,
  FAIL_LEAST_MS,
  type BurstInfo,
  FLIGHT_MS,
  HOP_MS,
  MISSIONS,
  MISSION_SPEED,
  SPACEPORT_COOLDOWN_MS,
  arrivesAt,
  type FlightInfo,
  type GoodsStock,
  type Manifest,
  type MissionKind,
  type PadWait,
  type NewsAt,
  type ToastOpen,
  SUPPLY_IDS,
  TICK_MS,
  manifestFromUnits,
  homeward,
  hops,
  padOf,
  splashOf,
  tripOf,
  type FlightPlace,
  type Landfall,
  type Spot,
  type WorldId,
} from '@globalcity/shared';
import { atomicWrite } from './persist.ts';
import { config } from './config.ts';
import { log, warn } from './util.ts';

/** The save's version: 3 since flights have their places (Dec 24); 2 since supplies are goods, by the kg (Dec 21); none
 *  before. */
const SAVE_V = 3;

/** A flight as kept. Times as FlightInfo's (ms epoch, at the server's pace when it flew). */
export interface FlightRec {
  id: string;
  kind: MissionKind;
  /** its city's mayor; null: a lander flying home from a base whose city is gone */
  ownerId: string | null;
  launchAt: number;
  arriveAt: number;
  leaveAt: number | null;
  endAt: number | null;
  /** it fails on its climb (rolled at launch, kept from everyone till it happens) */
  fails?: boolean;
  /** where it goes (places.ts; a lander's spot on the Moon is its base's to say: describe) */
  from: FlightPlace;
  to: FlightPlace;
  /** where crew in orbit splash down after their stay (splash.ts) */
  back?: FlightPlace;
  /** a communications satellite's place in the geostationary ring (longitude, degrees: geoSlot) */
  slot?: number;
  /** the asteroid it was sent to (asteroids.ts AsteroidInfo id) */
  rock?: number;
  /** crew aboard (absent: none, or as many as its mission flies: MISSIONS crew) */
  crew?: number;
  // ---- a Moon base lander's (moonbases.ts) ----
  /** its base's id */
  base?: string;
  /** its base's launch number, 1 for the first (flying home: the launch it came on; 0 unknown) */
  n?: number;
  /** what it carries out */
  manifest?: Manifest;
  /** flying home: the goods aboard, kg, and how much of it had come from the Earth (not its base's own: he3Home) */
  goods?: GoodsStock;
  fromEarth?: GoodsStock;
  /** the pad it will land on (its key); absent for the first lander, which lands bare */
  landPad?: string;
  /** no free pad when it flew: it lands on the bare ground beside the base, and may crash */
  bare?: boolean;
  /** another city's lander (ownerId's), sent to `base` as its crew was stranded; and that city as it was then */
  rescue?: { cityName: string; mayor: string; color: string };
  /** its city as it was, when that is gone and it flies on (ownerId null) */
  city?: { cityName: string; mayor: string; color: string };
  /** the share of the usual time it takes, fixed at launch (a lander tracked by its base's radio dish: lunar.ts
   *  TRACKED_TRIP); absent: all of it */
  trip?: number;
  // ---- what has happened to it so far, so each step's effects come once ----
  /** in orbit round where it's going (a lander: lunar orbit) */
  near?: boolean;
  arrived?: boolean;
  left?: boolean;
  /** a Mars rover waiting in orbit: when its mayor was last reminded to land it (launches.ts remindRovers) */
  reminded?: number;
}

/** A flight as saved before it had its places: which way it went was told by what else it had. */
export type OldFlight = Omit<FlightRec, 'from' | 'to' | 'back'> & {
  pad?: Spot;
  splash?: Spot;
  home?: boolean;
  hop?: boolean;
  liftoff?: Spot;
  marsUp?: Spot;
};
/** Flight `f`, saved before (or since: as it is), with its places. */
export function withPlaces(f: OldFlight | FlightRec): FlightRec {
  if ('from' in f) return f;
  const { pad, splash, home, hop, liftoff, marsUp, ...rest } = f;
  const on = (w: WorldId, at?: Spot): FlightPlace => ({ on: w, ...(at ? { at } : {}) });
  if (f.kind === 'lander') return { ...rest, from: home || hop ? on('moon', liftoff) : on('earth', pad), to: home ? on('earth', splash) : on('moon') };
  // (a crew home from Mars had its flight out's times, all but the last past)
  if (marsUp)
    return {
      ...rest,
      from: on('mars', marsUp),
      to: on('earth', splash),
      arriveAt: f.endAt ?? f.arriveAt,
      leaveAt: null,
      endAt: null,
      arrived: false,
      left: false,
    };
  return { ...rest, ...tripOf(f.kind, pad, splash) };
}
/** What a mission does at each step of its flights. A step that ends a flight drops it (SpaceFlights.drop) before
 *  its effects, so that they see the flight gone. */
export interface FlightSteps {
  /** its climb failed: it's gone (dropped before this) */
  failed?(f: FlightRec, now: number): void;
  /** in orbit round where it's going, on its way to arriving there (a lander: lunar orbit) */
  near?(f: FlightRec, now: number): void;
  /** it got there. False: not yet (a base's first lander waits in lunar orbit for its mayor to pick a plot), asked
   *  again each tick. A flight that ends there (a lander down) is dropped by the step itself. */
  arrived?(f: FlightRec, now: number): boolean | void;
  /** its stay is over (a probe re-enters; crew fire their engine for home) */
  left?(f: FlightRec, now: number): void;
  /** its flight is over (splashdown): it's gone (dropped before this) */
  ended?(f: FlightRec, now: number): void;
  /** its city as everyone sees it now (and a lander's base's plot, and where on it the lander comes
   *  down; a Venus ship's landers) */
  describe(f: FlightRec): Pick<FlightInfo, 'cityName' | 'mayor' | 'color' | 'cx' | 'cy' | 'venus' | 'marsLand'> & { crew?: number; land?: Spot };
}

/** News of flight `f`: a click follows it while it flies, else goes to where it came down (its capsule at sea) or
 *  left from (its spaceport, where a failed one's debris fell). */
export function flightNews(f: Pick<FlightRec, 'id' | 'from' | 'to' | 'back'>): { open: ToastOpen; at?: NewsAt } {
  const at = splashOf(f) ?? padOf(f);
  return { open: { flight: f.id }, ...(at ? { at: { x: at.x, y: at.y } } : {}) };
}

export class SpaceFlights {
  private flights: FlightRec[] = [];
  /** the spaceports waiting for their next rocket, one a mayor (those that have it by now go with the next launch).
   *  Kept apart from the flights: one that fails on its climb is gone long before. */
  private waits: PadWait[] = [];
  private readonly steps = new Map<MissionKind, FlightSteps>();
  /** the list changed by a step (everyone hears: ServerMsg 'moonBases') */
  changed: () => void = () => {};

  /** file: where they are saved. */
  constructor(private readonly file: string) {
    try {
      if (fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as { v?: number; flights?: FlightRec[]; pads?: PadWait[] };
        this.flights = (f.flights ?? []).map(withPlaces);
        const old = (f.v ?? 1) < SAVE_V;
        // (saves from before the goods market: helium 3 was all a lander brought)
        for (const r of this.flights as (FlightRec & { he3?: number })[]) {
          if (r.he3) r.goods = { he3: r.he3 };
          delete r.he3;
        }
        this.waits = f.pads ?? [];
        // (saves from before supplies were goods, Dec 21: a lander's supplies by the 100 kg)
        if ((f.v ?? 1) < 2) this.fromUnits(this.flights);
        if (old) this.save();
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
    this.retime();
  }

  /** Mission `kinds` take their flights' steps from `s`. */
  on(kinds: readonly MissionKind[], s: FlightSteps): void {
    for (const k of kinds) this.steps.set(k, s);
  }

  save(): void {
    atomicWrite(this.file, JSON.stringify({ v: SAVE_V, flights: this.flights, pads: this.waits }));
  }

  /** Every flight, in the order they flew. */
  all(): readonly FlightRec[] {
    return this.flights;
  }
  /** Mayor `id`'s flight that lifted off last (what their liftoff news follows). */
  newestOf(id: string): FlightRec | undefined {
    let best: FlightRec | undefined;
    for (const f of this.flights) if (f.ownerId === id && (!best || f.launchAt >= best.launchAt)) best = f;
    return best;
  }
  has(f: FlightRec): boolean {
    return this.flights.includes(f);
  }

  /** Flight `f`, launched at `orderAt`, lifts off from its city's spaceport at its launchAt (counting down on the pad
   *  till then): the next rocket is on that pad SPACEPORT_COOLDOWN_MS later (sooner on a sped-up server, but not before
   *  this one is seen to leave). */
  launch(f: FlightRec, orderAt = f.launchAt): void {
    const wait = !config.rocketWait ? 0 : Math.round((SPACEPORT_COOLDOWN_MS * MISSION_SPEED) / Math.max(1e-6, config.missionSpeed));
    this.waits = this.waits.filter((w) => w.readyAt > orderAt && w.ownerId !== f.ownerId);
    if (f.ownerId)
      this.waits.push({
        ownerId: f.ownerId,
        launchAt: f.launchAt,
        readyAt: f.launchAt + Math.max(wait, config.liftoffMs),
        ...(orderAt < f.launchAt ? { orderAt } : {}),
        kind: f.kind,
      });
    this.add(f);
  }
  /** How long (ms) after `now` the next rocket is on mayor `id`'s pad; 0: it's there. */
  rocketWait(id: string, now: number): number {
    return Math.max(0, (this.waits.find((w) => w.ownerId === id)?.readyAt ?? 0) - now);
  }
  /** devFresh: mayor `id`'s next rocket is on the pad at once. */
  devNoWait(id: string): void {
    this.waits = this.waits.filter((w) => w.ownerId !== id);
  }
  /** The spaceports waiting for their next rocket at `now`. */
  pads(now: number): PadWait[] {
    return this.waits.filter((w) => w.readyAt > now);
  }

  /** The rockets lost on their climb moments before `now`, their pieces still falling. */
  bursts(now: number): BurstInfo[] {
    return this.lost.filter((b) => now < b.at + BURST_MS);
  }
  private lost: BurstInfo[] = [];
  /** the flights that get to an asteroid before the next tick, each with its timer */
  private readonly due = new Set<string>();

  /** A flight joins the others (one from a spaceport: launch). */
  add(f: FlightRec): void {
    this.flights.push(f);
    this.save();
  }
  /** Lander `f` lifts off from `from` for home, to splash down at `sea` at its arriveAt (either spot unknown: left out):
   *  the one way home, from a base on any world. */
  flyHome(f: Omit<FlightRec, 'id' | 'from' | 'to' | 'leaveAt' | 'endAt'>, from: Landfall, sea?: Spot | null): FlightRec {
    const rec: FlightRec = { id: crypto.randomUUID(), ...f, from, to: { on: 'earth', ...(sea ? { at: sea } : {}) }, leaveAt: null, endAt: null };
    this.add(rec);
    return rec;
  }
  /** Flight `f` is over (or lost). */
  drop(f: FlightRec): void {
    const n = this.flights.length;
    this.flights = this.flights.filter((x) => x !== f);
    if (this.flights.length !== n) this.save();
  }
  /** The flights `which` picks are over (a city gone). Returns how many. */
  dropWhere(which: (f: FlightRec) => boolean): number {
    const n = this.flights.length;
    this.flights = this.flights.filter((x) => !which(x));
    if (this.flights.length !== n) this.save();
    return n - this.flights.length;
  }

  /** Flights from an older save's file (moonbases.json, launches.json): taken in unless the store has them already
   *  (by id: the older file is saved without them after, and a crash between the two saves is no harm). Returns how
   *  many were new. */
  adopt(list: readonly (OldFlight | FlightRec)[]): number {
    const have = new Set(this.flights.map((f) => f.id));
    const add = list.filter((f) => !have.has(f.id)).map(withPlaces);
    if (!add.length) return 0;
    this.fromUnits(add);
    this.flights.push(...add);
    this.flights.sort((a, b) => a.launchAt - b.launchAt);
    log(`flights: ${add.length} taken over from an older save`);
    this.retime();
    this.save();
    return add.length;
  }

  /** Landers saved before supplies were goods (Dec 21): their supplies from packed units to kg. */
  private fromUnits(list: readonly FlightRec[]): number {
    let n = 0;
    for (const f of list)
      if (f.manifest && SUPPLY_IDS.some((id) => f.manifest![id])) {
        f.manifest = manifestFromUnits(f.manifest);
        n++;
      }
    if (n) log(`flights: ${n} landers' supplies now in kg`);
    return n;
  }

  /** Landers on their way out keep their launch time and take today's flight time (FLIGHT_MS: MISSION_SPEED may have
   *  changed since they flew), times the share it got at launch (`trip`). */
  private retime(): void {
    let any = false;
    for (const f of this.flights) {
      const flight = Math.max(Math.round(((hops(f) ? HOP_MS : FLIGHT_MS) * (f.trip ?? 1)) / Math.max(1e-6, config.missionSpeed)), config.liftoffMs);
      if (f.kind === 'lander' && !homeward(f) && f.arriveAt - f.launchAt !== flight) {
        log(`flights: lander launched ${new Date(f.launchAt).toISOString()} re-timed to ${Math.round(flight / 60_000)} min`);
        f.arriveAt = f.launchAt + flight;
        any = true;
      }
    }
    if (any) this.save();
  }

  /** Each flight's steps as their times come (a mission with no steps here, none). True when any came. */
  tick(now: number): boolean {
    let changed = false;
    for (const f of [...this.flights]) {
      const s = this.steps.get(f.kind);
      if (!s || !this.has(f)) continue;
      if (f.fails) {
        // (not before its rocket has left the flat map, where everyone sees it rise, and who follows it is in the space view)
        if (now < f.launchAt + Math.max(FAIL_AFTER_MS / Math.max(1e-6, config.missionSpeed), Math.min(FAIL_LEAST_MS, config.liftoffMs))) continue;
        this.lost = [...this.bursts(now), { f: this.info(f), at: now }];
        this.drop(f);
        s.failed?.(f, now);
        changed = true;
        continue;
      }
      if (!f.near && !f.arrived && f.kind === 'lander' && !homeward(f) && now >= arrivesAt(f)) {
        f.near = true;
        changed = true;
        s.near?.(f, now);
      }
      // (to an asteroid: to the moment, not at the next tick, by when the two are far apart again)
      if (f.rock !== undefined && !f.arrived && f.arriveAt > now && f.arriveAt - now < TICK_MS * 1.5 && !this.due.has(f.id)) {
        this.due.add(f.id);
        setTimeout(() => {
          this.due.delete(f.id);
          if (this.has(f)) this.tick(f.arriveAt);
        }, f.arriveAt - now).unref();
      }
      if (!f.arrived && now >= f.arriveAt) {
        if (s.arrived?.(f, now) === false) continue;
        changed = true;
        if (!this.has(f)) continue;
        f.arrived = true;
      }
      if (f.arrived && !f.left && f.leaveAt !== null && now >= f.leaveAt) {
        f.left = true;
        changed = true;
        s.left?.(f, now);
        if (!this.has(f)) continue;
      }
      if (f.left && f.endAt !== null && now >= f.endAt) {
        this.drop(f);
        s.ended?.(f, now);
        changed = true;
      }
    }
    if (changed) {
      this.save();
      this.changed();
    }
    return changed;
  }

  /** Flight `f` as everyone sees it. */
  info(f: FlightRec): FlightInfo {
    const d = this.steps.get(f.kind)?.describe(f) ?? { cityName: '', mayor: '', color: '#ffffff' };
    return {
      id: f.id,
      kind: f.kind,
      ownerId: f.ownerId,
      cityName: d.cityName,
      mayor: d.mayor,
      color: d.color,
      launchAt: f.launchAt,
      arriveAt: f.arriveAt,
      leaveAt: f.leaveAt,
      endAt: f.endAt,
      crew: f.crew ?? d.crew ?? (f.kind === 'lander' ? 0 : MISSIONS[f.kind].crew),
      from: f.from,
      to: d.land ? { on: 'moon', at: d.land } : f.to,
      ...(f.back ? { back: f.back } : {}),
      ...(f.slot !== undefined ? { slot: f.slot } : {}),
      ...(f.rock !== undefined ? { rock: f.rock } : {}),
      ...(d.venus ? { venus: d.venus } : {}),
      ...(d.marsLand ? { marsLand: d.marsLand } : {}),
      ...(f.kind === 'lander'
        ? {
            ...(f.rescue ? { rescue: true } : { n: f.n ?? (homeward(f) ? 0 : 1) }),
            bare: !!f.bare,
            cx: d.cx ?? null,
            cy: d.cy ?? null,
            ...(f.goods ? { goods: f.goods } : {}),
          }
        : {}),
    };
  }
  /** Every flight under way, and every satellite at work. */
  list(): FlightInfo[] {
    return this.flights.map((f) => this.info(f));
  }

  /** devReset: none. */
  reset(): void {
    this.flights = [];
    this.waits = [];
    fs.rmSync(this.file, { force: true });
  }
}
