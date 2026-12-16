// The Venus landers (missions.ts 'venus'): a city sends VENUS_LANDERS.length of them, one after another, all to its
// own landing field on Venus (venusSpot), on that world's map. Each lands and works till the heat gets it, longer than
// the one before; what it learned is then its city's for good, and makes fire less of a chore there (sim.ts
// outbreak, fireStep and sendHelis): the city's fire level, 0 to VENUS_LANDERS.length, kept on its mayor's record (players.ts
// fireLevel) and sent with its plots (ClaimInfo). Its wreck stays in the field: the flight is kept, its stay over.
import { copy } from './copy/index.ts';
import { FIRE_STATION_RANGE } from './constants.ts';
import { tileToLonLat } from './geo.ts';
import type { FlightInfo } from './missions.ts';

const MIN = 60_000,
  H = 3_600_000;

export interface VenusLander {
  /** what its science led to: its news' title */
  name: string;
  /** ...and in a sentence */
  news: string;
  /** how long it lasts on the ground, as played (ms; a sped-up server's are as much shorter as its flights) */
  lastsMs: number;
}
const { gear, sensors, pumps, helicopters } = copy.venus.landers;
/** The landers in the order they fly. The first two last as long as the real ones did (Venera 13: built for 32
 *  minutes, it lasted 127); the others as long as the chips made for Venus since have in tests like it (521 hours, 60
 *  days), at the missions' pace (10x). */
export const VENUS_LANDERS: readonly VenusLander[] = [
  { name: gear.name, news: gear.news, lastsMs: 32 * MIN },
  { name: sensors.name, news: sensors.news, lastsMs: 127 * MIN },
  { name: pumps.name, news: pumps.news, lastsMs: 52 * H },
  { name: helicopters.name, news: helicopters.news, lastsMs: 144 * H },
];

/** Fire stations work from a wildfire's start, with the suits (lander 1), not only once it has stopped surging
 *  (WILDFIRE_SURGE_MS). */
export const wildfireGear = (level: number): boolean => level >= 1;
/** With the sensors (lander 2) no fire starts by itself in range of the city's powered fire stations, where without them
 *  most don't (FIRE_PREVENTED_P). */
export const fireSensors = (level: number): boolean => level >= 2;
/** How far a city's fire stations reach (tiles): further with the pumps (lander 3). */
export const fireStationRange = (level: number): number => FIRE_STATION_RANGE + (level >= 3 ? 2 : 0);
/** ...at most. */
export const FIRE_STATION_RANGE_MAX = FIRE_STATION_RANGE + 2;
/** Each of a city's fire stations has a helicopter (fireheli.ts), with the last of them (lander 4). */
export const fireHelicopters = (level: number): boolean => level >= 4;

/** What the landers have brought a city at this fire level, for its fire stations' card, in the order they came: what
 *  each station does with it while it has power. */
export function fireBoons(level: number): string[] {
  return [
    ...(wildfireGear(level) ? [gear.does] : []),
    ...(fireSensors(level) ? [sensors.does] : []),
    ...(fireStationRange(level) > FIRE_STATION_RANGE ? [pumps.does(fireStationRange(level))] : []),
    ...(fireHelicopters(level) ? [helicopters.does] : []),
  ];
}

/** A lander that has done its work: its wreck is what is left. */
export const isWreck = (f: Pick<FlightInfo, 'kind' | 'leaveAt'>, now: number): boolean => f.kind === 'venus' && f.leaveAt !== null && now >= f.leaveAt;
/** The scientists of a city at this fire level expect more of the next one (moonui.ts): not before the first has
 *  taught them something, nor with none left to send. They say no more than that: what a lander brings is told after it. */
export const nextLanderBetter = (level: number): boolean => level > 0 && level < VENUS_LANDERS.length;

/** Venus' map (tools/src/gen-venus.ts): small, as little happens there (a tile is about 37 km). */
export const VENUS_W = 1024,
  VENUS_H = 512;
/** Where a city's landers stand in its field, the first to the last (tiles from its corner). */
const FIELD: readonly { x: number; y: number }[] = [
  { x: 0, y: 0 },
  { x: 5, y: 2 },
  { x: 1, y: 5 },
  { x: 7, y: 6 },
];
/** Where lander `n` (1, 2...) of mayor `ownerId`'s city comes down on Venus (its top-left tile: it stands on two by
 *  two): the city's field is by its mayor's id, anywhere but near the poles. */
export function venusSpot(ownerId: string, n: number): { x: number; y: number } {
  let h = 2166136261;
  for (const c of ownerId) h = Math.imul(h ^ c.charCodeAt(0), 16777619) >>> 0;
  const at = FIELD[(n - 1) % FIELD.length];
  const high = Math.floor(VENUS_H * 0.2); // (the poles left out: above latitude 54)
  return { x: 4 + (h % (VENUS_W - 20)) + at.x, y: high + (Math.floor(h / 1009) % (VENUS_H - 2 * high - 10)) + at.y };
}
type Lander = Pick<FlightInfo, 'ownerId' | 'n'>;
/** The same place in degrees. */
export const venusSite = (f: Lander): { lat: number; lon: number } => {
  const p = venusSpot(f.ownerId ?? '', f.n ?? 1);
  return tileToLonLat(p.x + 1, p.y + 1, VENUS_W, VENUS_H);
};
/** Where and when lander `f` comes down on the map (its top-left tile; ms epoch, the server's: in sight from, on the
 *  ground at); null for any other flight. */
export const venusDown = (f: Pick<FlightInfo, 'kind' | 'launchAt' | 'arriveAt'> & Lander): { x: number; y: number; from: number; at: number } | null =>
  f.kind === 'venus' ? { ...venusSpot(f.ownerId ?? '', f.n ?? 1), from: venusUnderAt(f), at: f.arriveAt } : null;

/** The way down: from its arrival round Venus to the ground, at most this long (ms, as played) and this share of its
 *  flight; the last of it, under the clouds, is on the map. */
const DOWN_MS = 10 * MIN,
  DOWN_SHARE = 0.1;
const UNDER_MS = 60_000,
  UNDER_SHARE = 0.4;
type Way = Pick<FlightInfo, 'launchAt' | 'arriveAt'>;
/** When lander `f` starts down (server ms). */
export const venusDownAt = (f: Way): number => f.arriveAt - Math.min(DOWN_MS, (f.arriveAt - f.launchAt) * DOWN_SHARE);
/** When it comes out under the clouds. */
export const venusUnderAt = (f: Way): number => f.arriveAt - Math.min(UNDER_MS, (f.arriveAt - venusDownAt(f)) * UNDER_SHARE);
