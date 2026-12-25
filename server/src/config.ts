// Settings that tests change at runtime (the devConfig dev hook, see net.ts). Each defaults to its environment
// variable, else the game's own value, so production and the dev servers behave as they always did:
//
//   SEASON_MONTH           1..12: pretend it is this month for seasonal buildings; default the real month (UTC)
//   NEW_YEAR_SKEW_MS       the New Year's fireworks (newyear.ts) go by a clock this far ahead (default 0)
//   ABANDON_DAY_MS         length of an abandonment "day" in ms (default 86400000)
//   CITY_FREEZE_MS         a city freezes once its mayor has been away this long (default CITY_FREEZE_MS)
//   RADIATION_MEAN_MS      a radiation tile fades after this long on average (default RADIATION_MEAN_MS)
//   SMALL_CITY_RELEASE_MS  a small city is released once its mayor has been away this long (default SMALL_CITY_RELEASE_MS)
//   REGROW_MS, REGROW_P    how often rubble may turn back into landscape, and the chance per tile (defaults REGROW_MS, REGROW_P)
//   MONUMENT_MIN_POP       population a city needs to become a monument (default MONUMENT_MIN_POP)
//   DISASTER_EVERY_MS      a disaster strikes this often instead of the usual random gaps (0 = the usual)
//   RESEARCH_SPEED         universities make this many times the science (default 1; a dev server can try 10)
//   ROUTE_CHECK            on unless "0": zones need a route to grow (sim.ts routeAccess): a road or rail touching them, and jobs
//                          (for homes) or homes (for shops and industry) within ROUTE_BUDGET along it
//   ROUTE_CHECK_EVERY      ticks between a zone's route checks (default STEPS_PER_MONTH: about once a game month)
//   UNPOWERED_WARN_STEPS   steps a building goes without power before it counts as unpowered (default UNPOWERED_WARN_STEPS)
//   MISSION_SPEED          launches to the Moon (lunar.ts) fly this many times faster than Apollo 11 (default MISSION_SPEED: 10, about 10 hours)
//   TRADE_SPEED            goods bought on the market travel this many times faster (default 1)
//   SHOP_SPEED             workshops on Mars build this many times faster (default 1; for test servers)
//   AIR_SPEED              air plants on Mars make this many times the air (default 1; for test servers)
//   LANDER_MINUTE_MS       a minute of a Venus lander's run takes this long (default LANDER_MINUTE_MS: 750 ms)
//   ASTEROID_WARN_MS       an asteroid is found this long before it hits (default ASTEROID_WARN_MS: 2 days)
//   BARE_CRASH_ODDS        the chance a lander with no pad to land on crashes (lunar.ts BARE_CRASH_ODDS: 0.25)
//   COUNTDOWN_MS           how long a rocket counts down on its pad before ignition (PAD_COUNTDOWN_MS); 0 in the tests
//   NEW_MAYOR_LIMIT        on unless "0": new mayors (a hello without a valid key) are rate limited, per address and in all
//                          (players.ts allowNew); the tests turn it off
import {
  CITY_FREEZE_MS,
  MISSION_SPEED,
  FLIGHT_LEAST_MS,
  PAD_COUNTDOWN_MS,
  ASTEROID_WARN_MS,
  BARE_CRASH_ODDS,
  LANDER_MINUTE_MS,
  RADIATION_MEAN_MS,
  SMALL_CITY_RELEASE_MS,
  REGROW_MS,
  REGROW_P,
  MONUMENT_MIN_POP,
  STEPS_PER_MONTH,
  UNPOWERED_WARN_STEPS,
} from '@globalcity/shared';

export interface Config {
  /** 1..12, or null for the real month */
  seasonMonth: number | null;
  /** New Year goes by a clock this far ahead (ms) */
  newYearSkewMs: number;
  abandonDayMs: number;
  cityFreezeMs: number;
  /** a radiation tile fades after this long on average (RADIATION_MEAN_MS) */
  radiationMeanMs: number;
  smallCityReleaseMs: number;
  regrowMs: number;
  regrowP: number;
  monumentMinPop: number;
  disasterEveryMs: number;
  researchSpeed: number;
  missionSpeed: number;
  /** trade trains and container ships go this many times faster (trade.ts) */
  tradeSpeed: number;
  /** workshops on Mars build this many times faster (a test server's) */
  shopSpeed: number;
  /** air plants on Mars make this many times the air (a test server's) */
  airSpeed: number;
  /** the least time (ms) a flight from the Earth takes, whatever the pace: its rocket seen to leave the pad first (liftoff.ts) */
  liftoffMs: number;
  /** a rocket stands this long on its pad, counting down, from the press of Launch to its ignition (liftoff.ts) */
  countdownMs: number;
  landerMinuteMs: number;
  bareCrashOdds: number;
  asteroidWarnMs: number;
  /** launches other than the landers fail now and then (missions.ts failChance); off for tests */
  launchFails: boolean;
  /** tonnes of steel each rocket takes (LAUNCH_STEEL); null: by its size (launchplaces.ts) */
  launchSteel: number | null;
  /** rockets burn hydrogen (LAUNCH_FUEL=0: they don't) */
  launchFuel: boolean;
  /** a spaceport waits for its next rocket (ROCKET_WAIT=0, for testing: only till the last one has left the pad) */
  rocketWait: boolean;
  routeCheck: boolean;
  routeCheckEvery: number;
  unpoweredWarnSteps: number;
  newMayorLimit: boolean;
}

const envMonth = (): number | null => {
  const m = Number(process.env.SEASON_MONTH);
  return Number.isInteger(m) && m >= 1 && m <= 12 ? m : null;
};
const envNum = (name: string, dflt: number): number => Number(process.env[name]) || dflt;
/** As envNum, but 0 is a setting too (envNum takes 0 for unset). */
const envZeroOk = (name: string, dflt: number): number => {
  const v = process.env[name];
  return v !== undefined && v !== '' && Number.isFinite(Number(v)) ? Number(v) : dflt;
};

/** The settings as the environment gives them. */
export function configFromEnv(): Config {
  return {
    seasonMonth: envMonth(),
    newYearSkewMs: envNum('NEW_YEAR_SKEW_MS', 0),
    abandonDayMs: envNum('ABANDON_DAY_MS', 86_400_000),
    cityFreezeMs: envNum('CITY_FREEZE_MS', CITY_FREEZE_MS),
    radiationMeanMs: envNum('RADIATION_MEAN_MS', RADIATION_MEAN_MS),
    smallCityReleaseMs: envNum('SMALL_CITY_RELEASE_MS', SMALL_CITY_RELEASE_MS),
    regrowMs: envNum('REGROW_MS', REGROW_MS),
    regrowP: envNum('REGROW_P', REGROW_P),
    monumentMinPop: envNum('MONUMENT_MIN_POP', MONUMENT_MIN_POP),
    disasterEveryMs: envNum('DISASTER_EVERY_MS', 0),
    researchSpeed: envNum('RESEARCH_SPEED', 1),
    missionSpeed: envNum('MISSION_SPEED', MISSION_SPEED),
    tradeSpeed: envNum('TRADE_SPEED', 1),
    shopSpeed: envNum('SHOP_SPEED', 1),
    airSpeed: envNum('AIR_SPEED', 1),
    liftoffMs: envZeroOk('LIFTOFF_MS', FLIGHT_LEAST_MS),
    countdownMs: envZeroOk('COUNTDOWN_MS', PAD_COUNTDOWN_MS),
    landerMinuteMs: envNum('LANDER_MINUTE_MS', LANDER_MINUTE_MS),
    bareCrashOdds: envNum('BARE_CRASH_ODDS', BARE_CRASH_ODDS),
    asteroidWarnMs: envNum('ASTEROID_WARN_MS', ASTEROID_WARN_MS),
    launchFails: process.env.LAUNCH_FAILS !== '0',
    launchSteel: process.env.LAUNCH_STEEL ? envZeroOk('LAUNCH_STEEL', 0) : null,
    launchFuel: process.env.LAUNCH_FUEL !== '0',
    rocketWait: process.env.ROCKET_WAIT !== '0',
    routeCheck: process.env.ROUTE_CHECK !== '0',
    routeCheckEvery: envNum('ROUTE_CHECK_EVERY', STEPS_PER_MONTH),
    unpoweredWarnSteps: envNum('UNPOWERED_WARN_STEPS', UNPOWERED_WARN_STEPS),
    newMayorLimit: process.env.NEW_MAYOR_LIMIT !== '0',
  };
}

/** The live settings: read them where they are used, never copy them into a constant. */
export const config: Config = configFromEnv();

/** Back to the environment's settings (devReset). */
export function resetConfig(): void {
  Object.assign(config, configFromEnv());
}

/** Change some settings (devConfig). Returns an error message, changing nothing, if any value is invalid. */
export function updateConfig(patch: Record<string, unknown>): string | null {
  const next: Config = { ...config };
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in config)) return `unknown setting ${k}`;
    if (k === 'seasonMonth') {
      if (v !== null && !(Number.isInteger(v) && (v as number) >= 1 && (v as number) <= 12)) return 'seasonMonth must be 1..12 or null';
      next.seasonMonth = v as number | null;
    } else if (k === 'routeCheck' || k === 'newMayorLimit' || k === 'launchFails') {
      if (typeof v !== 'boolean') return `${k} must be true or false`;
      next[k] = v;
    } else if (k === 'bareCrashOdds') {
      if (typeof v !== 'number' || !(v >= 0 && v <= 1)) return 'bareCrashOdds must be in [0, 1]';
      next.bareCrashOdds = v;
    } else if (k === 'regrowP') {
      if (typeof v !== 'number' || !(v > 0 && v <= 1)) return 'regrowP must be in (0, 1]';
      next.regrowP = v;
    } else {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || (v === 0 && k !== 'disasterEveryMs' && k !== 'countdownMs' && k !== 'launchSteel'))
        return `${k} must be a positive number`;
      (next as unknown as Record<string, number>)[k] = v;
    }
  }
  Object.assign(config, next);
  return null;
}
