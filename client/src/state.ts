// Central client state shared by net, renderer, input and ui.
import type { ClaimInfo, GameTime, LeaderboardEntry, MonumentEntry, PlayerPublic, PlayerStats, Presence, ToolId, WorldId } from '@globalcity/shared';
import {
  ABANDON_IDLE_DAYS,
  ABANDON_FREE_DAYS,
  CHUNKS_X,
  CHUNKS_Y,
  MAX_CHUNKS_PER_PLAYER,
  chunkKey,
  parseChunkKey,
  STARTING_FUNDS,
  START_YEAR,
} from '@globalcity/shared';
import { Emitter } from './emitter.ts';
import {
  awaitingSite,
  isFlightKind,
  type ScienceInfo,
  type MoonBaseInfo,
  type MissionInfo,
  type MyMoonBase,
  type SpaceProgram,
  type FlightInfo,
  type SplashInfo,
} from '@globalcity/shared';

export type StateEvents = {
  me: PlayerPublic | null;
  /** my city name changed (from a claim update or a rename); cheaper than 'me' which rebuilds chunk canvases */
  city: string;
  /** the worlds the server has (from the welcome) */
  worlds: readonly WorldId[];
  stats: PlayerStats | null;
  claims: void;
  time: void;
  connection: boolean;
  tool: ToolId;
  leaderboard: void;
  presence: void;
  /** the world's shared research changed */
  science: void;
  /** the Moon bases, the landers on their way, or my own base changed (lunar.ts) */
  moon: void;
};

export interface LeaderboardMe {
  rank: number;
  population: number;
}

/** Days of inactivity after which a claim gets the subtle "idle" suffix. */
export const IDLE_HINT_DAYS = 7;

export type ClaimIdle = 'active' | 'idle' | 'abandoned';

/** Old servers omit these fields; treat them as "no city name / seen today". */
export function claimCity(c: ClaimInfo): string {
  return c.cityName ?? '';
}
export function claimIdleDays(c: ClaimInfo): number {
  return Math.max(0, Math.floor(c.idleDays ?? 0));
}

/** The server's releaseIdleCities setting: off, idle cities are never released, so none is shown idle or abandoned. */
let releaseIdleCities = true;
export function setReleaseIdleCities(on: boolean): void {
  releaseIdleCities = on;
}

export function claimIdleState(c: ClaimInfo): ClaimIdle {
  if (c.monument) return 'active'; // monuments are never abandoned
  if (!releaseIdleCities) return 'active'; // nobody's city is going anywhere
  const d = claimIdleDays(c);
  if (d >= ABANDON_IDLE_DAYS) return 'abandoned';
  if (d >= IDLE_HINT_DAYS) return 'idle';
  return 'active';
}

/** Short label: the city name if the mayor has one, else the mayor. */
export function claimShortLabel(c: ClaimInfo): string {
  return claimCity(c) || c.ownerName;
}

/** Full label for the tile view: "Tilburg — Evert (you) (abandoned, up for grabs in 19 days)". */
export function claimLabel(c: ClaimInfo, own: boolean): string {
  const city = claimCity(c);
  let s = city ? `${city} — ${c.ownerName}` : c.ownerName;
  if (own) s += ' (you)';
  if (c.monument) s += ' · 🏛 monument';
  const idle = claimIdleState(c);
  if (idle === 'abandoned') s += ` (abandoned, up for grabs in ${Math.max(0, ABANDON_FREE_DAYS - claimIdleDays(c))} days)`;
  else if (idle === 'idle') s += ` · idle ${claimIdleDays(c)}d`;
  return s;
}

export class AppState extends Emitter<StateEvents> {
  me: PlayerPublic | null = null;
  stats: PlayerStats | null = null;
  claims = new Map<string, ClaimInfo>();
  time: GameTime = { year: START_YEAR, month: 0 };
  online = 0;
  /** every world the server has, the Earth first (the welcome's; an old server's: the Earth alone): only these can be
   *  shown (?world=...) */
  worlds: readonly WorldId[] = ['earth'];
  connected = false;
  tool: ToolId = 'query';
  /** last top list from the server (kept so the panel opens instantly) */
  leaderboard: LeaderboardEntry[] = [];
  leaderboardMe: LeaderboardMe | null = null;
  /** retired cities, largest first (null: the server doesn't send them) */
  monuments: MonumentEntry[] | null = null;
  leaderboardAt = 0; // performance.now() of the last update, 0 = never
  /** latest presence frame (other online players), replaced wholesale */
  presence: Presence[] = [];
  presenceAt = 0; // performance.now() of the last frame, 0 = never

  get funds(): number {
    return this.stats?.funds ?? STARTING_FUNDS;
  }
  get cityName(): string {
    return this.me?.cityName ?? '';
  }

  setMe(me: PlayerPublic | null): void {
    this.me = me ? { ...me, cityName: me.cityName ?? '' } : null;
    this.emit('me', this.me);
    if (this.me) this.syncCityFromClaims();
  }
  /** Rename my city locally (the server confirms through the next claims update). */
  setCityName(name: string): void {
    if (!this.me || this.me.cityName === name) return;
    this.me = { ...this.me, cityName: name };
    this.emit('city', name);
  }
  /** the world's shared research (science.ts), from the server every half minute */
  science: ScienceInfo | null = null;
  setScience(s: ScienceInfo): void {
    this.science = s;
    this.emit('science', undefined);
  }
  setStats(stats: PlayerStats): void {
    this.stats = stats;
    this.emit('stats', stats);
  }
  setTime(time: GameTime, online: number): void {
    this.time = time;
    this.online = online;
    this.emit('time', undefined);
  }
  setWorlds(worlds: readonly WorldId[]): void {
    this.worlds = worlds;
    this.emit('worlds', worlds);
  }
  setConnected(v: boolean): void {
    if (this.connected !== v) {
      this.connected = v;
      this.emit('connection', v);
    }
  }
  /** every Moon base and the landers on their way (lunar.ts), with the server's clock offset (server - local, ms) */
  moonBases: MoonBaseInfo[] = [];
  missions: MissionInfo[] = [];
  /** my city's own base (null: none yet; undefined: not heard), and why I can't launch now (null: I can) */
  myMoonBase: MyMoonBase | null | undefined = undefined;
  cantLaunch: string | null = null;
  /** my city's missions: done, and why each can't launch now (null till heard) */
  space: SpaceProgram | null = null;
  /** every flight under way and every satellite at work (missions.ts) */
  flights: FlightInfo[] = [];
  /** capsules floating at sea after their splashdown (splash.ts) */
  splashdowns: SplashInfo[] = [];
  serverOffset = 0;
  /** Has my city's lander reached the Moon: landed at its base, or in lunar orbit waiting for me to pick a plot?
   *  (Till then the Moon's page shows only the globe.) */
  moonReached(): boolean {
    const b = this.myMoonBase;
    if (!b) return false;
    return b.cx !== null || (!!b.inFlight[0] && awaitingSite(b.inFlight[0], Date.now() + this.serverOffset));
  }
  /** My city has a base standing on the Moon (on the Moon's page: my base; on the Earth's: the public list). */
  hasMoonBase(): boolean {
    if (this.myMoonBase) return this.myMoonBase.cx !== null;
    const id = this.me?.id;
    return !!id && this.moonBases.some((b) => b.ownerId === id && b.cx !== null);
  }
  /** My lander is in lunar orbit, waiting for me to pick its plot. */
  moonLanderWaiting(): boolean {
    const m = this.myMoonBase?.inFlight[0];
    return !!m && awaitingSite(m, Date.now() + this.serverOffset);
  }
  setMoonBases(bases: MoonBaseInfo[], missions: MissionInfo[], flights: FlightInfo[], now: number, splashdowns: SplashInfo[] = []): void {
    this.moonBases = bases;
    // (only the kinds this client knows: a server older than it may still list a Moon landing, a mission gone Dec 14)
    this.missions = missions.filter((m) => m.kind === undefined || m.kind === 'lander');
    this.flights = flights.filter((f) => isFlightKind(f.kind));
    this.splashdowns = splashdowns;
    this.serverOffset = now - Date.now();
    this.emit('moon', undefined);
  }
  setMyMoonBase(base: MyMoonBase | null, cantLaunch: string | null, space: SpaceProgram | null, now: number): void {
    this.myMoonBase = base;
    this.cantLaunch = cantLaunch;
    this.space = space;
    this.serverOffset = now - Date.now();
    this.emit('moon', undefined);
  }
  setTool(t: ToolId): void {
    if (this.tool !== t) {
      this.tool = t;
      this.emit('tool', t);
    }
  }
  setLeaderboard(entries: LeaderboardEntry[], me?: LeaderboardMe, monuments?: MonumentEntry[]): void {
    this.leaderboard = entries;
    this.leaderboardMe = me ?? null;
    this.monuments = monuments ?? null;
    this.leaderboardAt = performance.now();
    this.emit('leaderboard', undefined);
  }
  setPresence(players: Presence[], now = performance.now()): void {
    this.presence = players;
    this.presenceAt = now;
    this.emit('presence', undefined);
  }

  replaceClaims(list: ClaimInfo[]): void {
    this.claims.clear();
    for (const c of list) this.claims.set(chunkKey(c.cx, c.cy), c);
    this.syncCityFromClaims();
    this.emit('claims', undefined);
  }
  /**
   * World population: the sum of every city's population. Each claim carries its whole city's
   * population, so count one value per owner. Returns the total and the number of inhabited cities.
   */
  worldPopulation(): { total: number; cities: number } {
    const perCity = new Map<string, number>();
    for (const c of this.claims.values()) perCity.set(c.ownerId, c.pop ?? 0);
    let total = 0,
      cities = 0;
    for (const pop of perCity.values())
      if (pop > 0) {
        total += pop;
        cities++;
      }
    return { total, cities };
  }

  /** Periodic 'claims' message: update pops/names of listed claims (and add unknown ones). */
  mergeClaims(list: ClaimInfo[]): void {
    for (const c of list) this.claims.set(chunkKey(c.cx, c.cy), c);
    this.syncCityFromClaims();
    this.emit('claims', undefined);
  }
  setClaim(c: ClaimInfo): void {
    this.claims.set(chunkKey(c.cx, c.cy), c);
    this.syncCityFromClaims();
    this.emit('claims', undefined);
  }
  /** 'unclaim': a chunk was released. Returns the removed claim, if any. */
  removeClaim(cx: number, cy: number): ClaimInfo | undefined {
    const key = chunkKey(cx, cy);
    const prev = this.claims.get(key);
    if (!prev) return undefined;
    this.claims.delete(key);
    this.emit('claims', undefined);
    return prev;
  }
  /** `me.cityName` follows the first of my claims that carries a city name (the server names the city on the first claim). */
  private syncCityFromClaims(): void {
    if (!this.me) return;
    for (const c of this.claims.values()) {
      if (c.ownerId !== this.me.id) continue;
      const city = claimCity(c);
      if (city) {
        this.setCityName(city);
        return;
      }
    }
  }

  claimAt(cx: number, cy: number): ClaimInfo | undefined {
    return this.claims.get(chunkKey(cx, cy));
  }
  ownsChunk(cx: number, cy: number): boolean {
    const c = this.claims.get(chunkKey(cx, cy));
    return !!c && !!this.me && c.ownerId === this.me.id;
  }
  /** May I build on this plot (one of mine; the server has the final say). */
  canBuildOn(cx: number, cy: number): boolean {
    return this.ownsChunk(cx, cy);
  }
  myChunks(): ClaimInfo[] {
    if (!this.me) return [];
    const out: ClaimInfo[] = [];
    for (const c of this.claims.values()) if (c.ownerId === this.me.id) out.push(c);
    return out;
  }
  /** Centroid (in chunk units, fractional) of the player's chunks, or null. */
  myCentroid(): { cx: number; cy: number } | null {
    const mine = this.myChunks();
    if (!mine.length) return null;
    let sx = 0,
      sy = 0;
    for (const c of mine) {
      sx += c.cx + 0.5;
      sy += c.cy + 0.5;
    }
    return { cx: sx / mine.length, cy: sy / mine.length };
  }
  isAdjacentToMine(cx: number, cy: number): boolean {
    return this.ownsChunk(cx - 1, cy) || this.ownsChunk(cx + 1, cy) || this.ownsChunk(cx, cy - 1) || this.ownsChunk(cx, cy + 1);
  }
  atClaimCap(): boolean {
    return this.ownedChunkCount() >= MAX_CHUNKS_PER_PLAYER;
  }
  /** Client-side hint only; the server is authoritative. Released plots, buildings and all, are plain unclaimed chunks. */
  canClaim(cx: number, cy: number): boolean {
    if (cx < 0 || cy < 0 || cx >= CHUNKS_X || cy >= CHUNKS_Y) return false;
    if (this.claims.has(chunkKey(cx, cy))) return false;
    const owned = this.ownedChunkCount();
    if (owned >= MAX_CHUNKS_PER_PLAYER) return false;
    if (owned === 0) return true;
    return this.isAdjacentToMine(cx, cy);
  }
  ownedChunkCount(): number {
    return this.myChunks().length;
  }
}

export { parseChunkKey };
