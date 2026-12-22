// What the cockpit's instruments show for a mission (cockpit.ts draws it, whatever the mission). The stages on the
// lamps come from the mission's legs (missions.ts, rockets.ts): each leg a burn and what the craft is in after it, so
// a weather satellite flies ASCENT → POLAR ORB, a communications satellite ASCENT → EARTH ORB → GTO BURN → TRANSFER →
// GEO BURN → GEO ORBIT, a Moon lander on to CONTACT. A new leg (out to Mars, say) is a new row in LEG_STAGES; a new
// kind of flight, a feed that says where along them it is, what the green screen shows and which worlds matter.
// The flights to the Moon (lander and orbiter: lunarFeed) have the lander's panel; a crew on the long way to Mars
// (shipFeed) the ship's, its stages from the times of its cruise.
import {
  BODY,
  MARS_ENTRY_MS,
  PLANET_ORBIT,
  FLIGHT_BURN_H,
  FLIGHT_H,
  MISSIONS,
  MOON_DIST_KM,
  arrivesAt,
  awaitingSite,
  engineBurning,
  missionTimeAt,
  type BodyId,
  type LegId,
  type FlightInfo,
  type MissionKind,
  copy,
  isPlanetKind,
  planetOf,
  CREW_FOOD_KG_DAY,
  CREW_O2_KG_DAY,
  CREW_WATER_KG_DAY,
  MARS_BASE,
} from '@globalcity/shared';
import type { CockpitStyle, LifeLamp, ScopePicture } from './cockpit.ts';
import { cruiseBurns } from './venuscraft.ts';

/** Each leg on the lamps: its burn, what the craft is in once it is done (10 letters at most), and the short names of
 *  the burn's start and of the arrival after it, if worth a countdown (4 letters at most). */
export const LEG_STAGES: Record<LegId, { burn: string; after: string; event?: string; arrive?: string }> = {
  climb: { burn: copy.cockpit.legStages.climb.burn, after: copy.cockpit.legStages.climb.after },
  climbPolar: { burn: copy.cockpit.legStages.climbPolar.burn, after: copy.cockpit.legStages.climbPolar.after },
  gto: { burn: copy.cockpit.legStages.gto.burn, after: copy.cockpit.legStages.gto.after, event: 'GTO' },
  geo: { burn: copy.cockpit.legStages.geo.burn, after: copy.cockpit.legStages.geo.after, event: 'GEO' },
  tli: { burn: copy.cockpit.legStages.tli.burn, after: copy.cockpit.legStages.tli.after, event: 'TLI' },
  loi: { burn: copy.cockpit.legStages.loi.burn, after: copy.cockpit.legStages.loi.after, event: 'LOI' },
  descent: {
    burn: copy.cockpit.legStages.descent.burn,
    after: copy.cockpit.legStages.descent.after,
    event: 'PDI',
    arrive: copy.cockpit.legStages.descent.arrive,
  },
};

/** A mission's stages, in order: two per leg, a burn and what follows it. */
export const stagesOf = (legs: readonly LegId[]): string[] => legs.flatMap((l) => [LEG_STAGES[l].burn, LEG_STAGES[l].after]);
/** The countdowns' names per stage (a burn's start, an arrival), in the same order; '' for none. */
const eventsOf = (legs: readonly LegId[]): string[] => legs.flatMap((l) => [LEG_STAGES[l].event ?? '', LEG_STAGES[l].arrive ?? '']);

/** A flight's mission. */
export const missionKind = (m: FlightInfo): MissionKind => m.kind;

/** The worlds that matter to a mission: a range row and a view button each (the destination first). */
export function bodiesOf(kind: MissionKind): BodyId[] {
  if (MISSIONS[kind].earthOrbit) return ['earth'];
  return isPlanetKind(kind) ? [planetOf(kind), 'earth'] : ['moon', 'earth'];
}

/** What a mission's instruments show, but for what the globe works out from where the craft is (the ranges, the
 *  buttons' state). */
export interface CockpitFeed {
  title: string;
  stages: readonly string[];
  stage: number;
  burning: boolean;
  hold: string | null;
  kmS: number;
  sinceMs: number;
  next: { name: string; ms: number } | null;
  scope: ScopePicture;
  bodies: readonly BodyId[];
  /** the ship's panel (CockpitData) */
  style?: CockpitStyle;
  kmSFrom?: BodyId;
  crew?: { aboard: number; seats: number };
  life?: Record<'o2' | 'h2o' | 'food' | 'power', LifeLamp>;
}

/** The lunar timeline (lunar.ts), flight hours: when each stage starts, two per leg (climb, tli, loi, descent). */
const LUNAR_STARTS = [
  0,
  FLIGHT_BURN_H.ascent,
  FLIGHT_H.tli - FLIGHT_BURN_H.burn,
  FLIGHT_H.tli,
  FLIGHT_H.loi,
  FLIGHT_H.loi + FLIGHT_BURN_H.burn,
  FLIGHT_H.descent,
  FLIGHT_H.land,
];

/**
 * A flight to the Moon (a lander, or an orbiter, which stops in lunar orbit): `h` its flight hours at the real pace,
 * `here` and `moonC` where it and the Moon are in the flight's plane (km, lunar.ts), `path` the way out.
 */
export function lunarFeed(
  m: FlightInfo,
  serverNow: number,
  h: number,
  kmS: number,
  here: { x: number; y: number },
  moonC: { x: number; y: number },
  path: readonly { x: number; y: number }[],
): CockpitFeed {
  const kind = missionKind(m),
    def = MISSIONS[kind];
  const stages = stagesOf(def.legs),
    events = eventsOf(def.legs);
  let stage = 0;
  while (stage + 1 < stages.length && h >= LUNAR_STARTS[stage + 1]) stage++;
  // no plot picked yet: no countdown past the Moon (it waits in lunar orbit for its mayor)
  const waits = m.cx === null;
  let next: CockpitFeed['next'] = null;
  for (let i = stage + 1; i < stages.length && !next; i++) {
    if (waits && LUNAR_STARTS[i] > FLIGHT_H.loi) break;
    if (events[i]) next = { name: events[i], ms: missionTimeAt(m, LUNAR_STARTS[i]) - serverNow };
  }
  const near = h >= FLIGHT_H.loi;
  let scope: ScopePicture;
  if (near) {
    // round the Moon: its orbit 111 km up drawn well clear of it (too close to tell apart at the screen's size)
    const dx = here.x - moonC.x,
      dy = here.y - moonC.y,
      up = Math.max(0, Math.min(1.5, (Math.hypot(dx, dy) - BODY.moon.r) / 111)),
      a = Math.atan2(dy, dx),
      r = 11 + 6 * up;
    scope = {
      title: copy.cockpit.lunarFeed.lunarOrbit,
      box: { x0: -16, y0: -16, x1: 16, y1: 16 },
      bodies: [{ x: 0, y: 0, r: 11 }],
      rings: [{ x: 0, y: 0, r: 17, on: true }],
      path: [],
      craft: { x: r * Math.cos(a), y: r * Math.sin(a) },
    };
  } else {
    // the Earth to the Moon: the path out, the Moon's orbit, the Moon where it is now
    let x1 = 0,
      y0 = 0,
      y1 = 0;
    for (const p of [...path, moonC]) {
      x1 = Math.max(x1, p.x);
      y0 = Math.min(y0, p.y);
      y1 = Math.max(y1, p.y);
    }
    scope = {
      title: copy.cockpit.lunarFeed.trajectory,
      box: { x0: -60_000, y0: y0 - 40_000, x1: x1 + 30_000, y1: y1 + 40_000 },
      bodies: [
        { x: 0, y: 0, r: BODY.earth.r, px: 2 },
        { x: moonC.x, y: moonC.y, r: BODY.moon.r, px: 1 },
      ],
      rings: [{ x: 0, y: 0, r: MOON_DIST_KM }],
      path,
      craft: here,
    };
  }
  return {
    title: `${m.cityName} · ${def.name}${(m.n ?? 1) > 1 && kind === 'lander' ? ` ${m.n}` : ''}`,
    stages,
    stage,
    // (not lit while it counts down on the pad)
    burning: engineBurning(h) && serverNow >= m.launchAt,
    hold: awaitingSite(m, serverNow) ? copy.cockpit.lunarFeed.pickSite : null,
    kmS,
    sinceMs: serverNow - m.launchAt,
    next: waits && serverNow >= arrivesAt(m) ? null : next,
    scope,
    bodies: bodiesOf(kind),
  };
}

/** Seats in a crew's ship to Mars. */
export const SHIP_SEATS = MARS_BASE.crewSeats;
/** The days of water, oxygen and food a crew rocket brings each of its crew (baseworld.ts). */
export const SHIP_SUPPLY_DAYS = MARS_BASE.crewSupplyDays;
/** With less than this to spare (days) a life lamp goes amber. */
const SPARE_DAYS = 2;
const DAY_MS = 86_400_000;

/** A life lamp for what `crew` carry of one thing used at `kgDay` each a day: `sinceMs` into their flight, `leftMs` of
 *  it still to go (to touchdown, or to Mars while that isn't known). */
export function lifeLamp(crew: number, kgDay: number, sinceMs: number, leftMs: number): LifeLamp {
  if (crew <= 0) return 'off';
  const carried = crew * SHIP_SUPPLY_DAYS * kgDay,
    left = carried - crew * kgDay * Math.max(0, sinceMs / DAY_MS),
    need = crew * kgDay * Math.max(0, leftMs / DAY_MS),
    spare = crew * kgDay * SPARE_DAYS;
  if (left <= 0 || left < need) return 'out';
  return left < need + spare ? 'low' : 'ok';
}

type XY = { x: number; y: number };
/** Where a ship to a planet is, as the globe works it out (km, flat): round the sun, the sun in the middle (the Earth
 *  and the planet now, the ship, its way flown and ahead), or once there round the planet, from its middle (`round`:
 *  null till then); and its speed, and what from. */
export interface ShipPlaces {
  t0: number;
  t1: number;
  kmS: number;
  from: BodyId;
  burning: boolean;
  earth: XY;
  planet: XY;
  craft: XY;
  path: readonly XY[];
  round: XY | null;
}

/** A crew's flight to Mars, its stages by time (server ms): the climb, the burn out of the Earth's orbit, the cruise,
 *  the burn into Mars orbit, round Mars till its mayor picks where it lands, the way down from orbit (the space
 *  view's), the landing (the map's), down. */
export function shipStages(m: FlightInfo, t0: number, t1: number): { name: string; at: number; event?: string }[] {
  const { out, brake } = cruiseBurns(t0, t1),
    f = copy.cockpit.marsFeed,
    land = m.marsLand;
  return [
    { name: f.ascent, at: m.launchAt },
    { name: f.tmiBurn, at: t0, event: f.tmi },
    { name: f.cruise, at: t0 + out },
    { name: f.moiBurn, at: t1 - brake, event: f.moi },
    { name: f.marsOrbit, at: t1 },
    { name: f.entry, at: land ? land.at - MARS_ENTRY_MS : Infinity, event: f.edl },
    { name: f.descent, at: land ? land.at : Infinity },
    { name: f.landed, at: land ? land.down : Infinity, event: f.land },
  ];
}

/** A crew's ship on its way to a planet (Mars): the ship's panel. */
export function shipFeed(m: FlightInfo, serverNow: number, g: ShipPlaces): CockpitFeed {
  const kind = missionKind(m),
    def = MISSIONS[kind];
  const steps = shipStages(m, g.t0, g.t1);
  let stage = 0;
  while (stage + 1 < steps.length && serverNow >= steps[stage + 1].at) stage++;
  let next: CockpitFeed['next'] = null;
  for (let i = stage + 1; i < steps.length && !next; i++) {
    const e = steps[i];
    if (e.event && Number.isFinite(e.at)) next = { name: e.event, ms: e.at - serverNow };
  }
  const planet = isPlanetKind(kind) ? planetOf(kind) : 'mars';
  let scope: ScopePicture;
  if (g.round) {
    // round the planet: its orbit drawn well clear of it, the ship lower on its way down
    const R = BODY[planet].r,
      orbitKm = isPlanetKind(kind) ? PLANET_ORBIT[kind].orbitKm : R * 1.18,
      r = Math.hypot(g.round.x, g.round.y),
      up = Math.max(0, Math.min(1.5, (r - R) / (orbitKm - R))),
      a = Math.atan2(g.round.y, g.round.x),
      rr = 11 + 6 * up;
    scope = {
      title: copy.cockpit.marsFeed.orbitScope,
      box: { x0: -18, y0: -18, x1: 18, y1: 18 },
      bodies: [{ x: 0, y: 0, r: 11 }],
      rings: [{ x: 0, y: 0, r: 17, on: true }],
      path: [],
      craft: { x: rr * Math.cos(a), y: rr * Math.sin(a) },
    };
  } else {
    // round the sun: the two orbits, the worlds where they are now, the way across
    const re = Math.hypot(g.earth.x, g.earth.y),
      rp = Math.hypot(g.planet.x, g.planet.y),
      R = Math.max(re, rp) * 1.12;
    scope = {
      title: copy.cockpit.marsFeed.transfer,
      box: { x0: -R, y0: -R, x1: R, y1: R },
      bodies: [
        { x: 0, y: 0, r: BODY.sun.r, px: 2 },
        { x: g.earth.x, y: g.earth.y, r: BODY.earth.r, px: 1 },
        { x: g.planet.x, y: g.planet.y, r: BODY[planet].r, px: 1 },
      ],
      rings: [
        { x: 0, y: 0, r: re },
        { x: 0, y: 0, r: rp },
      ],
      path: g.path,
      craft: g.craft,
    };
  }
  const arrived = serverNow >= g.t1;
  // (what they carry lasts them to touchdown, or round Mars as long as it may be)
  const since = serverNow - m.launchAt,
    left = Math.max(0, (m.marsLand?.down ?? g.t1) - serverNow);
  return {
    title: `${m.cityName} · ${def.name}`,
    stages: steps.map((s) => s.name),
    stage,
    burning: g.burning && serverNow >= m.launchAt,
    // (round Mars, till its mayor picks where it lands)
    hold: arrived && !m.marsLand ? copy.cockpit.lunarFeed.pickSite : null,
    kmS: g.kmS,
    sinceMs: serverNow - m.launchAt,
    next,
    scope,
    bodies: bodiesOf(kind),
    style: 'ship',
    kmSFrom: g.from,
    crew: { aboard: m.crew, seats: Math.max(SHIP_SEATS, m.crew) },
    life: {
      o2: lifeLamp(m.crew, CREW_O2_KG_DAY, since, left),
      h2o: lifeLamp(m.crew, CREW_WATER_KG_DAY, since, left),
      food: lifeLamp(m.crew, CREW_FOOD_KG_DAY, since, left),
      power: 'ok',
    },
  };
}
