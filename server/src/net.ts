// WebSocket + HTTP server: protocol handling (shared/protocol.ts), subscriptions, tile update
// batching, leaderboard pushes, static client hosting and /health. A socket has its mayor and the world it watches;
// who hears what, and what a message may do from where: docs/one-simulation.md.
//
// Dev hooks (only when the server runs with DEV_HOOKS=1, see index.ts): the non-protocol socket
// message {t:'devIgnite', x, y} ignites tile (x,y) as a random outbreak would (whole building ->
// rubble + one fire tile); {t:'devFunds', amount} adds money; and so on (onDevMessage). Two work before
// 'hello' too, for the tests: {t:'devReset'} puts the server back as it was when it booted on an empty save,
// keeping the loaded world (answered {t:'devReset', ok, ms}), {t:'devConfig', ...settings} changes the
// settings in config.ts (answered {t:'devConfig', ok, config} or {ok: false, error}), and {t:'devWeather', ...}
// sets the weather everywhere (wind and solar output, snowy roads, floods; answered {t:'devWeather', ok});
// {t:'devScience', amount} adds to the research pool, {t:'devMoon', hours} runs the Moon's clock ahead, {t:'devMoonCargo', cargo} puts cargo on my Moon base, {t:'devSpace', done} marks missions flown, {t:'devHe3', kg} sets my city's helium 3, {t:'devFlare', aim, half, ago} fires a solar flare, {t:'devTrip', city} trips a city's power grid. Any other time these messages are silently dropped like any
// unknown message.

import type { VenusMissions } from './venusmissions.ts';
import type { MarsRovers } from './marsrovers.ts';
import { MarsFeed } from './marsfeed.ts';
import type { LandingsChange } from './venuslandings.ts';
import { settings } from './settings.ts';
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import { WebSocketServer, WebSocket, type RawData } from 'ws';
import {
  FARM_PLAN_MAX,
  FARM_VIEWS,
  isCropId,
  isAnimalId,
  isFarmPlaced,
  isFarmStep,
  type FarmView,
  cleanManifest,
  MARS_BASE,
  levelById,
  isWorldId,
  type MarsMapState,
  type MyMarsRover,
  MAX_TEXT,
  type SandboxMap,
  type WorldId,
  WORLD_IDS,
  SCIENCE_TOP,
  SOLAR_NIGHT,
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
  isDisaster,
  hazardBit,
  type ClaimInfo,
  type ClientMsg,
  type CityEnergy,
  BUDGET_YEARS_SENT,
  type Place,
  type ServerMsg,
  type InboxItem,
  type ToolId,
  type OnlineMayor,
  type Presence,
  type SantaTree,
  type NewYearCity,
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
  isAnyTankHolds,
  isScrapInto,
  LANDER_STEEL,
  type ScrapInto,
  isStoreHolds,
  isTankHolds,
  isStormSwitch,
  type MissionKind,
  type SpaceProgram,
  MISSION_KINDS,
  MISSIONS,
  isSpaceTech,
  GOODS,
  type DiscoveryDef,
  isMissionKind,
  isVenusAsk,
  type VenusRecord,
  isPlanetKind,
  planetOf,
  bodyInText,
  BODY,
  copy,
  venusGroundAt,
  CARGO_IDS,
  GOOD_IDS,
  addGood,
  isMarketGood,
  type GoodsStock,
  TRAINING_MILESTONE,
  topLevel,
  YARD_RATES,
  type ToastOpen,
  type YardInfo,
  newsPlace,
  baseWorldOf,
} from '@globalcity/shared';
import { cityRates } from './history.ts';
import { WorldStatsCounter } from './worldstats.ts';
import type { ChunkIndex } from './world.ts';
import type { Game } from './game.ts';
import type { WorldMap } from './worldmap.ts';
import { NewYear } from './newyear.ts';
import {
  type Players,
  NAMES_LOCKED_MSG,
  sanitizeName,
  sanitizeCityName,
  refreshMilestoneStats,
  refreshLifeline,
  earn,
  emptyStats,
  unlockedOf,
  type PlayerRecord,
} from './players.ts';
import { milestoneNews, type Sim, type TickResult, type SimToast } from './sim.ts';
import { applyBuild, applyFreeBuild, countCustom, queryTile, type BuildCtx } from './tools.ts';
import { boardOf, changePrograms, keepSandbox, programsOf, ranksOf, solveLevel, yardOf } from './roveryard.ts';
import { Leaderboard } from './leaderboard.ts';
import type { MoonBases } from './moonbases.ts';
import type { MarsBases } from './marsbase.ts';
import { flightNews } from './spaceflights.ts';
import { log, warn } from './util.ts';
import {
  Admin,
  type Announcement,
  type GrantResult,
  type MonsterResult,
  type ResetCityResult,
  type ScienceResult,
  type SinkholeResult,
  type AdminBuildResult,
  type TellResult,
  type Who,
  type AsteroidResult,
} from './admin.ts';
import type { Notify } from './notify.ts';
import { addToInbox, trimInbox } from './inbox.ts';
import type { Weather } from './weather.ts';
import { config, updateConfig } from './config.ts';
import type { FarmHooks } from './farms.ts';
import { TokenBucket } from './ratelimit.ts';
import { SkinSheets } from './skins.ts';
import { countSent } from './sentbytes.ts';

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
/** Messages about Venus (a spot, a record, a landing) a socket may send: a few at once, then so many a second. */
const VENUS_BURST = 20;
const VENUS_PER_SEC = 5;
/** Points a city's history series are bucketed to (cityHistory), and the world's CO2 (emissions). */
const CITY_HISTORY_POINTS = 500;
const WORLD_CO2_POINTS = 240;
/** a socket's asks for the Moon bases' list (the Moon stats, which also hear every change): at most one this often */
const MOON_BASES_MS = 2_000;
/** A page asks for the whole Mars map again at most this often (marsRovers). */
const MARS_ASK_MS = 5_000;
/** a socket's asks for every city's rover on Mars (the Mars stats): at most one this often */
const MARS_STATS_MS = 2_000;

/** The address a socket comes from: Cloudflare's header when cloudflared (on this machine) passes it on, else the peer. */
function clientAddr(req: http.IncomingMessage): string {
  const peer = req.socket.remoteAddress ?? '';
  const cf = req.headers['cf-connecting-ip'];
  const local = peer === '127.0.0.1' || peer === '::1' || peer === '::ffff:127.0.0.1';
  return local && typeof cf === 'string' && cf ? cf.slice(0, 64) : peer;
}

const YARD_MSGS = [
  'roverYard',
  'roverSolve',
  'roverBoard',
  'roverRanks',
  'roverSandbox',
  'roverPrograms',
  'roverProgramSave',
  'roverProgramRename',
  'roverProgramDelete',
] as const;
/** The rover test yard's messages (roveryard.ts): all the rover levels' own page may send but ping. */
type YardMsg = Extract<ClientMsg, { t: (typeof YARD_MSGS)[number] }>;
/** What a mayor is told of a lander scrapped `into` that, where it can become any of `choices` (baseworld.ts scrap). */
export function scrappedText(choices: readonly ScrapInto[], into: ScrapInto = 'tank'): string {
  const { moonMessage: M } = copy.replies,
    T = copy.moonPanel.scrap.into;
  return choices.length === 1 ? M.landerScrapped : M.landerScrappedInto(into === 'steel' ? T.steel(GOODS.steel.fmt(LANDER_STEEL)) : T[into]);
}
const isYardMsg = (m: ClientMsg): m is YardMsg => (YARD_MSGS as readonly string[]).includes(m.t);

/** a farmer lays out fields as fast as they can drag, no faster */
const FARM_RATE = { burst: 20, perSec: 5 };
/** resume codes asked for, renewed or tried (each looks through every mayor, or saves) */
const RESUME_RATE = { burst: 6, perSec: 0.2 };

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
  /** what it does on its farm, and offers for one (FARM_RATE) */
  farmActs: TokenBucket;
  /** its resume codes asked for and tried (RESUME_RATE) */
  resumeTries: TokenBucket;
  /** what its farm's map shows (its farmDay's `view`) */
  farmView: FarmView;
  /** questions about Venus (VENUS_BURST) */
  venusAsks: TokenBucket;
  /** rover test yard solutions (YARD_RATES) */
  yardTries: TokenBucket;
  /** rover test yard leaderboards asked for (YARD_RATES) */
  boardAsks: TokenBucket;
  /** the sandbox's map and stored programs (YARD_RATES) */
  yardKeeps: TokenBucket;
  /** the rover levels' own page (a yard hello): in yardPages, not clients, so none of the game's news reaches it */
  yardPage?: true;
  /** its mayor; null: an onlooker, who can only look (a hello to another world without a mayor's id and token) */
  player: PlayerRecord | null;
  /** the world it watches: whose map (tiles, claims, presence, ...) it gets; null until its hello */
  world: WorldId | null;
  /** the chunks it watches there */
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
  /** last camera/cursor report from this socket, on the world it watches */
  view: View | null;
  /** last presence frame sent was empty (so an empty one is not repeated) */
  presenceEmpty: boolean;
  /** when it last asked for the Moon bases (sendMoonBases) */
  moonBasesAt?: number;
  /** the Mars map it was last sent, while it watches Mars: what changes is sent from there (marsdelta.ts) */
  marsMap?: MarsMapState;
  /** its mayor's rover as it was last sent, and that version */
  marsMine?: { v: number; mine: MyMarsRover };
  /** when it last asked for the whole Mars map */
  marsAskedAt?: number;
  /** when it last asked for every city's rover on Mars (sendMarsStats) */
  marsStatsAt?: number;
  /** the base machine this socket's Mars panel watches (marsbase.ts) */
  marsMachine?: string;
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
    farmActs: new TokenBucket(FARM_RATE.burst, FARM_RATE.perSec),
    resumeTries: new TokenBucket(RESUME_RATE.burst, RESUME_RATE.perSec),
    farmView: 'farm',
    venusAsks: new TokenBucket(VENUS_BURST, VENUS_PER_SEC),
    yardTries: new TokenBucket(YARD_RATES.solve.burst, YARD_RATES.solve.perSec),
    boardAsks: new TokenBucket(YARD_RATES.board.burst, YARD_RATES.board.perSec),
    yardKeeps: new TokenBucket(YARD_RATES.keep.burst, YARD_RATES.keep.perSec),
    player: null,
    world: null,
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
    marsMap: undefined,
    marsMine: undefined,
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
  '.jpg': 'image/jpeg',
  '.jpeg': 'image/jpeg',
  '.webp': 'image/webp',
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
  /** save directory (the admin token lives there) */
  dataDir?: string;
  /** world reset time and notification sign-ups (/api/world-reset, /api/notify) */
  notify?: Notify;
  /** real weather (/api/weather) */
  weather?: Weather;
}

/** The news of a research breakthrough: one text everywhere (the toast, a mayor who was away, the inbox), and the
 *  push notification is the same in two parts (breakthroughTitle, breakthroughNews). */
/** The New Year's news names this many cities, the biggest; the rest it counts. */
const NEW_YEAR_NAMES = 6;
function breakthroughText(tech: TechDef): string {
  return `${breakthroughTitle(tech)}! ${breakthroughNews(tech)}`;
}
const breakthroughTitle = (tech: TechDef): string => copy.replies.breakthroughTitle.newResearch(tech.name);
/** What a breakthrough opens, in a sentence: "Every city can now build a wind turbine." */
function breakthroughNews(tech: TechDef): string {
  if (tech.news) return tech.news;
  if (!tech.tools.length) return copy.replies.breakthroughNews.nowOpenEveryCity(techUnlocks(tech));
  const tool = tech.tools[0];
  const thing = withArticle(TOOLS[tool].name.toLowerCase());
  return isMilestoneTool(tool)
    ? copy.replies.breakthroughNews.citiesPeopleOrMoreCan(MILESTONE_BUILDINGS[tool].pop, thing)
    : copy.replies.breakthroughNews.everyCityCanNowBuild(thing);
}
/** "a wind turbine", "an offshore wind farm" */
const withArticle = (name: string): string => `${/^[aeiou]/i.test(name) ? 'an' : 'a'} ${name}`;

/** test servers: players may start disasters from the client's test dialog (see index.ts) */
const DISASTER_TRIGGER = process.env.DISASTER_TRIGGER === '1';

export class Net {
  private readonly clients = new Set<Client>();
  /** the rover levels' own pages (/rover) of mayors, from their yard hello: the yard's messages only */
  private readonly yardPages = new Set<Client>();
  private httpServer: http.Server | null = null;
  private presenceTimer: NodeJS.Timeout | null = null;
  /** version, announcements, grants, settings */
  private readonly admin: Admin;
  private readonly notify: Notify | null;
  private readonly weather: Weather | null;
  private leaderboard: Leaderboard;
  private worldStats: WorldStatsCounter;
  private readonly devHooks: boolean;
  /** what the sockets are sent of Mars: the whole map, then what changed */
  private readonly marsFeed = new MarsFeed(
    (now) => this.mars!.map(now),
    (page, s) => {
      const c = page as Client;
      if (c.ws.readyState === WebSocket.OPEN) c.ws.send(s);
    },
  );
  /** the tiles in their looks (/skins/<look>.png), from the tile sheet the client has */
  private readonly skins: SkinSheets;

  constructor(
    private readonly game: Game,
    private readonly clientDist: string,
    private readonly repoRoot: string,
    opts: NetOptions = {},
  ) {
    this.devHooks = opts.devHooks ?? false;
    const tilesFile = ['client/public/assets/micropolis/tiles.png', 'client/dist/assets/micropolis/tiles.png']
      .map((f) => path.join(repoRoot, f))
      .find((f) => fs.existsSync(f));
    this.skins = new SkinSheets(tilesFile ?? '');
    for (const m of game.maps.values()) this.addMap(m);
    this.admin = new Admin(
      clientDist,
      opts.dataDir ?? path.join(repoRoot, 'data/save'),
      (v) => this.toAll({ t: 'version', version: v }),
      (a) => {
        for (const c of this.greeted()) this.sendAnnouncement(c, a);
      },
      (who, amount) => this.adminGrant(who, amount),
      opts.notify ?? null,
      () => this.players,
      // a setting changed: the clients show idle and abandoned cities only while releases are on, and the missions open
      () => {
        this.toAll({ t: 'settings', releaseIdleCities: settings.releaseIdleCities });
        if (this.moonBases) for (const c of this.greeted()) if (c.player) this.send(c, this.myMoonBaseMsg(c.player));
        this.venusChanged();
        for (const c of this.greeted()) if (c.player) this.send(c, this.myVenusMsg(c.player));
      },
      (who) => this.adminResetCity(who),
      (who, amount) => this.adminScience(who, amount),
      (who, msg) => this.adminTell(who, msg),
      (aim, half) => {
        const f = this.game.fireFlare(Date.now(), aim, half);
        return { ok: true, id: f.id, lon: f.lon, half: f.half, hits: f.hits };
      },
      (tool, x, y) => this.adminBuild(tool, x, y),
      (world, by) => this.game.strengthenStorm(world, by),
      (who, ms, need) => this.adminAsteroid(who, ms, need),
      (who) => this.adminSinkhole(who),
      (who) => this.adminMonster(who),
    );
    this.notify = opts.notify ?? null;
    this.weather = opts.weather ?? null;
    this.leaderboard = new Leaderboard(this.players, (id) => this.isOnline(id));
    this.worldStats = new WorldStatsCounter(this.earth.world, this.players, this.sim);
    if (this.devHooks) log('DEV_HOOKS enabled: devIgnite/devFunds/devTraffic/devPeak/devIdle/devRailLink/devPlace/devDisaster/devWeather/devScience accepted');
  }

  // (the game's, live: devReset replaces its players and simulation)
  private get players(): Players {
    return this.game.players;
  }
  private get sim(): Sim {
    return this.game.sim;
  }
  private get earth(): WorldMap {
    return this.game.earth;
  }
  private get moonBases(): MoonBases | null {
    return this.game.moonBases;
  }
  private get mars(): MarsRovers | null {
    return this.game.mars;
  }
  private get venus(): VenusMissions | null {
    return this.game.venus;
  }

  /** A world of the game: what is built there is told to those watching it. */
  addMap(m: WorldMap): void {
    m.world.buildings.onChange = (op, b) => this.toWatchers(m.id, { t: 'building', op, b });
  }

  /** For building and looking at the cities, on the Earth. */
  private get buildCtx(): BuildCtx {
    return {
      world: this.earth.world,
      players: this.players,
      railCitiesAt: (x, y) => this.sim.railCitiesAt(x, y),
      routeAt: (x, y) => this.sim.routeStatus(x, y),
      tripModeAt: (x, y) => this.sim.routeMode(x, y),
      trainAt: (x, y) => this.sim.routeByTrain(x, y),
      plantAt: (x, y) => this.sim.plantPower(x, y),
      growthAt: (x, y) => this.sim.zoneGrowth(x, y),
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
    // (compressed: a chunk of a city is ~16 KB as sent and ~2 KB deflated, which is what a phone feels; small messages
    // go as they are)
    const wss = new WebSocketServer({ server, path: '/ws', maxPayload: MAX_MESSAGE_BYTES, perMessageDeflate: { threshold: 1024 } });
    wss.on('connection', (ws, req) => this.accept(ws, String(req.headers['user-agent'] ?? '').slice(0, MAX_USER_AGENT), clientAddr(req)));
    this.httpServer = server;
    this.presenceTimer ??= setInterval(() => this.presenceTick(), PRESENCE_INTERVAL_MS);
    return new Promise((resolve, reject) => {
      server.once('error', reject);
      server.listen(port, host, () => {
        server.off('error', reject);
        resolve();
      });
    });
  }

  /** The game started over (a test's devReset of the server): the network layer's own state too, and every socket
   *  closed (their players are gone). */
  reset(): void {
    this.leaderboard = new Leaderboard(this.players, (id) => this.isOnline(id));
    this.worldStats = new WorldStatsCounter(this.earth.world, this.players, this.sim);
    this.admin.announcement = null;
    this.airportsJson = '[]';
    this.santaJson = '[]';
    this.newYear = new NewYear(Date.now());
    this.newYearJson = '[]';
    this.newYearCities = [];
    this.shippingVersion = -1;
    this.scienceTicks = 0;
    for (const c of [...this.clients, ...this.yardPages]) {
      c.player = null; // its close event must not touch the new players
      c.ws.close(4000, 'devReset');
    }
    this.clients.clear();
    this.yardPages.clear();
  }

  close(): void {
    if (this.presenceTimer) {
      clearInterval(this.presenceTimer);
      this.presenceTimer = null;
    }
    for (const t of this.ignitions) clearTimeout(t);
    this.ignitions.clear();
    for (const c of [...this.clients, ...this.yardPages]) c.ws.close(1001, 'server shutting down');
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

  /** Admin: an asteroid on its way to a city, there in `ms`, stopped by `need` rockets (none given: the usual). */
  private adminAsteroid(who: Who, ms?: number, need?: number): AsteroidResult {
    const p = this.adminPlayer(who);
    if (typeof p === 'string') return { ok: false, error: p };
    if (p.monument || !p.chunks.length) return { ok: false, error: `${p.name} has no city` };
    const { asteroids } = this.game;
    if (asteroids.coming(Date.now())) return { ok: false, error: `one is on its way to ${asteroids.now!.city} already` };
    if (!asteroids.find(p, Date.now(), ms, need)) return { ok: false, error: `nothing is built in ${p.cityName}` };
    const a = asteroids.now!;
    return { ok: true, city: a.city, x: a.x, y: a.y, hitsAt: new Date(a.hitsAt).toISOString(), need: a.need };
  }

  /** Admin cash grant (from the admin API): one player by id prefix (6+ chars) or exact mayor name. */
  private adminGrant(who: { id?: string; name?: string }, amount: number): GrantResult {
    const p = this.adminPlayer(who);
    if (typeof p === 'string') return { ok: false, error: p };
    earn(p, 'gifts', amount);
    this.players.dirty = true;
    const msg = copy.replies.adminGrant.yourCityReceivedFromGlobalcity(amount);
    this.keep(p, { msg, kind: 'success' });
    for (const c of this.socketsOf(p.id)) {
      this.toast(c, msg, 'success');
      this.sendStatsIfChanged(c);
    }
    return { ok: true, id: p.id, name: p.name, cityName: p.cityName, funds: p.funds };
  }

  /** Admin build: one click of a tool on the Earth, for whoever owns the plot, free. */
  private adminBuild(tool: string, x: number, y: number): AdminBuildResult {
    if (!Object.hasOwn(TOOLS, tool) || tool === 'query' || tool === 'bulldozer') return { ok: false, error: `not a build tool: ${tool}` };
    const c = chunkOf(x, y);
    const p = this.players.ownerOf(c.cx, c.cy);
    if (!p) return { ok: false, error: `nobody owns the plot at ${x},${y}` };
    if (p.monument) return { ok: false, error: 'that is a monument' };
    const r = applyFreeBuild(this.buildCtx, p, tool as ToolId, x, y);
    if (!r.ok) return { ok: false, error: r.msg };
    for (const s of this.socketsOf(p.id)) this.sendStatsIfChanged(s);
    this.scheduleFlush();
    return { ok: true, id: p.id, name: p.name, cityName: p.cityName, ...(r.msg ? { msg: r.msg } : {}) };
  }

  /** Admin: a sinkhole in one city now, whose mayor is online. */
  private adminSinkhole(who: Who): SinkholeResult {
    return this.adminStrike(who, Disaster.Sinkhole, 'no dense homes or shops there');
  }

  /** Admin: a monster loose in one city now, whose mayor is online. */
  private adminMonster(who: Who): MonsterResult {
    return this.adminStrike(who, Disaster.Monster, 'nothing there for it to walk over');
  }

  /** Admin: disaster `kind` in one city now, whose mayor is online; `none`: the answer when nothing there can be hit. */
  private adminStrike(who: Who, kind: Disaster, none: string): SinkholeResult | MonsterResult {
    const p = this.adminPlayer(who);
    if (typeof p === 'string') return { ok: false, error: p };
    if (p.monument) return { ok: false, error: 'that is a monument' };
    if (!this.isOnline(p.id)) return { ok: false, error: `${p.name} is offline` };
    const ds = this.sim.disasters;
    if (kind === Disaster.Monster && ds.active().some((d) => d.kind === kind && d.ownerId === p.id)) return { ok: false, error: 'there is one there already' };
    if (!ds.start(p, kind, Date.now())) return { ok: false, error: none };
    const at = ds.active().at(-1)!;
    this.toWatchers('earth', { t: 'disasters', list: ds.active() });
    for (const t of ds.takeToasts()) this.deliverToast(t);
    return { ok: true, id: p.id, name: p.name, cityName: p.cityName, x: at.x, y: at.y };
  }

  /** Admin message to one mayor: into their inbox, and a toast now if they're on, else on their next visit. */
  private adminTell(who: Who, msg: string): TellResult {
    const p = this.adminPlayer(who);
    if (typeof p === 'string') return { ok: false, error: p };
    this.keep(p, { msg, kind: 'info' });
    const sockets = [...this.socketsOf(p.id)];
    for (const c of sockets) this.send(c, { t: 'toast', kind: 'info', msg });
    if (!sockets.length) (p.tellOnVisit ??= []).push(msg);
    this.players.dirty = true;
    return { ok: true, id: p.id, name: p.name, cityName: p.cityName, shown: sockets.length > 0 };
  }

  /** Admin science grant: into the world's pool, credited to one mayor in the contributors list (not their city's
   *  science milestone, nor the research rate), or (`who` null) to nobody. The next tick announces any breakthrough. */
  private adminScience(who: Who | null, amount: number): ScienceResult {
    const p = who ? this.adminPlayer(who) : null;
    if (typeof p === 'string') return { ok: false, error: p };
    this.players.science += amount;
    if (p) p.science = (p.science ?? 0) + amount;
    this.players.dirty = true;
    this.toMayors(this.scienceMsg());
    const pool = Math.round(this.players.science);
    return p ? { ok: true, id: p.id, name: p.name, science: Math.round(p.science ?? 0), pool } : { ok: true, pool };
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
      tiles += this.earth.world.restoreChunk(cx, cy);
    }
    const released = this.players.abandon(p);
    this.sim.clearReleased(released);
    for (const u of released) this.toWatchers('earth', { t: 'unclaim', cx: u.cx, cy: u.cy });
    const msg = copy.replies.adminResetCity.globalcityTeamClearedYourCity(city);
    this.keep(p, { msg, kind: 'info' });
    for (const c of this.socketsOf(p.id)) {
      this.startOver(c, p);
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
    if (!isDisaster(kind)) return;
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
    const strike = (c: PlayerRecord): boolean => this.strike(c, kind as Disaster);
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
    const city = target.cityName || copy.replies.testDisaster.sCity(target.name);
    log(`test disaster by ${p.name}: ${name} in ${city}: ${ok ? 'started' : 'nothing to hit'}`);
    if (!ok) {
      this.toast(client, kind === Disaster.Meltdown ? `${name}: ${city} has no nuclear plant` : `${name}: nothing it can hit in ${city}`, 'error');
      return;
    }
    this.toWatchers('earth', { t: 'disasters', list: this.sim.disasters.active() });
    for (const t of this.sim.disasters.takeToasts()) this.deliverToast(t);
  }

  // ---------------------------------------------------------------------------
  // Who hears what (docs/one-simulation.md)
  // ---------------------------------------------------------------------------

  /** The sockets that said hello. */
  private *greeted(): Generator<Client> {
    for (const c of this.clients) if (c.world) yield c;
  }
  /** The sockets (tabs, devices) of mayor `id`. */
  private *socketsOf(id: string): Generator<Client> {
    for (const c of this.clients) if (c.player?.id === id) yield c;
  }
  /** ...and their rover levels' own pages: all of theirs that show the rover yard. */
  private *yardSocketsOf(id: string): Generator<Client> {
    yield* this.socketsOf(id);
    for (const c of this.yardPages) if (c.player?.id === id) yield c;
  }
  private sendEach(msg: ServerMsg, to: (c: Client) => boolean): void {
    const s = JSON.stringify(msg);
    for (const c of this.clients) if (to(c) && c.ws.readyState === WebSocket.OPEN) c.ws.send(s);
  }
  /** The game's news, for everyone. */
  private toAll(msg: ServerMsg): void {
    this.sendEach(msg, (c) => c.world !== null);
  }
  /** The game's news, for every mayor. */
  private toMayors(msg: ServerMsg): void {
    this.sendEach(msg, (c) => c.player !== null);
  }
  /** News of world `id`'s map, for those watching it. */
  private toWatchers(id: WorldId, msg: ServerMsg): void {
    this.sendEach(msg, (c) => c.world === id);
  }

  /** Is mayor `id` connected now (in any tab)? */
  isOnline(id: string): boolean {
    for (const _ of this.socketsOf(id)) return true;
    return false;
  }
  /** How many mayors play now. */
  onlineCount(): number {
    return this.playing().size;
  }
  /** The mayors playing now, each with the world they look at: with several tabs open, the one that moved last (a tab
   *  that hasn't said where it looks only just came to its world). */
  private playing(): Map<string, { player: PlayerRecord; world: WorldId; at: number }> {
    const out = new Map<string, { player: PlayerRecord; world: WorldId; at: number }>();
    for (const { player, world, view } of this.clients) {
      if (!player) continue;
      const at = view?.at ?? Infinity,
        had = out.get(player.id);
      if (!had || at > had.at) out.set(player.id, { player, world: world ?? 'earth', at });
    }
    // ALL_ONLINE (test servers, see index.ts): every mayor with a city counts as playing
    if (process.env.ALL_ONLINE === '1')
      for (const p of this.players.players.values())
        if (!p.monument && p.chunks.length > 0 && !out.has(p.id)) out.set(p.id, { player: p, world: 'earth', at: 0 });
    return out;
  }
  private onlineMayors(): OnlineMayor[] {
    return [...this.playing().values()].map(({ player: { id, name, cityName, color }, world }) => ({ id, name, cityName, color, world }));
  }

  /** Recompute the leaderboard and push it to every mayor (with their own rank) if the top list changed. */
  private pushLeaderboard(): boolean {
    if (!this.leaderboard.recompute()) return false;
    for (const c of this.clients) if (c.player) this.send(c, this.leaderboard.messageFor(c.player));
    return true;
  }

  // ---------------------------------------------------------------------------
  // HTTP: /health, static client build with index.html fallback
  // ---------------------------------------------------------------------------
  // Zoomed-out map (shared/src/maptiles.ts): the manifest of region versions, and region images. An image asked
  // for at its current version never changes, so it may be cached for good (by browsers and the CDN).
  private serveMap(req: http.IncomingMessage, res: http.ServerResponse, url: URL): void {
    // another world's map: /map/<world>/... (the Earth's has no world in its address)
    const other = /^\/map\/([a-z]+)(\/.*)$/.exec(url.pathname);
    const map = other && isWorldId(other[1]) ? this.game.maps.get(other[1]) : undefined;
    if (map) url = new URL(`/map${other![2]}${url.search}`, url);
    const m = (map ?? this.earth).mapTiles;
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
    if (url.pathname === '/map/ground' && map?.ground) {
      // Venus' heights and roughness (shared venusground.ts), for its map views
      const { raw, gz, etag } = map.ground.file;
      const headers = { etag, 'cache-control': 'no-cache', vary: 'accept-encoding' };
      if (req.headers['if-none-match']?.includes(etag)) {
        res.writeHead(304, headers);
        res.end();
        return;
      }
      const gzip = /\bgzip\b/.test(String(req.headers['accept-encoding'] ?? ''));
      const body = gzip ? gz : raw;
      res.writeHead(200, {
        ...headers,
        'content-type': 'application/octet-stream',
        'content-length': body.length,
        ...(gzip ? { 'content-encoding': 'gzip' } : {}),
      });
      res.end(req.method === 'HEAD' ? undefined : body);
      return;
    }
    const hc = map?.elevation.available ? /^\/map\/heights\/(\d+)\/(\d+)$/.exec(url.pathname) : null;
    if (hc && map && +hc[1] < map.world.W / CHUNK && +hc[2] < map.world.H / CHUNK) {
      // a chunk of another world's heights (Int16 LE, m), as its rovers' ground has them (Mars' rocks: marsrocks.ts)
      const h = map.elevation.chunk(+hc[1], +hc[2]);
      res.writeHead(200, { 'content-type': 'application/octet-stream', 'content-length': h.byteLength, 'cache-control': 'public, max-age=86400' });
      res.end(req.method === 'HEAD' ? undefined : Buffer.from(h.buffer, h.byteOffset, h.byteLength));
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
    if (this.admin.handle(req, res, url.pathname)) return;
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
      // An extension-less route: its own page if there is one (/rover: rover.html), else the game (SPA fallback).
      if (path.extname(pathname) === '') {
        file = ownPage(this.clientDist, file) ?? path.join(this.clientDist, 'index.html');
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
  private accept(ws: WebSocket, userAgent: string, addr: string): void {
    countSent(ws);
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
      this.yardPages.delete(client);
      // its mayor may have gone offline
      if (client.player && !client.yardPage) this.pushLeaderboard();
    });
    ws.on('error', () => {
      /* close follows */
    });
  }

  private send(client: Client, msg: ServerMsg): void {
    if (client.ws.readyState === WebSocket.OPEN) client.ws.send(JSON.stringify(msg));
  }

  /** Tell one socket; `place`: where it happened, whichever world they look at. */
  private toast(client: Client, msg: string, kind: 'info' | 'error' | 'success', place?: Place, big = false, open?: ToastOpen): void {
    this.send(client, {
      t: 'toast',
      msg,
      kind,
      ...(place ? { place } : {}),
      ...(place?.world === client.world ? { at: { x: place.x, y: place.y } } : {}), // (pages from before `place`: ServerMsg)
      ...(big ? { big } : {}),
      ...(open ? { open } : {}),
    });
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
        // the season is in every mayor's stats (what can be built now)
        for (const p of this.players.players.values()) refreshMilestoneStats(p);
        for (const c of this.clients) this.sendStatsIfChanged(c);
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
    if (m.t === 'devFlare') {
      // {t:'devFlare', aim?: 'earth'|'mars'|'none', half?, ago?}: a solar flare now (or `ago` minutes back), aimed at a
      // world (or away from both; absent: anywhere), `half` degrees each side; `moon`: on the Moon's clock (devMoon
      // skips it ahead: tests); answered {t:'devFlare', ok, flare}
      const aim = m.aim === 'earth' || m.aim === 'mars' || m.aim === 'none' ? m.aim : null;
      const half = isNum(m.half) && m.half > 0 && m.half <= 180 ? m.half : undefined;
      const ago = isNum(m.ago) && m.ago > 0 ? m.ago * 60_000 : 0;
      const now = m.moon === true && this.moonBases ? this.moonBases.now() : Date.now();
      const flare = this.game.fireFlare(now, aim, half, ago);
      this.sendRaw(client, { t: 'devFlare', ok: true, flare });
      return true;
    }
    if (m.t === 'devTrip') {
      // {t:'devTrip', city}: the power grid of the city named `city` trips, as in a solar storm (gridtrip.ts: screenshots);
      // answered {t:'devTrip', ok}
      const p = [...this.players.players.values()].find((x) => x.cityName === m.city);
      if (p) this.sim.gridTrips.trip(p.id, Date.now());
      this.sendRaw(client, { t: 'devTrip', ok: !!p });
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
    if (m.t === 'devFresh') {
      // {t:'devFresh', goods?}: this player's city as if it had never launched anything, with these goods if given
      // (launches.ts); answered {t:'devFresh', ok}
      const l = this.moonBases?.launches;
      if (l) {
        this.moonBases!.cityEnded(client.player, null);
        l.devFresh(client.player);
        if (m.goods && typeof m.goods === 'object') client.player.goods = { ...client.player.goods, ...(m.goods as Record<string, number>) };
      }
      this.sendRaw(client, { t: 'devFresh', ok: !!l });
      return true;
    }
    if (m.t === 'devVenus') {
      // {t:'devVenus', fresh?, asks?, answer?, ship?}: this player's work on Venus over again (with these requests), so
      // many of its requests answered, a new ship there at once, full; answered {t:'devVenus', ok}
      const asks =
        m.asks === undefined ? undefined : Array.isArray(m.asks) && m.asks.length > 0 && m.asks.length <= 12 && m.asks.every(isVenusAsk) ? m.asks : null;
      const l = this.moonBases?.launches,
        ok = !!this.venus && !!l && asks !== null;
      if (ok) {
        if (m.fresh === true) {
          l.venusShipDone(client.player.id);
          delete client.player.fireLevel;
          this.cityChanged(client.player);
        }
        this.venus!.devSet(client.player.id, { fresh: m.fresh === true, asks, answer: isInt(m.answer) ? m.answer : undefined });
        if (m.ship === true) l.devDone(client.player, ['venusprobe', 'venus']);
      }
      this.sendRaw(client, { t: 'devVenus', ok });
      return true;
    }
    if (m.t === 'devRover') {
      // {t:'devRover', orbit?, skip?, clear?, done?}: this player's Mars rover: gone (clear), a new one in orbit there
      // (orbit), run `skip` minutes ahead at once, all its goals done (done: its survey complete); answered
      // {t:'devRover', ok}
      const l = this.moonBases?.launches;
      const ok = !!this.mars && !!l && !!client.player;
      if (ok) {
        const p = client.player!;
        if (m.clear === true) this.mars!.devClear(p.id);
        if (m.orbit === true) l.devDone(p, ['mars', 'marsrover']);
        if (isNum(m.skip) && m.skip > 0 && m.skip <= 60 * 24 * 30) this.mars!.devSkip(p.id, m.skip * 60_000);
        if (m.done === true) this.mars!.devDone(p.id);
        this.myMarsRoverChanged(p.id);
        this.marsRoversChanged();
      }
      this.sendRaw(client, { t: 'devRover', ok });
      return true;
    }
    if (m.t === 'devBase') {
      // {t:'devBase', cargo?, fuel?, stock?, crew?, crewCargo?, home?, orbitCargo?, orbitCrew?, arriveIn?, skip?}: this player's Mars base:
      // a cargo lander with `cargo` down by its site at once (cargo), its tanks full of a crew's fuel (fuel), its stocks at
      // these numbers (stock: {water: kg, kwh..}), its flights home this many minutes long (home), a crew of `crew` down at
      // once (`crewCargo` with them), a cargo rocket with `orbitCargo` or a crew rocket with `orbitCrew` aboard in Mars orbit (free, no
      // spaceport), every crate set up as its rovers would (setUp), `skip` minutes on at once; answered {t:'devBase', ok}
      const p = client.player;
      const ok = !!this.mars && !!p && !!this.mars.baseSite(p.id);
      if (ok) {
        const b = this.mars!.base;
        const cargo = cleanManifest(m.cargo, MARS_BASE);
        if (cargo) b.devLand(p!, cargo);
        if (m.fuel === true) b.devStock(p!.id, { methane: 2000, oxygen: 7500 });
        if (typeof m.stock === 'object' && m.stock !== null) {
          const given = m.stock as Record<string, unknown>;
          const stock: Parameters<typeof b.devStock>[1] = {};
          for (const k of ['water', 'oxygen', 'food', 'methane', 'kwh'] as const) if (isNum(given[k]) && given[k] >= 0) stock[k] = given[k];
          b.devStock(p!.id, stock);
        }
        const seats = MARS_BASE.crewSeats;
        if (isInt(m.crew) && m.crew >= 1 && m.crew <= seats) b.devLand(p!, cleanManifest(m.crewCargo, MARS_BASE) ?? {}, m.crew);
        // (a rocket in orbit, as if flown: orbitCargo a manifest, orbitCrew 1..crewSeats aboard; landed from the Mars panel)
        const orbit = cleanManifest(m.orbitCargo, MARS_BASE);
        if (orbit) this.moonBases?.launches?.devMarsOrbit(p!, 'marscargo', orbit);
        // (arriveIn: minutes till it gets to Mars, on its way till then)
        const arriveIn = isNum(m.arriveIn) && m.arriveIn > 0 && m.arriveIn <= 24 * 60 ? m.arriveIn * 60_000 : 0;
        if (isInt(m.orbitCrew) && m.orbitCrew >= 1 && m.orbitCrew <= seats) this.moonBases?.launches?.devMarsOrbit(p!, 'marscrew', {}, m.orbitCrew, arriveIn);
        if (m.setUp === true) b.devSetUp(p!.id);
        if (isNum(m.home) && m.home > 0) b.devTrip(p!.id, m.home * 60_000);
        if (isNum(m.skip) && m.skip > 0 && m.skip <= 60 * 24 * 30) b.devSkip(p!.id, m.skip * 60_000);
        this.myMarsBaseChanged(p!.id);
        this.marsBasesChanged();
        this.marsRoversChanged();
        this.moonBaseChangedFor(p!.id);
      }
      this.sendRaw(client, { t: 'devBase', ok });
      return true;
    }
    if (m.t === 'devMoonCargo') {
      // {t:'devMoonCargo', cargo: {pad: 1}}: put cargo on this player's Moon base, unplaced; answered {t:'devMoonCargo', ok}
      this.sendRaw(client, { t: 'devMoonCargo', ok: !!this.moonBases?.devCargo(client.player, m.cargo) });
      return true;
    }
    if (m.t === 'devHe3') {
      // {t:'devHe3', kg: 20}: set this player's city's helium 3 stock (helium3.ts); answered {t:'devHe3', ok}
      // (or `good`: another good's)
      const good = isMarketGood(m.good) ? m.good : 'he3',
        ok = isNum(m.kg) && m.kg >= 0 && m.kg <= GOODS[good].terminalMax;
      if (ok) {
        client.player.goods = addGood({ ...client.player.goods, [good]: 0 }, good, m.kg as number);
        this.players.dirty = true;
      }
      this.sendRaw(client, { t: 'devHe3', ok });
      return true;
    }
    if (m.t === 'devIgnite') {
      if (isInt(m.x) && isInt(m.y) && inWorld(m.x, m.y, this.earth.world.W, this.earth.world.H)) {
        const lit = this.sim.ignite(m.x, m.y);
        this.toast(client, lit ? `devIgnite: fire started at ${m.x},${m.y}` : `devIgnite: ${m.x},${m.y} is not burnable`, 'info', {
          world: 'earth',
          x: m.x,
          y: m.y,
        });
        log(`devIgnite ${m.x},${m.y} by ${client.player?.name}: ${lit ? 'ignited' : 'not burnable'}`);
      }
      return true;
    }
    if (m.t === 'devFarm') {
      // {t:'devFarm', money, days, level?}: money for my farm, its stages up to `level`, and its last days over again (tools/src/farms.ts)
      if (client.player && isNum(m.money) && isInt(m.days) && m.days >= 0 && m.days <= 20 * 360)
        this.game.farms.dev(client.player.id, m.money, m.days, isInt(m.level) ? m.level : 0);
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
      if (isInt(m.x) && isInt(m.y) && inWorld(m.x, m.y, this.earth.world.W, this.earth.world.H) && isInt(m.amount) && m.amount > 0 && m.amount <= 255)
        this.sim.devTraffic(m.x, m.y, m.amount);
      return true;
    }
    if (m.t === 'devAsteroid') {
      // {t:'devAsteroid', minutes?, need?}: an asteroid on its way to this player's city, there in `minutes` (default: the
      // server's ASTEROID_WARN_MS), stopped by `need` rockets; answered {t:'devAsteroid', ok, asteroid}
      const ms = isNum(m.minutes) && m.minutes > 0 ? m.minutes * 60_000 : undefined;
      const need = isInt(m.need) && m.need > 0 ? m.need : undefined;
      const ok = this.game.asteroids.find(client.player, Date.now(), ms, need);
      this.sendRaw(client, { t: 'devAsteroid', ok, asteroid: this.game.asteroids.now });
      return true;
    }
    if (m.t === 'devDisaster') {
      // start a disaster of kind m.kind in the sender's city now, wherever it is (no hazard check, no hourly limit)
      const p = client.player;
      if (p && isInt(m.kind) && isDisaster(m.kind)) {
        const ok = this.strike(p, m.kind as Disaster);
        if (ok) this.toWatchers('earth', { t: 'disasters', list: this.sim.disasters.active() });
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
   * devReset: the server as it was when it booted on an empty save (Game.devReset: the worlds, the save, new players
   * and a new sim, the network layer's reset with every socket closed, the settings and the notification sign-ups). The socket that asked stays open, without a player: it may
   * say 'hello' as a new mayor.
   */
  private onDevReset(client: Client): void {
    const t0 = performance.now();
    this.clients.delete(client); // (kept out of reset's closing)
    const error = this.game.devReset();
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
    const p = client.player;
    if (!p) return;
    const json = JSON.stringify(p.stats);
    if (json === client.lastStatsJson) return;
    client.lastStatsJson = json;
    if (client.ws.readyState === WebSocket.OPEN) client.ws.send(`{"t":"stats","stats":${json}}`);
  }

  onMessage(client: Client, msg: ClientMsg): void {
    if (msg.t === 'hello') {
      if (msg.yard) this.onYardHello(client, msg);
      else this.onHello(client, msg);
      return;
    }
    if (client.yardPage) return this.onYardPage(client, msg);
    const map = this.mapOf(client);
    if (!map) return; // ignore everything before hello
    const p = client.player;
    if (p) this.players.touch(p); // (playing, wherever they look: their city goes on)
    // looking, which an onlooker may too
    switch (msg.t) {
      case 'ping':
        this.send(client, { t: 'pong' });
        return;
      case 'resume':
        this.onResume(client, msg.code);
        return;
      case 'sub':
        this.onSub(client, map, msg.chunks);
        return;
      case 'query':
        this.sendQuery(client, map, msg.x, msg.y);
        return;
      case 'moonBases':
        this.sendMoonBases(client);
        return;
      case 'watch':
        this.onWatch(client, msg.world);
        return;
      case 'marsStats':
        this.sendMarsStats(client);
        return;
      case 'marsRovers':
        // (a change came that was not from the version it has: the whole map again, a few times a minute at most)
        if (client.world === 'mars' && this.mars && Date.now() - (client.marsAskedAt ?? 0) >= MARS_ASK_MS) {
          client.marsAskedAt = Date.now();
          this.sendMarsMap(client);
        }
        return;
    }
    if (!p) return;
    // a place on the watched world: cities are on the Earth, their bases on the Moon
    switch (msg.t) {
      case 'view':
        this.onView(client, map, msg);
        return;
      case 'build':
        this.onBuild(client, p, msg.tool, msg.x, msg.y, msg.seq, { fill: msg.fill, variant: msg.variant, max: msg.max });
        return;
      case 'claim':
        if (map === this.earth) this.onClaim(client, p, msg.cx, msg.cy);
        return;
      case 'fund':
        if (map === this.earth) this.onFund(client, p, msg.x, msg.y, msg.funding);
        return;
      case 'findFree':
      case 'findRandom': {
        if (map !== this.earth) return;
        const spot =
          msg.t === 'findFree'
            ? this.players.findFree(msg.cx, msg.cy)
            : msg.farm
              ? this.game.farms.findRandom()
              : this.players.findRandom((cx, cy) => this.sim.shipping.touchesOcean(cx, cy));
        this.send(client, spot ? { t: 'freeSpot', cx: spot.cx, cy: spot.cy } : { t: 'freeSpot', cx: null, cy: null });
        return;
      }
      case 'farm':
        if (map === this.earth) this.onFarm(client, p, msg);
        return;
      case 'testDisaster':
        if (map === this.earth) this.onTestDisaster(client, p, msg.kind, msg.cx, msg.cy);
        return;
    }
    // the mayor and their city, the same from everywhere
    switch (msg.t) {
      case 'moonBase':
      case 'launch':
      case 'rescue':
      case 'moonHop':
      case 'moonSite':
      case 'moonSwitch':
      case 'moonSendHome':
      case 'moonScrap':
        // (a Mars base's, by the same engine: basecore.ts)
        if ((msg.t === 'moonSwitch' || msg.t === 'moonSendHome' || msg.t === 'moonScrap') && msg.world === 'mars') {
          if (this.mars) this.onBaseMessage(client, p, this.mars.base, msg);
        } else if (this.moonBases) this.onMoonMessage(client, p, this.moonBases, msg);
        break;
      case 'market':
      case 'marketOffer':
      case 'marketCancel':
      case 'marketBuy':
        this.onMarketMessage(client, p, msg);
        break;
      case 'myVenus':
      case 'venusSpot':
      case 'venusRecord':
      case 'venusDrop':
        if (this.venus) this.onVenusMessage(client, p, this.venus, msg);
        break;
      case 'roverYard':
      case 'roverSolve':
      case 'roverBoard':
      case 'roverRanks':
      case 'roverSandbox':
      case 'roverPrograms':
      case 'roverProgramSave':
      case 'roverProgramRename':
      case 'roverProgramDelete':
        this.onYardMessage(client, p, msg);
        break;
      case 'marsRover':
      case 'roverLand':
      case 'roverUplink':
      case 'roverStop':
      case 'marsClaim':
      case 'marsPlot':
      case 'marsBase':
      case 'marsMachine':
      case 'baseUplink':
      case 'baseStop':
      case 'cargoLand':
        if (this.mars) this.onMarsMessage(client, p, this.mars, msg);
        break;
      case 'inboxSeen': {
        // (never past now: a client's clock can't mark news that hasn't come yet as read)
        const seen = Math.min(msg.time, Date.now());
        if (seen <= (p.inboxSeen ?? 0)) break;
        p.inboxSeen = seen;
        this.players.dirty = true;
        for (const c of this.socketsOf(p.id)) this.send(c, { t: 'inboxSeen', seen });
        break;
      }
      case 'leaderboard':
        this.send(client, this.leaderboard.messageFor(p));
        break;
      case 'onlineMayors':
        this.send(client, { t: 'onlineMayors', mayors: this.onlineMayors() });
        break;
      case 'worldStats':
        this.send(client, { t: 'worldStats', stats: this.worldStats.get(this.onlineCount(), msg.range) });
        break;
      case 'cityHistory':
      case 'emissions':
        this.historyQuery(client, msg);
        break;
      case 'bodiesSeen': {
        // (only real bodies: the list can't grow past the solar system)
        const seen = (p.bodiesSeen ??= []);
        const had = seen.length;
        for (const id of msg.ids) if (Object.hasOwn(BODY, id) && !seen.includes(id)) seen.push(id);
        this.players.dirty = true;
        // a world found in the sky (flown to: a double-click) is discovered, as by going there
        this.discovered(client, p, seen);
        // (it may open a mission: their Launch panels hear at once)
        if (seen.length > had && this.moonBases) this.moonBaseChangedFor(p.id);
        break;
      }
      case 'resumeCode':
        this.onResumeCode(client, p, msg.fresh === true);
        break;
      case 'rename': {
        const name = sanitizeName(msg.name);
        if (!name) {
          this.toast(client, copy.replies.message.invalidName, 'error');
          break;
        }
        if (!this.players.rename(p, name)) {
          this.toast(client, NAMES_LOCKED_MSG, 'error');
          break;
        }
        this.toWatchers('earth', { t: 'claims', claims: this.players.claimInfosOf(p) });
        this.game.farms.renamed(p.id);
        this.toast(client, copy.replies.message.youNow(name), 'success');
        break;
      }
      case 'lifeline': {
        refreshLifeline(p);
        if (!p.stats.lifelineAvailable) {
          const owed = p.debt ?? 0;
          this.toast(
            client,
            owed > 0 && (p.peakPop ?? 0) >= LIFELINE_EARLY_PEAK_POP
              ? copy.replies.message.repayYourCurrentLifelineFirst
              : owed > 0 && owed + LIFELINE_AMOUNT > LIFELINE_MAX_DEBT
                ? copy.replies.message.youAlreadyOwe(owed, LIFELINE_MAX_DEBT)
                : p.chunks.length === 0
                  ? copy.replies.message.claimPlotFirst
                  : copy.replies.message.lifelineOnlyForCitiesWith(LIFELINE_MAX_FUNDS),
            'error',
          );
          break;
        }
        earn(p, 'lifeline', LIFELINE_AMOUNT);
        p.debt = (p.debt ?? 0) + LIFELINE_AMOUNT;
        refreshLifeline(p);
        this.players.dirty = true;
        log(`${p.name} (${p.cityName}) took a $${LIFELINE_AMOUNT} lifeline`);
        this.toast(client, copy.replies.message.lifelineAddedItRepaidFrom(LIFELINE_AMOUNT), 'success');
        this.sendStatsIfChanged(client);
        break;
      }
      case 'monument': {
        const min = config.monumentMinPop; // tests lower it
        if (p.chunks.length === 0 || p.stats.population < min) {
          this.toast(client, copy.replies.message.onlyCityMoreThanPeople(min), 'error');
          break;
        }
        const city = p.cityName || copy.replies.message.sCity(p.name),
          pop = p.stats.population;
        const m = this.players.makeMonument(p);
        log(`${p.name} retired ${city} (${pop} people, ${m.chunks.length} plots) as a monument; starting over`);
        this.toWatchers('earth', { t: 'claims', claims: this.players.claimInfosOf(m) });
        this.startOver(client, p);
        this.toast(client, copy.replies.message.nowMonumentAndWillStand(city), 'success');
        for (const c of this.clients) if (c !== client && c.player) this.toast(c, copy.replies.message.retiredPeopleAsMonument(p.name, city, pop), 'info');
        break;
      }
      case 'abandon': {
        if (p.chunks.length === 0) {
          this.toast(client, copy.replies.message.youHaveNoCityAbandon, 'error');
          break;
        }
        const city = p.cityName || copy.replies.message.sCity(p.name);
        const released = this.players.abandon(p);
        this.sim.clearReleased(released);
        log(`${p.name} abandoned ${city} (${released.length} plots released); starting over`);
        for (const u of released) this.toWatchers('earth', { t: 'unclaim', cx: u.cx, cy: u.cy });
        this.startOver(client, p);
        this.toast(client, copy.replies.message.youLeft(city, STARTING_FUNDS), 'info');
        break;
      }
      case 'renameCity': {
        const name = sanitizeCityName(msg.name);
        if (!name) {
          this.toast(client, copy.replies.message.invalidCityName, 'error');
          break;
        }
        const r = this.players.renameCity(p, name);
        if (!r.ok) {
          this.toast(client, r.msg, 'error');
          break;
        }
        if (p.chunks.length > 0) this.toWatchers('earth', { t: 'claims', claims: this.players.claimInfosOf(p) });
        this.toast(client, copy.replies.message.yourCityNowCalled(name), 'success');
        log(`${p.name} renamed their city to ${name}`);
        break;
      }
    }
  }

  /** Camera/cursor report: rate-limited per socket, clamped to the world, shown to others there via presence frames. */
  private onView(client: Client, { world }: WorldMap, msg: Extract<ClientMsg, { t: 'view' }>): void {
    const now = Date.now();
    client.viewTokens = Math.min(VIEW_RATE_PER_SEC, client.viewTokens + ((now - client.viewRefill) / 1000) * VIEW_RATE_PER_SEC);
    client.viewRefill = now;
    if (client.viewTokens < 1) return;
    client.viewTokens -= 1;
    const view: View = {
      x: clamp(Math.round(msg.x * 10) / 10, 0, world.W - 1),
      y: clamp(Math.round(msg.y * 10) / 10, 0, world.H - 1),
      zoom: clamp(Math.round(msg.zoom * 100) / 100, 0.01, MAX_ZOOM),
      at: now,
    };
    if (msg.cx !== undefined && msg.cy !== undefined) {
      view.cx = clamp(Math.floor(msg.cx), 0, world.W - 1);
      view.cy = clamp(Math.floor(msg.cy), 0, world.H - 1);
    }
    client.view = view;
  }

  /** Who looks where: every mayor's sockets that lately said so (Client.view), by the world they watch. */
  private whereabouts(): Map<WorldId, { player: PlayerRecord; view: View }[]> {
    const now = Date.now();
    const out = new Map<WorldId, { player: PlayerRecord; view: View }[]>();
    for (const { world, player, view, ws } of this.clients) {
      if (!world || !player || !view || now - view.at > PRESENCE_STALE_MS || ws.readyState !== WebSocket.OPEN) continue;
      const there = out.get(world);
      if (there) there.push({ player, view });
      else out.set(world, [{ player, view }]);
    }
    return out;
  }

  /** Every PRESENCE_INTERVAL_MS: tell each mayor where the other recently active mayors on the world they watch look. */
  private presenceTick(): void {
    const active = new Map<WorldId, Presence[]>();
    for (const [world, there] of this.whereabouts())
      active.set(
        world,
        // (one more than anyone is told of: one may be the receiver itself)
        there.slice(0, PRESENCE_MAX + 1).map(({ player: { id, name, cityName, color }, view: { x, y, zoom, cx, cy } }) => {
          const at = { id, name, cityName, color, x, y, zoom };
          return cx !== undefined && cy !== undefined ? Object.assign(at, { cx, cy }) : at;
        }),
      );
    for (const c of this.clients) {
      if (!c.world || !c.player || c.ws.readyState !== WebSocket.OPEN) continue;
      const me = c.player.id;
      const players = (active.get(c.world) ?? []).filter((a) => a.id !== me).slice(0, PRESENCE_MAX);
      if (players.length === 0 && c.presenceEmpty) continue;
      c.presenceEmpty = players.length === 0;
      this.send(c, { t: 'presence', players });
    }
  }

  /** p found these bodies, in the sky or by going there: those that are worlds with a discovery (discover.ts) and new to p are
   *  discovered, told to client (and the world). */
  private discovered(client: Client, p: PlayerRecord, ids: readonly string[]): void {
    for (const id of ids) {
      const found = (WORLD_IDS as readonly string[]).includes(id) ? this.sim.discover(p, id as WorldId) : null;
      if (!found) continue;
      const msg = this.discoveryNews(p, found);
      this.toast(client, msg, 'success');
      this.sendStatsIfChanged(client);
      if (this.moonBases) this.moonBaseChangedFor(p.id); // (it may open a mission: their Launch panel hears at once)
    }
  }
  /** p's city discovered a world: its news kept in p's inbox (returned, for p's toast) and told to everyone else. */
  private discoveryNews(p: PlayerRecord, found: DiscoveryDef): string {
    // what it unlocks that the city can build now: not a building still waiting on research (the spaceport: space stays
    // a secret till then) or on its population; those are news in its city's step when they come (sim.ts)
    const tools = this.sim.takeDiscoveryUnlocks(p).map((u) => u.tool);
    const what = tools.map((t) => withArticle(TOOLS[t].name.toLowerCase())).join(copy.replies.discoveryNews.and);
    const msg = copy.replies.discoveryNews.youYouCanBuildNow(found.icon, found.announce, what);
    this.keep(p, { msg, kind: 'success' });
    this.deliverToast(milestoneNews(p, found.announce));
    return msg;
  }
  /** Mayor `id`'s mission found a world (the Mars probe got there): its discovery milestone, told as finding it in the
   *  sky is, unless their city has it. True when it's new. */
  discoverByMission(id: string, world: WorldId): boolean {
    const p = this.players.players.get(id);
    const found = p ? this.sim.discover(p, world) : null;
    if (!p || !found) return false;
    const msg = this.discoveryNews(p, found);
    for (const c of this.socketsOf(p.id)) {
      this.toast(c, msg, 'success');
      this.sendStatsIfChanged(c);
    }
    return true;
  }

  /** The map of the world this socket watches (null before its hello). */
  private mapOf(client: Client): WorldMap | null {
    return (client.world && this.game.maps.get(client.world)) ?? null;
  }

  private onHello(client: Client, msg: Extract<ClientMsg, { t: 'hello' }>): void {
    if (client.player) return; // (an onlooker may become a mayor: a hello for the Earth, without a new connection)
    if (client.world) this.leaveMap(client);
    // the world it names, if this server has it, else the Earth
    const map = (msg.world && this.game.maps.get(msg.world)) ?? this.earth;
    // whose page it is: another world's says so in `earth` (it has an id and token of its own, from older servers)
    let p = (msg.earth && this.players.resume(msg.earth.id, msg.earth.token)) ?? this.players.resume(msg.id, msg.token);
    // without a mayor: a new one on the Earth, an onlooker elsewhere
    if (!p && map === this.earth) {
      if (!this.players.allowNew(client.addr)) {
        // too many new mayors lately: the client tries again (it reconnects by itself, waiting longer each time)
        this.toast(client, copy.replies.hello.serverBusy, 'error');
        client.ws.close(1013, copy.replies.hello.tooManyNewMayors);
        return;
      }
      p = this.players.create(sanitizeName(msg.name));
    }
    client.player = p;
    client.world = map.id;
    client.clientVersion = msg.v ?? '';
    if (p) {
      this.players.noteUserAgent(p, client.userAgent);
      if (p.chunks.length > 0) this.sim.initMilestones(p); // a returning mayor of a frozen city sees correct unlocks at once
      client.lastStatsJson = JSON.stringify(p.stats);
    }
    this.send(client, this.welcomeMsg(client, map));
    this.sendMap(client, map);
    if (map.id !== 'moon' && this.moonBases) this.send(client, this.moonBasesMsg());
    this.send(client, this.flaresMsg());
    if (this.game.asteroids.now || this.game.asteroids.leaving.length) this.send(client, this.asteroidMsg());
    if (this.admin.version) this.send(client, { t: 'version', version: this.admin.version });
    if (p) this.welcomeMayor(client, p, map);
    const ann = this.admin.active();
    if (ann) this.sendAnnouncement(client, ann);
    if (p) log(`${p.name} (${p.id.slice(0, 8)}) connected, on the ${map.id}; online=${this.onlineCount()}`);
  }

  /** A resume code typed or scanned: whose it is. The page takes it from there (it says hello as them). */
  private onResume(client: Client, code: string): void {
    if (client.resumeTries.take() > 0) return this.toast(client, copy.replies.message.resumeTooFast, 'error');
    const p = this.players.byResumeCode(code);
    this.send(client, {
      t: 'resumed',
      player: p && { id: p.id, token: p.token, name: p.name, cityName: p.cityName },
      ...(client.player && this.game.farms.mine(client.player.id) ? { farm: true } : {}),
    });
    if (p) log(`${p.name} (${p.id.slice(0, 8)}) resumed with their code`);
  }

  /** A mayor asks for their resume code, or a new one: then every other device of theirs is signed out. */
  private onResumeCode(client: Client, p: PlayerRecord, fresh: boolean): void {
    if (client.resumeTries.take() > 0) return this.toast(client, copy.replies.message.resumeTooFast, 'error');
    if (!fresh) return this.send(client, { t: 'resumeCode', code: this.players.resumeCodeOf(p) });
    this.players.renewSecrets(p);
    this.earth.persist.flush(); // (a crash before the next save would leave them with a key no longer known)
    this.send(client, { t: 'resumeCode', code: this.players.resumeCodeOf(p), token: p.token });
    for (const c of [...this.yardSocketsOf(p.id)]) {
      if (c === client) continue;
      this.send(c, { t: 'signedOut' });
      c.ws.close(4001, 'signed out');
      c.player = null; // (nothing it still sends is theirs)
    }
    log(`${p.name} (${p.id.slice(0, 8)}) made a new resume code`);
  }

  /** The rover levels' own page (/rover) says hello: its mayor, or a new one as for a first visit to the game (no
   *  city: the game's own page has them find a plot), for the rover yard alone. Kept apart from the game's sockets
   *  (yardPages): no map, no world, none of the game's news; its yard, and whether its solutions count. */
  private onYardHello(client: Client, msg: Extract<ClientMsg, { t: 'hello' }>): void {
    if (client.player || client.world) return;
    let p = this.players.resume(msg.id, msg.token);
    if (!p) {
      if (!this.players.allowNew(client.addr)) {
        client.ws.close(1013, copy.replies.hello.tooManyNewMayors);
        return;
      }
      p = this.players.create();
    }
    client.player = p;
    client.yardPage = true;
    client.clientVersion = msg.v ?? '';
    this.clients.delete(client);
    this.yardPages.add(client);
    this.players.noteUserAgent(p, client.userAgent);
    const { id, token, name, cityName } = p;
    this.send(client, { t: 'yardHello', player: { id, token, name, cityName }, yard: this.yardInfo(p), solve: this.yardSolves(p) });
    log(`${p.name} (${p.id.slice(0, 8)}) opened the rover levels`);
  }
  /** A message from the rover levels' own page: ping and the rover yard's only. */
  private onYardPage(client: Client, msg: ClientMsg): void {
    const p = client.player;
    if (!p) return;
    this.players.touch(p);
    if (msg.t === 'ping') this.send(client, { t: 'pong' });
    else if (isYardMsg(msg)) this.onYardMessage(client, p, msg);
  }

  /** Watch another world from now on, as hello does with the world it names, on the same connection. */
  private onWatch(client: Client, id: WorldId): void {
    const next = this.game.maps.get(id);
    // (on the Earth everyone is a mayor: an onlooker says hello)
    const can = !!next && (!!client.player || next !== this.earth);
    if (can) {
      this.leaveMap(client);
      client.world = id;
    }
    const map = this.mapOf(client)!;
    this.send(client, { t: 'watching', world: this.worldInfo(map), claims: this.claimsOn(map) });
    if (!can) return;
    this.sendMap(client, map);
    if (client.player) this.discovered(client, client.player, [id]);
  }

  /** Stop watching a world: what it was still to be told of it goes first (tiles, then the acks of its builds). */
  private leaveMap(client: Client): void {
    if (client.acks.length) this.flushTiles();
    client.subs = new Set();
    client.view = null;
    this.marsFeed.leave(client);
    client.presenceEmpty = false; // (told who is on the next one, nobody too)
  }

  /** What a mayor hears as they connect, whichever world they look at: their rank, the research, their news. */
  private welcomeMayor(client: Client, p: PlayerRecord, map: WorldMap): void {
    // (they are online now: everyone sees that, the newcomer too)
    if (!this.pushLeaderboard()) this.send(client, this.leaderboard.messageFor(p));
    this.send(client, this.scienceMsg());
    this.sendInbox(client, p);
    // what the admin told them while they were away (adminTell)
    if (p.tellOnVisit) {
      for (const msg of p.tellOnVisit) this.send(client, { t: 'toast', kind: 'info', msg });
      delete p.tellOnVisit;
      this.players.dirty = true;
    }
    // research breakthroughs since this mayor was last told (they were away when the news came)
    const techs = researchedTechs(this.players.science);
    for (const tech of techs.slice(p.techsSeen ?? techs.length))
      if (this.toldOf(p, tech)) this.send(client, { t: 'toast', kind: 'success', big: true, msg: breakthroughText(tech) });
    if (p.techsSeen !== techs.length) {
      p.techsSeen = techs.length;
      this.players.dirty = true;
    }
    // the world they came to, and those they found in the sky before that counted as discovering them
    this.discovered(client, p, [...(p.bodiesSeen ?? []), map.id]);
    if (p.notice) {
      this.toast(client, p.notice, 'info');
      delete p.notice;
      this.players.dirty = true;
    }
  }

  /** What a world's map has besides its tiles and claims, for a socket starting to watch it. */
  private sendMap(client: Client, map: WorldMap): void {
    if (map === this.earth) {
      this.sendDisasters(client);
      const helis = this.sim.helis.legs();
      if (helis.length) this.send(client, { t: 'fireHelis', legs: helis, now: Date.now(), all: true });
      const crews = this.sim.depots.legs();
      if (crews.length) this.send(client, { t: 'crews', legs: crews, now: Date.now(), all: true });
      this.send(client, this.airportsMsg());
      this.send(client, this.santaMsg());
      if (this.newYearCities.length) this.send(client, this.newYearMsg());
      this.send(client, this.shippingMsg());
      this.send(client, this.shipmentsMsg());
      if (this.game.passengers?.lines.length) this.send(client, this.passengersMsg());
      if (client.player) {
        this.sendMyFarm(client);
        const offers = this.game.farms.offersOf(client.player.id);
        if (offers.length) this.send(client, { t: 'farmOffers', list: offers });
      }
    }
    this.send(client, { t: 'buildings', list: map.world.buildings.list() });
    if (map.id === 'mars' && this.mars) {
      this.sendMarsMap(client);
      this.send(client, this.marsSitesMsg());
      this.send(client, this.marsBasesMsg());
      if (client.player) this.sendMyMars(client, client.player, true);
      if (client.player) this.send(client, this.myMarsBaseMsg(client.player));
    }
    if (map.id === 'venus' && this.venus) {
      this.send(client, this.venusMsg());
      if (client.player) this.send(client, this.myVenusMsg(client.player));
    }
    if (map.id === 'moon' && this.moonBases) {
      this.send(client, this.moonBasesMsg());
      if (client.player) this.send(client, this.myMoonBaseMsg(client.player));
    }
  }

  /** Mayor p starts over (the city abandoned, retired or reset): the welcome again. */
  private startOver(client: Client, p: PlayerRecord): void {
    const map = this.mapOf(client)!;
    this.send(client, this.welcomeMsg(client, map));
    if (map === this.earth) this.sendDisasters(client);
    this.send(client, this.leaderboard.messageFor(p));
    client.lastStatsJson = JSON.stringify(p.stats);
  }

  /** Does mayor p hear everyone's news from space: their city has built an observatory (a nudge toward space, before
   *  their own space age), a spaceport, a mission flown or a base on the Moon? */
  private hearsSpace(p: PlayerRecord): boolean {
    const bases = this.moonBases;
    return (
      (p.stats.built?.observatory ?? 0) > 0 || (p.stats.built?.spaceport ?? 0) > 0 || !!bases?.baseOf(p.id) || (bases?.launches?.doneBy(p.id).length ?? 0) > 0
    );
  }

  /** A message of the game (the simulation, the Moon bases, the launches) for one player, or (playerId '*') for everyone
   *  playing except `except`. One player's is their news: kept in their inbox, played or not (unless only `passing`). */
  deliverToast(t: SimToast): void {
    const p = t.playerId === '*' || t.passing ? undefined : this.players.players.get(t.playerId);
    if (p) this.keep(p, t);
    for (const c of this.clients) {
      if (!c.player || (t.needs && !unlockedOf(c.player).includes(t.needs)) || (t.space && !this.hearsSpace(c.player))) continue;
      if (t.moon !== undefined && (this.moonBases?.moonUnlocked(c.player.id) ?? false) !== t.moon) continue;
      if (t.playerId === '*' ? c.player.id !== t.except : c.player.id === t.playerId) this.toast(c, t.msg, t.kind, t.at && newsPlace(t.at), t.big, t.open);
    }
  }

  /** Keep news for mayor p in their inbox (inbox.ts), and give it to their sockets at once (its toast is sent
   *  by the caller). */
  private keep(p: PlayerRecord, news: Omit<InboxItem, 'time'>): void {
    const item = addToInbox(p, news);
    this.players.dirty = true;
    for (const c of this.socketsOf(p.id)) this.send(c, { t: 'inboxItem', item });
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
        if (client.ws.readyState !== WebSocket.OPEN) return;
        for (const m of waiting) this.historyQuery(client, m);
      }, wait);
      return;
    }
    const p = client.player;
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
      const months = this.game.history.city(c.id, CITY_HISTORY_POINTS, since) ?? [];
      const last = months[months.length - 1];
      // and now, unless the last month is now (income so far this month)
      if (!last || last[0] < now) months.push([now, c.stats.population, c.funds, c.yearIncome]);
      const power = this.game.history.power(c.id, CITY_HISTORY_POINTS, since) ?? [];
      if (!power.length || power[power.length - 1].t < now)
        power.push({ t: now, used: c.stats.powerDemand, made: Object.fromEntries((c.stats.powerSources ?? []).map((x) => [x.kind, x.mw])) });
      const co2 = this.game.history.co2(c.id, CITY_HISTORY_POINTS, since) ?? [];
      if (c.stats.co2Sources && (!co2.length || co2[co2.length - 1].t < now)) co2.push({ t: now, ...c.stats.co2Sources });
      const rates = this.game.history.rates(c.id, CITY_HISTORY_POINTS, since) ?? [];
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
      // its budget screen, for the Budget tab (a few years: bounded)
      if (s.budget) msg.city.budget = { current: s.budget.current, years: s.budget.years.slice(-BUDGET_YEARS_SENT) };
      msg.city.debt = s.debt;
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
    const world = (this.game.history.worldCo2(WORLD_CO2_POINTS, range ? now - range : undefined) ?? []).map((m) => ({
      t: m.t,
      coal: r3(m.coal),
      industry: r3(m.industry),
      traffic: r3(m.traffic),
    }));
    const emitted = this.game.history.emittedSince(now - EMISSIONS_TOP_YEARS) ?? [];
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
    const years = (this.game.history.years(p.id) ?? []).filter((y) => y.year + 1 >= since);
    const net = (y: Partial<Record<MoneyLine, number>>): number =>
      INCOME_LINES.reduce((s, k) => s + (y[k] ?? 0), 0) - EXPENSE_LINES.reduce((s, k) => s + (y[k] ?? 0), 0);
    return years.map((y) => [y.year + 1, y.funds, net(y)]);
  }

  /** The welcome: who the player is (an onlooker is nobody), their stats, the world they look at and its claims (the
   *  Moon's: the bases' plots). `visitor`: no city can be built there. The token only on the Earth: a page from before
   *  'watch' kept an identity of its own for another world. */
  private welcomeMsg(client: Client, map: WorldMap): ServerMsg {
    const p = client.player;
    const onEarth = map === this.earth;
    return {
      t: 'welcome',
      player: p
        ? { ...this.players.publicOf(p), token: onEarth ? p.token : '' }
        : { id: 'visitor', name: copy.replies.welcomeMsg.visitor, color: '#ffffff', cityName: '', token: '' },
      stats: p ? p.stats : emptyStats(0),
      world: this.worldInfo(map),
      worlds: [...this.game.maps.keys()],
      claims: this.claimsOn(map),
      online: this.onlineCount(),
      time: { ...this.players.time },
      releaseIdleCities: settings.releaseIdleCities,
      ...(DISASTER_TRIGGER ? { testDisasters: true } : {}),
      ...(config.routeCheck ? { routeCheck: true } : {}),
      ...(p ? { bodiesSeen: p.bodiesSeen ?? [] } : {}),
      // (what pages from before 'watch' go by: they reconnect to change worlds)
      ...(onEarth ? {} : { visitor: true }),
    };
  }
  private worldInfo({ id, world }: WorldMap): Extract<ServerMsg, { t: 'welcome' }>['world'] {
    return { w: world.W, h: world.H, chunk: CHUNK, ...(id !== 'earth' ? { id } : {}) };
  }
  /** Whose plots are whose on a world: the cities', the Moon bases'. */
  private claimsOn({ id }: WorldMap): ClaimInfo[] {
    return id === 'earth' ? [...this.players.allClaims(), ...this.game.farms.claims()] : id === 'moon' ? (this.moonBases?.claims() ?? []) : [];
  }

  private onSub(client: Client, { world }: WorldMap, chunks: [number, number][]): void {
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
    const { subs } = client;
    client.subs = next;
    if (world !== this.earth.world) return;
    const farms = this.game.farms.shows((cx, cy) => next.has(world.ci(cx, cy)) && !subs.has(world.ci(cx, cy)));
    if (farms.length) this.send(client, { t: 'farmShow', list: farms });
  }

  // ---- farms (farms.ts) ----
  private onFarm(client: Client, p: PlayerRecord, msg: Extract<ClientMsg, { t: 'farm' }>): void {
    if (msg.op === 'view') {
      client.farmView = msg.view;
      this.sendFarmDay(client);
      return;
    }
    if (client.farmActs.take() > 0) return this.toast(client, copy.replies.build.buildingTooFast, 'info');
    const r = this.game.farms.act(p, msg);
    if (!r.ok) this.toast(client, r.msg, 'error');
    this.scheduleFlush();
  }
  private sendFarmDay(client: Client): void {
    const day = client.player && client.world === 'earth' ? this.game.farms.day(client.player.id, client.farmView) : null;
    if (day) this.send(client, { t: 'farmDay', day });
  }
  private sendMyFarm(client: Client): void {
    this.send(client, { t: 'myFarm', farm: this.game.farms.mine(client.player!.id), name: client.player!.name });
    this.sendFarmDay(client);
  }
  farmHooks(): FarmHooks {
    return {
      toast: (t) => this.deliverToast(t),
      claimed: (claim) => this.toWatchers('earth', { t: 'claim', claim }),
      unclaimed: (cx, cy) => this.toWatchers('earth', { t: 'unclaim', cx, cy }),
      bought: (p, cx, cy) => {
        this.toWatchers('earth', { t: 'claim', claim: this.players.claimInfo(cx, cy, p) });
        for (const c of this.socketsOf(p.id)) this.sendStatsIfChanged(c);
      },
      mine: (id) => {
        for (const c of this.socketsOf(id)) this.sendMyFarm(c);
      },
      day: (id) => {
        for (const c of this.socketsOf(id)) this.sendFarmDay(c);
      },
      show: (list) => {
        const { world } = this.earth;
        for (const c of this.clients) {
          if (c.world !== 'earth') continue;
          const seen = list.filter((f) => c.subs.has(world.ci(f.cx, f.cy)));
          if (seen.length) this.send(c, { t: 'farmShow', list: seen });
        }
      },
      offers: (id) => {
        for (const c of this.socketsOf(id)) this.send(c, { t: 'farmOffers', list: this.game.farms.offersOf(id) });
      },
    };
  }

  /** What is at (x, y) on a world (the info panel). */
  private sendQuery(client: Client, map: WorldMap, x: number, y: number): void {
    if (!inWorld(x, y, map.world.W, map.world.H)) return;
    const info = queryTile(map === this.earth ? this.buildCtx : { world: map.world, players: null, base: baseWorldOf(map.id) }, x, y);
    const ground = map.ground && venusGroundAt(map.ground.map, x, y);
    const c = chunkOf(x, y),
      farm = map === this.earth ? this.game.farms.at(c.cx, c.cy) : undefined;
    if (farm) info.farmer = this.players.players.get(farm.id)?.name;
    this.send(client, { t: 'query', info: { ...info, ...(ground ? { elev: ground.metres, rough: ground.rough } : { elev: map.elevation.at(x, y) }) } });
  }

  private onClaim(client: Client, p: PlayerRecord, cx: number, cy: number): void {
    const r = this.players.claim(p, cx, cy);
    if (!r.ok) {
      this.toast(client, r.msg, 'error');
      return;
    }
    this.toWatchers('earth', { t: 'claim', claim: this.players.claimInfo(cx, cy, p) });
    const took = r.inherited > 0 ? copy.replies.claim.withBuildingZonesAndBuildings(r.inherited) : '';
    this.toast(
      client,
      r.cost > 0 ? copy.replies.claim.claimedChunk(cx, cy, r.cost, took) : copy.replies.claim.welcomeMayorYouFoundedYour(cx, cy, took),
      'success',
    );
    // a new city: news for everyone else playing, a click away
    if (p.chunks.length === 1)
      this.deliverToast({
        playerId: '*',
        except: p.id,
        kind: 'info',
        msg: copy.replies.claim.newCity(p.cityName, p.name),
        at: { x: cx * CHUNK + CHUNK / 2, y: cy * CHUNK + CHUNK / 2 },
      });
    this.sendStatsIfChanged(client);
    log(`${p.name} claimed ${cx},${cy} (cost ${r.cost}${r.inherited ? `, ${r.inherited} zones/buildings inherited` : ''})`);
  }

  // ---------------------------------------------------------------------------
  // Moon bases (moonbases.ts)
  // ---------------------------------------------------------------------------

  private moonBasesMsg(): ServerMsg {
    const { bases } = this.moonBases!.list();
    const { flights, splashes } = this.moonBases!,
      now = this.moonBases!.now();
    return {
      t: 'moonBases',
      bases,
      flights: flights.list(),
      splashdowns: splashes.current(now),
      pads: flights.pads(now),
      bursts: flights.bursts(now),
      now: Date.now(),
    };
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
    const cantLaunch = mb.cantLaunch(p),
      cantRescue = mb.cantRescue(p);
    const base = mb.mine(p);
    const space: SpaceProgram | null = l
      ? {
          done: l.doneBy(p.id),
          cant: Object.fromEntries(
            MISSION_KINDS.filter((k) => l.knows(p, k)).map((k) => [k, k === 'lander' ? cantLaunch : l.cantLaunch(p, k)]),
          ) as SpaceProgram['cant'],
          // (once the mission before it is done; of one kept from them, nothing)
          research: Object.fromEntries(
            MISSION_KINDS.filter((k) => l.knows(p, k)).flatMap((k) => {
              const m = MISSIONS[k];
              const tech = !m.needs || l.hasDone(p.id, m.needs) ? l.waitsFor(k) : null;
              return tech ? [[k, tech]] : [];
            }),
          ),
          failChance: l.failChance(p.id),
          nextScience: Object.fromEntries(MISSION_KINDS.filter((k) => MISSIONS[k].repeatable).map((k) => [k, l.nextScience(p.id, k)])),
          fireLevel: p.fireLevel ?? 0,
          ...(l.marsStarted(p.id) ? { marsStarted: true as const } : {}),
          ...(l.marsLoad(p) !== null ? { marsLoad: l.marsLoad(p)! } : {}),
        }
      : null;
    return { t: 'myMoonBase', base, cantLaunch, cantRescue, space, now: Date.now() };
  }
  private asteroidMsg(): ServerMsg {
    const { now: asteroid, leaving } = this.game.asteroids;
    return { t: 'asteroid', asteroid, ...(leaving.length ? { leaving: [...leaving] } : {}), now: Date.now() };
  }
  /** One was found, a rocket hit it, or it is over: everyone hears, and their Launch panels (it comes and goes there). */
  asteroidChanged(): void {
    this.toAll(this.asteroidMsg());
    for (const id of new Set([...this.clients].flatMap((c) => (c.player ? [c.player.id] : [])))) this.moonBaseChangedFor(id);
  }
  /** It comes down on (x, y): seen at once. */
  impact(x: number, y: number, now: number): boolean {
    const ok = this.sim.disasters.impact(x, y, now);
    if (ok) this.disastersNow();
    return ok;
  }
  /** The disasters on the go and their news, now rather than with the next tick. */
  private disastersNow(): void {
    this.toWatchers('earth', { t: 'disasters', list: this.sim.disasters.active() });
    for (const t of this.sim.disasters.takeToasts()) this.deliverToast(t);
  }
  /** Disaster `kind` strikes city p now, by hand (devDisaster, the test dialog). */
  private strike(p: PlayerRecord, kind: Disaster): boolean {
    if (kind === Disaster.Asteroid) return this.game.asteroids.find(p, Date.now());
    return kind === Disaster.Meltdown ? this.sim.disasters.meltdownIn(p) : this.sim.disasters.start(p, kind, Date.now());
  }
  private flaresMsg(): ServerMsg {
    return { t: 'flares', list: this.game.flares.list(), now: Date.now() };
  }
  /** A solar flare flashed, or one is over: everyone hears (docs/solar-storms.md). */
  flaresChanged(): void {
    this.toAll(this.flaresMsg());
  }
  /** The bases changed: everyone hears, and those watching the Moon get its plots. */
  moonBasesChanged(): void {
    if (!this.moonBases) return;
    this.toAll(this.moonBasesMsg());
    this.toWatchers('moon', { t: 'claims', claims: this.moonBases.claims() });
  }
  /** p's city has another fire level: those watching the Earth hear, and its mayor what it can build now. */
  cityChanged(p: PlayerRecord): void {
    refreshMilestoneStats(p);
    for (const c of this.socketsOf(p.id)) this.sendStatsIfChanged(c);
    if (p.chunks.length > 0) this.toWatchers('earth', { t: 'claims', claims: this.players.claimInfosOf(p) });
  }
  /** Mayor `id`'s own base changed: their sockets hear. */
  moonBaseChangedFor(id: string): void {
    for (const c of this.socketsOf(id)) this.send(c, this.myMoonBaseMsg(c.player!));
  }

  /** My own liftoff's news: a click follows the flight that just lifted off (from its pad, while it is there). One that
   *  counts down on its pad first: its countdown's now, `msg` at its ignition (to every page of its mayor's then, if it
   *  is still on its way). */
  private liftoffNews(client: Client, p: PlayerRecord, msg: string): void {
    const flights = this.moonBases?.flights,
      f = flights?.newestOf(p.id),
      news = f && flightNews(f);
    const tell = (c: Client, text: string): void => this.toast(c, text, 'success', news?.at && newsPlace(news.at), false, news?.open);
    const wait = f ? f.launchAt - Date.now() : 0;
    if (!f || wait < 1000) return tell(client, msg);
    tell(client, copy.replies.moonMessage.countdown(Math.round(wait / 1000)));
    const timer = setTimeout(() => {
      this.ignitions.delete(timer);
      if (!flights!.has(f)) return;
      for (const c of this.socketsOf(p.id)) tell(c, msg);
    }, wait);
    this.ignitions.add(timer);
  }
  /** The liftoff news waiting for its rocket's ignition (liftoffNews). */
  private readonly ignitions = new Set<ReturnType<typeof setTimeout>>();

  /** Mayor p's space programme and Moon base. */
  private onMoonMessage(client: Client, p: PlayerRecord, mb: MoonBases, msg: ClientMsg): void {
    if (msg.t === 'moonBase') this.send(client, this.myMoonBaseMsg(p));
    else if (msg.t === 'launch') {
      const kind = msg.kind ?? 'lander';
      const why =
        kind === 'lander'
          ? mb.launch(p, msg.manifest, msg.crew ?? 0)
          : mb.launches
            ? mb.launches.launch(p, kind, undefined, msg.cargo, msg.crew)
            : copy.replies.moonMessage.noLaunchesOnThisServer;
      if (why) {
        this.toast(client, why, 'error');
        this.send(client, this.myMoonBaseMsg(p));
      } else {
        // (counting down on the pad first: that's said now, this at its ignition)
        this.liftoffNews(client, p, kind === 'lander' ? copy.replies.moonMessage.liftoffYourLanderOnIts : copy.replies.moonMessage.liftoff(launchNews(kind)));
        this.sendStatsIfChanged(client);
      }
    } else if (msg.t === 'rescue' || msg.t === 'moonHop') {
      const why = msg.t === 'rescue' ? mb.rescue(p, msg.base, msg.manifest) : mb.hop(p, msg.base, { x: msg.x, y: msg.y });
      if (why) {
        this.toast(client, why, 'error');
        this.send(client, this.myMoonBaseMsg(p));
      } else {
        this.liftoffNews(client, p, copy.rescue.liftoff);
        this.sendStatsIfChanged(client);
      }
    } else if (msg.t === 'moonSite') {
      // (the touchdown's own toasts say it landed)
      const why = mb.landHere(p, msg.cx, msg.cy);
      if (why) this.toast(client, why, 'error');
    } else this.onBaseMessage(client, p, mb, msg);
  }
  /** A base's switches, flights home and scrapping (the Moon's or a Mars base's: basecore.ts). */
  private onBaseMessage(client: Client, p: PlayerRecord, mb: MoonBases | MarsBases, msg: ClientMsg): void {
    if (msg.t === 'moonSwitch') {
      const why =
        msg.holds !== undefined
          ? mb.setTank(p, msg.x, msg.y, msg.holds)
          : msg.empty !== undefined
            ? mb.emptyTank(p, msg.x, msg.y, msg.empty)
            : mb.setSwitch(p, msg.x, msg.y, msg.on, msg.night, msg.workers, msg.mode, undefined, msg.storm);
      if (why) this.toast(client, why, 'error'); // (as a refused landing or flight home)
    } else if (msg.t === 'moonSendHome') {
      const why = mb.sendHome(p, msg.crew, msg.x !== undefined && msg.y !== undefined ? { x: msg.x, y: msg.y } : undefined, undefined, msg.goods);
      if (why) this.toast(client, why, 'error');
      else this.liftoffNews(client, p, copy.replies.moonMessage.landerLiftedOffForEarth(msg.crew));
    } else if (msg.t === 'moonScrap') {
      const why = mb.scrapLander(p, msg.x, msg.y, undefined, msg.into);
      this.toast(client, why ?? scrappedText(mb.world.scrap, msg.into), why ? 'error' : 'success');
    }
  }

  /** The goods market (market.ts): p looks at it, or trades there. The answer is the market as it is then. */
  private onMarketMessage(client: Client, p: PlayerRecord, msg: ClientMsg): void {
    const { market } = this.game;
    if (!market || !p.chunks.length) return;
    const why =
      msg.t === 'marketOffer'
        ? market.offer(p, msg.good, msg.kg, msg.price)
        : msg.t === 'marketCancel'
          ? market.cancel(p, msg.id)
          : msg.t === 'marketBuy'
            ? market.buy(p, msg.id, msg.kg)
            : null;
    if (why) this.toast(client, why, 'error');
    this.send(client, { t: 'market', market: market.info(p) });
    if (msg.t !== 'market') this.sendStatsIfChanged(client);
  }
  private shipmentsMsg(): ServerMsg {
    return { t: 'shipments', list: this.game.market?.shipments ?? [], now: Date.now() };
  }
  private passengersMsg(): ServerMsg {
    return { t: 'passengers', lines: this.game.passengers?.lines ?? [], now: Date.now() };
  }
  /** The passenger trains go along other lines now. */
  passengersChanged(): void {
    this.toWatchers('earth', this.passengersMsg());
  }
  /** Goods left, or arrived: those watching the Earth hear. */
  shipmentsChanged(): void {
    this.toWatchers('earth', this.shipmentsMsg());
  }

  // ---------------------------------------------------------------------------
  // Venus (venusmissions.ts)
  // ---------------------------------------------------------------------------

  private venusMsg(): ServerMsg {
    return { t: 'venus', ...this.venus!.list(), cities: this.venus!.tally(), smoke: settings.venusLanders ? this.venus!.smoke() : null, now: Date.now() };
  }
  /** p's own work there: nothing while they aren't told of the landers (launches.ts knows). */
  private myVenusMsg(p: PlayerRecord): ServerMsg {
    return { t: 'myVenus', mine: this.venusFor(p) && this.venus ? this.venus.mine(p.id) : null };
  }
  /** Is p told of the landers, and do they fly (switched off, their row alone is there for a while)? */
  private venusFor(p: PlayerRecord): boolean {
    return settings.venusLanders && !!this.moonBases?.launches?.knows(p, 'venus');
  }
  /** A lander down or done (`change`: those alone, of city `id`), another volcano: those watching Venus hear. */
  venusChanged(change?: LandingsChange, id?: string): void {
    if ([...this.clients].some((c) => c.world === 'venus'))
      this.toWatchers('venus', change ? { t: 'venusLanders', ...change, cities: id ? this.venus!.tally(id) : [], now: Date.now() } : this.venusMsg());
  }
  myVenusChanged(id: string): void {
    for (const c of this.socketsOf(id)) this.send(c, this.myVenusMsg(c.player!));
  }
  /** A minute of mayor `id`'s lander, for them alone: the others see that it works, not what it does. */
  venusMinute(id: string, record: VenusRecord): void {
    for (const c of this.socketsOf(id)) this.send(c, { t: 'venusRecord', record });
  }
  private onVenusMessage(client: Client, p: PlayerRecord, v: VenusMissions, msg: ClientMsg): void {
    // (each costs the server some work: a page that asks for more than anyone can look at isn't answered)
    if (client.venusAsks.take() > 0) return;
    if (msg.t === 'myVenus') return this.send(client, this.myVenusMsg(p));
    if (!this.venusFor(p)) return;
    if (msg.t === 'venusSpot') {
      const s = v.spot(p.id, msg.x, msg.y);
      if (s) this.send(client, { t: 'venusSpot', x: msg.x, y: msg.y, ...s });
    } else if (msg.t === 'venusRecord') {
      const record = v.record(p.id, msg.n);
      if (record) this.send(client, { t: 'venusRecord', record });
    } else if (msg.t === 'venusDrop') {
      const why = v.drop(p, msg.x, msg.y, msg.pack, msg.jobs, Date.now(), msg.quick);
      if (why) this.toast(client, why, 'error');
    }
  }

  // ---------------------------------------------------------------------------
  // Mars (marsrovers.ts)
  // ---------------------------------------------------------------------------

  /** The whole Mars map, to a socket starting to watch it (or asking again); its changes go from there. */
  private sendMarsMap(client: Client): void {
    if (this.mars) this.marsFeed.whole(client);
  }
  /** p's own rover: nothing while they aren't told of the mission (launches.ts knows). */
  private myMarsNow(p: PlayerRecord, now: number): MyMarsRover | null {
    const told = !!this.moonBases?.launches?.knows(p, 'marsrover');
    const mine = told && this.mars ? this.mars.mine(p, now) : null;
    return mine && this.devHooks ? { ...mine, dev: true } : mine;
  }
  /** p's rover to one of their sockets: what changed since it was last sent it, or all of it (whole). */
  private sendMyMars(client: Client, p: PlayerRecord, whole = false): void {
    const now = Date.now();
    this.marsFeed.mine(client, this.myMarsNow(p, now), whole, now);
  }
  /** What everyone sees on Mars changed: those watching its map hear what changed since they were last told. */
  marsRoversChanged(): void {
    if (this.mars) this.marsFeed.changed([...this.clients].filter((c) => c.world === 'mars' && c.ws.readyState === WebSocket.OPEN));
  }
  /** Every city's rover on Mars, asked for (the Mars stats): at most every MARS_STATS_MS a socket. */
  private sendMarsStats(client: Client): void {
    const now = Date.now();
    if (!this.mars || now - (client.marsStatsAt ?? 0) < MARS_STATS_MS) return;
    client.marsStatsAt = now;
    const who = (id: string): { cityName: string; mayor: string; color: string } | null => {
      const p = this.players.players.get(id);
      return p ? { cityName: p.cityName, mayor: p.name, color: p.color } : null;
    };
    this.send(client, { t: 'marsStats', cities: this.mars.stats(who, this.moonBases?.launches?.marsRoverOwners() ?? [], now) });
  }
  /** The claimed base sites on Mars changed: those watching its map hear. */
  marsSitesChanged(): void {
    if (this.mars && [...this.clients].some((c) => c.world === 'mars')) this.toWatchers('mars', this.marsSitesMsg());
  }
  /** The claimed base sites, each with its city's name and colour as they are now. */
  private marsSitesMsg(): ServerMsg {
    const sites = this.mars!.sites();
    for (const s of sites) {
      const p = this.players.players.get(s.ownerId);
      if (p) Object.assign(s, { cityName: p.cityName || p.name, color: p.color });
    }
    return { t: 'marsSites', sites };
  }
  myMarsRoverChanged(id: string): void {
    const now = Date.now();
    let mine: MyMarsRover | null | undefined;
    for (const c of this.socketsOf(id)) {
      mine = mine === undefined ? this.myMarsNow(c.player!, now) : mine;
      this.marsFeed.mine(c, mine, false, now);
    }
  }
  /** p's base to one socket (nothing while they aren't told of the cargo rocket (launches.ts knows), nor have a base). */
  private myMarsBaseMsg(p: PlayerRecord, now = Date.now()): ServerMsg {
    const told = !!this.moonBases?.launches?.knows(p, 'marscargo') || !!this.mars?.base.has(p.id);
    return { t: 'marsBase', base: told && this.mars ? this.mars.base.mine(p, now) : null, now };
  }
  /** Mayor id's base changed: their pages hear. */
  myMarsBaseChanged(id: string): void {
    let msg: ServerMsg | undefined;
    for (const c of this.socketsOf(id)) this.send(c, (msg ??= this.myMarsBaseMsg(c.player!)));
  }
  /** Mayor id's machine `mid` changed: their pages watching it hear. */
  marsMachineChanged(id: string, mid: string): void {
    for (const c of this.socketsOf(id)) if (c.marsMachine === mid) this.sendMachine(c, c.player!, mid);
  }
  private sendMachine(client: Client, p: PlayerRecord, mid: string): void {
    const now = Date.now();
    const mine = this.mars?.base.machine(p, mid, now) ?? null;
    this.send(client, { t: 'marsMachine', id: mid, mine: mine && this.devHooks ? { ...mine, dev: true } : mine, now });
  }
  /** The bases on Mars changed (modules, crates, cable, landers): those watching its map hear. */
  marsBasesChanged(): void {
    if (this.mars && [...this.clients].some((c) => c.world === 'mars')) this.toWatchers('mars', this.marsBasesMsg());
  }
  private marsBasesMsg(): ServerMsg {
    const bases = this.mars!.base.infos();
    for (const b of bases) {
      const p = b.ownerId ? this.players.players.get(b.ownerId) : undefined;
      if (p) Object.assign(b, { cityName: p.cityName || p.name, color: p.color });
    }
    return { t: 'marsBases', bases, now: Date.now(), cleared: this.mars!.base.clearedTiles() };
  }
  private onMarsMessage(client: Client, p: PlayerRecord, mars: MarsRovers, msg: ClientMsg): void {
    if (client.venusAsks.take() > 0) return;
    if (msg.t === 'marsRover') return this.sendMyMars(client, p, true);
    if (msg.t === 'marsBase') return this.send(client, this.myMarsBaseMsg(p));
    if (msg.t === 'marsMachine') {
      client.marsMachine = msg.id || undefined;
      if (msg.id) this.sendMachine(client, p, msg.id);
      return;
    }
    let why: string | null = null;
    if (msg.t === 'baseUplink') why = mars.base.uplink(p, msg.id, msg.program);
    else if (msg.t === 'baseStop') why = mars.base.stop(p, msg.id);
    else if (msg.t === 'cargoLand') why = mars.base.land(p, msg.id, msg.x, msg.y);
    if (msg.t === 'roverLand') why = mars.land(p, msg.x, msg.y);
    else if (msg.t === 'roverUplink') why = mars.uplink(p, msg.program);
    else if (msg.t === 'roverStop') why = mars.stop(p);
    else if (msg.t === 'marsClaim') why = mars.claim(p, msg.id);
    else if (msg.t === 'marsPlot') {
      why = mars.base.claimPlot(p, msg.cx, msg.cy);
      if (!why) this.toast(client, copy.marsBase.plots.news, 'success');
    }
    if (why) this.toast(client, why, 'error');
  }

  /** The rover test yard's messages, from the game's page or the rover levels' own. */
  private onYardMessage(client: Client, p: PlayerRecord, msg: YardMsg): void {
    if (msg.t === 'roverYard') this.send(client, { t: 'roverYard', yard: this.yardInfo(p) });
    else if (msg.t === 'roverSolve') this.onYardSolve(client, p, msg.level, msg.program);
    else if (msg.t === 'roverBoard' || msg.t === 'roverRanks') this.onYardBoard(client, p, msg);
    else this.onYardKeep(client, p, msg);
  }
  /** Can p's city build a base on Mars (launches.ts)? The yard's base levels open with it. */
  private canBuildMars(p: PlayerRecord): boolean {
    return !!this.moonBases?.launches?.canBuildMars(p);
  }
  private yardInfo(p: PlayerRecord): YardInfo {
    return { ...yardOf(p, this.canBuildMars(p)), ...(this.hasYard(p.id) ? { yard: true as const } : {}) };
  }
  /** Has mayor `id`'s city a rover test yard? */
  hasYard(id: string): boolean {
    const p = this.players.players.get(id);
    return !!p && countCustom(this.earth.world, p, 'roveryard') > 0;
  }
  /** Mayor `id`'s city can build on Mars from now: their pages' yards hear. */
  marsBuilding(id: string): void {
    const p = this.players.players.get(id);
    if (p) for (const c of this.yardSocketsOf(id)) this.send(c, { t: 'roverYard', yard: this.yardInfo(p) });
  }
  /** Do p's solutions count? A mayor with a city needs the city's yard; one without a city (the rover levels' own
   *  page) needs none. */
  private yardSolves(p: PlayerRecord): boolean {
    return p.chunks.length === 0 || countCustom(this.earth.world, p, 'roveryard') > 0;
  }
  /** A rover test yard solution from p's page: it counts once it runs through every test here, from a mayor whose
   *  solutions count (yardSolves; roveryard.ts); then all of p's pages hear. One that doesn't count is told so. */
  private onYardSolve(client: Client, p: PlayerRecord, level: number, program: string): void {
    if (client.yardTries.take() > 0) return;
    const top = topLevel(p.roverYard),
      trained = unlockedOf(p).includes(TRAINING_MILESTONE.id);
    // (the base levels: only for mayors with a city, Dec 20)
    const base = !!levelById(level)?.base && p.chunks.length === 0;
    if (p.monument || base || !this.yardSolves(p) || !solveLevel(p, level, program, Date.now(), this.canBuildMars(p)))
      return this.toast(client, copy.roverYard.notSolved, 'error');
    this.players.dirty = true;
    for (const c of this.yardSocketsOf(p.id)) this.send(c, { t: 'roverYard', yard: this.yardInfo(p) });
    // (its rovers on Mars run what the yard gives: their panels hear the new instructions and memory at once)
    this.myMarsRoverChanged(p.id);
    for (const c of this.socketsOf(p.id)) if (c.marsMachine) this.sendMachine(c, p, c.marsMachine);
    if (!trained && unlockedOf(p).includes(TRAINING_MILESTONE.id)) {
      log(`${p.name} (${p.cityName}) reached the ${TRAINING_MILESTONE.id} milestone`);
      this.deliverToast({ playerId: p.id, kind: 'success', msg: copy.marsBase.steps.news(TRAINING_MILESTONE.name) });
      this.cityChanged(p);
    }
    // (a new highest level: everyone sees it on the yard's roof)
    if (topLevel(p.roverYard) !== top && p.chunks.length > 0) this.toWatchers('earth', { t: 'claims', claims: this.players.claimInfosOf(p) });
  }

  /** A yard level's leaderboard, or p's ranks on all of theirs (roveryard.ts): a level's only once p has solved it. */
  private onYardBoard(client: Client, p: PlayerRecord, msg: Extract<ClientMsg, { t: 'roverBoard' | 'roverRanks' }>): void {
    if (client.boardAsks.take() > 0) return;
    if (msg.t === 'roverRanks') return this.send(client, { t: 'roverRanks', ranks: ranksOf(this.players.players.values(), p) });
    const board = boardOf(this.players.players.values(), p, msg.level);
    this.send(client, board ? { t: 'roverBoard', level: msg.level, board } : { t: 'roverBoard', level: msg.level });
  }

  /** The yard sandbox's map to keep (no answer: the page has it), or p's stored programs asked for or changed: then
   *  all of p's pages hear; a change refused is told why (roveryard.ts). */
  private onYardKeep(
    client: Client,
    p: PlayerRecord,
    msg: Extract<ClientMsg, { t: 'roverSandbox' | 'roverPrograms' | 'roverProgramSave' | 'roverProgramRename' | 'roverProgramDelete' }>,
  ): void {
    if (client.yardKeeps.take() > 0) return;
    if (msg.t === 'roverSandbox') {
      if (keepSandbox(p, msg.map)) this.players.dirty = true;
      return;
    }
    if (msg.t === 'roverPrograms') return this.send(client, { t: 'roverPrograms', programs: programsOf(p) });
    const why = changePrograms(p, msg);
    if (why) return this.toast(client, copy.roverYard.programs.why[why], 'error');
    this.players.dirty = true;
    for (const c of this.yardSocketsOf(p.id)) this.send(c, { t: 'roverPrograms', programs: programsOf(p) });
  }

  /** Build on the watched world, by its rules: the city on the Earth, its base on the Moon, nothing elsewhere. */
  private onBuild(client: Client, p: PlayerRecord, tool: ToolId, x: number, y: number, seq?: number, opts: BuildOpts = {}): void {
    // (a base's by the base engine: the Moon's, or a Mars base's with its crew there)
    const moon = client.world === 'moon' ? this.moonBases : client.world === 'mars' ? (this.mars?.base ?? null) : null;
    if (!moon && client.world !== 'earth') return;
    // Token-bucket rate limit per socket.
    const now = Date.now();
    client.buildTokens = Math.min(BUILD_BURST, client.buildTokens + ((now - client.lastRefill) / 1000) * BUILD_RATE_PER_SEC);
    client.lastRefill = now;
    if (client.buildTokens < 1) {
      // Say so (at most every 2 s) instead of silently dropping the build.
      if (now - client.droppedAt > 2000) {
        client.droppedAt = now;
        this.toast(client, copy.replies.build.buildingTooFast, 'info');
      }
      if (seq !== undefined) this.refuseBuild(client, seq);
      return;
    }
    client.buildTokens -= 1;

    // (my own farm's land, by the farm's rules; anyone else's is nobody's here)
    const c = chunkOf(x, y),
      { farms } = this.game;
    const r = moon
      ? moon.build(p, tool, x, y)
      : farms.at(c.cx, c.cy)?.id === p.id
        ? farms.build(p, tool, x, y)
        : applyBuild(this.buildCtx, p, tool, x, y, opts);
    if (!r.ok) {
      this.toast(client, r.msg, r.kind);
      if (seq !== undefined) this.refuseBuild(client, seq);
      return;
    }
    const msg = r.msg ?? (!moon && tool === 'solar' && this.sim.sunAt(x, y) <= 0 ? SOLAR_NIGHT : undefined);
    if (msg) this.toast(client, msg, 'info', { world: client.world === 'mars' ? 'mars' : moon ? 'moon' : 'earth', x, y });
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

  /** Send these chunks of a world whole again to every socket watching them (the season froze or thawed their water). */
  resendChunks({ id, world }: WorldMap, chunks: Set<ChunkIndex>): void {
    for (const c of this.clients) {
      if (c.world !== id || c.ws.readyState !== WebSocket.OPEN) continue;
      for (const ci of c.subs) {
        if (!chunks.has(ci)) continue;
        const { cx, cy } = world.coords(ci);
        c.ws.send(encodeChunk(cx, cy, world.chunkView(cx, cy), world.chunkTerrain(cx, cy)));
      }
    }
  }

  /** Send each socket the pending tile updates of the world it watches, in its subscribed chunks, then its pending build
   *  acks. */
  flushTiles(): void {
    for (const c of this.clients) {
      const pending = this.mapOf(c)?.world.pending;
      if (pending?.size && c.subs.size > 0 && c.ws.readyState === WebSocket.OPEN) {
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
    for (const m of this.game.maps.values()) m.world.pending.clear();
  }

  /** New clients get a banner; old clients (no version in hello) only understand toasts. */
  private sendAnnouncement(c: Client, a: Announcement | null): void {
    if (c.clientVersion) {
      this.send(c, a ? { t: 'announce', ...a } : { t: 'announceClear' });
      return;
    }
    if (a) this.toast(c, `📣 ${a.msg}`, a.level === 'warn' ? 'error' : 'info');
  }

  /** last airports list sent to clients (JSON), so we only send it when it changes */
  private airportsJson = '[]';
  private airportsMsg(): ServerMsg {
    return { t: 'airports', airports: this.sim.airports, now: Date.now() };
  }
  /** Santa's stops: one Christmas tree per city (its northernmost, then westernmost; a tree on unclaimed land counts
   *  as a city of its own), in his season (December 20-26 anywhere on Earth; a test server's SEASON_MONTH=12: all
   *  December), once SANTA_MIN_TREES cities have one. */
  private santaTrees(): SantaTree[] {
    if (config.seasonMonth !== null ? config.seasonMonth !== 12 : !inSantaSeason(Date.now())) return [];
    const byCity = new Map<string, SantaTree>();
    const trees = this.earth.world.buildings
      .list()
      .filter((b) => b.kind === 'christmastree')
      .sort((a, b) => a.y - b.y || a.x - b.x);
    for (const b of trees) {
      const c = chunkOf(b.x, b.y);
      const city = this.players.ownerOf(c.cx, c.cy)?.id ?? copy.replies.santaTrees.plot(c.cx, c.cy);
      if (!byCity.has(city)) byCity.set(city, { x: b.x + 1, y: b.y });
    }
    return byCity.size >= SANTA_MIN_TREES ? [...byCity.values()] : [];
  }
  /** New Year's fireworks (newyear.ts): the celebrating cities, to those watching the Earth when they change; and as
   *  midnight strikes, who celebrates, to everyone (a click goes to the player's own city, or the biggest). */
  private newYear = new NewYear(Date.now() + config.newYearSkewMs);
  private newYearJson = '[]';
  private newYearCities: NewYearCity[] = [];
  private newYearMsg(): ServerMsg {
    return { t: 'newYear', cities: this.newYearCities, now: Date.now() };
  }
  private newYearStep(): void {
    const skew = config.newYearSkewMs,
      now = Date.now() + skew;
    const list = this.newYear.celebrations(this.players, now);
    // (the pages go by the real clock)
    this.newYearCities = list.map(({ city }) => ({ ...city, at: city.at - skew }));
    const json = JSON.stringify(this.newYearCities);
    if (json !== this.newYearJson) {
      this.newYearJson = json;
      this.toWatchers('earth', this.newYearMsg());
    }
    for (const cities of this.newYear.struck(list, now)) {
      const named = cities.slice(0, NEW_YEAR_NAMES).map((c) => c.name);
      const msg = copy.cityEvents.newYear.happyNewYearIn(named, cities.length - named.length);
      log(`New Year: ${cities.map((c) => c.name).join(', ')}`);
      for (const c of this.greeted()) {
        const { x, y } = (cities.find((q) => q.city.id === c.player?.id) ?? cities[0]).city;
        this.toast(c, msg, 'success', { world: 'earth', x, y }, true);
      }
    }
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
    const { world } = this.earth;
    const b = inWorld(x, y, world.W, world.H) ? world.buildings.at(x, y) : undefined;
    if (!b || b.kind !== 'university') return;
    const c = chunkOf(b.x + 1, b.y + 1);
    if (!this.players.ownsChunk(p, c.cx, c.cy)) return this.toast(client, copy.replies.fund.thatIsntYourUniversity, 'error');
    if (!FUNDING_LEVELS.includes(funding)) return;
    b.funding = funding === 1 ? undefined : funding;
    world.buildings.dirty = true;
    this.sendQuery(client, this.earth, x, y);
  }

  /** Is mayor p told of technology `tech`'s breakthrough? Space stays a secret: Space missions and the space techs
   *  only to the mayors of cities that have discovered the Moon (which unlocks the spaceport) or have a spaceport. */
  private toldOf(p: PlayerRecord, tech: TechDef): boolean {
    return !isSpaceTech(tech) || !!p.discovered?.includes('discover_moon') || (p.stats.built?.spaceport ?? 0) > 0;
  }

  afterTick(result: TickResult): void {
    this.toAll({ t: 'time', time: result.time, online: this.onlineCount() });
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
      this.toMayors(this.scienceMsg());
    }
    if (result.disasters) this.toWatchers('earth', { t: 'disasters', list: result.disasters });
    const helis = this.sim.helis.takeStarted();
    if (helis.length) this.toWatchers('earth', { t: 'fireHelis', legs: helis, now: Date.now() });
    const crews = this.sim.depots.takeStarted();
    if (crews.length) this.toWatchers('earth', { t: 'crews', legs: crews, now: Date.now() });
    const aj = JSON.stringify(this.sim.airports);
    if (aj !== this.airportsJson) {
      this.airportsJson = aj;
      this.toWatchers('earth', this.airportsMsg());
    }
    const sm = this.santaMsg(),
      sj = JSON.stringify((sm as { trees: SantaTree[] }).trees);
    if (sj !== this.santaJson) {
      this.santaJson = sj;
      this.toWatchers('earth', sm);
    }
    this.newYearStep();
    if (this.sim.shipping.version !== this.shippingVersion) {
      this.shippingVersion = this.sim.shipping.version;
      this.toWatchers('earth', this.shippingMsg());
    }
    for (const u of result.unclaimed) this.toWatchers('earth', { t: 'unclaim', cx: u.cx, cy: u.cy });
    if (result.claimsChanged.length > 0) this.toWatchers('earth', { t: 'claims', claims: result.claimsChanged });
    for (const c of this.clients) this.sendStatsIfChanged(c);
    for (const t of result.toasts) this.deliverToast(t);
    // Leaderboard: recompute every N ticks (or when a city was released); push to everyone (with their own rank) only when the top list changed.
    if (result.unclaimed.length > 0 || this.sim.tickCount % LEADERBOARD_PUSH_TICKS === 0) this.pushLeaderboard();
    this.flushTiles();
  }
}

/** An extension-less path's own page in the client build, if it has one: /rover's rover.html (`file`: the path in
 *  `dist`, as resolved). */
export function ownPage(dist: string, file: string): string | null {
  const page = `${file.replace(/[\\/]+$/, '')}.html`;
  return page.startsWith(dist + path.sep) && statOrNull(page)?.isFile() ? page : null;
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
/** a stored program's name as sent (its shape checked where it is kept: roversandbox.ts PROGRAM_NAME) */
const isName = (v: unknown): v is string => typeof v === 'string' && v.length > 0 && v.length <= 64;

/** A graph's range from a client message: game years back, or nothing (all of it). */
const range = (r: unknown): { range?: number } => (typeof r === 'number' && r > 0 && r <= 1e5 ? { range: r } : {});

/** Amounts of goods as sent, kg. */
function goodsOf(m: Record<string, unknown>): GoodsStock {
  const out: GoodsStock = {};
  for (const id of GOOD_IDS) {
    const kg = m[id];
    if (isNum(kg) && kg >= 0) out[id] = kg;
  }
  return out;
}

/** What a farmer asks for, or a city of one (shared farmmsg.ts). */
function farmOp(m: Record<string, unknown>): ClientMsg | null {
  const box = isInt(m.x0) && isInt(m.y0) && isInt(m.x1) && isInt(m.y1) ? { x0: m.x0, y0: m.y0, x1: m.x1, y1: m.y1 } : null,
    at = isInt(m.x) && isInt(m.y) ? { x: m.x, y: m.y } : null,
    plot = isInt(m.cx) && isInt(m.cy) ? { cx: m.cx, cy: m.cy } : null,
    t = 'farm';
  switch (m.op) {
    case 'found':
      return at && { t, op: 'found', ...at };
    case 'field':
      return box && (m.into === undefined || isInt(m.into))
        ? { t, op: 'field', ...box, ...(isInt(m.into) ? { into: m.into } : {}), ...(m.pasture === true ? { pasture: true } : {}) }
        : null;
    case 'unfield':
      return box && { t, op: 'unfield', ...box };
    case 'plan':
      return isInt(m.id) && isInt(m.at) && Array.isArray(m.plan) && m.plan.length > 0 && m.plan.length <= FARM_PLAN_MAX && m.plan.every(isFarmStep)
        ? { t, op: 'plan', id: m.id, plan: [...m.plan], at: m.at }
        : null;
    case 'cut':
      return isInt(m.id) ? { t, op: 'cut', id: m.id } : null;
    case 'lot':
      return isInt(m.lot) ? { t, op: 'lot', lot: m.lot } : null;
    case 'place':
      return at && isFarmPlaced(m.kind) ? { t, op: 'place', kind: m.kind, ...at } : null;
    case 'tractor':
      return { t, op: 'tractor' };
    case 'herd':
      return isAnimalId(m.animal) && isInt(m.n) && m.n !== 0 ? { t, op: 'herd', animal: m.animal, n: m.n } : null;
    case 'leave':
      return { t, op: 'leave' };
    case 'sell':
      return isCropId(m.crop) && isNum(m.tonnes) && m.tonnes > 0 ? { t, op: 'sell', crop: m.crop, tonnes: m.tonnes } : null;
    case 'auto':
      return isCropId(m.crop) && typeof m.on === 'boolean' ? { t, op: 'auto', crop: m.crop, on: m.on } : null;
    case 'view': {
      const view = FARM_VIEWS.find((v) => v === m.view);
      return view ? { t, op: 'view', view } : null;
    }
    case 'offer':
      return plot && isNum(m.price) && m.price > 0 ? { t, op: 'offer', ...plot, price: m.price } : null;
    case 'withdraw':
      return plot && { t, op: 'withdraw', ...plot };
    case 'answer':
      return typeof m.from === 'string' && isNum(m.price) && typeof m.yes === 'boolean' ? { t, op: 'answer', from: m.from, price: m.price, yes: m.yes } : null;
    default:
      return null;
  }
}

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
      if (m.yard === true) out.yard = true;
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
      return m.farm === true ? { t: 'findRandom', farm: true } : { t: 'findRandom' };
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
            ...(isNum(m.max) && m.max >= 0 ? { max: m.max } : {}),
          }
        : null;
    case 'resumeCode':
      return m.fresh === true ? { t: 'resumeCode', fresh: true } : { t: 'resumeCode' };
    case 'resume':
      return typeof m.code === 'string' && m.code.length <= 200 ? { t: 'resume', code: m.code } : null;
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
    case 'onlineMayors':
      return { t: 'onlineMayors' };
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
      if (kind === 'marscargo') {
        const cargo = cleanManifest(m.cargo, MARS_BASE);
        return cargo ? { t: 'launch', kind, cargo } : null;
      }
      if (kind === 'marscrew') {
        // (and what it carries besides its crew, if anything)
        const cargo = cleanManifest(m.cargo, MARS_BASE);
        return isInt(m.crew) ? { t: 'launch', kind, crew: m.crew, ...(cargo ? { cargo } : {}) } : null;
      }
      if (kind !== 'lander') return { t: 'launch', kind };
      if (typeof m.manifest !== 'object' || m.manifest === null || Array.isArray(m.manifest)) return null;
      const manifest: Record<string, number> = {};
      for (const [k, v] of Object.entries(m.manifest as Record<string, unknown>).slice(0, CARGO_IDS.length)) if (isInt(v)) manifest[k] = v;
      return { t: 'launch', kind, manifest: manifest as Manifest, crew: isInt(m.crew) ? m.crew : 0 };
    }
    case 'rescue': {
      if (typeof m.base !== 'string' || typeof m.manifest !== 'object' || m.manifest === null || Array.isArray(m.manifest)) return null;
      const manifest: Record<string, number> = {};
      for (const [k, v] of Object.entries(m.manifest as Record<string, unknown>).slice(0, CARGO_IDS.length)) if (isInt(v)) manifest[k] = v;
      return { t: 'rescue', base: m.base, manifest: manifest as Manifest };
    }
    case 'moonHop':
      return typeof m.base === 'string' && isInt(m.x) && isInt(m.y) ? { t: 'moonHop', base: m.base, x: m.x, y: m.y } : null;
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
            ...(isTankHolds(m.holds) || (m.world === 'mars' && (isAnyTankHolds(m.holds) || isStoreHolds(m.holds))) ? { holds: m.holds } : {}),
            ...(m.world === 'mars' && (isAnyTankHolds(m.empty) || isStoreHolds(m.empty)) ? { empty: m.empty } : {}),
            ...(isStormSwitch(m.storm) ? { storm: m.storm } : {}),
            ...(m.world === 'mars' ? { world: 'mars' as const } : {}),
          }
        : null;
    case 'moonSendHome':
      if (!isInt(m.crew)) return null;
      return {
        t: 'moonSendHome',
        crew: m.crew,
        ...(isInt(m.x) && isInt(m.y) ? { x: m.x, y: m.y } : {}),
        ...(typeof m.goods === 'object' && m.goods !== null ? { goods: goodsOf(m.goods as Record<string, unknown>) } : {}),
        ...(m.world === 'mars' ? { world: 'mars' as const } : {}),
      };
    case 'market':
      return { t: 'market' };
    case 'marketOffer':
      return isMarketGood(m.good) && isNum(m.kg) && isNum(m.price) ? { t: 'marketOffer', good: m.good, kg: m.kg, price: m.price } : null;
    case 'marketCancel':
      return typeof m.id === 'string' ? { t: 'marketCancel', id: m.id } : null;
    case 'marketBuy':
      return typeof m.id === 'string' && isNum(m.kg) ? { t: 'marketBuy', id: m.id, kg: m.kg } : null;
    case 'moonScrap':
      return isInt(m.x) && isInt(m.y)
        ? { t: 'moonScrap', x: m.x, y: m.y, ...(isScrapInto(m.into) ? { into: m.into } : {}), ...(m.world === 'mars' ? { world: 'mars' as const } : {}) }
        : null;
    case 'myVenus':
      return { t: 'myVenus' };
    case 'venusSpot':
      return isInt(m.x) && isInt(m.y) ? { t: 'venusSpot', x: m.x, y: m.y } : null;
    case 'venusRecord':
      return isInt(m.n) ? { t: 'venusRecord', n: m.n } : null;
    case 'venusDrop':
      // (its pack and jobs are checked in full as it lands: venuslander.ts packFrom, jobsFrom)
      return isInt(m.x) && isInt(m.y) ? { t: 'venusDrop', x: m.x, y: m.y, pack: m.pack, jobs: m.jobs, quick: m.quick === true } : null;
    case 'roverYard':
      return { t: 'roverYard' };
    case 'marsRover':
      return { t: 'marsRover' };
    case 'marsRovers':
      return { t: 'marsRovers' };
    case 'marsStats':
      return { t: 'marsStats' };
    case 'roverStop':
      return { t: 'roverStop' };
    case 'marsClaim':
      return typeof m.id === 'string' && m.id.length <= 64 ? { t: 'marsClaim', id: m.id } : null;
    case 'marsPlot':
      return isInt(m.cx) && isInt(m.cy) ? { t: 'marsPlot', cx: m.cx, cy: m.cy } : null;
    case 'marsBase':
      return { t: 'marsBase' };
    case 'marsMachine':
      return typeof m.id === 'string' && m.id.length <= 64 ? { t: 'marsMachine', id: m.id } : null;
    case 'baseStop':
      return typeof m.id === 'string' && m.id.length <= 64 ? { t: 'baseStop', id: m.id } : null;
    case 'baseUplink':
      return typeof m.id === 'string' && m.id.length <= 64 && typeof m.program === 'string' && m.program.length <= MAX_TEXT
        ? { t: 'baseUplink', id: m.id, program: m.program }
        : null;
    case 'cargoLand':
      return typeof m.id === 'string' && m.id.length <= 64 && isInt(m.x) && isInt(m.y) ? { t: 'cargoLand', id: m.id, x: m.x, y: m.y } : null;
    case 'roverLand':
      return isInt(m.x) && isInt(m.y) ? { t: 'roverLand', x: m.x, y: m.y } : null;
    case 'roverUplink':
      return typeof m.program === 'string' && m.program.length <= MAX_TEXT ? { t: 'roverUplink', program: m.program } : null;
    case 'roverBoard':
      return isInt(m.level) ? { t: 'roverBoard', level: m.level } : null;
    case 'roverRanks':
      return { t: 'roverRanks' };
    case 'roverSandbox':
      // (its map checked in full as it is kept: roversandbox.ts sandboxMap)
      return m.map && typeof m.map === 'object' ? { t: 'roverSandbox', map: m.map as SandboxMap } : null;
    case 'roverPrograms':
      return { t: 'roverPrograms' };
    case 'roverProgramSave':
      return isName(m.name) && typeof m.program === 'string' && m.program.length <= MAX_TEXT
        ? { t: 'roverProgramSave', name: m.name, program: m.program }
        : null;
    case 'roverProgramRename':
      return isName(m.name) && isName(m.to) ? { t: 'roverProgramRename', name: m.name, to: m.to } : null;
    case 'roverProgramDelete':
      return isName(m.name) ? { t: 'roverProgramDelete', name: m.name } : null;
    case 'roverSolve':
      return isInt(m.level) && typeof m.program === 'string' && m.program.length <= MAX_TEXT ? { t: 'roverSolve', level: m.level, program: m.program } : null;
    case 'bodiesSeen':
      return Array.isArray(m.ids) ? { t: 'bodiesSeen', ids: m.ids.filter((x): x is string => typeof x === 'string').slice(0, 64) } : null;
    case 'testDisaster':
      return isInt(m.kind) ? { t: 'testDisaster', kind: m.kind, ...(isInt(m.cx) && isInt(m.cy) ? { cx: m.cx, cy: m.cy } : {}) } : null;
    case 'inboxSeen':
      return isNum(m.time) ? { t: 'inboxSeen', time: m.time } : null;
    case 'watch':
      return isWorldId(m.world) ? { t: 'watch', world: m.world } : null;
    case 'farm':
      return farmOp(m);
    case 'ping':
      return { t: 'ping' };
    default:
      return null;
  }
}

/** The liftoff line for each mission but the landers. */
const LAUNCH_NEWS: Partial<Record<MissionKind, string>> = {
  probe: copy.replies.launchNews.probe,
  weather: copy.replies.launchNews.weather,
  comms: copy.replies.launchNews.comms,
  crewed: copy.replies.launchNews.crewed,
  mars: copy.replies.launchNews.mars,
  marsrover: copy.replies.launchNews.marsrover,
  marscargo: copy.replies.launchNews.marscargo,
  marscrew: copy.replies.launchNews.marscrew,
  venusprobe: copy.replies.launchNews.venusprobe,
  venus: copy.replies.launchNews.venus,
  sunprobe: copy.replies.launchNews.sunprobe,
  asteroid: copy.replies.launchNews.asteroid,
};
const launchNews = (k: MissionKind): string => LAUNCH_NEWS[k] ?? (isPlanetKind(k) ? copy.replies.launchNews.researchProbe(bodyInText(planetOf(k))) : '');
