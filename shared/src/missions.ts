// What a spaceport launches (docs/rockets.md), one mission unlocking the next for its city:
//
//   probe ─┬─ weather satellite
//          ├─ communications satellite
//          ├─ Mars probe
//          └─ crewed orbit ── Moon base landers (lunar.ts, moonbases.ts)
//
// Each mission has a fixed price and flight. Rockets aren't designed: a launch fails now and then, less often as the
// city gets the hang of it (failChance). The probe circles a few days and re-enters; the satellites stay and work
// until a space hazard destroys one (debris in Earth orbit, a solar storm now and then for all at once); crew come
// home and splash down at sea. A city has at most one satellite of each kind. The Mars probe counts as one: it stays
// at Mars and works there, out of the hazards' reach, and discovers Mars for its city when it gets there.
import { ENTRY_H, FLIGHT_MS, LAUNCH_COST } from './lunar.ts';
import { hasTech, techById } from './science.ts';
import { AU_KM, heliocentric } from './sky.ts';

/** A leg of a flight: a burn and what the craft is in after it (the cockpit's lamps, cockpitfeed.ts). */
export type LegId = 'climb' | 'climbPolar' | 'gto' | 'geo' | 'tli' | 'loi' | 'descent';

export type MissionKind = 'probe' | 'weather' | 'comms' | 'mars' | 'crewed' | 'lander';
export interface MissionDef {
  kind: MissionKind;
  name: string;
  emoji: string;
  /** where it goes, for its card */
  where: string;
  /** what it brings its city */
  does: string;
  /** the mission its city must have done first (null: the first) */
  needs: MissionKind | null;
  /** the world's research it needs besides spaceflight (science.ts TECHS id; null: none) */
  tech: string | null;
  /** science it adds to the world's research when it succeeds (in orbit for the probe and satellites, splashdown for
   *  crew, touchdown for a city's first Moon base lander only, with FIRST_LANDING_SCIENCE more), credited to its mayor:
   *  docs/rockets.md has the sums */
  science: number;
  /** what a launch costs ($) */
  price: number;
  legs: readonly LegId[];
  /** launch to arrival (orbit, or the Moon's surface), at the real pace (ms); to Mars, from MARS_REF_KM away: flightMsAt */
  flightMs: number;
  /** how long it stays there before it's over (re-entry, or the flight home), at the real pace (ms); null: it stays */
  stayMs: number | null;
  /** home again after its stay: the flight back down to a splashdown (ms) */
  homeMs: number;
  /** crew aboard (0: none) */
  crew: number;
  /** stays in place once there and works (one per city) */
  satellite: boolean;
  /** may be flown again once done, for less science each time (crewed orbit; missionScience) */
  repeatable?: true;
  /** in Earth orbit (debris can hit a satellite there), how high (km), and how exposed it is to solar storms */
  earthOrbit: boolean;
  altKm: number;
  stormLoss: number;
}

const MIN = 60_000,
  H = 3_600_000,
  DAY = 24 * H;

/** A communications satellite's productivity: the city's tax income goes up by this share. */
export const COMMS_INCOME_BONUS = 0.05; // (was 0.1 till Dec 15)

/** A solar storm destroys each satellite with this chance (the geostationary ring, out of the Earth's shelter, more). */
export const STORM_LOSS = 0.1;
export const STORM_LOSS_GEO = 0.2;

export const MISSIONS: Record<MissionKind, MissionDef> = {
  probe: {
    kind: 'probe',
    name: 'Probe',
    emoji: '📻',
    where: 'Low Earth orbit',
    does: 'Your first satellite. It beeps for a few days, then burns up. Unlocks crewed flight and the other satellites',
    needs: null,
    tech: null,
    science: 120_000,
    price: 240_000,
    legs: ['climb'],
    flightMs: 10 * MIN,
    stayMs: 3 * DAY,
    homeMs: 0,
    crew: 0,
    satellite: false,
    earthOrbit: true,
    altKm: 600,
    stormLoss: 0,
  },
  weather: {
    kind: 'weather',
    name: 'Weather satellite',
    emoji: '🛰️',
    where: 'Polar orbit, 800 km up',
    does: 'Clouds on your globe, and storm warnings: floods, tornadoes, tropical storms and blizzards do half the damage in your city',
    needs: 'probe',
    tech: 'weathersat',
    science: 180_000,
    price: 400_000,
    legs: ['climbPolar'],
    flightMs: 15 * MIN,
    stayMs: null,
    homeMs: 0,
    crew: 0,
    satellite: true,
    earthOrbit: true,
    altKm: 800,
    stormLoss: STORM_LOSS,
  },
  comms: {
    kind: 'comms',
    name: 'Communications satellite',
    emoji: '📡',
    where: 'Geostationary orbit, 35,786 km up',
    does: `Your city is better connected: ${COMMS_INCOME_BONUS * 100}% more tax income`,
    needs: 'probe',
    tech: 'commsat',
    science: 0, // (Dec 15: its extra tax is its reward; was 240,000)
    price: 640_000,
    legs: ['climb', 'gto', 'geo'],
    // the climb, then half the transfer orbit (10.6 h round) to its top
    flightMs: 10 * MIN + 5.3 * H,
    stayMs: null,
    homeMs: 0,
    crew: 0,
    satellite: true,
    earthOrbit: true,
    altKm: 35_786,
    stormLoss: STORM_LOSS_GEO,
  },
  mars: {
    kind: 'mars',
    name: 'Mars probe',
    emoji: '🔴',
    where: 'Mars orbit',
    does: 'A probe flies to Mars, the planet your observatory found, and stays there in orbit, sending back pictures',
    needs: 'probe',
    tech: null, // (the Space probes research is gone, Dec 15: Mars found and the probe flown are enough)
    science: 400_000,
    price: 2_000_000,
    legs: ['climb'],
    // A real transfer to Mars takes about 7 months (Mariner 4: 228 days). A month here: at the server's pace (10x)
    // that's 3 real days, a long voyage that a player still sees through. From MARS_REF_KM away: flightMsAt has
    // today's.
    flightMs: 30 * DAY,
    stayMs: null,
    homeMs: 0,
    crew: 0,
    satellite: true,
    earthOrbit: false,
    altKm: 0,
    stormLoss: 0,
  },
  crewed: {
    kind: 'crewed',
    name: 'Crewed orbit',
    emoji: '👩‍🚀',
    where: 'Low Earth orbit, a day of orbits',
    does: 'Astronauts circle the Earth for a day and splash down at sea. The first crew unlocks your Moon base; fly more for more science',
    needs: 'probe',
    tech: null,
    science: 300_000,
    price: 800_000,
    legs: ['climb'],
    flightMs: 10 * MIN,
    stayMs: DAY,
    homeMs: ENTRY_H * H,
    crew: 2,
    satellite: false,
    repeatable: true,
    earthOrbit: true,
    altKm: 300,
    stormLoss: 0,
  },
  lander: {
    kind: 'lander',
    name: 'Moon base lander',
    emoji: '🚀',
    where: 'Your Moon base',
    does: 'Carries modules, supplies and crew to your Moon base',
    needs: 'crewed',
    tech: null, // (the Moon base research is gone, Dec 15: landers fly once the crewed orbit has)
    science: 0, // (its city's first touchdown adds FIRST_LANDING_SCIENCE, Dec 15: none for the lander itself)
    price: LAUNCH_COST,
    legs: ['climb', 'tli', 'loi', 'descent'],
    flightMs: FLIGHT_MS,
    stayMs: null,
    homeMs: 0,
    crew: 0,
    satellite: false,
    earthOrbit: false,
    altKm: 0,
    stormLoss: 0,
  },
};
export const MISSION_KINDS = Object.keys(MISSIONS) as MissionKind[];
/** The first Moon base lander a city lands adds this much science on top of its own: its city's first Moon landing.
 *  (A Moon landing mission came before the landers and added it, till Dec 14.) */
export const FIRST_LANDING_SCIENCE = 300_000; // (Dec 15; was 360,000 plus the lander's own 360,000)
export const isMissionKind = (v: unknown): v is MissionKind => typeof v === 'string' && Object.hasOwn(MISSIONS, v);

/** How far Mars is when its probe takes MISSIONS.mars.flightMs (km): as on Dec 15 2026. */
export const MARS_REF_KM = 157_000_000;
/** How far Mars is from the Earth at `ms` (km): 55 to 400 million. */
export function marsKm(ms: number): number {
  const e = heliocentric('earth', ms),
    m = heliocentric('mars', ms);
  return Math.hypot(m[0] - e[0], m[1] - e[1], m[2] - e[2]) * AU_KM;
}
/** Mission k's way there launched at `ms`, at the real pace (ms): to Mars longer the further it is. */
export const flightMsAt = (k: MissionKind, ms: number): number => (k === 'mars' ? (MISSIONS.mars.flightMs * marsKm(ms)) / MARS_REF_KM : MISSIONS[k].flightMs);

/** The research mission k still waits for (its name), with `pool` science in the world's pool; null: none. */
export function missionWaitsFor(k: MissionKind, pool: number): string | null {
  const t = MISSIONS[k].tech;
  return t && !hasTech(t, pool) ? (techById(t)?.name ?? t) : null;
}
/** Why a launch waits for research: "Needs Weather satellites research". */
export const needsResearch = (name: string): string => `Needs ${name} research`;
/** A mission's name mid-sentence: "crewed orbit", "Moon base lander", "Mars probe". */
export const missionLower = (k: MissionKind): string =>
  MISSIONS[k].name
    .toLowerCase()
    .replace(/\bmoon\b/, 'Moon')
    .replace(/\bmars\b/, 'Mars');
/** What mission k's row in the Launch panel says while it's locked: the mission to fly first ("🔒 Probe"), or that
 *  it waits for research ("🔒 Research", with what it needs, "Needs Weather satellites research"); null when it isn't
 *  locked. */
export function missionLock(k: MissionKind, space: SpaceProgram | null): { text: string; why: string } | null {
  const m = MISSIONS[k];
  if (m.needs && !space?.done.includes(m.needs)) return { text: `🔒 ${MISSIONS[m.needs].name}`, why: `First fly the ${missionLower(m.needs)}` };
  const research = space?.research?.[k];
  if (research) return { text: '🔒 Research', why: needsResearch(research) };
  // (the Mars probe: Mars found in the sky first)
  return k === 'mars' && space?.cant[k] === FIND_MARS_FIRST ? { text: '🔒 Find Mars', why: FIND_MARS_FIRST } : null;
}
/** Why the Mars probe can't fly yet: its city hasn't found Mars through its observatory. */
export const FIND_MARS_FIRST = 'First find Mars in the sky with your observatory';
/** A mission flown again adds this share of the science its city's last one did. */
export const REPEAT_SCIENCE = 0.9;
/** The science a city's next mission `k` adds, after `flown` that made it (none again for one that isn't repeatable). */
export function missionScience(k: MissionKind, flown: number): number {
  const m = MISSIONS[k];
  return flown > 0 && !m.repeatable ? 0 : Math.round(m.science * REPEAT_SCIENCE ** flown);
}
/** "+120,000 science for the world's research", for a mission's news. */
export const scienceNews = (n: number): string => `+${n.toLocaleString('en-US')} science for the world's research`;

/** The missions launches.ts flies (the Moon base landers are moonbases.ts's); all of them fly through the one store
 *  of flights (server spaceflights.ts). */
export type LaunchKind = Exclude<MissionKind, 'lander'>;
export const LAUNCH_KINDS = MISSION_KINDS.filter((k): k is LaunchKind => k !== 'lander');
export const isLaunchKind = (v: unknown): v is LaunchKind => isMissionKind(v) && v !== 'lander';
/** The satellites (each stays in place once there): the Mars probe is one too. */
export type SatelliteKind = 'weather' | 'comms' | 'mars';
export const isSatelliteKind = (v: unknown): v is SatelliteKind => isMissionKind(v) && MISSIONS[v].satellite;

/** A launch fails with this chance on a city's first try, less by FAIL_STEP for each of its launches that made it,
 *  down to FAIL_MIN. (The Moon base landers have their own risk: landing with no pad.) */
export const FAIL_FIRST = 0.2;
export const FAIL_STEP = 0.05;
export const FAIL_MIN = 0.05;
export const failChance = (madeIt: number): number => Math.max(FAIL_MIN, FAIL_FIRST - FAIL_STEP * madeIt);
/** A rocket on its city's spaceport pad (the map's, rockets.ts): its engines lit this long before it rises, then
 *  rising this long until out of sight. A mission gets to its orbit no sooner than that, at any pace, so the news of
 *  it never comes before the rocket has left. */
export const PAD_IGNITE_MS = 5_000;
export const PAD_ASCENT_MS = 18_000;
export const LIFTOFF_MS = PAD_IGNITE_MS + PAD_ASCENT_MS;
/** A launch that fails does so this long after liftoff, on the climb (at the real pace, ms). */
export const FAIL_AFTER_MS = 2 * MIN;

/** Debris strikes each satellite in Earth orbit with this chance per real day (about 3% a month)... */
export const DEBRIS_PER_DAY = 1 / 1000;
/** ...and a solar storm comes about this often (real days, on average). */
export const STORM_EVERY_DAYS = 91;

/** A satellite's chance (0..1) to be lost over `days` real days, its storms counted at their average rate. */
export function lossChance(kind: MissionKind, days: number): number {
  const m = MISSIONS[kind];
  if (!m.satellite) return 0;
  const debris = m.earthOrbit ? DEBRIS_PER_DAY : 0;
  const keep = (1 - debris) ** days * (1 - m.stormLoss / STORM_EVERY_DAYS) ** days;
  return 1 - keep;
}

/**
 * A flight, as everyone sees it (ServerMsg 'moonBases': the space view, its city's panels): every mission in one
 * shape, the Moon base landers (both ways) and the others alike, from the one store of flights (server
 * spaceflights.ts). Times are ms epoch, each step already scaled to the server's pace.
 *
 * The probe, the satellites and crew: `arriveAt` in orbit (or at Mars), `leaveAt` the end of its stay (re-entry, or
 * the burn for home), `endAt` splashdown. A Moon base lander (`kind` 'lander'): `arriveAt` touchdown on the Moon,
 * or flying home (`home`) splashdown at sea, its way lunar.ts's (missionFlight); `leaveAt` and `endAt` null.
 */
export interface FlightInfo {
  id: string;
  kind: MissionKind;
  /** its city's mayor; null: a lander flying home from a base whose city is gone */
  ownerId: string | null;
  cityName: string;
  mayor: string;
  color: string;
  launchAt: number;
  /** where it is going: in orbit, at Mars, down on the Moon (a lander), down at sea (a lander flying home) */
  arriveAt: number;
  /** its stay over: it re-enters (the probe) or leaves for home (crew); null: it stays (a satellite), or a lander */
  leaveAt: number | null;
  /** splashdown (crew), or leaveAt; null as leaveAt */
  endAt: number | null;
  /** crew aboard */
  crew: number;
  /** its city's spaceport (tile), and for crew where they splash down (splash.ts); absent when not known */
  pad?: { x: number; y: number };
  splash?: { x: number; y: number };
  /** the communications satellite's place in the geostationary ring (longitude, degrees; geoSlot), picked at launch */
  slot?: number;
  // ---- a Moon base lander's ----
  /** flying home from its base, to splash down at sea at arriveAt (lunar.ts flightHomeAt) */
  home?: boolean;
  /** its base's launch number, 1 for the first */
  n?: number;
  /** flying home: helium 3 aboard, kg (absent: none) */
  he3?: number;
  /** it has no pad to land on: it comes down on the bare ground beside its base, and may crash (BARE_CRASH_ODDS) */
  bare?: boolean;
  /** its base's plot on the Moon; null till the first lander reaches the Moon and its mayor picks one */
  cx?: number | null;
  cy?: number | null;
  /** where on the Moon it comes down (the lander's top-left tile, 2x2): the middle of its pad, or with none (`bare`)
   *  the free ground it would be put on now; absent till its base has a plot. Flying home: where it lifted off from
   *  (absent when not known: it left before that was kept) */
  land?: { x: number; y: number };
}

/** Communications satellites keep at least this far apart round the geostationary ring (degrees): about 11,000 km,
 *  so two from nearby cities don't sit on top of each other. */
export const GEO_SLOT_SEP = 15;
/** A communications satellite's place in the ring: over its city's longitude `lon` (degrees), or the nearest place,
 *  stepping east and west in turn, at least GEO_SLOT_SEP from every one `taken`. */
export function geoSlot(lon: number, taken: readonly number[]): number {
  const apart = (a: number, b: number): number => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
  const wrap = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;
  for (let i = 0; i < 360 / GEO_SLOT_SEP; i++) {
    const c = wrap(lon + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * GEO_SLOT_SEP);
    if (taken.every((t) => apart(c, t) >= GEO_SLOT_SEP - 1e-9)) return c;
  }
  return wrap(lon); // (the ring full: over its city after all)
}

/** Where a flight is at `now`: on its way, there (a satellite at work, a probe beeping, crew in orbit), on the way
 *  home, or over. (A Moon base lander's way is lunar.ts's: missionFlight.) */
export type FlightStage = 'up' | 'there' | 'home' | 'over';
export function flightStage(f: FlightInfo, now: number): FlightStage {
  if (now < f.arriveAt) return 'up';
  if (f.leaveAt === null || now < f.leaveAt) return 'there';
  if (f.endAt !== null && now < f.endAt) return 'home';
  return 'over';
}

/** A city's missions: what it has done, what each launch would be refused for, and its satellites at work. */
export interface SpaceProgram {
  done: MissionKind[];
  /** why each mission can't launch now (null: it can) */
  cant: Record<MissionKind, string | null>;
  /** the research each mission still waits for (its name), once the mission before it is done */
  research: Partial<Record<MissionKind, string>>;
  /** the chance its next launch fails (0..1) */
  failChance: number;
  /** the science its next crewed orbit adds (missionScience) */
  crewedScience: number;
}
