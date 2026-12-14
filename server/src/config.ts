// Settings that tests change at runtime (the devConfig dev hook, see net.ts). Each defaults to its environment
// variable, else the game's own value, so production and the dev servers behave as they always did:
//
//   SEASON_MONTH           1..12: pretend it is this month for seasonal buildings; default the real month (UTC)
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
//   PLAY_WORLDS            the worlds besides the Earth that are played (comma-separated ids, worlds.ts: "moon,mars"):
//                          each a game of its own beside the Earth's (its own mayors, simulation and save, DATA_DIR/<id>);
//                          a dev feature for now. Default none: every other world is only looked at
//   MISSION_SPEED          launches to the Moon (lunar.ts) fly this many times faster than Apollo 11 (default MISSION_SPEED: 10, about 10 hours)
//   BARE_CRASH_ODDS        the chance a lander with no pad to land on crashes (lunar.ts BARE_CRASH_ODDS: 0.25)
//   NEW_MAYOR_LIMIT        on unless "0": new mayors (a hello without a valid key) are rate limited, per address and in all
//                          (players.ts allowNew); the tests turn it off
import {
  CITY_FREEZE_MS,
  MISSION_SPEED,
  LIFTOFF_MS,
  BARE_CRASH_ODDS,
  RADIATION_MEAN_MS,
  SMALL_CITY_RELEASE_MS,
  REGROW_MS,
  REGROW_P,
  MONUMENT_MIN_POP,
  STEPS_PER_MONTH,
  UNPOWERED_WARN_STEPS,
  isWorldId,
  type WorldId,
} from '@globalcity/shared';

export interface Config {
  /** 1..12, or null for the real month */
  seasonMonth: number | null;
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
  /** the least time (ms) a mission takes to reach its orbit, whatever the pace: its rocket seen to leave the pad */
  liftoffMs: number;
  bareCrashOdds: number;
  /** launches other than the landers fail now and then (missions.ts failChance); off for tests */
  launchFails: boolean;
  routeCheck: boolean;
  routeCheckEvery: number;
  unpoweredWarnSteps: number;
  newMayorLimit: boolean;
  /** the worlds besides the Earth that are played (the others are only looked at) */
  playWorlds: WorldId[];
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
const envWorlds = (name: string): WorldId[] =>
  (process.env[name] ?? '')
    .split(',')
    .map((s) => s.trim())
    .filter(isWorldId);

/** The settings as the environment gives them. */
export function configFromEnv(): Config {
  return {
    seasonMonth: envMonth(),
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
    liftoffMs: envZeroOk('LIFTOFF_MS', LIFTOFF_MS),
    bareCrashOdds: envNum('BARE_CRASH_ODDS', BARE_CRASH_ODDS),
    launchFails: process.env.LAUNCH_FAILS !== '0',
    routeCheck: process.env.ROUTE_CHECK !== '0',
    routeCheckEvery: envNum('ROUTE_CHECK_EVERY', STEPS_PER_MONTH),
    unpoweredWarnSteps: envNum('UNPOWERED_WARN_STEPS', UNPOWERED_WARN_STEPS),
    newMayorLimit: process.env.NEW_MAYOR_LIMIT !== '0',
    playWorlds: envWorlds('PLAY_WORLDS'),
  };
}

/** The live settings: read them where they are used, never copy them into a constant. */
export const config: Config = configFromEnv();

/** May world `id` be played (the Earth always; another while PLAY_WORLDS has it)? Otherwise it is only looked at. */
export function canPlay(id: WorldId): boolean {
  return id === 'earth' || config.playWorlds.includes(id);
}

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
    } else if (k === 'playWorlds') {
      if (!Array.isArray(v) || !v.every(isWorldId)) return 'playWorlds must be a list of world ids';
      next.playWorlds = [...new Set(v)];
    } else if (k === 'bareCrashOdds') {
      if (typeof v !== 'number' || !(v >= 0 && v <= 1)) return 'bareCrashOdds must be in [0, 1]';
      next.bareCrashOdds = v;
    } else if (k === 'regrowP') {
      if (typeof v !== 'number' || !(v > 0 && v <= 1)) return 'regrowP must be in (0, 1]';
      next.regrowP = v;
    } else {
      if (typeof v !== 'number' || !Number.isFinite(v) || v < 0 || (v === 0 && k !== 'disasterEveryMs')) return `${k} must be a positive number`;
      (next as unknown as Record<string, number>)[k] = v;
    }
  }
  Object.assign(config, next);
  return null;
}
