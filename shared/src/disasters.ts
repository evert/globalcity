// Natural disasters. Each kind only happens where it happens on Earth: the world generator records, per chunk,
// which kinds are possible there (data/world-*/hazards.bin, one byte of HAZARD bits per chunk), from plate
// boundaries, elevation, climate and storm regions. Disasters strike about every 15 minutes in the whole world,
// always a city whose mayor is online, and everyone playing is told. A disaster only touches the plots of the
// city it strikes, but a tornado or a monster can cross into the next, if its mayor is online too.

import { copy } from './copy/index.ts';

export enum Disaster {
  Earthquake = 0,
  Flood = 1,
  Tornado = 2,
  Storm = 3,
  Wildfire = 4,
  Blizzard = 5,
  /** not a natural disaster: a nuclear plant that an earthquake or a tornado brings down melts down (MELTDOWN_*); fire can't touch it */
  Meltdown = 6,
  /** not on the hazard map: the ground opens under a dense downtown (sinkhole.ts) */
  Sinkhole = 7,
  /** not a natural disaster, and rarer by itself than any (the monsters setting): drawn to pollution, it walks through the city (server/src/monster.ts) */
  Monster = 8,
  /** not random either, an admin's command alone: asteroid.ts */
  Asteroid = 9,
}
/** the natural disasters (0..DISASTER_COUNT-1): these strike at random, where the hazard map allows */
export const DISASTER_COUNT = 6;
/** one past the last kind (a number may be unused: isDisaster) */
export const DISASTER_KINDS = 10;
export const isDisaster = (kind: number): kind is Disaster => DISASTERS[kind as Disaster] !== undefined;
/** hazards.bin bits: the disasters possible in a chunk */
export const hazardBit = (d: Disaster): number => 1 << d;

export interface DisasterInfo {
  name: string;
  emoji: string;
  verb: string;
}
export const DISASTERS: Record<Disaster, DisasterInfo> = {
  [Disaster.Earthquake]: { name: copy.disasters.disasters.Earthquake.name, emoji: '🌋', verb: copy.disasters.disasters.Earthquake.verb },
  [Disaster.Flood]: { name: copy.disasters.disasters.Flood.name, emoji: '🌊', verb: copy.disasters.disasters.Flood.verb },
  [Disaster.Tornado]: { name: copy.disasters.disasters.Tornado.name, emoji: '🌪', verb: copy.disasters.disasters.Tornado.verb },
  [Disaster.Storm]: { name: copy.disasters.disasters.Storm.name, emoji: '🌀', verb: copy.disasters.disasters.Storm.verb },
  [Disaster.Wildfire]: { name: copy.disasters.disasters.Wildfire.name, emoji: '🔥', verb: copy.disasters.disasters.Wildfire.verb },
  [Disaster.Blizzard]: { name: copy.disasters.disasters.Blizzard.name, emoji: '❄️', verb: copy.disasters.disasters.Blizzard.verb },
  [Disaster.Meltdown]: { name: copy.disasters.disasters.Meltdown.name, emoji: '☢️', verb: copy.disasters.disasters.Meltdown.verb },
  [Disaster.Sinkhole]: { name: copy.disasters.disasters.Sinkhole.name, emoji: '🕳️', verb: copy.disasters.disasters.Sinkhole.verb },
  [Disaster.Monster]: { name: copy.disasters.disasters.Monster.name, emoji: '🦎', verb: copy.disasters.disasters.Monster.verb },
  [Disaster.Asteroid]: { name: copy.disasters.disasters.Asteroid.name, emoji: '☄️', verb: copy.disasters.disasters.Asteroid.verb },
};

// ---- nuclear meltdown ----
/** Radioactive fallout: up to this many tiles of radiation (RADTILE)... */
export const MELTDOWN_FALLOUT = 200;
/** ... within this many tiles of the plant (thicker near it), on open ground, roads, rail, power lines and woods of
 *  the stricken city (never on a building, and never in another city). */
export const MELTDOWN_RADIUS = 20;
/** A radiation tile fades back to bare ground after this long on average, in real time, the mayor online or not
 *  (server config radiationMeanMs). */
export const RADIATION_MEAN_MS = 12 * 60 * 60_000;
/** Homes, shops and industry with radiation this close (tiles, Chebyshev, from the zone's centre) lose their
 *  services: nobody moves in, and the people there leave. */
export const RADIATION_REACH = 3;
/** A nuclear plant also melts down by itself, now and then (as in Micropolis), though far more rarely than any natural
 *  disaster strikes: once in this much time its mayor spends online, on average (3 days of play; with an hour or two a
 *  day, about once a month). Only while the mayor plays, past DISASTER_JOIN_GRACE_MS, and not within DISASTER_CITY_GAP_MS
 *  of the city's last disaster; it counts as the city's disaster. Half as often with a powered university (MELTDOWN_UNIVERSITY_FACTOR). */
export const MELTDOWN_RANDOM_MS = 3 * 24 * 60 * 60_000;
/** A city with a powered university has its plants melt down by themselves this much as often. */
export const MELTDOWN_UNIVERSITY_FACTOR = 0.5;

/** At most one disaster in the whole world in this long. */
export const DISASTER_MIN_GAP_MS = 10 * 60_000;
/** ...and a city that was struck is spared for this long (real time), however few other cities can be struck. */
export const DISASTER_CITY_GAP_MS = 4 * 60 * 60_000;
/** Once the gap has passed, the chance per simulation step that a disaster strikes one of the cities that can be
 *  struck (60 steps in 5 minutes at 5 s): on average 5 minutes later, so roughly one every 15 minutes worldwide. */
export const DISASTER_STEP_P = 1 / 60;
/** A mayor who just came online is spared for this long (real time): with few playing, the disaster waiting for a
 *  city to strike would otherwise land on whoever joins, within minutes. */
export const DISASTER_JOIN_GRACE_MS = 10 * 60_000;
/** Small towns are spared: disasters start once a city has this many people (the fire station milestone). */
export const DISASTER_MIN_POP = 15_000;

// ---- where storms and tornadoes happen (lat/lon boxes: [south, north, west, east]) ----
/** Tornado Alley and the other regions with frequent strong tornadoes. */
export const TORNADO_REGIONS: readonly [number, number, number, number][] = [
  [29, 46, -104, -82], // US Great Plains and Midwest ("Tornado Alley", "Dixie Alley")
  [-38, -24, -66, -52], // Argentina, Uruguay, southern Brazil
  [20, 27, 85, 93], // Bangladesh and eastern India
  [44, 53, -2, 30], // central Europe (rarer, but real)
  [-38, -26, 140, 154], // eastern Australia
];
/** Tropical cyclone basins (hurricanes, typhoons, cyclones), where they make landfall. */
export const STORM_REGIONS: readonly [number, number, number, number][] = [
  [8, 36, -100, -58], // North Atlantic: Caribbean, Gulf of Mexico, US east coast
  [8, 32, -118, -94], // eastern Pacific: Mexico's Pacific coast
  [5, 40, 100, 146], // western Pacific typhoons: Philippines, China, Taiwan, Japan, Korea
  [8, 25, 78, 98], // Bay of Bengal and Arabian Sea coasts
  [-28, -8, 30, 62], // southwest Indian Ocean: Madagascar, Mozambique
  [-30, -10, 110, 160], // northern Australia and the southwest Pacific
];
export const inRegions = (regions: readonly [number, number, number, number][], lat: number, lon: number): boolean =>
  regions.some(([s, n, w, e]) => lat >= s && lat <= n && lon >= w && lon <= e);

/** Active disasters the clients draw (tornadoes move; the others are where they are). */
export interface ActiveDisaster {
  id: number;
  kind: Disaster;
  x: number;
  y: number;
  ownerId: string;
  city: string;
  until: number;
}
