// The cities' Mars bases (docs/mars-colony.md, stage 3; the rules: shared/src/marsbase.ts). Once a city's rover survey
// is complete and its base site claimed (marsrovers.ts), its cargo rockets (launches.ts `marscargo`) wait in orbit till
// the mayor picks where each lands near the site: Land reaches Mars a light time later, as every command does, and the
// lander is down CARGO_LANDING_MS after. What it brought comes off round it: robots and rovers drive off, modules stay
// packed as crates, cable goes to the stock. Each machine runs its own program on the rover's machine (rovervm.ts), sent
// with the light delay, as the survey rover does: robots pick crates up, set modules down and lay cable; once the
// first cargo is down, every machine can break rocks and fill sand. Every ten minutes the base's grids power what they
// can: ice mines dig water, fuel plants make methane and oxygen of it, tanks hold them, machines by a live grid charge.
// Kept in marsbase.json with every time it goes by, so a restart catches up. Bounded (marsbase.ts): machines, modules,
// cable, cleared tiles, landers and wrecks a city; logs, tracks and programs a machine.
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  AHEAD,
  BASE_MOD_IDS,
  CARGO_LANDING_MS,
  BASE_WRECKS_MAX,
  CABLE_PER_DRUM,
  CABLES_MAX,
  CARGO_FLYING_MAX,
  CLEARED_MAX,
  CLEARED_ALL_MAX,
  DX,
  DY,
  GRID_CHARGE_WH,
  HEAT_PER_H,
  LANDERS_MAX,
  MACHINES_MAX,
  MARS_CARGO,
  MINE,
  MODS_MAX,
  ROBOT_CAP,
  ROVER_CAP,
  ROVER_WORN,
  SENSORS,
  SPEC,
  WEAR,
  aheadOf,
  aroundLander,
  baseStep,
  boot,
  canDrop,
  copy,
  crateAt,
  dropRect,
  fromSite,
  groundAt,
  groundOf,
  halt,
  iceAt,
  inBase,
  keyX,
  keyY,
  landWhy,
  lightMs,
  machineKit,
  marsManifestCount,
  marsManifestPrice,
  marsManifestT,
  modAt,
  nearestLanding,
  noProgress,
  objectAt,
  offMap,
  parse,
  programText,
  roverMemory,
  siteMid,
  size,
  steep,
  step,
  sunAt,
  sunPower,
  tankCaps,
  tileKey,
  wrapX,
  type BaseCrate,
  type BaseGround,
  type BaseLander,
  type BaseMod,
  type BaseModId,
  type BasePower,
  type BaseStock,
  type Dir,
  type Ground,
  type Heights,
  type Machine,
  type MachineKind,
  type MachineSummary,
  type MarsBaseInfo,
  type MarsManifest,
  type MarsRoverInfo,
  type MarsWreck,
  type MyCargo,
  type MyMarsBase,
  type MyMarsRover,
  type Op,
  type Program,
  type RoverLogEntry,
  type RoverStep,
  type SiteBox,
  type Why,
  CREW_BRINGS_DAYS,
  CREW_SEATS,
  CREW_USE,
  EVAC_DAYS,
  LAB_SCIENCE_HOUR,
  LAB_WORKERS,
  LIFE_MAX_KG,
  MARS_SUPPLY_IDS,
  SUPPLY_KG,
  canFlyHome,
  plotOf,
  daysLeft,
  fuelFor,
  lifeStep,
  lifeUse,
  noLife,
  returnFuel,
  roomOf,
  staffing,
  type MarsLife,
} from '@globalcity/shared';
import { atomicWrite } from './persist.ts';
import type { PlayerRecord } from './players.ts';
import { log, warn } from './util.ts';

const MIN = 60_000,
  H = 3_600_000;
/** The base and the machines' batteries go by steps this long. */
export const BASE_STEP_MS = 10 * MIN;
/** Pages hear of a landing this long before it starts (the tick is a few seconds). */
const LANDING_LEAD_MS = 10_000;
/** A machine's log, tracks (tiles) and power readings kept; its log sent to its panel. */
export const MACHINE_LOG_MAX = 120,
  MACHINE_TRACKS_MAX = 200,
  MACHINE_LOG_SENT = 30;
/** A machine's steps sent for the map (as a rover's: marsrovers.ts PATH_MS, PATH_MAX). */
const PATH_MS = 4_000,
  PATH_MAX = 10;
/** The battery empty at night hurts at most once a night. */
const NIGHT_GAP_MS = 12 * H;
const SAVE_MS = 30_000;
/** At most this many instructions a machine runs in one go; base steps caught up a tick. */
const STEPS_A_TICK = 5_000,
  BASE_STEPS_A_TICK = 2_000;

interface Mach {
  id: string;
  kind: MachineKind;
  /** its number among its city's of its kind ("Robot 2") */
  n: number;
  m: Machine;
  program: string;
  running: boolean;
  busyUntil: number;
  /** too little battery for its line: the Wh it waits for */
  need?: number;
  clock: number;
  frac: number;
  wear: number;
  lost: boolean;
  look: string | null;
  nightAt: number;
  uplink: { program: string; at: number; arrives: number } | null;
  stop: { at: number; arrives: number } | null;
  log: RoverLogEntry[];
  programs: { seen: number; text: string }[];
  /** tiles driven over: x, y, at */
  tracks: number[];
  /** what its arm holds: the module's kind, and its battery's charge (lost: it is packed) */
  carry?: BaseModId;
  /** on the ground since (it came off its lander) */
  landedAt: number;
}
/** A cargo rocket of the city's: what it carries, and its landing once sent. */
interface Cargo {
  manifest: MarsManifest;
  /** a crew rocket's: the crew aboard, and its flight's length (the way home takes as long) */
  crew?: number;
  trip?: number;
  land?: { x: number; y: number; at: number; arrives: number; down: number };
}
interface Base {
  ownerId: string;
  cityName: string;
  color: string;
  site: SiteBox;
  machines: Mach[];
  mods: BaseMod[];
  crates: BaseCrate[];
  landers: BaseLander[];
  cables: number[];
  wrecks: { kind: MachineKind; x: number; y: number; dir: Dir; at: number }[];
  stock: BaseStock;
  nextId: number;
  /** the base is stepped up to here */
  clock: number;
  power: BasePower;
  rate: { h2o: number; ch4: number; o2: number };
  /** how hard each module worked last step (by id) */
  work: Record<number, number>;
  /** the modules on a grid with no power last step (ids) */
  dead?: number[];
  /** the first cargo is down: SMASH and FILL open */
  clean: boolean;
  /** cargo rockets of its, by flight id */
  cargo: Record<string, Cargo>;
  /** what its mayor and the map were last told of (times seen) */
  told: number;
  /** the crew on Mars, their supplies, those on their way home (marscrew.ts); the last crew rocket's flight (ms) */
  crew: number;
  life: MarsLife;
  home: { n: number; at: number }[];
  trip: number;
  /** what the crew use a day (less what grows), and the greenhouses' work, at the last step */
  grow: number;
  /** what stands on its ground changed since the pages were told */
  dirtyGround?: boolean;
}
interface SaveFile {
  bases: Base[];
  /** the tiles cleared, and by whom (tile key, mayor id) */
  cleared?: [number, string][];
}

const poseKey = (m: Machine): string => `${m.pose.x},${m.pose.y},${m.pose.dir}`;
const emptyStock = (): BaseStock => ({ h2o: 0, ch4: 0, o2: 0, cable: 0 });
const capOf = (kind: MachineKind): number => (kind === 'robot' ? ROBOT_CAP : ROVER_CAP);

export class MarsBases {
  private readonly bases = new Map<string, Base>();
  /** each base's ground (rebuilt when what stands on it changes) and the tiles its live grids charge machines on */
  private readonly grounds = new Map<string, BaseGround & { charge: Set<number> }>();
  private readonly programs = new Map<string, Program>();
  private dirty = false;
  private savedAt = 0;
  hooks: {
    toast(t: { playerId: string; except?: string; kind: 'success' | 'error' | 'info'; msg: string; big?: boolean }): void;
    /** mayor `id`'s base changed (its panel) */
    mine(id: string): void;
    /** machine `mid` of mayor `id` changed (its panel, for the pages watching it) */
    machine(id: string, mid: string): void;
    /** what everyone sees of the bases changed (modules, crates, cable, landers) */
    bases(): void;
    /** the machines on the map moved or changed */
    map(): void;
    /** mayor `id`'s cargo rockets: on their way (arrival) or in orbit */
    flights(id: string): { id: string; arriveAt: number; arrived: boolean }[];
    /** cargo flight `fid` touched down: its flight is over */
    landed(fid: string): void;
    /** cargo flight `fid` was sent Land: its flight has its landing now */
    landing(fid: string): void;
    /** mayor `id`'s claimed base site (marsrovers.ts siteOf) and whether their survey is complete */
    site(id: string): SiteBox | null;
    /** mayor `id`'s survey rover, parked, joins the base (its first cargo down; Dec 20): where it is and how it is, and
     *  it is the base's from now (null: none to join) */
    adopt(id: string, t: number): { x: number; y: number; dir: Dir; P: number; wear: number; tracks: number[] } | null;
    /** mayor `id`'s labs on Mars did this much science */
    science(id: string, amount: number): void;
  } = {
    toast: () => {},
    mine: () => {},
    machine: () => {},
    bases: () => {},
    map: () => {},
    flights: () => [],
    landed: () => {},
    landing: () => {},
    site: () => null,
    adopt: () => null,
    science: () => {},
  };
  /** every tile cleared at the bases, and by whom (key: tileKey): everyone's ground, clear now (the heights' `cleared`,
   *  read by groundAt) */
  private readonly clearedBy = new Map<number, string>();

  /** heights: the Mars map's, its `cleared` the tiles cleared here (filled from the save, kept up to date) */
  constructor(
    private readonly file: string,
    readonly heights: Heights | null,
    private readonly cleared: Set<number> = new Set(),
  ) {
    try {
      if (fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as SaveFile;
        for (const b of f.bases ?? []) {
          // (cleared tiles kept a base before they were everyone's)
          const old = (b as Base & { cleared?: number[] }).cleared;
          if (old) for (const k of old) this.clearedBy.set(k, b.ownerId);
          delete (b as Base & { cleared?: number[] }).cleared;
          // (bases from before the crew stage)
          b.crew ??= 0;
          b.life ??= noLife();
          b.home ??= [];
          b.trip ??= 30 * 24 * H;
          b.grow ??= 0;
          this.bases.set(b.ownerId, b);
        }
        for (const [k, id] of f.cleared ?? []) this.clearedBy.set(k, id);
        for (const k of this.clearedBy.keys()) this.cleared.add(k);
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
  }

  private save(): void {
    atomicWrite(this.file, JSON.stringify({ bases: [...this.bases.values()], cleared: [...this.clearedBy] } satisfies SaveFile));
    this.dirty = false;
    this.savedAt = Date.now();
  }
  flush(): void {
    if (this.dirty) this.save();
  }

  /** Has mayor `id` a base (a cargo rocket sent)? Its site can't be moved then. */
  has(id: string): boolean {
    return this.bases.has(id);
  }
  /** Mayor id's base's plot moved (marsrovers.ts movePlots). */
  setPlot(id: string, plot: [number, number]): void {
    const b = this.bases.get(id);
    if (!b) return;
    b.site = { ...b.site, plot };
    this.moved(b);
    this.dirty = true;
  }
  /** Mayor id's base for the Mars stats: its machines at work, its crew on Mars; null: none. */
  statOf(id: string): { machines: number; crew: number } | null {
    const b = this.bases.get(id);
    return b ? { machines: b.machines.filter((r) => !r.lost).length, crew: b.crew } : null;
  }
  /** Mayor id's base's stock (for the crew rocket's lock), or null. */
  stockOf(id: string): BaseStock | null {
    const b = this.bases.get(id);
    return b ? { ...b.stock } : null;
  }

  // --- the ground ----------------------------------------------------------------------------------------------------

  private ground(b: Base): BaseGround & { charge: Set<number> } {
    let g = this.grounds.get(b.ownerId);
    if (g) return g;
    const h = this.heights;
    const at = new Map<number, string>();
    for (const r of b.machines) if (!r.lost) at.set(tileKey(r.m.pose.x, r.m.pose.y), r.id);
    for (const w of b.wrecks) at.set(tileKey(w.x, w.y), '');
    g = {
      site: b.site,
      mods: b.mods,
      crates: b.crates,
      landers: b.landers,
      cables: new Set(b.cables),
      cleared: this.cleared,
      machineAt: (x, y, not) => {
        const who = at.get(tileKey(x, y));
        return who !== undefined && who !== not;
      },
      natural: (x, y) => (offMap(y) ? AHEAD.edge : h ? groundAt(h, x, y) : AHEAD.clear),
      charge: new Set(),
    };
    this.grounds.set(b.ownerId, g);
    return g;
  }
  /** What stands on b's ground changed. */
  private moved(b: Base): void {
    const charge = this.grounds.get(b.ownerId)?.charge;
    this.grounds.delete(b.ownerId);
    if (charge) this.ground(b).charge = charge;
  }

  // --- what the mayor does -------------------------------------------------------------------------------------------

  /** Why p can't send a cargo rocket with `manifest` now (the launch's own checks are launches.ts'), or null. */
  cantCargo(p: PlayerRecord, manifest: MarsManifest): string | null {
    const C = copy.marsBase.cant;
    if (!this.hooks.site(p.id)) return C.noSite;
    const t = marsManifestT(manifest);
    if (t <= 0) return C.empty;
    if (t > 20 + 1e-9) return C.tooHeavy;
    const b = this.bases.get(p.id);
    const flying = Object.keys(b?.cargo ?? {}).length;
    if (flying >= CARGO_FLYING_MAX) return C.tooMany;
    const coming = Object.values(b?.cargo ?? {});
    const machines = (b?.machines.filter((r) => !r.lost).length ?? 0) + coming.reduce((a, c) => a + marsManifestCount(c.manifest, ['robot', 'rover']), 0);
    if (machines + marsManifestCount(manifest, ['robot', 'rover']) > MACHINES_MAX) return C.machines(MACHINES_MAX);
    const mods =
      (b ? b.mods.length + b.crates.length + b.machines.filter((r) => r.carry && !r.lost).length : 0) +
      coming.reduce((a, c) => a + marsManifestCount(c.manifest, BASE_MOD_IDS), 0);
    if (mods + marsManifestCount(manifest, BASE_MOD_IDS) > MODS_MAX) return C.modules(MODS_MAX);
    if (p.funds < marsManifestPrice(manifest)) return copy.launchEvents.cantLaunch.thisLaunchCosts(marsManifestPrice(manifest));
    return null;
  }
  /** p's cargo rocket `fid` lifted off with `manifest` (launches.ts): their base starts with it. */
  launched(p: PlayerRecord, fid: string, manifest: MarsManifest, now = Date.now(), crew?: { n: number; trip: number }): void {
    const site = this.hooks.site(p.id);
    if (!site) return;
    let b = this.bases.get(p.id);
    if (!b) {
      b = {
        ownerId: p.id,
        cityName: p.cityName,
        color: p.color,
        site: { ...site },
        machines: [],
        mods: [],
        crates: [],
        landers: [],
        cables: [],
        wrecks: [],
        stock: emptyStock(),
        nextId: 1,
        clock: Math.floor(now / BASE_STEP_MS) * BASE_STEP_MS,
        power: { gen: 0, use: 0, kwh: 0, cap: 0 },
        rate: { h2o: 0, ch4: 0, o2: 0 },
        work: {},
        clean: false,
        cargo: {},
        told: now,
        crew: 0,
        life: noLife(),
        home: [],
        trip: 30 * 24 * H,
        grow: 0,
      };
      this.bases.set(p.id, b);
      log(`${p.name} (${p.cityName}) started a Mars base at ${site.x},${site.y}`);
    }
    b.cityName = p.cityName;
    b.color = p.color;
    b.cargo[fid] = { manifest: { ...manifest }, ...(crew ? { crew: crew.n, trip: crew.trip } : {}) };
    this.save();
    this.hooks.mine(p.id);
  }
  /** The crew on Mars and on the way there (the crew rocket's lock counts them all). */
  private crewOf(b: Base): { here: number; coming: number } {
    return { here: b.crew, coming: Object.values(b.cargo).reduce((a, c) => a + (c.crew ?? 0), 0) };
  }
  /** Why p can't send a crew rocket with `n` aboard now, or null: a powered habitat with room for everyone, and the tanks
   *  holding the fuel to fly everyone home (on Mars, on the way, aboard). */
  cantCrew(p: PlayerRecord, n: number): string | null {
    const C = copy.marsBase.cant;
    const b = this.bases.get(p.id);
    if (!b) return C.crewFuel;
    if (!Number.isInteger(n) || n < 1 || n > CREW_SEATS) return C.seats;
    const { here, coming } = this.crewOf(b);
    if (!fuelFor(b.stock, here + coming + n)) return C.crewFuel;
    const room = roomOf(b.mods, b.work);
    if (!room) return C.habitat;
    if (here + coming + n > room) return C.room(room);
    if (Object.keys(b.cargo).length >= CARGO_FLYING_MAX) return C.tooMany;
    return null;
  }
  /** Cargo flight `fid` of mayor `id` is gone before it landed (it failed on its climb). */
  cargoGone(id: string, fid: string): void {
    const b = this.bases.get(id);
    if (!b?.cargo[fid]) return;
    delete b.cargo[fid];
    this.dirty = true;
    this.hooks.mine(id);
  }

  /** Mayor p's cargo rocket `fid`, in orbit, lands with its 2x2's top-left on (x, y): Land reaches it a light time
   *  later. Why not, or null. */
  land(p: PlayerRecord, fid: string, x: number, y: number, now = Date.now()): string | null {
    const C = copy.marsBase.cant;
    const b = this.bases.get(p.id),
      c = b?.cargo[fid],
      f = this.hooks.flights(p.id).find((q) => q.id === fid);
    if (!b || !c || !f?.arrived || c.land) return C.notInOrbit;
    x = wrapX(Math.round(x));
    y = Math.round(y);
    const why = landWhy(this.ground(b), x, y);
    if (why) return C.land[why];
    const arrives = now + this.delay(b, now);
    c.land = { x, y, at: now, arrives, down: arrives + CARGO_LANDING_MS };
    log(`${p.name} (${p.cityName}) sent a cargo lander down at ${x},${y}`);
    this.save();
    this.hooks.landing(fid);
    this.hooks.mine(p.id);
    this.hooks.bases();
    return null;
  }
  /** Cargo flight fid's landing, while it is on its way (for the space view: launches.ts describe). */
  landingOf(id: string, fid: string, now = Date.now()): { x: number; y: number; at: number; down: number } | null {
    const l = this.bases.get(id)?.cargo[fid]?.land;
    return l && now < l.down ? { x: l.x, y: l.y, at: l.down - CARGO_LANDING_MS, down: l.down } : null;
  }

  /** How long a command takes to reach b: the light time, none while its crew are there to pass it on (Dec 20). */
  private delay(b: Base, now: number): number {
    return b.crew > 0 ? 0 : lightMs(now);
  }

  // --- the crew's hands: building by click while they are there -------------------------------------------------------

  /** p's crew set crate `id` down with its top-left on (x, y). Why not, or null. */
  build(p: PlayerRecord, id: number, x: number, y: number): string | null {
    const C = copy.marsBase.cant;
    const b = this.bases.get(p.id);
    if (!b?.crew) return C.noCrew;
    const c = b.crates.find((q) => q.id === id);
    if (!c) return C.noCrate;
    const d = MARS_CARGO[c.kind];
    const r = { x: wrapX(Math.round(x)), y: Math.round(y), w: d.w!, h: d.h! };
    const g = this.ground(b);
    for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) if (!inBase(b.site, r.x + i, r.y + j)) return C.land.far;
    // (the crate itself is no obstacle to its own module)
    const without = { ...g, crates: g.crates.filter((q) => q !== c) };
    if (!canDrop(without, r)) return C.land.blocked;
    b.crates = b.crates.filter((q) => q !== c);
    b.mods.push({ id: c.id, kind: c.kind, ...r });
    this.builtChanged(b);
    return null;
  }
  /** p's crew pack module `id` up: a crate where it stood. Why not, or null. */
  unbuild(p: PlayerRecord, id: number): string | null {
    const C = copy.marsBase.cant;
    const b = this.bases.get(p.id);
    if (!b?.crew) return C.noCrew;
    const m = b.mods.find((q) => q.id === id);
    if (!m) return C.noCrate;
    if (
      m.kind === 'habitat' &&
      roomOf(
        b.mods.filter((q) => q !== m),
        b.work,
      ) < b.crew
    )
      return C.room(roomOf(b.mods, b.work));
    b.mods = b.mods.filter((q) => q !== m);
    b.crates.push({ id: m.id, kind: m.kind, x: m.x, y: m.y });
    this.builtChanged(b);
    return null;
  }
  /** p's crew lay cable on (x, y) from the stock, or take it up (back in the stock). Why not, or null. */
  cable(p: PlayerRecord, x: number, y: number): string | null {
    const C = copy.marsBase.cant;
    const b = this.bases.get(p.id);
    if (!b?.crew) return C.noCrew;
    x = wrapX(Math.round(x));
    y = Math.round(y);
    const k = tileKey(x, y);
    const i = b.cables.indexOf(k);
    if (i >= 0) {
      b.cables.splice(i, 1);
      b.stock.cable++;
    } else {
      if (!inBase(b.site, x, y)) return C.land.far;
      if (b.stock.cable <= 0) return C.noCable;
      const g = this.ground(b);
      if (objectAt(g, x, y) || groundOf(g, x, y) === AHEAD.rock || groundOf(g, x, y) === AHEAD.edge) return C.land.blocked;
      b.cables.push(k);
      b.stock.cable--;
    }
    this.builtChanged(b);
    return null;
  }
  private builtChanged(b: Base): void {
    this.moved(b);
    this.dirty = true;
    this.save();
    this.hooks.mine(b.ownerId);
    this.hooks.bases();
  }
  /** p sends a lander of crew home (up to four, as the tanks' fuel goes). Why not, or null. */
  sendHome(p: PlayerRecord, now = Date.now()): string | null {
    const b = this.bases.get(p.id);
    if (!b?.crew) return copy.marsBase.cant.noCrew;
    return this.flyHome(b, now, false) ? null : copy.marsBase.cant.crewFuel;
  }
  /** A lander of b's crew lifts off for home, burning their fuel; false: no lander, or no fuel for one of them. */
  private flyHome(b: Base, t: number, evac: boolean): boolean {
    const n = canFlyHome(b.stock, b.crew);
    const i = b.landers.findIndex((l) => l.crew);
    if (n <= 0 || i < 0) return false;
    const f = returnFuel(n);
    b.stock.ch4 -= f.ch4;
    b.stock.o2 -= f.o2;
    b.crew -= n;
    b.landers.splice(i, 1);
    b.home.push({ n, at: t + b.trip });
    if (b.home.length > HOME_MAX) b.home.splice(0, b.home.length - HOME_MAX);
    this.moved(b);
    b.dirtyGround = true;
    this.dirty = true;
    log(`${b.cityName}'s Mars crew: ${n} lifted off for home${evac ? ' (evacuated)' : ''}`);
    const N = copy.marsBase.news;
    this.hooks.toast({ playerId: b.ownerId, kind: evac ? 'error' : 'success', big: true, msg: evac ? N.evac(n) : N.leave(n) });
    this.hooks.mine(b.ownerId);
    return true;
  }

  private machineOf(p: PlayerRecord, mid: string): { b: Base; r: Mach } | null {
    const b = this.bases.get(p.id),
      r = b?.machines.find((q) => q.id === mid);
    return b && r && !r.lost ? { b, r } : null;
  }
  /** Mayor p sends machine `mid` a program. Why not, or null. */
  uplink(p: PlayerRecord, mid: string, text: string, now = Date.now()): string | null {
    const o = this.machineOf(p, mid);
    if (!o) return copy.marsRover.cant.noRover;
    const { b, r } = o;
    if (r.uplink) return copy.marsRover.cant.onItsWay;
    const solved = Object.keys(p.roverYard ?? {}).map(Number);
    const { program, error } = parse(String(text), machineKit(r.kind, solved, b.clean));
    if (error >= 0) return copy.marsRover.cant.line(error + 1);
    if (!program.length) return copy.marsRover.cant.empty;
    const memory = roverMemory(solved);
    if (size(program) > memory) return copy.marsRover.cant.memory(memory);
    r.uplink = { program: programText(program), at: now, arrives: Math.max(r.landedAt, now + this.delay(b, now)) };
    this.save();
    this.hooks.machine(p.id, r.id);
    this.hooks.mine(p.id);
    return null;
  }
  /** Mayor p sends machine `mid` Stop. */
  stop(p: PlayerRecord, mid: string, now = Date.now()): string | null {
    const o = this.machineOf(p, mid);
    if (!o) return copy.marsRover.cant.noRover;
    o.r.stop ??= { at: now, arrives: Math.max(o.r.landedAt, now + this.delay(o.b, now)) };
    this.save();
    this.hooks.machine(p.id, o.r.id);
    this.hooks.mine(p.id);
    return null;
  }

  // --- time going by -------------------------------------------------------------------------------------------------

  /** Is a machine running, or a command or a landing on its way? (Mars ticks each second then.) */
  busy(): boolean {
    for (const b of this.bases.values()) {
      if (Object.values(b.cargo).some((c) => c.land)) return true;
      for (const r of b.machines) if (!r.lost && (r.running || r.uplink || r.stop)) return true;
    }
    return false;
  }

  tick(now = Date.now()): void {
    let map = false,
      bases = false;
    for (const b of this.bases.values()) {
      // (cargo rockets whose flights are gone: failed on the climb)
      const flights = new Set(this.hooks.flights(b.ownerId).map((f) => f.id));
      for (const fid of Object.keys(b.cargo))
        if (!flights.has(fid) && !b.cargo[fid].land) {
          delete b.cargo[fid];
          this.dirty = true;
          this.hooks.mine(b.ownerId);
        }
      // the landings as their times come, each before the machines go on
      for (const [fid, c] of Object.entries(b.cargo))
        if (c.land && now >= c.land.down) {
          this.touchdown(b, fid, c, c.land.down);
          bases = map = true;
        }
      const stepped = this.stepBase(b, now);
      // (crews home on Earth)
      while (b.home.length && b.home[0].at <= now) {
        const h = b.home.shift()!;
        this.dirty = true;
        this.hooks.toast({ playerId: b.ownerId, kind: 'success', big: true, msg: copy.marsBase.news.home(h.n) });
        this.hooks.mine(b.ownerId);
      }
      let changed = false;
      for (const r of b.machines) {
        if (r.lost) continue;
        const before = r.log.length ? r.log[r.log.length - 1] : null;
        this.advance(b, r, now);
        const after = r.log.length ? r.log[r.log.length - 1] : null;
        if (after !== before) {
          changed = map = true;
          this.hooks.machine(b.ownerId, r.id);
        }
      }
      if (b.dirtyGround) {
        delete b.dirtyGround;
        bases = true;
      }
      if (changed || stepped) this.hooks.mine(b.ownerId);
      // (pages hear of a landing early enough to show it from its start)
      for (const c of Object.values(b.cargo)) if (c.land && now >= c.land.down - CARGO_LANDING_MS - LANDING_LEAD_MS && c.land.at > b.told) map = true;
      b.told = now;
    }
    if (bases) this.hooks.bases();
    if (map) this.hooks.map();
    if (this.dirty && now - this.savedAt >= SAVE_MS) this.save();
  }

  /** b's base steps up to `now`: its grids, its ice mines and fuel plants, and where machines charge. */
  private stepBase(b: Base, now: number): boolean {
    let n = 0;
    const g = this.ground(b);
    const mid = siteMid(b.site);
    while (b.clock + BASE_STEP_MS <= now && n++ < BASE_STEPS_A_TICK) {
      const t = b.clock + BASE_STEP_MS / 2;
      const e = sunAt(mid.x, mid.y, t);
      const sun = e > 0 ? Math.sin((e * Math.PI) / 180) : 0;
      const before = { ...b.stock };
      const hours = BASE_STEP_MS / H;
      const staffed = staffing(b.mods, b.crew);
      const r = baseStep(b.mods, g.cables, b.stock, sun, hours, staffed);
      // the crew: their supplies, the greenhouses' food, the labs' science; home when a supply runs low
      let grow = 0,
        lab = 0;
      for (const m of b.mods) {
        const k = r.work.get(m.id) ?? 0;
        if (m.kind === 'greenhouse') grow += k;
        else if (m.kind === 'lab') lab += k;
      }
      b.grow = grow;
      if (b.crew > 0) {
        lifeStep(b.life, b.crew, grow, hours);
        if (lab > 0) this.hooks.science(b.ownerId, lab * LAB_WORKERS * LAB_SCIENCE_HOUR * hours);
        this.crewCheck(b, r.work, b.clock + BASE_STEP_MS);
      }
      const perSol = 88_775_244 / BASE_STEP_MS;
      b.rate = {
        h2o: Math.round((b.stock.h2o - before.h2o) * perSol),
        ch4: Math.round((b.stock.ch4 - before.ch4) * perSol),
        o2: Math.round((b.stock.o2 - before.o2) * perSol),
      };
      b.power = r.power;
      b.work = Object.fromEntries(r.work);
      b.dead = b.mods.filter((m) => !r.live.has(r.grids.mod.get(m.id)!)).map((m) => m.id);
      // (the tiles a machine charges on: a live grid's cable, and next to its modules and cable)
      const charge = new Set<number>();
      const live = (c: number | undefined): boolean => c !== undefined && r.live.has(c);
      for (const [k, c] of r.grids.cable) if (live(c)) charge.add(k);
      for (const m of b.mods)
        if (live(r.grids.mod.get(m.id)))
          for (let j = -1; j <= m.h; j++)
            for (let i = -1; i <= m.w; i++) if ((i < 0 || i >= m.w) !== (j < 0 || j >= m.h)) charge.add(tileKey(m.x + i, m.y + j));
      for (const [k, c] of r.grids.cable) if (live(c)) for (let d = 0; d < 4; d++) charge.add(tileKey(keyX(k) + DX[d], keyY(k) + DY[d]));
      g.charge = charge;
      b.clock += BASE_STEP_MS;
      this.dirty = true;
    }
    if (b.clock + BASE_STEP_MS <= now) b.clock = Math.floor(now / BASE_STEP_MS) * BASE_STEP_MS; // (too far behind: let go)
    return n > 0;
  }
  /** b's crew, a step done: a lander of them flies home once a supply is down to EVAC_DAYS (the next, a step later,
   *  if still so); with a supply out, those left are lost. */
  private crewCheck(b: Base, work: ReadonlyMap<number, number>, t: number): void {
    const d = daysLeft(b.life, b.crew, b.grow, roomOf(b.mods, work));
    if (d === null || d > EVAC_DAYS) return;
    if (this.flyHome(b, t, true)) return;
    if (d > 0) return;
    const n = b.crew;
    b.crew = 0;
    this.dirty = true;
    log(`${b.cityName}'s Mars crew: ${n} lost`);
    this.hooks.toast({ playerId: b.ownerId, kind: 'error', big: true, msg: copy.marsBase.news.crewLost(n) });
    this.hooks.toast({ playerId: '*', except: b.ownerId, kind: 'info', msg: copy.marsBase.news.sCrewLost(b.cityName, n) });
    this.hooks.mine(b.ownerId);
  }
  /** Cargo c of b touches down: its lander on the ground (at the spot picked, or the nearest free one), what it brought
   *  round it. */
  private touchdown(b: Base, fid: string, c: Cargo, t: number): void {
    const l = c.land!;
    delete b.cargo[fid];
    this.hooks.landed(fid);
    const g = this.ground(b);
    const spot = nearestLanding(g, l.x, l.y);
    if (!spot) {
      // (nowhere free near it: it stays in orbit for another try)
      b.cargo[fid] = { manifest: c.manifest };
      this.hooks.toast({ playerId: b.ownerId, kind: 'error', msg: copy.marsBase.news.aborted });
      this.dirty = true;
      return;
    }
    b.landers.push({ x: spot.x, y: spot.y, at: t, ...(c.crew ? { crew: true as const } : {}) });
    // (cargo landers past the most are taken apart, the oldest first; crew landers wait to fly their crew home)
    while (b.landers.filter((q) => !q.crew).length > LANDERS_MAX)
      b.landers.splice(
        b.landers.findIndex((q) => !q.crew),
        1,
      );
    if (c.crew) {
      b.crew += c.crew;
      b.trip = c.trip ?? b.trip;
      for (const k of MARS_SUPPLY_IDS) b.life[k] = Math.min(LIFE_MAX_KG, b.life[k] + c.crew * CREW_USE[k] * CREW_BRINGS_DAYS);
    }
    // (the first cargo down: the survey rover, parked, joins the base as its first rover, Dec 20)
    if (!b.clean) {
      const a = this.hooks.adopt(b.ownerId, t);
      if (a) {
        const r = this.addMachine(b, 'rover', a.x, a.y, a.dir, t);
        r.m.regs.P = Math.min(ROVER_CAP, a.P);
        r.wear = a.wear;
        for (let i = 0; i + 1 < a.tracks.length && r.tracks.length < MACHINE_TRACKS_MAX * 3; i += 2) r.tracks.push(a.tracks[i], a.tracks[i + 1], t);
      }
    }
    this.moved(b);
    const spots = aroundLander(this.ground(b), spot.x, spot.y, 8);
    let machines = 0,
      crates = 0;
    for (const k of ['robot', 'rover', ...BASE_MOD_IDS, 'cable', ...MARS_SUPPLY_IDS] as const) {
      const n = c.manifest[k] ?? 0;
      for (let i = 0; i < n; i++) {
        if (k === 'cable') {
          b.stock.cable = Math.min(CABLES_MAX - b.cables.length, b.stock.cable + CABLE_PER_DRUM);
          continue;
        }
        if (k === 'water' || k === 'oxygen' || k === 'food') {
          b.life[k] = Math.min(LIFE_MAX_KG, b.life[k] + SUPPLY_KG);
          continue;
        }
        const s = spots.shift();
        if (!s) break;
        if (k === 'robot' || k === 'rover') {
          this.addMachine(b, k, s.x, s.y, s.dir, t);
          machines++;
        } else {
          b.crates.push({ id: b.nextId++, kind: k, x: s.x, y: s.y });
          crates++;
        }
      }
    }
    const first = !b.clean;
    b.clean = true;
    this.moved(b);
    b.dirtyGround = true;
    this.dirty = true;
    log(`${b.cityName}'s cargo lander touched down on Mars at ${spot.x},${spot.y}`);
    if (c.crew) {
      this.hooks.toast({ playerId: b.ownerId, kind: 'success', big: true, msg: copy.marsBase.news.crewDown(c.crew) });
      this.hooks.toast({ playerId: '*', except: b.ownerId, kind: 'info', msg: copy.marsBase.news.sCrewDown(b.cityName) });
    } else {
      this.hooks.toast({ playerId: b.ownerId, kind: 'success', big: true, msg: copy.marsBase.news.down(machines, crates) });
      this.hooks.toast({ playerId: '*', except: b.ownerId, kind: 'info', msg: copy.marsBase.news.sDown(b.cityName) });
    }
    if (first) this.hooks.toast({ playerId: b.ownerId, kind: 'success', msg: copy.marsBase.news.clean });
    this.hooks.mine(b.ownerId);
    this.save();
  }
  private addMachine(b: Base, kind: MachineKind, x: number, y: number, dir: Dir, t: number): Mach {
    const cap = capOf(kind);
    const m = boot({ x, y, dir }, {}, cap);
    m.end = 'pass';
    const r: Mach = {
      id: crypto.randomUUID(),
      kind,
      n: b.machines.filter((q) => q.kind === kind).length + 1,
      m,
      program: '',
      running: false,
      busyUntil: t,
      clock: t,
      frac: 0,
      wear: 0,
      lost: false,
      look: null,
      nightAt: 0,
      uplink: null,
      stop: null,
      log: [],
      programs: [],
      tracks: [],
      landedAt: t,
    };
    b.machines.push(r);
    this.entry(r, t, 'LAND', -1, 0);
    return r;
  }

  /** Machine r up to `now`: its battery, what arrives, its instructions. */
  private advance(b: Base, r: Mach, now: number): void {
    for (let n = 0; n < STEPS_A_TICK && !r.lost; n++) {
      const tStep = r.running ? r.busyUntil : Infinity,
        tUp = r.uplink?.arrives ?? Infinity,
        tStop = r.stop?.arrives ?? Infinity;
      const next = Math.min(tStep, tUp, tStop);
      if (next > now) {
        this.charge(b, r, now);
        return;
      }
      this.charge(b, r, next);
      if (r.lost) return;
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
        r.m = boot(r.m.pose, {}, capOf(r.kind));
        Object.assign(r.m.regs, { P: old.P, L: old.L, D: old.D });
        r.program = u.program;
        delete r.need;
        this.programs.delete(r.id);
        r.running = true;
        r.busyUntil = next;
        this.entry(r, next, 'UP', 0, 0);
        r.programs.push({ seen: next, text: u.program });
        if (r.programs.length > 3) r.programs.shift();
      } else this.run(b, r, next);
      this.dirty = true;
    }
  }

  /** The battery from r.clock to `to`: by a live grid it charges; else the sun charges one with no program and the
   *  heaters drain it at night, and empty at night it is hurt. */
  private charge(b: Base, r: Mach, to: number): void {
    const { x, y } = r.m.pose;
    const cap = capOf(r.kind);
    const grid = this.ground(b).charge.has(tileKey(x, y));
    while (r.clock < to) {
      const end = Math.min(to, r.clock + BASE_STEP_MS),
        mid = (r.clock + end) / 2,
        h = (end - r.clock) / H;
      const night = sunAt(x, y, mid) <= 0;
      if (grid) r.frac += GRID_CHARGE_WH * 6 * h;
      else if (night) r.frac -= HEAT_PER_H * h;
      else if (!r.running || r.need) r.frac += sunPower(x, y, mid) * h * 6;
      r.clock = end;
      const whole = Math.trunc(r.frac);
      if (!whole) continue;
      r.frac -= whole;
      const P = Math.max(0, Math.min(cap, r.m.regs.P + whole));
      if (P === r.m.regs.P) r.frac = 0;
      r.m.regs.P = P;
      if (!grid && night && P <= 0 && end - r.nightAt >= NIGHT_GAP_MS) {
        r.nightAt = end;
        r.wear = Math.min(ROVER_WORN, r.wear + WEAR.night);
        this.entry(r, end, 'NIGHT', -1, 0, { hurt: WEAR.night });
        this.checkLost(b, r, end);
        if (r.lost) return;
      }
    }
  }

  /** The ground machine r drives over and works on, at `t`. */
  private groundFor(b: Base, r: Mach, t: number): Ground {
    const h = this.heights!;
    return {
      at: (x, y) => {
        if (offMap(y)) return AHEAD.edge;
        const p = r.m.pose;
        if (steep(h, p.x, p.y, x, y)) return AHEAD.edge;
        return aheadOf(this.ground(b), x, y, r.id);
      },
      ice: (x, y) => iceAt(h, x, y),
      sun: (mm) => sunPower(mm.pose.x, mm.pose.y, t),
      act: (op, m) => this.act(b, r, op, m),
    };
  }

  /** An arm's or clean-up instruction: why it couldn't, or null. */
  private act(b: Base, r: Mach, op: Op, m: Machine): Why | null {
    const g = this.ground(b);
    const { x, y, dir } = m.pose;
    const ax = wrapX(x + DX[dir]),
      ay = y + DY[dir];
    if (op === 'GRAB') {
      if (r.kind !== 'robot') return 'act';
      if (r.carry) return 'full';
      const c = crateAt(g, ax, ay);
      if (c) {
        b.crates.splice(b.crates.indexOf(c), 1);
        r.carry = c.kind;
      } else {
        const md = modAt(g, ax, ay);
        if (!md) return 'nothing';
        // (taken up again, packed: what its tank held stays in the stock as far as the others hold it)
        b.mods.splice(b.mods.indexOf(md), 1);
        r.carry = md.kind;
        const caps = tankCaps(b.mods);
        for (const k of ['h2o', 'ch4', 'o2'] as const) b.stock[k] = Math.min(b.stock[k], caps[k]);
      }
      this.groundChanged(b);
      return null;
    }
    if (op === 'DROP') {
      if (r.kind !== 'robot') return 'act';
      if (!r.carry) return 'empty';
      const d = MARS_CARGO[r.carry];
      const rect = dropRect(x, y, dir, d.w!, d.h!);
      if (!canDrop(g, rect, r.id)) return 'blocked';
      b.mods.push({ id: b.nextId++, kind: r.carry, x: wrapX(rect.x), y: rect.y, w: rect.w, h: rect.h, ...(r.carry === 'battery' ? { kwh: 0 } : {}) });
      delete r.carry;
      this.groundChanged(b);
      return null;
    }
    if (op === 'CABLE') {
      if (r.kind !== 'robot') return 'act';
      const k = tileKey(x, y);
      if (!inBase(b.site, x, y)) return 'far';
      if (g.cables.has(k)) return 'laid';
      if (b.stock.cable < 1 || b.cables.length >= CABLES_MAX) return 'noCable';
      b.stock.cable--;
      b.cables.push(k);
      this.groundChanged(b);
      return null;
    }
    if (op === 'SMASH' || op === 'FILL') {
      // (anywhere it can reach, in its base or out of it: the ground is everyone's, Dec 20)
      if (!b.clean) return 'act';
      const want = op === 'SMASH' ? AHEAD.rock : AHEAD.sand;
      if (offMap(ay) || objectAt(g, ax, ay, r.id) || groundOf(g, ax, ay) !== want) return op === 'SMASH' ? 'noRock' : 'noSand';
      if (this.clearedBy.size >= CLEARED_ALL_MAX || this.clearedOf(b.ownerId) >= CLEARED_MAX) return 'clearedMax';
      const k = tileKey(ax, ay);
      this.clearedBy.set(k, b.ownerId);
      this.cleared.add(k);
      this.groundChanged(b);
      return null;
    }
    return 'act';
  }
  /** How many tiles mayor id has cleared. */
  private clearedOf(id: string): number {
    let n = 0;
    for (const who of this.clearedBy.values()) if (who === id) n++;
    return n;
  }
  /** Every tile cleared: x, y pairs. */
  clearedTiles(): number[] {
    return [...this.clearedBy.keys()].flatMap((k) => [keyX(k), keyY(k)]);
  }
  private groundChanged(b: Base): void {
    this.moved(b);
    b.dirtyGround = true;
    this.dirty = true;
  }

  /** Machine r's next instruction, starting at `t`. */
  private run(b: Base, r: Mach, t: number): void {
    let p = this.programs.get(r.id);
    if (!p) this.programs.set(r.id, (p = parse(r.program).program));
    if (r.need) {
      if (r.m.regs.P < r.need) {
        r.busyUntil = t + BASE_STEP_MS;
        return;
      }
      delete r.need;
    }
    const m = r.m,
      before = poseKey(m),
      looked = r.look === before && m.regs.L === AHEAD.rock,
      held = r.carry;
    const from = { x: m.pose.x, y: m.pose.y };
    const ev = step(p, m, this.groundFor(b, r, t));
    if (!ev && m.why === 'power') {
      r.need = SPEC[p[m.pc].op].power;
      m.end = '';
      m.why = '';
      delete m.whyN;
      r.busyUntil = t + BASE_STEP_MS;
      this.entry(r, t, 'CHARGE', m.pc, 0);
      return;
    }
    if (!ev) {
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
    else if (m.why === 'edge' && !offMap(m.pose.y + DY[ev.op === 'BCK' ? (m.pose.dir + 2) % 4 : m.pose.dir])) m.why = 'steep';
    const moved = from.x !== m.pose.x || from.y !== m.pose.y;
    if (moved) {
      this.moved(b);
      r.tracks.push(m.pose.x, m.pose.y, t);
      if (r.tracks.length > MACHINE_TRACKS_MAX * 3) r.tracks.splice(0, r.tracks.length - MACHINE_TRACKS_MAX * 3);
    }
    if (hurt) r.wear = Math.min(ROVER_WORN, r.wear + hurt);
    if (m.end) r.running = false;
    const item = ev.op === 'GRAB' ? r.carry : ev.op === 'DROP' ? held : undefined;
    if (ev.op !== 'LABEL' && ev.op !== 'NOTE')
      this.entry(r, t, ev.op, ev.line, ms, {
        ...(ev.value !== undefined ? { value: ev.value } : {}),
        ...(m.end ? { why: m.why } : {}),
        ...(hurt ? { hurt } : {}),
        ...(item && !m.end ? { item } : {}),
      });
    this.checkLost(b, r, t);
  }

  /** Worn out: it stops for good where it is, a wreck; what it held stays there, packed. */
  private checkLost(b: Base, r: Mach, t: number): void {
    if (r.wear < ROVER_WORN || r.lost) return;
    r.lost = true;
    r.running = false;
    r.uplink = r.stop = null;
    this.entry(r, t, 'LOST', -1, 0, { why: 'lost' });
    b.wrecks.push({ kind: r.kind, x: r.m.pose.x, y: r.m.pose.y, dir: r.m.pose.dir, at: t });
    if (b.wrecks.length > BASE_WRECKS_MAX) b.wrecks.splice(0, b.wrecks.length - BASE_WRECKS_MAX);
    if (r.carry) {
      const s = aroundLander(this.ground(b), r.m.pose.x, r.m.pose.y, 3)[0];
      if (s) b.crates.push({ id: b.nextId++, kind: r.carry, x: s.x, y: s.y });
      delete r.carry;
    }
    b.machines.splice(b.machines.indexOf(r), 1);
    this.groundChanged(b);
    this.hooks.toast({ playerId: b.ownerId, kind: 'error', msg: copy.marsBase.news.lost(machineName(r.kind, r.n)) });
    log(`${b.cityName}'s Mars ${r.kind} ${r.n} is lost at ${r.m.pose.x},${r.m.pose.y}`);
  }

  private entry(r: Mach, at: number, op: RoverLogEntry['op'], line: number, ms: number, more: Partial<RoverLogEntry> = {}): void {
    const g = r.m.regs;
    r.log.push({ at, seen: at, op, line, x: r.m.pose.x, y: r.m.pose.y, dir: r.m.pose.dir, regs: [g.a, g.b, g.c, g.L, g.D, g.P], wear: r.wear, ms, ...more });
    if (r.log.length > MACHINE_LOG_MAX) r.log.splice(0, r.log.length - MACHINE_LOG_MAX);
    this.dirty = true;
  }

  // --- what the pages are told -----------------------------------------------------------------------------------------

  /** Mayor p's base, as the Earth sees it (null: none). */
  mine(p: PlayerRecord, _now = Date.now()): MyMarsBase | null {
    const b = this.bases.get(p.id);
    if (!b) return null;
    const flights = this.hooks.flights(p.id);
    const cargo: MyCargo[] = Object.entries(b.cargo).flatMap(([id, c]) => {
      const f = flights.find((q) => q.id === id);
      if (!f) return [];
      return [
        {
          id,
          stage: c.land ? ('landing' as const) : f.arrived ? ('orbit' as const) : ('flying' as const),
          arriveAt: f.arriveAt,
          manifest: { ...c.manifest },
          ...(c.crew ? { crew: c.crew } : {}),
          landing: c.land ? { at: c.land.at, arrives: c.land.arrives, down: c.land.down, x: c.land.x, y: c.land.y } : null,
        },
      ];
    });
    return {
      site: { ...b.site },
      stock: { ...b.stock },
      caps: tankCaps(b.mods),
      power: { ...b.power },
      rate: { ...b.rate },
      clean: b.clean,
      cargo,
      machines: b.machines.map((r) => this.summary(r)),
      crew: {
        ...this.crewOf(b),
        home: b.home.map((h) => ({ ...h })),
        room: roomOf(b.mods, b.work),
        life: { ...b.life },
        use: lifeUse(b.crew, b.grow),
        days: daysLeft(b.life, b.crew, b.grow, roomOf(b.mods, b.work)),
        landers: b.landers.filter((l) => l.crew).length,
        workers: staffing(b.mods, b.crew).size,
      },
    };
  }
  private summary(r: Mach): MachineSummary {
    return {
      id: r.id,
      kind: r.kind,
      n: r.n,
      x: r.m.pose.x,
      y: r.m.pose.y,
      P: r.m.regs.P,
      cap: capOf(r.kind),
      wear: r.wear,
      lost: r.lost,
      running: r.running,
      ...(r.carry ? { carry: r.carry } : {}),
    };
  }
  /** Mayor p's machine `mid`, as its panel shows it (the rover panel's shape: MyMarsRover), or null. */
  machine(p: PlayerRecord, mid: string, now = Date.now()): MyMarsRover | null {
    const b = this.bases.get(p.id),
      r = b?.machines.find((q) => q.id === mid);
    if (!b || !r) return null;
    const solved = Object.keys(p.roverYard ?? {}).map(Number);
    const kit = machineKit(r.kind, solved, b.clean);
    const seen = r.log.filter((e) => e.seen <= now);
    let last = seen[seen.length - 1] ?? null;
    if (last && last.regs[5] !== r.m.regs.P && !r.running) last = { ...last, regs: [...last.regs.slice(0, 5), r.m.regs.P] as RoverLogEntry['regs'] };
    return {
      stage: r.lost ? 'lost' : 'ground',
      ops: [...kit.ops],
      regs: [...MINE, ...SENSORS.filter((s) => kit.regs.has(s))],
      memory: roverMemory(solved),
      last,
      running: r.running,
      program: [...r.programs].reverse().find((q) => q.seen <= now)?.text ?? '',
      uplink: r.uplink && { ...r.uplink },
      stop: r.stop && { ...r.stop },
      landing: null,
      log: seen.slice(-MACHINE_LOG_SENT),
      goals: [],
      progress: noProgress(),
      done: {},
      reports: [],
      landedAt: r.landedAt,
      light: lightMs(now),
      machine: { id: r.id, kind: r.kind, n: r.n, cap: capOf(r.kind), ...(r.carry ? { carry: r.carry } : {}) },
    };
  }

  /** Every base, for everyone's Mars map. */
  infos(): MarsBaseInfo[] {
    return [...this.bases.values()].map((b) => ({
      ownerId: b.ownerId,
      cityName: b.cityName,
      color: b.color,
      site: { ...b.site },
      mods: b.mods.map((m) => ({
        id: m.id,
        kind: m.kind,
        x: m.x,
        y: m.y,
        w: m.w,
        h: m.h,
        ...((b.work[m.id] ?? 0) > 0.01 ? { on: true } : {}),
        ...(b.dead?.includes(m.id) ? { off: true } : {}),
      })),
      crates: b.crates.map((c) => ({ ...c })),
      landers: b.landers.map((l) => ({ ...l })),
      cables: b.cables.flatMap((k) => [keyX(k), keyY(k)]),
      ...(Object.values(b.cargo).some((c) => c.land)
        ? {
            coming: Object.values(b.cargo).flatMap((c) =>
              c.land ? [{ x: c.land.x, y: c.land.y, down: c.land.down, ...(c.crew ? { crew: true as const } : {}) }] : [],
            ),
          }
        : {}),
    }));
  }
  /** The machines on the map (as rovers, each with its id and kind), and the wrecks; landers coming down. */
  map(now = Date.now()): { rovers: MarsRoverInfo[]; wrecks: MarsWreck[]; landing: { ownerId: string; x: number; y: number; down: number }[] } {
    const rovers: MarsRoverInfo[] = [],
      wrecks: MarsWreck[] = [],
      landing: { ownerId: string; x: number; y: number; down: number }[] = [];
    for (const b of this.bases.values()) {
      for (const r of b.machines) {
        if (r.landedAt > now) continue;
        const tracks: number[] = [];
        for (let i = 0; i < r.tracks.length; i += 3) tracks.push(r.tracks[i], r.tracks[i + 1]);
        const info: MarsRoverInfo = {
          ownerId: b.ownerId,
          cityName: b.cityName,
          color: b.color,
          x: r.m.pose.x,
          y: r.m.pose.y,
          dir: r.m.pose.dir,
          tracks,
          mid: r.id,
          kind: r.kind,
          ...(r.carry ? { carry: r.carry } : {}),
        };
        const path = pathOf(r.log, now);
        if (path) info.path = path;
        rovers.push(info);
      }
      for (const w of b.wrecks) wrecks.push({ cityName: b.cityName, color: b.color, x: w.x, y: w.y, dir: w.dir, at: w.at, kind: w.kind });
      for (const c of Object.values(b.cargo))
        if (c.land && now >= c.land.down - CARGO_LANDING_MS - LANDING_LEAD_MS)
          landing.push({ ownerId: b.ownerId, x: c.land.x, y: c.land.y, down: c.land.down });
    }
    return { rovers, wrecks, landing };
  }

  // --- the rest ------------------------------------------------------------------------------------------------------

  /** p's city is gone: its base with it. */
  cityEnded(id: string): void {
    if (!this.bases.delete(id)) return;
    this.grounds.delete(id);
    this.save();
    this.hooks.bases();
    this.hooks.map();
  }
  /** devBase: mayor id's base lives `ms` on at once (its times moved back). */
  devSkip(id: string, ms: number, now = Date.now()): boolean {
    const b = this.bases.get(id);
    if (!b) return false;
    const back = (t: number): number => t - ms;
    b.clock = back(b.clock);
    for (const c of Object.values(b.cargo)) if (c.land) c.land = { ...c.land, at: back(c.land.at), arrives: back(c.land.arrives), down: back(c.land.down) };
    for (const r of b.machines) {
      r.busyUntil = back(r.busyUntil);
      r.clock = back(r.clock);
      r.nightAt = back(r.nightAt);
      r.landedAt = back(r.landedAt);
      if (r.uplink) r.uplink = { ...r.uplink, at: back(r.uplink.at), arrives: back(r.uplink.arrives) };
      if (r.stop) r.stop = { at: back(r.stop.at), arrives: back(r.stop.arrives) };
      for (const e of r.log) e.at = e.seen = back(e.at);
      for (const q of r.programs) q.seen = back(q.seen);
      for (let i = 2; i < r.tracks.length; i += 3) r.tracks[i] = back(r.tracks[i]);
    }
    this.tick(now);
    this.save();
    return true;
  }
  /** devBase: a cargo lander with `manifest` down at once by mayor id's site (a base made for it), as if flown. */
  devCargo(p: PlayerRecord, manifest: MarsManifest, now = Date.now()): boolean {
    const site = this.hooks.site(p.id);
    if (!site) return false;
    const fid = `dev-${crypto.randomUUID()}`;
    this.launched(p, fid, manifest, now);
    const b = this.bases.get(p.id)!;
    const mid = homeOf(b.site);
    const spot = nearestLanding(this.ground(b), mid.x + 4, mid.y - 1, BASE_R_DEV);
    if (!spot) return false;
    b.cargo[fid].land = { x: spot.x, y: spot.y, at: now - 1, arrives: now - 1, down: now - 1 };
    this.touchdown(b, fid, b.cargo[fid], now);
    return true;
  }
  /** devBase: a crew of `n` down at once by mayor id's site, as if flown (the lock not checked). */
  devCrew(p: PlayerRecord, n: number, now = Date.now()): boolean {
    const b = this.bases.get(p.id);
    if (!b) return false;
    const fid = `dev-${crypto.randomUUID()}`;
    b.cargo[fid] = { manifest: {}, crew: n, trip: 30 * 24 * H };
    const mid = homeOf(b.site);
    const spot = nearestLanding(this.ground(b), mid.x - 4, mid.y + 3, BASE_R_DEV);
    if (!spot) {
      delete b.cargo[fid];
      return false;
    }
    b.cargo[fid].land = { x: spot.x, y: spot.y, at: now - 1, arrives: now - 1, down: now - 1 };
    this.touchdown(b, fid, b.cargo[fid], now);
    return true;
  }
  /** devBase: put the base's stock at these numbers (kg). */
  devStock(id: string, s: Partial<BaseStock>): void {
    const b = this.bases.get(id);
    if (!b) return;
    Object.assign(b.stock, s);
    this.save();
    this.hooks.mine(id);
  }
  /** devBase: mayor id's base gone. */
  devClear(id: string): void {
    this.cityEnded(id);
  }
  reset(): void {
    this.bases.clear();
    this.clearedBy.clear();
    this.cleared.clear();
    this.grounds.clear();
    fs.rmSync(this.file, { force: true });
  }
  /** (tests) how far a tile is from mayor id's site */
  fromSite(id: string, x: number, y: number): number {
    const b = this.bases.get(id);
    return b ? fromSite(b.site, x, y) : Infinity;
  }
}
const BASE_R_DEV = 10;
/** Where a base's dev landings go: by its site, or its plot's middle when its plot was moved off the site. */
function homeOf(s: SiteBox): { x: number; y: number } {
  const m = siteMid(s);
  if (inBase(s, m.x, m.y)) return m;
  const p = plotOf(s);
  return { x: p.x + p.w / 2, y: p.y + p.h / 2 };
}
/** Crews on their way home kept (the oldest let go). */
const HOME_MAX = 20;

/** "Robot 1", "Rover 2". */
export const machineName = (kind: MachineKind, n: number): string => copy.marsBase.machine[kind](n);

/** A machine's steps seen by `now` that ended within PATH_MS, and the one before (as marsrovers.ts pathOf). */
function pathOf(seen: readonly RoverLogEntry[], now: number): RoverStep[] | undefined {
  let i = seen.length;
  while (i > 0 && seen[i - 1].seen + seen[i - 1].ms >= now - PATH_MS) i--;
  if (i === seen.length) return undefined;
  return seen.slice(Math.max(0, i - 1, seen.length - PATH_MAX)).map((e) => ({ op: e.op, x: e.x, y: e.y, dir: e.dir, at: e.seen, ms: e.ms }));
}
