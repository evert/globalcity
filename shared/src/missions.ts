// What a spaceport launches (docs/rockets.md): a weather satellite, a communications satellite, a lunar orbiter or a
// Moon lander. Each is a list of legs for its rocket (rockets.ts), a payload, a flight at the real pace and what it
// does for its city once there. Satellites don't wear out, but space hazards can destroy them: debris in Earth orbit,
// and solar storms now and then for all of them at once. A city has at most one of each kind.
import { FLIGHT_H, FLIGHT_MS } from './lunar.ts';
import type { LegId, RocketDesign } from './rockets.ts';

export type MissionKind = 'weather' | 'comms' | 'orbiter' | 'lander';
export interface MissionDef {
  kind: MissionKind;
  name: string;
  emoji: string;
  /** where it goes, for its card */
  where: string;
  legs: readonly LegId[];
  /** its payload (t); null: the cargo packed (a lander) */
  payloadT: number | null;
  /** launch to arrival, at the real pace (ms) */
  flightMs: number;
  /** what it does for its city */
  does: string;
  /** stays in place once there (a satellite, the orbiter): one per city */
  satellite: boolean;
  /** in Earth orbit (debris can hit it), and how exposed it is to solar storms */
  earthOrbit: boolean;
  stormLoss: number;
}

const MIN = 60_000,
  H = 3_600_000;

/** A communications satellite's productivity: the city's tax income goes up by this share. */
export const COMMS_INCOME_BONUS = 0.1;

/** A solar storm destroys each satellite with this chance (the geostationary ring, out of the Earth's shelter, more). */
export const STORM_LOSS = 0.1;
export const STORM_LOSS_GEO = 0.2;

export const MISSIONS: Record<MissionKind, MissionDef> = {
  weather: {
    kind: 'weather',
    name: 'Weather satellite',
    emoji: '🛰️',
    where: 'Polar orbit, 800 km up',
    legs: ['climbPolar'],
    payloadT: 2,
    flightMs: 15 * MIN,
    does: 'Brings the weather to your globe, and storm warnings: floods, tornadoes, tropical storms and blizzards do half the damage in your city',
    satellite: true,
    earthOrbit: true,
    stormLoss: STORM_LOSS,
  },
  comms: {
    kind: 'comms',
    name: 'Communications satellite',
    emoji: '📡',
    where: 'Geostationary orbit, 35,786 km up',
    legs: ['climb', 'gto', 'geo'],
    payloadT: 4,
    // the climb, then half the transfer orbit (10.6 h round) to its top
    flightMs: 10 * MIN + 5.3 * H,
    does: 'Your city is connected, and more productive: 10% more tax income',
    satellite: true,
    earthOrbit: true,
    stormLoss: STORM_LOSS_GEO,
  },
  orbiter: {
    kind: 'orbiter',
    name: 'Lunar orbiter',
    emoji: '🔭',
    where: 'Orbit 111 km over the Moon',
    legs: ['climb', 'tli', 'loi'],
    payloadT: 2,
    // as the landers fly, as far as lunar orbit
    flightMs: FLIGHT_H.loi * H,
    does: 'Science for the world’s research, like 10 universities',
    satellite: true,
    earthOrbit: false,
    stormLoss: STORM_LOSS,
  },
  lander: {
    kind: 'lander',
    name: 'Moon lander',
    emoji: '🚀',
    where: 'The Moon’s surface',
    legs: ['climb', 'tli', 'loi', 'descent'],
    payloadT: null,
    flightMs: FLIGHT_MS,
    does: 'Delivers modules to your Moon base',
    satellite: false,
    earthOrbit: false,
    stormLoss: 0,
  },
};
export const MISSION_KINDS = Object.keys(MISSIONS) as MissionKind[];
export const isMissionKind = (v: unknown): v is MissionKind => typeof v === 'string' && Object.hasOwn(MISSIONS, v);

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

/** The satellite missions (each stays in place once there). */
export type SatelliteKind = Exclude<MissionKind, 'lander'>;
export const SATELLITE_KINDS = MISSION_KINDS.filter((k): k is SatelliteKind => MISSIONS[k].satellite);
export const isSatelliteKind = (v: unknown): v is SatelliteKind => isMissionKind(v) && MISSIONS[v].satellite;

/** A satellite as everyone sees it (on its way, or in place), for the space view and its city. */
export interface SatelliteInfo {
  id: string;
  kind: SatelliteKind;
  ownerId: string;
  cityName: string;
  color: string;
  /** ms epoch; arriveAt - launchAt is its flight, or less on a sped-up test server */
  launchAt: number;
  arriveAt: number;
  /** in place and working */
  working: boolean;
}

/** How far through its flight (0..1, of launch to arrival) a mission that falls short in `leg` is lost: on the
 *  climb a few minutes up, in a burn when that burn comes, the rest on arrival. */
export function failFraction(kind: MissionKind, leg: LegId): number {
  const flight = MISSIONS[kind].flightMs;
  const at = (ms: number): number => Math.min(1, ms / flight);
  switch (leg) {
    case 'climb':
    case 'climbPolar':
      return at(8 * MIN);
    case 'gto':
      return at(10 * MIN);
    case 'tli':
      return at(FLIGHT_H.tli * H);
    case 'loi':
      return at(FLIGHT_H.loi * H);
    default:
      return 1;
  }
}

/** A ready-made rocket for a mission (docs/rockets.md: the lightest or cheapest found that meets the rules). */
export interface Preset {
  id: string;
  name: string;
  kind: MissionKind;
  /** the most it carries there (t) */
  payloadT: number;
  design: RocketDesign;
}
export const PRESETS: readonly Preset[] = [
  {
    id: 'weather',
    name: 'Weather satellite launcher',
    kind: 'weather',
    payloadT: 2,
    design: {
      stages: [
        { engines: { booster: 1 }, tanks: { keroloxS: 2 } },
        { engines: { upper: 1 }, tanks: { hydroloxS: 1 } },
      ],
    },
  },
  {
    id: 'comms',
    name: 'Geostationary launcher',
    kind: 'comms',
    payloadT: 4,
    design: {
      stages: [
        { engines: { booster: 1 }, tanks: { keroloxL: 1 } },
        { engines: { upper: 1 }, tanks: { hydroloxS: 3 } },
        { engines: { upper: 1 }, tanks: { hydroloxS: 1 } },
      ],
    },
  },
  {
    id: 'orbiter',
    name: 'Lunar orbiter launcher',
    kind: 'orbiter',
    payloadT: 2,
    design: {
      stages: [
        { engines: { booster: 1 }, tanks: { keroloxL: 1 } },
        { engines: { upper: 1 }, tanks: { hydroloxS: 2 } },
        { engines: { upper: 1 }, tanks: { hydroloxS: 1 } },
      ],
    },
  },
  {
    id: 'lightLander',
    name: 'Light lander',
    kind: 'lander',
    payloadT: 8,
    design: {
      stages: [
        { engines: { booster: 4 }, tanks: { keroloxL: 3 } },
        { engines: { upper: 5 }, tanks: { hydroloxL: 4 } },
        { engines: { upper: 1 }, tanks: { hydroloxS: 3 } },
        { engines: { lander: 1 }, tanks: { hypergolic: 2 }, legs: true },
      ],
    },
  },
  {
    id: 'heavyLander',
    name: 'Heavy lander',
    kind: 'lander',
    payloadT: 30,
    design: {
      stages: [
        { engines: { booster: 10 }, tanks: { keroloxL: 9 } },
        { engines: { upper: 14 }, tanks: { hydroloxL: 12 } },
        { engines: { upper: 1 }, tanks: { hydroloxL: 1 } },
        { engines: { lander: 4 }, tanks: { hypergolic: 4 }, legs: true },
      ],
    },
  },
];

/** The preset a mission flies when none is given: the lightest that carries `payloadT` (null: none can). */
export function presetFor(kind: MissionKind, payloadT: number): Preset | null {
  return PRESETS.filter((p) => p.kind === kind && p.payloadT >= payloadT).sort((a, b) => a.payloadT - b.payloadT)[0] ?? null;
}
