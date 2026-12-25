// The cities' rovers on Mars (docs/mars-rover.md, Phase 2). Each city has at most one: landed where its mayor picked,
// it runs the program its mayor last sent, one instruction when its time comes (FWD two real minutes), on the
// machine of rovervm.ts and the ground of marsground.ts. Every command (Land here, a program, Stop) reaches it a light
// time after it is sent; what it does is seen on the Earth as it happens (`seen` is its time: the delay is the
// commands' only, Dec 18). Its battery charges in
// the sun and its heaters drain it at night; bad failures wear it out, and a worn-out rover is lost, its wreck left for
// everyone to see. Once it has done all its goals the survey of its site is complete: it parks there for good (on the
// map, with its tracks) and the city may send another. Each landing has its survey report, kept by the city (the last
// REPORTS_A_CITY). Kept in marsrovers.json with every time it goes by, so a restart catches up where it was. Bounded:
// one working rover a city, its log, tracks and power readings rings, a few wrecks and parked rovers a city, reports.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import {
  AHEAD,
  AIR_SAMPLES,
  airCounts,
  HEAT_PER_H,
  MARS_GOAL_KINDS,
  ROVER_CAP,
  ROVER_LANDING_MS,
  roverMemory,
  SHIELD_DROP_MS,
  SHIELD_FALL_MS,
  MARS_TILE_KM,
  dropWhy,
  heatShieldAt,
  iceAt,
  marsGoalName,
  marsPlaces,
  marsApart,
  marsPlotKey,
  nearestFreePlot,
  ROVER_WORN,
  SPEC,
  WEAR,
  boot,
  goalsMet,
  halt,
  landingGoals,
  landingWhy,
  lightMs,
  marsGround,
  noProgress,
  offMap,
  airAt,
  daylightH,
  groundShare,
  hillHeight,
  latOf,
  siteIce,
  parse,
  programText,
  roverKit,
  size,
  step,
  sunAt,
  sunPower,
  wrapX,
  DY,
  MINE,
  SENSORS,
  copy,
  type GoalProgress,
  type Ground,
  type Heights,
  type Machine,
  type MarsGoal,
  type MarsGoalKind,
  type MarsCityInfo,
  type MarsRoverInfo,
  type MarsRoverStage,
  type MarsWreck,
  type MarsParked,
  type MarsPlace,
  type MarsShield,
  type AirSample,
  type SurveyReport,
  type MarsSite,
  type MyMarsRover,
  claimClash,
  plotOwner,
  type Program,
  type RoverLogEntry,
  type RoverStep,
} from '@globalcity/shared';
import { atomicWrite } from './persist.ts';
import { DRIVE_MS, LANDING_LEAD_MS, MarsBases, type Step } from './marsbase.ts';
import type { World } from './world.ts';
import type { PlayerRecord } from './players.ts';
import type { MoonBaseHooks } from './moonbases.ts';
import { log, warn } from './util.ts';

/** Pages hear of a landing this long before it is seen starting, so they show it from its start (the tick is a few
 *  seconds); they draw nothing of it till then (marsbase.ts). */
export { LANDING_LEAD_MS };

const MIN = 60_000,
  H = 3_600_000;
/** The battery and heaters are counted in steps this long. */
const SEG_MS = 10 * MIN;
/** The battery empty at night hurts it once a night at most. */
const NIGHT_GAP_MS = 12 * H;
/** What is kept of a rover: its log, its power readings (enough for the longest light time), tracks (tiles). */
export const LOG_MAX = 200,
  POWER_MAX = 12,
  TRACKS_MAX = 300;
/** A rover on the map is sent its steps (MarsRoverInfo.path) that ended this recently, and the one before: at most
 *  PATH_MAX. */
export const PATH_MS = 4_000,
  PATH_MAX = 10;
/** What a page is sent of the log. */
export const LOG_SENT = 40;
/** Wrecks kept: every city's (Dec 19, the user: all of them stay), the oldest going past this many in all. */
export const WRECKS_A_CITY = Infinity,
  WRECKS_MAX = 300;
/** Parked rovers (their surveys done, their tracks with them) kept: of each city, and in all. */
export const PARKED_A_CITY = 3,
  PARKED_MAX = 100;
/** Heat shields kept where they fell, a landing each, as wrecks: of each city, and in all. */
export const SHIELDS_A_CITY = 3,
  SHIELDS_MAX = 100;
/** Survey reports a city keeps (the oldest done ones go first; never the working rover's). */
export const REPORTS_A_CITY = 10;
/** Saved at most this often while rovers drive (and at once when a mayor does something). */
const SAVE_MS = 30_000;
/** At most this many instructions a rover runs in one go (a restart after a long time catches up over a few ticks). */
const STEPS_A_TICK = 20_000;

/** The instructions logged: all but labels and comments (never run; the sums, jumps and calls too, 0.1 s each, so the
 *  line running is always seen; the log is bounded, LOG_MAX). */
const OUT_THERE = { has: (op: string): boolean => op !== 'LABEL' && op !== 'NOTE' };

interface Rover {
  id: string;
  ownerId: string;
  cityName: string;
  color: string;
  /** on the ground: its landing over (ROVER_LANDING_MS after Land here reached it, a light time after it was sent) */
  landedAt: number;
  /** when Land here was sent (rovers landed before the landing was a delayed command have none) */
  landSent?: number;
  /** its pose, registers (P: the battery), the run */
  m: Machine;
  program: string;
  running: boolean;
  /** the running instruction is over then: the next one starts */
  busyUntil: number;
  /** too little battery for its line (Dec 20, the user: it goes on after a charge): the Wh it waits for, charging in
   *  the sun, looked at again every SEG_MS */
  need?: number;
  /** the battery and heaters are counted up to here */
  clock: number;
  /** charge and heat not yet a whole unit */
  frac: number;
  wear: number;
  lost: boolean;
  /** where the last LOOK was made from ("x,y,dir"), till the rover moves or turns */
  look: string | null;
  /** when the battery last ran out at night */
  nightAt: number;
  uplink: { program: string; at: number; arrives: number } | null;
  stop: { at: number; arrives: number } | null;
  goals: MarsGoal[];
  progress: GoalProgress;
  log: RoverLogEntry[];
  /** the programs it was sent, as they arrived (the last few): when seen */
  programs: { seen: number; text: string }[];
  /** battery readings as it charged or drained between instructions: at, seen, P, wear */
  power: [number, number, number, number][];
  /** tiles driven over: x, y, seen */
  tracks: number[];
  /** what of it everyone has been told of: the latest seen time told */
  told: number;
  /** the goals this rover has done, and when (its survey; the city's first are City.done) */
  met?: Partial<Record<MarsGoalKind, number>>;
  /** all its goals done: its survey complete. It works on (programs, its battery: works) till it joins the base */
  parked?: boolean;
  /** parked, it joined its city's base when the first cargo came down (marsbase.ts): it works there now, the base's */
  joined?: number;
  /** the nights it has seen: the one it is in (since), the longest over (ms) */
  nights?: { start: number | null; longest: number };
  /** where its heat shield fell (rovers landed before Dec 19 have none) */
  shield?: { x: number; y: number };
}
interface City {
  /** the goals done by any of its rovers, the first time, and when (on Mars): Phase 3's rewards */
  done: Partial<Record<MarsGoalKind, number>>;
  /** its survey reports, a landing each, the oldest first */
  reports?: SurveyReport[];
  /** its claimed base site (Phase 3): the report whose site it is, since when, and the city as it was then */
  claim?: { id: string; at: number; cityName: string; color: string; plot?: [number, number] };
}
interface SaveFile {
  rovers: Rover[];
  cities: Record<string, City>;
  wrecks: (MarsWreck & { ownerId: string; seen: number })[];
  parked?: (MarsParked & { ownerId: string })[];
  shields?: (MarsShield & { ownerId: string })[];
}
const H_PER_MS = 1 / 3_600_000;

/** A rover saved when what it did reached the Earth a light time late (before Dec 18): seen as it happened. */
function seenAsDone(r: Rover): Rover {
  const now = Date.now();
  for (const e of r.log) e.seen = e.at;
  for (const e of r.power) e[1] = e[0];
  for (const q of r.programs) q.seen = Math.min(q.seen, now);
  for (let i = 2; i < r.tracks.length; i += 3) r.tracks[i] = Math.min(r.tracks[i], now);
  return r;
}

/** Its landing, while the log has it. */
/** A rover's steps seen by `now` that ended within PATH_MS, and the one before (where it stood): none if none did. */
function pathOf(seen: readonly RoverLogEntry[], now: number): RoverStep[] | undefined {
  let i = seen.length;
  while (i > 0 && seen[i - 1].seen + seen[i - 1].ms >= now - PATH_MS) i--;
  if (i === seen.length) return undefined;
  return seen.slice(Math.max(0, i - 1, seen.length - PATH_MAX)).map((e) => ({ op: e.op, x: e.x, y: e.y, dir: e.dir, at: e.seen, ms: e.ms }));
}
const landOf = (r: Rover): RoverLogEntry | undefined => (r.log[0]?.op === 'LAND' ? r.log[0] : r.log.find((e) => e.op === 'LAND'));
const poseKey = (m: Machine): string => `${m.pose.x},${m.pose.y},${m.pose.dir}`;

/** The craters and valleys of Mars' places.json (data/world-mars), for the goals' names; none without it. */
export function readMarsPlaces(file: string): MarsPlace[] {
  try {
    if (fs.existsSync(file)) return marsPlaces((JSON.parse(fs.readFileSync(file, 'utf8')) as { places: [string, number, number, number, string][] }).places);
  } catch (e) {
    warn(`Could not read ${file}: ${(e as Error).message}`);
  }
  return [];
}
/** At most `each` of a city's (the newest) and `max` in all (the oldest go first). */
function bound<T extends { ownerId: string }>(list: T[], each: number, max: number): void {
  const mine = new Map<string, number>();
  for (let i = list.length - 1; i >= 0; i--) {
    const n = (mine.get(list[i].ownerId) ?? 0) + 1;
    mine.set(list[i].ownerId, n);
    if (n > each) list.splice(i, 1);
  }
  if (list.length > max) list.splice(0, list.length - max);
}

/** Rover r lost before all its goals were done: the city's next goes on with its survey. */
const unfinished = (r: Rover): boolean => r.lost && !r.goals.every((g) => r.met?.[g.kind] !== undefined);

export class MarsRovers {
  private readonly rovers = new Map<string, Rover>();
  private readonly cities = new Map<string, City>();
  private wrecks: SaveFile['wrecks'] = [];
  private parked: NonNullable<SaveFile['parked']> = [];
  private shields: NonNullable<SaveFile['shields']> = [];
  private readonly programs = new Map<string, Program>();
  private dirty = false;
  private savedAt = 0;
  hooks: Pick<MoonBaseHooks, 'toast'> & {
    /** mayor `id`'s rover changed, as seen from the Earth */
    mine(id: string): void;
    /** what everyone sees on the Mars map changed */
    map(): void;
    /** mayor `id`'s rover landed: their flight is over */
    landed(id: string): void;
    /** mayor `id`'s rover was sent Land here: their flight (still in orbit) has its landing now (landingOf) */
    landing(id: string): void;
    /** mayor `id`'s rover on its way (when it gets there), or in orbit; null: neither */
    flight(id: string): { arriveAt: number; arrived: boolean } | null;
    /** the claimed base sites changed */
    sites(): void;
    /** goals of mayor `id`'s city were done (as seen from the Earth): its rewards */
    goals(id: string): void;
    /** can mayor `id`'s city build on its base site (launches.ts canBuildMars), and has it a rover test yard? */
    canBuild(id: string): boolean;
    yard(id: string): boolean;
    /** mayor `id`'s city can build on Mars from now (the Base Building rockets, the yard's levels) */
    building(id: string): void;
  } = {
    toast: () => {},
    mine: () => {},
    map: () => {},
    landed: () => {},
    landing: () => {},
    flight: () => null,
    sites: () => {},
    goals: () => {},
    canBuild: () => true,
    yard: () => false,
    building: () => {},
  };

  /** the cities' bases on their claimed sites, once their surveys are complete (marsbase.ts) */
  readonly base: MarsBases;

  /** file: where it is saved (the bases beside it, marsbase.json); heights: the Mars map's (null: no Mars here, nothing
   *  lands); places: its craters and valleys (the goals' names) */
  /** the Mars map's heights (null: no Mars here), with the tiles cleared at the bases (everyone's: groundAt reads them) */
  readonly heights: Heights | null;
  /** mars: the Mars world, where the bases stand (null: none here) */
  constructor(
    private readonly file: string,
    heights: Heights | null,
    private readonly places: readonly MarsPlace[] = [],
    mars: { world: World } | null = null,
  ) {
    const cleared = new Set<number>();
    this.heights = heights && (Object.assign(Object.create(heights) as Heights, { cleared }) satisfies Heights);
    this.base = new MarsBases(path.join(path.dirname(file), 'marsbase.json'), mars, this.heights, cleared);
    this.base.marsHooks.site = (id) => this.claimedSite(id);
    this.base.marsHooks.adopt = (id, t) => this.adopt(id, t);
    this.base.marsHooks.roverAt = (x, y, not) => this.roverAt(x, y, not);
    this.base.marsHooks.crush = (at, t) => this.crush(at, t);
    this.base.marsHooks.movable = (x, y) => [...this.rovers.values()].some((r) => this.works(r) && r.m.pose.x === x && r.m.pose.y === y);
    this.base.marsHooks.moveOff = (at, t, way) => this.moveOff(at, t, way);
    this.base.marsHooks.sites = () => this.hooks.sites();
    this.base.marsHooks.plotOwner = (cx, cy) => plotOwner(this.sites(), cx, cy);
    try {
      if (fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as SaveFile;
        for (const r of f.rovers ?? []) this.rovers.set(r.ownerId, seenAsDone(r));
        // (rovers from before H, the way it faces, Dec 20)
        for (const r of this.rovers.values()) r.m.regs.H ??= r.m.pose.dir;
        // (rovers from before the battery was doubled, Dec 20: theirs is too)
        for (const r of this.rovers.values()) r.m.cap = ROVER_CAP;
        // (from before the End instruction, Dec 19: a run's end was logged as 'END')
        for (const r of this.rovers.values()) for (const e of r.log) if ((e.op as string) === 'END' && (e.why || e.line < 0)) e.op = 'DONE';
        for (const [id, c] of Object.entries(f.cities ?? {})) this.cities.set(id, c);
        this.wrecks = (f.wrecks ?? []).map((w) => ({ ...w, seen: w.at }));
        this.parked = f.parked ?? [];
        this.shields = f.shields ?? [];
        // (rovers from before the reports: theirs made from what they did)
        for (const r of this.rovers.values()) this.reportOf(r);
        // (from before Dec 19, the air by day and at night: as a list)
        for (const c of this.cities.values())
          for (const rep of c.reports ?? []) {
            const old = rep.air as unknown as AirSample[] | { day?: AirSample; night?: AirSample };
            if (!Array.isArray(old)) rep.air = [old.day, old.night].filter((a) => !!a).sort((a, b) => a.at - b.at);
          }
        for (const r of this.rovers.values()) this.recountAir(r);
        // (the shallow ice scrapped, Dec 20: a working rover's, not done, dropped; its other goals all done, it parks)
        for (const r of this.rovers.values()) {
          if (r.lost || r.parked || r.met?.ice !== undefined || !r.goals.some((g) => g.kind === 'ice')) continue;
          r.goals = r.goals.filter((g) => g.kind !== 'ice');
          this.dirty = true;
          if (r.goals.every((g) => r.met?.[g.kind] !== undefined)) this.park(r, Math.max(r.clock, r.landedAt));
        }
        // (cities whose rovers drilled a base site before claims, Dec 19: their first one claimed, if it can be)
        for (const [id, c] of this.cities) {
          if (c.claim) continue;
          const r = this.rovers.get(id);
          for (const rep of c.reports ?? []) if (rep.site && r && this.autoClaim(id, rep, rep.goals.site ?? rep.landedAt, r.cityName, r.color)) break;
        }
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
    // (rovers that joined a base from before the base engine, Dec 21, dropped: parked again at their sites)
    for (const r of this.rovers.values())
      if (r.joined !== undefined && !this.base.has(r.ownerId)) {
        delete r.joined;
        this.parked.push({
          ownerId: r.ownerId,
          cityName: r.cityName,
          color: r.color,
          x: r.m.pose.x,
          y: r.m.pose.y,
          dir: r.m.pose.dir,
          at: r.clock,
          tracks: [],
        });
        bound(this.parked, PARKED_A_CITY, PARKED_MAX);
        this.dirty = true;
      }
    this.movePlots();
  }

  private save(): void {
    const f: SaveFile = {
      rovers: [...this.rovers.values()],
      cities: Object.fromEntries(this.cities),
      wrecks: this.wrecks,
      parked: this.parked,
      shields: this.shields,
    };
    atomicWrite(this.file, JSON.stringify(f));
    this.dirty = false;
  }
  /** The last save (shutdown). */
  flush(): void {
    if (this.dirty) this.save();
    this.base.flush();
  }

  /** Is mayor id's survey complete: its base site claimed, and the survey of that site done (all its goals)? The base
   *  stage opens then (marsbase.ts), and no more rovers go to survey (Dec 20, the user). */
  surveyDone(id: string): boolean {
    const c = this.cities.get(id);
    if (!c?.claim) return false;
    // (with a base on the site already (a Base Building rocket, Dec 22), its rover lost before its survey was complete:
    // the next rover's survey completes it, the site staying where it is)
    return !!c.reports?.find((q) => q.id === c.claim!.id)?.done || (this.base.has(id) && !!c.reports?.some((q) => q.done));
  }
  /** Mayor id's survey rover, parked, joins their base at t (marsbase.ts hooks.adopt): its place and state; off this
   *  map's parked ones from now. */
  private adopt(id: string, t: number): { x: number; y: number; dir: 0 | 1 | 2 | 3; P: number; wear: number; tracks: number[] } | null {
    const r = this.rovers.get(id);
    if (!r || !r.parked || r.lost || r.joined !== undefined) return null;
    const i = this.parkedIndex(r);
    if (i >= 0) this.parked.splice(i, 1);
    // (what it ran, or what was on its way to it, over: a base machine from now)
    r.joined = t;
    r.running = false;
    r.uplink = r.stop = null;
    delete r.need;
    const tracks: number[] = [];
    for (let k = 0; k < r.tracks.length; k += 3) tracks.push(r.tracks[k], r.tracks[k + 1]);
    this.entry(r, t, 'JOIN', -1, 0);
    this.save();
    this.hooks.mine(id);
    this.hooks.map();
    return { x: r.m.pose.x, y: r.m.pose.y, dir: r.m.pose.dir, P: r.m.regs.P, wear: r.wear, tracks };
  }
  /** Mayor id's base site, once their survey is complete; null before. */
  baseSite(id: string): { x: number; y: number; w: number; h: number; plot?: [number, number] } | null {
    return this.surveyDone(id) ? this.claimedSite(id) : null;
  }
  /** Mayor id's claimed base site, its survey complete or not (the Base Building rockets go by it, Dec 22; launched,
   *  a base pins it: claim); null: none claimed. */
  claimedSite(id: string): { x: number; y: number; w: number; h: number; plot?: [number, number] } | null {
    const c = this.cities.get(id);
    const s = c?.claim && c.reports?.find((q) => q.id === c.claim!.id)?.site;
    return s ? { x: s.x, y: s.y, w: s.w, h: s.h, ...(c.claim!.plot ? { plot: c.claim!.plot } : {}) } : null;
  }

  /** Has mayor `id` a rover on Mars that is at work (as Mars knows: a lost one not, nor one parked, its survey done)?
   *  Without one, the city may send another (launches.ts). */
  hasRover(id: string): boolean {
    const r = this.rovers.get(id);
    return !!r && !r.lost && !r.parked;
  }
  /** Does rover r take programs and charge: on the ground and whole, its survey going on or done (Dec 21, the user:
   *  parked, it works on, without goals), till it joins the base (a base machine then). */
  private works(r: Rover): boolean {
    return !r.lost && r.joined === undefined;
  }
  /** A survey rover on (x, y) (x wrapped), but rover `not`: at work or parked, or its wreck. In a machine's way, as a
   *  rock is (Dec 22, the user: they bump into each other; marsbase.ts machineAt). */
  roverAt(x: number, y: number, not?: string): boolean {
    for (const r of this.rovers.values()) if (this.works(r) && r.id !== not && r.m.pose.x === x && r.m.pose.y === y) return true;
    for (let i = 0; i < this.parked.length; i++) {
      const q = this.parked[i];
      if (q.x !== x || q.y !== y) continue;
      // (a parked one at work: where it is now, above)
      const r = this.rovers.get(q.ownerId);
      if (!r || !this.works(r) || this.parkedIndex(r) !== i) return true;
    }
    for (const w of this.wrecks) if (w.x === x && w.y === y) return true;
    return false;
  }
  /** A lander came down on `at` at t (marsbase.ts touchdown): the survey rovers under it, at work or parked, are lost,
   *  wrecks; their mayors hear it. */
  private crush(at: { x: number; y: number; w: number; h: number }, t: number): void {
    const under = (x: number, y: number): boolean => wrapX(x - at.x) < at.w && y >= at.y && y < at.y + at.h;
    const told = (q: { ownerId: string; x: number; y: number }): void => {
      this.hooks.toast({ playerId: q.ownerId, kind: 'error', msg: copy.marsRover.news.crushed, at: { world: 'mars', x: q.x, y: q.y } });
      this.hooks.mine(q.ownerId);
      log(`${this.rovers.get(q.ownerId)?.cityName ?? q.ownerId}'s Mars rover is crushed at ${q.x},${q.y}`);
    };
    let any = false;
    for (const r of this.rovers.values()) {
      if (!this.works(r) || r.landedAt > t || !under(r.m.pose.x, r.m.pose.y)) continue;
      const i = this.parkedIndex(r);
      if (i >= 0) this.parked.splice(i, 1);
      r.wear = ROVER_WORN;
      this.checkLost(r, t, true);
      told({ ownerId: r.ownerId, x: r.m.pose.x, y: r.m.pose.y });
      any = true;
    }
    // (parked ones of before, done with)
    for (let i = this.parked.length - 1; i >= 0; i--) {
      const q = this.parked[i];
      if (!under(q.x, q.y)) continue;
      this.parked.splice(i, 1);
      this.wrecks.push({ ownerId: q.ownerId, cityName: q.cityName, color: q.color, x: q.x, y: q.y, dir: q.dir, at: t, seen: t });
      this.boundWrecks();
      told(q);
      any = true;
    }
    if (!any) return;
    this.dirty = true;
    this.save();
    this.hooks.map();
  }
  /** A landing pad is made on `at` at t (marsbase.ts zoneUp): the survey rovers on it, at work or parked, drive off
   *  it by the tiles `way` gives each, with their tracks. */
  private moveOff(at: { x: number; y: number; w: number; h: number }, t: number, way: (x: number, y: number, not: string) => Step[] | null): void {
    const under = (x: number, y: number): boolean => wrapX(x - at.x) < at.w && y >= at.y && y < at.y + at.h;
    let any = false;
    for (const r of this.rovers.values()) {
      if (!this.works(r) || r.landedAt > t || !under(r.m.pose.x, r.m.pose.y)) continue;
      const steps = way(r.m.pose.x, r.m.pose.y, r.id);
      if (!steps) continue;
      const i = this.parkedIndex(r);
      let s = t;
      for (const p of steps) {
        r.m.pose = { ...p };
        Object.assign(r.m.regs, { X: p.x, Y: p.y, H: p.dir });
        this.entry(r, s, 'FWD', -1, DRIVE_MS);
        s += DRIVE_MS;
        r.tracks.push(p.x, p.y, s);
        if (i >= 0) this.parked[i].tracks.push(p.x, p.y);
      }
      if (r.tracks.length > TRACKS_MAX * 3) r.tracks.splice(0, r.tracks.length - TRACKS_MAX * 3);
      if (i >= 0) {
        const q = this.parked[i];
        if (q.tracks.length > TRACKS_MAX * 2) q.tracks.splice(0, q.tracks.length - TRACKS_MAX * 2);
        Object.assign(q, { x: r.m.pose.x, y: r.m.pose.y, dir: r.m.pose.dir });
      }
      log(`${r.cityName}'s Mars rover drove off a new landing pad to ${r.m.pose.x},${r.m.pose.y}`);
      this.hooks.mine(r.ownerId);
      any = true;
    }
    if (!any) return;
    this.dirty = true;
    this.save();
    this.hooks.map();
  }
  /** Rover r's place in this.parked (its survey done; the last of its city's there), or -1. */
  private parkedIndex(r: Rover): number {
    if (!r.parked) return -1;
    let i = this.parked.length - 1;
    while (i >= 0 && this.parked[i].ownerId !== r.ownerId) i--;
    return i;
  }

  /** Mayor `id`'s rover's landing, while its flight is still in orbit (Land here sent, not down yet): the spot, when
   *  the landing the Mars map shows starts (Land here reaches it) and when it is down. */
  landingOf(id: string, now = Date.now()): { x: number; y: number; at: number; down: number } | null {
    const r = this.rovers.get(id),
      land = r && landOf(r);
    if (!r || !land || r.landSent === undefined || now >= r.landedAt) return null;
    return { x: land.x, y: land.y, at: r.landedAt - ROVER_LANDING_MS, down: r.landedAt };
  }

  // --- what the mayor does -------------------------------------------------------------------------------------------

  /** Mayor p's rover, in orbit, lands on (x, y). Why not, or null. */
  land(p: PlayerRecord, x: number, y: number, now = Date.now()): string | null {
    const f = this.hooks.flight(p.id);
    if (!this.heights || !f?.arrived || this.hasRover(p.id)) return copy.marsRover.cant.notInOrbit;
    x = wrapX(Math.round(x));
    y = Math.round(y);
    // (the last one lost before its survey was done: this one goes on with it, Dec 20. Its goals, what was done of them
    // and its report as they were; it comes down on any clear tile, no base site of its own)
    const old = this.rovers.get(p.id),
      resume = old && unfinished(old) ? old : null;
    let goals: MarsGoal[] | null;
    if (resume) {
      const why = dropWhy(this.heights, x, y);
      if (why) return copy.marsRover.cant.landing[why];
      goals = resume.goals;
    } else {
      goals = landingGoals(this.heights, x, y, this.places);
      if (!goals) return copy.marsRover.cant.landing[landingWhy(this.heights, x, y) ?? 'boxed'];
    }
    // (its heat shield falls there whether or not it is a goal: landingGoals made sure it can; going on with a survey,
    // where there is room for it, else by the rover)
    const sg = resume ? null : goals.find((g) => g.kind === 'shield'),
      shield = sg ? { x: sg.x, y: sg.y } : (heatShieldAt(this.heights, x, y) ?? { x, y });
    const m = boot({ x, y, dir: 1 }, {}, ROVER_CAP);
    m.end = 'pass';
    // (Land here reaches it a light time later, as a program does, and it comes down then: on the ground, its battery
    // and heaters and what it is sent count from then)
    const down = now + lightMs(now) + ROVER_LANDING_MS;
    const r: Rover = {
      id: resume?.id ?? crypto.randomUUID(),
      ownerId: p.id,
      cityName: p.cityName,
      color: p.color,
      landedAt: down,
      landSent: now,
      m,
      program: '',
      running: false,
      busyUntil: down,
      clock: down,
      frac: 0,
      wear: 0,
      lost: false,
      look: null,
      nightAt: 0,
      uplink: null,
      stop: null,
      goals,
      progress: resume ? { ...resume.progress, air: resume.progress.air.map((a) => [...a] as [number, number]) } : noProgress(),
      log: [],
      programs: [],
      power: [],
      tracks: [],
      told: now,
      met: resume ? { ...resume.met } : {},
      nights: { start: null, longest: resume?.nights?.longest ?? 0 },
      shield,
    };
    this.entry(r, down, 'LAND', -1, 0);
    // (on the map from when it hits the ground in the landing everyone sees)
    this.shields.push({ ownerId: p.id, ...shield, at: down - ROVER_LANDING_MS + SHIELD_DROP_MS + SHIELD_FALL_MS });
    bound(this.shields, SHIELDS_A_CITY, SHIELDS_MAX);
    this.rovers.set(p.id, r);
    this.cities.set(p.id, this.cities.get(p.id) ?? { done: {} });
    const rep = this.reportOf(r);
    // (its survey not over any more)
    if (resume) {
      delete rep.lost;
      delete rep.endAt;
    }
    log(`${p.name} (${p.cityName}) landed a rover on Mars at ${x},${y}${resume ? ', going on with its survey' : ''}`);
    // (its flight stays in orbit till it is down: the space view shows it go down, client/src/marsentry.ts)
    this.hooks.landing(p.id);
    this.save();
    this.hooks.mine(p.id);
    return null;
  }

  /** Mayor p sends their rover a program. Why not, or null. */
  uplink(p: PlayerRecord, text: string, now = Date.now()): string | null {
    const r = this.rovers.get(p.id);
    if (!r || !this.works(r)) return copy.marsRover.cant.noRover;
    if (r.uplink) return copy.marsRover.cant.onItsWay;
    const solved = Object.keys(p.roverYard ?? {}).map(Number);
    const { program, error } = parse(String(text), roverKit(solved));
    if (error >= 0) return copy.marsRover.cant.line(error + 1);
    if (!program.length) return copy.marsRover.cant.empty;
    const memory = roverMemory(solved);
    if (size(program) > memory) return copy.marsRover.cant.memory(memory);
    r.uplink = { program: programText(program), at: now, arrives: Math.max(r.landedAt, now + lightMs(now)) };
    this.save();
    this.hooks.mine(p.id);
    return null;
  }

  /** Mayor p sends their rover Stop. */
  stop(p: PlayerRecord, now = Date.now()): string | null {
    const r = this.rovers.get(p.id);
    if (!r || !this.works(r)) return copy.marsRover.cant.noRover;
    r.stop ??= { at: now, arrives: Math.max(r.landedAt, now + lightMs(now)) };
    this.save();
    this.hooks.mine(p.id);
    return null;
  }

  // --- time going by -------------------------------------------------------------------------------------------------

  /** Is any rover running, or a command or a landing on its way? (Then the game ticks Mars every second.) */
  busy(now = Date.now()): boolean {
    for (const r of this.rovers.values()) if (this.works(r) && (r.running || r.uplink || r.stop || r.landedAt > now - ROVER_LANDING_MS)) return true;
    return this.base.busy();
  }

  /** Every rover's instructions as their times come, and what reaches the Earth told. */
  tick(now = Date.now()): void {
    let map = false;
    for (const r of this.rovers.values()) {
      // (down: its flight is over. Not the city's next one, in orbit as this one is parked or lost)
      if (!r.lost && !r.parked && now >= r.landedAt && this.hooks.flight(r.ownerId)) this.hooks.landed(r.ownerId);
      if (this.works(r)) {
        this.advance(r, now);
        // (parked, at work: its place among the parked kept where it is, for when it stops being drawn as working)
        const i = this.parkedIndex(r);
        if (i >= 0) Object.assign(this.parked[i], { x: r.m.pose.x, y: r.m.pose.y, dir: r.m.pose.dir });
      }
      if (this.tell(r, now)) {
        map = true;
        this.hooks.mine(r.ownerId);
      }
    }
    if (map) this.hooks.map();
    this.base.tick(now);
    if (this.dirty && now - this.savedAt >= SAVE_MS) {
      this.savedAt = now;
      this.save();
    }
  }

  /** Rover r up to `now`: its battery and heaters, what arrives, its instructions. */
  private advance(r: Rover, now: number): void {
    for (let n = 0; n < STEPS_A_TICK && !r.lost; n++) {
      const tStep = r.running ? r.busyUntil : Infinity,
        tUp = r.uplink?.arrives ?? Infinity,
        tStop = r.stop?.arrives ?? Infinity;
      const next = Math.min(tStep, tUp, tStop);
      if (next > now) {
        this.charge(r, now);
        return;
      }
      this.charge(r, next);
      if (next === tStop) {
        r.stop = null;
        if (r.running) {
          halt(r.m, 'stop');
          r.running = false;
        }
        delete r.need;
        this.entry(r, next, 'STOP', r.m.pc, 0, { why: 'stop' });
      } else if (next === tUp) {
        const u = r.uplink!;
        r.uplink = null;
        const old = r.m.regs;
        r.m = boot(r.m.pose, {}, ROVER_CAP);
        Object.assign(r.m.regs, { P: old.P, L: old.L, D: old.D });
        r.program = u.program;
        delete r.need;
        this.programs.delete(r.id);
        r.running = true;
        r.busyUntil = next;
        this.entry(r, next, 'UP', 0, 0);
        r.programs.push({ seen: next, text: u.program });
        if (r.programs.length > 4) r.programs.shift();
      } else this.run(r, next);
      this.dirty = true;
    }
  }

  /** The battery from r.clock to `to`: the sun charges a rover with no program, the heaters drain it at night; empty
   *  at night, it is hurt. */
  private charge(r: Rover, to: number): void {
    const { x, y } = r.m.pose;
    while (r.clock < to) {
      const end = Math.min(to, r.clock + SEG_MS),
        mid = (r.clock + end) / 2,
        h = (end - r.clock) / H;
      const night = sunAt(x, y, mid) <= 0;
      // (the nights it sees: for its survey report)
      const n = (r.nights ??= { start: null, longest: 0 });
      if (night) n.start ??= r.clock;
      else if (n.start !== null) {
        n.longest = Math.max(n.longest, r.clock - n.start);
        n.start = null;
      }
      if (night) r.frac -= HEAT_PER_H * h;
      else if (!r.running || r.need) r.frac += sunPower(x, y, mid) * h * 6;
      r.clock = end;
      const whole = Math.trunc(r.frac);
      if (!whole) continue;
      r.frac -= whole;
      const P = Math.max(0, Math.min(ROVER_CAP, r.m.regs.P + whole));
      if (P === r.m.regs.P) {
        r.frac = 0;
      } else {
        r.m.regs.P = P;
        if (!r.power.length || end - r.power[r.power.length - 1][0] >= SEG_MS) {
          r.power.push([end, end, P, r.wear]);
          if (r.power.length > POWER_MAX) r.power.shift();
        } else r.power[r.power.length - 1] = [end, end, P, r.wear];
      }
      if (night && r.m.regs.P <= 0 && end - r.nightAt >= NIGHT_GAP_MS) {
        r.nightAt = end;
        this.hurt(r, WEAR.night);
        this.entry(r, end, 'NIGHT', -1, 0, { hurt: WEAR.night });
        this.checkLost(r, end);
        if (r.lost) return;
      }
    }
  }

  /** Rover r's next instruction, starting at `t`. */
  private run(r: Rover, t: number): void {
    const h = this.heights!;
    let p = this.programs.get(r.id);
    if (!p) this.programs.set(r.id, (p = parse(r.program).program));
    if (r.need) {
      if (r.m.regs.P < r.need) {
        r.busyUntil = t + SEG_MS;
        return;
      }
      delete r.need;
    }
    const m = r.m,
      before = poseKey(m),
      looked = r.look === before && m.regs.L === AHEAD.rock;
    // (the clean-up, its yard level solved: on everyone's ground, as a base's machines do it, Dec 21)
    // (another rover, a base's machine or a wreck ahead: in its way as a rock is, Dec 22)
    const mg = marsGround(
      h,
      () => m,
      () => t,
    );
    const ground: Ground = {
      ...mg,
      at: (x, y) => {
        const g = mg.at(x, y);
        return g !== AHEAD.edge && this.base.machineAt(x, y, r.id) ? AHEAD.rock : g;
      },
      act: (op, mm) => (op === 'SMASH' || op === 'FILL' ? this.base.clearAhead(r.ownerId, op, mm, r.id) : 'act'),
    };
    const ev = step(p, m, ground);
    if (!ev && m.why === 'power') {
      // (too little for this line: it waits on it, charging, and goes on)
      r.need = SPEC[p[m.pc].op].power;
      m.end = '';
      m.why = '';
      delete m.whyN;
      r.busyUntil = t + SEG_MS;
      this.entry(r, t, 'CHARGE', m.pc, 0);
      return;
    }
    if (!ev) {
      // (ended without running one: the end of the listing, out of power, a label missing, too many steps)
      r.running = false;
      this.entry(r, t, 'DONE', m.pc, 0, { why: m.why });
      return;
    }
    if (m.pose.x !== wrapX(m.pose.x)) m.regs.X = m.pose.x = wrapX(m.pose.x);
    const ms = SPEC[ev.op].secs * 1000;
    r.busyUntil = t + ms;
    if (ev.op === 'LOOK') r.look = poseKey(m);
    else if (poseKey(m) !== before) r.look = null;
    let hurt = 0;
    if (m.why === 'rock' && !looked) hurt = WEAR.rock;
    else if (m.why === 'sand') hurt = WEAR.sand;
    else if (m.why === 'edge') {
      // (the poles, or a step too steep: x wraps round, so nothing else)
      const d = ev.op === 'BCK' ? (m.pose.dir + 2) % 4 : m.pose.dir;
      if (!offMap(m.pose.y + DY[d])) m.why = 'steep';
    }
    const moved = ev.from.x !== ev.to.x || ev.from.y !== ev.to.y;
    let goals: MarsGoalKind[] = [];
    const counted = r.progress.air.length;
    // (its survey done: no more goals, its report kept as it was)
    const surveying = !r.parked;
    if (
      surveying &&
      (moved || ev.op === 'DRL' || ev.op === 'PIC' || (ev.op === 'AIR' && !m.end)) &&
      !(m.why === 'rock' || m.why === 'edge' || m.why === 'steep')
    ) {
      const city = this.cities.get(r.ownerId) ?? { done: {} };
      this.cities.set(r.ownerId, city);
      const met = (r.met ??= {});
      const done = new Set(MARS_GOAL_KINDS.filter((k) => met[k] !== undefined));
      goals = goalsMet(h, r.goals, done, r.progress, { op: ev.op, x: m.pose.x, y: m.pose.y, dir: m.pose.dir, at: t });
      for (const k of goals) {
        met[k] = t;
        city.done[k] ??= t;
      }
    }
    // (an air sample's readings: the air where it is, then)
    const air = ev.op === 'AIR' && !m.end ? airAt(h, m.pose.x, m.pose.y, t) : null;
    // (one that didn't count for the air goal, still to do: too close to one that did)
    const close = !!air && r.progress.air.length === counted && r.met?.air === undefined && r.goals.some((g) => g.kind === 'air');
    if (surveying) this.survey(r, ev.op, t, m.pose.x, m.pose.y, ev.value, air && r.progress.air.length > counted ? air : null, goals);
    if (hurt) this.hurt(r, hurt);
    if (m.end) r.running = false;
    if (OUT_THERE.has(ev.op) || m.end) {
      this.entry(r, t, ev.op, ev.line, ms, {
        ...(ev.value !== undefined ? { value: ev.value } : {}),
        ...(m.end ? { why: m.why } : {}),
        ...(hurt ? { hurt } : {}),
        ...(goals.length ? { goals } : {}),
        ...(air ? { air: [air.pa, air.c, air.dust] as [number, number, number] } : {}),
        ...(close ? { close: true as const } : {}),
      });
    }
    if (moved) {
      r.tracks.push(m.pose.x, m.pose.y, t);
      if (r.tracks.length > TRACKS_MAX * 3) r.tracks.splice(0, r.tracks.length - TRACKS_MAX * 3);
    }
    this.checkLost(r, t);
    if (surveying && !r.lost && r.goals.every((g) => r.met?.[g.kind] !== undefined)) {
      this.park(r, t);
      this.base.surveyParked(r.ownerId, t);
    }
  }

  /** Rover r's survey report (made if it has none: a rover from before them, from what its log still has). */
  private reportOf(r: Rover): SurveyReport {
    const city = this.cities.get(r.ownerId) ?? { done: {} };
    this.cities.set(r.ownerId, city);
    const list = (city.reports ??= []);
    let rep = list.find((s) => s.id === r.id);
    if (rep) return rep;
    const land = landOf(r) ?? r.log[0];
    const x = land?.x ?? r.m.pose.x,
      y = land?.y ?? r.m.pose.y;
    const share = this.heights ? groundShare(this.heights, x, y, r.goals) : { rock: 0, sand: 0 };
    rep = { id: r.id, x, y, lat: Math.round(latOf(y) * 10) / 10, landedAt: r.landedAt, goals: { ...r.met }, ...share, air: [] };
    list.push(rep);
    this.boundReports(city);
    if (!r.met) {
      // (from before the reports: the goals the city did since it landed were its)
      r.met = Object.fromEntries(Object.entries(city.done).filter(([, t]) => t >= r.landedAt));
      rep.goals = { ...r.met };
      for (const e of r.log) if (e.op === 'DRL' || e.op === 'PIC') this.survey(r, e.op, e.at, e.x, e.y, e.value, null, e.goals ?? []);
    }
    return rep;
  }
  /** A rover saved before the air goal wanted samples from places apart (Dec 19; before, one by day and one at night):
   *  a working rover's samples counted again from its log, the oldest first, its air goal done only if enough count;
   *  a parked or lost one's goals and report kept as they were. */
  private recountAir(r: Rover): void {
    const city = this.cities.get(r.ownerId);
    const p = r.progress as Partial<GoalProgress> & { airDay?: boolean; airNight?: boolean };
    if (Array.isArray(p.air)) return;
    r.progress = { site: p.site ?? 0, air: [] };
    const rep = this.reportOf(r);
    const working = !r.parked && !r.lost;
    if (working) rep.air = [];
    let third: RoverLogEntry | undefined;
    for (const e of r.log) {
      if (working && e.op === 'AIR' && e.goals?.includes('air')) {
        e.goals = e.goals.filter((k) => k !== 'air');
        if (!e.goals.length) delete e.goals;
      }
      if (e.op !== 'AIR' || !e.air) continue;
      if (working) delete e.close;
      if (!airCounts(r.progress, e.x, e.y)) {
        if (working && r.progress.air.length < AIR_SAMPLES) e.close = true;
        continue;
      }
      r.progress.air.push([wrapX(e.x), e.y]);
      if (working) rep.air.push({ at: e.at, pa: e.air[0], c: e.air[1], dust: e.air[2] });
      if (r.progress.air.length === AIR_SAMPLES) third = e;
    }
    if (!working) return;
    const met = (r.met ??= {});
    if (third) {
      met.air ??= third.at;
      rep.goals.air = met.air;
      if (city) city.done.air ??= met.air;
      (third.goals ??= []).push('air');
    } else if (met.air !== undefined) {
      if (city && city.done.air !== undefined && city.done.air >= r.landedAt) delete city.done.air;
      delete met.air;
      delete rep.goals.air;
    }
    this.dirty = true;
  }
  /** What rover r found, into its report: the shallowest ice drilled, the base site's ice once all drilled, the photo
   *  and the hill's height, the crater's rim and the riverbed (their names, the rim's height, the ice at the riverbed's
   *  end), how far the heat shield fell, the air samples that counted, the goals done. */
  private survey(
    r: Rover,
    op: string,
    t: number,
    x: number,
    y: number,
    value: number | undefined,
    air: ReturnType<typeof airAt> | null,
    goals: MarsGoalKind[],
  ): void {
    const h = this.heights;
    if (!h) return;
    const rep = this.reportOf(r);
    if (op === 'DRL' && value !== undefined && (!rep.ice || value < rep.ice.cm)) rep.ice = { cm: value, x, y };
    if (air && rep.air.length < AIR_SAMPLES) rep.air.push({ at: t, ...air });
    for (const k of goals) {
      rep.goals[k] = t;
      const g = r.goals.find((q) => q.kind === k)!;
      if (k === 'site') {
        rep.site = { x: g.x, y: g.y, w: g.w, h: g.h, iceCm: siteIce(h, g) };
        this.autoClaim(r.ownerId, rep, t, r.cityName, r.color);
      }
      if (k === 'photo') rep.photo = { at: t, hillM: hillHeight(h, g) };
      if (k === 'rim') rep.rim = { ...(g.name ? { name: g.name } : {}), depthM: g.depthM ?? 0 };
      if (k === 'river') rep.river = { ...(g.name ? { name: g.name } : {}), iceCm: value ?? iceAt(h, g.x, g.y) };
      if (k === 'shield') rep.shield = { km: Math.round(marsApart(rep.x, rep.y, g.x, g.y) * MARS_TILE_KM) };
    }
    this.dirty = true;
  }
  /** The sun at r's site as of `to`: hours of daylight over the sol before, the longest night it has seen (h; none
   *  yet, none). */
  private sunOf(r: Rover, rep: SurveyReport, to: number): { dayH: number; nightH?: number } {
    const n = r.nights ?? { start: null, longest: 0 };
    const night = Math.max(n.longest, n.start !== null ? Math.max(0, Math.min(to, r.clock) - n.start) : 0);
    const nightH = Math.round(night * H_PER_MS * 10) / 10;
    return { dayH: Math.round(daylightH(rep.x, rep.y, to) * 10) / 10, ...(nightH > 0 ? { nightH } : {}) };
  }
  /** Its survey over (done, or lost): the sun as of then kept in its report. */
  private endSurvey(r: Rover, t: number): void {
    const rep = this.reportOf(r);
    rep.endAt = t;
    Object.assign(rep, this.sunOf(r, rep, t));
  }
  /** All of rover r's goals done: its survey complete, it parks where it is for good (as a wreck does, but whole), and
   *  the city may send another. */
  private park(r: Rover, t: number): void {
    r.parked = true;
    r.running = false;
    r.uplink = r.stop = null;
    this.endSurvey(r, t);
    this.reportOf(r).done = true;
    this.entry(r, t, 'PARK', -1, 0);
    const tracks: number[] = [];
    for (let i = 0; i < r.tracks.length; i += 3) tracks.push(r.tracks[i], r.tracks[i + 1]);
    this.parked.push({ ownerId: r.ownerId, cityName: r.cityName, color: r.color, x: r.m.pose.x, y: r.m.pose.y, dir: r.m.pose.dir, at: t, tracks });
    bound(this.parked, PARKED_A_CITY, PARKED_MAX);
    log(`${r.cityName}'s Mars rover finished its survey at ${r.m.pose.x},${r.m.pose.y}`);
  }
  /** At most REPORTS_A_CITY: the oldest of those done go first. */
  private boundReports(c: City): void {
    const list = c.reports ?? [];
    const working = new Set([...this.rovers.values()].filter((r) => !r.lost && !r.parked).map((r) => r.id));
    // (nor the claimed site's)
    if (c.claim) working.add(c.claim.id);
    while (list.length > REPORTS_A_CITY) {
      const i = list.findIndex((s) => !working.has(s.id));
      list.splice(i < 0 ? 0 : i, 1);
    }
  }

  private hurt(r: Rover, n: number): void {
    r.wear = Math.min(ROVER_WORN, r.wear + n);
  }
  /** Worn out (or `crushed` by a lander): it stops for good, a wreck. */
  private checkLost(r: Rover, t: number, crushed = false): void {
    if (r.wear < ROVER_WORN || r.lost) return;
    r.lost = true;
    r.running = false;
    r.uplink = r.stop = null;
    delete r.need;
    // (parked, its survey was done: its report kept as it was)
    if (!r.parked) {
      this.endSurvey(r, t);
      this.reportOf(r).lost = true;
    }
    this.entry(r, t, 'LOST', -1, 0, { why: crushed ? 'crushed' : 'lost' });
    this.wrecks.push({ ownerId: r.ownerId, cityName: r.cityName, color: r.color, x: r.m.pose.x, y: r.m.pose.y, dir: r.m.pose.dir, at: t, seen: t });
    this.boundWrecks();
    log(`${r.cityName}'s Mars rover is lost at ${r.m.pose.x},${r.m.pose.y}`);
  }
  private boundWrecks(): void {
    bound(this.wrecks, WRECKS_A_CITY, WRECKS_MAX);
  }

  private entry(r: Rover, at: number, op: RoverLogEntry['op'], line: number, ms: number, more: Partial<RoverLogEntry> = {}): void {
    const g = r.m.regs;
    r.log.push({
      at,
      seen: at,
      op,
      line,
      x: r.m.pose.x,
      y: r.m.pose.y,
      dir: r.m.pose.dir,
      regs: [g.a, g.b, g.c, g.L, g.D, g.P],
      wear: r.wear,
      ms,
      ...more,
    });
    if (r.log.length > LOG_MAX) r.log.splice(0, r.log.length - LOG_MAX);
    this.dirty = true;
  }

  /** What of rover r has reached the Earth since it was last told: its news. True when anything has. */
  private tell(r: Rover, now: number): boolean {
    const fresh = (s: number): boolean => s > r.told && s <= now;
    const land = landOf(r);
    const any =
      r.log.some((e) => fresh(e.seen)) ||
      r.power.some((e) => fresh(e[1])) ||
      (!!r.uplink && fresh(r.uplink.at)) ||
      (!!land && fresh(land.seen - ROVER_LANDING_MS - LANDING_LEAD_MS));
    if (!any) return false;
    let rewards = false;
    for (const e of r.log) {
      if (!fresh(e.seen)) continue;
      // (a click on its news goes to where the rover was then)
      const at = { at: { world: 'mars', x: e.x, y: e.y } } as const;
      const own = (msg: string, kind: 'success' | 'error' | 'info' = 'success'): void => this.hooks.toast({ playerId: r.ownerId, kind, msg, ...at });
      if (e.op === 'LAND') {
        own(copy.marsRover.news.landed);
        this.hooks.toast({ playerId: '*', except: r.ownerId, kind: 'info', msg: copy.marsRover.news.sLanded(r.cityName), ...at });
      }
      for (const k of e.goals ?? [])
        own(
          copy.marsRover.news.goal(
            marsGoalName(
              r.goals.find((g) => g.kind === k),
              k,
            ),
          ),
        );
      if (e.goals?.length) rewards = true;
      const claim = this.cities.get(r.ownerId)?.claim;
      if (e.goals?.includes('site') && claim?.id === r.id && claim.at === e.at) {
        this.tellBuilding(r.ownerId, at.at);
        this.hooks.toast({ playerId: '*', except: r.ownerId, kind: 'info', msg: copy.marsRover.news.sClaimed(r.cityName), ...at });
      }
      // (crushed: told as it was, crush)
      if (e.op === 'LOST' && e.why !== 'crushed') own(copy.marsRover.news.lost, 'error');
      if (e.op === 'PARK')
        this.hooks.toast({
          playerId: r.ownerId,
          kind: 'success',
          msg: copy.marsRover.news.surveyDone,
          open: 'marsReport',
          ...at,
          push: { title: copy.marsRover.news.surveyTitle, flight: r.id, url: '/?world=mars' },
        });
    }
    r.told = now;
    this.dirty = true;
    if (rewards) this.hooks.goals(r.ownerId);
    return true;
  }

  /** News for mayor `id`: their city's first base site is claimed. Once it can build there (its Moon base first, Dec 22),
   *  that too; with a rover test yard, its base levels are open, and a click opens it. */
  private tellBuilding(id: string, at: { world: 'mars'; x: number; y: number }): void {
    const N = copy.marsRover.news,
      open = this.hooks.canBuild(id),
      yard = open && this.hooks.yard(id);
    this.hooks.toast({
      playerId: id,
      kind: 'success',
      msg: open ? N.baseOpen : N.claimed,
      at,
      ...(yard ? { open: 'baseLevels' as const } : {}),
    });
    if (open) this.hooks.building(id);
  }
  /** Mayor `id`'s city has its Moon base now: with a site claimed and no Mars base started, it can build there from now,
   *  with news. */
  moonBaseDone(id: string, started: boolean): void {
    const s = this.claimedSite(id);
    if (!s || started) return;
    const yard = this.hooks.yard(id);
    this.hooks.toast({
      playerId: id,
      kind: 'success',
      msg: copy.marsRover.news.baseOpen,
      at: { world: 'mars', x: s.x, y: s.y },
      ...(yard ? { open: 'baseLevels' as const } : {}),
    });
    this.hooks.building(id);
  }

  // --- what the pages are told -----------------------------------------------------------------------------------------

  /** Mayor p's rover as the Earth sees it now (null: none, nor one on its way). */
  mine(p: PlayerRecord, now = Date.now()): MyMarsRover | null {
    const solved = Object.keys(p.roverYard ?? {}).map(Number);
    const kit = roverKit(solved);
    const base = {
      ops: [...kit.ops],
      regs: [...MINE, ...SENSORS.filter((s) => kit.regs.has(s))],
      memory: roverMemory(solved),
      light: lightMs(now),
      reports: this.reportsOf(p.id, now),
      ...(this.cities.get(p.id)?.claim ? { claim: this.cities.get(p.id)!.claim!.id } : {}),
    };
    const f = this.hooks.flight(p.id);
    const r = this.rovers.get(p.id);
    if (f && (!r || r.lost || r.parked)) {
      // (the last lost before its survey was done: this one goes on with it, its goals shown to land near)
      const resume = !!r && unfinished(r);
      return {
        ...base,
        ...(resume ? { resume: true } : {}),
        done: resume ? { ...r.met } : {},
        stage: f.arrived ? 'orbit' : 'flying',
        arriveAt: f.arriveAt,
        last: null,
        running: false,
        program: '',
        uplink: null,
        stop: null,
        landing: null,
        log: [],
        goals: resume ? r.goals : [],
        progress: resume ? { ...r.progress, air: r.progress.air.map((a) => [...a] as typeof a) } : noProgress(),
        landedAt: 0,
      };
    }
    if (!r) return null;
    const seen = r.log.filter((e) => e.seen <= now),
      land = landOf(r);
    let last = seen[seen.length - 1] ?? null;
    // (the battery as charged or drained since, if that is newer)
    const pw = r.power.filter((e) => e[1] <= now).pop();
    if (last && pw && pw[0] > last.at) last = { ...last, regs: [...last.regs.slice(0, 5), pw[2]] as RoverLogEntry['regs'], wear: Math.max(last.wear, pw[3]) };
    // (as the newest arrival or end seen says; none in the log kept, a run longer than it: as the rover is)
    let running = r.running;
    for (let i = seen.length - 1; i >= 0; i--)
      if (seen[i].op === 'UP' || seen[i].why) {
        running = !seen[i].why;
        break;
      }
    const lost = !!last && seen.some((e) => e.op === 'LOST');
    return {
      ...base,
      done: { ...r.met },
      stage: lost ? 'lost' : r.parked ? 'parked' : 'ground',
      ...(r.joined !== undefined ? { joined: true } : {}),
      last,
      running,
      program: r.programs.filter((q) => q.seen <= now).pop()?.text ?? '',
      uplink: r.uplink && { ...r.uplink },
      stop: r.stop && { ...r.stop },
      // (Land here on its way, or the rover coming down)
      landing:
        land && r.landSent !== undefined && now < land.at
          ? { at: r.landSent, arrives: r.landedAt - ROVER_LANDING_MS, down: r.landedAt, x: land.x, y: land.y }
          : null,
      log: seen.slice(-LOG_SENT),
      goals: r.goals,
      // (a copy all the way down: the feed compares it with the last one sent, which must not change as the rover does)
      progress: { ...r.progress, air: r.progress.air.map((a) => [...a] as typeof a) },
      landedAt: r.landedAt,
    };
  }
  /** Mayor id's survey reports, the newest first: the working rover's with the sun as of now. */
  private reportsOf(id: string, now: number): SurveyReport[] {
    const r = this.rovers.get(id);
    return (this.cities.get(id)?.reports ?? [])
      .map((rep) => (r && rep.id === r.id && rep.endAt === undefined && now >= r.landedAt ? { ...rep, ...this.sunOf(r, rep, now) } : { ...rep }))
      .reverse();
  }

  /** Every rover, wreck and heat shield, as the Earth sees them now. */
  map(now = Date.now()): { rovers: MarsRoverInfo[]; wrecks: MarsWreck[]; shields: MarsShield[] } {
    const rovers: MarsRoverInfo[] = [],
      parkedPaths = new Map<string, RoverStep[]>(),
      // (parked ones at work: drawn as they drive, not where they parked)
      working = new Set<MarsParked>();
    for (const r of this.rovers.values()) {
      const pi = this.works(r) ? this.parkedIndex(r) : -1;
      if (pi >= 0) working.add(this.parked[pi]);
      const seen = r.log.filter((e) => e.seen <= now);
      // (coming down, or about to be seen to: the landing's place till anything else of it is seen)
      const land = landOf(r),
        last = seen[seen.length - 1] ?? (land && now >= land.seen - ROVER_LANDING_MS - LANDING_LEAD_MS ? land : undefined);
      // (just parked: its last steps, to the place it parks)
      const path = pathOf(seen, now);
      if (r.parked && path) parkedPaths.set(r.ownerId, path);
      if (!last || !this.works(r) || seen.some((e) => e.op === 'LOST')) continue;
      const tracks: number[] = [];
      for (let i = 0; i < r.tracks.length; i += 3) if (r.tracks[i + 2] <= now) tracks.push(r.tracks[i], r.tracks[i + 1]);
      const info: MarsRoverInfo = { ownerId: r.ownerId, cityName: r.cityName, color: r.color, x: last.x, y: last.y, dir: last.dir, tracks };
      if (land) info.landed = land.seen;
      if (path) info.path = path;
      if (r.shield && land && now < land.seen) info.shield = { ...r.shield };
      rovers.push(info);
    }
    const wrecks = this.wrecks.filter((w) => w.seen <= now).map(({ ownerId: _o, seen: _s, ...w }) => w);
    // (parked, their surveys done: drawn as rovers, with their tracks)
    for (const q of this.parked)
      if (q.at <= now && !working.has(q)) {
        const path = q.at >= now - PATH_MS ? parkedPaths.get(q.ownerId) : undefined;
        rovers.push({
          ownerId: q.ownerId,
          cityName: q.cityName,
          color: q.color,
          x: q.x,
          y: q.y,
          dir: q.dir,
          tracks: q.tracks,
          parked: q.at,
          ...(path ? { path } : {}),
        });
      }
    // (all of them: a page draws one from when it hits the ground, `at`, in a landing it may be watching)
    const shields = this.shields.map(({ ownerId: _o, ...q }) => q);
    // (the bases' machines, and their wrecks)
    const b = this.base.map(now);
    return { rovers: [...rovers, ...b.rovers], wrecks: [...wrecks, ...b.wrecks], shields };
  }

  // --- the claimed base sites (Phase 3) -------------------------------------------------------------------------------

  /** Every city's claimed base site, for everyone's Mars map. */
  /** Claims from before plots (Dec 20) that share a plot: both keep one (the user, Dec 20). A city with a base, else the
   *  first claimed, keeps the plot its site is in; the others get the free plot nearest their site. */
  private movePlots(): void {
    const taken = new Set([...this.cities.keys()].flatMap((id) => this.base.morePlots(id).map((p) => p.join(','))));
    const claims = [...this.cities]
      .filter(([, c]) => c.claim)
      .sort(([a, x], [b, y]) => Number(this.base.has(b)) - Number(this.base.has(a)) || x.claim!.at - y.claim!.at);
    for (const [id, c] of claims) {
      const s = c.reports?.find((q) => q.id === c.claim!.id)?.site;
      if (!s) continue;
      const k = marsPlotKey({ ...s, plot: c.claim!.plot });
      if (!taken.has(k)) {
        taken.add(k);
        continue;
      }
      const plot = nearestFreePlot(s, taken);
      if (!plot) continue;
      c.claim!.plot = plot;
      taken.add(`${plot[0]},${plot[1]}`);
      this.base.setPlot(id, plot);
      this.dirty = true;
      log(`Mars: ${c.claim!.cityName}'s plot moved to ${plot[0]},${plot[1]} (its site's was ${k})`);
    }
  }
  sites(): MarsSite[] {
    const out: MarsSite[] = [];
    for (const [ownerId, c] of this.cities) {
      const s = c.claim && c.reports?.find((q) => q.id === c.claim!.id)?.site;
      if (s)
        out.push({
          ownerId,
          cityName: c.claim!.cityName,
          color: c.claim!.color,
          x: s.x,
          y: s.y,
          w: s.w,
          h: s.h,
          ...(c.claim!.plot ? { plot: c.claim!.plot } : {}),
          ...(this.base.morePlots(ownerId).length ? { plots: this.base.morePlots(ownerId) } : {}),
          ...(this.base.paved(ownerId) ? { zone: true as const } : {}),
        });
    }
    return out;
  }
  /** Mayor id's claimed base site and what its survey found there, for the Mars base to come (docs/mars-colony.md):
   *  where, its latitude, the ice under it (cm), the sun (h of daylight over a sol, the longest night seen). */
  siteOf(id: string, now = Date.now()): { x: number; y: number; w: number; h: number; lat: number; iceCm: number; dayH?: number; nightH?: number } | null {
    const c = this.cities.get(id),
      rep = c?.claim && this.reportsOf(id, now).find((q) => q.id === c.claim!.id);
    if (!rep?.site) return null;
    return { ...rep.site, lat: rep.lat, ...(rep.dayH !== undefined ? { dayH: rep.dayH } : {}), ...(rep.nightH !== undefined ? { nightH: rep.nightH } : {}) };
  }
  /** The city's first base site drilled is claimed by itself, unless it has one or another city's is too near.
   *  Whether it was. */
  private autoClaim(id: string, rep: SurveyReport, at: number, cityName: string, color: string): boolean {
    const c = this.cities.get(id);
    if (!c || c.claim || !rep.site || claimClash(this.sites(), id, rep.site)) return false;
    c.claim = { id: rep.id, at, cityName, color };
    this.dirty = true;
    this.hooks.sites();
    return true;
  }
  /** Mayor p claims the base site of their report `id` instead (till a base stands on the one claimed: there is none
   *  yet). Why not, or null. */
  claim(p: PlayerRecord, id: string, now = Date.now()): string | null {
    const c = this.cities.get(p.id),
      rep = c?.reports?.find((q) => q.id === id);
    if (!c || !rep?.site) return copy.marsRover.cant.noSite;
    if (c.claim?.id === id) return null;
    if (this.base.has(p.id)) return copy.marsBase.cant.baseThere;
    const clash = claimClash(this.sites(), p.id, rep.site);
    if (clash) return copy.marsRover.cant.tooClose(clash.cityName);
    // (its first, when the one drilled couldn't be claimed by itself: autoClaim)
    const first = !c.claim;
    c.claim = { id, at: now, cityName: p.cityName, color: p.color };
    log(`${p.name} (${p.cityName}) claimed a base site on Mars at ${rep.site.x},${rep.site.y}`);
    this.save();
    this.hooks.sites();
    this.hooks.mine(p.id);
    if (first) this.tellBuilding(p.id, { world: 'mars', x: rep.site.x, y: rep.site.y });
    return null;
  }
  /** The goals mayor id's city has done on Mars (any of its rovers, as seen from the Earth by `now`). */
  doneOf(id: string, now = Date.now()): MarsGoalKind[] {
    const c = this.cities.get(id);
    return c ? MARS_GOAL_KINDS.filter((k) => c.done[k] !== undefined && c.done[k]! <= now) : [];
  }

  /** Every city with a rover on Mars, or one on its way there (`flying`: the cities with a rover flight), as the Earth
   *  sees it by `now`: its newest rover's stage, the goals it has done, the base sites it drilled; the most goals first,
   *  then the most sites, then by name. `who`: the city's name, mayor and colour (null: it is gone, left out). */
  stats(who: (id: string) => { cityName: string; mayor: string; color: string } | null, flying: Iterable<string>, now = Date.now()): MarsCityInfo[] {
    const out: MarsCityInfo[] = [];
    for (const id of new Set([...this.rovers.keys(), ...flying])) {
      const p = who(id),
        r = this.rovers.get(id),
        f = this.hooks.flight(id);
      if (!p || (!r && !f)) continue;
      // (as its mayor's panel has it: the next one, on its way or in orbit, once the last is parked or lost)
      const rover: MarsRoverStage =
        f && (!r || r.lost || r.parked)
          ? f.arrived
            ? 'orbit'
            : 'flying'
          : now < r!.landedAt
            ? 'landing'
            : r!.lost
              ? 'lost'
              : r!.parked
                ? 'parked'
                : 'working';
      const sites = (this.cities.get(id)?.reports ?? []).filter((q) => q.site && (q.goals.site ?? 0) <= now).length;
      const base = this.base.statOf(id);
      out.push({ ownerId: id, ...p, rover, goals: this.doneOf(id, now).length, sites, ...(base ? { base } : {}) });
    }
    return out.sort((a, b) => b.goals - a.goals || b.sites - a.sites || a.cityName.localeCompare(b.cityName));
  }

  // --- the rest ------------------------------------------------------------------------------------------------------

  /** p's city is gone: its rover is left where it is, a wreck, and what it did with it. */
  cityEnded(id: string, now = Date.now()): void {
    const r = this.rovers.get(id);
    if (!r && !this.cities.has(id)) return;
    // (a working rover a wreck; one parked stays as it is, as wrecks do)
    if (r && !r.lost && !r.parked) {
      r.wear = ROVER_WORN;
      this.checkLost(r, now);
    }
    const claimed = !!this.cities.get(id)?.claim;
    this.base.cityEnded(id);
    this.rovers.delete(id);
    this.cities.delete(id);
    this.save();
    this.hooks.map();
    if (claimed) this.hooks.sites();
  }

  /** devRover: mayor id's rover lives `ms` on at once (all its times moved back), so what it does is seen sooner. */
  devSkip(id: string, ms: number, now = Date.now()): boolean {
    const r = this.rovers.get(id);
    if (!r) return false;
    const back = (t: number): number => t - ms;
    r.landedAt = back(r.landedAt);
    if (r.landSent !== undefined) r.landSent = back(r.landSent);
    r.busyUntil = back(r.busyUntil);
    r.clock = back(r.clock);
    r.nightAt = back(r.nightAt);
    r.told = back(r.told);
    if (r.uplink) r.uplink = { ...r.uplink, at: back(r.uplink.at), arrives: back(r.uplink.arrives) };
    if (r.stop) r.stop = { at: back(r.stop.at), arrives: back(r.stop.arrives) };
    for (const e of r.log) {
      e.at = back(e.at);
      e.seen = back(e.seen);
    }
    for (const q of r.programs) q.seen = back(q.seen);
    for (const e of r.power) {
      e[0] = back(e[0]);
      e[1] = back(e[1]);
    }
    for (let i = 2; i < r.tracks.length; i += 3) r.tracks[i] = back(r.tracks[i]);
    const c = this.cities.get(id);
    if (c) for (const k of MARS_GOAL_KINDS) if (c.done[k] !== undefined) c.done[k] = back(c.done[k]!);
    if (c?.claim?.id === r.id) c.claim.at = back(c.claim.at);
    for (const w of this.wrecks)
      if (w.ownerId === id) {
        w.at = back(w.at);
        w.seen = back(w.seen);
      }
    for (const w of this.parked) if (w.ownerId === id) w.at = back(w.at);
    for (const w of this.shields) if (w.ownerId === id) w.at = back(w.at);
    if (r.nights?.start != null) r.nights.start = back(r.nights.start);
    const rep = c?.reports?.find((q) => q.id === r.id);
    if (rep) {
      rep.landedAt = back(rep.landedAt);
      if (rep.endAt !== undefined) rep.endAt = back(rep.endAt);
      for (const k of MARS_GOAL_KINDS) if (rep.goals[k] !== undefined) rep.goals[k] = back(rep.goals[k]!);
      if (rep.photo) rep.photo.at = back(rep.photo.at);
      for (const a of rep.air) a.at = back(a.at);
    }
    if (r.met) for (const k of MARS_GOAL_KINDS) if (r.met[k] !== undefined) r.met[k] = back(r.met[k]!);
    if (now < r.landedAt) this.hooks.landing(id); // (its flight's landing moved too)
    this.tick(now);
    this.save();
    return true;
  }
  /** devRover: mayor id's rover has done all its goals at once, as if it had (its report filled as they would): its
   *  survey complete, parked. `only`: just those goals (its survey complete, parked, once all are done). */
  devDone(id: string, now = Date.now(), only?: readonly MarsGoalKind[]): boolean {
    const r = this.rovers.get(id),
      h = this.heights;
    if (!r || r.lost || r.parked || !h || now < r.landedAt) return false;
    const city = this.cities.get(id) ?? { done: {} };
    this.cities.set(id, city);
    const met = (r.met ??= {});
    for (const g of r.goals) {
      if (met[g.kind] !== undefined || (only && !only.includes(g.kind))) continue;
      met[g.kind] = now;
      city.done[g.kind] ??= now;
      const { x, y } = g.kind === 'air' ? r.m.pose : g;
      if (g.kind === 'air') {
        // (the samples still wanted, along the row east from where it is)
        for (let dx = 0; r.progress.air.length < AIR_SAMPLES; dx++)
          if (airCounts(r.progress, x + dx, y)) {
            r.progress.air.push([wrapX(x + dx), y]);
            this.survey(r, 'AIR', now, wrapX(x + dx), y, undefined, airAt(h, x + dx, y, now), []);
          }
        this.survey(r, 'AIR', now, x, y, undefined, null, ['air']);
      } else this.survey(r, g.kind === 'photo' || g.kind === 'rim' || g.kind === 'shield' ? 'PIC' : 'DRL', now, x, y, undefined, null, [g.kind]);
    }
    this.entry(r, now, 'DONE', -1, 0, { goals: r.goals.filter((g) => !only || only.includes(g.kind)).map((g) => g.kind) });
    if (r.goals.every((g) => met[g.kind] !== undefined)) {
      this.park(r, now);
      this.base.surveyParked(r.ownerId, now);
    }
    r.told = Math.min(r.told, now - 1); // (told of now too)
    this.tick(now);
    this.save();
    return true;
  }
  /** devRover: mayor id's rover gone (no wreck), and its goals and reports with it. */
  devClear(id: string): void {
    this.base.devClear(id);
    this.rovers.delete(id);
    this.cities.delete(id);
    this.wrecks = this.wrecks.filter((w) => w.ownerId !== id);
    this.parked = this.parked.filter((w) => w.ownerId !== id);
    this.shields = this.shields.filter((w) => w.ownerId !== id);
    this.save();
    this.hooks.map();
    this.hooks.sites();
    this.hooks.goals(id);
  }

  /** devReset: none. */
  reset(): void {
    this.base.reset();
    this.rovers.clear();
    this.cities.clear();
    this.wrecks = [];
    this.parked = [];
    this.shields = [];
    fs.rmSync(this.file, { force: true });
  }
}
