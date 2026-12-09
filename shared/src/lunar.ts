// Lunar missions: the spaceport's reward. Once the world has researched Moon missions (science.ts), a city with a
// powered spaceport can launch to the Moon: the first launch picks a free plot there and lands the base's first
// load, up to two resupply launches follow, one in flight at a time. Each lander carries what its mayor packed, up
// to PAYLOAD_PER_LAUNCH tonnes; a base gets BASE_PAYLOAD_MAX in all, and each one-off module only once. On the Moon
// the modules are placed by hand inside the base's plot (the Moon's game in outpost mode: no simulation). Placing
// the core base wins the city the Moon base milestone, which unlocks the Moon rock museum on the Earth.
//
// The flight takes the real time: Apollo 11's timeline, launch to landing in 102 h 45 m, the three-day coast
// worked out here (flightAt) from the Earth's and the Moon's gravity on a lander leaving parking orbit.

/** What a launch costs. */
export const LAUNCH_COST = 3_000_000;
/** Tonnes a lander carries... */
export const PAYLOAD_PER_LAUNCH = 60;
/** ... and a base can ever get, over all its launches. */
export const BASE_PAYLOAD_MAX = 180;
/** Launches a base gets (the first and the resupplies). */
export const MAX_LAUNCHES = 3;
/** Apollo 11's landing site, Tranquility Base: where a base goes that no one picked a plot for. */
export const TRANQUILITY = { lat: 0.6741, lon: 23.473 } as const;
/** The research that allows launches (science.ts). */
export const MOON_TECH = 'moonmissions';

export type ModuleId = 'lander' | 'habitat' | 'control' | 'lab' | 'hydroponics' | 'icemine' | 'dish' | 'garage' | 'pad' | 'solar';
export interface ModuleDef {
  id: ModuleId;
  name: string;
  /** footprint in tiles */
  w: number;
  h: number;
  /** payload, tonnes */
  tonnes: number;
  /** one per base (all but the solar arrays) */
  unique: boolean;
  /** can be packed on a lander (the lander itself comes with the first launch) */
  packable: boolean;
  blurb: string;
}
export const MODULES: Record<ModuleId, ModuleDef> = {
  lander: { id: 'lander', name: 'Lander', w: 2, h: 2, tonnes: 0, unique: true, packable: false, blurb: 'The lander that brought the first load' },
  habitat: { id: 'habitat', name: 'Habitat', w: 3, h: 3, tonnes: 10, unique: true, packable: true, blurb: 'Where the crew lives' },
  control: { id: 'control', name: 'Control centre', w: 3, h: 3, tonnes: 8, unique: true, packable: true, blurb: 'The link to Earth' },
  lab: { id: 'lab', name: 'Research lab', w: 3, h: 3, tonnes: 8, unique: true, packable: true, blurb: 'Samples, a telescope, a robot arm' },
  hydroponics: { id: 'hydroponics', name: 'Hydroponics bay', w: 4, h: 2, tonnes: 6, unique: true, packable: true, blurb: 'Food, grown without soil' },
  icemine: { id: 'icemine', name: 'Ice mine', w: 3, h: 3, tonnes: 7, unique: true, packable: true, blurb: 'Water and oxygen from regolith ice' },
  dish: { id: 'dish', name: 'Radio dish', w: 3, h: 3, tonnes: 5, unique: true, packable: true, blurb: 'Radio astronomy and calls home' },
  garage: { id: 'garage', name: 'Rover garage', w: 3, h: 2, tonnes: 4, unique: true, packable: true, blurb: 'Where the rovers park' },
  pad: { id: 'pad', name: 'Landing pad', w: 4, h: 4, tonnes: 3, unique: true, packable: true, blurb: 'Where resupply ships land' },
  solar: { id: 'solar', name: 'Solar array', w: 2, h: 2, tonnes: 1.5, unique: false, packable: true, blurb: 'Power by lunar day' },
};
export const MODULE_IDS = Object.keys(MODULES) as ModuleId[];
export const isModuleId = (v: unknown): v is ModuleId => typeof v === 'string' && v in MODULES;
/** A module's kind in the custom-building layer (CUSTOM_BUILDINGS) and its tool. */
export const moduleKind = (id: ModuleId): string => `moon_${id}`;
/** The module a custom-building kind is, if it is one. */
export const moduleOfKind = (kind: string): ModuleId | null => {
  const id = kind.startsWith('moon_') ? kind.slice(5) : '';
  return isModuleId(id) ? id : null;
};
/** What a base needs placed for the Moon base milestone. */
export const CORE_MODULES: readonly ModuleId[] = ['habitat', 'control', 'lab', 'hydroponics', 'solar'];

/** The Moon base milestone (a special milestone, like Grand Central): placing the core base on the Moon. */
export const MOONBASE_MILESTONE = {
  id: 'moonbase',
  name: 'Moon base',
  unlock: 'Place a habitat, control centre, research lab, hydroponics bay and a solar array on the Moon',
  benefits: ['Unlocks the Moon rock museum: lots within 12 tiles gain land value', 'Commercial demand boost (tourism)', 'One per city', 'Needs power'],
} as const;

/** How many of each module, packed on a lander or waiting on the Moon. */
export type Manifest = Partial<Record<ModuleId, number>>;
export const manifestTonnes = (m: Manifest): number => Math.round(MODULE_IDS.reduce((t, id) => t + (m[id] ?? 0) * MODULES[id].tonnes, 0) * 100) / 100;
export const manifestCount = (m: Manifest): number => MODULE_IDS.reduce((n, id) => n + (m[id] ?? 0), 0);
export function addManifest(a: Manifest, b: Manifest, sign = 1): Manifest {
  const out: Manifest = { ...a };
  for (const id of MODULE_IDS) {
    const n = (out[id] ?? 0) + sign * (b[id] ?? 0);
    if (n > 0) out[id] = n;
    else delete out[id];
  }
  return out;
}

/** Why manifest `m` can't fly after the manifests already `sent` to the base, or null when it can. */
export function checkManifest(m: unknown, sent: readonly Manifest[]): string | null {
  if (!m || typeof m !== 'object') return 'Pack something first';
  const counts = m as Record<string, unknown>;
  for (const [k, v] of Object.entries(counts)) {
    if (!isModuleId(k) || !MODULES[k].packable) return `${k} can't be packed`;
    if (!Number.isInteger(v) || (v as number) < 0 || (v as number) > 99) return 'Bad count';
  }
  const man = m as Manifest;
  if (manifestCount(man) === 0) return 'Pack something first';
  const tonnes = manifestTonnes(man);
  if (tonnes > PAYLOAD_PER_LAUNCH) return `Too heavy: ${tonnes} t, a lander takes ${PAYLOAD_PER_LAUNCH} t`;
  const before = sent.reduce((t, s) => t + manifestTonnes(s), 0);
  if (before + tonnes > BASE_PAYLOAD_MAX) return `The base can only get ${BASE_PAYLOAD_MAX - before} t more`;
  for (const id of MODULE_IDS) {
    if (!MODULES[id].unique || !man[id]) continue;
    if (man[id]! > 1 || sent.some((s) => (s[id] ?? 0) > 0)) return `The base only gets one ${MODULES[id].name.toLowerCase()}`;
  }
  return null;
}

// ---- the flight ----
const H = 3_600_000;
/** Apollo 11's timeline, hours after launch: trans-lunar injection, lunar orbit insertion, powered descent, touchdown. */
export const FLIGHT_H = { tli: 2.73, loi: 75.83, descent: 102.53, land: 102.75 } as const;
/** Launch to touchdown, at the real pace. */
export const FLIGHT_MS = FLIGHT_H.land * H;

export type FlightPhase = 'earth-orbit' | 'coast' | 'lunar-orbit' | 'descent' | 'landed';
export const PHASE_NAMES: Record<FlightPhase, string> = {
  'earth-orbit': 'In Earth orbit',
  coast: 'Coasting to the Moon',
  'lunar-orbit': 'In lunar orbit',
  descent: 'Descending',
  landed: 'Landed',
};

const GM_EARTH = 398600.4,
  GM_MOON = 4902.8,
  MOON_KM = 384_400,
  R0 = 6700,
  GOAL = MOON_KM - 1737.4 - 110,
  DT = 20;
/** The coast, every 10 minutes from trans-lunar injection: distance from the Earth (km) and speed (km/s). A
 *  lander leaving parking orbit on a straight line out, under the Earth's and the Moon's pull, with the speed that
 *  brings it to lunar orbit at Apollo 11's time. */
const COAST: readonly (readonly [number, number])[] = (() => {
  const coastS = (FLIGHT_H.loi - FLIGHT_H.tli) * 3600;
  const fly = (v0: number, keep: [number, number][] | null): number => {
    let r = R0,
      v = v0,
      t = 0;
    keep?.push([r, v]);
    while (t < coastS * 1.5) {
      v += (-GM_EARTH / (r * r) + GM_MOON / ((MOON_KM - r) * (MOON_KM - r))) * DT;
      r += v * DT;
      t += DT;
      if (keep && t % 600 === 0) keep.push([r, v]);
      if (r >= GOAL || v < 0) break;
    }
    return r >= GOAL ? t : Infinity;
  };
  let lo = 10.6,
    hi = 11.2;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (fly(mid, null) > coastS) lo = mid;
    else hi = mid;
  }
  const out: [number, number][] = [];
  fly(hi, out);
  return out;
})();

/** The coast at flight hour `h` (between trans-lunar injection and lunar orbit insertion): distance (km) and speed
 *  (km/s), between the table's 10-minute steps. */
function coastAt(h: number): readonly [number, number] {
  const f = Math.max(0, ((h - FLIGHT_H.tli) * 3600) / 600),
    i = Math.min(COAST.length - 1, Math.floor(f)),
    j = Math.min(COAST.length - 1, i + 1),
    t = f - i;
  return [COAST[i][0] + (COAST[j][0] - COAST[i][0]) * t, COAST[i][1] + (COAST[j][1] - COAST[i][1]) * t];
}

export interface FlightState {
  phase: FlightPhase;
  /** distance from the Earth's centre, km */
  km: number;
  /** speed, km/s */
  kmS: number;
  /** 0 at launch, 1 at touchdown, along the way to the Moon (for drawing it between the two) */
  progress: number;
}
/** Where a lander is `ms` after launch, at the real pace (scale a sped-up flight's time before asking). */
export function flightAt(ms: number): FlightState {
  const h = Math.max(0, ms) / H;
  if (h < FLIGHT_H.tli) return { phase: 'earth-orbit', km: 6563, kmS: 7.79, progress: 0 };
  if (h < FLIGHT_H.loi) {
    const [r, v] = coastAt(h);
    return { phase: 'coast', km: r, kmS: Math.abs(v), progress: (r - R0) / (GOAL - R0) };
  }
  if (h < FLIGHT_H.descent) return { phase: 'lunar-orbit', km: MOON_KM, kmS: 1.63, progress: 1 };
  if (h < FLIGHT_H.land) return { phase: 'descent', km: MOON_KM, kmS: (1.63 * (FLIGHT_H.land - h)) / (FLIGHT_H.land - FLIGHT_H.descent), progress: 1 };
  return { phase: 'landed', km: MOON_KM, kmS: 0, progress: 1 };
}

// ---- the path, to draw ----
// In the plane of the flight: the Earth at the origin, +x towards where the Moon is at lunar orbit insertion, +y the
// way the Moon goes round (km). Apollo-like: a parking orbit 185 km up, then trans-lunar injection at its perigee onto
// a long ellipse whose far end meets the Moon, then a circular orbit 111 km over the Moon and the descent.
export const EARTH_KM = 6371,
  MOON_R_KM = 1737.4,
  MOON_DIST_KM = MOON_KM;
const PARK_KM = 6563,
  PARK_H = 88.2 / 60,
  TLI_E = 0.97,
  TLI_P = PARK_KM * (1 + TLI_E),
  /** the ellipse's true anomaly where it reaches the Moon's distance; its perigee (the burn) is that far behind +x */
  NU_END = Math.acos((TLI_P / MOON_KM - 1) / TLI_E),
  LUNAR_ORBIT_H = 2;
export const LUNAR_ORBIT_KM = MOON_R_KM + 111;
/** The Moon's mean motion round the Earth, radians per ms (a sidereal month). */
export const MOON_RAD_PER_MS = (2 * Math.PI) / (27.321661 * 86_400_000);
/** A point on the transfer ellipse `r` km from the Earth (on the way out). */
function onTransfer(r: number): { x: number; y: number } {
  const a = -NU_END + Math.acos(Math.max(-1, Math.min(1, (TLI_P / r - 1) / TLI_E)));
  return { x: r * Math.cos(a), y: r * Math.sin(a) };
}
/** The coast table's distance at lunar orbit insertion. */
const COAST_END_R = coastAt(FLIGHT_H.loi)[0];
/** Where the coast ends (lunar orbit insertion), and from there the angle round the Moon its orbit starts at. */
const COAST_END = onTransfer(GOAL),
  ORBIT_START = Math.atan2(COAST_END.y, COAST_END.x - MOON_KM);

/**
 * Where a lander is at flight hour `h` (at the real pace), in the plane of the flight (km). `moonAngle`: where the
 * Moon is then, radians round from +x (it is at +x at lunar orbit insertion; once there the lander circles it).
 */
export function flightPoint(h: number, moonAngle = 0): { x: number; y: number } {
  if (h < FLIGHT_H.tli) {
    const a = -NU_END - (2 * Math.PI * (FLIGHT_H.tli - h)) / PARK_H;
    return { x: PARK_KM * Math.cos(a), y: PARK_KM * Math.sin(a) };
  }
  if (h < FLIGHT_H.loi) {
    // the coast's distance, stretched to run from the parking orbit to the coast's end (its table starts a little
    // higher and stops a little short; near the burn a few km are degrees round the ellipse)
    const f = (coastAt(h)[0] - R0) / (COAST_END_R - R0);
    return onTransfer(PARK_KM + (GOAL - PARK_KM) * Math.max(0, Math.min(1, f)));
  }
  const r =
    h < FLIGHT_H.descent
      ? LUNAR_ORBIT_KM
      : LUNAR_ORBIT_KM + (MOON_R_KM - LUNAR_ORBIT_KM) * Math.min(1, (h - FLIGHT_H.descent) / (FLIGHT_H.land - FLIGHT_H.descent));
  const a = ORBIT_START + (2 * Math.PI * (Math.min(h, FLIGHT_H.land) - FLIGHT_H.loi)) / LUNAR_ORBIT_H;
  return { x: MOON_KM * Math.cos(moonAngle) + r * Math.cos(a), y: MOON_KM * Math.sin(moonAngle) + r * Math.sin(a) };
}

/** The transfer from the parking orbit to the Moon, as `n` + 1 points (km, the plane of the flight), for a dashed line. */
export function transferPath(n = 96): { x: number; y: number }[] {
  const out: { x: number; y: number }[] = [];
  for (let i = 0; i <= n; i++) {
    // closer together near the Earth, where it bends most
    const t = i / n;
    out.push(onTransfer(PARK_KM + (GOAL - PARK_KM) * t * t));
  }
  return out;
}
export const PARKING_ORBIT_KM = PARK_KM;

/** Is the engine burning at flight hour `h`: the climb to orbit, trans-lunar injection (about 6 minutes), lunar orbit
 *  insertion, the descent. */
export function engineBurning(h: number): boolean {
  return (
    h < 0.2 || (h > FLIGHT_H.tli - 0.1 && h < FLIGHT_H.tli) || (h >= FLIGHT_H.loi && h < FLIGHT_H.loi + 0.1) || (h >= FLIGHT_H.descent && h < FLIGHT_H.land)
  );
}

/** A lander with no plot to land on yet (its base's first) stays in lunar orbit from its descent's time on, till its
 *  mayor picks one: its flight hour `h`, held to the last orbit before the descent (the same place round the Moon). */
function heldInOrbit(h: number): number {
  if (h < FLIGHT_H.descent) return h;
  return h - (Math.floor((h - FLIGHT_H.descent) / LUNAR_ORBIT_H) + 1) * LUNAR_ORBIT_H;
}
type Flight = Pick<MissionInfo, 'launchAt' | 'landAt'> & { cx?: number | null };
/** Flight hours (at the real pace) of a mission at `now` (one with no plot yet held in lunar orbit). */
export const missionHours = (m: Flight, now: number): number => {
  const h = (((now - m.launchAt) / Math.max(1, m.landAt - m.launchAt)) * FLIGHT_MS) / H;
  return m.cx === null ? heldInOrbit(h) : h;
};
/** When (ms epoch, this mission's own clock) it reaches flight hour `h`. */
export const missionTimeAt = (m: Pick<MissionInfo, 'launchAt' | 'landAt'>, h: number): number => m.launchAt + ((h * H) / FLIGHT_MS) * (m.landAt - m.launchAt);

/** When a mission reaches the Moon (lunar orbit insertion): from then on its mayor can pick the plot it lands on. */
export const arrivesAt = (m: Pick<MissionInfo, 'launchAt' | 'landAt'>): number => missionTimeAt(m, FLIGHT_H.loi);
/** Is this lander waiting in lunar orbit for its mayor to pick a plot? */
export const awaitingSite = (m: Flight, now: number): boolean => m.cx === null && now >= arrivesAt(m);

/** A launch as everyone sees it (the server's list of missions, ServerMsg 'missions'). */
export interface MissionInfo {
  /** the base's city and mayor */
  cityName: string;
  mayor: string;
  ownerId: string | null;
  /** 1 for the first launch, 2 and 3 resupplies */
  n: number;
  /** ms epoch; landAt - launchAt is FLIGHT_MS, or less on a sped-up test server */
  launchAt: number;
  landAt: number;
  /** the base's plot on the Moon; null till the first lander reaches the Moon and its mayor picks one */
  cx: number | null;
  cy: number | null;
}
/** A mission's flight state at `now`, its time scaled to the real pace (one with no plot yet held in lunar orbit). */
export const missionFlight = (m: Flight, now: number): FlightState => flightAt(missionHours(m, now) * H);

/** A base as everyone sees it (on the Moon's page: its plot and what has landed). */
export interface MoonBaseInfo {
  id: string;
  ownerId: string | null;
  cityName: string;
  mayor: string;
  color: string;
  /** its plot; null while its first lander is on its way or waiting in lunar orbit for its mayor to pick one */
  cx: number | null;
  cy: number | null;
  /** launches flown (landed or on their way) */
  launches: number;
  /** a milestone reached */
  complete: boolean;
}
/** A mayor's own base, with what's waiting to be placed (sent to its owner). */
export interface MyMoonBase extends MoonBaseInfo {
  /** landed, not yet placed */
  stock: Manifest;
  /** everything sent so far, landed or not */
  sent: Manifest[];
  /** a ship on its way: when it lands */
  inFlight: MissionInfo | null;
}
