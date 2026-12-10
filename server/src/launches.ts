// Satellites (shared/src/missions.ts, docs/rockets.md): the weather and communications satellites and the lunar
// orbiters the Earth's spaceports launch. Each flies at the real pace (scaled on a sped-up test server), and either
// gets there and works from then on, or falls short where its rocket ran out. They don't wear out, but space hazards
// can destroy them: debris strikes in Earth orbit, rolled once a real day for each, and solar storms now and then that
// put every satellite at risk at once. A city has at most one of each kind. Kept with the Earth's save
// (satellites.json); a city's go with it when it ends. The launches themselves go through the Moon bases
// (moonbases.ts: the spaceport, the research, one launch in flight per city).
import fs from 'node:fs';
import crypto from 'node:crypto';
import {
  DEBRIS_PER_DAY,
  MISSIONS,
  STORM_EVERY_DAYS,
  failFraction,
  isSatelliteKind,
  type LegId,
  type SatelliteInfo,
  type SatelliteKind,
} from '@globalcity/shared';
import type { Players, PlayerRecord } from './players.ts';
import type { MoonBaseHooks } from './moonbases.ts';
import { atomicWrite } from './persist.ts';
import { config } from './config.ts';
import { log, warn } from './util.ts';

const DAY = 86_400_000;
/** Days of debris rolls made up after the server was down (beyond that, the time is let go). */
const CATCH_UP_DAYS = 30;

interface SatRec {
  id: string;
  ownerId: string;
  kind: SatelliteKind;
  launchAt: number;
  arriveAt: number;
  /** where its rocket falls short (kept from everyone, the owner too, till it does) */
  failsIn?: LegId;
  /** there, and working */
  working?: boolean;
}
interface SaveFile {
  sats: SatRec[];
  /** the last day's debris roll (ms epoch) */
  rolledAt: number;
  /** when the next solar storm comes (ms epoch) */
  stormAt: number;
}

const lossNews: Record<'debris' | 'storm', string> = { debris: '☄️ Debris destroyed', storm: '☀️ The solar storm destroyed' };

export class Satellites {
  private sats: SatRec[] = [];
  private rolledAt = 0;
  private stormAt = 0;
  hooks: MoonBaseHooks = { changed: () => {}, changedFor: () => {}, toast: () => {} };

  /** file: where they are saved; players: the Earth's mayors; rand: the hazards' dice (a seeded one in tests). */
  constructor(
    private readonly file: string,
    private readonly players: Players,
    private readonly rand: () => number = Math.random,
  ) {
    try {
      if (fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as SaveFile;
        this.sats = (f.sats ?? []).filter((s) => isSatelliteKind(s.kind));
        this.rolledAt = f.rolledAt ?? 0;
        this.stormAt = f.stormAt ?? 0;
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
  }

  private save(): void {
    const f: SaveFile = { sats: this.sats, rolledAt: this.rolledAt, stormAt: this.stormAt };
    atomicWrite(this.file, JSON.stringify(f));
  }

  /** Has mayor `ownerId` a satellite of this kind, on its way or in place? */
  has(ownerId: string, kind: SatelliteKind): boolean {
    return this.sats.some((s) => s.ownerId === ownerId && s.kind === kind);
  }
  /** ... one at work (for its effect)? */
  working(ownerId: string, kind: SatelliteKind): boolean {
    return this.sats.some((s) => s.ownerId === ownerId && s.kind === kind && s.working);
  }
  /** ... one on its way? */
  flying(ownerId: string): boolean {
    return this.sats.some((s) => s.ownerId === ownerId && !s.working);
  }

  /** p launched a satellite (paid for and checked by the Moon bases): it falls short in `failsIn`, or gets there. */
  launch(p: PlayerRecord, kind: SatelliteKind, failsIn: LegId | null, now = Date.now()): void {
    const flight = MISSIONS[kind].flightMs / Math.max(1e-6, config.missionSpeed);
    const s: SatRec = { id: crypto.randomUUID(), ownerId: p.id, kind, launchAt: now, arriveAt: Math.round(now + flight) };
    if (failsIn) s.failsIn = failsIn;
    this.sats.push(s);
    this.save();
    log(`${p.name} (${p.cityName}) launched a ${MISSIONS[kind].name.toLowerCase()}${failsIn ? ` (falls short: ${failsIn})` : ''}`);
    this.hooks.changed();
    this.hooks.changedFor(p.id);
  }

  /** Arrivals, failures and the hazards, as their times come. */
  tick(now = Date.now()): void {
    let changed = false;
    for (const s of [...this.sats]) {
      if (s.working) continue;
      if (s.failsIn && now >= s.launchAt + failFraction(s.kind, s.failsIn) * (s.arriveAt - s.launchAt)) {
        this.fail(s);
        changed = true;
      } else if (!s.failsIn && now >= s.arriveAt) {
        s.working = true;
        changed = true;
        const m = MISSIONS[s.kind];
        this.hooks.toast({ playerId: s.ownerId, kind: 'success', big: true, msg: `${m.emoji} Your ${m.name.toLowerCase()} is in place! ${m.does}.` });
        this.hooks.toast({ playerId: '*', except: s.ownerId, kind: 'info', msg: `${m.emoji} ${this.cityOf(s)}'s ${m.name.toLowerCase()} is in place` });
        this.hooks.changedFor(s.ownerId);
      }
    }
    changed = this.hazards(now) || changed;
    if (changed) {
      this.save();
      this.hooks.changed();
    }
  }

  /** The day's debris rolls and any solar storm due. True when a satellite was lost. */
  private hazards(now: number): boolean {
    let lost = false;
    if (!this.rolledAt || now - this.rolledAt > CATCH_UP_DAYS * DAY) this.rolledAt = now;
    if (!this.stormAt) this.stormAt = this.nextStorm(now);
    while (now - this.rolledAt >= DAY) {
      this.rolledAt += DAY;
      for (const s of this.sats.filter((x) => x.working && MISSIONS[x.kind].earthOrbit))
        if (this.rand() < DEBRIS_PER_DAY) {
          this.lose(s, 'debris');
          lost = true;
        }
    }
    if (now >= this.stormAt) {
      this.stormAt = this.nextStorm(now);
      const at = this.sats.filter((x) => x.working);
      log(`A solar storm: ${at.length} satellite(s) at risk`);
      if (at.length) this.hooks.toast({ playerId: '*', kind: 'info', msg: '☀️ A solar storm sweeps past the Earth: satellites are at risk' });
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

  private cityOf(s: SatRec): string {
    const o = this.players.players.get(s.ownerId);
    return o?.cityName || `${o?.name ?? 'a mayor'}'s city`;
  }

  /** A satellite's rocket fell short: it is lost where it did, and its mayor hears how. */
  private fail(s: SatRec): void {
    this.sats = this.sats.filter((x) => x !== s);
    const name = MISSIONS[s.kind].name.toLowerCase();
    const how =
      s.failsIn === 'climb' || s.failsIn === 'climbPolar'
        ? 'fell back on its climb and was lost over the ocean'
        : s.failsIn === 'loi'
          ? 'swung past the Moon and is lost in space'
          : 'is stuck in the wrong orbit, of no use';
    log(`${this.cityOf(s)}'s ${name} failed: ${s.failsIn}`);
    this.hooks.toast({ playerId: s.ownerId, kind: 'error', big: true, msg: `💥 Your ${name}'s rocket ran out of fuel: it ${how}.` });
    this.hooks.toast({ playerId: '*', except: s.ownerId, kind: 'info', msg: `💥 ${this.cityOf(s)}'s ${name} ${how}` });
    this.hooks.changedFor(s.ownerId);
  }

  /** A space hazard destroys a satellite: its slot is free for a new one. */
  private lose(s: SatRec, by: 'debris' | 'storm'): void {
    this.sats = this.sats.filter((x) => x !== s);
    const name = MISSIONS[s.kind].name.toLowerCase();
    log(`${lossNews[by]} ${this.cityOf(s)}'s ${name}`);
    this.hooks.toast({ playerId: s.ownerId, kind: 'error', big: true, msg: `${lossNews[by]} your ${name}. Launch a new one from your spaceport.` });
    this.hooks.toast({ playerId: '*', except: s.ownerId, kind: 'info', msg: `${lossNews[by]} ${this.cityOf(s)}'s ${name}` });
    this.hooks.changedFor(s.ownerId);
  }

  /** p's city is gone: its satellites with it. */
  cityEnded(p: PlayerRecord): void {
    const n = this.sats.length;
    this.sats = this.sats.filter((s) => s.ownerId !== p.id);
    if (this.sats.length === n) return;
    this.save();
    this.hooks.changed();
  }

  /** Every satellite, on its way or in place. */
  list(): SatelliteInfo[] {
    return this.sats.map((s) => {
      const o = this.players.players.get(s.ownerId);
      return {
        id: s.id,
        kind: s.kind,
        ownerId: s.ownerId,
        cityName: o?.cityName ?? '',
        color: o?.color ?? '#ffffff',
        launchAt: s.launchAt,
        arriveAt: s.arriveAt,
        working: !!s.working,
      };
    });
  }

  /** devReset: none. */
  reset(): void {
    this.sats = [];
    this.rolledAt = this.stormAt = 0;
    fs.rmSync(this.file, { force: true });
  }
}
