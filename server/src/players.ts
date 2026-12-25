// Players and chunk claims. Each player is one "city" = the union of their claimed chunks.

import crypto from 'node:crypto';
import {
  addGood,
  GOODS,
  MADE_GOOD_IDS,
  madeDay,
  type GoodsStock,
  type MarsPeopleStep,
  type YardBest,
  type YardSolves,
  type RoverProgram,
  type SandboxMap,
  STARTING_FUNDS,
  startClimate,
  climateYear,
  forestYear,
  totalEmissions,
  FOREST_MT_PER_TILE,
  type Emissions,
  warming,
  type ClimateState,
  ABANDON_RECLAIM_DAYS,
  MAX_MAYOR_NAME,
  MAX_CITY_NAME,
  claimCost,
  minLandToClaim,
  MIN_LAND_TILES_FIRST_CLAIM,
  CHUNK,
  MAX_CHUNKS_PER_PLAYER,
  ZONEBIT,
  chunkKey,
  parseChunkKey,
  colorForId,
  launchSteelT,
  launchHydrogenKg,
  SPACE_GOOD_IDS,
  MATERIAL_IDS,
  type Manifest,
  type MissionKind,
  type PlayerStats,
  type PlayerPublic,
  type ClaimInfo,
  type GameTime,
  START_YEAR,
  type BudgetYear,
  BUDGET_YEARS_SENT,
  type IncomeLine,
  type ExpenseLine,
  type MoneyLine,
  INCOME_LINES,
  EXPENSE_LINES,
  TAX_PARTS,
  TAX_RATE,
  TAX_MULT,
  CITYHALL_TAX_BONUS,
  SEAPORT_IND_TAX_BOOST,
  roundTaxBy,
  type TaxBy,
  emptyBudgetYear,
  MILESTONE_BUILDINGS,
  milestoneUnlocksFor,
  nextMilestone,
  seasonalInSeason,
  LIFELINE_MAX_FUNDS,
  LIFELINE_REPAY_SHARE,
  LIFELINE_AMOUNT,
  LIFELINE_EARLY_PEAK_POP,
  LIFELINE_MAX_DEBT,
  SCIENCE_MILESTONE,
  MOONBASE_MILESTONE,
  MARSBASE_MILESTONE,
  MARS_STEPS,
  marsPeopleSteps,
  STEEL_MILESTONE,
  SUSTAINED_MILESTONE,
  TRAINING_MILESTONE,
  baseTrained,
  marsStepIds,
  MISSION_IND_TAX_BOOST,
  HELIUM3_MILESTONE,
  FUSION_MILESTONE,
  ROVER_LAUNCH_MILESTONE,
  DEPOT_MILESTONE,
  TRADE_MILESTONE,
  stacksOf,
  DEPOT_OLD_GOALS,
  type MarsGoalKind,
  fireHelicopters,
  venusDone,
  VENUS_MILESTONE,
  bikeSetForCountry,
  type RoadSet,
  type InboxItem,
  copy,
  topLevel,
  RESUME_CODE_LENGTH,
  readResumeCode,
  resumeCodeFrom,
} from '@globalcity/shared';
import { World } from './world.ts';
import type { Places } from './places.ts';
import { config } from './config.ts';
import { TokenBucket } from './ratelimit.ts';
import { loadInbox, trimInbox } from './inbox.ts';

export interface PlayerRecord {
  id: string;
  /** science this mayor's universities have put into the world's pool (science.ts), ever: the contributors list */
  science?: number;
  /** ... and by this city (it starts over with the city): the science milestone */
  citySci?: number;
  /** highest displayed population reached; milestones are earned from it */
  peakPop?: number;
  /** milestone buildings the city already had before milestones existed (unlocked without reaching the milestone) */
  grandfathered?: string[];
  /** admin messages (admin.ts /admin/tell) to show as they next connect */
  tellOnVisit?: string[];
  /** milestone unlocks the mayor has been told about */
  announced?: string[];
  /** the city's unlocked list (unlockedOf) in the order it got them, first first (refreshMilestoneStats) */
  unlockOrder?: string[];
  /** lifeline still owed */
  debt?: number;
  /** the city's rail has reached another mayor's city at least once (unlocks Grand Central for good) */
  railLinked?: boolean;
  /** the discovery milestones reached (discover.ts ids: going to the Moon, to Mars), for good */
  discovered?: string[];
  /** the city built its base on the Moon (lunar.ts: the Moon base milestone) */
  moonBase?: boolean;
  /** its Mars base could first take a crew (marsmilestone.ts: the Mars base milestone), for good: whatever becomes of
   *  the base's fuel and habitats */
  marsBase?: boolean;
  /** how many of the steps before it its Mars base reached (marsmilestone.ts MARS_STEPS), for good */
  marsSteps?: number;
  /** the people of the last step of the Mars population ladder it reached (marsmilestone.ts MARS_PEOPLE), for good */
  marsPeople?: number;
  /** a dome of its Mars base has sustained itself (marsmilestone.ts SUSTAINED_MILESTONE), for good */
  marsSustained?: boolean;
  /** its Mars base's workshop made the first steel there (marsmilestone.ts STEEL_MILESTONE), for good */
  marsSteel?: boolean;
  /** its Moon base has mined helium 3 (helium3.ts: the helium 3 milestone, which unlocks the fusion plant), for good:
   *  whatever becomes of the base, its stock or its plants */
  helium3?: boolean;
  /** it has traded: goods it bought or sold were delivered (market.ts; the milestone the container terminal comes with), for good */
  traded?: boolean;
  /** it has had its first rocket fuel (shared fuel.ts FIRST_FUEL_KG), for good */
  fuelled?: boolean;
  /** its own fusion plant has powered it (helium3.ts: the fusion power milestone), for good */
  fusionPower?: boolean;
  /** its solar watch probe got to its place (sunwatch.ts): it unlocks the ground station, for the city's life */
  sunWatch?: boolean;
  /** a rocket of its hit an asteroid that then missed the Earth (asteroids.ts): the monument, for the city's life */
  asteroidHit?: boolean;
  /** when its first Mars rover lifted off (the Moon's clock, launches.ts; one that failed on its climb too) */
  roverLiftoffAt?: number;
  /** ...and YARD_AFTER_LAUNCH_MS after that, the rover milestone (discover.ts ROVER_LAUNCH_MILESTONE), which unlocks
   *  the Rover Test Yard; for good. Given at once to a city from before it (a yard, a rover sent: launches.ts) */
  roverLaunched?: boolean;
  /** the goals its Mars rovers have done (marsrovers.ts doneOf, as seen from the Earth): the depot's milestone and what
   *  its crews do (depot.ts depotOf); till a fresh start */
  marsDone?: MarsGoalKind[];
  /** its Mars rover's survey is complete: the repair depot's milestone (depot.ts), for good, till a fresh start. False
   *  (not missing) on every record since Dec 22: a save from before keeps it for the cities that had it then */
  marsDepot?: boolean;
  /** the bodies of the solar system the mayor has flown to in space (double-clicked) (solar.ts ids): named from then on; the mayor's,
   *  kept through a fresh start */
  bodiesSeen?: string[];
  /** the colour of the city's bike lanes (a road set), decided once from its first plot (bikeSetOf) and kept for the
   *  whole city (lanes on a plot taken over from another city keep their colour) */
  bikeSet?: RoadSet;
  /** how good the city is at fighting fire: how many Venus landers have done their work for it (venus.ts), 0 (absent)
   *  to 4. The only thing their effects, and its fire stations' look, go by; raised by launches.ts */
  fireLevel?: number;
  /** the rover test yard's levels the mayor has solved (roveryard.ts), by level: the best scores and the program
   *  that last solved it. The mayor's: kept through a fresh start, not handed to a monument */
  roverYard?: Record<number, YardBest>;
  /** ...and, by level, the programs behind its first solve and its best scores, with when (shared keepSolve): for
   *  the leaderboards (roveryard.ts boardOf). Kept on the server only */
  roverYardSolves?: Record<number, YardSolves>;
  /** the yard sandbox's map (shared roversandbox.ts): the mayor's, kept through a fresh start */
  roverSandbox?: SandboxMap;
  /** the mayor's stored rover programs (MAX_PROGRAMS at most): theirs, kept through a fresh start */
  roverPrograms?: RoverProgram[];
  /** set by the admin: the mayor and city names can no longer be changed by the player */
  namesLocked?: boolean;
  /** a retired city kept as a monument (a record of its own, no player behind it): frozen, never released */
  monument?: { at: number; population: number; founderId: string };
  /** plots this mayor left by abandoning their city, which they can't claim again until `until` */
  leftPlots?: { keys: string[]; until: number };
  /** message shown to the player on their next visit (e.g. why their plot was released), then cleared */
  notice?: string;
  /** the User-Agent of the browser (or app) the mayor last played from, for the admin (privacy.html); never sent to
   *  players */
  userAgent?: string;
  /** how many technologies (science.ts) this mayor has been told about: the ones after that are news for them */
  techsSeen?: number;
  /** the goods in the city's stock (goods.ts), kg: helium 3 flown home from its Moon base or bought (market.ts), burned
   *  by its fusion plants. What it has offered for sale isn't in here */
  goods?: GoodsStock;
  /** the mayor's own news, oldest first (inbox.ts) */
  inbox?: InboxItem[];
  /** the inbox is read up to this time (ms epoch; absent: none of it) */
  inboxSeen?: number;
  /** game months the city has spent past the first facility threshold (facilities.ts: the grace, the complaints) */
  facilityMonths?: number;
  token: string; // secret, never sent except to its owner ('welcome', 'yardHello', 'resumed', 'resumeCode')
  /** opens this mayor on another device (shared/src/resume.ts), as secret as the token; absent until asked for */
  resumeCode?: string;
  name: string;
  /** city name: '' until the first claim, then defaulted from the nearest populated place; kept when claims are released */
  cityName: string;
  color: string;
  funds: number;
  chunks: string[]; // chunk keys "cx,cy"
  stats: PlayerStats;
  createdAt: number;
  lastSeen: number;
  /** when a natural disaster last struck the city (ms epoch); at most one an hour */
  lastDisaster?: number;
  /** city participates in the simulation (has built something; cleared when no zones/plants remain) */
  active: boolean;
  /** fraction of a dollar carried between ledger moves (funds only move in whole dollars) */
  fundsCarry?: number;
  /** operating result so far this game year, whole dollars actually moved (the sidebar's "last year") */
  /** money made since the last game month began (shown as last month's income) */
  yearIncome: number;
  /** the current game year's money so far, by budget line (fractional; rounded into the stats) */
  yearBook?: YearBook;
  /** the last completed years, oldest first, at most BUDGET_YEARS_SENT (the budget screen; every year is in history.db) */
  budgetHistory?: BudgetYear[];
}

/** A year's books so far, fractional. taxBy: the taxes by part (TaxBy), absent from a book opened before parts were
 *  kept (that year shows its taxes whole). */
export type YearBook = Record<MoneyLine, number> & { taxBy?: TaxBy };
export function emptyYearBook(): YearBook {
  const { year: _y, ...lines } = emptyBudgetYear(0);
  return { ...lines, taxBy: {} };
}
/** The running year book, created on first use. */
/** Where mayor p's city is, for its news: the middle of its first plot (none without a plot). */
export function cityPlace(p: Pick<PlayerRecord, 'chunks'>): { x: number; y: number } | undefined {
  const [cx, cy] = (p.chunks?.[0] ?? '').split(',').map(Number);
  return Number.isInteger(cx) && Number.isInteger(cy) ? { x: cx * CHUNK + CHUNK / 2, y: cy * CHUNK + CHUNK / 2 } : undefined;
}
/** News of p's city as a whole (a milestone): a click on it goes to the city. */
export const atCity = (p: Pick<PlayerRecord, 'chunks'>): { at?: { x: number; y: number } } => {
  const at = cityPlace(p);
  return at ? { at } : {};
};

export const bookOf = (p: PlayerRecord): YearBook => (p.yearBook ??= emptyYearBook());
export function roundedYear(book: YearBook, year: number): BudgetYear {
  const y = emptyBudgetYear(year);
  for (const k of [...INCOME_LINES, ...EXPENSE_LINES]) y[k] = Math.round(book[k] ?? 0);
  const by = book.taxBy && roundTaxBy(book.taxBy, y.taxes);
  if (by) y.taxBy = by;
  return y;
}

/** A city's taxes a year and where they come from (TaxBy): homes (res), jobs in shops, factories and civic buildings
 *  (8 a zone population unit), a seaport's industry exports, each at the base rate, and Mars mission control's share
 *  of industry's (its factories' and their exports); then the city hall's bonus, the
 *  comms satellite's (on the base and the hall's) and crime's loss (on all of it), so the parts add up to the total. */
export function taxParts(
  c: { R: number; C: number; I: number; civicJobs: number; seaport: boolean; mission?: boolean },
  hall: boolean,
  crimeLoss: number,
  comms: number,
): { total: number; parts: TaxBy } {
  const rate = TAX_RATE * TAX_MULT;
  const res = c.R * rate,
    com = c.C * 8 * rate,
    ind = c.I * 8 * rate,
    civic = c.civicJobs * 8 * rate,
    port = c.seaport ? c.I * 8 * SEAPORT_IND_TAX_BOOST * rate : 0,
    mission = c.mission ? (ind + port) * MISSION_IND_TAX_BOOST : 0;
  const base = res + com + ind + civic + port + mission;
  const hallTax = hall ? base * CITYHALL_TAX_BONUS : 0;
  const commsTax = (base + hallTax) * comms;
  const crime = -(base + hallTax + commsTax) * crimeLoss;
  return { total: base + hallTax + commsTax + crime, parts: { res, com, ind, civic, port, mission, hall: hallTax, comms: commsTax, crime } };
}
/** Book a month's share of the taxes by part (earn books the total on the taxes line). A book opened before parts
 *  were kept with taxes in it already gets none this year: it shows its taxes whole. */
export function bookTaxParts(p: PlayerRecord, parts: TaxBy, share: number): void {
  const book = bookOf(p);
  if (!book.taxBy) {
    if (book.taxes > 0) return;
    book.taxBy = {};
  }
  for (const k of TAX_PARTS) {
    const v = (parts[k] ?? 0) * share;
    if (v !== 0 && Number.isFinite(v)) book.taxBy[k] = (book.taxBy[k] ?? 0) + v;
  }
}
/** Close the game year `year` for a player: file it in the history and start a fresh book. */
export function closeYear(p: PlayerRecord, year: number): BudgetYear {
  const h = (p.budgetHistory ??= []);
  const closed = roundedYear(bookOf(p), year);
  h.push(closed);
  if (h.length > BUDGET_YEARS_SENT) h.splice(0, h.length - BUDGET_YEARS_SENT);
  p.yearBook = emptyYearBook();
  return closed;
}
/** The stats' view of the budget: the year so far plus the last few completed years. */
export function budgetStats(p: PlayerRecord, year: number): PlayerStats['budget'] {
  return { current: roundedYear(bookOf(p), year), years: (p.budgetHistory ?? []).slice(-BUDGET_YEARS_SENT) };
}

/**
 * The ledger: the only way money enters or leaves a city. Every caller names the budget line, so the
 * books always add up. Amounts are >= 0 and may be fractional (monthly shares of yearly figures):
 * funds move in whole dollars through a carried fraction. Funds never go below $0. Both return the
 * whole dollars actually moved. The only things that set funds outright are a fresh start and the
 * dev/test hook.
 */
export function earn(p: PlayerRecord, line: IncomeLine, amount: number): number {
  return move(p, line, amount);
}
export function spend(p: PlayerRecord, line: ExpenseLine, amount: number): number {
  return -move(p, line, -amount);
}
function move(p: PlayerRecord, line: MoneyLine, signed: number): number {
  if (!(Math.abs(signed) > 0)) return 0; // nothing, or NaN
  const book = bookOf(p);
  book[line] = (book[line] ?? 0) + Math.abs(signed); // a line added since this book was opened starts at 0
  const acc = (p.fundsCarry ?? 0) + signed;
  const whole = Math.trunc(acc);
  p.fundsCarry = acc - whole;
  const before = p.funds;
  p.funds = Math.max(0, p.funds + whole);
  p.stats.funds = p.funds;
  refreshLifeline(p);
  return p.funds - before;
}

export interface StateFile {
  version: 1;
  time: GameTime;
  players: PlayerRecord[];
  claims: [string, string][]; // chunkKey -> playerId
  /** world population history (WorldStats.history); absent in older saves */
  popHistory?: [number, number][];
  /** the climate model's state and its yearly warming history; absent in older saves */
  climate?: ClimateState;
  /** the world's research pool: all science ever produced (science.ts); absent in older saves */
  science?: number;
  climateHistory?: [number, number][];
  /** plots with a meltdown's fallout on them, and when it fell (ms epoch), until it has faded (sim.ts fadeFallout);
   *  absent in older saves */
  fallout?: [string, number][];
  /** Older saves: released plots that were still crumbling. Nothing decays any more; ignored on load. */
  ruins?: string[];
}

/** A mayor who never founded a city (no plots, no city name, nothing left behind) is forgotten after this many days
 *  away: most are visitors who looked and left, and every hello without a key makes one. */
export const PRUNE_VISITOR_DAYS = 3;
/** Any other mayor without plots after this many (their city was abandoned or released long ago). Mayors with plots,
 *  monuments, the founders of monuments, science contributors, admin-named mayors and mayors on the rover yard's
 *  leaderboards (a level solved: the rover levels' own page makes mayors without a city) are kept for good. */
export const PRUNE_MAYOR_DAYS = 60;
/** Has p solved a rover yard level (on its leaderboards)? */
const onYardBoards = (p: PlayerRecord): boolean => !!p.roverYard && Object.keys(p.roverYard).length > 0;
/** New mayors (a hello without a key) from one address: a few at once, then one every two minutes... */
const NEW_MAYORS_ADDR_BURST = 5;
const NEW_MAYORS_ADDR_PER_SEC = 1 / 120;
/** ...and from everywhere: bounds what a flood of hellos can add to the save (with PRUNE_VISITOR_DAYS, a few
 *  thousand records at most). */
const NEW_MAYORS_BURST = 60;
const NEW_MAYORS_PER_SEC = 1 / 30;
/** The yearly world histories (popHistory, climateHistory) keep at most this many points: past it, the older half is
 *  merged in pairs (old years get coarser; the World dialog draws 500). */
export const HISTORY_MAX_POINTS = 2000;

/** At most `max` points: while over, the older half's points are averaged in pairs (time and value, the value to
 *  `decimals` places); the newer half is kept as it is. */
export function compactHistory(points: [number, number][], max = HISTORY_MAX_POINTS, decimals = 0): [number, number][] {
  const f = 10 ** decimals;
  while (points.length > max) {
    const half = Math.floor(points.length / 2) & ~1;
    const merged: [number, number][] = [];
    for (let i = 0; i < half; i += 2) merged.push([(points[i][0] + points[i + 1][0]) / 2, Math.round(((points[i][1] + points[i + 1][1]) / 2) * f) / f]);
    points = [...merged, ...points.slice(half)];
  }
  return points;
}

/** `inherited`: zones and buildings already standing on the plot (left by an earlier city), now the claimant's. */
export type ClaimResult = { ok: true; cost: number; inherited: number } | { ok: false; msg: string };

const FIND_FREE_MAX_RADIUS = 40;
/** A random plot (findRandom) is looked for in the middle half of the map, between 45°S and 45°N (no Alaska, Siberia,
 *  Scandinavia or Patagonian ice)... */
const RANDOM_PLOT_MAX_LAT = 45;
/** ...with at least half of it land; failing that, any plot a city can be founded on. */
const RANDOM_PLOT_MIN_LAND = (CHUNK * CHUNK) / 2;
/** A random plot is picked up to this many times, to find one on the coast. */
export const RANDOM_PLOT_TRIES = 10;

/** Up to `tries` results of `pick`: the first that `good` accepts, else the last; null as soon as `pick` has none. */
export function firstPreferred<T>(pick: () => T | null, good: (t: T) => boolean, tries: number): T | null {
  let last: T | null = null;
  for (let k = 0; k < tries; k++) {
    last = pick();
    if (last === null || good(last)) return last;
  }
  return last;
}

export function sanitizeName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .trim()
    .slice(0, MAX_MAYOR_NAME);
  return s.length > 0 ? s : null;
}

export function sanitizeCityName(raw: unknown): string | null {
  if (typeof raw !== 'string') return null;
  const s = raw
    .replace(/[\u0000-\u001f\u007f-\u009f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, MAX_CITY_NAME)
    .trim();
  return s.length > 0 ? s : null;
}

export function emptyStats(funds: number): PlayerStats {
  return {
    funds,
    population: 0,
    resPop: 0,
    comPop: 0,
    indPop: 0,
    powerSupply: 0,
    powerDemand: 0,
    demand: { r: 0, c: 0, i: 0 },
    chunks: 0,
    lastIncome: 0,
    powerImported: 0,
    powerExported: 0,
    powerTradeNet: 0,
    fires: 0,
    fireStations: 0,
    neighbours: 0,
    railLinks: 0,
    railDemand: 0,
    crime: 0,
    policeStations: 0,
    specials: { stadium: 0, seaport: 0, airport: 0 },
    traffic: 0,
    peakPop: 0,
    nextMilestone: MILESTONE_BUILDINGS.cityhall.pop,
    unlocked: [],
    built: {},
    cityHall: 0,
    debt: 0,
    lifelineAvailable: false,
    budget: { current: emptyBudgetYear(START_YEAR), years: [] },
  };
}

export const NAMES_LOCKED_MSG = copy.mayors.namesLockedMsg;

/** Milestone buildings this player may build: reached by peak population, plus grandfathered; and what else is the
 *  city's own to unlock. */
export function unlockedOf(p: PlayerRecord): string[] {
  return [
    ...new Set([
      ...milestoneUnlocksFor(p.peakPop ?? 0),
      ...(p.grandfathered ?? []),
      ...(p.railLinked ? ['grandcentral'] : []),
      ...((p.citySci ?? 0) >= SCIENCE_MILESTONE.need ? [SCIENCE_MILESTONE.id] : []),
      ...(p.discovered ?? []),
      ...(p.moonBase ? [MOONBASE_MILESTONE.id] : []),
      // (the levels are the mayor's, kept through a fresh start: a new city's once it has sent a rover)
      ...(p.roverLaunched && baseTrained(p.roverYard) ? [TRAINING_MILESTONE.id] : []),
      ...marsStepIds(p.marsSteps ?? 0, p.marsBase),
      ...(p.marsBase ? [MARSBASE_MILESTONE.id] : []),
      ...marsPeopleSteps(p.marsPeople ?? 0).map((s) => s.id),
      ...(p.marsSteel ? [STEEL_MILESTONE.id] : []),
      ...(p.marsSustained ? [SUSTAINED_MILESTONE.id] : []),
      ...(p.helium3 ? [HELIUM3_MILESTONE.id] : []),
      ...(p.traded ? [TRADE_MILESTONE.id] : []),
      ...(p.fusionPower ? [FUSION_MILESTONE.id] : []),
      ...(p.roverLaunched ? [ROVER_LAUNCH_MILESTONE.id] : []),
      ...(p.marsDepot ? [DEPOT_MILESTONE.id] : []),
      ...(venusDone(p.fireLevel ?? 0) ? [VENUS_MILESTONE.id] : []),
      ...(fireHelicopters(p.fireLevel ?? 0) ? ['helibase'] : []),
      ...(p.sunWatch ? ['groundstation'] : []),
      ...(p.asteroidHit ? ['asteroidstone'] : []),
    ]),
  ];
}

/** The calendar month (at `at`) for seasonal buildings and ice (0 = January, UTC). SEASON_MONTH=1..12 pretends another month (tests, config.ts). */
export function seasonMonth(at = Date.now()): number {
  return config.seasonMonth !== null ? config.seasonMonth - 1 : new Date(at).getUTCMonth();
}

/** The city's unlocks in the order it got them: kept in p.unlockOrder; one taken back (a fresh start, a Moon reset)
 *  leaves it, and goes to the end when won again. A save from before it was kept starts in unlockedOf's order. */
export function orderUnlocks(p: PlayerRecord): string[] {
  const now = unlockedOf(p);
  const have = new Set(now);
  const order = (p.unlockOrder ?? []).filter((id) => have.delete(id));
  for (const id of now) if (have.has(id)) order.push(id);
  p.unlockOrder = order;
  return [...order];
}

/** The goods its industry makes as its mayor sees them (PlayerStats.made), after they changed. */
export function madeStats(p: PlayerRecord): void {
  const made: NonNullable<PlayerStats['made']> = {};
  for (const id of MADE_GOOD_IDS) {
    const t = p.goods?.[id] ?? 0,
      day = Math.round(madeDay(id, p.stats.indPop ?? 0));
    if (t > 0 || day > 0) made[id] = { t: Math.floor(t + 1e-6), day };
  }
  p.stats.made = Object.keys(made).length ? made : undefined;
}
/** The steel a rocket for mission `kind` takes, tonnes. */
const steelFor = (kind: MissionKind): number => config.launchSteel ?? launchSteelT(kind);
const hydrogenFor = (kind: MissionKind, load: Manifest, crew: number): number =>
  config.launchFuel ? launchHydrogenKg(kind, load, crew) : (load.hydrogen ?? 0);
/** Why p's city has too little steel or hydrogen (the rocket's own, and what is aboard) or glass to launch mission `kind`,
 *  or null. */
export function rocketShort(p: PlayerRecord, kind: MissionKind, load: Manifest = {}, crew = 0): string | null {
  const steel = steelFor(kind) + (load.steel ?? 0),
    hydrogen = hydrogenFor(kind, load, crew);
  if ((p.goods?.steel ?? 0) < steel - 1e-6) return copy.market.launchNeedsSteel(GOODS.steel.fmt(steel));
  if ((p.goods?.glass ?? 0) < (load.glass ?? 0) - 1e-6) return copy.market.notInStock;
  return (p.goods?.hydrogen ?? 0) < hydrogen - 1e-6 ? copy.market.launchNeedsHydrogen(GOODS.hydrogen.fmt(hydrogen)) : null;
}
/** Its rocket's steel and fuel, and the goods aboard that aren't free, out of p's stock. */
export function useGoods(p: PlayerRecord, kind: MissionKind, load: Manifest = {}, crew = 0): void {
  p.goods = addGood(p.goods, 'steel', -steelFor(kind));
  p.goods = addGood(p.goods, 'hydrogen', -hydrogenFor(kind, load, crew));
  for (const id of [...SPACE_GOOD_IDS, ...MATERIAL_IDS]) if (load[id] && id !== 'hydrogen' && !GOODS[id].free) p.goods = addGood(p.goods, id, -load[id]!);
  madeStats(p);
}
/** Recompute the milestone part of a player's stats from their record. */
/** p's Mars base can take a crew: the Mars base milestone (marsmilestone.ts), for good. False when p has it already,
 *  or is a monument. */
export function grantMarsBase(p: PlayerRecord): boolean {
  if (p.monument || p.marsBase) return false;
  p.marsBase = true;
  refreshMilestoneStats(p);
  return true;
}

/** p's Mars base reached step `k` (marsmilestone.ts MARS_STEPS, from 0), with those before it: those milestones, for
 *  good. The steps newly reached (none when p had them, or is a monument). */
export function grantMarsStep(p: PlayerRecord, k: number): number[] {
  const had = p.marsBase ? MARS_STEPS.length : (p.marsSteps ?? 0);
  if (p.monument || k < had || k >= MARS_STEPS.length) return [];
  p.marsSteps = k + 1;
  refreshMilestoneStats(p);
  return Array.from({ length: k + 1 - had }, (_, i) => had + i);
}

/** p's Mars base has had `people` housed at once: the steps of the population ladder (marsmilestone.ts MARS_PEOPLE) up
 *  to it, for good. Those newly reached (none when p had them, or is a monument). */
export function grantMarsPeople(p: PlayerRecord, people: number): MarsPeopleStep[] {
  const had = p.marsPeople ?? 0;
  const got = marsPeopleSteps(people).filter((s) => s.people > had);
  if (p.monument || !got.length) return [];
  p.marsPeople = got.at(-1)!.people;
  refreshMilestoneStats(p);
  return got;
}

/** A dome of p's Mars base has sustained itself: that milestone, for good. Whether it is new. */
export function grantMarsSustained(p: PlayerRecord): boolean {
  if (p.monument || p.marsSustained) return false;
  p.marsSustained = true;
  refreshMilestoneStats(p);
  return true;
}

/** The workshop of p's Mars base made the first steel there: that milestone, for good. Whether it is new. */
export function grantMarsSteel(p: PlayerRecord): boolean {
  if (p.monument || p.marsSteel) return false;
  p.marsSteel = true;
  refreshMilestoneStats(p);
  return true;
}

export function refreshMilestoneStats(p: PlayerRecord): void {
  const peak = p.peakPop ?? 0;
  const s = p.stats;
  s.peakPop = peak;
  s.nextMilestone = nextMilestone(peak)?.pop ?? null;
  s.unlocked = orderUnlocks(p);
  s.inSeason = seasonalInSeason(seasonMonth());
  refreshLifeline(p);
}

/**
 * A lifeline is repaid from surplus months only: a share (LIFELINE_REPAY_SHARE, at least $1) of the
 * month's operating result, until cleared; loss months leave the debt alone.
 */
export function repayLifeline(p: PlayerRecord, monthNet: number): { repaid: number; cleared: boolean } {
  if (monthNet <= 0 || (p.debt ?? 0) <= 0) return { repaid: 0, cleared: false };
  const repaid = Math.min(p.debt!, Math.max(1, Math.ceil(monthNet * LIFELINE_REPAY_SHARE)));
  p.debt = p.debt! - repaid;
  spend(p, 'repaid', repaid);
  const cleared = p.debt <= 0;
  if (cleared) p.debt = 0;
  refreshLifeline(p);
  return { repaid, cleared };
}

/** Lifeline status in stats: what is owed, and whether a new lifeline can be taken now. */
export function refreshLifeline(p: PlayerRecord): void {
  p.stats.debt = p.debt ?? 0;
  p.stats.lifelineAvailable = p.chunks.length > 0 && p.funds < LIFELINE_MAX_FUNDS && lifelineDebtOk(p);
}

/** Debt rule for a new lifeline: nothing owed, or an early city that stays within LIFELINE_MAX_DEBT. */
export function lifelineDebtOk(p: PlayerRecord): boolean {
  const debt = p.debt ?? 0;
  if (debt <= 0) return true;
  return (p.peakPop ?? 0) < LIFELINE_EARLY_PEAK_POP && debt + LIFELINE_AMOUNT <= LIFELINE_MAX_DEBT;
}

export class Players {
  readonly players = new Map<string, PlayerRecord>();
  readonly claims = new Map<string, string>();
  /** plots that are farms (chunk key -> the farmer's id; farms.ts): not claims, nor free */
  readonly farms = new Map<string, string>();
  time: GameTime = { year: START_YEAR, month: 0, step: 0 };
  /** a city is gone (released, abandoned) or retired (`monument`, its new record): its Moon base hears (moonbases.ts) */
  cityEnded: (p: PlayerRecord, monument: PlayerRecord | null) => void = () => {};
  /** world population once a game year: [year, people] (see recordPopulation) */
  popHistory: [number, number][] = [];
  /** the world's climate (shared/src/climate.ts), stepped once a game year, and its warming once a year */
  climate: ClimateState = startClimate();
  /** the world's research pool: all science ever produced (science.ts) */
  science = 0;
  climateHistory: [number, number][] = [];
  /** plot (chunk key) -> when a meltdown's fallout last fell on it (ms epoch), until it has all faded (sim.ts fadeFallout) */
  readonly fallout = new Map<string, number>();
  /** state changed since last save: saved within seconds (persist.ts) */
  dirty = false;
  /** the simulation moved on or a mayor was seen since the last save (time, funds, stats, lastSeen): saved at a slower,
   *  bounded pace (persist.ts STATE_PROGRESS_MS), and always on shutdown */
  progress = false;
  /** bumped whenever the claims map changes (consumers cache per version: neighbours, rail networks) */
  claimsVersion = 0;
  /** length of an abandonment "day" in ms (ABANDON_DAY_MS, config.ts; tests shorten it) */
  get dayMs(): number {
    return config.abandonDayMs;
  }
  private neighbourCache = new Map<string, Set<string>>();
  private neighbourCacheVersion = -1;
  /** new mayors (allowNew): a bucket per address that made one lately, and one for everyone */
  private readonly newByAddr = new Map<string, TokenBucket>();
  private readonly newAll = new TokenBucket(NEW_MAYORS_BURST, NEW_MAYORS_PER_SEC);

  constructor(
    private readonly world: World,
    private readonly places: Places,
  ) {}

  create(name?: string | null): PlayerRecord {
    const id = crypto.randomUUID();
    const now = Date.now();
    const p: PlayerRecord = {
      id,
      token: crypto.randomBytes(16).toString('hex'),
      name: name ?? copy.mayors.create.mayor(crypto.randomBytes(2).toString('hex').toUpperCase()),
      cityName: '',
      color: colorForId(id),
      funds: STARTING_FUNDS,
      chunks: [],
      stats: emptyStats(STARTING_FUNDS),
      createdAt: now,
      lastSeen: now,
      active: false,
      yearIncome: 0,
      marsDepot: false,
    };
    this.players.set(id, p);
    this.dirty = true;
    return p;
  }

  /** May `addr` (the socket's address) have a new mayor now? Takes one from its rate limits if so (NEW_MAYOR_LIMIT,
   *  config.ts). */
  allowNew(addr: string, now = Date.now()): boolean {
    if (!config.newMayorLimit) return true;
    const mine = this.newByAddr.get(addr);
    if ((mine && !mine.has(now)) || !this.newAll.has(now)) return false;
    if (this.newByAddr.size >= 1000) for (const [k, b] of this.newByAddr) if (b.full(now)) this.newByAddr.delete(k);
    const b = mine ?? new TokenBucket(NEW_MAYORS_ADDR_BURST, NEW_MAYORS_ADDR_PER_SEC, now);
    this.newByAddr.set(addr, b);
    b.take(now);
    this.newAll.take(now);
    return true;
  }

  /**
   * Forget mayors away too long with nothing to keep (PRUNE_VISITOR_DAYS, PRUNE_MAYOR_DAYS): every hello without a
   * key makes a mayor, so the save would only grow. Mayors playing now are never away that long (the client pings
   * every 20 s and every message counts). Returns how many were forgotten. Inbox news too old to keep goes too.
   */
  prune(now = Date.now()): number {
    const founders = new Set<string>();
    for (const p of this.players.values()) if (p.monument) founders.add(p.monument.founderId);
    const farmers = new Set(this.farms.values());
    let n = 0;
    for (const p of this.players.values()) if (trimInbox(p, now)) this.dirty = true; // (news too old to keep)
    for (const p of this.players.values()) {
      if (p.chunks.length > 0 || p.monument || founders.has(p.id) || (p.science ?? 0) > 0 || p.namesLocked || onYardBoards(p) || farmers.has(p.id)) continue;
      const visitor = !p.cityName && !p.leftPlots && !p.notice;
      if (now - p.lastSeen < (visitor ? PRUNE_VISITOR_DAYS : PRUNE_MAYOR_DAYS) * this.dayMs) continue;
      this.players.delete(p.id);
      n++;
    }
    if (n > 0) this.dirty = true;
    return n;
  }

  /** The mayor with this id and key, without touching them (a notification sign-up names its mayor this way). */
  verify(id: unknown, token: unknown): PlayerRecord | null {
    if (typeof id !== 'string' || typeof token !== 'string') return null;
    const p = this.players.get(id);
    return p && !p.monument && p.token === token ? p : null;
  }

  /** Remember the browser the mayor plays from (the latest only). */
  noteUserAgent(p: PlayerRecord, ua: string): void {
    if (!ua || p.userAgent === ua) return;
    p.userAgent = ua;
    this.dirty = true;
  }

  resume(id: unknown, token: unknown): PlayerRecord | null {
    if (typeof id !== 'string' || typeof token !== 'string') return null;
    const p = this.players.get(id);
    if (!p || p.token !== token) return null;
    p.lastSeen = Date.now();
    this.progress = true;
    return p;
  }

  /** The mayor's resume code, made if they have none. */
  resumeCodeOf(p: PlayerRecord): string {
    if (!p.resumeCode) {
      p.resumeCode = resumeCodeFrom(crypto.randomBytes(RESUME_CODE_LENGTH));
      this.dirty = true;
    }
    return p.resumeCode;
  }

  /** A new resume code and a new token: neither the old code nor a device signed in till now opens the mayor. */
  renewSecrets(p: PlayerRecord): void {
    delete p.resumeCode;
    p.token = crypto.randomBytes(16).toString('hex');
    this.resumeCodeOf(p);
    this.dirty = true;
  }

  /** Whose resume code this is, as typed. */
  byResumeCode(text: string): PlayerRecord | null {
    const code = readResumeCode(text);
    if (code) for (const p of this.players.values()) if (p.resumeCode === code && !p.monument) return p;
    return null;
  }

  /** Rename the mayor; false when the admin has locked this player's names. */
  rename(p: PlayerRecord, name: string): boolean {
    if (p.namesLocked) return false;
    p.name = name;
    this.dirty = true;
    return true;
  }

  /** Mark the player as seen now (any message from their socket). */
  touch(p: PlayerRecord): void {
    p.lastSeen = Date.now();
    this.progress = true;
  }

  /** Whole days since the owner was last seen (0 while online, since every message touches lastSeen). */
  idleDays(p: PlayerRecord, now = Date.now()): number {
    return Math.max(0, Math.floor((now - p.lastSeen) / this.dayMs));
  }

  // ---- city names ----

  /** True if another player (not `except`) already uses this city name (case-insensitive). */
  cityNameTaken(name: string, except?: PlayerRecord): boolean {
    const key = name.toLowerCase();
    for (const q of this.players.values()) if (q !== except && q.cityName.toLowerCase() === key) return true;
    return false;
  }

  /** `name`, else "New name", else "name 2", "name 3", ... whichever is free. */
  private uniqueCityName(name: string, except?: PlayerRecord): string {
    if (!this.cityNameTaken(name, except)) return name;
    const alt = copy.mayors.uniqueCityName.newText(name).slice(0, MAX_CITY_NAME).trim();
    if (!this.cityNameTaken(alt, except)) return alt;
    for (let n = 2; ; n++) {
      const suffix = ` ${n}`;
      const cand = `${name.slice(0, MAX_CITY_NAME - suffix.length)}${suffix}`;
      if (!this.cityNameTaken(cand, except)) return cand;
    }
  }

  /** Default city name for a city founded on chunk (cx,cy): nearest populated place, made unique. */
  /** The colour of p's bike lanes (a road set), one for the whole city: decided from the country of the place their
   *  first plot is named after (shared bikeSetForCountry) and kept (p.bikeSet); green until they have a plot. */
  bikeSetOf(p: PlayerRecord): RoadSet {
    if (p.bikeSet) return p.bikeSet;
    const first = p.chunks[0];
    if (!first) return 1;
    const c = parseChunkKey(first);
    p.bikeSet = bikeSetForCountry(this.places.nearestPlace(c.cx * CHUNK + CHUNK / 2, c.cy * CHUNK + CHUNK / 2)?.country);
    this.dirty = true;
    return p.bikeSet;
  }

  defaultCityName(cx: number, cy: number, except?: PlayerRecord): string {
    const x = cx * CHUNK + CHUNK / 2,
      y = cy * CHUNK + CHUNK / 2;
    const base = this.places.nearestName(x, y) ?? copy.mayors.defaultCityName.settlement(cx, cy);
    return this.uniqueCityName(sanitizeCityName(base) ?? copy.mayors.defaultCityName.settlement(cx, cy), except);
  }

  renameCity(p: PlayerRecord, name: string): { ok: true } | { ok: false; msg: string } {
    if (p.namesLocked) return { ok: false, msg: NAMES_LOCKED_MSG };
    if (this.cityNameTaken(name, p)) return { ok: false, msg: copy.mayors.renameCity.thereAlreadyCityCalled(name) };
    p.cityName = name;
    this.dirty = true;
    return { ok: true };
  }

  publicOf(p: PlayerRecord): PlayerPublic {
    return { id: p.id, name: p.name, color: p.color, cityName: p.cityName };
  }

  ownerOf(cx: number, cy: number): PlayerRecord | undefined {
    const id = this.claims.get(chunkKey(cx, cy));
    return id === undefined ? undefined : this.players.get(id);
  }

  ownsChunk(p: PlayerRecord, cx: number, cy: number): boolean {
    return this.claims.get(chunkKey(cx, cy)) === p.id;
  }

  /** Unclaimed and at least `minLand` land tiles (defaults to the stricter founding-plot rule). */
  isClaimable(cx: number, cy: number, minLand = MIN_LAND_TILES_FIRST_CLAIM): boolean {
    return (
      this.world.validChunk(cx, cy) && !this.claims.has(chunkKey(cx, cy)) && !this.farms.has(chunkKey(cx, cy)) && this.world.hasEnoughLand(cx, cy, minLand)
    );
  }

  /**
   * Claim a chunk. The first claim is free; later ones cost claimCost(owned) (escalating) and must be
   * 4-adjacent to a chunk the player already owns. Whatever stands on a released plot comes with it, as it is
   * and at no extra cost; the city starts simulating right away if that includes a zone or building.
   */
  claim(p: PlayerRecord, cx: number, cy: number): ClaimResult {
    if (!this.world.validChunk(cx, cy)) return { ok: false, msg: copy.mayors.claim.invalidChunk };
    const key = chunkKey(cx, cy);
    if (this.claims.has(key)) {
      return { ok: false, msg: this.claims.get(key) === p.id ? copy.mayors.claim.youAlreadyOwnThisChunk : copy.mayors.claim.chunkAlreadyClaimed };
    }
    if (this.farms.has(key)) return { ok: false, msg: copy.farm.cant.farmLand };
    if (p.leftPlots && Date.now() >= p.leftPlots.until) {
      delete p.leftPlots;
      this.dirty = true;
    }
    if (p.leftPlots?.keys.includes(key)) {
      const days = Math.max(1, Math.ceil((p.leftPlots.until - Date.now()) / this.dayMs));
      return {
        ok: false,
        msg: copy.mayors.claim.youLeftThisPlotWhen(days),
      };
    }
    const minLand = minLandToClaim(p.chunks.length);
    if (!this.world.hasEnoughLand(cx, cy, minLand)) {
      const land = this.world.landCount(cx, cy).toLocaleString('en-US');
      return {
        ok: false,
        msg: p.chunks.length === 0 ? copy.mayors.claim.notEnoughLandHereFound(minLand, land) : copy.mayors.claim.notEnoughLandHere(minLand, land),
      };
    }
    if (p.chunks.length >= MAX_CHUNKS_PER_PLAYER) return { ok: false, msg: copy.mayors.claim.yourCityAtMaximumPlots(MAX_CHUNKS_PER_PLAYER) };
    let cost = 0;
    if (p.chunks.length > 0) {
      const adjacent = p.chunks.some((k) => {
        const c = parseChunkKey(k);
        return Math.abs(c.cx - cx) + Math.abs(c.cy - cy) === 1;
      });
      if (!adjacent) return { ok: false, msg: copy.mayors.claim.newChunksMustBeAdjacent };
      cost = claimCost(p.chunks.length);
      if (p.funds < cost) return { ok: false, msg: copy.mayors.claim.notEnoughFunds(p.chunks.length + 1, cost) };
    }
    if (cost > 0) spend(p, 'plots', cost);
    if (p.chunks.length === 0 && !p.cityName) p.cityName = this.defaultCityName(cx, cy, p);
    p.chunks.push(key);
    p.stats.chunks = p.chunks.length;
    p.stats.funds = p.funds;
    this.claims.set(key, p.id);
    const inherited = this.zoneCentres(cx, cy);
    if (inherited > 0) p.active = true;
    this.claimsVersion++;
    this.dirty = true;
    return { ok: true, cost, inherited };
  }

  /** Zones and buildings (their centre tiles) standing in a chunk. */
  zoneCentres(cx: number, cy: number): number {
    const t = this.world.tiles;
    let n = 0;
    for (let dy = 0; dy < CHUNK; dy++) {
      const row = (cy * CHUNK + dy) * this.world.W + cx * CHUNK;
      for (let dx = 0; dx < CHUNK; dx++) if (t[row + dx] & ZONEBIT) n++;
    }
    return n;
  }

  /**
   * Retire p's city as a monument: a new record (same mayor name, city name and colour, the city's stats as they
   * are now) takes over every plot and is frozen forever; p starts over with a fresh, empty account (starting
   * funds, no plots, no unlocks, no debt) and claims a new first plot like a new player. Returns the monument.
   */
  /**
   * Abandon p's city: every plot is released as it stands, for anyone to claim with its buildings; p starts over
   * like a new mayor (starting funds, lifeline debt written off, no unlocks) and can't claim those plots back for
   * ABANDON_RECLAIM_DAYS. Returns the plots.
   */
  abandon(p: PlayerRecord): { cx: number; cy: number }[] {
    p.leftPlots = { keys: [...p.chunks], until: Date.now() + ABANDON_RECLAIM_DAYS * this.dayMs };
    const released = this.release(p);
    this.resetForFreshStart(p);
    return released;
  }

  /** A mayor starting over: starting funds, no plots, no city name, no debt, milestones from zero. */
  private resetForFreshStart(p: PlayerRecord): void {
    p.chunks = [];
    p.cityName = '';
    p.funds = STARTING_FUNDS;
    p.debt = 0;
    p.peakPop = 0;
    p.grandfathered = [];
    p.announced = [];
    p.unlockOrder = [];
    delete p.facilityMonths;
    p.railLinked = false;
    delete p.moonBase; // (its base stays on the Moon: moonbases.ts)
    delete p.marsBase; // (its Mars base goes with the city: marsbase.ts cityEnded)
    delete p.marsSteps;
    delete p.marsPeople;
    delete p.marsSustained;
    delete p.marsSteel;
    delete p.helium3;
    delete p.traded;
    delete p.fuelled;
    delete p.fusionPower;
    delete p.sunWatch;
    delete p.asteroidHit;
    delete p.roverLiftoffAt; // (its space program goes with the city: launches.ts cityEnded)
    delete p.roverLaunched;
    delete p.marsDone; // (its Mars records go with the city: marsrovers.ts cityEnded)
    p.marsDepot = false;
    delete p.goods; // (its helium 3 would say it had mined some)
    delete p.bikeSet; // the next city decides its own
    delete p.fireLevel;
    p.citySci = 0;
    p.active = false;
    p.fundsCarry = 0;
    p.yearIncome = 0;
    delete p.yearBook;
    delete p.budgetHistory;
    p.stats = emptyStats(STARTING_FUNDS);
    this.dirty = true;
  }

  makeMonument(p: PlayerRecord): PlayerRecord {
    const now = Date.now();
    const m = this.create(p.name);
    Object.assign(m, {
      cityName: p.cityName,
      color: p.color,
      funds: p.funds,
      chunks: [...p.chunks],
      stats: { ...p.stats },
      peakPop: p.peakPop,
      grandfathered: p.grandfathered,
      announced: p.announced,
      unlockOrder: p.unlockOrder,
      railLinked: p.railLinked,
      citySci: p.citySci,
      ...(p.helium3 ? { helium3: true } : {}),
      ...(p.traded ? { traded: true } : {}),
      ...(p.fusionPower ? { fusionPower: true } : {}),
      ...(p.roverLaunched ? { roverLaunched: true } : {}),
      ...(p.fireLevel ? { fireLevel: p.fireLevel } : {}),
      namesLocked: true,
      createdAt: p.createdAt,
      lastSeen: now,
      monument: { at: now, population: p.stats.population, founderId: p.id },
    });
    m.token = crypto.randomBytes(16).toString('hex'); // nobody can log in as a monument
    for (const key of m.chunks) this.claims.set(key, m.id);
    this.cityEnded(p, m);
    this.resetForFreshStart(p);
    this.claimsVersion++;
    this.dirty = true;
    return m;
  }

  /**
   * Release every claim of an abandoned city. The player keeps funds and city name; stats reset to
   * an empty city. Tiles are left as they are: the next claimant gets them. Returns the released chunks.
   */
  release(p: PlayerRecord): { cx: number; cy: number }[] {
    if (p.chunks.length) this.cityEnded(p, null);
    delete p.moonBase;
    delete p.marsBase;
    delete p.marsSteps;
    delete p.marsPeople;
    delete p.marsSustained;
    delete p.marsSteel;
    const out: { cx: number; cy: number }[] = [];
    for (const key of p.chunks) {
      if (this.claims.get(key) === p.id) this.claims.delete(key);
      out.push(parseChunkKey(key));
    }
    p.chunks = [];
    delete p.bikeSet; // the next city decides its own
    delete p.fireLevel; // (its landers go with it: launches.ts cityEnded)
    p.active = false;
    p.fundsCarry = 0;
    p.yearIncome = 0;
    p.stats = emptyStats(p.funds);
    if (out.length > 0) this.claimsVersion++;
    this.dirty = true;
    return out;
  }

  // ---- neighbours: other players owning a chunk 8-adjacent to one of mine (cached per claimsVersion) ----

  neighboursOf(p: PlayerRecord): Set<string> {
    if (this.neighbourCacheVersion !== this.claimsVersion) {
      this.neighbourCache.clear();
      this.neighbourCacheVersion = this.claimsVersion;
    }
    let s = this.neighbourCache.get(p.id);
    if (s) return s;
    s = new Set();
    for (const key of p.chunks) {
      const { cx, cy } = parseChunkKey(key);
      for (let dy = -1; dy <= 1; dy++) {
        for (let dx = -1; dx <= 1; dx++) {
          if (!dx && !dy) continue;
          const id = this.claims.get(chunkKey(cx + dx, cy + dy));
          if (id !== undefined && id !== p.id) s.add(id);
        }
      }
    }
    this.neighbourCache.set(p.id, s);
    return s;
  }

  /** Nearest chunk a new mayor could found a city on (unclaimed, founding-plot land rule) to (cx,cy), by expanding
   *  square rings; null if none within the radius cap. */
  findFree(cx: number, cy: number): { cx: number; cy: number } | null {
    cx = Math.min(Math.max(Math.round(cx), 0), this.world.CX - 1);
    cy = Math.min(Math.max(Math.round(cy), 0), this.world.CY - 1);
    if (this.isClaimable(cx, cy)) return { cx, cy };
    for (let r = 1; r <= FIND_FREE_MAX_RADIUS; r++) {
      let best: { cx: number; cy: number; d: number } | null = null;
      for (let dy = -r; dy <= r; dy++) {
        const edgeRow = Math.abs(dy) === r;
        for (let dx = -r; dx <= r; dx += edgeRow ? 1 : 2 * r) {
          const x = cx + dx,
            y = cy + dy;
          if (!this.world.validChunk(x, y) || !this.isClaimable(x, y)) continue;
          const d = dx * dx + dy * dy;
          if (!best || d < best.d) best = { cx: x, cy: y, d };
        }
      }
      if (best) return { cx: best.cx, cy: best.cy };
    }
    return null;
  }

  /**
   * A random chunk a new mayor could found a city on, preferably on the coast: up to RANDOM_PLOT_TRIES picks
   * (randomPlot), the first that `coastal` says reaches the sea, else the last one.
   */
  findRandom(coastal: (cx: number, cy: number) => boolean, rand: () => number = Math.random): { cx: number; cy: number } | null {
    return firstPreferred(
      () => this.randomPlot(rand),
      (s) => coastal(s.cx, s.cy),
      RANDOM_PLOT_TRIES,
    );
  }

  /**
   * A random chunk a new mayor could found a city on: at least half land and between 45°S and 45°N if there is one,
   * else any with enough land there, else any at all; null if the world is full. Plots are weighted by
   * cos(latitude), the share of the globe they cover, so the pick is even over the Earth, not the stretched map.
   */
  private randomPlot(rand: () => number): { cx: number; cy: number } | null {
    const tiers: { minLand: number; anywhere: boolean }[] = [
      { minLand: RANDOM_PLOT_MIN_LAND, anywhere: false },
      { minLand: MIN_LAND_TILES_FIRST_CLAIM, anywhere: false },
      { minLand: MIN_LAND_TILES_FIRST_CLAIM, anywhere: true },
    ];
    for (const { minLand, anywhere } of tiers) {
      // weighted reservoir sampling (Efraimidis-Spirakis): the largest rand^(1/weight) wins
      let best: { cx: number; cy: number; key: number } | null = null;
      for (let cy = 0; cy < this.world.CY; cy++) {
        const lat = 90 - (((cy + 0.5) * CHUNK) / this.world.H) * 180;
        if (!anywhere && Math.abs(lat) > RANDOM_PLOT_MAX_LAT) continue;
        const weight = Math.max(1e-3, Math.cos((lat * Math.PI) / 180));
        for (let cx = 0; cx < this.world.CX; cx++) {
          if (!this.isClaimable(cx, cy, minLand)) continue;
          const key = Math.pow(rand(), 1 / weight);
          if (!best || key > best.key) best = { cx, cy, key };
        }
      }
      if (best) return { cx: best.cx, cy: best.cy };
    }
    return null;
  }

  claimInfo(cx: number, cy: number, p: PlayerRecord, now = Date.now()): ClaimInfo {
    const info: ClaimInfo = {
      cx,
      cy,
      ownerId: p.id,
      ownerName: p.name,
      cityName: p.cityName,
      color: p.color,
      pop: p.stats.population,
      idleDays: p.monument ? 0 : this.idleDays(p, now),
    };
    if (p.monument) info.monument = true;
    if (p.fireLevel) info.fireLevel = p.fireLevel;
    const yard = topLevel(p.roverYard);
    if (yard) info.yardLevel = yard;
    const stacks = p.stats.built?.terminal ? stacksOf(p.goods) : 0;
    if (stacks) info.stacks = stacks;
    return info;
  }

  claimInfosOf(p: PlayerRecord): ClaimInfo[] {
    const now = Date.now();
    return p.chunks.map((k) => {
      const c = parseChunkKey(k);
      return this.claimInfo(c.cx, c.cy, p, now);
    });
  }

  allClaims(): ClaimInfo[] {
    const out: ClaimInfo[] = [];
    const now = Date.now();
    for (const [key, id] of this.claims) {
      const p = this.players.get(id);
      if (!p) continue;
      const c = parseChunkKey(key);
      out.push(this.claimInfo(c.cx, c.cy, p, now));
    }
    return out;
  }

  /** World population now (every city with land, monuments not counted): one point of the history, once a game
   *  year. The server runs for months at 48 game years a day: past HISTORY_MAX_POINTS, old years are merged. */
  recordPopulation(): void {
    this.popHistory.push([this.time.year, this.worldPopulation()]);
    this.popHistory = compactHistory(this.popHistory);
  }

  /** People in every city with land (monuments not counted). */
  worldPopulation(): number {
    let pop = 0;
    for (const p of this.players.values()) if (p.chunks.length && !p.monument) pop += p.stats.population;
    return pop;
  }

  /** A world without history yet (new, or saved before the histories existed) starts them with a point for now. */
  seedHistories(): void {
    if (!this.popHistory.length) this.popHistory.push([this.time.year, this.worldPopulation()]);
    if (!this.climateHistory.length) this.climateHistory.push([this.time.year, Math.round(warming(this.climate) * 1000) / 1000]);
  }

  /** Measured emissions without stepping the climate (boot: so the stats have numbers before the first year ends). */
  measureClimate(built: Omit<Emissions, 'land'>, treeTiles: number): void {
    this.climate.forest ??= treeTiles * FOREST_MT_PER_TILE; // older saves start their forest as it stands
    this.climate.sources ??= { ...built, land: 0 };
  }

  /** A year of climate: this year's emissions from what stands in the world and the forests, then the warming point. */
  recordClimate(built: Omit<Emissions, 'land'>, treeTiles: number): void {
    this.measureClimate(built, treeTiles);
    const f = forestYear(this.climate.forest!, treeTiles);
    const sources: Emissions = { ...built, land: f.land };
    this.climate = { ...climateYear(this.climate, totalEmissions(sources)), forest: f.stock, sources };
    this.climateHistory.push([this.time.year, Math.round(warming(this.climate) * 1000) / 1000]);
    this.climateHistory = compactHistory(this.climateHistory, HISTORY_MAX_POINTS, 3);
  }

  serialize(): StateFile {
    return {
      version: 1,
      time: { ...this.time },
      players: [...this.players.values()],
      claims: [...this.claims.entries()],
      popHistory: this.popHistory,
      climate: this.climate,
      climateHistory: this.climateHistory,
      science: this.science,
      fallout: [...this.fallout.entries()],
    };
  }

  /** Load a state file; players saved by older versions get the new fields (cityName derived from their first chunk, lastSeen = now). */
  load(state: StateFile): void {
    this.time = { step: 0, ...state.time };
    this.science = Number.isFinite(state.science) && state.science! > 0 ? state.science! : 0;
    if (state.climate && Number.isFinite(state.climate.co2) && Number.isFinite(state.climate.temp))
      this.climate = {
        co2: state.climate.co2,
        temp: state.climate.temp,
        emissions: Number(state.climate.emissions) || 0,
        ...(Number.isFinite(state.climate.forest) ? { forest: state.climate.forest } : {}),
        ...(state.climate.sources ? { sources: state.climate.sources } : {}),
      };
    const points = (h: unknown): [number, number][] =>
      Array.isArray(h) ? h.filter((p) => Array.isArray(p) && Number.isFinite(p[0]) && Number.isFinite(p[1])) : [];
    this.climateHistory = compactHistory(points(state.climateHistory), HISTORY_MAX_POINTS, 3);
    this.popHistory = compactHistory(points(state.popHistory));
    this.fallout.clear();
    if (Array.isArray(state.fallout))
      for (const e of state.fallout) if (Array.isArray(e) && typeof e[0] === 'string' && Number.isFinite(e[1])) this.fallout.set(e[0], e[1]);
    const now = Date.now();
    const unnamed: PlayerRecord[] = [];
    for (const raw of state.players) {
      const legacy = raw as Partial<PlayerRecord>;
      const stats = { ...emptyStats(raw.funds), ...raw.stats };
      delete (stats as { neighbourDemand?: unknown }).neighbourDemand; // old saves: neighbour demand is gone
      delete (stats as { steel?: unknown }).steel; // (saves from before PlayerStats.made, Dec 21)
      if (stats.he3) {
        // old saves: the helium 3 market is gone
        const { kg, plants, fuel } = stats.he3;
        stats.he3 = { kg, plants, fuel };
      }
      stats.specials = { ...emptyStats(0).specials, ...raw.stats?.specials };
      stats.unlocked = Array.isArray(raw.stats?.unlocked) ? raw.stats.unlocked : [];
      stats.built = { ...raw.stats?.built };
      if (!raw.stats?.budget?.current) stats.budget = emptyStats(0).budget;
      const p: PlayerRecord = {
        ...raw,
        cityName: typeof legacy.cityName === 'string' ? legacy.cityName : '',
        lastSeen: typeof legacy.lastSeen === 'number' && Number.isFinite(legacy.lastSeen) ? legacy.lastSeen : now,
        chunks: Array.isArray(raw.chunks) ? raw.chunks : [],
        stats,
      };
      p.stats.funds = p.funds;
      p.stats.chunks = p.chunks.length;
      if ((p.yearBook && typeof p.yearBook.taxes !== 'number') || (p.yearBook as unknown as { upkeep?: unknown })?.upkeep !== undefined) delete p.yearBook; // older book shapes
      if (!Array.isArray(p.budgetHistory)) delete p.budgetHistory;
      if (p.yearBook?.taxBy !== undefined && (typeof p.yearBook.taxBy !== 'object' || p.yearBook.taxBy === null)) delete p.yearBook.taxBy;
      delete (p as { popHistory?: unknown }).popHistory; // briefly kept here before history.db
      // saves from before the helium 3 milestone: a city with helium 3 or a fusion plant has it (moonbases.ts: or a
      // base that mined some)
      const old = p as { he3?: number }; // (saves from before the goods market: helium 3 was all a city stocked)
      if ((old.he3 ?? 0) > 0) p.goods = addGood(p.goods, 'he3', old.he3!);
      delete old.he3;
      if ((p.goods?.he3 ?? 0) > 0 || p.grandfathered?.includes('fusion')) p.helium3 = true;
      // (saves from before Dec 22, when a drive goal unlocked the repair depot: the cities that had it keep it; every
      // record has it set from then on, so this is once)
      p.marsDepot ??= !!p.marsDone?.some((k) => DEPOT_OLD_GOALS.includes(k));
      loadInbox(p, now);
      this.players.set(p.id, p);
      if (!p.cityName && p.chunks.length > 0) unnamed.push(p);
    }
    for (const [key, id] of state.claims) if (this.players.has(id)) this.claims.set(key, id);
    for (const p of unnamed) {
      const c = parseChunkKey(p.chunks[0]);
      p.cityName = this.defaultCityName(c.cx, c.cy, p);
      this.dirty = true;
    }
    this.claimsVersion++;
  }
}
