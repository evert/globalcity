// What the cockpit's instruments show for a mission (cockpit.ts draws it, whatever the mission). The stages on the
// lamps come from the mission's legs (missions.ts, rockets.ts): each leg a burn and what the craft is in after it, so
// a weather satellite flies ASCENT → POLAR ORB, a communications satellite ASCENT → EARTH ORB → GTO BURN → TRANSFER →
// GEO BURN → GEO ORBIT, a Moon lander on to CONTACT. A new leg (out to Mars, say) is a new row in LEG_STAGES; a new
// kind of flight, a feed that says where along them it is, what the green screen shows and which worlds matter.
// Today only the flights to the Moon fly (lander and orbiter: lunarFeed).
import {
  BODY,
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
  type MissionInfo,
  type MissionKind,
} from '@globalcity/shared';
import type { CockpitLook, ScopePicture } from './cockpit.ts';

/** Each leg on the lamps: its burn, what the craft is in once it is done (10 letters at most), and the short names of
 *  the burn's start and of the arrival after it, if worth a countdown (4 letters at most). */
export const LEG_STAGES: Record<LegId, { burn: string; after: string; event?: string; arrive?: string }> = {
  climb: { burn: 'ASCENT', after: 'EARTH ORB' },
  climbPolar: { burn: 'ASCENT', after: 'POLAR ORB' },
  gto: { burn: 'GTO BURN', after: 'TRANSFER', event: 'GTO' },
  geo: { burn: 'GEO BURN', after: 'GEO ORBIT', event: 'GEO' },
  tli: { burn: 'TLI BURN', after: 'COAST', event: 'TLI' },
  loi: { burn: 'LOI BURN', after: 'LUNAR ORB', event: 'LOI' },
  descent: { burn: 'DESCENT', after: 'CONTACT', event: 'PDI', arrive: 'LAND' },
};

/** A mission's stages, in order: two per leg, a burn and what follows it. */
export const stagesOf = (legs: readonly LegId[]): string[] => legs.flatMap((l) => [LEG_STAGES[l].burn, LEG_STAGES[l].after]);
/** The countdowns' names per stage (a burn's start, an arrival), in the same order; '' for none. */
const eventsOf = (legs: readonly LegId[]): string[] => legs.flatMap((l) => [LEG_STAGES[l].event ?? '', LEG_STAGES[l].arrive ?? '']);

/** A mission's kind. (The launches have no kind yet: all of them are Moon landers till the rockets' server step.) */
export const missionKind = (m: MissionInfo): MissionKind => (m as MissionInfo & { kind?: MissionKind }).kind ?? 'lander';

/** The worlds that matter to a mission: a range row and a view button each (the destination first). */
export function bodiesOf(kind: MissionKind): BodyId[] {
  return MISSIONS[kind].earthOrbit ? ['earth'] : ['moon', 'earth'];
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
  /** where it looks when we come in */
  defaultLook: CockpitLook;
}

/** The lunar timeline (lunar.ts, Apollo 11's), flight hours: when each stage starts, two per leg (climb, tli, loi, descent). */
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
  m: MissionInfo,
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
      title: 'LUNAR ORBIT',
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
      title: 'TRAJECTORY',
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
    title: `${m.cityName} · ${def.name}${m.n > 1 && kind === 'lander' ? ` ${m.n}` : ''}`,
    stages,
    stage,
    burning: engineBurning(h),
    hold: awaitingSite(m, serverNow) ? 'PICK A SITE' : null,
    kmS,
    sinceMs: serverNow - m.launchAt,
    next: waits && serverNow >= arrivesAt(m) ? null : next,
    scope,
    bodies: bodiesOf(kind),
    // in orbit, ahead (a horizon to see); on the long way there, at the Moon
    defaultLook: stages[stage] === 'COAST' ? 'moon' : 'ahead',
  };
}
