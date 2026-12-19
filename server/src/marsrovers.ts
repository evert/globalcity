// The cities' rovers on Mars (docs/mars-rover.md, Phase 2). Each city has at most one: landed where its mayor picked,
// it runs the program its mayor last sent, one instruction when its time comes (FWD two real minutes), on the
// machine of rovervm.ts and the ground of marsground.ts. Every command (Land here, a program, Stop) reaches it a light
// time after it is sent; what it does is seen on the Earth as it happens (`seen` is its time: the delay is the
// commands' only, Dec 18). Its battery charges in
// the sun and its heaters drain it at night; bad failures wear it out, and a worn-out rover is lost, its wreck left for
// everyone to see. Kept in marsrovers.json with every time it goes by, so a restart catches up where it was. Bounded:
// one rover a city, its log, tracks and power readings rings, a few wrecks a city.
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  AHEAD,
  HEAT_PER_H,
  MARS_GOAL_KINDS,
  ROVER_CAP,
  ROVER_LANDING_MS,
  ROVER_MEMORY,
  ROVER_WORN,
  SPEC,
  WEAR,
  boot,
  goalsMet,
  halt,
  landingGoals,
  lightMs,
  marsGround,
  noProgress,
  offMap,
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
  type Heights,
  type Machine,
  type MarsGoal,
  type MarsGoalKind,
  type MarsRoverInfo,
  type MarsWreck,
  type MyMarsRover,
  type Program,
  type RoverLogEntry,
} from '@globalcity/shared';
import { atomicWrite } from './persist.ts';
import type { PlayerRecord } from './players.ts';
import type { MoonBaseHooks } from './moonbases.ts';
import { log, warn } from './util.ts';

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
/** Pages hear of a landing this long before it is seen starting, so they show it from its start (the tick is a few
 *  seconds); they draw nothing of it till then. */
export const LANDING_LEAD_MS = 10_000;
/** What a page is sent of the log. */
export const LOG_SENT = 40;
/** Wrecks kept: of each city, and in all. */
export const WRECKS_A_CITY = 3,
  WRECKS_MAX = 100;
/** Saved at most this often while rovers drive (and at once when a mayor does something). */
const SAVE_MS = 30_000;
/** At most this many instructions a rover runs in one go (a restart after a long time catches up over a few ticks). */
const STEPS_A_TICK = 20_000;

/** The instructions that do something out there: these are logged (the sums and jumps only when a run ends on them). */
const OUT_THERE = new Set(['FWD', 'BCK', 'LFT', 'RGT', 'LOOK', 'DRL', 'PIC', 'AIR', 'WAIT']);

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
}
interface City {
  /** the goals done, and when (on Mars) */
  done: Partial<Record<MarsGoalKind, number>>;
}
interface SaveFile {
  rovers: Rover[];
  cities: Record<string, City>;
  wrecks: (MarsWreck & { ownerId: string; seen: number })[];
}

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
const landOf = (r: Rover): RoverLogEntry | undefined => (r.log[0]?.op === 'LAND' ? r.log[0] : r.log.find((e) => e.op === 'LAND'));
const poseKey = (m: Machine): string => `${m.pose.x},${m.pose.y},${m.pose.dir}`;

export class MarsRovers {
  private readonly rovers = new Map<string, Rover>();
  private readonly cities = new Map<string, City>();
  private wrecks: SaveFile['wrecks'] = [];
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
    /** mayor `id`'s rover on its way (when it gets there), or in orbit; null: neither */
    flight(id: string): { arriveAt: number; arrived: boolean } | null;
  } = { toast: () => {}, mine: () => {}, map: () => {}, landed: () => {}, flight: () => null };

  /** file: where it is saved; heights: the Mars map's (null: no Mars here, nothing lands) */
  constructor(
    private readonly file: string,
    readonly heights: Heights | null,
  ) {
    try {
      if (fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as SaveFile;
        for (const r of f.rovers ?? []) this.rovers.set(r.ownerId, seenAsDone(r));
        for (const [id, c] of Object.entries(f.cities ?? {})) this.cities.set(id, c);
        this.wrecks = (f.wrecks ?? []).map((w) => ({ ...w, seen: w.at }));
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
  }

  private save(): void {
    const f: SaveFile = { rovers: [...this.rovers.values()], cities: Object.fromEntries(this.cities), wrecks: this.wrecks };
    atomicWrite(this.file, JSON.stringify(f));
    this.dirty = false;
  }
  /** The last save (shutdown). */
  flush(): void {
    if (this.dirty) this.save();
  }

  /** Has mayor `id` a rover on Mars that still works (as Mars knows: a lost one not)? */
  hasRover(id: string): boolean {
    const r = this.rovers.get(id);
    return !!r && !r.lost;
  }

  // --- what the mayor does -------------------------------------------------------------------------------------------

  /** Mayor p's rover, in orbit, lands on (x, y). Why not, or null. */
  land(p: PlayerRecord, x: number, y: number, now = Date.now()): string | null {
    const f = this.hooks.flight(p.id);
    if (!this.heights || !f?.arrived || this.hasRover(p.id)) return copy.marsRover.cant.notInOrbit;
    x = wrapX(Math.round(x));
    y = Math.round(y);
    const goals = landingGoals(this.heights, x, y);
    if (!goals) return copy.marsRover.cant.notThere;
    const m = boot({ x, y, dir: 1 }, {}, ROVER_CAP);
    m.end = 'pass';
    // (Land here reaches it a light time later, as a program does, and it comes down then: on the ground, its battery
    // and heaters and what it is sent count from then)
    const down = now + lightMs(now) + ROVER_LANDING_MS;
    const r: Rover = {
      id: crypto.randomUUID(),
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
      progress: noProgress(),
      log: [],
      programs: [],
      power: [],
      tracks: [],
      told: now,
    };
    this.entry(r, down, 'LAND', -1, 0);
    this.rovers.set(p.id, r);
    this.cities.set(p.id, this.cities.get(p.id) ?? { done: {} });
    log(`${p.name} (${p.cityName}) landed a rover on Mars at ${x},${y}`);
    this.hooks.landed(p.id);
    this.save();
    this.hooks.mine(p.id);
    return null;
  }

  /** Mayor p sends their rover a program. Why not, or null. */
  uplink(p: PlayerRecord, text: string, now = Date.now()): string | null {
    const r = this.rovers.get(p.id);
    if (!r || r.lost) return copy.marsRover.cant.noRover;
    if (r.uplink) return copy.marsRover.cant.onItsWay;
    const { program, error } = parse(String(text), roverKit(Object.keys(p.roverYard ?? {}).map(Number)));
    if (error >= 0) return copy.marsRover.cant.line(error + 1);
    if (!program.length) return copy.marsRover.cant.empty;
    if (size(program) > ROVER_MEMORY) return copy.marsRover.cant.memory(ROVER_MEMORY);
    r.uplink = { program: programText(program), at: now, arrives: Math.max(r.landedAt, now + lightMs(now)) };
    this.save();
    this.hooks.mine(p.id);
    return null;
  }

  /** Mayor p sends their rover Stop. */
  stop(p: PlayerRecord, now = Date.now()): string | null {
    const r = this.rovers.get(p.id);
    if (!r || r.lost) return copy.marsRover.cant.noRover;
    r.stop ??= { at: now, arrives: Math.max(r.landedAt, now + lightMs(now)) };
    this.save();
    this.hooks.mine(p.id);
    return null;
  }

  // --- time going by -------------------------------------------------------------------------------------------------

  /** Every rover's instructions as their times come, and what reaches the Earth told. */
  tick(now = Date.now()): void {
    let map = false;
    for (const r of this.rovers.values()) {
      if (!r.lost) this.advance(r, now);
      if (this.tell(r, now)) {
        map = true;
        this.hooks.mine(r.ownerId);
      }
    }
    if (map) this.hooks.map();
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
        this.entry(r, next, 'STOP', r.m.pc, 0, { why: 'stop' });
      } else if (next === tUp) {
        const u = r.uplink!;
        r.uplink = null;
        const old = r.m.regs;
        r.m = boot(r.m.pose, {}, ROVER_CAP);
        Object.assign(r.m.regs, { P: old.P, L: old.L, D: old.D });
        r.program = u.program;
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
      if (night) r.frac -= HEAT_PER_H * h;
      else if (!r.running) r.frac += sunPower(x, y, mid) * h * 6;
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
    const m = r.m,
      before = poseKey(m),
      looked = r.look === before && m.regs.L === AHEAD.rock;
    const ev = step(
      p,
      m,
      marsGround(
        h,
        () => m,
        () => t,
      ),
    );
    if (!ev) {
      // (ended without running one: the end of the listing, out of power, a label missing, too many steps)
      r.running = false;
      this.entry(r, t, 'END', m.pc, 0, { why: m.why });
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
    if ((moved || ev.op === 'DRL' || ev.op === 'PIC' || ev.op === 'AIR') && !(m.why === 'rock' || m.why === 'edge' || m.why === 'steep')) {
      const city = this.cities.get(r.ownerId) ?? { done: {} };
      this.cities.set(r.ownerId, city);
      const done = new Set(MARS_GOAL_KINDS.filter((k) => city.done[k] !== undefined));
      goals = goalsMet(h, r.goals, done, r.progress, { op: ev.op, x: m.pose.x, y: m.pose.y, dir: m.pose.dir, at: t });
      for (const k of goals) city.done[k] = t;
    }
    if (hurt) this.hurt(r, hurt);
    if (m.end) r.running = false;
    if (OUT_THERE.has(ev.op) || m.end) {
      this.entry(r, t, ev.op, ev.line, ms, {
        ...(ev.value !== undefined ? { value: ev.value } : {}),
        ...(m.end ? { why: m.why } : {}),
        ...(hurt ? { hurt } : {}),
        ...(goals.length ? { goals } : {}),
      });
    }
    if (moved) {
      r.tracks.push(m.pose.x, m.pose.y, t);
      if (r.tracks.length > TRACKS_MAX * 3) r.tracks.splice(0, r.tracks.length - TRACKS_MAX * 3);
    }
    this.checkLost(r, t);
  }

  private hurt(r: Rover, n: number): void {
    r.wear = Math.min(ROVER_WORN, r.wear + n);
  }
  /** Worn out: it stops for good, a wreck. */
  private checkLost(r: Rover, t: number): void {
    if (r.wear < ROVER_WORN || r.lost) return;
    r.lost = true;
    r.running = false;
    r.uplink = r.stop = null;
    this.entry(r, t, 'LOST', -1, 0, { why: 'lost' });
    this.wrecks.push({ ownerId: r.ownerId, cityName: r.cityName, color: r.color, x: r.m.pose.x, y: r.m.pose.y, dir: r.m.pose.dir, at: t, seen: t });
    this.boundWrecks();
    log(`${r.cityName}'s Mars rover is lost at ${r.m.pose.x},${r.m.pose.y}`);
  }
  private boundWrecks(): void {
    const mine = new Map<string, number>();
    for (let i = this.wrecks.length - 1; i >= 0; i--) {
      const n = (mine.get(this.wrecks[i].ownerId) ?? 0) + 1;
      mine.set(this.wrecks[i].ownerId, n);
      if (n > WRECKS_A_CITY) this.wrecks.splice(i, 1);
    }
    if (this.wrecks.length > WRECKS_MAX) this.wrecks.splice(0, this.wrecks.length - WRECKS_MAX);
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
    for (const e of r.log) {
      if (!fresh(e.seen)) continue;
      const own = (msg: string, kind: 'success' | 'error' | 'info' = 'success'): void => this.hooks.toast({ playerId: r.ownerId, kind, msg });
      if (e.op === 'LAND') {
        own(copy.marsRover.news.landed);
        this.hooks.toast({ playerId: '*', except: r.ownerId, kind: 'info', msg: copy.marsRover.news.sLanded(r.cityName) });
      }
      for (const k of e.goals ?? []) own(copy.marsRover.news.goal(copy.marsRover.goals[k]));
      if (e.op === 'LOST') own(copy.marsRover.news.lost, 'error');
    }
    r.told = now;
    this.dirty = true;
    return true;
  }

  // --- what the pages are told -----------------------------------------------------------------------------------------

  /** Mayor p's rover as the Earth sees it now (null: none, nor one on its way). */
  mine(p: PlayerRecord, now = Date.now()): MyMarsRover | null {
    const kit = roverKit(Object.keys(p.roverYard ?? {}).map(Number));
    const base = {
      ops: [...kit.ops],
      regs: [...MINE, ...SENSORS.filter((s) => kit.regs.has(s))],
      light: lightMs(now),
      done: this.seenDone(p.id, now),
    };
    const f = this.hooks.flight(p.id);
    const r = this.rovers.get(p.id);
    if (f && (!r || r.lost)) {
      return {
        ...base,
        stage: f.arrived ? 'orbit' : 'flying',
        arriveAt: f.arriveAt,
        last: null,
        running: false,
        program: '',
        uplink: null,
        stop: null,
        landing: null,
        log: [],
        goals: [],
        progress: noProgress(),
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
    let running = false;
    for (const e of seen) {
      if (e.op === 'UP') running = true;
      if (e.why) running = false;
    }
    const lost = !!last && seen.some((e) => e.op === 'LOST');
    // (what it has done of its goals, as seen: the site's tiles drilled, its samples)
    const progress = noProgress();
    for (const e of seen) {
      if (e.op === 'DRL' || e.op === 'AIR')
        goalsMet(this.heights ?? { at: () => 0 }, r.goals, new Set(), progress, { op: e.op, x: e.x, y: e.y, dir: e.dir, at: e.at });
    }
    return {
      ...base,
      stage: lost ? 'lost' : 'ground',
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
      progress,
      landedAt: r.landedAt,
    };
  }
  private seenDone(id: string, now: number): Partial<Record<MarsGoalKind, number>> {
    const d = this.cities.get(id)?.done ?? {};
    return Object.fromEntries(Object.entries(d).filter(([, t]) => t <= now));
  }

  /** Every rover and wreck, as the Earth sees them now. */
  map(now = Date.now()): { rovers: MarsRoverInfo[]; wrecks: MarsWreck[] } {
    const rovers: MarsRoverInfo[] = [];
    for (const r of this.rovers.values()) {
      const seen = r.log.filter((e) => e.seen <= now);
      // (coming down, or about to be seen to: the landing's place till anything else of it is seen)
      const land = landOf(r),
        last = seen[seen.length - 1] ?? (land && now >= land.seen - ROVER_LANDING_MS - LANDING_LEAD_MS ? land : undefined);
      if (!last || seen.some((e) => e.op === 'LOST')) continue;
      const tracks: number[] = [];
      for (let i = 0; i < r.tracks.length; i += 3) if (r.tracks[i + 2] <= now) tracks.push(r.tracks[i], r.tracks[i + 1]);
      const info: MarsRoverInfo = { ownerId: r.ownerId, cityName: r.cityName, color: r.color, x: last.x, y: last.y, dir: last.dir, tracks };
      if (land) info.landed = land.seen;
      const prev = seen[seen.length - 2];
      if ((last.op === 'FWD' || last.op === 'BCK') && prev && (prev.x !== last.x || prev.y !== last.y))
        info.from = { x: prev.x, y: prev.y, at: last.seen, ms: last.ms };
      rovers.push(info);
    }
    const wrecks = this.wrecks.filter((w) => w.seen <= now).map(({ ownerId: _o, seen: _s, ...w }) => w);
    return { rovers, wrecks };
  }

  // --- the rest ------------------------------------------------------------------------------------------------------

  /** p's city is gone: its rover is left where it is, a wreck, and what it did with it. */
  cityEnded(id: string, now = Date.now()): void {
    const r = this.rovers.get(id);
    if (!r && !this.cities.has(id)) return;
    if (r && !r.lost) {
      r.wear = ROVER_WORN;
      this.checkLost(r, now);
    }
    this.rovers.delete(id);
    this.cities.delete(id);
    this.save();
    this.hooks.map();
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
    for (const w of this.wrecks)
      if (w.ownerId === id) {
        w.at = back(w.at);
        w.seen = back(w.seen);
      }
    this.tick(now);
    this.save();
    return true;
  }
  /** devRover: mayor id's rover gone (no wreck), and its goals with it. */
  devClear(id: string): void {
    this.rovers.delete(id);
    this.cities.delete(id);
    this.wrecks = this.wrecks.filter((w) => w.ownerId !== id);
    this.save();
    this.hooks.map();
  }

  /** devReset: none. */
  reset(): void {
    this.rovers.clear();
    this.cities.clear();
    this.wrecks = [];
    fs.rmSync(this.file, { force: true });
  }
}
