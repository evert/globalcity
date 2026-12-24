// An asteroid on its way to a city (shared/src/asteroid.ts, docs/asteroid.md): one at a time, found days ahead, with the
// rockets that hit it so far. Enough of them push it off its way; else it comes down where it was going to (the damage:
// disasters.ts impact). The rockets are launches like any (launches.ts, mission 'asteroid'), which tells of each that
// got there (struck). One that misses goes on past the Earth and out of the solar system (`leaving`; where it is
// follows from its numbers and the time: asteroid.ts asteroidPath), a few at most, while another may come. Each city whose rocket hit one that then misses may build the monument. Kept in DATA_DIR/asteroid.json, so a restart goes on where it was; one that was to hit while the
// server was down hits as it is back. None comes by itself: the admin sends one (POST /admin/asteroid, admin.sh asteroid; on a test server also net.ts
// devAsteroid and the disaster dialog).
import fs from 'node:fs';
import {
  ASTEROIDS_LEAVING,
  ASTEROID_SHOWN_MS,
  TICK_MS,
  asteroidComing,
  asteroidLimit,
  asteroidHits,
  asteroidNeed,
  asteroidOutMs,
  copy,
  type AsteroidInfo,
} from '@globalcity/shared';
import { atomicWrite } from './persist.ts';
import { config } from './config.ts';
import type { PlayerRecord } from './players.ts';
import type { DisasterToast } from './disasters.ts';
import { log, warn } from './util.ts';

interface Saved {
  asteroid: AsteroidInfo | null;
  /** those that went by, on their way out, the oldest first */
  leaving: AsteroidInfo[];
  nextId: number;
}
export interface AsteroidHooks {
  /** everyone hears of it anew */
  changed(): void;
  toast(t: Omit<DisasterToast, 'at'> & Partial<Pick<DisasterToast, 'at'>>): void;
  /** where in p's city one would come down; null: nowhere */
  spot(p: PlayerRecord): { x: number; y: number } | null;
  /** it comes down (disasters.ts impact): false when nobody lives there */
  impact(x: number, y: number, now: number): boolean;
  /** how many cities can send a rocket */
  ready(): number;
  /** mayor `id`'s city may build the monument; false when it could already, or is gone */
  reward(id: string): boolean;
  /** the Earth and its mayors are saved now, not with the next periodic save */
  saveWorld(): void;
}

/** "3 days", "14 hours", "20 minutes" */
export function inWords(ms: number): string {
  const say = (v: number, one: string): string => `${v} ${one}${v === 1 ? '' : 's'}`;
  const min = Math.max(1, Math.round(ms / 60_000));
  if (min < 90) return say(min, 'minute');
  return min < 48 * 60 ? say(Math.round(min / 60), 'hour') : say(Math.round(min / 1440), 'day');
}

export class Asteroids {
  private s: Saved = { asteroid: null, leaving: [], nextId: 1 };
  private due: NodeJS.Timeout | null = null;
  /** the mayors to tell of the monument (missNews) */
  private rewarded: string[] = [];
  hooks: AsteroidHooks = {
    changed: () => {},
    toast: () => {},
    spot: () => null,
    impact: () => false,
    ready: () => 0,
    reward: () => false,
    saveWorld: () => {},
  };

  /** file: where it is saved (null: not saved, tests). */
  constructor(private readonly file: string | null) {
    if (!file) return;
    try {
      if (fs.existsSync(file)) this.s = { ...this.s, ...(JSON.parse(fs.readFileSync(file, 'utf8')) as Partial<Saved>) };
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
    // (one saved before flights got shorter as it comes closer)
    const a = this.s.asteroid;
    if (a) a.lastAt ??= lastAt(a.hitsAt);
    if (a?.end === 'missed') a.goneAt ??= goneAt(a.hitsAt);
  }
  private save(): void {
    if (this.file) atomicWrite(this.file, JSON.stringify(this.s));
  }

  /** The one on its way, or just over; null: none. */
  get now(): AsteroidInfo | null {
    return this.s.asteroid;
  }
  /** Those that went by, on their way out of the solar system. */
  get leaving(): readonly AsteroidInfo[] {
    return this.s.leaving;
  }
  /** The one still to hit at `now`. */
  coming(now: number): AsteroidInfo | null {
    return asteroidComing(this.s.asteroid, now) ? this.s.asteroid : null;
  }

  /** One is found, on its way to p's city, hitting in `warnMs`; false when one is on its way already, or the city has no
   *  place for it. `need`: the rockets it takes (default: by how many cities can send one). */
  find(p: PlayerRecord, now: number, warnMs = config.asteroidWarnMs, need = asteroidNeed(this.hooks.ready())): boolean {
    if (this.s.asteroid && !this.s.asteroid.end) return false;
    const at = this.hooks.spot(p);
    if (!at) return false;
    this.letGo();
    const a: AsteroidInfo = {
      id: this.s.nextId++,
      foundAt: now,
      hitsAt: now + warnMs,
      lastAt: lastAt(now + warnMs),
      ...at,
      ownerId: p.id,
      city: cityOf(p),
      need,
      hits: [],
    };
    this.s.asteroid = a;
    this.save();
    log(`An asteroid is on its way to ${a.city} (${a.x},${a.y}): hits ${new Date(a.hitsAt).toISOString()}, ${need} rocket(s) to stop it`);
    this.tell(a, p.id, copy.asteroid.news.found(a.city, inWords(warnMs), true), copy.asteroid.news.found(a.city, inWords(warnMs), false));
    this.hooks.changed();
    return true;
  }

  /** The one that is over makes room for the next: one that went by is on its way out. */
  private letGo(): void {
    const a = this.s.asteroid;
    this.s.asteroid = null;
    if (a?.end === 'missed') this.s.leaving = [...this.s.leaving, a].slice(-ASTEROIDS_LEAVING);
  }

  /** A rocket of p's, sent to asteroid `id` (absent: from before they were told apart), got to it: how many have now, and
   *  how many it takes; null when it is off its way already (or down). */
  struck(p: PlayerRecord, now: number, id?: number): { hits: number; need: number } | null {
    const a = this.coming(now);
    if (!a || (id !== undefined && id !== a.id)) return null;
    const mine = a.hits.find((h) => h.ownerId === p.id);
    if (mine) mine.n++;
    else a.hits.push({ ownerId: p.id, city: cityOf(p), n: 1 });
    const hits = asteroidHits(a);
    if (hits >= a.need) {
      a.end = 'missed';
      a.pushedAt = now;
      a.goneAt = goneAt(a.hitsAt);
      log(`The asteroid is off its way (${a.hits.map((h) => `${h.city} ${h.n}`).join(', ')})`);
      // (saved before the asteroid is: after a crash between the two, its last rocket gets there again)
      this.rewarded = a.hits.map((h) => h.ownerId).filter((id) => this.hooks.reward(id));
      this.hooks.saveWorld();
    }
    this.save();
    this.hooks.changed();
    return { hits, need: a.need };
  }
  /** After the news of the rocket that did it: it will miss. */
  missNews(): void {
    const a = this.s.asteroid;
    if (a?.end !== 'missed') return;
    const names = a.hits.map((h) => h.city);
    this.tell(a, null, '', copy.asteroid.news.missed(names));
    for (const id of this.rewarded.splice(0)) this.hooks.toast({ playerId: id, kind: 'info', msg: copy.asteroid.news.monument, big: true });
  }

  /** News of it: for mayor `id`, and for everyone else (null: the same for all). */
  private tell(a: AsteroidInfo, id: string | null, yours: string, theirs: string): void {
    const at = { x: a.x, y: a.y };
    if (id) this.hooks.toast({ playerId: id, kind: 'error', msg: yours, at, big: true });
    this.hooks.toast({ playerId: '*', ...(id ? { except: id } : {}), kind: 'info', msg: theirs, at, big: true });
  }

  /** What is due at `now` (after the flights' steps: a rocket that got there first counts). */
  tick(now: number): void {
    const a = this.s.asteroid,
      passing = [...this.s.leaving, ...(a?.end === 'missed' ? [a] : [])].filter((x) => !x.passed);
    for (const x of passing) {
      if (now < x.hitsAt) continue;
      x.passed = true;
      this.save();
      // (not when the server was down as it went by, and long after)
      if (now < x.hitsAt + ASTEROID_SHOWN_MS) this.hooks.toast({ playerId: '*', kind: 'info', msg: copy.asteroid.news.passing, big: true });
    }
    if (this.s.leaving.some((x) => now >= x.goneAt!)) {
      this.s.leaving = this.s.leaving.filter((x) => now < x.goneAt!);
      this.save();
      this.hooks.changed();
    }
    if (a && !a.end && now >= a.hitsAt) {
      a.end = 'hit';
      log(`The asteroid came down on ${a.city} (${a.x},${a.y})`);
      if (!this.hooks.impact(a.x, a.y, now)) this.tell(a, null, '', copy.asteroid.news.fell);
      // the crater first, then that it hit: after a crash between the two it comes down there again, on its own crater
      this.hooks.saveWorld();
      this.save();
      this.hooks.changed();
    } else if (a?.end && now >= a.hitsAt + ASTEROID_SHOWN_MS) {
      this.letGo();
      this.save();
      this.hooks.changed();
    }
    const next = Math.min(...[...passing, ...(a && !a.end ? [a] : [])].map((x) => x.hitsAt).filter((t) => t > now));
    if (next - now < TICK_MS * 1.5 && !this.due) {
      // (to the moment, as everyone sees it fall or go by: not at the next tick)
      this.due = setTimeout(() => {
        this.due = null;
        this.tick(Date.now());
      }, next - now).unref();
    }
  }

  /** The server stops, or starts its space anew. */
  stop(): void {
    if (this.due) clearTimeout(this.due);
    this.due = null;
  }
  /** devReset. */
  reset(): void {
    this.stop();
    this.s = { asteroid: null, leaving: [], nextId: 1 };
    if (this.file) fs.rmSync(this.file, { force: true });
  }
}
const lastAt = (hitsAt: number): number => hitsAt - asteroidLimit(config.missionSpeed, config.liftoffMs);
const goneAt = (hitsAt: number): number => hitsAt + asteroidOutMs(config.missionSpeed);
const cityOf = (p: PlayerRecord): string => p.cityName || copy.launchEvents.cityOf.mayorSCity(p.name);
