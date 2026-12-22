// World geometry. The whole world is one tile grid, drawn as a planet in equirectangular projection (tile x ->
// longitude -180..180, y -> latitude 90..-90). Its size comes from the world itself (base.json, see
// docs/world-format.md): the server calls configureWorld() at boot, before it builds anything, and the client does
// the same with the size in the server's welcome. Until then these hold the generated Earth's size. They are live
// bindings: read them when needed, never copy them into a module-level constant.
export const CHUNK = 64; // tiles per chunk side; a chunk is also the unit players claim
/** The generated Earth's size: the default for worlds that don't say (and what the world generator makes). */
export const EARTH_W = 16384, // 8192 before the world reset
  EARTH_H = 8192;
/** The generated Moon's size, for the other worlds' pages (its own takes it from its server). */
export const MOON_W = 4096,
  MOON_H = 2048;
/** World sizes must be a multiple of this (a zoomed-out map region, shared/src/maptiles.ts). */
export const WORLD_SIZE_STEP = 256;
export let WORLD_W = EARTH_W; // tiles across
export let WORLD_H = EARTH_H; // tiles down
export let CHUNKS_X = WORLD_W / CHUNK; // 256 on the Earth
export let CHUNKS_Y = WORLD_H / CHUNK; // 128
/** Names the world's generated files (data/world-<tag>/) and is stamped into every save, so a save is never
 *  loaded into a world of another size. */
export let WORLD_TAG = `${WORLD_W}x${WORLD_H}`;

/** Set the world's size (once at boot, before anything size-dependent is built). Throws on a size the game can't
 *  use: both must be positive multiples of WORLD_SIZE_STEP. */
/** A world's size in tiles. */
export interface WorldSize {
  w: number;
  h: number;
}
/** The configured world's size (configureWorld): what size-aware helpers use when not given another world's. */
export const configuredSize = (): WorldSize => ({ w: WORLD_W, h: WORLD_H });

export function configureWorld(w: number, h: number): void {
  if (!Number.isInteger(w) || !Number.isInteger(h) || w <= 0 || h <= 0 || w % WORLD_SIZE_STEP || h % WORLD_SIZE_STEP)
    throw new Error(`world size ${w}x${h}: both sides must be positive multiples of ${WORLD_SIZE_STEP} tiles`);
  WORLD_W = w;
  WORLD_H = h;
  CHUNKS_X = w / CHUNK;
  CHUNKS_Y = h / CHUNK;
  WORLD_TAG = `${w}x${h}`;
}
export const TILE_PX = 16; // sprite size in tiles.png

// Economy
export const STARTING_FUNDS = 20000;
/** A city this big can be retired as a monument: frozen forever on the map, and its mayor starts over. */
export const MONUMENT_MIN_POP = 1_000_000;
/** Any city may be abandoned (its plots are released, buildings and all); under this many $ while owing a lifeline,
 *  the top bar suggests it. */
export const ABANDON_MAX_FUNDS = 100;
/** After abandoning, a mayor can't claim the plots they left for this many days (no free restart with the old town). */
export const ABANDON_RECLAIM_DAYS = 7;
/** Longest mayor and city names, in characters. */
export const MAX_MAYOR_NAME = 24;
export const MAX_CITY_NAME = 32;
// Claiming more plots: the first is free, then the price escalates geometrically with every plot you own
// (2nd $25,000, 3rd $43,750, 4th $76,563 ... 10th about $2.2M). Must be adjacent to one you own.
export const CLAIM_BASE_COST = 25000;
export const CLAIM_COST_GROWTH = 1.75;
/** Price of the next plot for a player who already owns `owned` plots (0 -> free). */
export function claimCost(owned: number): number {
  if (owned <= 0) return 0;
  return Math.round((CLAIM_BASE_COST * Math.pow(CLAIM_COST_GROWTH, owned - 1)) / 500) * 500;
}
/** A chunk needs at least this many non-water tiles (of 64x64 = 4096) to be claimed as an extra, adjacent plot.
 *  Low on purpose: buying a coastal strip next to your city is a fine choice. */
export const MIN_LAND_TILES_TO_CLAIM = 64;
/** A founding (first) plot needs much more land, so a new mayor can't get stuck on a sliver of coast: a quarter of
 *  the plot, i.e. a 32x32 block's worth. A small working city (coal plant 4x4, ~15-20 3x3 zones, roads and wires)
 *  needs ~300-400 tiles, and coastlines are ragged, so ~3x that. On the generated Earth this still leaves ~86% of the
 *  plots with any real land open to found on, and in plots at this level the biggest connected piece of land is
 *  almost always 500+ tiles (the land isn't scattered islets). Existing claims are never re-checked. */
export const MIN_LAND_TILES_FIRST_CLAIM = 1024;
/** Land tiles a chunk needs to be claimed by a player who already owns `owned` plots. */
export function minLandToClaim(owned: number): number {
  return owned <= 0 ? MIN_LAND_TILES_FIRST_CLAIM : MIN_LAND_TILES_TO_CLAIM;
}
export const MAX_CHUNKS_PER_PLAYER = 15; // a city is at most this many plots
export const TAX_RATE = 7; // percent, SimCity classic default
// Budget. The clock runs 24/7 (one game year every 60 real seconds), so income is scaled hard:
// a mid-size city nets roughly $8-12k per real hour while its mayor is online.
export const TAX_MULT = 0.1; // multiplier on the SimCity tax formula
// Yearly maintenance (charged monthly), SimCity-style: infrastructure costs money to keep.
export const UPKEEP_ROAD = 1; // per road tile per year
export const UPKEEP_RAIL = 2; // per rail tile per year
export const UPKEEP_BIKE_LANE = 3; // per road tile with bike lanes per year, instead of UPKEEP_ROAD
/** Bike trips (sim.ts tripChance): a zone whose route to jobs or homes runs on roads with bike lanes for at most
 *  BIKE_TRIP_MAX tiles sends BIKE_SHARE of its trips by bike (less in rain, snow or cold: bikeWeather), off the road. */
export const BIKE_TRIP_MAX = 20;
/** Walking (sim.ts tripMode): a zone whose route to jobs or homes is at most WALK_TRIP_MAX road tiles walks: its trips
 *  add no traffic at all. */
export const WALK_TRIP_MAX = 10;
export const BIKE_SHARE = 0.75;
/** Lots with a road with bike lanes this close (tiles from the lot's centre, a square) gain a step of land value. */
export const BIKE_LAND_VALUE_RANGE = 3;
export const UPKEEP_STATION = 100; // fire or police station per year
export const UPKEEP_COAL = 150; // per plant per year
export const UPKEEP_NUCLEAR = 300;
// A city whose mayor has been away this long is frozen: no growth or decline, no traffic, no taxes or
// upkeep, and fire can't spread into it. Its energy runs on: its plants power its own zones first and sell
// the surplus to neighbours, paid as power sold; it never buys, so zones its plants can't cover go dark
// (no money is lost while the mayor is away). It resumes where it was when the mayor returns (any
// message, incl. the client's 20 s ping, counts as presence).
export const CITY_FREEZE_MS = 15 * 60_000;
/**
 * Power is counted in units of one zone's need, shown as megawatts: 1 unit = 1 MW. That puts the plants close to
 * real ones (coal 400 MW, nuclear 1.2 GW: one reactor, a wind farm 40 MW, offshore wind 60 MW) and a city's use near
 * real electricity use per person (a zone houses a few hundred people).
 */
export const MW_PER_POWER_UNIT = 1;
/** The unit for a power amount in MW, and its size in MW. */
function powerUnit(mw: number): [string, number] {
  return Math.abs(mw) >= 1e6 ? ['TW', 1e6] : Math.abs(mw) >= 1e3 ? ['GW', 1e3] : ['MW', 1];
}
/** A number of MW in a given unit, without the unit: 400, 1.2, 19.2. */
function powerIn(mw: number, size: number): string {
  if (size === 1) return Math.round(mw).toLocaleString('en-US');
  const v = mw / size;
  return String(+v.toFixed(Math.abs(v) < 10 ? 2 : 1));
}
/** A power amount in units, as watts: "400 MW", "1.2 GW", "19.2 GW". */
export function fmtPower(units: number): string {
  const mw = units * MW_PER_POWER_UNIT,
    [unit, size] = powerUnit(mw);
  return `${powerIn(mw, size)} ${unit}`;
}
/** Two power amounts with the unit once, the larger one's: "120 / 400 MW", "0.8 / 1.2 GW". */
export function fmtPowerPair(a: number, b: number): string {
  const ma = a * MW_PER_POWER_UNIT,
    mb = b * MW_PER_POWER_UNIT,
    [unit, size] = powerUnit(Math.max(Math.abs(ma), Math.abs(mb)));
  return `${powerIn(ma, size)} / ${powerIn(mb, size)} ${unit}`;
}
export const POWER_PRICE_PER_UNIT = 1; // $ per unit (MW) per simulation step, paid by importer to exporter
export const LEADERBOARD_SIZE = 20;

// Abandonment: idle cities are shown as abandoned, then their plots become claimable again. Nothing decays:
// whoever claims a released plot gets everything built on it, at the normal plot price.
export const ABANDON_IDLE_DAYS = 30; // owner not seen for this long -> shown as abandoned
export const ABANDON_FREE_DAYS = 60; // ...and after this long the claims are released
// Nature returns: every REGROW_MS each rubble tile has REGROW_P chance of turning back into the landscape that
// was there before anyone built (dirt, forest, shore), except in cities whose mayor is playing right now.
// At 2% every 5 minutes a field of rubble is half gone after about 3 hours and nearly all gone in half a day.
export const REGROW_MS = 5 * 60_000;
export const REGROW_P = 0.02;
// Barely-started cities don't hold land for long: with fewer than SMALL_CITY_MAX_ITEMS things built
// (each zone/building counts once, each road/rail/power line/park tile once) and the mayor away for
// SMALL_CITY_RELEASE_MS, the plots are released for others to claim.
export const SMALL_CITY_MAX_ITEMS = 5;
export const SMALL_CITY_RELEASE_MS = 60 * 60_000;

// Rail links
export const RAIL_LINK_BOOST = 0.15; // commercial demand per rail-linked neighbour city (scaled by its pop)
export const RAIL_LINK_MAX = 0.5;

// Traffic (simplified Micropolis makeTraffic): serviced zones send short random drives along roads;
// road tiles accumulate density that decays, and are drawn light/heavy above thresholds.
// Trip odds per tick scale with the zone's size (a house street is quiet, towers are busy), and a zone
// with rail within TRAFFIC_RAIL_REACH tiles sends most of its trips by train instead.
export const TRAFFIC_MAX_STEPS = 16; // tiles per drive
/** The route check (server config routeCheck): how far a trip from a zone may go looking for jobs or homes, in road
 *  tiles; a rail tile costs RAIL_ROUTE_COST of one, so rail goes four times as far. A zone with no route this many
 *  checks in a row stops growing and shrinks. */
export const ROUTE_BUDGET = 50;
export const RAIL_ROUTE_COST = 0.25;
export const ROUTE_FAILS_TO_DECLINE = 3;
export const TRAFFIC_ADD = 8; // density added to each road tile driven over
/** RCI demand moves this share of the way to its newly computed value each tick (like Micropolis' valves, which
 *  accumulate rather than jump): most of a change settles within 10-15 simulation steps. */
export const DEMAND_SMOOTHING = 0.15;
export const TRAFFIC_DECAY = 0.8; // multiplier per tick
export const TRAFFIC_LIGHT = 80; // density >= -> light traffic tiles
export const TRAFFIC_HEAVY = 150; // density >= -> heavy traffic tiles
export const TRAFFIC_RAIL_SHARE = 0.7; // share of a rail-served zone's trips taken off the road
export const TRAFFIC_RAIL_REACH = 6; // a zone is rail-served when track is within this many tiles of its centre (a short walk to the line)

// Special buildings (all require power)
// Lifeline: a broke city (funds below LIFELINE_MAX_FUNDS, nothing owed) can take an interest-free loan,
// repaid automatically as a share of each step's surplus (nothing is taken in steps at a loss).
// Early cities (peak population below LIFELINE_EARLY_PEAK_POP) may take more while still repaying, as long as
// the total owed stays within LIFELINE_MAX_DEBT; bigger cities must repay before the next one.
export const LIFELINE_AMOUNT = 10_000;
export const LIFELINE_MAX_FUNDS = 1_000;
export const LIFELINE_REPAY_SHARE = 0.25;
export const LIFELINE_EARLY_PEAK_POP = 2_000;
export const LIFELINE_MAX_DEBT = 30_000;
export const CITYHALL_TAX_BONUS = 0.1; // +10% taxes with a powered city hall
export const CITYHALL_CRIME_FACTOR = 0.6; // crime x0.6 with a powered city hall
export const UPKEEP_CITYHALL = 200; // per year
/** Jobs in a powered city hall / observatory, in the units of a shop's or factory's workers (sim.ts: jobs, x8 against
 *  the homes; a full commercial zone has up to 5): they pull residents in and pay taxes like any jobs. */
export const CITYHALL_JOBS = 5;
export const OBSERVATORY_JOBS = 3;
/** A building counts as without power (stats.unpowered, the top bar's ⚡ button) only once it has had none for this
 *  many steps, so a new build waiting for its power line doesn't raise it (server config unpoweredWarnSteps). */
export const UNPOWERED_WARN_STEPS = 2 * 30; // two game months (STEPS_PER_MONTH)
export const UNPOWERED_LIST = 20; // stats.unpoweredAt: the top bar's button visits at most this many
export const UPKEEP_SCHOOL = 100;
export const UPKEEP_WIND = 10;
/** Share of a coal plant's upkeep it costs standing idle; the rest is fuel, paid in proportion to its load. */
export const COAL_FIXED_SHARE = 1 / 3;
/** The Emissions dialog ranks cities by what they emitted over this many game years. */
export const EMISSIONS_TOP_YEARS = 5;
export const UPKEEP_WIND_TURBINE = 2.5; // a quarter of a farm's
export const UPKEEP_OFFSHORE = 20; // (Dec 15; was 30: $10 a typical MW a year, dearer than wind on land, cheaper than coal)
export const UPKEEP_SOLAR = 10; // (Dec 15; was 15: $10 a typical MW a year, as offshore)
export const UPKEEP_TIDAL = 40; // a tidal power plant (discover.ts: the Moon)
export const UPKEEP_FUSION = 1000; // a fusion power plant (helium3.ts), its helium 3 not counted
export const UPKEEP_SPACEPORT = 2000; // the spaceport (discover.ts: the Moon)
export const SPACEPORT_IND_BOOST = 0.15; // aerospace jobs: industrial demand from a powered spaceport...
export const SPACEPORT_COM_BOOST = 0.15; // ... and commercial
/** Launch danger: within this many tiles of a spaceport's middle nobody wants to live or work. Zones there don't grow
 *  and slowly empty, as they would at strongly negative demand. */
export const SPACEPORT_DANGER_RANGE = 14;
/** Launch noise: lots within this many tiles of its middle lose two steps of land value. */
export const SPACEPORT_NOISE_RANGE = 28;
export const UPKEEP_UNIVERSITY = 300;
export const GRAND_CENTRAL_RANGE = 20; // zones within this many tiles of a powered Grand Central count as rail-served
export const GRAND_CENTRAL_RAIL_BOOST = 1.5; // rail-link demand multiplier for a city with a powered Grand Central
export const UPKEEP_GRANDCENTRAL = 200; // per year
export const UPKEEP_TERMINAL = 500; // per year (the container terminal: terminal.ts)
export const UNIVERSITY_POLICE_FACTOR = 2; // police stations in a city with a powered university cover twice the range
export const UNIVERSITY_RANGE = 12; // a powered university raises land value within this range
export const OBSERVATORY_RANGE = 12; // a powered observatory (the science milestone's landmark) raises land value within this range
export const UPKEEP_OBSERVATORY = 150; // per year
export const MUSEUM_RANGE = 12; // a powered Moon rock museum (the Moon base milestone's reward) raises land value within this range
export const UPKEEP_MUSEUM = 200; // per year
export const UPKEEP_HELIBASE = 6_250; // per year (Dec 21: 300 → 50,000 → cut 75%; Dec 22: halved)
export const HELIPORTS_MAX = 3; // a city
export const HELIPORT_EXTRA_RANGE = 2; // a powered one covers what's around it as a fire station does, this many tiles further
export const UPKEEP_DEPOT = 6_250; // per year (Dec 21: 300 → 50,000 → cut 75%; Dec 22: halved; as the heliport) (the repair depot: shared/src/depot.ts)
export const MUSEUM_COM_BOOST = 0.1; // tourists: commercial demand from a powered Moon rock museum
export const MISSION_IND_TAX_BOOST = 0.05; // industry pays this much more tax with a powered Mars mission control (the Mars base milestone's reward; one counts)
export const UPKEEP_MISSION_CONTROL = 300; // per year
export const UNIVERSITY_IND_BOOST = 0.1;
export const CHRISTMAS_TREE_RANGE = 6; // a powered Christmas tree raises land value within this Chebyshev range
export const SCHOOL_RANGE = 16; // a powered school raises land value within this Chebyshev range (and covers homes: facilities.ts)
export const STADIUM_RES_BOOST = 0.15; // residential demand per powered stadium (cap 1 stadium counts)
export const SEAPORT_IND_TAX_BOOST = 0.2; // industry pays this much more tax with a powered seaport (needs water within 6 tiles; one counts)
export const AIRPORT_COM_BOOST = 0.2; // commercial demand per powered airport
export const POLICE_RANGE = 14; // Chebyshev tiles covered by a powered police station
export const CRIME_PER_POP = 1 / 60_000; // city crime level (crime.ts) before a city hall and police: min(1, population * CRIME_PER_POP); moderate (0.25) at 15,000 people, high (0.5) at 30,000

// Presence
export const PRESENCE_INTERVAL_MS = 500; // server broadcast cadence
export const PRESENCE_MAX = 200; // max players in one presence frame
export const LEADERBOARD_PUSH_TICKS = 10; // broadcast top list every N ticks if changed

// Fire (simplified Micropolis doFire): per-tick probabilities
// Tuned so an uncovered fire is roughly self-limiting (R0 ~ 1.5) and a covered one dies out (R0 < 0.5):
// R0 = 4 neighbours * spread / burnout.
export const FIRE_SPREAD_P = 1 / 16; // per burning tile, per burnable neighbour
export const FIRE_BURNOUT_P = 1 / 6; // burning tile -> rubble, no station in range
export const FIRE_BURNOUT_P_COVERED = 1 / 3; // ...with a powered fire station in range
export const FIRE_STATION_RANGE = 12; // Chebyshev distance from the station centre
/** A wildfire (the disaster) surges at first: for this long its city's fires spread WILDFIRE_SPREAD_P, burn out
 *  only WILDFIRE_BURNOUT_P of the time, and fire stations can't hold them back; then the usual rules take over. */
export const WILDFIRE_SURGE_MS = 60_000;
export const WILDFIRE_SPREAD_P = 3 / 16;
export const WILDFIRE_BURNOUT_P = 1 / 12;
// The world clock never stops, so outbreaks are rare in real time (~1 per 105 real minutes for a 30-zone
// city) and only happen while the owner is online (lastSeen within FIRE_OWNER_ONLINE_MS), so nobody
// comes back to a city that burnt down while they slept.
export const FIRE_OUTBREAK_BASE_P = 0.0008; // per city per tick at ~30 zones; scales with sqrt(zones/30)
export const FIRE_OWNER_ONLINE_MS = 60_000;
/** Chance that an outbreak inside a powered fire station's range never starts (it is put out at once). */
export const FIRE_PREVENTED_P = 0.95;

// Time: the simulation takes a step every TICK_MS (slowed from 2 s on 2026-10-28: the game felt easy past the
// early stage). Growth, traffic, fires, taxes and upkeep all run per step. The calendar is slower: a game month
// every STEPS_PER_MONTH steps, so a game year takes 30 real minutes (an hour until 2026-11-26, a minute before
// the 2x world).
// Money constants named "a year" below are per 12 steps (one real minute); a game year is STEPS_PER_MONTH times
// as long, so its budget shows that many times more (gameYearAmount).
export const TICK_MS = 5000;
export const STEPS_PER_MONTH = 30;
/** What an amount given per 12 steps (the money constants) comes to over a game year. */
export const gameYearAmount = (per12Steps: number): number => per12Steps * STEPS_PER_MONTH;
export const START_YEAR = 1900;

// Networking
export const MAX_SUBSCRIBED_CHUNKS = 80;
export const DEFAULT_PORT = 8787;
