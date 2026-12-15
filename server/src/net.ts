// WebSocket + HTTP server: protocol handling (shared/protocol.ts), subscriptions, tile update
// batching, leaderboard pushes, static client hosting and /health.
//
// Dev hooks (only when the server runs with DEV_HOOKS=1, see index.ts): the non-protocol socket
// message {t:'devIgnite', x, y} ignites tile (x,y) as a random outbreak would (whole building ->
// rubble + one fire tile); {t:'devFunds', amount} adds money; and so on (onDevMessage). Two work before
// 'hello' too, for the tests: {t:'devReset'} puts the server back as it was when it booted on an empty save,
// keeping the loaded world (answered {t:'devReset', ok, ms}), {t:'devConfig', ...settings} changes the
// settings in config.ts (answered {t:'devConfig', ok, config} or {ok: false, error}), and {t:'devWeather', ...}
// sets the weather everywhere (wind and solar output, snowy roads, floods; answered {t:'devWeather', ok});
// {t:'devScience', amount} adds to the research pool, {t:'devMoon', hours} runs the Moon's clock ahead, {t:'devMoonCargo', cargo} puts cargo on my Moon base, {t:'devSpace', done} marks missions flown, {t:'devHe3', kg} sets my city's helium 3. Any other time these messages are silently dropped like any
// unknown message.

import { settings } from './settings.ts';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import {
  isWorldId,
  type WorldId,
  WORLD_IDS,
  SCIENCE_TOP,
  researchedTechs,
  isMilestoneTool,
  MILESTONE_BUILDINGS,
  type TechDef,
  FUNDING_LEVELS,
  chunkOf,
  parseChunkKey,
  CHUNK,
  MAX_SUBSCRIBED_CHUNKS,
  TOOLS,
  techUnlocks,
  LEADERBOARD_PUSH_TICKS,
  PRESENCE_INTERVAL_MS,
  PRESENCE_MAX,
  encodeChunk,
  inWorld,
  clamp,
  Disaster,
  DISASTERS,
  DISASTER_KINDS,
  hazardBit,
  type ClientMsg,
  type CityEnergy,
  type ServerMsg,
  type InboxItem,
  type ToolId,
  type Presence,
  type SantaTree,
  inSantaSeason,
  SANTA_MIN_TREES,
  LIFELINE_AMOUNT,
  LIFELINE_MAX_FUNDS,
  STARTING_FUNDS,
  LIFELINE_EARLY_PEAK_POP,
  LIFELINE_MAX_DEBT,
  type BuildOpts,
  BUILD_BURST,
  BUILD_RATE_PER_SEC,
  STEPS_PER_MONTH,
  INCOME_LINES,
  EMISSIONS_TOP_YEARS,
  EXPENSE_LINES,
  type MoneyLine,
  type Manifest,
  isFuelCellMode,
  isTankHolds,
  type MissionKind,
  type SpaceProgram,
  MISSION_KINDS,
  MISSIONS,
  isResearched,
  isSpaceTech,
  HE3_CITY_MAX_KG,
  type DiscoveryDef,
  isMissionKind,
  BODY,
} from '@globalcity/shared';
import { cityRates, type History } from './history.ts';
import type { MapTiles } from './maptiles.ts';
import { WorldStatsCounter } from './worldstats.ts';
import { World, type ChunkIndex } from './world.ts';
import {
  Players,
  NAMES_LOCKED_MSG,
  sanitizeName,
  sanitizeCityName,
  refreshMilestoneStats,
  refreshLifeline,
  earn,
  emptyStats,
  type PlayerRecord,
} from './players.ts';
import { Sim, milestoneNews, type TickResult, type SimToast } from './sim.ts';
import { applyBuild, queryTile, type BuildCtx } from './tools.ts';
import { Leaderboard } from './leaderboard.ts';
import type { MoonBases } from './moonbases.ts';
import { log, warn } from './util.ts';
import { Admin, type Announcement, type GrantResult, type ResetCityResult, type ScienceResult, type Who } from './admin.ts';
import type { Notify } from './notify.ts';
import { addToInbox, trimInbox } from './inbox.ts';
import type { Weather } from './weather.ts';
import { config, updateConfig, canPlay } from './config.ts';
import { TokenBucket } from './ratelimit.ts';
import { SkinSheets } from './skins.ts';

const VIEW_RATE_PER_SEC = 10;
/** a 'view' older than this no longer appears in presence frames */
const PRESENCE_STALE_MS = 10_000;
const MAX_ZOOM = 64;

interface View {
  x: number;
  y: number;
  zoom: number;
  cx?: number;
  cy?: number;
  at: number;
}

/** User-Agent headers longer than this are cut (they are a few hundred characters at most in practice). */
const MAX_USER_AGENT = 400;
/** History queries (cityHistory, emissions: SQL over history.db) a socket may make: a few at once, then one every 2 s.
 *  One asked too soon is answered when it may be (the latest of each kind). */
const QUERY_BURST = 4;
const QUERY_PER_SEC = 0.5;
/** Points a city's history series are bucketed to (cityHistory), and the world's CO2 (emissions). */
const CITY_HISTORY_POINTS = 500;
const WORLD_CO2_POINTS = 240;
/** a socket's asks for the Moon bases' list (the Moon stats, which also hear every change): at most one this often */
const MOON_BASES_MS = 2_000;

/** The address a socket comes from: Cloudflare's header when cloudflared (on this machine) passes it on, else the peer. */
function clientAddr(req: http.IncomingMessage): string {
  const peer = req.socket.remoteAddress ?? '';
  const cf = req.headers['cf-connecting-ip'];
  const local = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1';
  return local && typeof cf === 'string' && cf ? cf.slice(0, 64) : peer;
}

interface Client {
  ws: WebSocket;
  /** the browser's User-Agent header from the WebSocket handshake (kept with the mayor, players.noteUserAgent) */
  userAgent: string;
  /** where the socket comes from (clientAddr): new mayors are rate limited by it */
  addr: string;
  /** history queries (QUERY_BURST), and the ones waiting for it, by kind */
  queries: TokenBucket;
  queryWaiting: Map<string, ClientMsg>;
  queryTimer: NodeJS.Timeout | null;
  player: PlayerRecord | null;
  subs: Set<ChunkIndex>;
  buildTokens: number;
  lastRefill: number;
  /** last time a "building too fast" toast was sent (ms) */
  droppedAt: number;
  /** build acks waiting for the next tile flush: applied builds, and any refused after them (acks stay in order) */
  acks: { seq: number; ok: boolean }[];
  viewTokens: number;
  viewRefill: number;
  lastStatsJson: string;
  /** client build version from hello ('' = an old client without version support) */
  clientVersion: string;
  /** last camera/cursor report from this socket */
  view: View | null;
  /** last presence frame sent was empty (so an empty one is not repeated) */
  presenceEmpty: boolean;
  /** a socket only looking at this world (one nobody may play, config.playWorlds): it can only watch its chunks */
  visitor: boolean;
  /** a visitor who is an Earth mayor (their hello's earth identity): their city reaches them on this world's page as on
   *  the Earth's (its numbers, the dock's panels, launches: the Earth's Net, cityMessage), and on the Moon they build
   *  their city's base (moonbases.ts) */
  earthling?: PlayerRecord;
  /** when it last asked for the Moon bases (sendMoonBases) */
  moonBasesAt?: number;
}

/** A new socket's state: no player yet, a full build allowance, nothing subscribed. */
function newClient(ws: WebSocket, userAgent: string, addr = ''): Client {
  return {
    ws,
    userAgent,
    addr,
    queries: new TokenBucket(QUERY_BURST, QUERY_PER_SEC),
    queryWaiting: new Map(),
    queryTimer: null,
    player: null,
    subs: new Set(),
    buildTokens: BUILD_BURST,
    lastRefill: Date.now(),
    droppedAt: 0,
    acks: [],
    clientVersion: '',
    viewTokens: VIEW_RATE_PER_SEC,
    viewRefill: Date.now(),
    lastStatsJson: '',
    view: null,
    presenceEmpty: true,
    visitor: false,
  };
}

/** The biggest message a client may send (bytes): far more than any real one. */
const MAX_MESSAGE_BYTES = 64 * 1024;

const MIME: Record<string, string> = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.png': 'image/png',
  '.json': 'application/json; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.ico': 'image/x-icon',
  '.woff2': 'font/woff2',
  '.woff': 'font/woff',
  '.map': 'application/json',
  '.txt': 'text/plain; charset=utf-8',
};

const ROOT_FILES: Record<string, { file: string; type: string }> = {
  '/ATTRIBUTION.md': { file: 'ATTRIBUTION.md', type: 'text/markdown; charset=utf-8' },
  '/LICENSE': { file: 'LICENSE', type: 'text/plain; charset=utf-8' },
};

export interface NetOptions {
  /** accept dev-only messages such as devIgnite (never in production) */
  devHooks?: boolean;
  /** save directory (the front's admin token lives there) */
  dataDir?: string;
  /** the zoomed-out map images (/map/...) */
  mapTiles?: MapTiles;
  /** which world this is (absent: the Earth); another world's Net takes the sockets the front's hands it (adopt) */
  worldId?: WorldId;
  /** the front world's Net (the Earth's): it listens, has the admin, and hands each socket whose hello names another
   *  world to that world's Net (addGame) */
  front?: boolean;
  /** world reset time and notification sign-ups (/api/world-reset, /api/notify) */
  notify?: Notify;
  /** real weather (/api/weather) */
  weather?: Weather;
  /** devReset (dev hooks only): reset every game (each Net's resetGame) and return null, or an error message when
   *  this server can't be reset */
  devReset?: () => string | null;
  /** every city's months (history.db), for the City history dialog */
  history?: History;
}

/** The news of a research breakthrough: one text everywhere (the toast, a mayor who was away, the inbox), and the
 *  push notification is the same in two parts (breakthroughTitle, breakthroughNews). */
function breakthroughText(tech: TechDef): string {
  return `${breakthroughTitle(tech)}! ${breakthroughNews(tech)}`;
}
const breakthroughTitle = (tech: TechDef): string => `🔬 New research: ${tech.name}`;
/** What a breakthrough opens, in a sentence: "Every city can now build a wind turbine." */
function breakthroughNews(tech: TechDef): string {
  if (tech.news) return tech.news;
  if (!tech.tools.length) return `${techUnlocks(tech)}: now open to every city.`;
  const tool = tech.tools[0];
  const thing = withArticle(TOOLS[tool].name.toLowerCase());
  return isMilestoneTool(tool)
    ? `Cities of ${MILESTONE_BUILDINGS[tool].pop.toLocaleString('en-US')} people or more can now build ${thing}.`
    : `Every city can now build ${thing}.`;
}
/** "a wind turbine", "an offshore wind farm" */
const withArticle = (name: string): string => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;

/** test servers: players may start disasters from the client's test dialog (see index.ts) */
const DISASTER_TRIGGER = process.env.DISASTER_TRIGGER === '1';

export class Net {
  private readonly clients = new Set<Client>();
  private httpServer: http.Server | null = null;
  private presenceTimer: NodeJS.Timeout | null = null;
  /** the front's admin (version, announcements, grants, settings), shared with the other worlds' Nets (addGame) */
  private admin: Admin | null = null;
  private readonly notify: Notify | null;
  private readonly weather: Weather | null;
  private leaderboard: Leaderboard;
  private worldStats: WorldStatsCounter;
  private readonly devHooks: boolean;
  private readonly mapTiles: MapTiles | null;
  /** the other worlds' games (the front's): a hello to one of them goes to its Net, which plays it or shows it */
  private readonly games = new Map<WorldId, Net>();
  /** another world's Net: the Earth's (addGame), home of the Earth mayors who come to this world's page */
  private earth: Net | null = null;
  /** every world this server has (the welcome tells the clients), shared by every world's Net */
  private worlds: WorldId[];
  private readonly worldId: WorldId;
  private readonly devReset: NetOptions['devReset'];
  private readonly history: History | null;
  /** the tiles in their looks (/skins/<look>.png), from the tile sheet the client has */
  private readonly skins: SkinSheets;

  constructor(
    private readonly world: World,
    // replaced only by devReset
    private players: Players,
    private sim: Sim,
    private readonly clientDist: string,
    private readonly repoRoot: string,
    opts: NetOptions = {},
  ) {
    this.devHooks = opts.devHooks ?? false;
    this.mapTiles = opts.mapTiles ?? null;
    this.worldId = opts.worldId ?? 'earth';
    this.worlds = [this.worldId];
    this.devReset = opts.devReset;
    const tilesFile = ['client/public/assets/micropolis/tiles.png', 'client/dist/assets/micropolis/tiles.png']
      .map((f) => path.join(repoRoot, f))
      .find((f) => fs.existsSync(f));
    this.skins = new SkinSheets(tilesFile ?? '');
    world.buildings.onChange = (op, b) => this.broadcastAll({ t: 'building', op, b });
    if (opts.front)
      this.admin = new Admin(
        clientDist,
        opts.dataDir ?? path.join(repoRoot, 'data/save'),
        (v) => this.everyNet((n) => n.broadcast({ t: 'version', version: v })),
        (a) =>
          this.everyNet((n) => {
            for (const c of n.clients) if (c.player) n.sendAnnouncement(c, a);
          }),
        (who, amount) => this.adminGrant(who, amount),
        opts.notify ?? null,
        () => this.players,
        // a setting changed: the clients show idle and abandoned cities only while releases are on
        () => this.everyNet((n) => n.broadcast({ t: 'settings', releaseIdleCities: settings.releaseIdleCities })),
        (who) => this.adminResetCity(who),
        (who, amount) => this.adminScience(who, amount),
      );
    this.notify = opts.notify ?? null;
    this.history = opts.history ?? null;
    this.weather = opts.weather ?? null;
    this.leaderboard = new Leaderboard(players, (id) => this.isOnline(id));
    this.worldStats = new WorldStatsCounter(world, players, sim);
    if (this.devHooks) log('DEV_HOOKS enabled: devIgnite/devFunds/devTraffic/devPeak/devIdle/devRailLink/devPlace/devDisaster/devWeather/devScience accepted');
  }

  private get buildCtx(): BuildCtx {
    return {
      world: this.world,
      players: this.players,
      railCitiesAt: (x, y) => this.sim.railCitiesAt(x, y),
      routeAt: (x, y) => this.sim.routeStatus(x, y),
      tripModeAt: (x, y) => this.sim.routeMode(x, y),
      trainAt: (x, y) => this.sim.routeByTrain(x, y),
      plantAt: (x, y) => this.sim.plantPower(x, y),
    };
  }

  listen(port: number, host: string): Promise<void> {
    // a request that trips anything below answers 500; it never takes the server down
    const server = http.createServer((req, res) => {
      try {
        this.handleHttp(req, res);
      } catch (e) {
        warn(`HTTP ${req.method} ${String(req.url).slice(0, 200)} failed:`, e);
        if (!res.headersSent) res.writeHead(500);
        res.end();
      }
    });
    // (no message from the client is anywhere near this big: a bigger one is refused, not parsed)
    const wss = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_MESSAGE_BYTES });
    wss.on('connection', (ws, req) => this.adopt(ws, String(req.headers['user-agent'] ?? '').slice(0, MAX_USER_AGENT), clientAddr(req)));
    this.httpServer = server;
    this.start();
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        resolve();
      });
    });
  }

  /** Its timers (presence), for a Net that doesn't listen itself: another world's, fed by the Earth's (adopt). */
  start(): void {
    this.presenceTimer ??= setInterval(() => this.presenceTick(), PRESENCE_INTERVAL_MS);
  }

  /** Another world's game, in the same process (the front's): hellos to it go to its Net, which shares the admin. */
  addGame(id: WorldId, net: Net): void {
    this.games.set(id, net);
    this.worlds.push(id);
    net.worlds = this.worlds;
    net.admin = this.admin;
    net.earth = this;
  }

  /** This Net and the other worlds' (the front's). */
  private everyNet(f: (n: Net) => void): void {
    f(this);
    for (const n of this.games.values()) f(n);
  }

  /**
   * A new game for this world (a test's devReset of the server): its players and sim, the network layer's own state
   * starting over, and every socket on it closed (their players are gone).
   */
  resetGame(players: Players, sim: Sim): void {
    this.players = players;
    this.sim = sim;
    this.resetState();
    for (const c of this.clients) {
      c.player = null; // its close event must not touch the new players
      c.ws.close(4000, 'devReset');
    }
    this.clients.clear();
  }

  /** The network layer's state for this game, as at boot (resetGame). */
  private resetState(): void {
    this.leaderboard = new Leaderboard(this.players, (id) => this.isOnline(id));
    this.worldStats = new WorldStatsCounter(this.world, this.players, this.sim);
    if (this.admin) this.admin.announcement = null;
    this.airportsJson = '[]';
    this.santaJson = '[]';
    this.shippingVersion = -1;
    this.scienceTicks = 0;
  }

  close(): void {
    if (this.presenceTimer) {
      clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
    for (const c of this.clients) c.ws.close(1001, 'server shutting down');
    this.httpServer?.close();
  }

  /** The one player an admin request means: by id prefix (6+ chars), exact mayor name or exact city name. */
  private adminPlayer(who: Who): PlayerRecord | string {
    const all = [...this.players.players.values()];
    const same = (a: string, b: string): boolean => a.trim().toLowerCase() === b.trim().toLowerCase();
    const matches = who.id
      ? who.id.length >= 6
        ? all.filter((p) => p.id.startsWith(who.id!))
        : []
      : who.name
        ? all.filter((p) => same(p.name, who.name!))
        : all.filter((p) => !p.monument && !!p.cityName && same(p.cityName, who.city!));
    return matches.length === 1 ? matches[0] : `expected exactly one player, found ${matches.length}`;
  }

  /** Admin cash grant (from the admin API): one player by id prefix (6+ chars) or exact mayor name. */
  private adminGrant(who: { id?: string; name?: string }, amount: number): GrantResult {
    const p = this.adminPlayer(who);
    if (typeof p === 'string') return { ok: false, error: p };
    earn(p, 'gifts', amount);
    this.players.dirty = true;
    const msg = `🎁 Your city received $${amount.toLocaleString('en-US')} from the GlobalCity team`;
    this.keep(p, { msg, kind: 'success' });
    for (const c of this.clients) {
      if (c.player !== p) continue;
      this.toast(c, msg, 'success');
      this.sendStatsIfChanged(c);
    }
    return { ok: true, id: p.id, name: p.name, cityName: p.cityName, funds: p.funds };
  }

  /** Admin science grant: into the world's pool, credited to one mayor in the contributors list (not their city's
   *  science milestone, nor the research rate). The next tick announces any breakthrough. */
  private adminScience(who: Who, amount: number): ScienceResult {
    const p = this.adminPlayer(who);
    if (typeof p === 'string') return { ok: false, error: p };
    this.players.science += amount;
    p.science = (p.science ?? 0) + amount;
    this.players.dirty = true;
    this.broadcastMayors(this.scienceMsg());
    return { ok: true, id: p.id, name: p.name, science: Math.round(p.science), pool: Math.round(this.players.science) };
  }

  /** Admin city reset (graffiti and the like): every plot of the city back to its untouched landscape, its buildings
   *  gone, the plots released; the mayor starts over as after abandoning (kept off those plots for a while). */
  private adminResetCity(who: Who): ResetCityResult {
    const p = this.adminPlayer(who);
    if (typeof p === 'string') return { ok: false, error: p };
    if (p.monument) return { ok: false, error: 'that is a monument' };
    if (p.chunks.length === 0) return { ok: false, error: `${p.name} has no city` };
    const city = p.cityName;
    let tiles = 0;
    for (const key of p.chunks) {
      const { cx, cy } = parseChunkKey(key);
      tiles += this.world.restoreChunk(cx, cy);
    }
    const released = this.players.abandon(p);
    this.sim.clearReleased(released);
    for (const u of released) this.broadcast({ t: 'unclaim', cx: u.cx, cy: u.cy });
    const msg = `The GlobalCity team cleared ${city || 'your city'}. Claim a plot anywhere to start again.`;
    this.keep(p, { msg, kind: 'info' });
    for (const c of this.clients) {
      if (c.player !== p) continue;
      this.send(c, this.welcomeMsg(p));
      this.sendDisasters(c);
      this.send(c, this.leaderboard.messageFor(p));
      c.lastStatsJson = JSON.stringify(p.stats);
      this.toast(c, msg, 'info');
    }
    return { ok: true, id: p.id, name: p.name, cityName: city, plots: released.length, tiles };
  }

  /** Test servers (DISASTER_TRIGGER=1): a player starts a disaster now, in the city owning chunk cx,cy or in a
   *  random city, ignoring where that disaster can happen and the time since the last one. */
  private onTestDisaster(client: Client, p: PlayerRecord, kind: number, cx?: number, cy?: number): void {
    if (!DISASTER_TRIGGER) {
      this.toast(client, 'Disasters can only be started on a test server', 'error');
      return;
    }
    if (kind < 0 || kind >= DISASTER_KINDS) return;
    let target: PlayerRecord | undefined;
    if (cx !== undefined && cy !== undefined) {
      target = this.players.ownerOf(cx, cy);
      if (!target || target.monument) {
        this.toast(client, 'No city here: move the map so a city is in the middle of the screen', 'error');
        return;
      }
    }
    const name = DISASTERS[kind as Disaster].name;
    let ok = false;
    // a meltdown: a nuclear plant of the city fails (in a random city: one with a plant)
    const strike = (c: PlayerRecord): boolean =>
      kind === Disaster.Meltdown ? this.sim.disasters.meltdownIn(c) : this.sim.disasters.start(c, kind as Disaster, Date.now());
    if (target) ok = strike(target);
    else {
      // a random city, preferring those where this disaster happens on Earth (any city if none can get it); a
      // flood or wildfire can find nothing to hit in some cities, so try a few
      const cities = [...this.players.players.values()].filter((c) => c.chunks.length > 0 && !c.monument);
      const prone =
        kind === Disaster.Meltdown
          ? cities.filter((c) => this.sim.disasters.nuclearPlants(c).length > 0)
          : cities.filter((c) => this.sim.disasters.hazardsOf(c) & hazardBit(kind as Disaster));
      const pool = prone.length ? prone : cities;
      for (let tries = 0; tries < 20 && !ok && pool.length; tries++) {
        target = pool[Math.floor(Math.random() * pool.length)];
        ok = strike(target);
      }
      if (!target) {
        this.toast(client, 'There is no city to strike', 'error');
        return;
      }
    }
    const city = target.cityName || `${target.name}'s city`;
    log(`test disaster by ${p.name}: ${name} in ${city}: ${ok ? 'started' : 'nothing to hit'}`);
    if (!ok) {
      this.toast(client, kind === Disaster.Meltdown ? `${name}: ${city} has no nuclear plant` : `${name}: nothing it can hit in ${city}`, 'error');
      return;
    }
    this.broadcast({ t: 'disasters', list: this.sim.disasters.active() });
    for (const t of this.sim.disasters.takeToasts()) this.deliverToast(t);
  }

  /** Is mayor `id` connected now (in any tab, on any world's page)? */
  isOnline(id: string): boolean {
    let on = false;
    (this.earth ?? this).everyNet((n) => (on ||= n.hasHere(id)));
    return on;
  }
  private hasHere(id: string): boolean {
    for (const c of this.clients) if ((c.player ?? c.earthling)?.id === id) return true;
    return false;
  }

  /** Recompute the leaderboard and push it to everyone (with their own rank) if the top list changed. */
  private pushLeaderboard(): boolean {
    if (!this.leaderboard.recompute()) return false;
    for (const [c, p] of this.mayorSockets()) this.send(c, this.leaderboard.messageFor(p));
    return true;
  }

  /** Every socket of this world's mayors, with its mayor: those on its page, and on the Earth's Net also the Earth
   *  mayors on another world's page (Client.earthling), whose city news reaches them there. */
  private *mayorSockets(): Generator<[Client, PlayerRecord]> {
    for (const c of this.clients) if (c.player) yield [c, c.player];
    for (const n of this.games.values()) for (const c of n.clients) if (c.earthling) yield [c, c.earthling];
  }
  /** A message for every socket of this world's mayors (mayorSockets). */
  private broadcastMayors(msg: ServerMsg): void {
    const s = JSON.stringify(msg);
    for (const [c] of this.mayorSockets()) if (c.ws.readyState === WebSocket.OPEN) c.ws.send(s);
  }

  /** The mayors playing now, whichever world's page they are on. */
  onlineCount(): number {
    const ids = new Set<string>();
    (this.earth ?? this).everyNet((n) => {
      for (const id of n.onlineHere()) ids.add(id);
    });
    return ids.size;
  }
  /** Those on this world's page (the Earth's mayors on another's too). */
  private onlineHere(): Set<string> {
    const ids = new Set<string>();
    for (const c of this.clients) {
      const p = c.player ?? c.earthling;
      if (p) ids.add(p.id);
    }
    // ALL_ONLINE (test servers, see index.ts): every mayor with a city counts as playing
    if (process.env.ALL_ONLINE === '1') for (const p of this.players.players.values()) if (!p.monument && p.chunks.length > 0) ids.add(p.id);
    return ids;
  }

  // ---------------------------------------------------------------------------
  // HTTP: /health, static client build with index.html fallback
  // ---------------------------------------------------------------------------
  // Zoomed-out map (shared/src/maptiles.ts): the manifest of region versions, and region images. An image asked
  // for at its current version never changes, so it may be cached for good (by browsers and the CDN).
  private serveMap(req: http.IncomingMessage, res: http.ServerResponse, url: URL): void {
    // another world's map: /map/<world>/... (the Earth's has no world in its address)
    const other = /^\/map\/([a-z]+)(\/.*)$/.exec(url.pathname);
    const view = other && isWorldId(other[1]) ? this.games.get(other[1]) : undefined;
    if (view) url = new URL(`/map${other![2]}${url.search}`, url);
    const m = view ? view.mapTiles : this.mapTiles;
    if (!m) {
      res.writeHead(404);
      res.end();
      return;
    }
    if (url.pathname === '/map/manifest') {
      const { json, gz } = m.manifest();
      const gzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
      const body = gzip ? gz : Buffer.from(json);
      res.writeHead(200, {
        'content-type': 'application/json',
        'content-length': body.length,
        'cache-control': 'no-cache',
        ...(gzip ? { 'content-encoding': 'gzip' } : {}),
      });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    if (url.pathname === '/map/top.png') {
      // the whole world in one image (its top level), for drawing it as a ball (the other world in the globe's sky)
      const { png } = m.image('day', m.topLevel, 0, 0);
      res.writeHead(200, { 'content-type': 'image/png', 'content-length': png.length, 'cache-control': 'public, max-age=3600' });
      res.end(req.method === 'HEAD' ? undefined : png);
      return;
    }
    const r = /^\/map\/(day|lights)\/(\d+)\/(\d+)\/(\d+)\.png$/.exec(url.pathname);
    const level = Number(r?.[2]),
      rx = Number(r?.[3]),
      ry = Number(r?.[4]);
    if (!r || !m.valid(level, rx, ry)) {
      res.writeHead(404);
      res.end();
      return;
    }
    const { png, ver } = m.image(r[1] as 'day' | 'lights', level, rx, ry);
    const current = url.searchParams.get('v') === String(ver);
    res.writeHead(200, {
      'content-type': 'image/png',
      'content-length': png.length,
      'cache-control': current ? 'public, max-age=31536000, immutable' : 'no-cache',
    });
    res.end(req.method === 'HEAD' ? undefined : png);
  }

  private handleHttp(req: http.IncomingMessage, res: http.ServerResponse): void {
    let url: URL;
    try {
      url = new URL(req.url ?? '/', 'http://localhost');
    } catch {
      res.writeHead(400); // ("//", "\\" and the like: not an address of ours)
      res.end();
      return;
    }
    if (this.admin?.handle(req, res, url.pathname)) return;
    if (this.notify?.handle(req, res, url.pathname)) return;
    if (this.weather?.handle(req, res, url.pathname)) return;
    if (this.skins.handle(req, res, url.pathname)) return;
    if (url.pathname.startsWith('/map/')) {
      this.serveMap(req, res, url);
      return;
    }
    if (url.pathname === '/health') {
      const body = JSON.stringify({
        online: this.onlineCount(),
        players: this.players.players.size,
        claims: this.players.claims.size,
        tick: this.sim.tickCount,
      });
      res.writeHead(200, { 'content-type': 'application/json; charset=utf-8' });
      res.end(body);
      return;
    }
    if (req.method !== 'GET' && req.method !== 'HEAD') {
      res.writeHead(405);
      res.end();
      return;
    }
    // Licensing files live at the repo root; the client links to /ATTRIBUTION.md.
    const rootFile = ROOT_FILES[url.pathname];
    if (rootFile) {
      this.serveFile(req, res, path.join(this.repoRoot, rootFile.file), rootFile.type);
      return;
    }
    if (!fs.existsSync(this.clientDist)) {
      res.writeHead(404, { 'content-type': 'text/plain; charset=utf-8' });
      res.end('GlobalCity server is running, but no client build was found (client/dist). Run `npm run build` or use the Vite dev server.');
      return;
    }
    let pathname: string;
    try {
      pathname = decodeURIComponent(url.pathname);
    } catch {
      res.writeHead(400);
      res.end();
      return;
    }
    let file = path.resolve(this.clientDist, '.' + pathname);
    if (!file.startsWith(this.clientDist)) {
      res.writeHead(403);
      res.end();
      return;
    }
    let st = statOrNull(file);
    if (st?.isDirectory()) {
      file = path.join(file, 'index.html');
      st = statOrNull(file);
    }
    if (!st) {
      // SPA fallback for extension-less routes.
      if (path.extname(pathname) === '') {
        file = path.join(this.clientDist, 'index.html');
        st = statOrNull(file);
      }
      if (!st) {
        res.writeHead(404, { 'content-type': 'text/plain' });
        res.end('Not found');
        return;
      }
    }
    const ext = path.extname(file).toLowerCase();
    this.serveFile(req, res, file, MIME[ext] ?? 'application/octet-stream', ext === '.html' ? 'no-cache' : 'public, max-age=3600');
  }

  private serveFile(req: http.IncomingMessage, res: http.ServerResponse, file: string, type: string, cache = 'no-cache'): void {
    const st = statOrNull(file);
    if (!st || !st.isFile()) {
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, { 'content-type': type, 'content-length': st.size, 'cache-control': cache });
    if (req.method === 'HEAD') {
      res.end();
      return;
    }
    fs.createReadStream(file)
      .on('error', () => res.destroy()) // (the file went away mid-deploy: drop this response, not the server)
      .pipe(res);
  }

  // ---------------------------------------------------------------------------
  // WebSocket
  // ---------------------------------------------------------------------------
  /** Take a socket on: one this Net accepted, or one another world's Net handed over at hello. */
  adopt(ws: WebSocket, userAgent = '', addr = ''): Client {
    const client = newClient(ws, userAgent, addr);
    this.clients.add(client);
    ws.on('message', (data: RawData, isBinary: boolean) => {
      if (isBinary) return;
      let raw: unknown;
      try {
        raw = JSON.parse(data.toString());
      } catch {
        return;
      }
      if (this.devHooks && this.onDevMessage(client, raw)) return;
      const msg = parseClientMsg(raw);
      if (!msg) return;
      try {
        this.onMessage(client, msg);
      } catch (e) {
        warn(`${msg.t} from ${client.player?.name ?? 'a socket'} failed:`, e); // one bad message doesn't end the game
      }
    });
    ws.on('close', () => {
      if (client.player) {
        client.player.lastSeen = Date.now();
        this.players.dirty = true;
      }
      this.clients.delete(client);
      // its mayor may have gone offline
      if (client.player) this.pushLeaderboard();
      else if (client.earthling) this.earth?.pushLeaderboard();
    });
    ws.on('error', () => {
      /* close follows */
    });
    return client;
  }

  private send(client: Client, msg: ServerMsg): void {
    if (client.ws.readyState === WebSocket.OPEN) client.ws.send(JSON.stringify(msg));
  }

  private broadcast(msg: ServerMsg): void {
    const s = JSON.stringify(msg);
    for (const c of this.clients) if (c.player && c.ws.readyState === WebSocket.OPEN) c.ws.send(s);
  }
  /** ... and to the visitors too (what they see of the world: its buildings, the Moon bases). */
  private broadcastAll(msg: ServerMsg): void {
    const s = JSON.stringify(msg);
    for (const c of this.clients) if ((c.player || c.visitor) && c.ws.readyState === WebSocket.OPEN) c.ws.send(s);
  }

  private toast(client: Client, msg: string, kind: 'info' | 'error' | 'success', at?: { x: number; y: number }, big = false): void {
    this.send(client, { t: 'toast', msg, kind, ...(at ? { at } : {}), ...(big ? { big } : {}) });
  }

  /** Dev-only messages (DEV_HOOKS=1). Returns true if `raw` was handled. */
  private onDevMessage(client: Client, raw: unknown): boolean {
    if (typeof raw !== 'object' || raw === null) return false;
    const m = raw as Record<string, unknown>;
    if (m.t === 'devReset') {
      this.onDevReset(client);
      return true;
    }
    if (m.t === 'devConfig') {
      // {t:'devConfig', cityFreezeMs: 4000, ...}: change runtime settings (config.ts) until the next devReset
      const { t: _t, ...patch } = m;
      const error = updateConfig(patch);
      if (!error) {
        log(`devConfig ${JSON.stringify(patch)}`);
        // the season is in every mayor's stats (what can be built now), in every world
        this.everyNet((n) => {
          for (const p of n.players.players.values()) refreshMilestoneStats(p);
          for (const c of n.clients) n.sendStatsIfChanged(c);
        });
      }
      this.sendRaw(client, error ? { t: 'devConfig', ok: false, error } : { t: 'devConfig', ok: true, config });
      return true;
    }
    if (m.t === 'devWeather') {
      // {t:'devWeather', cloud: 0, wind: 12, snowDepth: 0.3, rate: 8, snowing: true, temp: -5, sun: 45}: this weather everywhere
      // (fields left out come from the real weather); {t:'devWeather'} with none goes back to the real weather
      if (!this.weather) return false;
      const { t: _t, ...o } = m;
      const num = (k: string): number | undefined => (typeof o[k] === 'number' && Number.isFinite(o[k]) ? (o[k] as number) : undefined);
      const w = {
        cloud: num('cloud'),
        rate: num('rate'),
        temp: num('temp'),
        wind: num('wind'),
        snowDepth: num('snowDepth'),
        sun: num('sun'),
        snowing: typeof o.snowing === 'boolean' ? o.snowing : undefined,
      };
      const set = Object.fromEntries(Object.entries(w).filter(([, v]) => v !== undefined));
      this.weather.override = Object.keys(set).length ? set : null;
      log(`devWeather ${JSON.stringify(this.weather.override)}`);
      this.sendRaw(client, { t: 'devWeather', ok: true, weather: this.weather.override });
      return true;
    }
    if (m.t === 'devMoon') {
      // {t:'devMoon', hours, fill?}: the Moon's clock jumps ahead (Moon base life tests), with fill every base's
      // stocks filled to what it holds first; answered {t:'devMoon', ok}
      if (this.moonBases && m.fill === true) this.moonBases.devFill();
      if (this.moonBases && isNum(m.hours) && m.hours > 0 && m.hours <= 24 * 400) this.moonBases.devSkip(m.hours * 3_600_000);
      this.sendRaw(client, { t: 'devMoon', ok: !!this.moonBases });
      return true;
    }
    if (!client.player) return false; // the others only after 'hello'
    if (m.t === 'devSpace') {
      // {t:'devSpace', done: ['probe', ...]}: this player has flown these missions (launches.ts); answered {t:'devSpace', ok}
      const ok = !!this.moonBases?.launches && Array.isArray(m.done) && m.done.every(isMissionKind);
      if (ok) this.moonBases!.launches!.devDone(client.player, m.done as MissionKind[]);
      this.sendRaw(client, { t: 'devSpace', ok });
      return true;
    }
    if (m.t === 'devMoonCargo') {
      // {t:'devMoonCargo', cargo: {pad: 1}}: put cargo on this player's Moon base, unplaced; answered {t:'devMoonCargo', ok}
      this.sendRaw(client, { t: 'devMoonCargo', ok: !!this.moonBases?.devCargo(client.player, m.cargo) });
      return true;
    }
    if (m.t === 'devHe3') {
      // {t:'devHe3', kg: 20}: set this player's city's helium 3 stock (helium3.ts); answered {t:'devHe3', ok}
      const ok = isNum(m.kg) && m.kg >= 0 && m.kg <= HE3_CITY_MAX_KG;
      if (ok) {
        client.player.he3 = m.kg as number;
        this.players.dirty = true;
      }
      this.sendRaw(client, { t: 'devHe3', ok });
      return true;
    }
    if (m.t === 'devIgnite') {
      if (isInt(m.x) && isInt(m.y) && inWorld(m.x, m.y, this.world.W, this.world.H)) {
        const lit = this.sim.ignite(m.x, m.y);
        this.toast(client, lit ? `devIgnite: fire started at ${m.x},${m.y}` : `devIgnite: ${m.x},${m.y} is not burnable`, 'info', { x: m.x, y: m.y });
        log(`devIgnite ${m.x},${m.y} by ${client.player?.name}: ${lit ? 'ignited' : 'not burnable'}`);
      }
      return true;
    }
    if (m.t === 'devSetFunds') {
      // {t:'devSetFunds', amount}: set this player's funds (lifeline tests)
      const p = client.player;
      if (p && isInt(m.amount) && m.amount >= 0) {
        p.funds = m.amount;
        p.stats.funds = m.amount;
        refreshLifeline(p);
        this.players.dirty = true;
        this.sendStatsIfChanged(client);
      }
      return true;
    }
    if (m.t === 'devScience') {
      // {t:'devScience', amount, mine?}: add science to the world's pool (research tests); with mine, as if this
      // player's university had made it (the science milestone)
      if (isNum(m.amount) && m.amount > 0) {
        if (m.mine && client.player) this.sim.creditScience(client.player, m.amount);
        else this.players.science += m.amount;
        this.players.dirty = true;
      }
      return true;
    }
    if (m.t === 'devPeak') {
      // {t:'devPeak', pop}: raise this player's peak population (milestone tests)
      const p = client.player;
      if (p && isInt(m.pop) && m.pop >= 0) {
        p.peakPop = Math.max(p.peakPop ?? 0, m.pop);
        refreshMilestoneStats(p);
        this.players.dirty = true;
        this.sendStatsIfChanged(client);
      }
      return true;
    }
    if (m.t === 'devIdle') {
      // {t:'devIdle', id, days}: mayor `id` was last seen `days` abandonment days ago (fast-forwards the idle clock)
      const p = typeof m.id === 'string' ? this.players.players.get(m.id) : undefined;
      if (p && isInt(m.days) && m.days >= 0) {
        p.lastSeen = Date.now() - m.days * this.players.dayMs - 1;
        this.players.dirty = true;
      }
      return true;
    }
    if (m.t === 'devRailLink') {
      // {t:'devRailLink'}: mark this player's rail as having reached a neighbour (Grand Central tests)
      const p = client.player;
      if (p) {
        p.railLinked = true;
        refreshMilestoneStats(p);
        this.players.dirty = true;
        this.sendStatsIfChanged(client);
      }
      return true;
    }
    if (m.t === 'devPlace') {
      // {t:'devPlace', tool, x, y}: place a building ignoring milestone rules (simulates pre-milestone cities)
      const p = client.player;
      if (p && typeof m.tool === 'string' && m.tool in TOOLS && isInt(m.x) && isInt(m.y)) {
        const r = applyBuild(this.buildCtx, p, m.tool as ToolId, m.x, m.y, { ignoreMilestones: true });
        this.toast(client, r.ok ? `devPlace ${m.tool} ok` : `devPlace failed: ${r.msg}`, r.ok ? 'info' : 'error');
        this.scheduleFlush();
      }
      return true;
    }
    if (m.t === 'devTraffic') {
      // {t:'devTraffic', x, y, amount} adds traffic density to a road tile (tests the traffic pipeline
      // without building a city big enough to jam its roads)
      if (isInt(m.x) && isInt(m.y) && inWorld(m.x, m.y, this.world.W, this.world.H) && isInt(m.amount) && m.amount > 0 && m.amount <= 255)
        this.sim.devTraffic(m.x, m.y, m.amount);
      return true;
    }
    if (m.t === 'devDisaster') {
      // start a disaster of kind m.kind in the sender's city now, wherever it is (no hazard check, no hourly limit)
      const p = client.player;
      if (p && isInt(m.kind) && m.kind >= 0 && m.kind < DISASTER_KINDS) {
        const ok = m.kind === Disaster.Meltdown ? this.sim.disasters.meltdownIn(p) : this.sim.disasters.start(p, m.kind as Disaster, Date.now());
        if (ok) this.broadcast({ t: 'disasters', list: this.sim.disasters.active() });
        for (const t of this.sim.disasters.takeToasts()) this.deliverToast(t);
        this.toast(client, `devDisaster ${DISASTERS[m.kind as Disaster].name}: ${ok ? 'started' : 'nothing to hit'}`, 'info');
      }
      return true;
    }
    if (m.t === 'devFunds') {
      const p = client.player;
      if (p && isInt(m.amount) && m.amount > 0 && m.amount <= 100_000_000) {
        earn(p, 'gifts', m.amount);
        p.stats.funds = p.funds;
        this.players.dirty = true;
        this.sendStatsIfChanged(client);
        this.toast(client, `devFunds: +$${m.amount}`, 'info');
        log(`devFunds +${m.amount} for ${p.name}`);
      }
      return true;
    }
    return false;
  }

  /** A message outside the protocol (dev hook replies). */
  private sendRaw(client: Client, msg: object): void {
    if (client.ws.readyState === WebSocket.OPEN) client.ws.send(JSON.stringify(msg));
  }

  /**
   * devReset: the server as it was when it booted on an empty save. index.ts resets every game (the world, the save,
   * new players and a new sim, and its Net's resetGame: every socket closed, the network layer's state starting
   * over), the settings and the notification sign-ups. The socket that asked stays open, without a player: it may
   * say 'hello' as a new mayor.
   */
  private onDevReset(client: Client): void {
    const t0 = performance.now();
    this.clients.delete(client); // (kept out of resetGame's closing)
    const error = this.devReset ? this.devReset() : 'devReset is not available on this server';
    if (error === null) Object.assign(client, newClient(client.ws, client.userAgent, client.addr));
    this.clients.add(client);
    if (error !== null) {
      this.sendRaw(client, { t: 'devReset', ok: false, error });
      return;
    }
    const ms = Math.round(performance.now() - t0);
    log(`devReset in ${ms} ms`);
    this.sendRaw(client, { t: 'devReset', ok: true, ms });
  }

  private sendStatsIfChanged(client: Client): void {
    const p = client.player ?? client.earthling;
    if (!p) return;
    const json = JSON.stringify(p.stats);
    if (json === client.lastStatsJson) return;
    client.lastStatsJson = json;
    if (client.ws.readyState === WebSocket.OPEN) client.ws.send(`{"t":"stats","stats":${json}}`);
  }

  onMessage(client: Client, msg: ClientMsg): void {
    if (msg.t === 'hello') {
      this.onHello(client, msg);
      return;
    }
    if (client.visitor) {
      if (client.earthling) this.earth?.players.touch(client.earthling); // (playing, wherever they look: their city goes on)
      // a visitor only watches; an Earth mayor sees to their city from here as from the Earth's page (not building it),
      // and on the Moon's page builds their city's base
      if (msg.t === 'ping') this.send(client, { t: 'pong' });
      else if (msg.t === 'sub') this.onSub(client, msg.chunks);
      else if (msg.t === 'query') {
        // (looking is watching)
        if (inWorld(msg.x, msg.y, this.world.W, this.world.H))
          this.send(client, { t: 'query', info: { ...queryTile(this.buildCtx, msg.x, msg.y), elev: this.sim.elevation.at(msg.x, msg.y) } });
      } else if (msg.t === 'moonBases') this.sendMoonBases(client);
      else if (client.earthling && this.earth?.cityMessage(client, client.earthling, msg)) return;
      else if (client.earthling && this.moonBases && this.worldId === 'moon') this.onMoonMessage(client, client.earthling, msg);
      return;
    }
    const p = client.player;
    if (!p) return; // ignore everything before hello
    this.players.touch(p);
    if (this.cityMessage(client, p, msg)) return;
    switch (msg.t) {
      case 'ping':
        this.send(client, { t: 'pong' });
        break;
      case 'bodiesSeen': {
        // (only real bodies: the list can't grow past the solar system)
        const seen = (p.bodiesSeen ??= []);
        for (const id of msg.ids) if (Object.hasOwn(BODY, id) && !seen.includes(id)) seen.push(id);
        this.players.dirty = true;
        // a world found in the Earth's sky (flown to: a double-click) is discovered, as by going there
        if (this.worldId === 'earth') this.discovered(client, p, seen);
        break;
      }
      case 'sub':
        this.onSub(client, msg.chunks);
        break;
      case 'claim':
        this.onClaim(client, p, msg.cx, msg.cy);
        break;
      case 'build':
        this.onBuild(client, p, msg.tool, msg.x, msg.y, msg.seq, { fill: msg.fill, variant: msg.variant });
        break;
      case 'view':
        this.onView(client, msg);
        break;
      case 'fund':
        this.onFund(client, p, msg.x, msg.y, msg.funding);
        break;
      case 'query':
        if (inWorld(msg.x, msg.y, this.world.W, this.world.H))
          this.send(client, { t: 'query', info: { ...queryTile(this.buildCtx, msg.x, msg.y), elev: this.sim.elevation.at(msg.x, msg.y) } });
        break;
      case 'findFree':
      case 'findRandom': {
        const spot = msg.t === 'findFree' ? this.players.findFree(msg.cx, msg.cy) : this.players.findRandom((cx, cy) => this.sim.shipping.touchesOcean(cx, cy));
        this.send(client, spot ? { t: 'freeSpot', cx: spot.cx, cy: spot.cy } : { t: 'freeSpot', cx: null, cy: null });
        break;
      }
      case 'rename': {
        const name = sanitizeName(msg.name);
        if (!name) {
          this.toast(client, 'Invalid name', 'error');
          break;
        }
        if (!this.players.rename(p, name)) {
          this.toast(client, NAMES_LOCKED_MSG, 'error');
          break;
        }
        this.broadcast({ t: 'claims', claims: this.players.claimInfosOf(p) });
        this.toast(client, `You are now ${name}`, 'success');
        break;
      }
      case 'lifeline': {
        refreshLifeline(p);
        if (!p.stats.lifelineAvailable) {
          const owed = p.debt ?? 0;
          this.toast(
            client,
            owed > 0 && (p.peakPop ?? 0) >= LIFELINE_EARLY_PEAK_POP
              ? 'Repay your current lifeline first'
              : owed > 0 && owed + LIFELINE_AMOUNT > LIFELINE_MAX_DEBT
                ? `You already owe $${owed.toLocaleString('en-US')}: the limit is $${LIFELINE_MAX_DEBT.toLocaleString('en-US')}`
                : p.chunks.length === 0
                  ? 'Claim a plot first'
                  : `A lifeline is only for cities with less than $${LIFELINE_MAX_FUNDS.toLocaleString('en-US')}`,
            'error',
          );
          break;
        }
        earn(p, 'lifeline', LIFELINE_AMOUNT);
        p.debt = (p.debt ?? 0) + LIFELINE_AMOUNT;
        refreshLifeline(p);
        this.players.dirty = true;
        log(`${p.name} (${p.cityName}) took a $${LIFELINE_AMOUNT} lifeline`);
        this.toast(client, `🛟 Lifeline: $${LIFELINE_AMOUNT.toLocaleString('en-US')} added. It is repaid from a quarter of each month's surplus.`, 'success');
        this.sendStatsIfChanged(client);
        break;
      }
      case 'monument': {
        const min = config.monumentMinPop; // tests lower it
        if (p.chunks.length === 0 || p.stats.population < min) {
          this.toast(client, `Only a city of more than ${min.toLocaleString('en-US')} people can become a monument`, 'error');
          break;
        }
        const city = p.cityName || `${p.name}'s city`,
          pop = p.stats.population;
        const m = this.players.makeMonument(p);
        log(`${p.name} retired ${city} (${pop} people, ${m.chunks.length} plots) as a monument; starting over`);
        this.broadcast({ t: 'claims', claims: this.players.claimInfosOf(m) });
        this.send(client, this.welcomeMsg(p));
        this.sendDisasters(client);
        this.send(client, this.leaderboard.messageFor(p));
        client.lastStatsJson = JSON.stringify(p.stats);
        this.toast(client, `🏛 ${city} is now a monument and will stand forever. Claim a plot anywhere to start a new city.`, 'success');
        for (const c of this.clients)
          if (c !== client && c.player) this.toast(c, `🏛 ${p.name} retired ${city} (${pop.toLocaleString('en-US')} people) as a monument`, 'info');
        break;
      }
      case 'testDisaster':
        this.onTestDisaster(client, p, msg.kind, msg.cx, msg.cy);
        break;
      case 'abandon': {
        if (p.chunks.length === 0) {
          this.toast(client, 'You have no city to abandon', 'error');
          break;
        }
        const city = p.cityName || `${p.name}'s city`;
        const released = this.players.abandon(p);
        this.sim.clearReleased(released);
        log(`${p.name} abandoned ${city} (${released.length} plots released); starting over`);
        for (const u of released) this.broadcast({ t: 'unclaim', cx: u.cx, cy: u.cy });
        this.send(client, this.welcomeMsg(p));
        this.sendDisasters(client);
        this.send(client, this.leaderboard.messageFor(p));
        client.lastStatsJson = JSON.stringify(p.stats);
        this.toast(
          client,
          `You left ${city}. Anyone can claim its plots and everything built on them. Claim a plot anywhere to start again with $${STARTING_FUNDS.toLocaleString('en-US')}.`,
          'info',
        );
        break;
      }
      case 'renameCity': {
        const name = sanitizeCityName(msg.name);
        if (!name) {
          this.toast(client, 'Invalid city name', 'error');
          break;
        }
        const r = this.players.renameCity(p, name);
        if (!r.ok) {
          this.toast(client, r.msg, 'error');
          break;
        }
        if (p.chunks.length > 0) this.broadcast({ t: 'claims', claims: this.players.claimInfosOf(p) });
        this.toast(client, `Your city is now called ${name}`, 'success');
        log(`${p.name} renamed their city to ${name}`);
        break;
      }
    }
  }

  /** Camera/cursor report: rate-limited per socket, clamped to the world, shown to others via presence frames. */
  private onView(client: Client, msg: Extract<ClientMsg, { t: 'view' }>): void {
    const now = Date.now();
    client.viewTokens = Math.min(VIEW_RATE_PER_SEC, client.viewTokens + ((now - client.viewRefill) / 1000) * VIEW_RATE_PER_SEC);
    client.viewRefill = now;
    if (client.viewTokens < 1) return;
    client.viewTokens -= 1;
    const view: View = {
      x: clamp(Math.round(msg.x * 10) / 10, 0, this.world.W - 1),
      y: clamp(Math.round(msg.y * 10) / 10, 0, this.world.H - 1),
      zoom: clamp(Math.round(msg.zoom * 100) / 100, 0.01, MAX_ZOOM),
      at: now,
    };
    if (msg.cx !== undefined && msg.cy !== undefined) {
      view.cx = clamp(Math.floor(msg.cx), 0, this.world.W - 1);
      view.cy = clamp(Math.floor(msg.cy), 0, this.world.H - 1);
    }
    client.view = view;
  }

  /** Every PRESENCE_INTERVAL_MS: tell each socket where the other recently-active players are looking. */
  private presenceTick(): void {
    const now = Date.now();
    const active: { id: string; presence: Presence }[] = [];
    for (const c of this.clients) {
      const p = c.player,
        v = c.view;
      if (!p || !v || now - v.at > PRESENCE_STALE_MS || c.ws.readyState !== WebSocket.OPEN) continue;
      const presence: Presence = { id: p.id, name: p.name, cityName: p.cityName, color: p.color, x: v.x, y: v.y, zoom: v.zoom };
      if (v.cx !== undefined && v.cy !== undefined) {
        presence.cx = v.cx;
        presence.cy = v.cy;
      }
      active.push({ id: p.id, presence });
      if (active.length >= PRESENCE_MAX + 1) break; // +1: one entry may be the receiver itself
    }
    for (const c of this.clients) {
      if (!c.player || c.ws.readyState !== WebSocket.OPEN) continue;
      const players: Presence[] = [];
      for (const a of active) {
        if (a.id === c.player.id) continue;
        players.push(a.presence);
        if (players.length >= PRESENCE_MAX) break;
      }
      if (players.length === 0 && c.presenceEmpty) continue;
      c.presenceEmpty = players.length === 0;
      this.send(c, { t: 'presence', players });
    }
  }

  /** p found these bodies from the Earth: those that are worlds with a discovery (discover.ts) and new to p are
   *  discovered, told to client (and the world). */
  private discovered(client: Client, p: PlayerRecord, ids: readonly string[]): void {
    for (const id of ids) {
      const found = (WORLD_IDS as readonly string[]).includes(id) ? this.sim.discover(p, id as WorldId) : null;
      if (!found) continue;
      const msg = this.discoveryNews(p, found);
      this.toast(client, msg, 'success');
      this.sendStatsIfChanged(client);
    }
  }
  /** p's city discovered a world: its news kept in p's inbox (returned, for p's toast) and told to everyone else. */
  private discoveryNews(p: PlayerRecord, found: DiscoveryDef): string {
    // what it unlocks, but for a building still waiting on research (the spaceport: space stays a secret till then)
    const tools = found.unlocks.map((u) => u.tool).filter((t) => isResearched(t, this.players.science));
    const what = tools.map((t) => withArticle(TOOLS[t].name.toLowerCase())).join(' and ');
    const msg = `${found.icon} You ${found.announce}!${what ? ` You can build ${what} now.` : ''}`;
    this.keep(p, { msg, kind: 'success' });
    this.deliverToast(milestoneNews(p, found.announce));
    return msg;
  }
  /** Mayor `id`'s mission found a world (the Mars probe got there): its discovery milestone, told as finding it in the
   *  sky is, unless their city has it. True when it's new. (The Earth's Net.) */
  discoverByMission(id: string, world: WorldId): boolean {
    const p = this.players.players.get(id);
    const found = p ? this.sim.discover(p, world) : null;
    if (!p || !found) return false;
    const msg = this.discoveryNews(p, found);
    for (const c of this.clients)
      if (c.player?.id === p.id) {
        this.toast(c, msg, 'success');
        this.sendStatsIfChanged(c);
      }
    return true;
  }

  /** What mayor p may do for their city from any world's page (the dock's panels, the Spaceport's launches): on this
   *  world's, or (the Earth's Net, Client.earthling) on another world's. Not building, claiming or running the city:
   *  that is only on its own page. True when handled. */
  private cityMessage(client: Client, p: PlayerRecord, msg: ClientMsg): boolean {
    switch (msg.t) {
      case 'moonBase':
      case 'launch':
        if (this.moonBases) this.onMoonMessage(client, p, msg);
        return true;
      case 'moonBases':
        this.sendMoonBases(client);
        return true;
      case 'inboxSeen': {
        // (never past now: a client's clock can't mark news that hasn't come yet as read)
        const seen = Math.min(msg.time, Date.now());
        if (seen <= (p.inboxSeen ?? 0)) return true;
        p.inboxSeen = seen;
        this.players.dirty = true;
        for (const [c, q] of this.mayorSockets()) if (q.id === p.id) this.send(c, { t: 'inboxSeen', seen });
        return true;
      }
      case 'leaderboard':
        this.send(client, this.leaderboard.messageFor(p));
        return true;
      case 'worldStats':
        this.send(client, { t: 'worldStats', stats: this.worldStats.get(this.onlineCount(), msg.range) });
        return true;
      case 'cityHistory':
      case 'emissions':
        this.historyQuery(client, msg);
        return true;
      default:
        return false;
    }
  }

  /** An Earth mayor's socket on another world's page (Client.earthling; the Earth's Net): what the Earth's page gets
   *  of their city as it connects, for the dock's panels there (their rank, the world's research, their news). */
  private welcomeAway(client: Client, p: PlayerRecord): void {
    if (!this.pushLeaderboard()) this.send(client, this.leaderboard.messageFor(p)); // (online now, as on the Earth's page)
    this.send(client, this.scienceMsg());
    this.sendInbox(client, p);
  }

  private onHello(client: Client, msg: Extract<ClientMsg, { t: 'hello' }>): void {
    if (client.player || client.visitor) return;
    // a hello to another world: that world's Net takes the socket over from here
    const game = msg.world && msg.world !== this.worldId ? this.games.get(msg.world) : undefined;
    if (game) {
      // the Earth mayor who came from the Earth's sky: a discovery (discover.ts), told on the page they're on now
      const earthling = msg.earth ? this.players.verify(msg.earth.id, msg.earth.token) : null;
      if (earthling) this.discovered(client, earthling, [msg.world!]);
      this.clients.delete(client);
      client.ws.removeAllListeners('message');
      client.ws.removeAllListeners('close');
      game.onMessage(game.adopt(client.ws, client.userAgent, client.addr), msg);
      return;
    }
    // a world nobody may play (config.playWorlds) is only looked at
    if (!canPlay(this.worldId)) {
      client.visitor = true;
      client.clientVersion = msg.v ?? '';
      const earthling = this.earth && msg.earth ? this.earth.players.verify(msg.earth.id, msg.earth.token) : null;
      if (earthling) {
        client.earthling = earthling;
        client.lastStatsJson = JSON.stringify(earthling.stats);
      }
      this.send(client, this.visitorWelcome(earthling));
      this.send(client, { t: 'buildings', list: this.world.buildings.list() });
      if (this.moonBases) {
        this.send(client, this.moonBasesMsg());
        if (earthling) this.send(client, this.myMoonBaseMsg(earthling));
      }
      if (earthling) this.earth!.welcomeAway(client, earthling);
      return;
    }
    let p = this.players.resume(msg.id, msg.token);
    if (!p) {
      if (!this.players.allowNew(client.addr)) {
        // too many new mayors lately: the client tries again (it reconnects by itself, waiting longer each time)
        this.toast(client, 'The server is busy: too many new mayors at once. Trying again shortly.', 'error');
        client.ws.close(1013, 'too many new mayors');
        return;
      }
      p = this.players.create(sanitizeName(msg.name));
    }
    client.player = p;
    client.clientVersion = msg.v ?? '';
    this.players.noteUserAgent(p, client.userAgent);
    if (p.chunks.length > 0) this.sim.initMilestones(p); // a returning mayor of a frozen city sees correct unlocks at once
    client.lastStatsJson = JSON.stringify(p.stats);
    this.send(client, this.welcomeMsg(p));
    this.sendDisasters(client);
    // (its mayor is online now: everyone sees that, the newcomer too)
    if (!this.pushLeaderboard()) this.send(client, this.leaderboard.messageFor(p));
    this.send(client, this.airportsMsg());
    this.send(client, this.santaMsg());
    this.send(client, this.shippingMsg());
    this.send(client, { t: 'buildings', list: this.world.buildings.list() });
    this.send(client, this.scienceMsg());
    if (this.moonBases) this.send(client, this.moonBasesMsg());
    if (this.admin?.version) this.send(client, { t: 'version', version: this.admin.version });
    this.sendInbox(client, p);
    // research breakthroughs since this mayor was last told (they were away when the news came)
    const techs = researchedTechs(this.players.science);
    for (const tech of techs.slice(p.techsSeen ?? techs.length))
      if (this.toldOf(p, tech)) this.send(client, { t: 'toast', kind: 'success', big: true, msg: breakthroughText(tech) });
    if (p.techsSeen !== techs.length) {
      p.techsSeen = techs.length;
      this.players.dirty = true;
    }
    // the worlds this mayor found in the Earth's sky before that counted as discovering them
    if (this.worldId === 'earth' && p.bodiesSeen) this.discovered(client, p, p.bodiesSeen);
    if (p.notice) {
      this.toast(client, p.notice, 'info');
      delete p.notice;
      this.players.dirty = true;
    }
    const ann = this.admin?.active();
    if (ann) this.sendAnnouncement(client, ann);
    log(`${p.name} (${p.id.slice(0, 8)}) connected; online=${this.onlineCount()}`);
  }

  /** A simulation message for one player, or (playerId '*') for everyone playing except `except`. One player's is
   *  their news: kept in their inbox, played or not (unless only `passing`). */
  private deliverToast(t: SimToast): void {
    const p = t.playerId === '*' || t.passing ? undefined : this.players.players.get(t.playerId);
    if (p) this.keep(p, t);
    for (const c of this.clients) {
      if (!c.player) continue;
      if (t.playerId === '*' ? c.player.id !== t.except : c.player.id === t.playerId) this.toast(c, t.msg, t.kind, t.at, t.big);
    }
  }

  /** Keep news for mayor p in their inbox (inbox.ts), and give it to their sockets here at once (its toast is sent
   *  by the caller). */
  private keep(p: PlayerRecord, news: Omit<InboxItem, 'time'>): void {
    const item = addToInbox(p, news);
    this.players.dirty = true;
    for (const [c, q] of this.mayorSockets()) if (q.id === p.id) this.send(c, { t: 'inboxItem', item });
  }

  /** Mayor p's inbox, as they connect. */
  private sendInbox(client: Client, p: PlayerRecord): void {
    if (trimInbox(p)) this.players.dirty = true;
    this.send(client, { t: 'inbox', items: p.inbox ?? [], seen: p.inboxSeen ?? 0, now: Date.now() });
  }

  private sendDisasters(client: Client): void {
    const list = this.sim.disasters.active();
    if (list.length) this.send(client, { t: 'disasters', list });
  }

  /** The welcome message: who the player is, their stats, the world and every claim. */
  /** A history query (cityHistory, emissions), within the socket's rate (QUERY_BURST): asked too soon, it is answered
   *  as soon as it may be, the latest of each kind. */
  private historyQuery(client: Client, msg: ClientMsg): void {
    const wait = client.queries.take();
    if (wait > 0) {
      client.queryWaiting.set(msg.t, msg);
      client.queryTimer ??= setTimeout(() => {
        client.queryTimer = null;
        const waiting = [...client.queryWaiting.values()];
        client.queryWaiting.clear();
        if (client.ws.readyState !== WebSocket.OPEN || !(client.player ?? client.earthling)) return;
        for (const m of waiting) this.historyQuery(client, m);
      }, wait);
      return;
    }
    const p = client.player ?? client.earthling;
    if (!p) return;
    try {
      if (msg.t === 'cityHistory') this.send(client, this.cityHistory(msg.id ?? p.id, msg.list === true, msg.range));
      else if (msg.t === 'emissions') this.send(client, this.emissions(p.id, msg.range));
    } catch (e) {
      warn(`${msg.t} for ${p.name} failed:`, e);
    }
  }

  /** The hidden City history dialog: a city's population over time (and, with `list`, every city to pick from). */
  private cityHistory(id: string, list: boolean, range?: number): ServerMsg {
    const msg: Extract<ServerMsg, { t: 'cityHistory' }> = { t: 'cityHistory', ...(range ? { range } : {}) };
    const c = this.players.players.get(id);
    if (c && c.chunks.length > 0) {
      const t = this.players.time;
      const now = t.year + t.month / 12 + (t.step ?? 0) / (STEPS_PER_MONTH * 12);
      const since = range ? now - range : undefined;
      const months = this.history?.city(c.id, CITY_HISTORY_POINTS, since) ?? [];
      const last = months[months.length - 1];
      // and now, unless the last month is now (income so far this month)
      if (!last || last[0] < now) months.push([now, c.stats.population, c.funds, c.yearIncome]);
      const power = this.history?.power(c.id, CITY_HISTORY_POINTS, since) ?? [];
      if (!power.length || power[power.length - 1].t < now)
        power.push({ t: now, used: c.stats.powerDemand, made: Object.fromEntries((c.stats.powerSources ?? []).map((x) => [x.kind, x.mw])) });
      const co2 = this.history?.co2(c.id, CITY_HISTORY_POINTS, since) ?? [];
      if (c.stats.co2Sources && (!co2.length || co2[co2.length - 1].t < now)) co2.push({ t: now, ...c.stats.co2Sources });
      const rates = this.history?.rates(c.id, CITY_HISTORY_POINTS, since) ?? [];
      if (!rates.length || rates[rates.length - 1].t < now) rates.push({ t: now, ...cityRates(c.stats) });
      const s = c.stats;
      const y = s.budget?.years?.at(-1);
      const energy: CityEnergy = {
        powerSupply: s.powerSupply,
        powerDemand: s.powerDemand,
        powerImported: s.powerImported,
        powerExported: s.powerExported,
        powerTradeNet: s.powerTradeNet,
        ...(s.powerSources ? { powerSources: s.powerSources } : {}),
        ...(s.he3 ? { he3: s.he3 } : {}),
        ...(s.co2Sources ? { coalCo2: s.co2Sources.coal } : {}),
        ...(y ? { lastYear: { year: y.year, power: y.power, powerSold: y.powerSold, powerBought: y.powerBought } } : {}),
      };
      msg.city = { id: c.id, cityName: c.cityName, mayor: c.name, history: months, years: this.cityYears(c, since), power, co2, rates, energy };
    }
    if (list)
      msg.cities = [...this.players.players.values()]
        .filter((q) => q.chunks.length > 0)
        .sort((a, b) => b.stats.population - a.stats.population)
        .map((q) => ({ id: q.id, cityName: q.cityName, mayor: q.name, population: q.stats.population }));
    return msg;
  }

  /** The Emissions dialog: the world's CO2 over time (bucketed to WORLD_CO2_POINTS) and who emitted most lately. */
  private emissions(me: string, range?: number): ServerMsg {
    const t = this.players.time;
    const now = t.year + t.month / 12;
    const r3 = (v: number): number => Math.round(v * 1000) / 1000;
    const world = (this.history?.worldCo2(WORLD_CO2_POINTS, range ? now - range : undefined) ?? []).map((m) => ({
      t: m.t,
      coal: r3(m.coal),
      industry: r3(m.industry),
      traffic: r3(m.traffic),
    }));
    const emitted = this.history?.emittedSince(now - EMISSIONS_TOP_YEARS) ?? [];
    const total = emitted.reduce((s, e) => s + e.mt, 0);
    const named = emitted.map((e) => ({ e, p: this.players.players.get(e.mayor) })).filter((x) => x.p && x.e.mt > 0);
    const top = named.slice(0, 10).map(({ e, p }) => ({ id: e.mayor, cityName: p!.cityName, mayor: p!.name, mt: Math.round(e.mt * 1000) / 1000 }));
    const idx = named.findIndex((x) => x.e.mayor === me);
    return {
      t: 'emissions',
      world,
      top,
      ...(idx >= 0 ? { mine: { rank: idx + 1, mt: Math.round(named[idx].e.mt * 1000) / 1000 } } : {}),
      total: Math.round(total * 1000) / 1000,
    };
  }

  /** A city's completed years for the City history dialog: [the year's end, funds then, the year's net]. */
  private cityYears(p: PlayerRecord, since = -Infinity): [number, number, number][] {
    const years = (this.history?.years(p.id) ?? []).filter((y) => y.year + 1 >= since);
    const net = (y: Partial<Record<MoneyLine, number>>): number =>
      INCOME_LINES.reduce((s, k) => s + (y[k] ?? 0), 0) - EXPENSE_LINES.reduce((s, k) => s + (y[k] ?? 0), 0);
    return years.map((y) => [y.year + 1, y.funds, net(y)]);
  }

  private welcomeMsg(p: PlayerRecord): ServerMsg {
    return {
      t: 'welcome',
      player: { ...this.players.publicOf(p), token: p.token },
      stats: p.stats,
      world: { w: this.world.W, h: this.world.H, chunk: CHUNK, ...(this.worldId !== 'earth' ? { id: this.worldId } : {}) },
      worlds: this.worlds,
      claims: this.players.allClaims(),
      online: this.onlineCount(),
      time: { ...this.players.time },
      releaseIdleCities: settings.releaseIdleCities,
      ...(DISASTER_TRIGGER ? { testDisasters: true } : {}),
      ...(config.routeCheck ? { routeCheck: true } : {}),
      bodiesSeen: p.bodiesSeen ?? [],
    };
  }

  private onSub(client: Client, chunks: [number, number][]): void {
    const world = this.world;
    const next = new Set<ChunkIndex>();
    for (const [cx, cy] of chunks) {
      if (next.size >= MAX_SUBSCRIBED_CHUNKS) break;
      next.add(world.ci(clamp(Math.floor(cx), 0, world.CX - 1), clamp(Math.floor(cy), 0, world.CY - 1)));
    }
    for (const ci of next) {
      if (client.subs.has(ci)) continue;
      const cx = ci % world.CX,
        cy = Math.floor(ci / world.CX);
      if (client.ws.readyState === WebSocket.OPEN) client.ws.send(encodeChunk(cx, cy, world.chunkView(cx, cy), world.chunkTerrain(cx, cy)));
    }
    client.subs = next;
  }

  /** The welcome for a visitor: this world's size, the Earth's date, no mayor; an Earth mayor is themselves, with their
   *  city's stats, and on the Moon the bases' plots (their base's plot is theirs). */
  private visitorWelcome(earthling: PlayerRecord | null = null): ServerMsg {
    return {
      t: 'welcome',
      player: earthling
        ? { id: earthling.id, name: earthling.name, color: earthling.color, cityName: earthling.cityName, token: '' }
        : { id: 'visitor', name: 'Visitor', color: '#ffffff', cityName: '', token: '' },
      stats: earthling ? earthling.stats : emptyStats(0),
      world: { w: this.world.W, h: this.world.H, chunk: CHUNK, id: this.worldId },
      worlds: this.worlds,
      visitor: true,
      claims: this.worldId === 'moon' && this.moonBases ? this.moonBases.claims() : [],
      online: this.onlineCount(),
      time: { ...(this.earth ?? this).players.time },
      releaseIdleCities: settings.releaseIdleCities,
    };
  }

  private onClaim(client: Client, p: PlayerRecord, cx: number, cy: number): void {
    const r = this.players.claim(p, cx, cy);
    if (!r.ok) {
      this.toast(client, r.msg, 'error');
      return;
    }
    this.broadcast({ t: 'claim', claim: this.players.claimInfo(cx, cy, p) });
    const took = r.inherited > 0 ? `, with the ${r.inherited === 1 ? 'building' : `${r.inherited} zones and buildings`} already standing there` : '';
    this.toast(
      client,
      r.cost > 0 ? `Claimed chunk ${cx},${cy} for $${r.cost}${took}` : `Welcome, Mayor! You founded your city at chunk ${cx},${cy}${took}`,
      'success',
    );
    // a new city: news for everyone else playing, a click away
    if (p.chunks.length === 1)
      this.deliverToast({
        playerId: '*',
        except: p.id,
        kind: 'info',
        msg: `🏙 A new city: ${p.cityName || `${p.name}'s city`}, founded by ${p.name}`,
        at: { x: cx * CHUNK + CHUNK / 2, y: cy * CHUNK + CHUNK / 2 },
      });
    this.sendStatsIfChanged(client);
    log(`${p.name} claimed ${cx},${cy} (cost ${r.cost}${r.inherited ? `, ${r.inherited} zones/buildings inherited` : ''})`);
  }

  // ---------------------------------------------------------------------------
  // Moon bases (moonbases.ts): the Earth's page asks and launches, the Moon's also builds
  // ---------------------------------------------------------------------------

  /** The Moon bases, shared by the Earth's Net and the Moon's (index.ts). */
  moonBases: MoonBases | null = null;

  private moonBasesMsg(): ServerMsg {
    const { bases } = this.moonBases!.list();
    const splashdowns = this.moonBases!.splashes.current(this.moonBases!.now());
    return { t: 'moonBases', bases, flights: this.moonBases!.flights.list(), splashdowns, now: Date.now() };
  }
  /** The bases' list, asked for (the Moon stats): at most every MOON_BASES_MS a socket. */
  private sendMoonBases(client: Client): void {
    const now = Date.now();
    if (!this.moonBases || now - (client.moonBasesAt ?? 0) < MOON_BASES_MS) return;
    client.moonBasesAt = now;
    this.send(client, this.moonBasesMsg());
  }
  private myMoonBaseMsg(p: PlayerRecord): ServerMsg {
    const mb = this.moonBases!;
    const l = mb.launches;
    const cantLaunch = mb.cantLaunch(p);
    const base = mb.mine(p);
    const space: SpaceProgram | null = l
      ? {
          done: l.doneBy(p.id),
          cant: Object.fromEntries(MISSION_KINDS.map((k) => [k, k === 'lander' ? cantLaunch : l.cantLaunch(p, k)])) as SpaceProgram['cant'],
          // (once the mission before it is done)
          research: Object.fromEntries(
            MISSION_KINDS.flatMap((k) => {
              const m = MISSIONS[k];
              const tech = !m.needs || l.hasDone(p.id, m.needs) ? l.waitsFor(k) : null;
              return tech ? [[k, tech]] : [];
            }),
          ),
          failChance: l.failChance(p.id),
        }
      : null;
    return { t: 'myMoonBase', base, cantLaunch, space, now: Date.now() };
  }
  /** The bases changed: everyone on this world hears (and on the Moon, the plots). */
  moonBasesChanged(): void {
    if (!this.moonBases) return;
    this.broadcastAll(this.moonBasesMsg());
    if (this.worldId === 'moon') this.broadcastAll({ t: 'claims', claims: this.moonBases.claims() });
  }
  /** Mayor `id`'s own base changed: their sockets on this world hear. */
  moonBaseChangedFor(id: string): void {
    for (const c of this.clients) {
      const p = c.player ?? c.earthling;
      if (p?.id === id) this.send(c, this.myMoonBaseMsg(p));
    }
  }
  /** News of the bases for the Earth's mayors, wherever they are (one mayor's is kept in their inbox, by the Earth's). */
  moonToast(t: SimToast): void {
    const owner = t.playerId !== '*' && this.worldId === 'earth' ? this.players.players.get(t.playerId) : undefined;
    if (owner) this.keep(owner, t);
    for (const c of this.clients) {
      const p = c.player ?? c.earthling;
      if (!p) continue;
      // (`at`: a tile on the Earth, to fly to from its page)
      if (t.playerId === '*' ? p.id !== t.except : p.id === t.playerId) this.toast(c, t.msg, t.kind, this.worldId === 'earth' ? t.at : undefined, t.big);
    }
  }

  private onMoonMessage(client: Client, p: PlayerRecord, msg: ClientMsg): void {
    const mb = this.moonBases!;
    if (msg.t === 'moonBase') this.send(client, this.myMoonBaseMsg(p));
    else if (msg.t === 'launch') {
      const kind = msg.kind ?? 'lander';
      const why = kind === 'lander' ? mb.launch(p, msg.manifest, msg.crew ?? 0) : mb.launches ? mb.launches.launch(p, kind) : 'No launches on this server';
      if (why) {
        this.toast(client, why, 'error');
        this.send(client, this.myMoonBaseMsg(p));
      } else {
        this.toast(client, kind === 'lander' ? '🚀 Liftoff! Your lander is on its way to the Moon.' : `🚀 Liftoff! ${launchNews[kind]}`, 'success');
        this.sendStatsIfChanged(client);
      }
    } else if (msg.t === 'moonSite' && this.worldId === 'moon') {
      // (the touchdown's own toasts say it landed)
      const why = mb.landHere(p, msg.cx, msg.cy);
      if (why) this.toast(client, why, 'error');
    } else if (msg.t === 'moonSwitch' && this.worldId === 'moon') {
      const why = msg.holds !== undefined ? mb.setTank(p, msg.x, msg.y, msg.holds) : mb.setSwitch(p, msg.x, msg.y, msg.on, msg.night, msg.workers, msg.mode);
      if (why) this.toast(client, why, 'error'); // (as a refused landing or flight home)
    } else if (msg.t === 'moonSendHome' && this.worldId === 'moon') {
      const why = mb.sendHome(p, msg.crew, msg.x !== undefined && msg.y !== undefined ? { x: msg.x, y: msg.y } : undefined);
      this.toast(client, why ?? `🚀 A lander lifted off for the Earth${msg.crew ? ` with ${msg.crew} crew` : ''}.`, why ? 'error' : 'success');
    } else if (msg.t === 'build' && this.worldId === 'moon') {
      const r = mb.build(p, msg.tool, msg.x, msg.y);
      if (!r.ok) {
        this.toast(client, r.msg, r.kind);
        if (msg.seq !== undefined) this.refuseBuild(client, msg.seq);
        return;
      }
      if (r.msg) this.toast(client, r.msg, 'info', { x: msg.x, y: msg.y });
      if (msg.seq !== undefined) client.acks.push({ seq: msg.seq, ok: true });
      this.scheduleFlush();
    }
  }

  private onBuild(client: Client, p: PlayerRecord, tool: ToolId, x: number, y: number, seq?: number, opts: BuildOpts = {}): void {
    // Token-bucket rate limit per socket.
    const now = Date.now();
    client.buildTokens = Math.min(BUILD_BURST, client.buildTokens + ((now - client.lastRefill) / 1000) * BUILD_RATE_PER_SEC);
    client.lastRefill = now;
    if (client.buildTokens < 1) {
      // Say so (at most every 2 s) instead of silently dropping the build.
      if (now - client.droppedAt > 2000) {
        client.droppedAt = now;
        this.toast(client, 'Building too fast; some tiles were skipped', 'info');
      }
      if (seq !== undefined) this.refuseBuild(client, seq);
      return;
    }
    client.buildTokens -= 1;

    const r = applyBuild(this.buildCtx, p, tool, x, y, opts);
    if (!r.ok) {
      this.toast(client, r.msg, r.kind);
      if (seq !== undefined) this.refuseBuild(client, seq);
      return;
    }
    if (r.msg) this.toast(client, r.msg, 'info', { x, y });
    this.sendStatsIfChanged(client);
    // acknowledged after the tiles flush that carries the change, so the client has the real tiles by then
    if (seq !== undefined) client.acks.push({ seq, ok: true });
    this.scheduleFlush();
  }

  /** Not-ok ack: at once, unless an earlier build's ack is still waiting for the tile flush (then after it). */
  private refuseBuild(client: Client, seq: number): void {
    if (client.acks.length) client.acks.push({ seq, ok: false });
    else this.send(client, { t: 'built', seq, ok: false });
  }

  // ---------------------------------------------------------------------------
  // Periodic work driven by index.ts
  // ---------------------------------------------------------------------------

  /**
   * Flush tile changes as soon as the current batch of incoming messages has been handled, so a build
   * shows up within one round-trip instead of waiting for the next periodic flush (TILE_FLUSH_MS).
   */
  private flushScheduled = false;
  private scheduleFlush(): void {
    if (this.flushScheduled) return;
    this.flushScheduled = true;
    setImmediate(() => {
      this.flushScheduled = false;
      this.flushTiles();
    });
  }

  /** Send these chunks whole again to every socket watching them (the season froze or thawed their water). */
  resendChunks(chunks: Set<ChunkIndex>): void {
    for (const c of this.clients) {
      if (!c.player || c.ws.readyState !== WebSocket.OPEN) continue;
      for (const ci of c.subs) {
        if (!chunks.has(ci)) continue;
        const { cx, cy } = this.world.coords(ci);
        c.ws.send(encodeChunk(cx, cy, this.world.chunkView(cx, cy), this.world.chunkTerrain(cx, cy)));
      }
    }
  }

  /** Send this world's pending tile updates to each socket on it (players and visitors), filtered to its subscribed
   *  chunks, then its pending build acks. Only this world's Net empties its queue. */
  flushTiles(): void {
    const pending = this.world.pending;
    for (const c of this.clients) {
      if (pending.size > 0 && (c.player || c.visitor) && c.subs.size > 0 && c.ws.readyState === WebSocket.OPEN) {
        const u: number[] = [];
        for (const [ci, arr] of pending) {
          if (!c.subs.has(ci)) continue;
          for (let i = 0; i < arr.length; i++) u.push(arr[i]);
        }
        if (u.length > 0) c.ws.send(JSON.stringify({ t: 'tiles', u } satisfies ServerMsg));
      }
      if (c.acks.length) {
        for (const a of c.acks) this.send(c, { t: 'built', seq: a.seq, ok: a.ok });
        c.acks.length = 0;
      }
    }
    pending.clear();
  }

  /** New clients get a banner; old clients (no version in hello) only understand toasts. */
  private sendAnnouncement(c: Client, a: Announcement | null): void {
    if (c.clientVersion) {
      this.send(c, a ? { t: 'announce', ...a } : { t: 'announceClear' });
      return;
    }
    if (a) this.toast(c, `📣 ${a.msg}`, a.level === 'warn' ? 'error' : 'info');
  }

  /** last airports list sent to clients (JSON), so we only broadcast when it changes */
  private airportsJson = '[]';
  private airportsMsg(): ServerMsg {
    return { t: 'airports', airports: this.sim.airports, now: Date.now() };
  }
  /** Santa's stops (the tops of the Christmas trees) in December once there are enough of them, else none */
  /** Santa's stops: one Christmas tree per city (its northernmost, then westernmost; a tree on unclaimed land counts
   *  as a city of its own), in his season (December 20-31 anywhere on Earth; a test server's SEASON_MONTH=12: all
   *  December), once SANTA_MIN_TREES cities have one. */
  private santaTrees(): SantaTree[] {
    if (config.seasonMonth !== null ? config.seasonMonth !== 12 : !inSantaSeason(Date.now())) return [];
    const byCity = new Map<string, SantaTree>();
    const trees = this.world.buildings
      .list()
      .filter((b) => b.kind === 'christmastree')
      .sort((a, b) => a.y - b.y || a.x - b.x);
    for (const b of trees) {
      const c = chunkOf(b.x, b.y);
      const city = this.players.ownerOf(c.cx, c.cy)?.id ?? `plot ${c.cx},${c.cy}`;
      if (!byCity.has(city)) byCity.set(city, { x: b.x + 1, y: b.y });
    }
    return byCity.size >= SANTA_MIN_TREES ? [...byCity.values()] : [];
  }
  private santaJson = '[]';
  private santaMsg(): ServerMsg {
    return { t: 'santa', trees: this.santaTrees(), now: Date.now() };
  }
  private shippingVersion = -1;
  private shippingMsg(): ServerMsg {
    return { t: 'shipping', ports: this.sim.shipping.ports, routes: this.sim.shipping.routes, now: Date.now() };
  }

  /** The world's research for every client: the pool, the rate, and the mayors who contributed most. */
  private scienceMsg(): ServerMsg {
    const top = [...this.players.players.values()]
      .filter((q) => (q.science ?? 0) > 0 && !q.monument) // a monument takes no part in research
      .sort((a, b) => (b.science ?? 0) - (a.science ?? 0))
      .slice(0, SCIENCE_TOP)
      .map((q) => ({ id: q.id, name: q.name, cityName: q.cityName ?? '', science: Math.round(q.science ?? 0) }));
    return {
      t: 'science',
      pool: Math.round(this.players.science),
      perHour: Math.round(this.sim.sciencePerHour),
      universities: this.sim.scienceUniversities,
      top,
    };
  }
  private scienceTicks = 0;

  /** Set the research funding of the university covering (x, y), if it is this mayor's. */
  private onFund(client: Client, p: PlayerRecord, x: number, y: number, funding: number): void {
    const b = inWorld(x, y, this.world.W, this.world.H) ? this.world.buildings.at(x, y) : undefined;
    if (!b || b.kind !== 'university') return;
    const c = chunkOf(b.x + 1, b.y + 1);
    if (!this.players.ownsChunk(p, c.cx, c.cy)) return this.toast(client, "That isn't your university", 'error');
    if (!FUNDING_LEVELS.includes(funding)) return;
    b.funding = funding === 1 ? undefined : funding;
    this.world.buildings.dirty = true;
    this.send(client, { t: 'query', info: { ...queryTile(this.buildCtx, x, y), elev: this.sim.elevation.at(x, y) } });
  }

  /** Is mayor p told of technology `tech`'s breakthrough? Space stays a secret: Space missions and the techs after it
   *  only to the mayors of cities that have discovered the Moon (which unlocks the spaceport) or have a spaceport. */
  private toldOf(p: PlayerRecord, tech: TechDef): boolean {
    return !isSpaceTech(tech) || !!p.discovered?.includes('discover_moon') || (p.stats.built?.spaceport ?? 0) > 0;
  }

  afterTick(result: TickResult): void {
    const online = this.onlineCount();
    this.broadcast({ t: 'time', time: result.time, online });
    // (a visitor's date is the Earth's: one game, whichever world they look at)
    for (const c of this.clients) if (c.visitor) this.send(c, { t: 'time', time: (this.earth ?? this).players.time, online });
    // research: every half minute (6 ticks), and at once with the news of a breakthrough
    // ... and a push notification to everyone signed up for them, playing or not
    // (space techs only to the mayors in on space: toldOf)
    for (const tech of result.breakthroughs)
      void this.notify?.sendNotice(
        {
          title: breakthroughTitle(tech),
          body: breakthroughNews(tech),
          url: '/',
          tag: `research-${tech.id}`,
        },
        'research',
        isSpaceTech(tech)
          ? (id) => {
              const p = id ? this.players.players.get(id) : undefined;
              return !!p && this.toldOf(p, tech);
            }
          : undefined,
      );
    if (result.breakthroughs.length) {
      // news for every city (it unlocks buildings there): in each mayor's inbox, away or not
      for (const p of this.players.players.values())
        if (p.chunks.length > 0 && !p.monument)
          for (const tech of result.breakthroughs) if (this.toldOf(p, tech)) this.keep(p, { msg: breakthroughText(tech), kind: 'success', big: true });
      const seen = researchedTechs(this.players.science).length;
      for (const c of this.clients) {
        if (!c.player) continue;
        for (const tech of result.breakthroughs)
          if (this.toldOf(c.player, tech)) this.send(c, { t: 'toast', kind: 'success', big: true, msg: breakthroughText(tech) });
        c.player.techsSeen = seen;
      }
      this.players.dirty = true;
    }
    if (result.breakthroughs.length || ++this.scienceTicks >= 6) {
      this.scienceTicks = 0;
      this.broadcastMayors(this.scienceMsg());
    }
    if (result.disasters) this.broadcast({ t: 'disasters', list: result.disasters });
    const aj = JSON.stringify(this.sim.airports);
    if (aj !== this.airportsJson) {
      this.airportsJson = aj;
      this.broadcast(this.airportsMsg());
    }
    const sm = this.santaMsg(),
      sj = JSON.stringify((sm as { trees: SantaTree[] }).trees);
    if (sj !== this.santaJson) {
      this.santaJson = sj;
      this.broadcast(sm);
    }
    if (this.sim.shipping.version !== this.shippingVersion) {
      this.shippingVersion = this.sim.shipping.version;
      this.broadcast(this.shippingMsg());
    }
    for (const u of result.unclaimed) this.broadcast({ t: 'unclaim', cx: u.cx, cy: u.cy });
    if (result.claimsChanged.length > 0) this.broadcast({ t: 'claims', claims: result.claimsChanged });
    for (const [c] of this.mayorSockets()) this.sendStatsIfChanged(c);
    for (const t of result.toasts) this.deliverToast(t);
    // Leaderboard: recompute every N ticks (or when a city was released); push to everyone (with their own rank) only when the top list changed.
    if (result.unclaimed.length > 0 || this.sim.tickCount % LEADERBOARD_PUSH_TICKS === 0) this.pushLeaderboard();
    this.flushTiles();
  }
}

function statOrNull(file: string): fs.Stats | null {
  try {
    return fs.statSync(file);
  } catch {
    return null;
  }
}

// ---------------------------------------------------------------------------
// Strict parsing of client messages: anything malformed is dropped.
// ---------------------------------------------------------------------------
const isNum = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const isInt = (v: unknown): v is number => Number.isInteger(v);

/** A graph's range from a client message: game years back, or nothing (all of it). */
const range = (r: unknown): { range?: number } => (typeof r === 'number' && r > 0 && r <= 1e5 ? { range: r } : {});

function parseClientMsg(raw: unknown): ClientMsg | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const m = raw as Record<string, unknown>;
  switch (m.t) {
    case 'hello': {
      const out: ClientMsg = { t: 'hello' };
      if (typeof m.id === 'string') out.id = m.id;
      if (typeof m.token === 'string') out.token = m.token;
      if (typeof m.name === 'string') out.name = m.name;
      if (typeof m.v === 'string') out.v = m.v.slice(0, 64);
      if (isWorldId(m.world)) out.world = m.world;
      const e = m.earth as { id?: unknown; token?: unknown } | null | undefined;
      if (e && typeof e === 'object' && typeof e.id === 'string' && typeof e.token === 'string') out.earth = { id: e.id, token: e.token };
      return out;
    }
    case 'sub': {
      if (!Array.isArray(m.chunks)) return null;
      const chunks: [number, number][] = [];
      for (const c of m.chunks as unknown[]) {
        if (Array.isArray(c) && c.length === 2 && isNum(c[0]) && isNum(c[1])) chunks.push([c[0], c[1]]);
      }
      return { t: 'sub', chunks };
    }
    case 'claim':
      return isInt(m.cx) && isInt(m.cy) ? { t: 'claim', cx: m.cx, cy: m.cy } : null;
    case 'findFree':
      return isNum(m.cx) && isNum(m.cy) ? { t: 'findFree', cx: m.cx, cy: m.cy } : null;
    case 'findRandom':
      return { t: 'findRandom' };
    case 'query':
      return isInt(m.x) && isInt(m.y) ? { t: 'query', x: m.x, y: m.y } : null;
    case 'fund':
      return isInt(m.x) && isInt(m.y) && isNum(m.funding) ? { t: 'fund', x: m.x, y: m.y, funding: m.funding } : null;
    case 'build':
      return typeof m.tool === 'string' && m.tool in TOOLS && isInt(m.x) && isInt(m.y)
        ? {
            t: 'build',
            tool: m.tool as ToolId,
            x: m.x,
            y: m.y,
            ...(isInt(m.seq) ? { seq: m.seq } : {}),
            ...(m.fill === true ? { fill: true } : {}),
            ...(isInt(m.variant) && m.variant >= 0 && m.variant < 64 ? { variant: m.variant } : {}),
          }
        : null;
    case 'rename':
      return typeof m.name === 'string' ? { t: 'rename', name: m.name } : null;
    case 'renameCity':
      return typeof m.name === 'string' ? { t: 'renameCity', name: m.name } : null;
    case 'view': {
      if (!isNum(m.x) || !isNum(m.y) || !isNum(m.zoom)) return null;
      const out: ClientMsg = { t: 'view', x: m.x, y: m.y, zoom: m.zoom };
      if (isNum(m.cx) && isNum(m.cy)) {
        out.cx = m.cx;
        out.cy = m.cy;
      }
      return out;
    }
    case 'leaderboard':
      return { t: 'leaderboard' };
    case 'worldStats':
      return { t: 'worldStats', ...range(m.range) };
    case 'emissions':
      return { t: 'emissions', ...range(m.range) };
    case 'cityHistory':
      return {
        t: 'cityHistory',
        ...(typeof m.id === 'string' && m.id.length <= 64 ? { id: m.id } : {}),
        ...(m.list === true ? { list: true } : {}),
        ...range(m.range),
      };
    case 'lifeline':
      return { t: 'lifeline' };
    case 'monument':
      return { t: 'monument' };
    case 'abandon':
      return { t: 'abandon' };
    case 'moonBase':
      return { t: 'moonBase' };
    case 'moonBases':
      return { t: 'moonBases' };
    case 'launch': {
      // the mission, and a lander's manifest counts, checked in full by the Moon bases (lunar.ts checkManifest)
      const kind = m.kind === undefined ? 'lander' : isMissionKind(m.kind) ? m.kind : null;
      if (kind === null) return null;
      if (kind !== 'lander') return { t: 'launch', kind };
      if (typeof m.manifest !== 'object' || m.manifest === null || Array.isArray(m.manifest)) return null;
      const manifest: Record<string, number> = {};
      for (const [k, v] of Object.entries(m.manifest as Record<string, unknown>).slice(0, 16)) if (isInt(v)) manifest[k] = v;
      return { t: 'launch', kind, manifest: manifest as Manifest, crew: isInt(m.crew) ? m.crew : 0 };
    }
    case 'moonSite':
      return isInt(m.cx) && isInt(m.cy) ? { t: 'moonSite', cx: m.cx, cy: m.cy } : null;
    case 'moonSwitch':
      return isInt(m.x) && isInt(m.y)
        ? {
            t: 'moonSwitch',
            x: m.x,
            y: m.y,
            ...(typeof m.on === 'boolean' ? { on: m.on } : {}),
            ...(typeof m.night === 'boolean' ? { night: m.night } : {}),
            ...(isInt(m.workers) ? { workers: m.workers } : {}),
            ...(isFuelCellMode(m.mode) ? { mode: m.mode } : {}),
            ...(isTankHolds(m.holds) ? { holds: m.holds } : {}),
          }
        : null;
    case 'moonSendHome':
      if (!isInt(m.crew)) return null;
      return isInt(m.x) && isInt(m.y) ? { t: 'moonSendHome', crew: m.crew, x: m.x, y: m.y } : { t: 'moonSendHome', crew: m.crew };
    case 'bodiesSeen':
      return Array.isArray(m.ids) ? { t: 'bodiesSeen', ids: m.ids.filter((x): x is string => typeof x === 'string').slice(0, 64) } : null;
    case 'testDisaster':
      return isInt(m.kind) ? { t: 'testDisaster', kind: m.kind, ...(isInt(m.cx) && isInt(m.cy) ? { cx: m.cx, cy: m.cy } : {}) } : null;
    case 'inboxSeen':
      return isNum(m.time) ? { t: 'inboxSeen', time: m.time } : null;
    case 'ping':
      return { t: 'ping' };
    default:
      return null;
  }
}

/** The liftoff line for each mission but the landers. */
const launchNews: Record<Exclude<MissionKind, 'lander'>, string> = {
  probe: 'Your probe is on its way to orbit.',
  weather: 'Your weather satellite is on its way to polar orbit.',
  comms: 'Your communications satellite is on its way to its orbit.',
  crewed: 'Your astronauts are on their way to orbit.',
  mars: 'Your probe is on its way to Mars.',
};
