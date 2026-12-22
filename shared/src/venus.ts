// What a city's work on Venus brings it (venuslander.ts, docs/venus.md): each of its scientists' requests answered makes
// fire less of a chore there (sim.ts outbreak, fireStep and sendHelis): the city's fire level, 0 to VENUS_LANDERS.length,
// kept on its mayor's record (players.ts fireLevel) and sent with its plots (ClaimInfo).
import { copy } from './copy/index.ts';
import { FIRE_STATION_RANGE, HELIPORT_EXTRA_RANGE } from './constants.ts';

export interface VenusLander {
  /** what the science led to: its name */
  name: string;
  /** ...and in a sentence */
  news: string;
  /** what it does, in a few words */
  does: string;
}
/** How far a city's fire stations reach at most (tiles; fireStationRange). */
export const FIRE_STATION_RANGE_MAX = FIRE_STATION_RANGE + 2;
/** ...and anything that covers a city against fire (heliportRange). */
export const FIRE_COVER_RANGE_MAX = FIRE_STATION_RANGE_MAX + HELIPORT_EXTRA_RANGE;

const { gear, sensors, pumps, helicopters } = copy.venus.landers,
  { helibase } = copy.buildings.tools;
/** What the answers bring, the first to the last. */
export const VENUS_LANDERS: readonly VenusLander[] = [
  { name: gear.name, news: gear.news, does: gear.does },
  { name: sensors.name, news: sensors.news, does: sensors.does },
  { name: pumps.name, news: pumps.news, does: pumps.does(FIRE_STATION_RANGE_MAX) },
  // (as the toolbar has it)
  { name: helibase.name, news: helicopters.news, does: helibase.tradeoff(FIRE_COVER_RANGE_MAX) },
];

/** The milestone of Venus, for good: all of a city's requests answered. In the percentage of its milestones each request is
 *  one (tools.ts milestonePercent). */
export const VENUS_MILESTONE = { id: 'venusscience', name: copy.venusMissions.milestone.name, unlock: copy.venusMissions.milestone.unlock } as const;
export const venusDone = (level: number): boolean => level >= VENUS_LANDERS.length;

/** Fire stations work from a wildfire's start, with the suits (lander 1), not only once it has stopped surging
 *  (WILDFIRE_SURGE_MS). */
export const wildfireGear = (level: number): boolean => level >= 1;
/** With the sensors (lander 2) no fire starts by itself in range of the city's powered fire stations, where without them
 *  most don't (FIRE_PREVENTED_P). */
export const fireSensors = (level: number): boolean => level >= 2;
/** How far a city's fire stations reach (tiles): further with the pumps (lander 3). */
export const fireStationRange = (level: number): number => (level >= 3 ? FIRE_STATION_RANGE_MAX : FIRE_STATION_RANGE);
/** How far its fire heliports cover (tiles): each is a fire station too, with a little more reach. */
export const heliportRange = (level: number): number => fireStationRange(level) + HELIPORT_EXTRA_RANGE;
/** The city can build bases for fire helicopters (fireheli.ts), with the last of them (lander 4). */
export const fireHelicopters = (level: number): boolean => level >= 4;

/** What the landers have brought the fire stations of a city at this fire level, for their card, in the order they came: what
 *  each station does with it while it has power. */
export function fireBoons(level: number): string[] {
  return [
    ...(wildfireGear(level) ? [gear.does] : []),
    ...(fireSensors(level) ? [sensors.does] : []),
    ...(fireStationRange(level) > FIRE_STATION_RANGE ? [pumps.does(fireStationRange(level))] : []),
  ];
}

/** Venus' map (tools/src/gen-venus.ts): small, as little happens there (a tile is about 37 km). */
export const VENUS_W = 1024,
  VENUS_H = 512;
