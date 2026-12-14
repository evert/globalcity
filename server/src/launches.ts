// The spaceports' missions but for the Moon base landers (shared/src/missions.ts, docs/rockets.md): the probe, the
// weather and communications satellites, the Mars probe, crewed orbit and the Moon landing. One unlocks the next for its city. Each
// flies at the real pace (scaled on a sped-up server), and may fail on its climb (failChance, rolled at launch and kept
// from everyone till it happens). The probe beeps a few days and re-enters; crew come home and splash down; the
// satellites stay and work, till a space hazard destroys one: debris strikes in Earth orbit, rolled once a real day for
// each, and solar storms now and then that put every satellite at risk at once. Kept with the Earth's save
// (launches.json); a city's go with it when it ends. The spaceport, research and money checks are the Moon bases'
// (moonbases.ts cantFly), as the landers share them.
import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  CHUNK,
  DEBRIS_PER_DAY,
  FAIL_AFTER_MS,
  MISSIONS,
  STORM_EVERY_DAYS,
  failChance,
  isFlightKind,
  lonLatToTile,
  missionLower,
  missionWaitsFor,
  needsResearch,
  scienceNews,
  type FlightInfo,
  type FlightKind,
  type MissionInfo,
  type MissionKind,
  type SatelliteKind,
} from '@globalcity/shared';
import { spend, type Players, type PlayerRecord } from './players.ts';
import type { MoonBaseHooks } from './moonbases.ts';
import { atomicWrite } from './persist.ts';
import type { Splashdowns } from './splash.ts';
import { config } from './config.ts';
import { log, warn } from './util.ts';

const DAY = 86_400_000;
/** Days of debris rolls made up after the server was down (beyond that, the time is let go). */
const CATCH_UP_DAYS = 30;
/** Where the Moon landings land (the Sea of Tranquility): their plot, for the space view's lander card. */
const TRANQUILITY = lonLatToTile(23.47, 0.67);

interface FlightRec {
  id: string;
  ownerId: string;
  kind: FlightKind;
  launchAt: number;
  arriveAt: number;
  leaveAt: number | null;
  endAt: number | null;
  /** it fails on its climb (rolled at launch) */
  fails?: boolean;
  /** its city's spaceport (tile), and where crew splash down (splash.ts) */
  pad?: { x: number; y: number };
  splash?: { x: number; y: number };
  /** what has happened to it so far, so each step's news goes out once */
  arrived?: boolean;
  left?: boolean;
}
interface SaveFile {
  flights: FlightRec[];
  /** each mayor's missions done (a satellite: one that reached its orbit, ever) */
  done: Record<string, MissionKind[]>;
  /** each mayor's launches that made it (failChance) */
  madeIt: Record<string, number>;
  /** the last day's debris roll (ms epoch) */
  rolledAt: number;
  /** when the next solar storm comes (ms epoch) */
  stormAt: number;
}

/** The checks the Moon bases make for every launch (the spaceport, the research, a monument). */
export interface LaunchSite {
  cantFly(p: PlayerRecord): string | null;
  now(): number;
  /** p's spaceport, where crew from it splash down, and the capsules at sea */
  padOf?(p: PlayerRecord): { x: number; y: number } | null;
  splashFor?(pad: { x: number; y: number }, seed: string): { x: number; y: number } | null;
  splashes?: Splashdowns;
}

const lossNews: Record<'debris' | 'storm', string> = { debris: '☄️ Debris destroyed', storm: '☀️ The solar storm destroyed' };

export class Launches {
  private flights: FlightRec[] = [];
  private done = new Map<string, Set<MissionKind>>();
  private madeIt = new Map<string, number>();
  private rolledAt = 0;
  private stormAt = 0;
  hooks: MoonBaseHooks & {
    /** mayor `id`'s mission found a world (the Mars probe): its discovery milestone, unless their city has it; true
     *  when it's new (its news is told then) */
    discover?(id: string, world: 'mars'): boolean;
  } = { changed: () => {}, changedFor: () => {}, toast: () => {}, science: () => {} };
  /** the Moon bases: the checks every launch shares */
  site: LaunchSite | null = null;

  /** file: where they are saved; players: the Earth's mayors; rand: the dice (failures, hazards; seeded in tests). */
  constructor(
    private readonly file: string,
    private readonly players: Players,
    private readonly rand: () => number = Math.random,
  ) {
    try {
      if (fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<SaveFile>;
        this.flights = (f.flights ?? []).filter((x) => isFlightKind(x.kind));
        for (const [id, ks] of Object.entries(f.done ?? {})) this.done.set(id, new Set(ks));
        for (const [id, n] of Object.entries(f.madeIt ?? {})) this.madeIt.set(id, n);
        this.rolledAt = f.rolledAt ?? 0;
        this.stormAt = f.stormAt ?? 0;
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
  }

  private save(): void {
    const f: SaveFile = {
      flights: this.flights,
      done: Object.fromEntries([...this.done].map(([id, s]) => [id, [...s]])),
      madeIt: Object.fromEntries(this.madeIt),
      rolledAt: this.rolledAt,
      stormAt: this.stormAt,
    };
    atomicWrite(this.file, JSON.stringify(f));
  }
  private now(): number {
    return this.site?.now() ?? Date.now();
  }

  /** Has mayor `id` done mission `kind` (a satellite: ever had one reach its orbit)? */
  hasDone(id: string, kind: MissionKind): boolean {
    return !!this.done.get(id)?.has(kind);
  }
  /** The missions mayor `id` has done. */
  doneBy(id: string): MissionKind[] {
    return [...(this.done.get(id) ?? [])];
  }
  /** The chance mayor `id`'s next launch fails. */
  failChance(id: string): number {
    return failChance(this.madeIt.get(id) ?? 0);
  }
  /** Mayor `id` has a satellite of this kind at work. */
  working(id: string, kind: SatelliteKind): boolean {
    return this.flights.some((f) => f.ownerId === id && f.kind === kind && f.arrived);
  }
  /** Mayor `id`'s flight of this kind in progress, if any: one still on its way up, or with crew aboard (a satellite
   *  at work or a probe beeping in orbit doesn't count). Other kinds may fly at the same time: what depends on a
   *  mission waits for it to be done anyway. */
  private flying(id: string, kind: FlightKind): FlightRec | undefined {
    return this.flights.find((f) => f.ownerId === id && f.kind === kind && (!f.arrived || MISSIONS[f.kind].crew > 0));
  }

  /** The research mission `kind` still waits for (its name), or null. */
  waitsFor(kind: MissionKind): string | null {
    return missionWaitsFor(kind, this.players.science ?? 0);
  }

  /** Why p can't launch mission `kind` now, or null when they can. */
  cantLaunch(p: PlayerRecord, kind: FlightKind): string | null {
    const common = this.site?.cantFly(p);
    if (common) return common;
    const m = MISSIONS[kind];
    if (m.needs && !this.hasDone(p.id, m.needs)) return `First fly the ${missionLower(m.needs)}`;
    const tech = this.waitsFor(kind);
    if (tech) return needsResearch(tech);
    if (m.satellite) {
      if (this.flights.some((f) => f.ownerId === p.id && f.kind === kind)) return `Your city already has a ${missionLower(kind)}`;
    } else if (this.hasDone(p.id, kind)) return 'Your city has done this one';
    if (this.flying(p.id, kind)) return `Your city's ${missionLower(kind)} is under way`;
    if (p.funds < m.price) return `This launch costs $${m.price.toLocaleString('en-US')}`;
    return null;
  }

  /** Launch mission `kind` for p: paid for, its failure rolled now. Returns why not, or null. */
  launch(p: PlayerRecord, kind: FlightKind, now = this.now()): string | null {
    const why = this.cantLaunch(p, kind);
    if (why) return why;
    const m = MISSIONS[kind];
    spend(p, 'construction', m.price);
    this.players.dirty = true;
    const pace = (ms: number): number => Math.round(ms / Math.max(1e-6, config.missionSpeed));
    const arriveAt = now + pace(m.flightMs);
    const leaveAt = m.stayMs === null ? null : arriveAt + pace(m.stayMs);
    const f: FlightRec = {
      id: crypto.randomUUID(),
      ownerId: p.id,
      kind,
      launchAt: now,
      arriveAt,
      leaveAt,
      endAt: leaveAt === null ? null : leaveAt + pace(m.homeMs),
    };
    if (config.launchFails && this.rand() < this.failChance(p.id)) f.fails = true;
    const pad = this.site?.padOf?.(p);
    if (pad) f.pad = pad;
    const splash = pad && m.crew > 0 ? this.site?.splashFor?.(pad, f.id) : null;
    if (splash) f.splash = splash;
    this.flights.push(f);
    this.save();
    log(`${p.name} (${p.cityName}) launched the ${missionLower(kind)}${f.fails ? ' (fails)' : ''}`);
    this.hooks.toast({ playerId: '*', except: p.id, kind: 'info', msg: `🚀 ${this.cityOf(p.id)} launches ${a(missionLower(kind))}` });
    this.hooks.changed();
    this.hooks.changedFor(p.id);
    return null;
  }

  /** Failures, arrivals, departures for home, splashdowns and the hazards, as their times come. */
  tick(now = this.now()): void {
    let changed = false;
    for (const f of [...this.flights]) {
      const m = MISSIONS[f.kind];
      const own = (msg: string, kind: 'info' | 'success' | 'error' = 'success', big = true): void => this.hooks.toast({ playerId: f.ownerId, kind, big, msg });
      const all = (msg: string): void => this.hooks.toast({ playerId: '*', except: f.ownerId, kind: 'info', msg });
      if (f.fails) {
        if (now < f.launchAt + FAIL_AFTER_MS / Math.max(1e-6, config.missionSpeed)) continue;
        this.drop(f);
        log(`${this.cityOf(f.ownerId)}'s ${missionLower(f.kind)} failed on its climb`);
        own(
          m.crew
            ? `💥 Your ${missionLower(f.kind)}'s rocket failed on the way up. The escape tower pulled the crew clear, and they're safe. Try again when you're ready.`
            : `💥 Your ${missionLower(f.kind)}'s rocket failed on the way up. Try again when you're ready.`,
          'error',
        );
        all(`💥 ${this.cityOf(f.ownerId)}'s rocket failed on its way up`);
        changed = true;
        continue;
      }
      if (!f.arrived && now >= f.arriveAt) {
        f.arrived = true;
        changed = true;
        this.madeIt.set(f.ownerId, (this.madeIt.get(f.ownerId) ?? 0) + 1);
        if (f.kind === 'mars') {
          // at work in Mars orbit, and Mars discovered for its city (its milestone, told as finding it in the sky)
          const sci = this.succeeded(f.ownerId, 'mars');
          own(`${m.emoji} Your probe reached Mars and is at work in orbit, sending back pictures.${sci}`);
          if (!this.hooks.discover?.(f.ownerId, 'mars')) all(`${m.emoji} ${this.cityOf(f.ownerId)}'s probe reached Mars`);
        } else if (f.kind === 'probe') {
          const sci = this.succeeded(f.ownerId, 'probe');
          own(`📻 Your probe is in orbit and beeping! ${this.afterProbe()}${sci}`);
          all(`📻 ${this.cityOf(f.ownerId)}'s probe is in orbit`);
        } else if (m.satellite) {
          const sci = this.succeeded(f.ownerId, f.kind);
          own(`${m.emoji} Your ${missionLower(f.kind)} is in place. ${m.does}.${sci}`);
          all(`${m.emoji} ${this.cityOf(f.ownerId)}'s ${missionLower(f.kind)} is in place`);
        } else if (f.kind === 'crewed') {
          own(`👩‍🚀 Your astronauts are in orbit!`, 'success', false);
          all(`👩‍🚀 ${this.cityOf(f.ownerId)}'s astronauts are in orbit`);
        } else if (f.kind === 'landing') {
          own(`👣 Touchdown! Your astronauts are walking on the Moon.`);
          all(`👣 ${this.cityOf(f.ownerId)}'s astronauts landed on the Moon`);
        }
      }
      if (f.arrived && !f.left && f.leaveAt !== null && now >= f.leaveAt) {
        f.left = true;
        changed = true;
        if (f.kind === 'probe') {
          this.drop(f);
          own('📻 Your probe re-entered the atmosphere and burned up, as planned.', 'info', false);
          continue;
        }
        if (f.kind === 'landing') own('👣 Your astronauts lifted off the Moon for home.', 'info', false);
      }
      if (f.left && f.endAt !== null && now >= f.endAt) {
        this.drop(f);
        changed = true;
        const sci = this.succeeded(f.ownerId, f.kind);
        const at = f.splash;
        if (at) {
          const o = this.players.players.get(f.ownerId);
          this.site?.splashes?.add({ id: f.id, ownerId: f.ownerId, cityName: o?.cityName ?? '', color: o?.color ?? '#ffffff', x: at.x, y: at.y, at: f.endAt });
        }
        const toast = (msg: string, mine: boolean): void =>
          this.hooks.toast({
            playerId: mine ? f.ownerId : '*',
            ...(mine ? { big: true } : { except: f.ownerId }),
            kind: mine ? 'success' : 'info',
            msg,
            ...(at ? { at } : {}),
          });
        if (f.kind === 'crewed') {
          toast(`🌊 Splashdown! Your astronauts are home. The Moon landing is unlocked at your spaceport.${sci}`, true);
          toast(`🌊 ${this.cityOf(f.ownerId)}'s astronauts splashed down`, false);
        } else {
          toast(`🌊 Splashdown! Your Moon walkers are home. You can now launch landers to build a Moon base.${sci}`, true);
          toast(`🌊 ${this.cityOf(f.ownerId)}'s Moon walkers are home`, false);
        }
        this.hooks.changedFor(f.ownerId);
      }
    }
    changed = this.hazards(now) || changed;
    if (changed) {
      this.save();
      this.hooks.changed();
    }
  }

  /** What the probe opens, for its news: crewed flight, and the satellites the world has the research for. */
  private afterProbe(): string {
    const sats = (['weather', 'comms'] as const).filter((k) => !this.waitsFor(k));
    const waiting = (['weather', 'comms'] as const).filter((k) => this.waitsFor(k));
    if (!waiting.length) return 'Crewed flight and the satellites are unlocked at your spaceport.';
    const open = ['Crewed flight', ...sats.map((k) => `the ${missionLower(k)}`)];
    const wait = waiting.map((k) => `the ${missionLower(k)}`);
    return `${open.join(' and ')} ${open.length > 1 ? 'are' : 'is'} unlocked at your spaceport. ${cap(wait.join(' and '))} ${wait.length > 1 ? 'wait' : 'waits'} for research.`;
  }

  /** Mayor `id`'s mission `kind` made it: done, and the first time, its science into the world's research, credited
   *  to them (a satellite that replaces one lost adds none). Returns the news of it for their toast (" +6,000 ..."). */
  private succeeded(id: string, kind: MissionKind): string {
    const first = !this.hasDone(id, kind);
    this.markDone(id, kind);
    const n = MISSIONS[kind].science;
    if (!first || n <= 0) return '';
    this.hooks.science(id, n);
    return ` ${scienceNews(n)}.`;
  }
  private markDone(id: string, kind: MissionKind): void {
    let s = this.done.get(id);
    if (!s) this.done.set(id, (s = new Set()));
    s.add(kind);
    this.hooks.changedFor(id);
  }
  private drop(f: FlightRec): void {
    this.flights = this.flights.filter((x) => x !== f);
    this.hooks.changedFor(f.ownerId);
  }

  /** The day's debris rolls and any solar storm due. True when a satellite was lost. */
  private hazards(now: number): boolean {
    let lost = false;
    if (!this.rolledAt || now - this.rolledAt > CATCH_UP_DAYS * DAY) this.rolledAt = now;
    if (!this.stormAt) this.stormAt = this.nextStorm(now);
    const atWork = (): FlightRec[] => this.flights.filter((x) => x.arrived && MISSIONS[x.kind].satellite);
    while (now - this.rolledAt >= DAY) {
      this.rolledAt += DAY;
      for (const s of atWork().filter((x) => MISSIONS[x.kind].earthOrbit))
        if (this.rand() < DEBRIS_PER_DAY) {
          this.lose(s, 'debris');
          lost = true;
        }
    }
    if (now >= this.stormAt) {
      this.stormAt = this.nextStorm(now);
      const at = atWork().filter((x) => MISSIONS[x.kind].stormLoss > 0); // (the Mars probe is out of its way)
      log(`A solar storm: ${at.length} satellite(s) at risk`);
      if (at.length) this.hooks.toast({ playerId: '*', kind: 'info', msg: '☀️ A solar storm is sweeping past the Earth. Satellites are at risk' });
      for (const s of at)
        if (this.rand() < MISSIONS[s.kind].stormLoss) {
          this.lose(s, 'storm');
          lost = true;
        }
      this.save();
    }
    return lost;
  }
  /** When the storm after `now` comes: at random, STORM_EVERY_DAYS apart on average. */
  private nextStorm(now: number): number {
    return now + Math.round(-Math.log(1 - this.rand()) * STORM_EVERY_DAYS * DAY);
  }

  private cityOf(id: string): string {
    const o = this.players.players.get(id);
    return o?.cityName || `${o?.name ?? 'a mayor'}'s city`;
  }

  /** A space hazard destroys a satellite: its slot is free for a new one. */
  private lose(s: FlightRec, by: 'debris' | 'storm'): void {
    this.drop(s);
    const name = missionLower(s.kind);
    log(`${lossNews[by]} ${this.cityOf(s.ownerId)}'s ${name}`);
    this.hooks.toast({ playerId: s.ownerId, kind: 'error', big: true, msg: `${lossNews[by]} your ${name}. Launch a new one from your spaceport.` });
    this.hooks.toast({ playerId: '*', except: s.ownerId, kind: 'info', msg: `${lossNews[by]} ${this.cityOf(s.ownerId)}'s ${name}` });
  }

  /** p's city is gone: its flights and its missions with it. */
  cityEnded(p: PlayerRecord): void {
    const n = this.flights.length;
    this.flights = this.flights.filter((s) => s.ownerId !== p.id);
    const had = this.done.delete(p.id) || this.madeIt.delete(p.id);
    if (this.flights.length === n && !had) return;
    this.save();
    this.hooks.changed();
  }

  /** Every flight under way, and every satellite at work. */
  list(): FlightInfo[] {
    return this.flights.map((f) => {
      const o = this.players.players.get(f.ownerId);
      return {
        id: f.id,
        kind: f.kind,
        ownerId: f.ownerId,
        cityName: o?.cityName ?? '',
        color: o?.color ?? '#ffffff',
        launchAt: f.launchAt,
        arriveAt: f.arriveAt,
        leaveAt: f.leaveAt,
        endAt: f.endAt,
        ...(f.pad ? { pad: f.pad } : {}),
        ...(f.splash ? { splash: f.splash } : {}),
      };
    });
  }

  /** The Moon landings on their way there or home, as the space view draws landers (lunar.ts MissionInfo). */
  moonFlights(now = this.now()): (MissionInfo & { kind: MissionKind })[] {
    const out: (MissionInfo & { kind: MissionKind })[] = [];
    for (const f of this.flights) {
      if (f.kind !== 'landing' || f.fails) continue;
      const o = this.players.players.get(f.ownerId);
      const base = { kind: f.kind, cityName: o?.cityName ?? '', mayor: o?.name ?? '', ownerId: f.ownerId, n: 0, crew: MISSIONS.landing.crew, bare: false };
      const at = { cx: Math.floor(TRANQUILITY.x / CHUNK), cy: Math.floor(TRANQUILITY.y / CHUNK) };
      if (now < f.arriveAt) out.push({ ...base, ...at, home: false, launchAt: f.launchAt, landAt: f.arriveAt });
      else if (f.leaveAt !== null && f.endAt !== null && now >= f.leaveAt && now < f.endAt)
        out.push({ ...base, ...at, home: true, launchAt: f.leaveAt, landAt: f.endAt, ...(f.splash ? { splash: f.splash } : {}) });
    }
    return out;
  }

  /** devSpace: p has flown these missions (tests, and a test server's cities). */
  devDone(p: PlayerRecord, kinds: MissionKind[]): void {
    for (const k of kinds) this.markDone(p.id, k);
    this.save();
  }

  /** devReset: none. */
  reset(): void {
    this.flights = [];
    this.done.clear();
    this.madeIt.clear();
    this.rolledAt = this.stormAt = 0;
    fs.rmSync(this.file, { force: true });
  }
}

const cap = (s: string): string => s[0].toUpperCase() + s.slice(1);
/** "a probe", "an ..." */
const a = (name: string): string => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;
