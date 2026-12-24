// Space: the solar system round the world on the screen ("this world"), in 3D (WebGL, spacegl.ts). It opens on this world as a globe (the
// zoomed-out map's own images wrapped round a ball, in the flat map's colours, with the real snow, the real night,
// city lights on the night side and the real clouds); drag to turn it, scroll or pinch to zoom; zooming in far enough,
// or double-clicking a spot, hands over to the flat map there. Zoom out and the rest is there where it really is
// now (solar.ts): the Moon, the sun, the planets and their larger moons, each with its own map at the detail its size
// on the screen needs (spacetex.ts), the stars behind them all. A click on anything shows what it is; a double-click
// flies there and turns round it instead (a flight too, a lander or a satellite: the camera follows it). Other
// players show as dots with their names where they look or point on this world (on the side facing us), and while
// it is open it is what we report as our own view (viewReport).
import {
  isWorldId,
  nightLevel,
  WORLD_H,
  WORLD_W,
  fmtHe3,
  shownHe3,
  TILE_PX,
  AU_KM,
  BODY,
  BODIES,
  applyFrame,
  apparentMagnitude,
  bodyFrame,
  orbitPath,
  solarSystem,
  subsolarPointOn,
  skyUnit,
  brightestNear,
  describeSpectrum,
  raDecOf,
  hopShare,
  hopTopKm,
  missionFlight,
  missionHours,
  missionTimeAt,
  engineBurning,
  BURST_MS,
  FLIGHT_BURN_H,
  FLIGHT_H,
  MOON_DIST_KM,
  MOON_R_KM,
  EARTH_KM,
  PHASE_NAMES,
  arrivesAt,
  awaitingSite,
  type BodyId,
  type WorldId,
  type BodyState,
  MISSIONS,
  flightStage,
  homeClimb,
  homeEntryMs,
  homeFromMars,
  homeOut,
  MARS_CREW_LANDER_KIND,
  isPlanetKind,
  planetOf,
  toPlanet,
  WORLD_IDS,
  type MissionPlanet,
  type PlanetFlight,
  type FlightInfo,
  type MissionKind,
  SHIP_LANDERS,
  VENUS_W,
  VENUS_H,
  EARTH_W,
  EARTH_H,
  MOON_W,
  MOON_H,
  CHUNK,
  tileToLonLat,
  floating,
  orbitPlan,
  orbitAt,
  orbitRing,
  descentOf,
  missionLower,
  climbEnd,
  cruiseStart,
  planetTransfer,
  cruiseView,
  planetOrbitAt,
  planetProbeAt,
  moonRocket,
  stagesFrom,
  earthAt,
  planetAt,
  bodyInText,
  PLANET_ORBIT,
  type PlanetTransfer,
  entryAt,
  type OrbitPlan,
  type SplashInfo,
  type BurstInfo,
  lunarPlan,
  lunarPole,
  lunarAt,
  lunarCoastPath,
  lunarOrbitRing,
  lunarEntry,
  lunarFlat,
  parkingRing,
  type LunarPlan,
  copy,
  groundLegAt,
  DROP,
  DROP_MS,
  dropAt,
  dropFire,
  dropId,
  dropPath,
  type DropPath,
  type AsteroidInfo,
  type AsteroidPath,
  type BodyDef,
  asteroidPath,
  type FlareInfo,
  eclipticDir,
  flareFront,
  FLARE_REACH_AU,
  SPIRAL,
  STORM_MS,
  STORM_WARN_MS,
  MARS_W,
  MARS_H,
  MARS_ENTRY,
  MARS_ENTRY_MS,
  marsCruiseStageAt,
  marsEntryAt,
  marsEntryFire,
  marsEntryFiring,
  marsEntryPath,
  marsEntryStart,
  marsEntryTurned,
  marsEntryWay,
  FLIGHT_SPEED,
  SHIP_SPEED,
} from '@globalcity/shared';
import { BLAST_MS } from './asteroidview.ts';
import { ROCK_TURN_MS, hitPoint, isRock, itHits, lastWay, rockDef, rockFrame, rockGround, rockId, unpushed } from './rockflight.ts';
import { perfEnd, perfNow } from './perf.ts';
import { versioned } from './assets.ts';
import { fmtDuration } from './moonui.ts';
import { nightShade, sunAt, sunNow } from './night.ts';
import { drawShaded, type Twin } from './nightsprite.ts';
import { lowGraphics, onLowGraphics } from './lowgfx.ts';
import { AT_SEA, CAPSULE, CHUTES, PROBE, SATELLITE, SPACECRAFT, VENUS_CAPSULE, VENUS_CHUTES, VENUS_POD, drawPixels, drawPlasma } from './capsule.ts';
import { VENUS_CRAFT_CELL, venusCraftBurn, venusCraftFrame, venusPods, type VenusCraftLook } from './venuscraft.ts';
import { MARS_CRAFT_CELL, MARS_PART_X, marsCraftFrame, marsPartFrame, type MarsPart } from './marscraft.ts';
import { drawCrewLanderFar } from './marsbaseart.ts';
import { drawMarsFar } from './marslanding.ts';
import type { WeatherLayer } from './weather.ts';
import type { AuroraLayer } from './aurora.ts';
import { presenceLabel, type PresenceTracker } from './presence.ts';
import { drawBurst } from './burst.ts';
import { climbOf, climbRange } from './climbrange.ts';
import { drawLanderFar } from './landings.ts';
import { cameraUp } from './cameraup.ts';
import { climbNose, climbSmoke, drawTail } from './rockets.ts';
import { VENUS_LANDER_FRAMES } from './venuslanders.ts';
import { VENUS_LANDER_IMAGE } from './custom.ts';
import { SpaceGL, type BodyTextures, type DrawBody } from './spacegl.ts';
import { SpaceMaps } from './spacetex.ts';
import { globeViewsOf } from './globeviews.ts';
import type { OverlayMode } from './overlays.ts';
import { WORLD_DEFS, type WorldDef } from './worlddefs.ts';
import { hasSeen, see } from './bodiesseen.ts';
import { Cockpit, type CockpitButton, type CockpitLook } from './cockpit.ts';
import { lunarFeed, shipFeed, type CockpitFeed } from './cockpitfeed.ts';
import { addShortcuts } from './keys.ts';
import { CONTAINER_SHIP, PASSENGER_SHIP, drawPlaneMark, drawShipMark } from './shipmark.ts';
import { stormCam } from './stormview.ts';

/** Globe radius as a share of the smaller screen side when it opens (and when one flies to a body). */
const START_RADIUS = 0.42;
/** Zoomed in past this radius (in screen sides, as the flat map would draw it), this world hands over to the flat map. */
const HANDOVER_RADIUS = 2.2;
/** This world's ships and planes show on its globe while it is at least TRAFFIC_FROM CSS px in radius (on a small screen,
 *  a phone: 0.8 of its short side), and not at all below that. */
const TRAFFIC_FROM = 475;
/** Space closed to us (GlobeHost.spaceLocked): zooming out stops at this radius, in screen sides. */
const LOCKED_RADIUS = 0.3;
/** A zoom glides to where it is going with this time constant (ms). */
const GLIDE_MS = 70;
/** As far out as the camera goes from what it looks at: past Neptune, the whole solar system small in the middle. */
const MAX_DIST_KM = 150 * AU_KM;
/** As close as the camera comes to another body's ground (its radius times this, above it). */
const MIN_ALT = 0.02;
/** The camera's vertical field of view. */
const SKY_FOV = (40 * Math.PI) / 180;
/** A body is drawn seen straight on (its disc, spacegl.ts) when further than this many of its radii; nearer, by rays
 *  from the camera. */
const DISC_FROM = 40;
/** Following a flight, the camera comes no closer than this (km); zooming on in goes inside a lander (the cockpit). */
const LANDER_NEAREST_KM = 5;
/** The sun's pull (km³/s²), and how fast light goes (km/s): a ship's speed round the sun, and a signal's time home. */
const SUN_MU = 1.32712440018e11,
  LIGHT_KM_S = 299_792.458;
/** A craft seen from inside (GlobeView.craftInside). */
interface Inside {
  m: FlightInfo;
  pos: number[];
  ahead: number[];
  pole: number[];
  bodies: Map<BodyId, number[]>;
  feed: CockpitFeed;
}
/** Flying from one thing to another takes this long. */
const FLY_MS = 1600;
/** Following a flight: up from the flat map to it, and down to the flat map (ms). */
const RISE_MS = 1800;
export const DESCEND_MS = 2000;
/** The camera following a flight swings over to another way to look at it in about this long (ms). */
const SWING_MS = 450;
/** Looking along a rocket's nose, this far ahead (km). */
const NOSE_KM = 50;
/** In orbit the rocket's stages and the halves of its nose drift off for so long (ms): where each is in the rocket and how
 *  fast it goes (px of its sheet, a second), and its turning (radians a second). Their pictures: rocket-stages.png. */
const STAGES_MS = 6000,
  STAGES_CELL = 25,
  STAGES = [
    { along: -5, across: 0, back: -5, out: 0, spin: 0.12 },
    { along: 10.6, across: -0.8, back: -1.6, out: -4.5, spin: 0.9 },
    { along: 10.6, across: 0.8, back: -1.6, out: 4.5, spin: -0.9 },
  ] as const;
/** A rocket's parts in orbit (rocket-stages.png's rows, or a Mars rocket's sheet laid out alike: cells `cell` px): each
 *  as STAGES has them, shown from `after` ms on (from where it is on the carried craft then). The carried craft starts
 *  `nose` px along from the middle and comes back to it over CARRY_MS; part `carried`, if any, is that craft packed,
 *  drawn till then (and the craft's own picture after). */
type StagePart = { along: number; across: number; back: number; out: number; spin: number; after?: number };
type StageSet = { cell: number; parts: readonly StagePart[]; nose: number; carried?: number };
const CARRY_MS = 2200;
/** The Mars rockets' (art/prototype/mars/rockets/README.md: their offsets from the rocket's middle). The cargo rocket's:
 *  stage 1, the upper stage, the fairing's west and east halves, the packed craft; the crew rocket's: its west, east and
 *  centre cores, the upper stage with the capsule and tower, the tower, which flies off forwards as the craft comes out. */
const MARS_STAGES: Partial<Record<MissionKind, StageSet & { image: string }>> = {
  marscargo: {
    image: '/assets/marscargo-stages.png',
    cell: 29,
    parts: [
      { along: -9, across: 0, back: -6, out: 0, spin: 0.12 },
      { along: 3.6, across: 0, back: -5.5, out: 0.4, spin: -0.2 },
      { along: 13.7, across: -1.2, back: -3, out: -5, spin: 0.9 },
      { along: 13.7, across: 1.4, back: -3, out: 5, spin: -0.9 },
      { along: 11.2, across: 0, back: 0, out: 0, spin: 0 },
    ],
    nose: 11.2,
    carried: 4,
  },
  marscrew: {
    image: '/assets/marscrew-stages.png',
    cell: 32,
    parts: [
      { along: -10.2, across: -2.1, back: -6.5, out: -3, spin: 0.3 },
      { along: -5.9, across: 2.1, back: -6.5, out: 3, spin: -0.3 },
      { along: -8, across: 0, back: -7, out: 0, spin: 0.12 },
      { along: 13.1, across: 0, back: 0, out: 0, spin: 0 },
      { along: 20.9 - 13.1, across: 0, back: 9, out: 2, spin: 1.4, after: CARRY_MS },
    ],
    nose: 13.1,
    carried: 3,
  },
};
/** How far off it follows one `r` Earth radii from the nearest world (km). */
const rangeFor = (r: number): number => Math.max(0.6, Math.min(60, 0.35 * r + 1.5)) * EARTH_KM;
/** ...and how big it is drawn meanwhile (screen px to an art px). */
const GROUND_K = 2;
/** A world's map view marks what is too small to see on it from this size of it on (its radius, CSS px). */
const VIEW_SMALL_FROM = 60;
const SPACE = '#03040a';
/** Without an asteroid. */
const NO_ROCKS: { list: AsteroidInfo[]; offset: number } = { list: [], offset: 0 };
/** A rocket that flew past an asteroid still shows this long (ms). */
const PAST_MS = 6000;
/** A body, an asteroid too. */
const defOf = (id: BodyId): BodyDef => BODY[id] ?? rockDef(id);
/** How big an asteroid is drawn (radius, CSS px) from `dist` km, `real` px as it is: never so small that it is lost, nor
 *  bigger than the Moon would be there. `f`: the focal length. */
const rockSize = (f: number, dist: number, real: number): number => Math.max(real, Math.min(12, Math.max(3.2, (0.6 * f * BODY.moon.r) / dist)));
/** A solar flare's flash on the Sun: ms it lasts, and ms it takes to flare up. */
const FLASH_MS = 90_000,
  FLASH_UP_MS = 3000;
/** a flare's cone: its warm light, as r,g,b */
const FLARE_RGB = '255,214,140';
/** A place (degrees) as a unit vector, in a world's axes (x towards longitude 90, y north, z longitude 0). */
const unitOf = (p: { lat: number; lon: number }): [number, number, number] => {
  const la = (p.lat * Math.PI) / 180,
    lo = (p.lon * Math.PI) / 180;
  return [Math.cos(la) * Math.sin(lo), Math.sin(la), Math.cos(la) * Math.cos(lo)];
};
/** Vectors (3D, plain arrays). */
const cross = (a: readonly number[], b: readonly number[]): number[] => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
const dot = (a: readonly number[], b: readonly number[]): number => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const sub = (a: readonly number[], b: readonly number[]): number[] => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const add = (a: readonly number[], b: readonly number[], k = 1): number[] => [a[0] + b[0] * k, a[1] + b[1] * k, a[2] + b[2] * k];
const len = (v: readonly number[]): number => Math.hypot(v[0], v[1], v[2]);
/** A flight sheet's burning rows are its first LANDER_LENGTHS rows with the flame (nightsprite.ts); a sheet without. */
const burnTwin =
  (cell: number): Twin =>
  (x, y) =>
    y >= LANDER_LENGTHS * cell ? [x, y - LANDER_LENGTHS * cell] : null;
const unlit: Twin = () => null;
const unitVec = (v: readonly number[]): number[] => {
  const l = len(v) || 1;
  return [v[0] / l, v[1] / l, v[2] / l];
};
function turn(v: readonly number[], k: readonly number[], a: number): number[] {
  const c = Math.cos(a),
    s = Math.sin(a),
    kv = cross(k, v),
    d = dot(k, v) * (1 - c);
  return [0, 1, 2].map((i) => v[i] * c + kv[i] * s + k[i] * d);
}
/** Unit vectors a fraction `t` of the way from `a` to `b` (along the great circle). */
function slerp(a: readonly number[], b: readonly number[], t: number): number[] {
  const c = Math.max(-1, Math.min(1, dot(a, b)));
  const w = Math.acos(c);
  if (w < 1e-6) return [...b];
  if (Math.PI - w < 1e-3) {
    // (opposite: round any way at right angles)
    const p = unitVec(cross(a, Math.abs(a[0]) < 0.9 ? [1, 0, 0] : [0, 1, 0]));
    return turn(a, p, Math.PI * t);
  }
  const s = Math.sin(w);
  return unitVec([0, 1, 2].map((i) => (a[i] * Math.sin((1 - t) * w) + b[i] * Math.sin(t * w)) / s));
}
const GENERATED = { earth: { w: EARTH_W, h: EARTH_H }, moon: { w: MOON_W, h: MOON_H }, venus: { w: VENUS_W, h: VENUS_H }, mars: { w: MARS_W, h: MARS_H } };
const ease = (t: number): number => (t <= 0 ? 0 : t >= 1 ? 1 : t * t * (3 - 2 * t));
/** lander-flight.png: cells this size (px), a column per heading, rows by how much of its length shows (then the same
 *  with its engine lit). */
const LANDER_CELL = 42,
  LANDER_HEADINGS = 32,
  LANDER_LENGTHS = 3;
/** The Mars rockets' sheets' rows: how much of its length shows in each (art/prototype/mars/rockets/README.md). */
const MARS_LENGTHS = [1, 0.7, 0.45] as const;
/** The missions that fly to Mars (the cards' words for them). */
const TO_MARS: ReadonlySet<MissionKind> = new Set<MissionKind>(['mars', 'marsrover', 'marscargo', 'marscrew']);
/** A craft's sheet in flight, laid out as lander-flight.png: cells `cell` px, a column per heading (LANDER_HEADINGS,
 *  counter-clockwise from its nose right), a row per share of its length showing (`lengths`), then the same with its
 *  engine lit; how far its nose, tail and flame reach from its middle along it, and its half width (its px). */
type FlightSheet = { img: HTMLImageElement; cell: number; lengths: readonly number[]; nose: number; tail: number; flame: number; half: number; trail?: number };
/** A Mars rocket's craft on its way and in orbit (marscargo-ship-flight.png, marscrew-ship-flight.png): cells `cell` px, a
 *  column per heading (LANDER_HEADINGS, counter-clockwise from its nose right), each frame in LANDER_LENGTHS rows by how
 *  much of its length shows; every frame turns about the cell's middle, so its parts stay lined up. Its frames: the
 *  craft coasting, firing (two, or none), its part that goes down (`down`: the aeroshell, the crew lander), the glow of
 *  that in the air (none: drawn), and the part left up (none: not drawn); `r` how far it reaches (art px). */
type ShipSheet = {
  img: HTMLImageElement;
  cell: number;
  coasting: number;
  firing: readonly number[];
  down: number;
  glow: readonly number[];
  left?: number;
  r: number;
  /** its part going down goes this end first (1: its nose; -1: its tail), and the middle of that part is so far along
   *  the nose from the cell's (art px) */
  first: 1 | -1;
  downAt: number;
};
/** satellite.png (art/prototype/space/satellite_sheet.py): cells this size (px), a column per heading (counter-clockwise
 *  from its dish up), a row per view: side-on, its dish partly towards or away from us, its panels partly towards or
 *  away from us, end-on with its dish away from us, end-on with its dish towards us. */
const SAT_CELL = 19,
  SAT_HEADINGS = 32;
/** A craft's name, the same for all: shown while the mouse is on it. */
const NAME_TINT = 'rgba(210,222,240,0.85)';
const craftName = (f: FlightInfo): string => `${f.cityName}’s ${missionLower(f.kind)}`;
/** A name's box on the screen (device px): its left, its middle's height, its size. */
type Box = { x: number; y: number; w: number; h: number };
/** Which side of its craft a name is on ('at': where it was asked for, an arrow's on the screen's edge). */
type NameSide = 'right' | 'left' | 'above' | 'below' | 'at';
/** A craft's name asked for (globe nameBeside), device px. */
type NameAsk = {
  key: string;
  x: number;
  y: number;
  off: number;
  label: string;
  tint: string;
  dot?: string;
  /** its box's width */
  w: number;
  dist?: number;
  at?: { x: number; y: number };
};
/** A craft's sprite on the screen (globe solid), device px. */
type Solid = { x1: number; y1: number; x2: number; y2: number; r: number; key?: string };
/** Where a craft was drawn (CSS px), how far round it a click picks it, and where it is (km from the sun). */
type Hit = { x: number; y: number; r: number; at: number[] };
/** How long a craft's name, not shown, waits clear of the others before it shows (ms). */
const NAME_WAIT_MS = 400;
/** A star's colour from its B-V colour index: blue-white hot stars to orange-red cool ones. */
function starRgb(bv: number): [number, number, number] {
  const stops: [number, [number, number, number]][] = [
    [-0.4, [155, 176, 255]],
    [0, [202, 216, 255]],
    [0.4, [248, 247, 255]],
    [0.8, [255, 236, 200]],
    [1.2, [255, 210, 150]],
    [2, [255, 170, 100]],
  ];
  if (bv <= stops[0][0]) return stops[0][1];
  for (let k = 1; k < stops.length; k++) {
    const [b1, c1] = stops[k],
      [b0, c0] = stops[k - 1];
    if (bv <= b1) {
      const t = (bv - b0) / (b1 - b0);
      return [0, 1, 2].map((j) => Math.round(c0[j] + (c1[j] - c0[j]) * t)) as [number, number, number];
    }
  }
  return stops[stops.length - 1][1];
}
/** A body's colour as 0..1 RGB. */
const rgbOf = (hex: string): [number, number, number] => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255) as [number, number, number];
/** Turning by itself (spin): one turn in this many seconds, west to east like the Earth. */
const SPIN_SECONDS = 150;
/** The picked thing's ring shows while its radius on the screen is under this (CSS px), fading out over the last half. */
const RING_UNTIL_PX = 40;
/** A click picks the brightest star within this many CSS px (a finger: more). */
const PICK_PX = 7;
const PICK_PX_TOUCH = 16;
/** Light years in a parsec (a star's distance is 1 / its parallax in arcseconds, parsecs). */
const LY_PER_PC = 3.26156;
/** Below this parallax (arcsec) the Bright Star Catalogue's (mostly pre-Hipparcos) measurement is too rough for a
 *  distance, only a lower limit. */
const MIN_PARALLAX = 0.02;
/** What a click picked. */
type SkyPick = { kind: 'star'; i: number } | { kind: 'body'; id: BodyId } | { kind: 'flight'; key: string };
/** What the camera looks at and turns round: a body, or a flight (by its id). */
type Focus = { kind: 'body'; id: BodyId } | { kind: 'flight'; key: string };
/** The camera: the point it looks at (km from the sun), the way from there to the camera, which way is up, and how far. */
interface Cam {
  target: number[];
  k: number[];
  up: number[];
  dist: number;
}
/** The star catalogue's details, fetched on the first click (assets/stars-info.json, tools/src/gen-stars.ts): per star
 *  HR, Bayer letter, Flamsteed number, constellation, spectral type, parallax, IAU name. */
interface StarInfo {
  cons: Record<string, [string, string]>;
  stars: [number, string, number, string, string, number, string][];
}
/** A magnitude or other signed number with a real minus sign. */
const signed = (v: number, digits: number): string => (v < 0 ? '−' : '') + Math.abs(v).toFixed(digits);
/** Right ascension and declination of a skyUnit direction (J2000), in hours/minutes and degrees/minutes. */
function raDecText(v: readonly number[]): string {
  const { ra, dec } = raDecOf(v);
  const h = ra / 15,
    hh = Math.floor(h),
    mm = Math.floor((h - hh) * 60);
  const d = Math.abs(dec),
    dd = Math.floor(d),
    dm = Math.floor((d - dd) * 60);
  return copy.space.raDecText.raHM(hh, String(mm).padStart(2, '0'), dec, dd, String(dm).padStart(2, '0'));
}
/** Two significant figures, with thousands separators: 8.6, 25, 640, 1,300. */
const roughly = (v: number): string => Number(v.toPrecision(2)).toLocaleString('en');
/** A distance in words: km close by, millions of km further, AU across the solar system. */
function distanceText(km: number): string {
  if (km < 1e6) return `${Math.round(km).toLocaleString('en-US')} km`;
  if (km < 0.5 * AU_KM) return copy.space.distanceText.millionKm(roughly(km / 1e6));
  return copy.space.distanceText.auMillionBillionKm((km / AU_KM).toFixed(km < 10 * AU_KM ? 2 : 1), km, roughly(km / 1e6), roughly(km / 1e9));
}
/** A span of time in hours, days or years, precise enough to tell: 23.9 hours, 27.3 days, 365 days, 11.9 years. */
const periodText = (days: number): string => {
  const one = (v: number): string => String(Math.round(v * 10) / 10); // 27.3, 88 (no ".0")
  if (days < 2) return copy.space.periodText.hours(one(days * 24));
  if (days < 100) return copy.space.periodText.days(one(days));
  if (days < 800) return copy.space.periodText.wholeDays(Math.round(days));
  return copy.space.periodText.years(one(days / 365.25));
};
/** "the Earth", "Mars": a body's name in a sentence. */

/** How the probes, satellites and crew in orbit show once there: the rocket still, their payload as a small
 *  sprite, or a dot in their city's colour. */
const THERE_LOOK: 'rocket' | 'payload' | 'dot' = (() => {
  const v = typeof location === 'undefined' ? null : new URLSearchParams(location.search).get('orbitLook');
  return v === 'rocket' || v === 'dot' ? v : 'payload';
})();

export interface GlobeHost {
  /** the world on the screen: its flat map is the one we hand over to */
  here(): WorldId;
  /** hand over to the flat map with the camera at this tile and zoom (`glideTo`: zooming on in to there) */
  showFlat(tx: number, ty: number, zoom: number, glideTo?: number): void;
  /** is the flat map closed to us (before anything of ours has landed there)? asked as we'd hand over (the Moon's says
   *  why) */
  flatLocked?(): boolean;
  /** is space beyond this world closed to us (no observatory yet)? `tell`: we tried to go there (it says why) */
  spaceLocked?(tell: boolean): boolean;
  /** do we have no city yet (then no flights show)? */
  noCity?(): boolean;
  /** CSS px of the screen */
  cssSize(): { w: number; h: number };
  /** the map view that is on (overlays.ts); null: this world's map isn't open to us */
  view?(): OverlayMode | null;
  /** every flight (missions.ts FlightInfo: the landers and the other missions), the server's clock less ours (ms),
   *  and the capsules at sea */
  flights?(): { list: readonly FlightInfo[]; offset: number; splashdowns?: readonly SplashInfo[]; bursts?: readonly BurstInfo[] };
  /** the ships and planes on this world's flat map now, where it has them (tiles) and their heading there: the planes,
   *  the ships between seaports and the container ships */
  traffic?(): { planes: readonly Craft[]; ships: readonly Craft[]; cargo: readonly Craft[] };
  /** the solar flares that have flashed and still show (flares.ts), the server's clock less ours */
  flares?(): { list: readonly FlareInfo[]; offset: number };
  /** the asteroid on its way to the Earth, or just over, those that went by, on their way out (asteroid.ts), the server's
   *  clock less ours */
  asteroid?(): { a: AsteroidInfo | null; leaving?: readonly AsteroidInfo[]; offset: number };
  /** has this city's solar watch probe got to its place (sunwatch.ts)? Only then a flare's cone shows */
  sunWatch?(): boolean;
  /** a body of the solar system found for the first time (double-clicked: flown to) */
  discovered?(name: string): void;
  /** the camera got to a body it flew to (now turning round it): another world, and the page goes there (main.ts) */
  arrived?(id: BodyId): void;
  /** the camera follows this flight from now on (null: no flight any more) */
  followed?(key: string | null): void;
  /** a flight was clicked: whether the page took it (my lander in orbit opens its panel), else its card shows */
  picked?(key: string): boolean;
  /** the flight followed is over: true when its way goes on on a flat map (journey.ts calls toGround), the camera
   *  waiting where it is */
  landed?(key: string): boolean;
}

/** A ship or a plane on the flat map: where (tiles) and its heading there. */
interface Craft {
  x: number;
  y: number;
  vx: number;
  vy: number;
}

/** A body as placed for this frame: where on the screen, how big, how far. */
interface Placed {
  b: BodyState;
  /** view space (km: x right, y up, z towards us) */
  v: number[];
  dist: number;
  /** centre and radius on the screen (CSS px); r is the dot's radius when it is one */
  x: number;
  y: number;
  r: number;
  dot: boolean;
  shown: boolean;
}

export class GlobeView {
  readonly canvas = document.createElement('canvas');
  /** names, paths, landers, other players' dots and names, over the bodies */
  private readonly marks = document.createElement('canvas');
  /** space behind: the stars and the sun's glow */
  private readonly sky = document.createElement('canvas');
  /**
   * The stars (assets/stars.json, tools/src/gen-stars.ts), brightest first: unit vectors in the sky (skyUnit, J2000),
   * magnitude, radius (CSS px) and a colour bucket each (`order` runs through them bucket by bucket, so the whole sky
   * is drawn with a few fills); `sx`, `sy` are where each was drawn last (CSS px; NaN when hidden), to click.
   */
  private stars: {
    dir: Float32Array;
    mag: Float32Array;
    bv: Float32Array;
    r: Float32Array;
    bucket: Uint16Array;
    styles: string[];
    order: Uint32Array;
    sx: Float32Array;
    sy: Float32Array;
  } | null = null;
  private starsAsked = false;
  private starInfo: StarInfo | null = null;
  private starInfoAsked = false;
  /** the star, body or flight clicked, shown with a ring and a card (`card`) beside it until another click */
  private picked: SkyPick | null = null;
  private readonly card = document.createElement('div');
  /** the user asks for less motion: no turning by itself */
  private readonly calm = typeof matchMedia === 'function' ? matchMedia('(prefers-reduced-motion: reduce)') : null;
  /** other players (set by main.ts) */
  presence: PresenceTracker | null = null;
  /** called whenever what we look at or point to on the globe may have changed (main.ts reports it) */
  onView: (() => void) | null = null;
  /** Into a lander's cockpit, or out of it (however that comes). */
  onCockpit: ((on: boolean) => void) | null = null;
  /** The focus changed: the body it's on, or null while it follows a craft (the corner's switches follow it). */
  onFocus: ((body: BodyId | null) => void) | null = null;
  private viewAt = 0;
  /** the mouse over the view, CSS px, or null */
  private hover: { x: number; y: number } | null = null;
  private readonly gl: WebGL2RenderingContext | null;
  private readonly space: SpaceGL | null;
  private readonly maps: SpaceMaps | null;

  /** what the camera looks at and turns round */
  private focus: Focus = { kind: 'body', id: 'earth' };
  /** a body in focus: the camera's place round it in its own axes (radians: the point under the camera) */
  private lon = 0;
  private lat = 0.35;
  /** the camera's distance from the focus's centre, km */
  private dist = BODY.earth.r * 3;
  /** a flight in focus: where the camera looks at it from, round from straight out behind it and up above its orbit */
  private yaw = -0.2;
  private pitch = 0.25;
  /** flying to a new focus: the camera as it was, and when it set off */
  private fly: { from: Cam; at: number } | null = null;
  /** following a flight up from the flat map, or down to it: the camera between straight over the ground under it, at
   *  the flat map's scale (GlobeView.craftTile), and its place following it */
  private ground: { down: boolean; at: number; ms: number; tile: () => { x: number; y: number } | null; done?: () => void } | null = null;
  /** where it is between them (1 over the ground, 0 following it) */
  private low = 0;
  /** the flight followed is over, its camera kept as it was, as seen from the body it came down to */
  private held: { key: string; body: BodyId; cam: Cam } | null = null;
  /** following a lander from inside it: the panel over the view, where it looks, and how far the view is turned from
   *  there (radians: round, and up or down) */
  private readonly cockpit: Cockpit;
  private inside = false;
  private get inCockpit(): boolean {
    return this.inside;
  }
  private set inCockpit(on: boolean) {
    if (on === this.inside) return;
    this.inside = on;
    if (!on) this.cockpit.hide();
    this.onCockpit?.(on);
  }
  private look: CockpitLook = 'ahead';
  private lookYaw = 0;
  private lookPitch = 0;
  /** inside: how far the wheel or a pinch has zoomed out (log), on the way to leaving */
  private zoomOut = 0;
  private shown = false;
  private scheduled = false;
  onClose: () => void = () => {};

  /** this frame: the camera (km from the sun) and its axes (right, up, back: J2000), the focal length (CSS px) */
  private cam = { pos: [0, 0, 1], right: [1, 0, 0], up: [0, 1, 0], back: [0, 0, 1], f: 1000 };
  /** this frame's bodies, as placed */
  private placed: Placed[] = [];
  private sys: Map<BodyId, BodyState> = new Map();
  /** the bodies named last frame */
  private named = new Set<BodyId>();
  /** orbits drawn, worked out now and then (they creep) */
  private orbits = new Map<BodyId, { at: number; pts: number[][] }>();

  constructor(
    after: HTMLElement,
    private readonly host: GlobeHost,
    weather: WeatherLayer,
    /** the Earth's auroras, while a solar storm is there */
    aurora: AuroraLayer | null = null,
  ) {
    Object.assign(this.canvas.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', display: 'none', touchAction: 'none', cursor: 'grab' });
    Object.assign(this.sky.style, {
      position: 'fixed',
      inset: '0',
      width: '100vw',
      height: '100vh',
      display: 'none',
      pointerEvents: 'none',
      background: SPACE,
    });
    this.sky.setAttribute('aria-hidden', 'true');
    after.after(this.sky);
    this.sky.after(this.canvas);
    Object.assign(this.marks.style, { position: 'fixed', inset: '0', width: '100vw', height: '100vh', display: 'none', pointerEvents: 'none' });
    this.marks.setAttribute('aria-hidden', 'true');
    this.canvas.after(this.marks);
    // the card for a clicked star, body or flight: it follows it round as the view turns, and doesn't catch the pointer
    Object.assign(this.card.style, {
      position: 'fixed',
      left: '0',
      top: '0',
      display: 'none',
      pointerEvents: 'none',
      maxWidth: '260px',
      padding: '6px 9px',
      borderRadius: '4px',
      background: 'rgba(8,10,16,0.86)',
      border: '1px solid rgba(255,255,255,0.14)',
      color: '#d8dce8',
      font: '12px/1.45 ui-monospace, Menlo, Consolas, monospace',
      whiteSpace: 'normal',
      zIndex: '20', // (over the minimap and the panels, under menus and dialogs)
    });
    this.card.setAttribute('role', 'status');
    this.marks.after(this.card);
    this.cockpit = new Cockpit(this.marks);
    for (const c of [this.sky, this.canvas, this.marks]) c.dataset.cockpit = ''; // (they show in the cockpit: style.css)
    addShortcuts(
      {
        key: 'c',
        priority: 5,
        cockpit: true,
        run: (e) => {
          if (!this.shown || this.focus.kind !== 'flight') return false;
          if (!this.inCockpit) this.enterCockpit();
          else if (!e.shiftKey) this.leaveCockpit(); // (Shift+C is a dialog's)
        },
      },
      { key: 'escape', priority: 5, cockpit: true, run: () => (this.shown && this.inCockpit ? (this.leaveCockpit(), true) : false) },
    );
    // (no antialiasing in low graphics: in software it is a good part of each frame; read once, at the start)
    this.gl = this.canvas.getContext('webgl2', { antialias: !lowGraphics(), alpha: true, premultipliedAlpha: true });
    this.space = this.gl ? new SpaceGL(this.gl) : null;
    this.maps = this.space
      ? new SpaceMaps(
          this.space,
          () => this.invalidate(),
          weather,
          () => this.home,
          aurora,
        )
      : null;
    // the GPU can drop the context (a driver reset, too many tabs): forget the program and textures, and build them
    // again when it comes back
    this.canvas.addEventListener('webglcontextlost', (e) => {
      e.preventDefault(); // (so that it can be restored)
      this.space?.lost();
      this.maps?.lost();
    });
    this.canvas.addEventListener('webglcontextrestored', () => this.invalidate());
    let snowVer = weather.snowVersion;
    weather.subscribe(() => {
      // a new hour: the snow on the ground may have moved, so the map images are drawn again
      if (weather.snowVersion !== snowVer) {
        snowVer = weather.snowVersion;
        this.maps?.snowChanged();
      }
      this.invalidate();
    });
    this.bindInput();
    setInterval(() => this.invalidate(), 60_000); // the sun moves
    onLowGraphics(() => this.invalidate());
    window.addEventListener('resize', () => this.invalidate());
  }

  get supported(): boolean {
    return this.gl !== null;
  }
  get isShown(): boolean {
    return this.shown;
  }

  /** Open facing tile (tx, ty) of this world: as big as the flat map at `zoom` (zoomed out from it), or at the opening
   *  size. */
  show(tx: number, ty: number, zoom?: number): void {
    if (!this.gl) return;
    this.focus = { kind: 'body', id: this.home };
    this.onFocus?.(this.home);
    this.fly = this.ground = this.held = null;
    this.lon = (tx / WORLD_W) * 2 * Math.PI - Math.PI;
    this.lat = Math.max(-1.45, Math.min(1.45, (0.5 - ty / WORLD_H) * Math.PI));
    const { w, h } = this.host.cssSize();
    this.distTo = null;
    // as the flat map was: its middle there, at its scale (the zoom glides on from there)
    this.dist =
      zoom === undefined ? this.distForRadius(Math.min(w, h) * START_RADIUS, BODY[this.home].r) : this.distForZoom(Math.min(zoom, this.handoverZoom()));
    this.shown = true;
    this.canvas.style.display = 'block';
    this.marks.style.display = 'block';
    this.sky.style.display = 'block';
    this.invalidate();
  }

  /** Fly to a body (a link to another world: the page goes there as the camera gets there, GlobeHost.arrived). */
  flyTo(id: BodyId): void {
    if (!this.shown) return;
    this.inCockpit = false;
    if (!this.fly) this.draw(); // (just opened: from where it is, for the flight to have a start)
    this.setFocus({ kind: 'body', id }, true);
  }

  /** Fly to the Sun as seen from world `id`, with a solar storm's cone in view (stormview.ts). */
  flyToStorm(id: WorldId): void {
    if (!this.shown || this.host.spaceLocked?.(true)) return;
    this.flyTo('sun');
    const b = this.sys.get(id);
    if (!b) return;
    const { k, dist } = stormCam(b.pos),
      s = applyFrame(this.frameOf('sun', sunNow()), k);
    this.lon = Math.atan2(s[0], s[2]);
    this.lat = Math.asin(s[1]);
    this.dist = dist;
  }

  /** The world on the screen ("this world" here). */
  private get home(): WorldId {
    return this.host.here();
  }
  /** Turning round it, not round another body or a craft. */
  private get atHome(): boolean {
    return this.focus.kind === 'body' && this.focus.id === this.home;
  }
  /** How a craft looks by its flat map. */
  private get craftHere(): WorldDef['craft'] {
    return WORLD_DEFS[this.home].craft;
  }

  /** Open turning round a body other than this world, as one flown to (a link to the view of it). */
  showBody(id: BodyId): void {
    if (!this.gl) return;
    this.show(WORLD_W / 2, WORLD_H / 2);
    if (id === this.home) return;
    this.camNow = null; // (no flight: there at once)
    this.sys = this.skyNow(sunNow()); // (where it is, to face its lit side)
    this.setFocus({ kind: 'body', id }, true);
  }

  /** Follow a flight, as a double-click on it does (the Missions dialog's Active tab): the camera flies to it, its card
   *  up; followed already, into it (a lander: the cockpit). `opened`: just now, the camera to start from where that is. Space closed to us: setFocus says why. */
  follow(key: string, opened = false): void {
    if (!this.shown) return;
    if (opened) this.draw();
    if (this.inCockpit && this.focus.kind === 'flight' && this.focus.key === key) return;
    if (this.focus.kind === 'flight' && this.focus.key === key && !this.fly) return this.enterCockpit();
    this.setFocus({ kind: 'flight', key });
    this.select({ kind: 'flight', key });
  }

  /** Open following flight `key` up from the flat map: from straight over it at the flat map's hand-over scale. */
  riseTo(key: string): void {
    const t = this.craftTile(key);
    if (!this.gl || !t) return;
    this.show(t.x, t.y, this.handoverZoom());
    this.camNow = null; // (no flight there: `ground` takes it there)
    this.setFocus({ kind: 'flight', key }, true);
    this.ground = { down: false, at: performance.now(), ms: RISE_MS, tile: () => this.craftTile(key) };
    this.draw(); // (no frame without it as the flat map goes)
  }
  /** Not open yet: get ready to open over tile (x, y) at the flat map's hand-over scale. True once it is. */
  warm(t: { x: number; y: number }): boolean {
    if (!this.gl || !this.space || !this.maps || this.gl.isContextLost()) return true;
    if (this.shown) return true;
    const t0 = perfNow();
    this.space.warm();
    perfEnd('space.gl', t0);
    const dpr = Math.min(2, devicePixelRatio || 1),
      { w, h } = this.host.cssSize();
    const lat = (0.5 - t.y / WORLD_H) * Math.PI,
      near = this.radiusAt(this.distForZoom(this.handoverZoom(), lat), BODY[this.home].r) * dpr,
      { rect, px } = this.detailRect(t.x, t.y, lat, this.handoverZoom(), w, h, dpr);
    // (as it follows the flight there, then close by: each one's images asked for, and once they are all here drawn
    // and sent to the GPU, a part a look, never all in one frame)
    const far = this.maps.worldFetch(this.home, (Math.min(w, h) / 2) * dpr);
    if (!this.maps.worldFetch(this.home, near, rect, px) || !far) return false;
    return this.maps.worldPrepare(this.home, near, rect, px);
  }
  /** Following a flight: down to straight over it (`tile`: the ground under it) at the flat map's hand-over scale, and
   *  then `done`, the flat map's turn. */
  toGround(tile: () => { x: number; y: number } | null, done: () => void): void {
    if (!this.shown || this.focus.kind !== 'flight') return;
    if (this.inCockpit) this.leaveCockpit();
    this.distTo = null;
    this.ground = { down: true, at: performance.now(), ms: DESCEND_MS, tile, done };
    this.invalidate();
  }
  /** Let go of the flight followed: back round this world. */
  letGo(): void {
    if (this.shown && this.focus.kind === 'flight') this.setFocus({ kind: 'body', id: this.home });
  }
  get cockpitOn(): boolean {
    return this.inCockpit;
  }
  /** The tile of this world straight under flight `key` now; null once it is over. */
  craftTile(key: string): { x: number; y: number } | null {
    this.sys = this.skyNow(sunNow());
    const l = this.flightNow(key),
      b = this.sys.get(this.home);
    if (!l || !b) return null;
    const n = applyFrame(this.frameOf(this.home, sunNow()), unitVec(sub(l.pos, b.pos)));
    return { x: (Math.atan2(n[0], n[2]) / (2 * Math.PI) + 0.5) * WORLD_W, y: (0.5 - Math.asin(Math.max(-1, Math.min(1, n[1]))) / Math.PI) * WORLD_H };
  }
  /** The camera straight over tile (x, y) of this world at the flat map's hand-over scale. */
  private overTile(t: { x: number; y: number }, ms: number): Cam | null {
    const b = this.sys.get(this.home);
    if (!b) return null;
    const F = this.frameOf(this.home, ms),
      lat = Math.max(-1.45, Math.min(1.45, (0.5 - t.y / WORLD_H) * Math.PI));
    const k = applyFrame(F, unitOf({ lat: (lat * 180) / Math.PI, lon: (t.x / WORLD_W) * 360 - 180 }), true);
    const R = BODY[this.home].r;
    return { target: add(b.pos, k, R), k, up: applyFrame(F, [0, 1, 0], true), dist: this.distForZoom(this.handoverZoom(), lat) - R };
  }

  /** The body the camera turns round (null: following a flight, or flying). */
  focusBody(): BodyId | null {
    return this.focus.kind === 'body' && !this.fly ? this.focus.id : null;
  }

  /** The world flight `key` is going round now (or coming down on, or lifting off from); null between worlds, or once
   *  it is over. */
  orbiting(key: string): WorldId | null {
    const fs = this.host.flights?.(),
      f = fs?.list.find((x) => x.id === key);
    if (!f) return null;
    const now = Date.now() + fs!.offset;
    if (f.kind === 'lander') {
      const p = missionFlight(f, now).phase;
      return p === 'lunar-orbit' || p === 'descent' || p === 'ascent' || p === 'hop' ? 'moon' : p === 'earth-orbit' || p === 'entry' ? 'earth' : null;
    }
    const body = this.craftPlace(f, now, fs!.offset)?.body;
    return body && isWorldId(body) ? body : null; // (a probe round Jupiter: no page of its own)
  }

  /** The page moved to another world (main.ts): the camera stays where it is, round what is now this world. */
  pageChanged(): void {
    this.maps?.snowChanged(); // (the snow lies on the Earth's map only while the page is the Earth)
    this.invalidate();
  }

  hide(): void {
    this.shown = false;
    this.spinning = false;
    this.canvas.style.display = 'none';
    this.marks.style.display = 'none';
    this.sky.style.display = 'none';
    this.picked = null;
    this.card.style.display = 'none';
    this.inCockpit = false;
    this.ground = this.held = null;
    if (this.focus.kind === 'flight') this.host.followed?.(null);
  }

  /** What we look at (this world's point under the middle of the view, or the one facing us when it isn't there) and
   *  point to (the mouse, when it is over this world), as tiles, and a flat-map zoom of the same scale: our own view
   *  for the other players while the globe is open. */
  viewReport(): { x: number; y: number; zoom: number; cx?: number; cy?: number } {
    const { w, h } = this.host.cssSize();
    const c = this.pick(w / 2, h / 2) ?? this.facingTile() ?? { tx: 0, ty: 0 };
    const m = this.hover && this.pick(this.hover.x, this.hover.y);
    return { x: c.tx, y: c.ty, zoom: this.flatZoom(), ...(m ? { cx: Math.floor(m.tx), cy: Math.floor(m.ty) } : {}) };
  }

  /** Turn slowly by itself until it is dragged, zoomed or clicked (or closed); not for those who ask for less motion. */
  spin(): void {
    if (this.calm?.matches) return;
    this.spinning = true;
    this.spinAt = performance.now();
    this.invalidate();
  }
  private spinning = false;
  private spinAt = 0;

  // ---------- the camera ----------
  /** The focal length (CSS px) for a screen `h` px high. */
  private focal(h: number): number {
    return h / 2 / Math.tan(SKY_FOV / 2);
  }
  /** The distance (km) from a ball of radius `R` (km) at which it is `radius` CSS px across the middle of the view. */
  private distForRadius(radius: number, R: number): number {
    const f = this.focal(this.host.cssSize().h);
    return R * Math.sqrt((f / Math.max(1e-6, radius)) ** 2 + 1);
  }
  /** How big a ball of radius `R` (km) looks from `dist` km, in the middle of the view (CSS px radius). */
  private radiusAt(dist: number, R: number): number {
    const n = dist / R;
    return n <= 1 ? Infinity : this.focal(this.host.cssSize().h) / Math.sqrt(n * n - 1);
  }
  /** The flat map's zoom with the scale of this world's middle seen from `dist` km from its centre (the middle of the
   *  view, straight below the camera). Away from the equator the ball is narrower than the flat map, east to west,
   *  by cos(latitude): the scale between its two, so that neither jumps much at the hand-over. */
  private zoomAt(dist: number, lat = this.lat): number {
    const R = BODY[this.home].r;
    return (this.squeeze(lat) * this.focal(this.host.cssSize().h) * 2 * Math.PI * R) / (WORLD_W * TILE_PX * Math.max(1e-6, dist - R));
  }
  /** ...and the distance for a zoom. */
  private distForZoom(zoom: number, lat = this.lat): number {
    const R = BODY[this.home].r;
    return R + (this.squeeze(lat) * this.focal(this.host.cssSize().h) * 2 * Math.PI * R) / (WORLD_W * TILE_PX * Math.max(1e-9, zoom));
  }
  private squeeze(lat = this.lat): number {
    return Math.sqrt(Math.max(0.2, Math.cos(lat)));
  }
  /** The middle of the view on this world (the point below the camera), tiles. */
  private middleTile(): { tx: number; ty: number } {
    const u = (((this.lon / (2 * Math.PI) + 0.5) % 1) + 1) % 1;
    return { tx: u * WORLD_W, ty: (0.5 - this.lat / Math.PI) * WORLD_H };
  }

  /** The radius (CSS px) this world shows at now, when the camera turns round it (else as it is drawn, or 0). */
  private pageRadius(): number {
    if (this.atHome && !this.fly) return this.radiusAt(this.dist, BODY[this.home].r);
    const p = this.placed.find((q) => q.b.def.id === this.home);
    return p && !p.dot ? p.r : 0;
  }

  /** The focus's camera at `ms` (flight times on the server's clock): null when the focus is gone. */
  private camFor(focus: Focus, ms: number): Cam | null {
    if (focus.kind === 'body') {
      const b = this.sys.get(focus.id);
      if (!b) return null;
      const F = this.cameraFrame(focus.id, ms);
      const k = applyFrame(F, unitOf({ lat: (this.lat * 180) / Math.PI, lon: (this.lon * 180) / Math.PI }), true);
      return { target: b.pos, k, up: applyFrame(F, [0, 1, 0], true), dist: this.dist };
    }
    if (this.inCockpit) return this.cockpitCam(focus.key);
    const l = this.flightNow(focus.key);
    if (!l) return null;
    // out from the world it is nearer (which so shows behind it), the way it goes round, and its orbit's pole
    const { out, pole } = this.steady(l.out ?? unitVec(sub(l.pos, l.near)), l.pole, l.up),
      along = cross(pole, out),
      cy = Math.cos(this.yaw),
      sy = Math.sin(this.yaw),
      cp = Math.cos(this.pitch),
      sp = Math.sin(this.pitch);
    const k = [0, 1, 2].map((i) => cp * (cy * out[i] + sy * along[i]) + sp * pole[i]);
    return { target: l.pos, k, up: pole, dist: this.dist };
  }

  /** Following a flight to a planet, the camera keeps as far off as suits where it is: close by a world, far out
   *  between them; and any flight on its climb, closer the lower it is (climbrange.ts); as much nearer or further than
   *  that as the player zoomed. */
  private keepRange(): void {
    const key = this.focus.kind === 'flight' && !this.inCockpit ? this.focus.key : null;
    const f = key && this.host.flights?.().list.find((x) => x.id === key);
    if (!f) return;
    const now = Date.now() + (this.host.flights?.().offset ?? 0),
      climbs = now < (climbOf(f)?.end ?? 0);
    const l = climbs || this.drawnIn < 1 || toPlanet(f) ? this.flightNow(f.id) : null;
    if (!l) return;
    let base = this.rangeOf(f, l);
    // (a Venus lander: from all of the planet behind its ship, closer in to it, so small, as that stays behind)
    const drop = f.drop;
    if (drop) base *= 1.5 - 1.05 * ease((Date.now() + this.host.flights!().offset - drop.at + DROP_MS - 800) / (DROP.fire - 800));
    if (drop && !this.range) this.dist = base;
    // (a Mars rover on its way down: closer in as it goes into the air)
    const entry = this.marsEntryOf(f, Date.now() + this.host.flights!().offset);
    if (entry) base *= 1 - 0.6 * ease((entry.t - MARS_ENTRY.part) / (MARS_ENTRY.fire - MARS_ENTRY.part));
    if (this.range && this.range !== base) {
      const k = base / this.range,
        least = (d: number): number => Math.max(Math.min(d, 0.6 * EARTH_KM), d * k);
      this.dist = least(this.dist);
      if (this.distTo !== null) this.distTo = least(this.distTo);
    }
    this.range = base;
  }
  private range: number | null = null;
  /** How far off it follows flight `f`, at `l`: closer on its climb. */
  private rangeOf(f: FlightInfo, l: { pos: number[]; near: number[] }): number {
    const far = rangeFor(len(sub(l.pos, l.near)) / EARTH_KM),
      fs = this.host.flights?.(),
      climb = climbOf(f);
    // (as close as the flat map's hand-over, on the page's world: riseTo)
    const R = BODY[climb?.leg.world ?? 'earth'].r,
      lat = climb ? (0.5 - climb.leg.y / this.mapSize(climb.leg.world).h) * Math.PI : 0;
    const near = climb?.leg.world === this.home ? this.distForZoom(this.handoverZoom(), lat) - R : far * 0.3;
    const at = (climb && climbRange(climb, Date.now() + (fs?.offset ?? 0), Math.min(near, far), far)) ?? far;
    this.drawnIn = at / far;
    return at;
  }
  /** how much closer than that the climb has it (1: not) */
  private drawnIn = 1;
  /** The way out from the world by a flight and the pole of its way round, for the camera: where those change at once it
   *  swings over; to a planet, slowly, to have `up` up (cameraup.ts). */
  private steady(out: number[], pole: number[], up?: number[]): { out: number[]; pole: number[] } {
    const t = performance.now(),
      s = this.steadied;
    const k = s && t - s.at < 1000 ? 1 - Math.exp(-(t - s.at) / SWING_MS) : 1;
    const now: { out: number[]; pole: number[]; roll?: number } = k < 1 ? { out: slerp(s!.out, out, k), pole: slerp(s!.pole, pole, k) } : { out, pole };
    if (up) {
      const was = k < 1 ? { up: s!.pole, roll: s!.roll ?? 0 } : null,
        to = cameraUp(was, now.out, up, s ? (t - s.at) / 1000 : 0);
      pole = cameraUp(null, now.out, up, 0).up;
      now.pole = to.up;
      now.roll = to.roll;
    }
    this.steadied = { ...now, at: t };
    if (dot(now.out, out) < 0.9999 || dot(now.pole, pole) < 0.9999) this.invalidate();
    return now;
  }
  private steadied: { out: number[]; pole: number[]; roll?: number; at: number } | null = null;

  /** The camera this frame: the focus's, or on the way to it. Fills this.cam. */
  private placeCamera(w: number, h: number, now: number): boolean {
    this.stayAtRock(now);
    let c = this.camFor(this.focus, now) ?? this.heldCam();
    if (!c) {
      // (the flight it followed is over: back round this world)
      this.focus = { kind: 'body', id: this.home };
      queueMicrotask(() => {
        this.onFocus?.(this.home);
        this.host.followed?.(null);
      });
      this.inCockpit = false;
      this.ground = null;
      if (this.camNow) this.fly = { from: this.camNow, at: performance.now() };
      this.dist = this.distForRadius(Math.min(w, h) * START_RADIUS, BODY[this.home].r);
      c = this.camFor(this.focus, now);
      if (!c) return false;
    }
    if (this.fly) {
      const t = (performance.now() - this.fly.at) / FLY_MS;
      if (t >= 1) {
        this.fly = null;
        const f = this.focus;
        if (f.kind === 'body') queueMicrotask(() => this.host.arrived?.(f.id));
      } else {
        const e = ease(t),
          a = this.fly.from;
        // out on the way and back in: high enough over the middle to see both ends
        const apart = len(sub(c.target, a.target));
        const lo = Math.log(a.dist),
          hi = Math.log(c.dist),
          over = Math.log(Math.max(a.dist, c.dist, apart * 0.6)) - Math.max(lo, hi);
        c = {
          target: add(a.target, sub(c.target, a.target), e),
          k: slerp(a.k, c.k, e),
          up: slerp(a.up, c.up, e),
          dist: Math.exp(lo + (hi - lo) * e + Math.max(0, over) * Math.sin(Math.PI * e)),
        };
      }
    }
    if (this.ground) {
      const { down, at, ms, tile } = this.ground;
      const t = Math.min(1, (performance.now() - at) / ms),
        e = down ? t ** 2 * (1.5 - 0.5 * t) : (1 - t) ** 2 * (1 + 0.5 * t); // (picking up from the flat map's zoom, and going over to it)
      const spot = tile(),
        o = spot && this.overTile(spot, now);
      if (o) {
        const a = Math.log(c.dist),
          dist = Math.exp(a + (Math.log(o.dist) - a) * e);
        // (one that is off fast already stays in view)
        const way = sub(o.target, c.target),
          most = (0.25 * dist) / Math.max(1, len(way));
        c = { target: add(c.target, way, Math.min(e, most)), k: slerp(c.k, o.k, e), up: slerp(c.up, o.up, e), dist };
      }
      this.low = e;
      if (!down && t >= 1) this.ground = null;
    }
    const back = unitVec(c.k);
    let right = cross(c.up, back);
    if (len(right) < 1e-6) right = cross([0, 0, 1], back);
    right = unitVec(right);
    const up = cross(back, right);
    this.cam = { pos: add(c.target, back, c.dist), right, up, back, f: this.focal(h) };
    this.camNow = c;
    return true;
  }
  /** The rocket followed hit its asteroid: the camera stays where it is, round that. */
  private stayAtRock(now: number): void {
    const t = this.focus.kind === 'flight' ? this.toRock.get(this.focus.key) : undefined,
      a = t && this.rockOf(t.f),
      c = this.camNow;
    if (!t || !a || !c || Date.now() + this.host.asteroid!().offset < t.f.arriveAt || !itHits(t.f, a) || !this.sys.has(rockId(a))) return;
    const id = rockId(a),
      v = applyFrame(this.cameraFrame(id, now), unitVec(c.k));
    this.focus = { kind: 'body', id };
    this.lon = Math.atan2(v[0], v[2]);
    this.lat = Math.asin(Math.max(-1, Math.min(1, v[1])));
    this.dist = c.dist;
    this.distTo = null;
    this.fly = { from: { ...c }, at: performance.now() }; // (level again, as it goes)
    if (this.picked?.kind === 'flight') this.select(null);
    queueMicrotask(() => {
      this.onFocus?.(id);
      this.host.followed?.(null);
    });
  }
  /** The flight followed is over: the camera as it last was, if its way goes on on a flat map. */
  private heldCam(): Cam | null {
    const f = this.focus;
    if (f.kind !== 'flight') return null;
    if (this.held?.key !== f.key) {
      const c = this.camNow;
      if (!c || !this.host.landed?.(f.key)) return null;
      const near = WORLD_IDS.map((id) => this.sys.get(id)!).sort((a, b) => len(sub(a.pos, c.target)) - len(sub(b.pos, c.target)))[0];
      this.held = { key: f.key, body: near.def.id, cam: { ...c, target: sub(c.target, near.pos) } };
      this.inCockpit = false;
      this.fly = null;
    }
    const { body, cam } = this.held!;
    return { ...cam, target: add(this.sys.get(body)!.pos, cam.target) };
  }
  /** the camera as placed this frame (to fly on from) */
  private camNow: Cam | null = null;

  /** Look at something else: fly there (from wherever the camera is now). `open`: even with space closed to us (a
   *  link to another world). */
  private setFocus(f: Focus, open = false): void {
    // (beyond this world, and its rockets on their way out: with an observatory)
    if (!open && !(f.kind === 'body' && f.id === this.home) && this.host.spaceLocked?.(true)) return;
    if (this.camNow) this.fly = { from: { ...this.camNow }, at: performance.now() };
    this.inCockpit = false;
    this.distTo = null;
    this.ground = this.held = null;
    this.focus = f;
    this.onFocus?.(f.kind === 'body' ? f.id : null);
    this.host.followed?.(f.kind === 'flight' ? f.key : null);
    this.spinning = false;
    const { w, h } = this.host.cssSize();
    const side = Math.min(w, h);
    if (f.kind === 'body') {
      const def = defOf(f.id);
      const ext = def.rings ? def.rings[1] / def.r : 1;
      this.dist = this.distForRadius((side * START_RADIUS) / ext, def.r);
      // turned to show it mostly lit, a little from above
      const b = this.sys.get(f.id);
      if (b) {
        const toSun = unitVec(b.pos.map((v) => -v));
        const s = applyFrame(this.cameraFrame(f.id, sunNow()), f.id === 'sun' && this.camNow ? this.camNow.k : toSun);
        this.lon = Math.atan2(s[0], s[2]) + (f.id === 'sun' ? 0 : 0.55);
        this.lat = 0.3;
      }
    } else {
      this.yaw = -0.2;
      this.pitch = 0.25;
      // (just opened, from the flat map: nothing placed yet to tell how far off to look from)
      this.sys = this.skyNow(sunNow());
      const l = this.flightNow(f.key);
      const going = this.host.flights?.().list.find((x) => x.id === f.key);
      this.drawnIn = 1;
      this.dist = l && going ? this.rangeOf(going, l) : rangeFor(l ? len(sub(l.pos, l.near)) / EARTH_KM : 4);
      this.range = null;
      this.steadied = null;
    }
    this.invalidate();
  }

  /** The axes the camera goes round a body in: its own, but an asteroid turns under it. */
  private cameraFrame(id: BodyId, ms: number): number[] {
    return isRock(id) ? rockFrame() : this.frameOf(id, ms);
  }
  /** A body's axes at `ms` (J2000 -> its own). */
  private frameOf(id: BodyId, ms: number): number[] {
    return isRock(id) ? rockFrame(this.calm?.matches ? 0 : ms) : bodyFrame(id, ms, this.sys);
  }

  /** Where a point (km from the sun) is on screen (CSS px) and how far from the camera; null when behind the camera,
   *  off the screen, or (`hide`) behind a body. */
  private place(p: readonly number[], hide = true, margin = 50): { x: number; y: number; dist: number } | null {
    const c = this.cam;
    const r = sub(p, c.pos);
    const vz = dot(r, c.back);
    if (vz >= 0) return null;
    const { w, h } = this.host.cssSize();
    const x = w / 2 + (c.f * dot(r, c.right)) / -vz,
      y = h / 2 - (c.f * dot(r, c.up)) / -vz;
    if (x < -margin || y < -margin || x > w + margin || y > h + margin) return null;
    const dist = len(r);
    if (hide && this.hidden(r, dist)) return null;
    return { x, y, dist };
  }
  /** Is a point (`r` from the camera, km, `dist` away) behind one of this frame's bodies (but `except`: a body's own
   *  centre is never behind itself, though rounding may say so every other frame)? */
  private hidden(r: readonly number[], dist: number, except?: BodyId): boolean {
    for (const q of this.placed) {
      if (q.dot || q.dist > dist || q.b.def.id === except) continue;
      const R = q.b.def.r,
        oc = sub(q.b.pos, this.cam.pos);
      const t = dot(oc, r) / dist; // (along the ray to the point, to the body's nearest approach)
      if (t <= 0 || t > dist) continue;
      const d2 = dot(oc, oc) - t * t;
      if (d2 < R * R * 0.995) return true;
    }
    return false;
  }
  /** For a point off the screen (or behind the camera): where on the screen's edge it lies the way to it, and that
   *  way (radians, screen y down); null when it is on the screen. */
  private edge(p: readonly number[]): { x: number; y: number; angle: number } | null {
    const c = this.cam;
    const r = sub(p, c.pos);
    const { w, h } = this.host.cssSize();
    const vx = dot(r, c.right),
      vy = dot(r, c.up),
      vz = dot(r, c.back);
    let dx = vx,
      dy = -vy;
    if (vz < 0) {
      const x = (c.f * vx) / -vz,
        y = (-c.f * vy) / -vz;
      if (Math.abs(x) < w / 2 && Math.abs(y) < h / 2) return null;
      dx = x;
      dy = y;
    }
    if (!dx && !dy) return null;
    const m = 28,
      s = Math.min((w / 2 - m) / Math.abs(dx || 1e-9), (h / 2 - m) / Math.abs(dy || 1e-9));
    return { x: w / 2 + dx * s, y: h / 2 + dy * s, angle: Math.atan2(dy, dx) };
  }

  // ---------- drawing ----------
  invalidate(): void {
    if (!this.shown || this.scheduled) return;
    this.scheduled = true;
    requestAnimationFrame(() => {
      this.scheduled = false;
      this.draw();
    });
  }

  private draw(): void {
    const gl = this.gl;
    if (!gl || !this.space || !this.shown || gl.isContextLost()) return; // (lost: drawn again once it is restored)
    const dpr = Math.min(2, devicePixelRatio || 1);
    const { w: cssW, h: cssH } = this.host.cssSize();
    const W = Math.round(cssW * dpr),
      H = Math.round(cssH * dpr);
    if (this.canvas.width !== W || this.canvas.height !== H) {
      this.canvas.width = W;
      this.canvas.height = H;
    }
    const now = sunNow();
    this.sys = this.skyNow(now);
    if (this.stepGlide(performance.now())) return;
    if (this.ground?.down && performance.now() - this.ground.at >= this.ground.ms) {
      // (straight over it at the flat map's scale: the flat map's turn, as stepGlide)
      const { done } = this.ground;
      this.ground.done = undefined;
      done?.();
      if (!this.shown) return;
    }
    this.keepRange();
    if (!this.placeCamera(cssW, cssH, now)) return;
    const list = this.placeBodies(cssW, cssH, dpr, now);
    this.space.draw(list, W, H, dpr, this.cam.f);
    this.drawSky(W, H, dpr);
    const top = this.marksLayer(W, H, true);
    this.drawViewSmall(top, dpr);
    const trafficIn = this.inCockpit ? Infinity : this.drawTraffic(top, dpr);
    this.drawOrbits(top, dpr, now);
    const flashing = this.drawFlares(top, dpr);
    this.nameAsks = [];
    this.solids = [];
    this.bodyNames = [];
    this.rockNames = [];
    this.orbiterHits = [];
    this.drawNames(top, dpr);
    // (no city yet: no flights, no paths, no arrows to give space away)
    if (this.host.noCity?.()) this.flightHits = [];
    else {
      this.drawAsteroids(top, dpr);
      this.drawFlights(top, dpr);
      this.drawRockEnds(top, dpr);
    }
    // (every craft's name asked for above: placed now, over all the sprites)
    this.placeNames(top, dpr);
    // (inside a craft: the view alone, no other players' names on it, no card)
    if (!this.inCockpit) {
      this.drawMarks(top, dpr);
      this.placeCard(top, dpr, cssW, cssH);
    }
    if (this.inCockpit && !this.fly) this.drawCockpit(cssW, cssH);
    else if (this.cockpit.isShown && !this.inCockpit) this.cockpit.hide();
    // our view moved: turning by itself, report it once a second at most (a drag or the mouse reports at once)
    const t = performance.now();
    if (!this.spinning || t - this.viewAt > 1000) {
      this.viewAt = t;
      this.onView?.();
    }
    if (this.spinning && this.calm?.matches) this.spinning = false; // (asked for less motion meanwhile)
    if (this.spinning) {
      this.lon -= (Math.min(100, t - this.spinAt) / 1000 / SPIN_SECONDS) * 2 * Math.PI; // (a hidden tab doesn't jump on its return)
      this.spinAt = t;
    }
    if (this.spinning || this.fly || this.ground || this.distTo !== null || this.inCockpit || flashing) this.invalidate();
    else if (trafficIn < Infinity) {
      // (still: on again once the ships and planes have moved a little)
      clearTimeout(this.trafficTimer);
      this.trafficTimer = setTimeout(() => this.invalidate(), trafficIn);
    }
  }
  private trafficTimer: ReturnType<typeof setTimeout> | undefined;

  /**
   * This world's ships and planes (GlobeHost.traffic) where they are on its globe, as the zoomed-out flat map draws
   * them and as big, on the side facing us (fading out towards its edge); while the globe is big (TRAFFIC_FROM).
   * Returns when they will have moved a CSS px (ms; Infinity: none drawn).
   */
  private drawTraffic(g: CanvasRenderingContext2D, dpr: number): number {
    const { w, h } = this.host.cssSize(),
      radius = this.pageRadius();
    const ball = radius >= Math.min(TRAFFIC_FROM, 0.8 * Math.min(w, h)) && this.host.traffic ? this.pageBall() : null;
    if (!ball) return Infinity;
    const { planes, ships, cargo } = this.host.traffic!();
    if (!planes.length && !ships.length && !cargo.length) return 2000; // (one may set off)
    const c = this.cam,
      { F, R } = ball;
    const lonK = 360 / WORLD_W,
      latK = 180 / WORLD_H;
    // where tile (tx, ty) is on the screen (CSS px), and how squarely it faces us; null round the back or off the screen
    const at = (tx: number, ty: number, edge: boolean): { x: number; y: number; facing: number } | null => {
      const n = applyFrame(F, unitOf({ lat: 90 - ty * latK, lon: tx * lonK - 180 }), true);
      const r = [ball.c[0] + n[0] * R - c.pos[0], ball.c[1] + n[1] * R - c.pos[1], ball.c[2] + n[2] * R - c.pos[2]];
      const dist = len(r),
        facing = -dot(n, r) / (dist || 1),
        vz = dot(r, c.back);
      if ((edge && facing < 0.02) || vz >= 0) return null;
      const x = w / 2 + (c.f * dot(r, c.right)) / -vz,
        y = h / 2 - (c.f * dot(r, c.up)) / -vz;
      if (edge && (x < -20 || y < -20 || x > w + 20 || y > h + 20 || this.hidden(r, dist, this.home))) return null;
      return { x, y, facing };
    };
    // ...and its heading there (CSS px, screen y down)
    const place = (k: Craft): { x: number; y: number; vx: number; vy: number; alpha: number } | null => {
      const p = at(k.x, k.y, true),
        q = p && at(k.x + k.vx * 4, k.y + k.vy * 4, false);
      return q ? { x: p.x * dpr, y: p.y * dpr, vx: q.x - p.x, vy: q.y - p.y, alpha: Math.min(1, p.facing / 0.15) } : null;
    };
    const px = Math.max(1, Math.round(dpr));
    let shown = 0,
      fast = 0;
    g.save();
    // (in the flat map's order: the planes under the ships)
    g.lineWidth = px;
    for (const k of planes) {
      const s = place(k);
      if (!s) continue;
      g.globalAlpha = s.alpha;
      drawPlaneMark(g, s.x, s.y, s.vx, s.vy, Math.round(5 * dpr));
      shown++;
      fast = FLIGHT_SPEED;
    }
    for (const [list, look] of [
      [ships, PASSENGER_SHIP],
      [cargo, CONTAINER_SHIP],
    ] as const)
      for (const k of list) {
        const s = place(k);
        if (!s) continue;
        g.globalAlpha = s.alpha;
        drawShipMark(g, look, s.x, s.y, s.vx, s.vy, px);
        shown++;
        fast ||= SHIP_SPEED;
      }
    g.restore();
    if (!shown) return 2000;
    // (a tile here is this many CSS px, in the middle)
    const tilePx = (2 * Math.PI * radius) / WORLD_W;
    return Math.max(100, Math.min(2000, 1000 / (fast * tilePx)));
  }

  /** Every body placed for this frame (this.placed) and what the GPU draws of them, back to front. */
  private placeBodies(w: number, h: number, dpr: number, now: number): DrawBody[] {
    const c = this.cam,
      f = c.f;
    const placed: Placed[] = [];
    // the view's axes as a matrix (rows: J2000 -> view)
    const B = [...c.right, ...c.up, ...c.back];
    for (const b of this.sys.values()) {
      const r = sub(b.pos, c.pos);
      const v = [dot(r, c.right), dot(r, c.up), dot(r, c.back)];
      const dist = len(v);
      const R = b.def.r;
      const p: Placed = { b, v, dist, x: NaN, y: NaN, r: 0, dot: false, shown: false };
      placed.push(p);
      if (dist <= R * 1.0005) continue; // (inside it)
      if (v[2] < 0) {
        p.x = w / 2 + (f * v[0]) / -v[2];
        p.y = h / 2 - (f * v[1]) / -v[2];
        p.r = f / Math.sqrt((dist / R) ** 2 - 1) / (-v[2] / dist);
      } else if (dist > R * 3) continue; // behind the camera
      else p.r = Infinity;
    }
    const byId = new Map(placed.map((p) => [p.b.def.id, p]));
    const out: { d: DrawBody; dist: number }[] = [];
    const nowMs = performance.now();
    for (const p of placed) {
      const def = p.b.def;
      if (!(p.r > 0)) continue;
      const focused = this.focus.kind === 'body' && this.focus.id === def.id;
      if (isRock(def.id) && Number.isFinite(p.r)) {
        // (by the Earth, once it stands apart from it, as a craft)
        const earth = this.sys.get('earth')!;
        if (!focused && !this.apart(earth, len(sub(p.b.pos, earth.pos)))) continue;
        p.r = rockSize(f, p.dist, p.r);
      }
      if (p.r < 1) {
        // too small for its map: a dot as bright as it is from here; a moon only once it stands apart from its planet
        if (def.parent && !focused) {
          const q = byId.get(def.parent);
          if (q && Number.isFinite(q.x) && Math.hypot(p.x - q.x, p.y - q.y) < 6 + q.r) continue;
        }
        const mag = apparentMagnitude(p.b, c.pos);
        const r = def.kind === 'star' ? 3 : Math.max(1, Math.min(3.2, 0.9 + (6 - mag) * 0.3));
        const alpha = def.kind === 'star' ? 1 : Math.max(0.3, Math.min(1, 0.35 + (6 - mag) * 0.14));
        if (p.x < -10 || p.y < -10 || p.x > w + 10 || p.y > h + 10) continue;
        p.dot = true;
        p.r = r;
        p.shown = true;
        out.push({
          dist: p.dist,
          d: {
            mode: 3,
            box: [p.x - r - 2, p.y - r - 2, p.x + r + 2, p.y + r + 2],
            disc: { x: p.x, y: p.y, r, axes: IDENTITY },
            rot: IDENTITY,
            flat: 1,
            sun: [0, 0, 1],
            air: 0,
            colour: rgbOf(def.colour),
            alpha,
          },
        });
        continue;
      }
      // its own axes from the view's: J2000 -> its own (F) after view -> J2000 (B transposed)
      const F = this.frameOf(def.id, now);
      const M = mul3(F, transpose3(B));
      const rot = colMajor(M);
      const ext = def.rings ? def.rings[1] / def.r : def.air ? 1.25 : 1.05;
      let d: DrawBody;
      const sunB =
        def.world !== undefined ? unitOf(subsolarPointOn(def.world, now)) : def.kind === 'star' ? [0, 0, 1] : applyFrame(F, unitVec(p.b.pos.map((x) => -x)));
      const common = {
        rot,
        flat: def.world ? 1 : def.r / (def.rp ?? def.r),
        sun: sunB,
        air: def.air ?? 0,
        airColour: def.airColour ? rgbOf(def.airColour) : undefined,
        rings: def.rings ? ([def.rings[0] / def.r, def.rings[1] / def.r] as [number, number]) : undefined,
        colour: rgbOf(def.colour),
        alpha: 1,
      };
      const mode = isRock(def.id) ? 4 : def.kind === 'star' ? 2 : def.world ? 1 : 0;
      const pxR = Math.min(4096, p.r) * dpr;
      const tex = !this.maps
        ? undefined
        : mode === 4
          ? { day: this.maps.rock() }
          : def.world
            ? this.maps.worldTextures(def.world, pxR)
            : this.maps.bodyTexture(def.id, pxR, nowMs);
      if (mode === 4 && !tex?.day) continue; // (its shape is still being worked out)
      const view = tex && def.id === this.home ? this.viewOn(pxR) : null;
      if (tex && view) tex.view = view;
      if (p.dist / def.r > DISC_FROM && p.v[2] < 0) {
        const kk = p.v.map((x) => -x / p.dist);
        let e1 = cross([0, 1, 0], kk);
        e1 = len(e1) < 1e-9 ? [1, 0, 0] : unitVec(e1);
        const e2 = cross(kk, e1);
        const R = p.r * ext + 2;
        d = { ...common, mode, tex, box: [p.x - R, p.y - R, p.x + R, p.y + R], disc: { x: p.x, y: p.y, r: p.r, axes: [...e1, ...e2, ...kk] } };
      } else {
        d = { ...common, mode, tex, box: this.coneBox(p.v, p.dist, def.r * ext, w, h), o: p.v.map((x) => -x / def.r) };
        if (def.id === this.home) this.nearFlat(d, w, h, dpr);
      }
      p.shown = true;
      out.push({ dist: p.dist, d });
    }
    out.sort((a, b) => b.dist - a.dist);
    this.placed = placed.filter((p) => p.shown).sort((a, b) => a.dist - b.dist);
    return out.map((o) => o.d);
  }

  /** The map view over this world's ball, `r` device px across. */
  private viewOn(r: number): WebGLTexture | null {
    const mode = this.host.view?.(),
      px = (2 * Math.PI * r) / WORLD_W;
    if (!mode) return null;
    this.maps!.viewsAhead(this.home, px);
    return mode === 'none' ? null : this.maps!.worldView(this.home, mode, px);
  }
  /** What of the map view is too small to see from here, big enough to, as on the flat map (renderer.ts). */
  private drawViewSmall(g: CanvasRenderingContext2D, dpr: number): void {
    const mode = this.host.view?.() ?? 'none',
      v = mode === 'none' ? undefined : globeViewsOf(this.home),
      r = this.placed.find((p) => p.b.def.id === this.home)?.r ?? 0;
    if (!v?.has(mode) || r < VIEW_SMALL_FROM) return;
    const b = Math.max(1, Math.round(dpr));
    for (const { at, size, colour } of v.small(mode, (2 * Math.PI * Math.min(4096, r) * dpr) / WORLD_W, dpr)) {
      const s = this.project(at.x, at.y);
      if (!s) continue;
      const x = Math.round(s.x * dpr) - (size >> 1),
        y = Math.round(s.y * dpr) - (size >> 1);
      g.fillStyle = '#000';
      g.fillRect(x - b, y - b, size + 2 * b, size + 2 * b);
      g.fillStyle = colour;
      g.fillRect(x, y, size, size);
    }
  }

  /** This world close by: the screen's part of it in the flat map's detail, where the whole map is too coarse for
   *  the scale (as the flat map had it, at the hand-over). */
  private nearFlat(d: DrawBody, w: number, h: number, dpr: number): void {
    if (!d.tex) return;
    let detail: BodyTextures['detail'] = null;
    if (this.ground) {
      // (a flight on its way up from the flat map, or down to it)
      const t = this.ground.tile();
      if (!t || !this.camNow) return;
      const lat = (0.5 - t.y / WORLD_H) * Math.PI;
      detail = this.detailAt(t.x, t.y, lat, this.zoomAt(BODY[this.home].r + this.camNow.dist, lat), w, h, dpr);
    } else if (this.atHome && !this.fly) {
      const c = this.middleTile();
      detail = this.detailAt(c.tx, c.ty, this.lat, this.zoomAt(this.dist), w, h, dpr);
    }
    if (detail) d.tex = { ...d.tex, detail };
  }
  /** This world's map in detail round tile (tx, ty), in the middle of the screen at the flat map's `zoom`. */
  private detailAt(tx: number, ty: number, lat: number, zoom: number, w: number, h: number, dpr: number): BodyTextures['detail'] {
    if (!this.maps) return null;
    const { rect, px } = this.detailRect(tx, ty, lat, zoom, w, h, dpr);
    return this.maps.worldDetail(this.home, rect, px);
  }
  /** ...over these tiles (x0, y0, x1, y1), at this many device px a tile. */
  private detailRect(tx: number, ty: number, lat: number, zoom: number, w: number, h: number, dpr: number): { rect: number[]; px: number } {
    const tpx = TILE_PX * zoom; // CSS px per tile at the middle
    // what is on the screen (tiles): wider across away from the equator, and more again towards the ball's edge
    const hw = ((w / 2) * 1.6) / Math.max(0.2, Math.cos(lat)) / tpx,
      hh = ((h / 2) * 1.6) / tpx;
    return { rect: [tx - hw, ty - hh, tx + hw, ty + hh], px: tpx * dpr };
  }

  /** The screen rectangle (CSS px) round a ball of radius `R` km whose centre is at view position `v`, `dist` away:
   *  the whole screen when it is close or round the camera's side. */
  private coneBox(v: readonly number[], dist: number, R: number, w: number, h: number): [number, number, number, number] {
    const full: [number, number, number, number] = [0, 0, w, h];
    if (dist < R * 1.5) return full;
    const u = v.map((x) => x / dist),
      a = Math.asin(Math.min(0.999, R / dist));
    let p1 = cross(u, [0, 1, 0]);
    if (len(p1) < 1e-6) p1 = cross(u, [1, 0, 0]);
    p1 = unitVec(p1);
    const p2 = cross(u, p1);
    const f = this.cam.f;
    let x0 = Infinity,
      y0 = Infinity,
      x1 = -Infinity,
      y1 = -Infinity;
    for (let i = 0; i < 16; i++) {
      const t = (i / 16) * 2 * Math.PI;
      const q = [0, 1, 2].map((j) => u[j] * Math.cos(a) + (p1[j] * Math.cos(t) + p2[j] * Math.sin(t)) * Math.sin(a));
      if (q[2] > -1e-3) return full;
      const x = w / 2 + (f * q[0]) / -q[2],
        y = h / 2 - (f * q[1]) / -q[2];
      x0 = Math.min(x0, x);
      y0 = Math.min(y0, y);
      x1 = Math.max(x1, x);
      y1 = Math.max(y1, y);
    }
    // (the 16 points round the cone fall a little inside its true outline between them)
    const m = 0.04 * Math.max(x1 - x0, y1 - y0) + 2;
    return [x0 - m, y0 - m, x1 + m, y1 + m];
  }

  // ---------- the sky ----------
  /**
   * Space behind the bodies: the stars where they stand (J2000: they are too far for the camera's place to matter),
   * and the sun's glow. Nothing is allocated per star: this runs every frame while the view turns.
   */
  private drawSky(W: number, H: number, dpr: number): void {
    const c = this.sky;
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    const g = c.getContext('2d')!;
    g.clearRect(0, 0, W, H);
    const { w, h } = this.host.cssSize();
    const { right: R, up: U, back: K, f } = this.cam;
    if (!this.starsAsked) this.loadStars();
    const st = this.stars;
    if (st) {
      const n = st.mag.length,
        { dir, sx, sy, r } = st;
      for (let i = 0; i < n; i++) {
        const ex = dir[i * 3],
          ey = dir[i * 3 + 1],
          ez = dir[i * 3 + 2];
        const uz = K[0] * ex + K[1] * ey + K[2] * ez;
        sx[i] = sy[i] = NaN;
        if (uz >= 0) continue;
        const k = f / -uz,
          x = w / 2 + (R[0] * ex + R[1] * ey + R[2] * ez) * k,
          y = h / 2 - (U[0] * ex + U[1] * ey + U[2] * ez) * k;
        if (x < -50 || y < -50 || x > w + 50 || y > h + 50 || this.onBody(x, y)) continue;
        sx[i] = x;
        sy[i] = y;
      }
      // the brightest (they come first): a soft halo, so the constellations stand out
      g.globalAlpha = 0.18;
      for (let i = 0; i < n && r[i] > 1.6; i++) {
        if (Number.isNaN(sx[i])) continue;
        g.fillStyle = st.styles[st.bucket[i]];
        g.beginPath();
        g.arc(sx[i] * dpr, sy[i] * dpr, r[i] * dpr * 2.6, 0, Math.PI * 2);
        g.fill();
      }
      g.globalAlpha = 1;
      // then every star, one fill per colour
      let b = -1;
      for (let k = 0; k < n; k++) {
        const i = st.order[k];
        if (st.bucket[i] !== b) {
          if (b >= 0) g.fill();
          b = st.bucket[i];
          g.fillStyle = st.styles[b];
          g.beginPath();
        }
        if (Number.isNaN(sx[i])) continue;
        const x = sx[i] * dpr,
          y = sx[i] === sx[i] ? sy[i] * dpr : 0,
          rr = r[i] * dpr;
        if (rr < 1.2) g.rect(x - rr, y - rr, rr * 2, rr * 2);
        else {
          g.moveTo(x + rr, y);
          g.arc(x, y, rr, 0, Math.PI * 2);
        }
      }
      if (b >= 0) g.fill();
    }
    // the sun's glow, round its disc (or dot)
    const sun = this.placed.find((p) => p.b.def.id === 'sun');
    if (sun && Number.isFinite(sun.x)) {
      const r = Math.max(3, sun.r) * dpr,
        x = sun.x * dpr,
        y = sun.y * dpr,
        reach = Math.min(r * (1.6 + 10 * Math.min(1, (30 * dpr) / r)), Math.max(W, H)); // (a big sun: a narrower glow)
      const glow = g.createRadialGradient(x, y, 0, x, y, reach);
      glow.addColorStop(0, 'rgba(255,250,230,0.9)');
      glow.addColorStop(0.15, 'rgba(255,230,170,0.35)');
      glow.addColorStop(1, 'rgba(255,200,120,0)');
      g.fillStyle = glow;
      g.fillRect(x - reach, y - reach, reach * 2, reach * 2);
    }
  }

  /** Is a screen point (CSS px) on a body's disc (so a star there is behind it)? */
  private onBody(x: number, y: number): boolean {
    for (const p of this.placed) if (!p.dot && p.r > 1.5 && Math.hypot(x - p.x, y - p.y) < p.r) return true;
    return false;
  }

  /** The orbits round the sun and round the planets, faint, where they are big enough on screen to make sense of (and
   *  not so big that the camera is in among them). */
  private drawOrbits(g: CanvasRenderingContext2D, dpr: number, now: number): void {
    const { w, h } = this.host.cssSize();
    const side = Math.min(w, h);
    g.save();
    g.lineWidth = dpr;
    for (const def of BODIES) {
      if (!def.period || !this.found(def.id)) continue; // (found first: clicked)
      const parent = def.parent ? this.sys.get(def.parent) : this.sys.get('sun');
      if (!parent) continue;
      // how big the orbit is on screen, from the camera's distance to its centre
      const a = def.orbit?.a ?? (def.id === 'moon' ? MOON_DIST_KM : len(this.sys.get(def.id)!.pos));
      const d = len(sub(parent.pos, this.cam.pos));
      const px = (this.cam.f * a) / Math.max(1, d);
      const fade = Math.min(1, (px - 25) / 40) * Math.min(1, (side * 6 - px) / (side * 3));
      if (fade <= 0) continue;
      let o = this.orbits.get(def.id);
      const every = def.parent ? 60_000 : 3_600_000;
      if (!o || Math.abs(now - o.at) > every) this.orbits.set(def.id, (o = { at: now, pts: orbitPath(def.id, now, def.parent ? 96 : 160) }));
      g.strokeStyle = `rgba(140,165,230,${(def.parent ? 0.2 : 0.26) * fade})`;
      g.beginPath();
      let pen = false;
      for (const q of o.pts) {
        const s = this.place(add(parent.pos, q)); // (hidden behind its planet, or the body itself)
        if (!s) {
          pen = false;
          continue;
        }
        if (pen) g.lineTo(s.x * dpr, s.y * dpr);
        else g.moveTo(s.x * dpr, s.y * dpr);
        pen = true;
      }
      g.stroke();
    }
    g.restore();
  }

  /**
   * The solar flares that still show (flares.ts): each one's flash on the Sun where its region is, and its cone on the
   * plane of the planets, growing out from the Sun as its particles go, bent along the field's spiral, fading once it
   * is past. Like the orbits, the cone shows only while the planets' orbits are a sensible size on the screen. Returns
   * true while a flash is on (it wants the next frame).
   */
  private drawFlares(g: CanvasRenderingContext2D, dpr: number): boolean {
    const fl = this.host.flares?.();
    const sun = this.sys.get('sun');
    if (!fl?.list.length || !sun || this.host.spaceLocked?.(false)) return false;
    const t = Date.now() + fl.offset;
    const { w, h } = this.host.cssSize();
    const d = Math.max(1, len(sub(sun.pos, this.cam.pos)));
    const auPx = (this.cam.f * AU_KM) / d,
      sunPx = (this.cam.f * sun.def.r) / d;
    const side = Math.min(w, h);
    const zoomFade = Math.max(0, Math.min(1, (auPx - 25) / 40) * Math.min(1, (side * 4 - auPx) / (side * 2)));
    let flashing = false;
    // (the cone: only through the city's own solar watch probe; the flash, to everyone who looks)
    const cones = !!this.host.sunWatch?.();
    g.save();
    for (const f of fl.list) {
      const age = t - f.at;
      if (age < 0) continue;
      // (out to its reach, then fading over a storm's length)
      const past = age - STORM_WARN_MS * FLARE_REACH_AU;
      const fade = past <= 0 ? 1 : Math.max(0, 1 - past / STORM_MS);
      if (cones && zoomFade > 0 && fade > 0) this.drawCone(g, dpr, f, sun.pos, Math.min(FLARE_REACH_AU, flareFront(f, t)), zoomFade * fade);
      if (this.drawFlash(g, dpr, f, sun.pos, sunPx, age, fade)) flashing = true;
    }
    g.restore();
    return flashing;
  }

  /** A flare's cone out to `reach` AU, its alpha `a`: filled faintly, its edges and a few field lines along the spiral,
   *  its front brighter while it grows. */
  private drawCone(g: CanvasRenderingContext2D, dpr: number, f: FlareInfo, sunPos: readonly number[], reach: number, a: number): void {
    const r0 = 0.03;
    if (reach <= r0) return;
    const at = (lon: number, r: number) => this.place(add(sunPos, eclipticDir(lon, 0), r * AU_KM), false, 1e9);
    const edge = (k: number, r: number) => at(f.lon + k * f.half - SPIRAL * r, r);
    const N = Math.max(8, Math.ceil(reach * 24));
    const rs = Array.from({ length: N + 1 }, (_, i) => r0 + ((reach - r0) * i) / N);
    // the outline: one edge out, along the front, the other edge back
    const outline: { x: number; y: number }[] = [];
    let whole = true;
    const push = (p: { x: number; y: number } | null) => (p ? outline.push(p) : (whole = false));
    for (const r of rs) push(edge(1, r));
    const M = Math.max(6, Math.ceil(f.half / 4));
    for (let i = 1; i < M; i++) push(edge(1 - (2 * i) / M, reach));
    for (let i = rs.length - 1; i >= 0; i--) push(edge(-1, rs[i]));
    const s = this.place(sunPos, false, 1e9);
    if (!whole || !s || outline.length < 3) return;
    const far = Math.max(...outline.map((p) => Math.hypot(p.x - s.x, p.y - s.y)));
    const grad = g.createRadialGradient(s.x * dpr, s.y * dpr, 0, s.x * dpr, s.y * dpr, Math.max(1, far * dpr));
    grad.addColorStop(0, `rgba(${FLARE_RGB},${0.16 * a})`);
    grad.addColorStop(0.3, `rgba(${FLARE_RGB},${0.05 * a})`);
    grad.addColorStop(1, `rgba(${FLARE_RGB},${0.015 * a})`);
    g.beginPath();
    outline.forEach((p, i) => (i ? g.lineTo(p.x * dpr, p.y * dpr) : g.moveTo(p.x * dpr, p.y * dpr)));
    g.closePath();
    g.fillStyle = grad;
    g.fill();
    const line = (k: number, alpha: number, dash: number[]) => {
      g.beginPath();
      rs.forEach((r, i) => {
        const p = edge(k, r)!;
        if (i) g.lineTo(p.x * dpr, p.y * dpr);
        else g.moveTo(p.x * dpr, p.y * dpr);
      });
      g.setLineDash(dash.map((v) => v * dpr));
      g.strokeStyle = `rgba(${FLARE_RGB},${alpha * a})`;
      g.stroke();
    };
    g.lineWidth = dpr;
    line(1, 0.5, []);
    line(-1, 0.5, []);
    for (const k of [-0.5, 0, 0.5]) line(k, 0.22, [2, 5]);
    g.setLineDash([]);
    // the front, while it grows
    if (reach < FLARE_REACH_AU) {
      g.beginPath();
      for (let i = 0; i <= M; i++) {
        const p = edge(1 - (2 * i) / M, reach)!;
        if (i) g.lineTo(p.x * dpr, p.y * dpr);
        else g.moveTo(p.x * dpr, p.y * dpr);
      }
      g.lineWidth = 2 * dpr;
      g.strokeStyle = `rgba(255,226,160,${0.75 * a})`;
      g.stroke();
    }
  }

  /** A flare's flash on the Sun, `age` ms after it, where its region is (on the Sun's far side, round its edge), and
   *  after it a bright spot there while it shows (`fade`). Returns true while the flash is on. */
  private drawFlash(g: CanvasRenderingContext2D, dpr: number, f: FlareInfo, sunPos: readonly number[], sunPx: number, age: number, fade: number): boolean {
    const R = BODY.sun.r;
    const dir = eclipticDir(f.lon, f.lat);
    const toCam = unitVec(sub(this.cam.pos, sunPos));
    const facing = dot(dir, toCam);
    // (on the far side: where it shows over the edge)
    const seen =
      facing >= 0
        ? dir
        : unitVec(
            sub(
              dir,
              toCam.map((v) => v * facing),
            ),
          );
    const p = this.place(add(sunPos, seen, R * (facing >= 0 ? 1 : 1.02)), false, 1e9);
    const c = this.place(sunPos, false, 1e9);
    if (!p || !c) return false;
    // (too small a Sun to place it on: at its middle)
    const x = (sunPx < 4 ? c.x : p.x) * dpr,
      y = (sunPx < 4 ? c.y : p.y) * dpr;
    g.globalCompositeOperation = 'lighter';
    const on = age < FLASH_MS;
    if (on) {
      const k = (age < FLASH_UP_MS ? age / FLASH_UP_MS : Math.exp(-(age - FLASH_UP_MS) / 22_000)) * (facing >= 0 ? 1 : 0.6);
      // the whole Sun brightens a moment (seen at any size), and the flare itself flashes where it is
      const cx = c.x * dpr,
        cy = c.y * dpr,
        R0 = Math.max(2, sunPx * 0.95) * dpr,
        R1 = Math.max(14, sunPx * 2.4) * dpr;
      const halo = g.createRadialGradient(cx, cy, R0, cx, cy, R1);
      halo.addColorStop(0, `rgba(255,246,220,${0.45 * k})`);
      halo.addColorStop(1, 'rgba(255,230,180,0)');
      g.fillStyle = halo;
      g.fillRect(cx - R1, cy - R1, 2 * R1, 2 * R1);
      const r = Math.min(90, Math.max(sunPx * 0.3, 6)) * (1 + 1.5 * k) * dpr;
      const glow = g.createRadialGradient(x, y, 0, x, y, r);
      glow.addColorStop(0, `rgba(255,255,255,${k})`);
      glow.addColorStop(0.25, `rgba(255,244,214,${0.7 * k})`);
      glow.addColorStop(1, 'rgba(255,214,140,0)');
      g.fillStyle = glow;
      g.fillRect(x - r, y - r, 2 * r, 2 * r);
      // (four rays, as a bright star's)
      const ray = Math.min(r * 1.8, 140 * dpr) * k;
      g.strokeStyle = `rgba(255,250,230,${0.8 * k})`;
      g.lineWidth = dpr;
      g.beginPath();
      g.moveTo(x - ray, y);
      g.lineTo(x + ray, y);
      g.moveTo(x, y - ray);
      g.lineTo(x, y + ray);
      g.stroke();
    }
    // the bright spot, where it flared, while it shows (big enough a Sun to see it on)
    if (facing > 0 && sunPx >= 6 && fade > 0) {
      const r = Math.min(10, Math.max(1.5, sunPx * 0.025)) * dpr;
      const spot = g.createRadialGradient(x, y, 0, x, y, r * 2.5);
      spot.addColorStop(0, `rgba(255,255,245,${0.95 * fade})`);
      spot.addColorStop(0.4, `rgba(255,236,190,${0.6 * fade})`);
      spot.addColorStop(1, 'rgba(255,220,160,0)');
      g.fillStyle = spot;
      g.fillRect(x - r * 2.5, y - r * 2.5, r * 5, r * 5);
    }
    g.globalCompositeOperation = 'source-over';
    return on;
  }

  /** The names of the bodies small enough on screen to need one (a moon once it stands apart from its planet). */
  private drawNames(g: CanvasRenderingContext2D, dpr: number): void {
    g.save();
    g.font = `${Math.round(11 * dpr)}px ui-sans-serif, system-ui, sans-serif`;
    g.textBaseline = 'middle';
    const taken: { x: number; y: number; w: number; h: number }[] = [];
    // those named last frame first (so two close together don't swap back and forth as the view turns), then the
    // planets before the moons, the bigger first
    const was = this.named;
    const rank = (p: Placed): number => (was.has(p.b.def.id) ? 0 : 2) + (p.b.def.kind === 'moon' ? 1 : 0);
    const order = [...this.placed].sort((a, b) => rank(a) - rank(b) || b.b.def.r - a.b.def.r);
    this.named = new Set();
    for (const p of order) {
      const def = p.b.def;
      if (!Number.isFinite(p.x) || p.r > 60 || !this.found(def.id) || (this.picked?.kind === 'body' && this.picked.id === def.id)) continue;
      if (def.parent) {
        // (named once it stands clear of its planet; and so until it comes a little closer again)
        const q = this.placed.find((x) => x.b.def.id === def.parent);
        if (q && Number.isFinite(q.x) && Math.hypot(p.x - q.x, p.y - q.y) < (was.has(def.id) ? 22 : 30) + q.r) continue;
      }
      if (this.hidden(sub(p.b.pos, this.cam.pos), p.dist, def.id)) continue;
      const x = (p.x + Math.max(p.r, 2) + 5) * dpr,
        y = p.y * dpr,
        tw = g.measureText(def.name).width;
      if (taken.some((r) => x < r.x + r.w && x + tw > r.x && Math.abs(y - r.y) < 12 * dpr)) continue;
      taken.push({ x, y, w: tw, h: 12 * dpr });
      this.bodyNames.push({ x: x - 3 * dpr, y, w: tw + 6 * dpr, h: 14 * dpr });
      if (isRock(def.id)) this.rockNames.push({ id: def.id, x: x / dpr, y: y / dpr, w: tw / dpr });
      g.fillStyle = 'rgba(3,4,10,0.55)';
      g.fillRect(x - 3 * dpr, y - 7 * dpr, tw + 6 * dpr, 14 * dpr);
      g.fillStyle = def.colour;
      g.globalAlpha = 0.9;
      g.fillText(def.name, x, y);
      g.globalAlpha = 1;
      this.named.add(def.id);
    }
    g.restore();
  }

  // ---------- the flights ----------
  /** A lander now: its flight plan (flightplan.ts, worked out once), its flight hour, the Earth and the Moon (km from
   *  the sun), where it is (km from the Earth's centre: W places that in space) and the way it is going. */
  private landerGeometry(
    m: FlightInfo,
    serverNow: number,
    offset: number,
  ): {
    plan: LunarPlan;
    h: number;
    earth: number[];
    moonNow: number[];
    here: number[];
    W: (p: readonly number[]) => number[];
    /** where it will be `dh` hours of flight on, round the Moon where it is now (for its heading) */
    next: (dh: number) => number[];
  } | null {
    const earth = this.sys.get('earth')?.pos,
      moon = this.sys.get('moon')?.pos;
    if (!earth || !moon) return null;
    const plan = this.landerPlan(m, offset);
    const h = missionHours(m, serverNow);
    const moonNow = sub(moon, earth);
    return {
      plan,
      h,
      earth,
      moonNow,
      here: lunarAt(plan, h, moonNow),
      W: (p) => add(earth, p),
      next: (dh) => lunarAt(plan, h + dh, moonNow),
    };
  }
  /** Lander `m`'s flight plan: from its city's spaceport where it was at liftoff, or flying home to its splashdown
   *  spot where that will be at splashdown; worked out once per flight. */
  private landerPlan(m: FlightInfo, offset: number): LunarPlan {
    const key = `${m.id}:${m.launchAt}:${m.arriveAt}:${m.cx},${m.cy}`;
    let plan = this.landerPlans.get(key);
    if (!plan) {
      if (this.landerPlans.size > 32) this.landerPlans.clear(); // (a few in flight at a time: bounded all the same)
      plan = lunarPlan(m, {
        pole: this.earthPole(),
        pad: !m.home && m.pad ? this.earthTileAt(m.pad, m.launchAt, offset) : null,
        splash: m.home && m.splash ? this.earthTileAt(m.splash, m.arriveAt, offset) : null,
        site: this.moonSiteOf(m, offset),
        clock: (t) => sunAt(t - offset),
      });
      this.landerPlans.set(key, plan);
    }
    return plan;
  }
  /** The middle of lander `m`'s base's plot on the Moon as a unit vector (J2000), the Moon turned as it is when it
   *  touches down there (or lifts off); null without a plot yet. */
  private moonSiteOf(m: FlightInfo, offset: number): number[] | null {
    if (m.cx == null || m.cy == null) return null;
    const { w, h } = this.mapSize('moon');
    const at = m.home ? m.launchAt : m.arriveAt;
    return applyFrame(this.frameOf('moon', sunAt(at - offset)), unitOf(tileToLonLat((m.cx + 0.5) * CHUNK, (m.cy + 0.5) * CHUNK, w, h)), true);
  }
  private landerPlans = new Map<string, LunarPlan>();
  /** Lander `m`, hopping from its base on the Moon to another: how far through it is at `serverNow`, where it is at any
   *  share of the way (km from the sun, the Moon where it is now), and the pole of its way round the Moon. */
  private hopNow(m: FlightInfo, serverNow: number, offset: number): { s: number; moon: number[]; pole: number[]; at: (s: number) => number[] } | null {
    const moon = this.sys.get('moon')?.pos;
    if (!moon || !m.hop || !m.land) return null;
    const { w, h } = this.mapSize('moon'),
      F = this.frameOf('moon', sunAt(serverNow - offset));
    const on = (t: { x: number; y: number }): number[] => applyFrame(F, unitOf(tileToLonLat(t.x + 1, t.y + 1, w, h)), true);
    const a = on(m.hop),
      b = on(m.land);
    let pole = cross(a, b);
    pole = len(pole) > 1e-9 ? unitVec(pole) : this.earthPole();
    const apart = Math.atan2(len(cross(a, b)), dot(a, b)),
      top = hopTopKm(apart);
    return { s: hopShare(m, serverNow), moon, pole, at: (s) => add(moon, turn(a, pole, apart * s), MOON_R_KM + top * 4 * s * (1 - s)) };
  }

  /** Flight `key` (its id) now: where it is (km from the sun), the world it is nearer, and the pole of its way round
   *  it; on a cruise, `out`: the way the camera looks at it from; to a planet, `up`: what the camera should have up;
   *  null once it is over. */
  private flightNow(key: string): { pos: number[]; near: number[]; pole: number[]; out?: number[]; up?: number[] } | null {
    const fs = this.host.flights?.();
    // (past an asteroid it missed: on its way still, a moment)
    const past = this.toRock.get(key),
      rockNow = Date.now() + (this.host.asteroid?.().offset ?? 0);
    if (past && rockNow >= past.f.arriveAt) {
      const earth = this.sys.get('earth')!.pos;
      return { pos: add(earth, this.flownPast(past.f, past.plan, rockNow)), near: earth, pole: this.earthPole() };
    }
    // (lost on its climb: where it was then, while its pieces fall)
    const lost = fs?.bursts?.find((b) => b.f.id === key);
    const f = lost ? lost.f : fs?.list.find((x) => x.id === key);
    if (!f || (lost && Date.now() + fs!.offset >= lost.at + BURST_MS)) return null;
    const serverNow = lost ? lost.at : Date.now() + fs!.offset;
    if (f.kind === 'asteroid' && !lost) return this.placeNow(f, Date.now() + (this.host.asteroid?.().offset ?? 0), this.host.asteroid?.().offset ?? 0);
    const moon = this.sys.get('moon')?.pos;
    if (f.kind === 'lander') {
      if (missionFlight(f, serverNow).phase === 'landed') return null;
      const hop = f.hop && this.hopNow(f, serverNow, fs!.offset);
      if (hop) return { pos: hop.at(hop.s), near: hop.moon, pole: hop.pole };
      const fl = this.landerGeometry(f, serverNow, fs!.offset);
      if (!fl || !moon) return null;
      const pos = fl.W(fl.here);
      const near = len(sub(pos, fl.earth)) < len(sub(pos, moon)) ? fl.earth : moon;
      return { pos, near, pole: lunarPole(fl.plan, fl.h) };
    }
    // (home from Mars: as its flight out, backwards)
    const out = this.outOf(f);
    return this.placeNow(out ?? f, out ? out.mirror! - serverNow : serverNow, fs!.offset);
  }
  /** flightNow of flight `f` (no lander) at `serverNow`. */
  private placeNow(f: FlightInfo, serverNow: number, offset: number): { pos: number[]; near: number[]; pole: number[]; out?: number[]; up?: number[] } | null {
    const here = this.craftPlace(f, serverNow, offset),
      ahead = this.craftPlace(f, serverNow + (f.mirror ? 1_000 : 60_000), offset);
    if (!here) return null;
    const centre = here.body ? this.sys.get(here.body)?.pos : [0, 0, 0];
    if (!centre) return null;
    const pos = add(centre, here.p);
    // (out between the worlds: round the nearer of the two it flies between)
    let near = centre;
    if (!here.body)
      for (const id of ['earth', ...(toPlanet(f) ? [planetOf(f.kind)] : [])] as const) {
        const c = this.sys.get(id)?.pos;
        if (c && (near === centre || len(sub(pos, c)) < len(sub(pos, near)))) near = c;
      }
    // (a Venus lander: the one pole from its ship to its spot)
    if (f.drop) return { pos, near, pole: this.dropPathOf(f, offset)!.pole };
    // (a Mars rover on its way down: the one pole from where it starts to its spot)
    const entry = this.marsEntryOf(f, serverNow);
    let pole = entry ? entry.path.pole : ahead && ahead.body === here.body ? cross(here.p, sub(ahead.p, here.p)) : [0, 0, 0];
    pole = len(pole) > 1e-9 ? unitVec(pole) : this.earthPole();
    const earth = this.sys.get('earth')?.pos,
      planet = toPlanet(f) ? this.sys.get(planetOf(f.kind))?.pos : undefined;
    // (the camera's up: north, and round a planet the northern end of it)
    const north = this.earthPole(),
      up = toPlanet(f) ? (here.body && here.body !== 'earth' ? (dot(pole, north) < 0 ? pole.map((v) => -v) : pole) : north) : undefined;
    if (here.body || !earth || !planet) return { pos, near, pole, up };
    // (from the Earth's side of it round to the planet's as it goes, about the pole of its way round the sun)
    const a = unitVec(sub(pos, earth)),
      b = unitVec(sub(pos, planet)),
      de = len(sub(pos, earth)),
      k = ease((de / (de + len(sub(pos, planet))) - 0.2) / 0.6);
    const round = Math.atan2(dot(cross(a, b), pole), dot(a, b)),
      by = round < 0 ? round + 2 * Math.PI : round;
    return { pos, near, pole, up, out: unitVec(add(turn(a, pole, by * k), sub(b, turn(a, pole, by)), k)) };
  }
  /** Where flight `f` (not a lander: lunar.ts has theirs) is at server time `t`: km from the centre of `body`, or from
   *  the sun (null: on its cruise to a planet); null once its flight is over. */
  private craftPlace(f: FlightInfo, t: number, offset: number): { body: 'earth' | MissionPlanet | null; p: number[] } | null {
    if (f.drop) return this.dropPlace(f, t, offset);
    const home = this.outOf(f);
    if (home) return this.craftPlace(home, home.mirror! - t, offset);
    if (f.mirror !== undefined) {
      // (before its liftoff, or down at sea; through the air: every capsule's way)
      if (t > f.marsLand!.down || t < f.launchAt) return null;
      const sea = this.seaWayOf(f, offset);
      if (sea && t < sea.end) return { body: 'earth', p: entryAt(sea.from, sea.to, 1 - (t - f.launchAt) / (sea.end - f.launchAt)).pos };
    }
    const entry = this.marsEntryOf(f, t);
    if (entry) return { body: 'mars', p: marsEntryAt(entry.path, entry.t) };
    const stage = flightStage(f, t);
    if (stage === 'over' || (stage === 'home' && f.leaveAt === null)) return null;
    if (toPlanet(f) && t >= cruiseStart(f)) {
      const tr = this.planetTransferOf(f, offset),
        clock = this.skyOf(f, offset);
      return t < tr.t1 ? { body: null, p: planetProbeAt(tr, t, clock) } : { body: planetOf(f.kind), p: planetOrbitAt(tr, t) };
    }
    return { body: 'earth', p: orbitAt(f, this.orbitPlanOf(f, offset), t).pos };
  }

  // ---------- the cockpit ----------
  /** The craft with key `key` as seen from inside: its mission, where it is and where it is going, the worlds that
   *  matter to it (BodyId: where now), and what its instruments show; null once there. (The landers: their places from
   *  lunar.ts; a crew's ship to Mars: shipInside. Another kind of flight brings its own, and its own feed,
   *  cockpitfeed.ts.) */
  private craftInside(key: string): Inside | null {
    const ms = this.host.flights?.();
    const m = ms?.list.find((x) => x.id === key);
    // (a lander's, none on the way home: its instruments know the flight out; and a crew's ship to Mars)
    if (m?.kind === 'marscrew' && m.marsUp) return null; // (nor for a crew home from Mars)
    if (m?.kind === 'marscrew') return this.shipInside(m, Date.now() + ms!.offset, ms!.offset);
    if (!m || m.kind !== 'lander' || m.home || m.hop) return null;
    const serverNow = Date.now() + ms!.offset;
    const f = missionFlight(m, serverNow);
    if (f.phase === 'landed') return null;
    const fl = this.landerGeometry(m, serverNow, ms!.offset);
    if (!fl) return null;
    // (its small map: the flight flat in its own plane)
    const flat = (p: readonly number[]): { x: number; y: number } => lunarFlat(fl.plan, p);
    const coast = lunarCoastPath(fl.plan, serverNow, fl.moonNow);
    const path = [...coast.flown, ...coast.ahead].map(flat);
    const feed = lunarFeed(m, serverNow, fl.h, f.kmS, flat(fl.here), flat(fl.moonNow), path);
    const bodies = new Map<BodyId, number[]>();
    for (const id of feed.bodies) {
      const b = this.sys.get(id);
      if (b) bodies.set(id, b.pos);
    }
    // ahead: the way it goes a moment on, round the Moon as the Moon (not with the Moon's own way round the Earth, a
    // good part of its speed there, which would point the nose at the ground)
    return { m, pos: fl.W(fl.here), ahead: fl.W(fl.next(0.01)), pole: lunarPole(fl.plan, fl.h), bodies, feed };
  }

  /** A crew's ship to a planet seen from inside (craftInside): where craftPlace has it, ahead the way it goes by the
   *  world it is by (round the sun on its cruise), its instruments from shipFeed. */
  private shipInside(m: FlightInfo, serverNow: number, offset: number): Inside | null {
    if (!toPlanet(m) || serverNow < m.launchAt) return null;
    const here = this.craftPlace(m, serverNow, offset),
      then = this.craftPlace(m, serverNow + 1000, offset);
    const centre = (b: 'earth' | MissionPlanet | null): number[] | undefined => (b ? this.sys.get(b)?.pos : [0, 0, 0]);
    const c0 = here && centre(here.body),
      earth = this.sys.get('earth')?.pos,
      planetId = planetOf(m.kind),
      planet = this.sys.get(planetId)?.pos;
    if (!here || !c0 || !earth || !planet) return null;
    const pos = add(c0, here.p);
    const c1 = then && centre(then.body);
    let way = then && c1 ? (then.body === here.body ? sub(then.p, here.p) : sub(add(c1, then.p), pos)) : [0, 0, 0];
    if (len(way) < 1e-9) way = cross(this.earthPole(), here.p);
    const tr = this.planetTransferOf(m, offset),
      t0 = tr.t0,
      t1 = tr.t1,
      clock = (t: number): number => sunAt(t - offset);
    const entry = this.marsEntryOf(m, serverNow);
    let pole = entry ? entry.path.pole : cross(here.p, way);
    pole = len(pole) > 1e-9 ? unitVec(pole) : this.earthPole();
    // its speed: on the climb by how far it goes; round the sun as a transfer orbit has it (vis-viva); round the
    // planet, its orbit's; on its way down, slowing in the air, to nothing at touchdown
    let kmS: number, from: BodyId, burning: boolean;
    const land = m.marsLand;
    if (serverNow < t0) {
      kmS = len(way) / 1000;
      from = 'earth';
      burning = orbitAt(m, this.orbitPlanOf(m, offset), serverNow).burning;
    } else if (serverNow < t1) {
      const a = (len(earthAt(clock(t0))) + len(planetAt(planetId, clock(t1)))) / 2;
      kmS = Math.sqrt(SUN_MU * Math.max(0, 2 / len(pos) - 1 / a));
      from = 'sun';
      burning = venusCraftBurn(serverNow, t0, t1).firing;
    } else {
      from = planetId;
      const orbit = Math.sqrt(PLANET_ORBIT[m.kind].mu / PLANET_ORBIT[m.kind].orbitKm);
      if (!entry || !land) {
        kmS = orbit;
        burning = false;
      } else {
        const t = entry.t,
          { fire, slow, chute } = MARS_ENTRY,
          k = (a: number, b: number): number => Math.max(0, Math.min(1, (t - a) / (b - a)));
        kmS =
          t < fire
            ? orbit + 0.9 * k(MARS_ENTRY.turned, fire)
            : t < slow
              ? orbit + 0.9 - (orbit + 0.4) * k(fire, slow)
              : t < MARS_ENTRY_MS
                ? 0.5 - 0.42 * k(slow, MARS_ENTRY_MS)
                : 0.08 * (1 - Math.max(0, Math.min(1, (serverNow - land.at) / Math.max(1, land.down - land.at))));
        // (the cruise stage's thrusters, then the landing engines at the end)
        burning = marsEntryFiring(t) || (t > chute && serverNow < land.down && serverNow > land.down - 0.6 * (land.down - land.at));
      }
    }
    // its small screen: the sun's plane, turned so that the way across bows upwards (worked out once per flight)
    const key = `${m.id}:${t0}:${t1}`;
    if (this.shipScope?.key !== key) {
      const n = unitVec(cross(earthAt(clock(t0)), earthAt(clock(t0) + 86_400_000))),
        flat = (p: readonly number[]): number[] => add(p, n, -dot(p, n));
      let e2 = add(unitVec(flat(earthAt(clock(t0)))), unitVec(flat(planetAt(planetId, clock(t1)))));
      if (len(e2) < 1e-6) e2 = cross(n, unitVec(flat(earthAt(clock(t0)))));
      e2 = unitVec(e2);
      this.shipScope = { key, e1: unitVec(cross(e2, n)), e2, path: [], pathAt: -Infinity };
    }
    const sc = this.shipScope;
    const onScope = (p: readonly number[]): { x: number; y: number } => ({ x: dot(p, sc.e1), y: dot(p, sc.e2) });
    // (the way across: thinned out, and looked at again now and then)
    if (performance.now() - sc.pathAt > 1000) {
      const v = cruiseView(tr, Math.max(serverNow, t0 + 1), earth, clock);
      const all = [...v.flown, ...v.ahead],
        step = Math.max(1, Math.floor(all.length / 160));
      sc.path = all.filter((_, i) => i % step === 0).map(onScope);
      sc.pathAt = performance.now();
    }
    const round = here.body === planetId ? { x: dot(here.p, tr.a), y: dot(here.p, tr.b) } : null;
    if (round) {
      const k = len(here.p) / Math.max(1e-9, Math.hypot(round.x, round.y));
      round.x *= k;
      round.y *= k;
    }
    const feed = shipFeed(m, serverNow, {
      ...{ t0, t1, kmS, from, burning, path: sc.path, round },
      ...{ earth: onScope(earth), planet: onScope(planet), craft: onScope(serverNow < t0 ? earth : pos) },
    });
    const bodies = new Map<BodyId, number[]>();
    for (const id of feed.bodies) {
      const b = this.sys.get(id);
      if (b) bodies.set(id, b.pos);
    }
    return { m, pos, ahead: add(pos, unitVec(way), 1000), pole, bodies, feed };
  }
  /** shipInside's small screen for the flight in `key`: its axes in the sun's plane, and the way across on it */
  private shipScope: { key: string; e1: number[]; e2: number[]; path: { x: number; y: number }[]; pathAt: number } | null = null;

  /** The camera inside the craft: at it (kept just off the ground at liftoff and touchdown), looking ahead or at a
   *  world, turned as dragged. Ahead, near a world, its horizon is level; out on a long coast, with no horizon, up is
   *  the orbit's pole. */
  private cockpitCam(key: string): Cam | null {
    const l = this.craftInside(key);
    if (!l) return null;
    let pos = l.pos;
    // (the nearest world that matters, above its ground)
    let near: number[] | null = null,
      nearAlt = Infinity;
    for (const [id, c] of l.bodies) {
      const R = BODY[id].r,
        r = sub(pos, c);
      if (len(r) < R * 1.002) pos = add(c, unitVec(r), R * 1.002);
      if (len(sub(pos, c)) - R < nearAlt) [near, nearAlt] = [c, len(sub(pos, c)) - R];
    }
    const pole = l.pole;
    let base: number[], up: number[];
    const at = this.look === 'ahead' ? null : (l.bodies.get(this.look) ?? this.sys.get(this.look)?.pos);
    if (!at) {
      base = unitVec(sub(l.ahead, l.pos));
      up = pole;
      if (near) {
        const radial = unitVec(sub(pos, near));
        const w = Math.max(0, Math.min(1, (len(cross(base, radial)) - 0.25) / 0.5));
        up = unitVec(
          add(
            pole.map((v) => v * (1 - w)),
            radial,
            w,
          ),
        );
        // (near a world, the nose a little down: more of it in the window, the horizon above the panel)
        const r = unitVec(cross(base, up));
        base = turn(base, r, -0.22 * w);
        up = turn(up, r, -0.22 * w);
      }
    } else {
      base = unitVec(sub(at, pos));
      up = pole;
    }
    let right = cross(base, up);
    if (len(right) < 1e-6) right = cross(base, [0, 0, 1]);
    right = unitVec(right);
    const yawed = turn(base, up, this.lookYaw),
      right2 = turn(right, up, this.lookYaw);
    let lookDir = turn(yawed, right2, this.lookPitch),
      up2 = turn(up, right2, this.lookPitch);
    // the sight is in the middle of the window, not of the screen (the panel below): the view turned so that what it looks
    // at is under the sight
    const { w, h } = this.host.cssSize(),
      f = this.focal(h);
    const sight = this.cockpit.sightAt(w, h, ['ahead', ...l.feed.bodies], l.feed.style);
    const right3 = unitVec(cross(lookDir, up2));
    const down = Math.atan((h / 2 - sight.y) / f),
      across = Math.atan((sight.x - w / 2) / f);
    lookDir = turn(lookDir, right3, -down);
    up2 = turn(up2, right3, -down);
    lookDir = turn(lookDir, up2, across);
    return { target: add(pos, lookDir, 1), k: lookDir.map((v) => -v), up: up2, dist: 1 };
  }

  /** Into the craft followed: the camera glides in, the panel comes up. */
  private enterCockpit(): void {
    if (this.focus.kind !== 'flight' || this.inCockpit) return;
    const l = this.craftInside(this.focus.key);
    if (!l) return;
    if (this.camNow) this.fly = { from: { ...this.camNow }, at: performance.now() };
    this.inCockpit = true;
    this.zoomOut = 0;
    this.look = 'ahead';
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.distTo = null;
    this.invalidate();
  }
  /** Back out, following it from behind. */
  private leaveCockpit(): void {
    if (!this.inCockpit) return;
    if (this.camNow) this.fly = { from: { ...this.camNow }, at: performance.now() };
    this.inCockpit = false;
    this.invalidate();
  }
  /** A button on the panel pressed. */
  private pressCockpit(b: CockpitButton): void {
    if (b === 'exit') return this.leaveCockpit();
    if (this.camNow) this.fly = { from: { ...this.camNow }, at: performance.now() };
    this.look = b.look;
    this.lookYaw = 0;
    this.lookPitch = 0;
    this.invalidate();
  }

  /** The panel, this frame: the mission's feed, and how far above the worlds that matter. */
  private drawCockpit(w: number, h: number): void {
    const key = this.focus.kind === 'flight' ? this.focus.key : null;
    const l = key && this.craftInside(key);
    if (!l) {
      this.inCockpit = false;
      return;
    }
    const { feed } = l;
    if (!this.cockpit.isShown) this.cockpit.show();
    this.cockpit.draw(
      {
        ...feed,
        ranges: [...l.bodies].map(([id, c]) => ({ name: BODY[id].name, km: Math.max(0, len(sub(l.pos, c)) - BODY[id].r) })),
        // (the ship's: a signal's time to the Earth)
        delayS: feed.style === 'ship' && l.bodies.has('earth') ? len(sub(l.pos, l.bodies.get('earth')!)) / LIGHT_KM_S : undefined,
        looks: ['ahead', ...feed.bodies],
        // (dragged off where the button points: none lit)
        look: Math.hypot(this.lookYaw, this.lookPitch) > 0.01 ? null : this.look,
      },
      w,
      h,
    );
  }

  /**
   * Every flight (missions.ts FlightInfo), where it really is, each as its mission flies: the landers (drawLander),
   * what goes round the Earth (drawOrbiter), what flies to Mars or Venus (drawPlanetFlight). Any of
   * them clicks for its card, and a double-click follows it (flightHits), and grows as the camera comes closer. The
   * landers show to everyone, with no name beside them; the rest, as the rest of space, through an observatory, each
   * named while the mouse is on it (nameIfHovered). Then the capsules floating at sea.
   */
  private drawFlights(g: CanvasRenderingContext2D, dpr: number): void {
    this.flightHits = [];
    const fs = this.host.flights?.();
    if (!fs) return;
    const offset = fs.offset,
      serverNow = Date.now() + offset;
    const earth = this.sys.get('earth');
    const locked = !!this.host.spaceLocked?.(false);
    // far out (the Earth and the Moon a few px apart) the landers are lost in the dots: left out, by how far out we
    // are, not by what is on the screen (turning the view never hides them; out by another planet, no arrows pointing
    // home), the one we follow too; the rest, while they can be told from the world they are by (apart)
    const toEarth = earth ? len(sub(earth.pos, this.cam.pos)) : Infinity;
    const landersFar = (MOON_DIST_KM * this.cam.f) / toEarth < 40,
      earthSmall = (EARTH_KM * this.cam.f) / toEarth < 25;
    g.save();
    g.font = `${Math.round(11 * dpr)}px ui-sans-serif, system-ui, sans-serif`;
    g.textBaseline = 'middle';
    const rockOffset = this.host.asteroid?.().offset ?? offset; // (the one clock for a rocket and its asteroid: they close in fast)
    for (const f of fs.list) {
      let hit: Hit | null = null;
      if (f.kind === 'lander') {
        if (!landersFar && missionFlight(f, serverNow).phase !== 'landed') hit = this.drawLander(g, dpr, f, serverNow, offset);
      } else if (!locked) {
        if (f.drop) hit = this.drawDrop(g, dpr, f, serverNow, offset);
        else if (homeFromMars(f)) hit = this.drawMarsHome(g, dpr, f, serverNow, offset);
        else if (toPlanet(f) && serverNow >= cruiseStart(f)) hit = this.drawPlanetFlight(g, dpr, f, serverNow, offset);
        else if (f.kind === 'asteroid') hit = this.drawOrbiter(g, dpr, f, Date.now() + rockOffset, rockOffset);
        else hit = this.drawOrbiter(g, dpr, f, serverNow, offset);
      }
      if (hit) this.flightHits.push({ ...hit, key: f.id, f });
    }
    if (!locked && earth && !earthSmall) for (const b of fs.bursts ?? []) this.drawLost(g, dpr, b, serverNow, earth.pos);
    if (!locked && earth && !earthSmall) this.drawSplashdowns(g, dpr, earth.pos, toEarth, fs.splashdowns ?? [], serverNow);
    g.restore();
    if (this.picked?.kind === 'flight') this.fillCard();
  }

  /** A rocket lost on its climb (burst.ts): where it was then. */
  private drawLost(g: CanvasRenderingContext2D, dpr: number, b: BurstInfo, serverNow: number, earth: readonly number[]): void {
    const l = serverNow < b.at + BURST_MS ? this.flightNow(b.f.id) : null,
      lp = l && this.place(l.pos);
    if (!l || !lp) return;
    const on = this.place(add(l.pos, cross(l.pole, unitVec(sub(l.pos, earth))), NOSE_KM), false),
      angle = on ? Math.atan2(lp.y - on.y, on.x - lp.x) : 0;
    const k = this.focus.kind === 'flight' && this.focus.key === b.f.id ? this.followedSize() : 2;
    if (drawBurst(g, b.f.id, lp.x * dpr, lp.y * dpr, (k / 2) * dpr, serverNow - b.at, angle, dot(sub(l.pos, earth), earth) > 0)) this.invalidate();
  }

  /**
   * A lander on its way to the Moon or home (lunar.ts), where it really is: the spaceport's rocket (lander-flight.png,
   * turned to its heading on the screen, shorter as it flies towards or away from us, its engine lit in the burns; home,
   * the command and service module) on its dashed path (the parking orbit, the long ellipse out to where the Moon will
   * be, the orbit round the Moon), what is flown fainter. One out of sight gets an arrow on the screen's edge instead.
   */
  private drawLander(g: CanvasRenderingContext2D, dpr: number, m: FlightInfo, serverNow: number, offset: number): Hit | null {
    const key = m.id;
    const place = (p: readonly number[]) => this.place(p);
    const earth = this.sys.get('earth');
    // (the one we sit in: its path ahead shows, not itself)
    const inside = this.inCockpit && this.focus.kind === 'flight' && this.focus.key === key;
    if (m.hop) return this.drawHop(g, dpr, m, serverNow, offset);
    const fl = this.landerGeometry(m, serverNow, offset);
    if (!fl) return null;
    const { plan, h, W, here, moonNow } = fl;
    // home, the last of the way: down through the air to the sea (orbits.ts entryAt), as crew from Earth orbit
    const entry = lunarEntry(plan, h);
    if (entry && earth) return inside ? null : this.drawDescent(g, dpr, key, earth.pos, entry.from, entry.to, entry.s, null, false);
    // the path (flightplan.ts): faint where it has been, brighter ahead. Out: the parking orbit, the coast, the
    // orbit round the Moon, in turn; home (in a cooler colour): the orbit round the Moon, then the coast back to the
    // Earth (no parking orbit: straight into the air)
    const FAINT = m.home ? 'rgba(150,200,255,0.22)' : 'rgba(255,200,120,0.22)',
      BRIGHT = m.home ? 'rgba(150,200,255,0.7)' : 'rgba(255,200,120,0.65)';
    const hx = m.home ? FLIGHT_H.land - h : h;
    const coast = lunarCoastPath(plan, serverNow, moonNow);
    const orbiting = hx >= FLIGHT_H.loi;
    if (!m.home) this.dashed(g, dpr, place, parkingRing(plan, 96).map(W), hx < FLIGHT_H.tli ? BRIGHT : FAINT);
    this.dashed(g, dpr, place, coast.flown.map(W), FAINT);
    this.dashed(g, dpr, place, coast.ahead.map(W), BRIGHT);
    this.dashed(g, dpr, place, lunarOrbitRing(plan, moonNow, 64).map(W), orbiting ? BRIGHT : FAINT);
    if (inside) return null;
    const at = W(here);
    const lp = this.place(at);
    const tint = m.home ? '#cfe6ff' : '#ffe2a8';
    if (!lp) {
      return this.arrowTo(g, dpr, at, tint);
    }
    // twice its pixels; followed, it grows as the camera comes closer (whole pixels, to stay crisp)
    const following = this.focus.kind === 'flight' && this.focus.key === key;
    const k = following ? this.followedSize() : 2;
    // (by the Moon's flat map, between the two: the lander alone, as it is there)
    const alone = this.landerImg;
    if (following && this.ground && this.low > 0.3 && this.craftHere === 'lander' && alone.complete && alone.naturalWidth) {
      drawLanderFar(g, alone, lp.x * dpr, lp.y * dpr, dpr, 1, performance.now());
      this.solid(lp.x * dpr, lp.y * dpr, lp.x * dpr, lp.y * dpr, 14 * dpr, key);
      return { x: lp.x, y: lp.y, r: 14, at };
    }
    // (home: what is left of the stack, the command and service module; out: the whole rocket)
    const sheet = m.home ? this.homewardSheet : this.rocketSheet;
    const climbs = !m.home && h < FLIGHT_BURN_H.ascent;
    const ahead = climbs ? add(here, climbNose(here, sub(fl.next(0.0005), here), this.earthPole()), NOSE_KM) : fl.next(0.02);
    this.drawRocket(
      g,
      dpr,
      at,
      W(ahead),
      engineBurning(m.home ? FLIGHT_H.land - h : h) && serverNow >= m.launchAt, // (not lit while it counts down on the pad)
      k,
      tint,
      key,
      sheet,
      climbs ? climbSmoke(serverNow - m.launchAt, missionTimeAt(m, FLIGHT_BURN_H.ascent) - m.launchAt) : undefined,
    );
    return { x: lp.x, y: lp.y, r: 6 * k, at };
  }

  /** A lander hopping from its base on the Moon to another: the lander alone, on its dashed arc. */
  private drawHop(g: CanvasRenderingContext2D, dpr: number, m: FlightInfo, serverNow: number, offset: number): Hit | null {
    const hop = this.hopNow(m, serverNow, offset);
    if (!hop) return null;
    const N = 48,
      arc = (from: number, to: number): number[][] => Array.from({ length: N + 1 }, (_, i) => hop.at(from + ((to - from) * i) / N));
    const place = (p: readonly number[]) => this.place(p);
    this.dashed(g, dpr, place, arc(0, hop.s), 'rgba(255,200,120,0.22)');
    this.dashed(g, dpr, place, arc(hop.s, 1), 'rgba(255,200,120,0.65)');
    const at = hop.at(hop.s),
      lp = this.place(at);
    if (!lp) return this.arrowTo(g, dpr, at, '#ffe2a8');
    const img = this.landerImg;
    if (img.complete && img.naturalWidth) drawLanderFar(g, img, lp.x * dpr, lp.y * dpr, dpr, 1, performance.now());
    this.solid(lp.x * dpr, lp.y * dpr, lp.x * dpr, lp.y * dpr, 14 * dpr, m.id);
    return { x: lp.x, y: lp.y, r: 14, at };
  }

  /** A lander out of sight at `at`: an arrow on the screen's edge, pointing the way to it (it clicks like the lander: its
   *  card, and a double-click to follow it). */
  private arrowTo(g: CanvasRenderingContext2D, dpr: number, at: number[], tint: string): Hit | null {
    const e = this.edge(at);
    if (!e) return null;
    const ex2 = e.x * dpr,
      ey2 = e.y * dpr;
    g.fillStyle = tint;
    g.beginPath();
    g.moveTo(ex2 + Math.cos(e.angle) * 9 * dpr, ey2 + Math.sin(e.angle) * 9 * dpr);
    g.lineTo(ex2 + Math.cos(e.angle + 2.5) * 7 * dpr, ey2 + Math.sin(e.angle + 2.5) * 7 * dpr);
    g.lineTo(ex2 + Math.cos(e.angle - 2.5) * 7 * dpr, ey2 + Math.sin(e.angle - 2.5) * 7 * dpr);
    g.fill();
    return { x: e.x, y: e.y, r: 12, at };
  }

  /**
   * A craft's name on a dark box beside it, a square in `dot` (its city's colour) before it: asked for here, drawn
   * once every craft of the frame is in (placeNames). Beside its sprite (solid, by `key`; else `off` device px right
   * of (x, y)), or at `o.at` (the left of the box and its middle) for one fixed there. `o.dist` (km from the camera)
   * puts the nearer first.
   */
  private nameBeside(
    g: CanvasRenderingContext2D,
    dpr: number,
    key: string,
    x: number,
    y: number,
    off: number,
    label: string,
    tint: string,
    dotColour?: string,
    o: { dist?: number; at?: { x: number; y: number } } = {},
  ): void {
    const pad = dotColour ? 10 * dpr : 0;
    this.nameAsks.push({ key, x, y, off, label, tint, dot: dotColour, w: g.measureText(label).width + 8 * dpr + pad, ...o });
    // (any craft's name shows while the mouse is on it)
    if (!this.orbiterHits.some((h) => h.key === key)) this.orbiterHits.push({ key, x: x / dpr, y: y / dpr });
  }

  /** What a craft's sprite covers on the screen this frame (device px): the line from (x1, y1) to (x2, y2), `r` either
   *  side of it. The names keep off them; `key`, its craft's own. */
  private solid(x1: number, y1: number, x2: number, y2: number, r: number, key?: string): void {
    this.solids.push({ x1, y1, x2, y2, r, key });
  }

  /**
   * The names asked for this frame (nameBeside), placed and drawn over the craft. None covers another name, a body's
   * name or another craft's sprite. Those that fit go beside their craft: to its right, else its left, above or below
   * it; one keeps its side while that stays clear, and the names shown last frame are placed first, so a name stays
   * with its craft and doesn't hop about as craft close together move. Bunched up, the nearest are named and the
   * rest go without (the mouse on one shows its name over the others); one that had none waits till it has been clear
   * a moment, or names come and go every other frame as craft pass each other.
   */
  private placeNames(g: CanvasRenderingContext2D, dpr: number): void {
    const t = performance.now();
    g.save();
    g.font = `${Math.round(11 * dpr)}px ui-sans-serif, system-ui, sans-serif`;
    g.textBaseline = 'middle';
    const H = 16 * dpr,
      gap = 3 * dpr;
    const shown = this.nameSides;
    this.nameSides = new Map();
    const clearSince = new Map<string, number>();
    const followed = this.focus.kind === 'flight' ? this.focus.key : null;
    const rank = (a: NameAsk): number => (a.key === this.hoverOrbiter ? 0 : a.key === followed ? 1 : shown.has(a.key) ? 2 : 3);
    const asks = [...this.nameAsks].sort((a, b) => rank(a) - rank(b) || (a.dist ?? Infinity) - (b.dist ?? Infinity));
    const taken: Box[] = [...this.bodyNames];
    // (a little overlap forgiven one already shown, a little room asked of a new one: so neither flickers)
    const meets = (a: Box, b: Box, m: number): boolean => a.x < b.x + b.w + m && a.x + a.w + m > b.x && Math.abs(a.y - b.y) < (a.h + b.h) / 2 + m;
    // how far a box is from a sprite's edge (0: on it)
    const apart = (b: Box, s: Solid): number => {
      const n = Math.max(1, Math.ceil(Math.hypot(s.x2 - s.x1, s.y2 - s.y1) / s.r));
      let d = Infinity;
      for (let i = 0; i <= n; i++) {
        const x = s.x1 + ((s.x2 - s.x1) * i) / n,
          y = s.y1 + ((s.y2 - s.y1) * i) / n;
        const dx = Math.max(b.x - x, 0, x - b.x - b.w),
          dy = Math.max(b.y - b.h / 2 - y, 0, y - b.y - b.h / 2);
        d = Math.min(d, Math.max(0, Math.hypot(dx, dy) - s.r));
      }
      return d;
    };
    const touches = (a: Solid, b: Solid): boolean => {
      const n = Math.max(1, Math.ceil(Math.hypot(a.x2 - a.x1, a.y2 - a.y1) / a.r));
      for (let i = 0; i <= n; i++) {
        const x = a.x1 + ((a.x2 - a.x1) * i) / n,
          y = a.y1 + ((a.y2 - a.y1) * i) / n;
        if (apart({ x, y, w: 0, h: 0 }, b) < a.r) return true;
      }
      return false;
    };
    // the sprites of the craft named so far
    const named: Solid[] = [];
    let waiting = false;
    for (const a of asks) {
      const hovered = a.key === this.hoverOrbiter;
      const was = shown.get(a.key);
      // its own sprite: by its key, or (drawn without one) the one round its point
      const own = this.solids.filter(
        (s) => s.key === a.key || (s.key === undefined && Math.hypot((s.x1 + s.x2) / 2 - a.x, (s.y1 + s.y2) / 2 - a.y) < 1.5 * dpr),
      );
      // how far it reaches each way, in the row of a name beside it or the column of one above or below it (a craft
      // drawn slanting: the name close to it, not to the corner of its box)
      const pts = own.flatMap((s) => {
        const n = Math.max(1, Math.ceil(Math.hypot(s.x2 - s.x1, s.y2 - s.y1) / s.r));
        return Array.from({ length: n + 1 }, (_, i) => ({ x: s.x1 + ((s.x2 - s.x1) * i) / n, y: s.y1 + ((s.y2 - s.y1) * i) / n, r: s.r }));
      });
      const row = pts.filter((p) => Math.abs(p.y - a.y) < H / 2 + p.r),
        col = pts.filter((p) => Math.abs(p.x - a.x) < a.w / 2 + p.r);
      const L = row.length ? Math.min(...row.map((p) => p.x - p.r)) : a.x - a.off,
        R = row.length ? Math.max(...row.map((p) => p.x + p.r)) : a.x + a.off,
        T = col.length ? Math.min(...col.map((p) => p.y - p.r)) : a.y - a.off,
        B = col.length ? Math.max(...col.map((p) => p.y + p.r)) : a.y + a.off;
      const box = (side: NameSide): Box =>
        side === 'at' && a.at
          ? { x: a.at.x, y: a.at.y, w: a.w, h: H }
          : side === 'left'
            ? { x: L - gap - a.w, y: a.y, w: a.w, h: H }
            : side === 'above'
              ? { x: a.x - a.w / 2, y: T - gap - H / 2, w: a.w, h: H }
              : side === 'below'
                ? { x: a.x - a.w / 2, y: B + gap + H / 2, w: a.w, h: H }
                : { x: R + gap, y: a.y, w: a.w, h: H };
      const sides: NameSide[] = a.at ? ['at'] : ['right', 'left', 'above', 'below'];
      if (was && sides.includes(was)) sides.unshift(...sides.splice(sides.indexOf(was), 1));
      const m = was ? -2 * dpr : 2 * dpr;
      // (one put out by the name the mouse shows is back where it was once the mouse moves off)
      const out = (): void => {
        if (was && this.hoverOrbiter) this.nameSides.set(a.key, was);
      };
      // (one on top of a craft already named: whose the name is would be a guess, so the nearer one's alone)
      if (!hovered && own.some((s) => named.some((n) => touches(s, n)))) {
        out();
        continue;
      }
      const fits = (b: Box, sprites = true): boolean =>
        b.x >= 0 &&
        b.x + b.w <= g.canvas.width &&
        b.y - b.h / 2 >= 0 &&
        b.y + b.h / 2 <= g.canvas.height &&
        !taken.some((r) => meets(b, r, m)) &&
        !(sprites && this.solids.some((s) => !own.includes(s) && apart(b, s) < m + 2 * dpr));
      // (one shown, with no side clear of the sprites, stays over them rather than go to another craft's name)
      let side = sides.find((s) => fits(box(s))) ?? (was ? sides.find((s) => fits(box(s), false)) : undefined);
      if (!side && !hovered) {
        out();
        continue;
      }
      if (side && !was && !hovered) {
        const since = this.nameClearSince.get(a.key) ?? t;
        clearSince.set(a.key, since);
        if (t - since < NAME_WAIT_MS) {
          waiting = true;
          continue;
        }
      }
      side ??= sides[0];
      const b = box(side);
      taken.push(b);
      named.push(...own);
      this.nameSides.set(a.key, side);
      g.fillStyle = 'rgba(3,4,10,0.6)';
      g.fillRect(Math.round(b.x), Math.round(b.y - 8 * dpr), Math.round(b.w), Math.round(16 * dpr));
      const pad = a.dot ? 10 * dpr : 0;
      if (a.dot) {
        g.fillStyle = a.dot;
        g.fillRect(Math.round(b.x + 4 * dpr), Math.round(b.y - 3 * dpr), Math.round(6 * dpr), Math.round(6 * dpr));
      }
      g.fillStyle = a.tint;
      g.fillText(a.label, Math.round(b.x + 4 * dpr + pad), Math.round(b.y));
    }
    g.restore();
    this.nameClearSince = clearSince;
    if (waiting) this.invalidate();
  }

  /** The spaceport's rocket (lander-flight.png; or another craft's `sheet`, laid out alike) at `at` (km from the sun),
   *  its nose towards `ahead`, shorter as it flies towards or away from us, its engine lit or not, at `k` times its
   *  pixels; `smoke`: its trail, so long after ignition and so thin (rockets.ts drawTail). False when it is out of sight. */
  private drawRocket(
    g: CanvasRenderingContext2D,
    dpr: number,
    at: readonly number[],
    ahead: readonly number[],
    burning: boolean,
    k: number,
    tint: string,
    key?: string,
    sheet: FlightSheet = this.rocketSheet,
    smoke?: { t: number; thin: number },
  ): boolean {
    const lp = this.place(at);
    if (!lp) return false;
    let { angle, side } = this.headingOf(at, ahead, lp);
    // (up from the flat map: turning from the way it is drawn there)
    if (
      this.ground &&
      !this.ground.down &&
      this.craftHere === 'rocket' &&
      sheet !== this.homewardSheet &&
      this.focus.kind === 'flight' &&
      this.focus.key === key
    ) {
      const by = Math.PI / 4 - angle;
      angle += Math.atan2(Math.sin(by), Math.cos(by)) * this.low;
      side += (1 - side) * this.low;
    }
    const row = (burning ? LANDER_LENGTHS : 0) + (side > 0.85 ? 0 : side > 0.55 ? 1 : 2);
    const col = ((Math.round((angle / (2 * Math.PI)) * LANDER_HEADINGS) % LANDER_HEADINGS) + LANDER_HEADINGS) % LANDER_HEADINGS;
    const x = lp.x * dpr,
      y = lp.y * dpr;
    // (what it covers, for the names: the nose and the tail, its flame too, on the line it points along)
    const f = sheet.lengths[row % LANDER_LENGTHS] * k * dpr,
      cx = Math.cos(angle),
      cy = -Math.sin(angle),
      tail = burning ? sheet.flame : sheet.tail;
    this.solid(x + cx * sheet.nose * f, y + cy * sheet.nose * f, x - cx * tail * f, y - cy * tail * f, sheet.half * k * dpr, key);
    if (smoke && smoke.thin < 1) {
      const earth = this.sys.get('earth')!.pos;
      drawTail(g, x, y, angle, (k / 2) * dpr, smoke.t, dot(sub(at, earth), earth) > 0, smoke.thin, sheet.lengths[row % LANDER_LENGTHS], sheet.trail);
    }
    const img = sheet.img;
    if (img.complete && img.naturalWidth) {
      const cell = sheet.cell,
        s = cell * k * dpr;
      g.imageSmoothingEnabled = false;
      // (in the Earth's night as the ground under it, its flame bright)
      drawShaded(g, img, burnTwin(cell), this.craftShade(at), col * cell, row * cell, cell, cell, Math.round(x - s / 2), Math.round(y - s / 2), s, s);
    } else {
      g.fillStyle = tint;
      g.beginPath();
      g.arc(x, y, 3 * dpr, 0, Math.PI * 2);
      g.fill();
    }
    return true;
  }

  /** The night's shade (its alpha, night.ts) on a craft at `at` (km from the sun), as the Earth's night side has it
   *  under it (spacegl.ts): by the sun's height over its horizon, which dips the higher it is (up there the sun sets
   *  later). Far out, only in the Earth's shadow. */
  private craftShade(at: readonly number[]): number {
    const earth = this.sys.get('earth'),
      sun = this.sys.get('sun');
    if (!earth || !sun) return 0;
    const rel = sub(at, earth.pos),
      r = len(rel),
      R = earth.def.r;
    if (r <= 0) return 0;
    const elev = Math.asin(Math.max(-1, Math.min(1, dot(rel, unitVec(sub(sun.pos, at))) / r))),
      dip = r > R ? Math.acos(R / r) : 0;
    return nightShade(nightLevel(((elev + dip) * 180) / Math.PI));
  }

  /** The way a craft at `at` (`lp` on the screen) points, towards `ahead`: its angle there (radians, counter-clockwise from
   *  the right), and how much of its length shows (0..1). */
  private headingOf(at: readonly number[], ahead: readonly number[], lp: { x: number; y: number }): { angle: number; side: number } {
    const c = this.cam,
      dv = sub(ahead, at);
    const v = unitVec([dot(dv, c.right), dot(dv, c.up), dot(dv, c.back)]);
    const np = this.place(ahead, false);
    return {
      angle: np && Math.hypot(np.x - lp.x, np.y - lp.y) > 0.05 ? Math.atan2(-(np.y - lp.y), np.x - lp.x) : Math.atan2(v[1], v[0]),
      side: Math.hypot(v[0], v[1]),
    };
  }

  /** In orbit, `t` ms on (STAGES_MS in all): the rocket's stages fall behind and its nose opens in two (mission `kind`'s
   *  own rocket's: MARS_STAGES), in the rocket's own place and size at first (`k` CSS px to one of its px). Drawn behind
   *  the craft it carried; how far from its place that is (device px): in the nose at first; `carried`: drawn here, still
   *  packed (the caller draws it from then on). */
  private dropStages(
    g: CanvasRenderingContext2D,
    dpr: number,
    at: readonly number[],
    ahead: readonly number[],
    key: string,
    t: number,
    k: number,
    kind?: MissionKind,
  ): { x: number; y: number; carried?: boolean } {
    const own = kind ? MARS_STAGES[kind] : undefined,
      set: StageSet = own ?? { cell: STAGES_CELL, parts: STAGES, nose: STAGES[1].along },
      img = own ? this.stageImg(own.image) : this.stagesImg,
      lengths = own ? MARS_LENGTHS : this.rocketSheet.lengths;
    const lp = t >= 0 && t < STAGES_MS ? this.place(at) : null;
    if (!lp || !img.complete || !img.naturalWidth) return { x: 0, y: 0 };
    this.invalidate();
    const { angle, side } = this.headingOf(at, ahead, lp),
      row = side > 0.85 ? 0 : side > 0.55 ? 1 : 2,
      px = k * dpr,
      long = lengths[row];
    const spot = (along: number, across: number): { x: number; y: number } => ({
      x: (Math.cos(angle) * along * long + Math.sin(angle) * across) * px,
      y: (-Math.sin(angle) * along * long + Math.cos(angle) * across) * px,
    });
    const x = lp.x * dpr,
      y = lp.y * dpr,
      C = set.cell,
      cell = C * px;
    const e = Math.min(1, t / CARRY_MS),
      nose = set.nose * (1 - e * e * (3 - 2 * e)),
      carried = set.carried !== undefined && t < CARRY_MS;
    // (under the night's shade where it is, as the Earth below: no flame in these cells)
    const shade = this.craftShade(at);
    const draw = (n: number, along: number, across: number, spin: number): void => {
      const o = spot(along, across);
      const col = Math.round(((angle + spin) / (2 * Math.PI)) * LANDER_HEADINGS);
      const c = ((col % LANDER_HEADINGS) + LANDER_HEADINGS) % LANDER_HEADINGS;
      drawShaded(g, img, unlit, shade, c * C, (n * LANDER_LENGTHS + row) * C, C, C, Math.round(x + o.x - cell / 2), Math.round(y + o.y - cell / 2), cell, cell);
      this.solid(x + o.x, y + o.y, x + o.x, y + o.y, 4 * px, key);
    };
    g.imageSmoothingEnabled = false;
    g.globalAlpha = Math.min(1, (STAGES_MS - t) / 1200);
    set.parts.forEach((p, n) => {
      const s = (t - (p.after ?? 0)) / 1000;
      if (n === set.carried || s < 0) return;
      draw(n, p.along + p.back * s, p.across + p.out * s, p.spin * s);
    });
    g.globalAlpha = 1;
    if (carried) draw(set.carried!, nose, 0, 0);
    return { ...spot(nose, 0), carried };
  }
  private readonly stagesImg = Object.assign(new Image(), { src: versioned('/assets/rocket-stages.png') });
  private readonly stageImgs = new Map<string, HTMLImageElement>();
  private stageImg(src: string): HTMLImageElement {
    let img = this.stageImgs.get(src);
    if (!img) this.stageImgs.set(src, (img = Object.assign(new Image(), { src: versioned(src) })));
    return img;
  }

  /**
   * A probe, satellite or crew in Earth orbit (missions.ts, orbits.ts), a flight to a planet climbing to its parking
   * orbit, or the solar watch probe out to its place: on its way up, the spaceport's rocket as the landers' (its engine
   * lit in the burns) on its dashed path from the city's spaceport into its orbit; then the payload (THERE_LOOK), as it
   * flies; crew on their way down, the capsule in the fire of re-entry and then under its parachutes, down to the sea.
   * Left out while it can't be told from the Earth (apart).
   */
  private drawOrbiter(g: CanvasRenderingContext2D, dpr: number, f: FlightInfo, serverNow: number, offset: number): Hit | null {
    const earth = this.sys.get('earth');
    if (!earth) return null;
    const stage = flightStage(f, serverNow);
    if (stage === 'over' || (stage === 'home' && f.leaveAt === null)) return null;
    const plan = this.orbitPlanOf(f, offset);
    if (f.kind === 'asteroid') {
      this.toRock.set(f.id, { f, plan });
      if (stage !== 'up') return null; // (drawRockEnds)
    }
    const st = orbitAt(f, plan, serverNow);
    if (!this.apart(earth, len(st.pos))) return null;
    if (stage !== 'there') this.invalidate(); // (moving fast: every frame)
    const W = (p: readonly number[]): number[] => add(earth.pos, p);
    const place = (p: readonly number[]) => this.place(p);
    const key = f.id;
    if (stage === 'home') {
      const down = descentOf(f, plan);
      if (!down || f.endAt === null) return null;
      return this.drawDescent(g, dpr, key, earth.pos, down.from, down.to, (serverNow - f.leaveAt!) / (f.endAt - f.leaveAt!), f);
    }
    const at = W(st.pos);
    if (stage === 'up') {
      // the way up: flown fainter, ahead brighter, and the orbit it is going to
      const times = this.climbTimes(f);
      const before = times.filter((t) => t < serverNow),
        after = times.filter((t) => t > serverNow);
      const pts = (ts: number[]): number[][] => ts.map((t) => W(orbitAt(f, plan, t).pos));
      this.dashed(g, dpr, place, orbitRing(f, plan, 96).map(W), 'rgba(255,200,120,0.16)');
      this.dashed(g, dpr, place, [...pts(before), at], 'rgba(255,200,120,0.22)');
      this.dashed(g, dpr, place, [at, ...pts(after)], 'rgba(255,200,120,0.65)');
    }
    if (this.inCockpit && this.focus.kind === 'flight' && this.focus.key === key) return null; // (the one we sit in)
    const k = this.focus.kind === 'flight' && this.focus.key === key ? this.followedSize() : 2;
    if (serverNow < climbEnd(f)) {
      const nose = add(st.pos, climbNose(st.pos, sub(orbitAt(f, plan, serverNow + 100).pos, st.pos), this.earthPole()), NOSE_KM);
      const sheet = this.sheetOf(f.kind);
      if (!this.drawRocket(g, dpr, at, W(nose), st.burning, k, '#ffe2a8', key, sheet, climbSmoke(serverNow - f.launchAt, climbEnd(f) - f.launchAt)))
        return null;
      const lp = this.place(at)!;
      this.nameIfHovered(g, dpr, f, lp.x * dpr, lp.y * dpr, sheet.nose * 0.75 * k * dpr, lp.dist);
      return { x: lp.x, y: lp.y, r: 6 * k, at };
    }
    if (f.kind === 'asteroid') return this.drawToRock(g, dpr, f, plan, serverNow, st, k, earth.pos);
    // there, round and round, or still on its way out to there: what the rocket carried
    const lp = this.place(at);
    if (!lp) return null;
    const ahead = W(orbitAt(f, plan, serverNow + (stage === 'up' ? Math.max(50, (f.arriveAt - f.launchAt) * 0.004) : 20_000)).pos);
    const from = this.dropStages(g, dpr, at, ahead, key, serverNow - climbEnd(f), k);
    const x = lp.x * dpr + from.x,
      y = lp.y * dpr + from.y;
    const look = THERE_LOOK;
    const px = Math.round(k * dpr);
    let off = 6 * dpr;
    if (look === 'rocket') {
      this.drawRocket(g, dpr, at, ahead, false, k, '#ffe2a8', key);
      off = LANDER_CELL * 0.42 * k * dpr;
    } else if (look === 'payload') {
      const pic = f.kind === 'probe' ? PROBE : f.kind === 'crewed' ? SPACECRAFT : SATELLITE;
      if (pic !== SATELLITE || !this.drawSatellite(g, at, ahead, earth.pos, x, y, px))
        drawPixels(g, pic, x, y, px, f.kind === 'crewed' ? this.screenAngle(at, ahead) : 0);
      off = 9 * px;
      this.solid(x, y, x, y, 7 * px, key);
    } else {
      g.fillStyle = 'rgba(3,4,10,0.8)';
      g.beginPath();
      g.arc(x, y, 3.5 * dpr, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = f.color;
      g.beginPath();
      g.arc(x, y, 2.2 * dpr, 0, Math.PI * 2);
      g.fill();
    }
    this.nameIfHovered(g, dpr, f, x, y, off, lp.dist);
    return { x: lp.x, y: lp.y, r: 4 * k, at };
  }
  /** A rocket on its way to an asteroid: the whole of it, all the way. It is drawn with its nose where it is, not its middle,
   *  the nearer it gets, and on the ground of the rock as that is drawn (far off, bigger than it is), so that the two
   *  touch on the screen as they do in space. */
  private drawToRock(
    g: CanvasRenderingContext2D,
    dpr: number,
    f: FlightInfo,
    plan: OrbitPlan,
    now: number,
    st: { pos: number[]; burning: boolean },
    k: number,
    earth: readonly number[],
  ): Hit | null {
    const a = this.rockOf(f),
      b = a && this.sys.get(rockId(a)),
      way = lastWay(f, plan),
      sheet = this.sheetOf(f.kind);
    let at = add(earth, st.pos);
    const share = (now - climbEnd(f)) / Math.max(1, f.arriveAt - climbEnd(f));
    if (b && itHits(f, a)) {
      const km = (sheet.nose * k * len(sub(at, this.cam.pos))) / this.cam.f,
        more =
          this.rockEdge(b, way) -
          rockGround(
            way.map((v) => -v),
            sunNow(),
          );
      at = add(at, way, -(km + more) * Math.max(0, share) ** 3);
    }
    const next = add(earth, orbitAt(f, plan, now + Math.max(50, (f.arriveAt - f.launchAt) * 0.004)).pos),
      ahead = share > 0.9 ? add(at, way, NOSE_KM) : next;
    const lp = this.place(at);
    if (!lp || !this.drawRocket(g, dpr, at, ahead, st.burning, k, '#ffe2a8', f.id, sheet)) return null;
    this.nameIfHovered(g, dpr, f, lp.x * dpr, lp.y * dpr, LANDER_CELL * 0.42 * k * dpr, lp.dist);
    return { x: lp.x, y: lp.y, r: 6 * k, at };
  }

  /** Can a craft `km` from the middle of world `b` be told from it: the world big enough on the screen (25 px
   *  radius), or the craft far enough out from it (40 px)? By how far out we are, not by what is on the screen:
   *  turning the view never hides it. */
  private apart(b: { pos: readonly number[]; def: { r: number } }, km: number): boolean {
    const s = this.cam.f / len(sub(b.pos, this.cam.pos));
    return b.def.r * s >= 25 || km * s >= 40;
  }
  /** Flight `f`'s name (and city colour) beside it, drawn at (x, y) (device px), while the mouse is on it: the sky
   *  stays quiet. Every craft but the landers the same way. */
  private nameIfHovered(g: CanvasRenderingContext2D, dpr: number, f: FlightInfo, x: number, y: number, off: number, dist?: number): void {
    this.orbiterHits.push({ key: f.id, x: x / dpr, y: y / dpr });
    if (this.hoverOrbiter === f.id) this.nameBeside(g, dpr, f.id, x, y, off, craftName(f), NAME_TINT, f.color, { dist });
  }

  /** The capsules floating at sea, close up (the Earth at `earthPos`, `toEarth` km from the camera). */
  private drawSplashdowns(
    g: CanvasRenderingContext2D,
    dpr: number,
    earthPos: readonly number[],
    toEarth: number,
    list: readonly SplashInfo[],
    serverNow: number,
  ): void {
    for (const s of list) {
      if (!floating(s, serverNow) || (EARTH_KM * this.cam.f) / toEarth < 300) continue;
      const { w, h } = this.mapSize('earth');
      const ll = tileToLonLat(s.x + 0.5, s.y + 0.5, w, h);
      const n = applyFrame(this.frameOf('earth', sunNow()), unitOf(ll), true);
      const p = add(earthPos, n, EARTH_KM);
      // (round the back of the Earth: hidden)
      if (dot(n, sub(this.cam.pos, p)) <= 0) continue;
      const lp = this.place(p, false);
      if (!lp) continue;
      drawPixels(g, AT_SEA, lp.x * dpr, lp.y * dpr, Math.round(2 * dpr));
      this.nameBeside(g, dpr, `sea:${s.id}`, lp.x * dpr, lp.y * dpr, 14 * dpr, copy.space.drawSplashdowns.sCapsule(s.cityName), NAME_TINT, s.color, {
        dist: lp.dist,
      });
    }
  }

  /** The sky's time for flight `f`'s times (server ms): running backwards for the flight out that one home is flown as
   *  (marshome.ts homeOut). */
  private skyOf(f: FlightInfo, offset: number): (t: number) => number {
    const m = f.mirror;
    return m === undefined ? (t) => sunAt(t - offset) : (t) => sunAt(m - t - offset);
  }
  /** Flight `f` home from Mars as the flight out it is the reverse of, made once; null for any other. */
  private outOf(f: FlightInfo): FlightInfo | null {
    if (!homeFromMars(f)) return null;
    let had = this.outs.get(f.id);
    if (!had || had.mirror !== f.launchAt + f.endAt) {
      if (this.outs.size > 64) this.outs.clear(); // (bounded)
      this.outs.set(f.id, (had = homeOut(f)));
    }
    return had;
  }
  private readonly outs = new Map<string, FlightInfo>();
  /** The last of that flight home, through the air: from where over the Earth to its splashdown (km from its centre;
   *  unit), and till when it goes by the flight out's time; null with no splashdown spot. */
  private seaWayOf(out: FlightInfo, offset: number): { from: number[]; to: number[]; end: number } | null {
    if (!out.pad) return null;
    const end = climbEnd(out),
      plan = this.orbitPlanOf(out, offset);
    return { from: orbitAt(out, plan, end).pos, to: this.earthTileAt(out.pad, out.mirror! - out.launchAt, offset), end };
  }
  /** A crew on its way home from Mars (marshome.ts): up from its base, round Mars, across on its dashed way to where the
   *  Earth will be, and down through the air as every capsule; by the flat map, its lander as that draws it. */
  private drawMarsHome(g: CanvasRenderingContext2D, dpr: number, f: FlightInfo, serverNow: number, offset: number): Hit | null {
    const earth = this.sys.get('earth'),
      mars = this.sys.get('mars'),
      out = this.outOf(f);
    if (!earth || !mars || !out || !toPlanet(out)) return null;
    const t = out.mirror! - serverNow,
      followed = this.focus.kind === 'flight' && this.focus.key === f.id;
    const here = this.craftPlace(out, t, offset),
      next = this.craftPlace(out, t - 200, offset);
    if (!here) return null;
    const home = here.body === 'earth' ? earth : here.body === 'mars' ? mars : null;
    if (home && !followed && !this.apart(home, len(here.p))) return null;
    if (home) this.invalidate(); // (moving fast: every frame)
    const sea = this.seaWayOf(out, offset);
    if (sea && t < sea.end) return this.drawDescent(g, dpr, f.id, earth.pos, sea.from, sea.to, 1 - (t - out.launchAt) / (sea.end - out.launchAt), f, false);
    const centre = home ? home.pos : [0, 0, 0],
      at = add(centre, here.p);
    // (on the map till it is out of its sight: only who follows it sees it from here)
    if (!followed && t > out.marsLand!.at) return null;
    const { w, h } = this.host.cssSize();
    const place = (p: readonly number[]) => this.place(p, true, 20 * Math.max(w, h));
    const FLOWN = 'rgba(150,200,255,0.22)',
      AHEAD = 'rgba(150,200,255,0.7)';
    const tr = this.planetTransferOf(out, offset),
      entry = this.marsEntryOf(out, t);
    let way = next && next.body === here.body ? sub(next.p, here.p) : [0, 0, 0],
      firing = false,
      alone = false; // (the lander, till it is at its ship in orbit)
    if (entry) {
      // (up off the ground and into orbit, on its engine)
      const W = (ms: number): number[] => add(mars.pos, marsEntryAt(entry.path, ms));
      const times = Array.from({ length: 65 }, (_, i) => (MARS_ENTRY_MS * i) / 64);
      this.dashed(
        g,
        dpr,
        place,
        [
          at,
          ...times
            .filter((k) => k < entry.t)
            .reverse()
            .map(W),
        ],
        AHEAD,
      );
      this.dashed(
        g,
        dpr,
        place,
        [
          ...times
            .filter((k) => k > entry.t)
            .reverse()
            .map(W),
          at,
        ],
        FLOWN,
      );
      way = marsEntryWay(entry.path, entry.t).map((v) => -v);
      firing = true;
      alone = entry.t > MARS_ENTRY.part;
    } else if (!here.body) {
      const cruise = cruiseView(tr, t, earth.pos, this.skyOf(out, offset));
      this.dashed(g, dpr, place, cruise.flown, AHEAD);
      this.dashed(g, dpr, place, cruise.ahead, FLOWN);
      const on = [...cruise.flown].reverse().find((p) => len(sub(p, at)) > 1),
        back = cruise.ahead.find((p) => len(sub(p, at)) > 1);
      way = on ? sub(on, at) : back ? sub(at, back) : way;
      firing = venusCraftBurn(t, tr.t0, tr.t1).firing;
      const a = this.place(at, false, Infinity),
        b = this.place(planetProbeAt(tr, t - 1000, this.skyOf(out, offset)), false, Infinity);
      if (a && b && Math.hypot(b.x - a.x, b.y - a.y) > 0.2) this.invalidate();
    }
    if (len(way) < 1e-9) way = here.p;
    const lp = this.place(at);
    if (!lp) return this.arrowTo(g, dpr, at, '#cfe6ff');
    const k = followed ? this.followedSize() : 2,
      x = lp.x * dpr,
      y = lp.y * dpr,
      px = Math.round(k * dpr);
    const lander = this.marsLanderImg,
      ship = this.marsShips.marscrew!;
    if (followed && this.ground && this.low > 0.3 && lander.complete && lander.naturalWidth) drawCrewLanderFar(g, lander, x, y, k * dpr, performance.now());
    else {
      const frame = alone ? ship.down : firing ? ship.firing[Math.floor(performance.now() / 90) % ship.firing.length] : ship.coasting;
      if (alone) drawPlasma(g, x, y, px, this.screenAngle(at, add(at, unitVec(way), 20)), 0.25, performance.now());
      if (firing) this.invalidate();
      if (!this.drawShip(g, dpr, ship, frame, at, way, x, y, k)) drawPixels(g, PROBE, x, y, px);
    }
    this.solid(x, y, x, y, ship.r * px, f.id);
    this.nameIfHovered(g, dpr, f, x, y, (ship.r + 2) * px, lp.dist);
    return { x: lp.x, y: lp.y, r: ship.r * k, at };
  }
  /** the crew lander alone, as Mars' flat map draws it */
  private readonly marsLanderImg = Object.assign(new Image(), { src: versioned(`/assets/buildings/${MARS_CREW_LANDER_KIND}.png`) });

  /**
   * A flight to a planet once it has climbed to its parking orbit (planetflight.ts): on the cruise, the probe on its
   * dashed arc from the Earth to where the planet will be at arrival, flown fainter, ahead brighter; once there, going
   * round it, while it can be told from the planet (apart) or is followed. Its own craft's picture, or the probe's,
   * named while the mouse is on it.
   */
  private drawPlanetFlight(g: CanvasRenderingContext2D, dpr: number, f: FlightInfo & PlanetFlight, serverNow: number, offset: number): Hit | null {
    const earth = this.sys.get('earth'),
      planet = this.sys.get(planetOf(f.kind));
    if (!earth || !planet) return null;
    const entry = this.marsEntryOf(f, serverNow);
    if (entry) return this.drawMarsEntry(g, dpr, f, entry.path, entry.t);
    const clock = (t: number): number => sunAt(t - offset);
    // (its lander followed: as big as that)
    const drop = f.venus?.drop;
    const followed = this.focus.kind === 'flight' && (this.focus.key === f.id || (!!drop && this.focus.key === dropId(f.ownerId, drop.n)));
    // (there, too near its world to tell from it: nothing to draw, nor its way to work out, as there may be many: a
    // probe a city to each body)
    if (!followed && serverNow >= f.arriveAt && !this.apart(planet, PLANET_ORBIT[f.kind].orbitKm)) return null;
    // (from a planet close up, most of the path is far off the screen: kept, for the canvas to cut, so that it runs
    // on to the edge)
    const { w, h } = this.host.cssSize();
    const place = (p: readonly number[]) => this.place(p, true, 20 * Math.max(w, h));
    const tr = this.planetTransferOf(f, offset);
    const key = f.id;
    let at: number[];
    // the ship with the Venus landers, the Mars rover's craft: the way it flies and how far it is turned round, and its engine
    let way: number[] = [1, 0, 0],
      turned = 0,
      look: VenusCraftLook = 'coasting';
    if (serverNow < tr.t1) {
      const cruise = cruiseView(tr, serverNow, earth.pos, clock);
      at = cruise.at;
      this.dashed(g, dpr, place, cruise.flown, 'rgba(255,200,120,0.22)');
      this.dashed(g, dpr, place, cruise.ahead, 'rgba(255,200,120,0.65)');
      const on = cruise.ahead.find((p) => len(sub(p, at)) > 1),
        back = [...cruise.flown].reverse().find((p) => len(sub(p, at)) > 1);
      way = on ? sub(on, at) : back ? sub(at, back) : way;
      const burn = venusCraftBurn(serverNow, tr.t0, tr.t1);
      turned = burn.turned;
      if (burn.firing) look = 'firing';
      // (drawn again as often as it moves on the screen)
      const a = this.place(at, false, Infinity),
        b = this.place(planetProbeAt(tr, serverNow + 1000, clock), false, Infinity);
      if (a && b && Math.hypot(b.x - a.x, b.y - a.y) > 0.2) this.invalidate();
    } else {
      const round = planetOrbitAt(tr, serverNow);
      if (!followed && !this.apart(planet, len(round))) return null; // (it would sit on the planet)
      at = add(planet.pos, round);
      way = sub(planetOrbitAt(tr, serverNow + 60_000), round);
    }
    // (the one we sit in: its path shows, not itself)
    if (this.inCockpit && this.focus.kind === 'flight' && this.focus.key === key) return null;
    const k = followed ? this.followedSize() : 2;
    const lp = this.place(at);
    if (!lp) return null;
    const from = this.dropStages(g, dpr, at, add(at, unitVec(way), NOSE_KM), f.id, serverNow - stagesFrom(tr), k, f.kind);
    lp.x += from.x / dpr;
    lp.y += from.y / dpr;
    const ship = this.marsShips[f.kind];
    const x = lp.x * dpr,
      y = lp.y * dpr,
      px = Math.round(k * dpr);
    const nose = turn(way, unitVec(cross(tr.a, tr.b)), Math.PI * turned);
    // (how far it reaches from its middle, art px)
    let r = 4;
    const rocket = moonRocket(tr, serverNow);
    if (rocket) {
      // (round the Earth, on its way to the Moon: the rocket still, as the landers')
      this.drawRocket(g, dpr, at, this.earthFixedAhead(tr, serverNow, clock, earth.pos), rocket.burning, k, '#ffe2a8', key);
      this.invalidate();
      r = 6;
    } else if (f.kind === 'venus') {
      // (the one on its way hangs there till it is let go)
      const left = (f.venus?.left ?? SHIP_LANDERS) + (drop && serverNow < drop.at - DROP_MS ? 1 : 0);
      const pods = this.drawVenusCraft(g, dpr, at, lp, nose, look, k, left);
      const next = pods?.find((p) => p.i === left - 1);
      if (drop && next && serverNow < drop.at - DROP_MS) this.hung.set(dropId(f.ownerId, drop.n), next);
      r = 8;
    } else if (ship) {
      // (a Mars rocket's craft: still packed in its rocket at first, which dropStages draws)
      const fire = ship.firing.length && look === 'firing' ? ship.firing[Math.floor(performance.now() / 90) % ship.firing.length] : ship.coasting;
      if (!from.carried && !this.drawShip(g, dpr, ship, fire, at, nose, x, y, k)) drawPixels(g, PROBE, x, y, px);
      if (fire !== ship.coasting) this.invalidate();
      r = ship.r;
    } else if (f.kind !== 'marsrover' || !this.drawMarsCraft(g, dpr, lp, nose, look, k)) drawPixels(g, PROBE, x, y, px);
    this.solid(x, y, x, y, r * px, key);
    this.nameIfHovered(g, dpr, f, x, y, (r + 2) * px, lp.dist);
    return { x: lp.x, y: lp.y, r: r * k, at };
  }
  /** The way down of each Venus lander under way, worked out once (from where its ship is as it lets go). */
  private readonly dropPaths = new Map<string, DropPath>();
  /** where it hangs on its ship, from the ship's middle (art px) */
  private readonly hung = new Map<string, { x: number; y: number }>();
  private dropPathOf(f: FlightInfo, offset: number): DropPath | null {
    const had = this.dropPaths.get(f.id),
      d = f.drop;
    if (had || !d || !toPlanet(f)) return had ?? null;
    if (this.dropPaths.size > 32) {
      this.dropPaths.clear(); // (bounded)
      this.hung.clear();
    }
    const tr = this.planetTransferOf(f, offset),
      t = d.at - DROP_MS,
      ship = planetOrbitAt(tr, t);
    const { w, h } = this.mapSize('venus');
    const spot = applyFrame(this.frameOf('venus', sunNow()), unitOf(tileToLonLat(d.x, d.y, w, h)), true);
    const path = dropPath(ship, sub(planetOrbitAt(tr, t + 60_000), ship), spot);
    this.dropPaths.set(f.id, path);
    return path;
  }
  /** Where it is: on its ship till it lets go. */
  private dropPlace(f: FlightInfo, t: number, offset: number): { body: 'venus'; p: number[] } | null {
    const path = this.dropPathOf(f, offset),
      since = t - (f.drop!.at - DROP_MS);
    if (!path || !toPlanet(f)) return null;
    return { body: 'venus', p: since < 0 ? planetOrbitAt(this.planetTransferOf(f, offset), t) : dropAt(path, since) };
  }
  /** Mars rovers' ways down (marsentry.ts), worked out once each (from where its craft is as it starts). */
  private readonly marsEntryPaths = new Map<string, DropPath>();
  /** Flight `f` on its way down to Mars at server time `t`: its way, and how far into it (ms); null: it isn't. */
  private marsEntryOf(f: FlightInfo, t: number): { path: DropPath; t: number } | null {
    const start = f.kind === 'marsrover' || this.marsShips[f.kind] ? marsEntryStart(f) : null;
    if (start === null || t < start || !toPlanet(f) || !f.marsLand) return null;
    let path = this.marsEntryPaths.get(f.id);
    if (!path) {
      if (this.marsEntryPaths.size > 32) this.marsEntryPaths.clear(); // (bounded)
      const offset = this.host.flights?.().offset ?? 0;
      const tr = this.planetTransferOf(f, offset),
        ship = planetOrbitAt(tr, start);
      const { w, h } = this.mapSize('mars'),
        m = f.marsLand;
      // (the spot as Mars is turned when the map takes over: it is over it then)
      const spot = applyFrame(this.frameOf('mars', this.skyOf(f, offset)(m.at)), unitOf(tileToLonLat(m.x + 0.5, m.y + 0.5, w, h)), true);
      path = marsEntryPath(ship, sub(planetOrbitAt(tr, start + 60_000), ship), spot);
      this.marsEntryPaths.set(f.id, path);
    }
    return { path, t: f.mirror === undefined ? t - start : homeClimb(t - start) };
  }
  /** A Mars rover on its way down (marsentry.ts), `t` ms in: on its dashed way, flown fainter, ahead brighter; its craft
   *  turned round, the cruise stage's thrusters firing; the cruise stage let go, drifting off, tumbling; the aeroshell
   *  turned heat shield first, glowing in the air, then under its parachute; by the flat map, as it is there. */
  private drawMarsEntry(g: CanvasRenderingContext2D, dpr: number, f: FlightInfo, path: DropPath, t: number): Hit | null {
    const mars = this.sys.get('mars');
    if (!mars) return null;
    const followed = this.focus.kind === 'flight' && this.focus.key === f.id;
    if (!followed && (!this.apart(mars, len(marsEntryAt(path, t))) || t > MARS_ENTRY_MS + 3_000)) return null;
    this.invalidate();
    const W = (ms: number): number[] => add(mars.pos, marsEntryAt(path, ms));
    const at = W(t);
    const place = (p: readonly number[]) => this.place(p);
    const { turn: from, chute: to } = MARS_ENTRY;
    const times = Array.from({ length: 65 }, (_, i) => from + ((to - from) * i) / 64);
    this.dashed(g, dpr, place, [...times.filter((k) => k < t).map(W), at], 'rgba(235,245,255,0.35)');
    this.dashed(g, dpr, place, [at, ...times.filter((k) => k > t).map(W)], 'rgba(235,245,255,0.9)');
    if (followed && this.inCockpit) return null; // (the one we sit in)
    const lp = this.place(at);
    if (!lp) return this.arrowTo(g, dpr, at, '#ffe2a8');
    const k = followed ? this.followedSize() : 2,
      px = Math.round(k * dpr),
      x = Math.round(lp.x * dpr),
      y = Math.round(lp.y * dpr);
    const hit = { x: lp.x, y: lp.y, r: 6 * k, at };
    this.solid(x, y, x, y, 6 * px, f.id);
    // (zoomed in to the map: as the map draws it from far out)
    if (followed && this.ground && this.low > 0.3) {
      const ground = this.place(add(mars.pos, path.b, BODY.mars.r), false);
      // (its ball as big as the map has it zoomed out that far: drawFar's least)
      if (ground) drawMarsFar(g, Math.round(ground.x * dpr), Math.round(ground.y * dpr), Math.max(0, t - MARS_ENTRY_MS), 3);
      return hit;
    }
    const way = marsEntryWay(path, t),
      nose = turn(way, path.pole, Math.PI * marsEntryTurned(t)),
      heading = this.screenAngle(at, add(at, way, 20));
    // (a Mars rocket's craft: its own frames, ShipSheet)
    const ship = this.marsShips[f.kind];
    if (t < MARS_ENTRY.part) {
      const firing = marsEntryFiring(t);
      // (the burn: thrusters first, slowing it down)
      if (ship) {
        const fire = firing && ship.firing.length ? ship.firing[Math.floor(performance.now() / 90) % ship.firing.length] : ship.coasting;
        if (firing && !ship.firing.length) drawPlasma(g, x, y, px, heading + Math.PI, 0.25, performance.now());
        this.drawShip(g, dpr, ship, fire, at, nose, x, y, k);
        return hit;
      }
      if (firing) drawPlasma(g, x, y, px, heading + Math.PI, 0.25, performance.now());
      this.drawMarsCraft(g, dpr, lp, nose, firing ? 'firing' : 'coasting', k);
      return hit;
    }
    // the cruise stage, let go, from where it was on the craft
    const c = marsCruiseStageAt(path, t),
      cp = c && this.place(add(mars.pos, c.at), false);
    if (c && cp && ship) {
      // (its frame has it where it was on the craft)
      g.globalAlpha = c.shown;
      if (ship.left !== undefined) this.drawShip(g, dpr, ship, ship.left, add(mars.pos, c.at), c.nose, cp.x * dpr, cp.y * dpr, k);
      g.globalAlpha = 1;
    } else if (c && cp) {
      const back = this.partOffset(nose, MARS_PART_X.cruise, k, dpr);
      g.globalAlpha = c.shown;
      this.drawMarsPart(g, 'cruise', cp.x * dpr + back.x, cp.y * dpr + back.y, c.nose, k, dpr);
      g.globalAlpha = 1;
    }
    const fire = marsEntryFire(t);
    if (ship) {
      // (what goes down: the glow its own while it has one, else drawn round it; no parachute for the crew's)
      drawPlasma(g, x, y, px, heading, ship.glow.length ? fire * 0.5 : fire, performance.now());
      const glow = ship.glow.length && fire > 0.3 ? ship.glow[Math.floor(performance.now() / 120) % ship.glow.length] : ship.down;
      if (t < MARS_ENTRY.chute || !ship.glow.length) {
        // (that part's own middle on its way)
        const n = ship.first < 0 ? nose.map((v) => -v) : nose,
          o = this.partOffset(n, ship.downAt, k, dpr);
        this.drawShip(g, dpr, ship, glow, at, n, x - o.x, y - o.y, k);
        return hit;
      }
    } else drawPlasma(g, x, y, px, heading, fire, performance.now());
    if (t >= MARS_ENTRY.chute) {
      // (its parachute over it, as the map has it from far out: white and orange, opening)
      const open = ease((t - MARS_ENTRY.chute) / 500),
        w = Math.max(1, Math.round(4 * px * open)),
        h = Math.max(1, Math.round(1.5 * px)),
        top = y - Math.round(7 * px * (0.6 + 0.4 * open)) - h;
      g.fillStyle = '#bfbfbf';
      g.fillRect(x, top + h, Math.max(1, Math.round(dpr)), y - top - h - 2 * px);
      g.fillStyle = '#1b1009';
      g.fillRect(x - w - 1, top - 1, 2 * w + 2, h + 2);
      g.fillStyle = '#ffffff';
      g.fillRect(x - w, top, w, h);
      g.fillStyle = '#ff7f00';
      g.fillRect(x, top, w, h);
    }
    if (ship) {
      const o = this.partOffset(nose, ship.downAt, k, dpr);
      this.drawShip(g, dpr, ship, ship.down, at, nose, x - o.x, y - o.y, k);
      return hit;
    }
    const shell = this.partOffset(nose, MARS_PART_X.aeroshell, k, dpr);
    this.drawMarsPart(g, 'aeroshell', x + shell.x, y + shell.y, nose, k, dpr);
    return hit;
  }
  /** Where a part's middle is on the screen from the craft's (device px), its nose along `nose`, `along` art px along it. */
  private partOffset(nose: readonly number[], along: number, k: number, dpr: number): { x: number; y: number } {
    const c = this.cam;
    return { x: dot(nose, c.right) * along * k * dpr, y: -dot(nose, c.up) * along * k * dpr };
  }
  /** Part `part` of the Mars rover's craft alone (mars-entry.png), its middle at (x, y) (device px), nose along `nose`. */
  private drawMarsPart(g: CanvasRenderingContext2D, part: MarsPart, x: number, y: number, nose: readonly number[], k: number, dpr: number): void {
    const img = this.marsEntryImg;
    if (!img.complete || !img.naturalWidth) return;
    const { col, row } = marsPartFrame(nose, this.cam, part),
      C = MARS_CRAFT_CELL,
      s = C * k * dpr;
    g.imageSmoothingEnabled = false;
    g.drawImage(img, col * C, row * C, C, C, Math.round(x - s / 2), Math.round(y - s / 2), s, s);
  }
  private readonly marsEntryImg = Object.assign(new Image(), { src: versioned('/assets/mars-entry.png') });
  /** A Venus lander on its way down from its ship (venusdrop.ts): on its dashed path, flown fainter, ahead brighter, in
   *  its round capsule, its engine burning, the fire behind its shield, its parachutes; by the flat map, as it is there. */
  private drawDrop(g: CanvasRenderingContext2D, dpr: number, f: FlightInfo, serverNow: number, offset: number): Hit | null {
    const venus = this.sys.get('venus'),
      path = this.dropPathOf(f, offset),
      here = this.dropPlace(f, serverNow, offset);
    if (!venus || !path || !here) return null;
    const followed = this.focus.kind === 'flight' && this.focus.key === f.id;
    if (!followed && !this.apart(venus, len(here.p))) return null;
    this.invalidate();
    const t = serverNow - (f.drop!.at - DROP_MS),
      at = add(venus.pos, here.p);
    const W = (ms: number): number[] => add(venus.pos, dropAt(path, ms));
    const place = (p: readonly number[]) => this.place(p);
    // (pale: the Moon landers' orange is lost on the ground here)
    const times = Array.from({ length: 65 }, (_, i) => DROP.burn + ((DROP.slow - DROP.burn) * i) / 64);
    this.dashed(g, dpr, place, [...times.filter((k) => k < t).map(W), at], 'rgba(235,245,255,0.35)');
    this.dashed(g, dpr, place, [at, ...times.filter((k) => k > t).map(W)], 'rgba(235,245,255,0.9)');
    const lp = this.place(at);
    if (!lp) return this.arrowTo(g, dpr, at, '#ffe2a8');
    const k = followed ? this.followedSize() : 2,
      px = Math.round(k * dpr);
    const hit = { x: lp.x, y: lp.y, r: 6 * k, at };
    if (t < 0) return hit; // (on its ship, which draws it)
    // (from where it hung on its ship)
    const from = this.hung.get(f.id) ?? { x: 0, y: 0 },
      off = (1 - ease((t - 200) / 1200)) * px,
      x = lp.x * dpr + Math.round(from.x * off),
      y = lp.y * dpr + Math.round(from.y * off);
    this.solid(x, y, x, y, 6 * px, f.id);
    const alone = this.venusLanderImg;
    if (followed && this.ground && this.low > 0.3 && alone.complete && alone.naturalWidth) {
      drawLanderFar(g, alone, x, y, dpr, VENUS_LANDER_FRAMES);
      return hit;
    }
    if (t >= DROP.open) drawPixels(g, VENUS_CHUTES, x, y - 5 * px, px);
    else {
      const heading = this.screenAngle(at, W(t + 60));
      // (the burn: engine first, slowing it down)
      if (t >= DROP.burn && t < DROP.coast) drawPlasma(g, x, y, px, heading + Math.PI, 0.25, performance.now());
      drawPlasma(g, x, y, px, heading, dropFire(t), performance.now());
      drawPixels(g, VENUS_CAPSULE, x, y, px);
    }
    return hit;
  }
  /** Where the Moon probe will be in a moment, seen from the Earth as it is now (at `earth`): the way it is heading. */
  private earthFixedAhead(tr: PlanetTransfer, now: number, clock: (t: number) => number, earth: readonly number[]): number[] {
    const t = now + Math.max(50, (tr.t1 - tr.t0) * 0.0005);
    return add(earth, sub(planetProbeAt(tr, t, clock), earthAt(clock(t))));
  }
  /** How big a flight is drawn while the camera follows it (CSS px to an art px): more as it comes closer. */
  private followedSize(): number {
    const near = Math.max(2, Math.min(8, 2 * Math.sqrt((1.5 * EARTH_KM * this.drawnIn) / this.dist)));
    // (on its way up from the flat map or down to it: as big as there)
    return Math.round(this.ground ? near + (GROUND_K - near) * this.low : near);
  }
  /** The Venus lander's craft (venuscraft.ts) at `at` (km from the sun), `lp` on the screen, its nose along `way`. */
  private drawVenusCraft(
    g: CanvasRenderingContext2D,
    dpr: number,
    at: readonly number[],
    lp: { x: number; y: number },
    way: readonly number[],
    look: VenusCraftLook,
    k: number,
    left: number,
  ): ReturnType<typeof venusPods> | undefined {
    const img = this.venusCraftImg;
    if (!img.complete || !img.naturalWidth) return;
    const frame = venusCraftFrame(way, sub([0, 0, 0], at), this.cam, look),
      { col, row } = frame;
    const C = VENUS_CRAFT_CELL,
      s = C * k * dpr;
    g.imageSmoothingEnabled = false;
    // (its landers behind it first)
    const pods = venusPods(frame, left),
      hang = (p: { x: number; y: number }): void =>
        drawPixels(g, VENUS_POD, lp.x * dpr + Math.round(p.x) * k * dpr, lp.y * dpr + Math.round(p.y) * k * dpr, k * dpr);
    for (const p of pods) if (p.z < 0) hang(p);
    g.drawImage(img, col * C, row * C, C, C, Math.round(lp.x * dpr - s / 2), Math.round(lp.y * dpr - s / 2), s, s);
    for (const p of pods) if (p.z >= 0) hang(p);
    return pods;
  }
  /** The Mars rover's craft (marscraft.ts) at `lp` on the screen, its heat shield along `way`; false till its picture is
   *  in. */
  private drawMarsCraft(
    g: CanvasRenderingContext2D,
    dpr: number,
    lp: { x: number; y: number },
    way: readonly number[],
    look: VenusCraftLook,
    k: number,
  ): boolean {
    const img = this.marsCraftImg;
    if (!img.complete || !img.naturalWidth) return false;
    const { col, row } = marsCraftFrame(way, this.cam, look),
      C = MARS_CRAFT_CELL,
      s = C * k * dpr;
    g.imageSmoothingEnabled = false;
    g.drawImage(img, col * C, row * C, C, C, Math.round(lp.x * dpr - s / 2), Math.round(lp.y * dpr - s / 2), s, s);
    return true;
  }
  private readonly marsCraftImg = Object.assign(new Image(), { src: versioned('/assets/mars-flight.png') });
  /** the lander alone, as Venus' flat map draws it */
  private readonly venusLanderImg = Object.assign(new Image(), { src: versioned(`/assets/buildings/${VENUS_LANDER_IMAGE}.png`) });
  private readonly venusCraftImg = Object.assign(new Image(), { src: versioned('/assets/venus-flight.png') });

  /** Flight `f`'s way to its planet (planetflight.ts), worked out once. */
  private planetTransferOf(f: FlightInfo & PlanetFlight, offset: number): PlanetTransfer {
    let tr = this.planetTransfers.get(f.id);
    if (!tr) {
      // (those on their way and those by a planet looked at: bounded, the oldest out first)
      if (this.planetTransfers.size >= 256) this.planetTransfers.delete(this.planetTransfers.keys().next().value!);
      tr = planetTransfer(f, this.orbitPlanOf(f, offset), this.skyOf(f, offset));
      this.planetTransfers.set(f.id, tr);
    }
    return tr;
  }
  private planetTransfers = new Map<string, PlanetTransfer>();

  /** The times (server ms) to draw a flight's way up through: closer together in its climb. */
  private climbTimes(f: FlightInfo): number[] {
    const up = climbEnd(f);
    const out = Array.from({ length: 33 }, (_, i) => f.launchAt + ((up - f.launchAt) * i) / 32);
    if (up < f.arriveAt) for (let i = 1; i <= 64; i++) out.push(up + ((f.arriveAt - up) * i) / 64);
    return out;
  }

  /** A world's map in tiles: as the server has the one on the screen, another as generated. */
  private mapSize(w: keyof typeof GENERATED): { w: number; h: number } {
    return w === this.home ? { w: WORLD_W, h: WORLD_H } : GENERATED[w];
  }
  /** The Earth's pole (J2000). */
  private earthPole(): number[] {
    return applyFrame(this.frameOf('earth', sunNow()), [0, 1, 0], true);
  }
  /** Tile (x, y) of the Earth as a unit vector (J2000) at server time `t`, the Earth turned as it was then. */
  private earthTileAt(tile: { x: number; y: number }, t: number, offset: number): number[] {
    const { w, h } = this.mapSize('earth');
    return applyFrame(this.frameOf('earth', sunAt(t - offset)), unitOf(tileToLonLat(tile.x + 0.5, tile.y + 0.5, w, h)), true);
  }
  /** The asteroids that show, and the server's clock less ours: the one on its way (or just over) and those that went by.
   *  None without a city or an observatory. */
  private rocks(): { list: AsteroidInfo[]; offset: number } {
    const h = this.host.asteroid?.();
    if (!h || (!h.a && !h.leaving?.length) || this.host.noCity?.() || this.host.spaceLocked?.(false)) return NO_ROCKS;
    return { list: [...(h.leaving ?? []), ...(h.a && h.a.end !== 'hit' ? [h.a] : [])], offset: h.offset };
  }
  /** Every body now, the asteroids among them. */
  private skyNow(ms: number): Map<BodyId, BodyState> {
    const sys = solarSystem(ms),
      { list, offset } = this.rocks(),
      earth = sys.get('earth')!.pos;
    for (const a of list) {
      const now = Date.now() + offset;
      if (a.goneAt !== undefined && now >= a.goneAt) continue;
      const p = this.rockPath(a, offset).at(now, earth),
        id = rockId(a);
      sys.set(id, { def: rockDef(id), pos: [p[0], p[1], p[2]] });
    }
    return sys;
  }
  /** Asteroid `a`'s way, worked out again once it changes or the clocks drift apart. */
  private rockPath(a: AsteroidInfo, offset: number): AsteroidPath {
    const had = this.rockPaths.get(a.id);
    if (had && had.pushedAt === a.pushedAt && had.goneAt === a.goneAt && had.hitsAt === a.hitsAt && Math.abs(had.offset - offset) < 1000) return had.path;
    if (this.rockPaths.size > 16) this.rockPaths.clear(); // (bounded)
    const path = asteroidPath(a, (t) => sunAt(t - offset));
    this.rockPaths.set(a.id, { pushedAt: a.pushedAt, goneAt: a.goneAt, hitsAt: a.hitsAt, offset, path });
    return path;
  }
  private readonly rockPaths = new Map<number, { pushedAt?: number; goneAt?: number; hitsAt: number; offset: number; path: AsteroidPath }>();

  /** The asteroids' ways (themselves, they are drawn with the bodies: placeBodies), and the flash of one that hits. */
  private drawAsteroids(g: CanvasRenderingContext2D, dpr: number): void {
    const { list, offset } = this.rocks(),
      earth = this.sys.get('earth'),
      hit = this.host.asteroid?.().a;
    if (!earth) return;
    if (hit?.end === 'hit' && !this.host.spaceLocked?.(false)) this.drawImpact(g, dpr, hit, Date.now() + this.host.asteroid!().offset, earth.pos);
    const now = Date.now() + offset;
    for (const a of list) {
      const path = this.rockPath(a, offset),
        gone = a.goneAt;
      // the way ahead: down to where it hits; or on past the Earth and out, its points closer together by the Earth
      const ts: number[] = [];
      for (let i = 0; i <= 48 && now < a.hitsAt; i++) ts.push(now + ((a.hitsAt - now) * i) / 48);
      const from = Math.max(now, a.hitsAt);
      if (gone !== undefined) for (let i = ts.length ? 1 : 0; i <= 120; i++) ts.push(from + (gone - from) * (i / 120) ** 3);
      this.dashed(
        g,
        dpr,
        (p) => this.place(p, true, 2000),
        ts.map((t) => path.at(t, earth.pos)),
        a.end ? 'rgba(150,220,150,0.6)' : 'rgba(255,110,80,0.75)',
      );
      // (it turns, and goes on its way: drawn again as either has moved a pixel or so)
      const q = this.placed.find((x) => x.b.def.id === rockId(a));
      if (!q) continue;
      const wait = Math.max(lowGraphics() ? 250 : 33, Math.min(750, ROCK_TURN_MS / (2 * Math.PI * Math.max(1, q.r * dpr))));
      this.rockWait = Math.min(this.rockWait, wait);
    }
    clearTimeout(this.asteroidTimer);
    if (this.rockWait < Infinity) this.asteroidTimer = setTimeout(() => this.invalidate(), this.rockWait);
    this.rockWait = Infinity;
  }
  private rockWait = Infinity;
  /** Where one hit the Earth: its flash. */
  private drawImpact(g: CanvasRenderingContext2D, dpr: number, a: AsteroidInfo, now: number, earth: readonly number[]): void {
    const t = now - a.hitsAt;
    if (t > BLAST_MS) return;
    const at = this.place(
      add(
        earth,
        this.earthTileAt(a, now, this.host.asteroid!().offset).map((v) => v * EARTH_KM * 1.001),
      ),
    );
    this.invalidate();
    if (!at) return;
    const x = at.x * dpr,
      y = at.y * dpr,
      k = 1 - t / BLAST_MS,
      r = (10 + 34 * (1 - k ** 3)) * dpr;
    const glow = g.createRadialGradient(x, y, 0, x, y, r);
    glow.addColorStop(0, `rgba(255,255,235,${k})`);
    glow.addColorStop(0.35, `rgba(255,190,80,${0.8 * k})`);
    glow.addColorStop(1, 'rgba(255,90,20,0)');
    g.fillStyle = glow;
    g.fillRect(x - r, y - r, r * 2, r * 2);
  }

  /** The rockets on their way to an asteroid, from when they were last seen flying: at arriveAt each is in its ground (a
   *  burst there), or flies on past it, whenever the server's news of it comes. */
  private readonly toRock = new Map<string, { f: FlightInfo; plan: OrbitPlan }>();
  private rockOf(f: FlightInfo): AsteroidInfo | undefined {
    const h = this.host.asteroid?.();
    return f.rock === undefined ? (h?.a ?? undefined) : ([h?.a, ...(h?.leaving ?? [])].find((a) => a?.id === f.rock) ?? undefined);
  }
  /** Rocket `f`, on past an asteroid that was off its way already: km from the Earth's centre. */
  private flownPast(f: FlightInfo, plan: OrbitPlan, now: number): number[] {
    const dt = (f.arriveAt - f.launchAt) * 0.01,
      a = orbitAt(f, plan, f.arriveAt - dt).pos,
      b = orbitAt(f, plan, f.arriveAt).pos;
    return b.map((v, i) => v + ((v - a[i]) * (now - f.arriveAt)) / dt);
  }
  private drawRockEnds(g: CanvasRenderingContext2D, dpr: number): void {
    if (!this.toRock.size) return;
    const now = Date.now() + (this.host.asteroid?.().offset ?? 0),
      earth = this.sys.get('earth');
    for (const [id, { f, plan }] of this.toRock) {
      const t = now - f.arriveAt;
      if (t < 0 || !earth) {
        // (gone before it got there: its city is)
        if (!this.host.flights?.().list.some((x) => x.id === id) && t < -1000) this.toRock.delete(id);
        continue;
      }
      const a = this.rockOf(f),
        hits = itHits(f, a);
      if (t > (hits ? BURST_MS : PAST_MS)) {
        this.toRock.delete(id);
        continue;
      }
      this.invalidate();
      const way = lastWay(f, plan);
      if (!hits) {
        const at = add(earth.pos, this.flownPast(f, plan, now));
        g.globalAlpha = Math.min(1, (PAST_MS - t) / 1500);
        this.drawRocket(
          g,
          dpr,
          at,
          add(at, way, NOSE_KM),
          false,
          this.focus.kind === 'flight' && this.focus.key === id ? this.followedSize() : 2,
          '#ffe2a8',
          id,
        );
        g.globalAlpha = 1;
        continue;
      }
      // in its ground, on the side it came from: as big as it is drawn, and with it as it goes on
      const b = a && this.sys.get(rockId(a)),
        at = b && this.place(add(b.pos, way, -this.rockEdge(b, way)), false);
      if (!at) continue;
      const on = this.place(add(b.pos, way, 1), false),
        mid = this.place(b.pos, false);
      // (its pieces off back the way it came)
      const angle = on && mid ? Math.atan2(on.y - mid.y, mid.x - on.x) : 0;
      if (this.hidden(sub(b.pos, this.cam.pos), len(sub(b.pos, this.cam.pos)), b.def.id)) continue;
      drawBurst(g, id, at.x * dpr, at.y * dpr, dpr * Math.max(1, Math.min(3, (this.placed.find((q) => q.b === b)?.r ?? 0) / 60)), t, angle, false);
    }
  }
  /** From the middle of asteroid `b` out to its ground on the side a rocket going `way` comes from, km: as it is drawn (far
   *  off, bigger than it is: rockSize). */
  private rockEdge(b: BodyState, way: readonly number[]): number {
    const dist = len(sub(b.pos, this.cam.pos)),
      real = this.cam.f / Math.max(1e-6, dist / b.def.r);
    return (
      rockGround(
        way.map((v) => -v),
        sunNow(),
      ) * Math.max(1, rockSize(this.cam.f, dist, real) / real)
    );
  }
  private asteroidTimer: ReturnType<typeof setTimeout> | undefined;

  /** Flight `f`'s orbit (orbits.ts), from its city's spaceport where it was at liftoff and, for crew, the splashdown
   *  spot where it will be when they come down; worked out again once the flight is news or the clocks drift apart. */
  private orbitPlanOf(f: FlightInfo, offset: number): OrbitPlan {
    const had = this.orbitPlans.get(f.id);
    // (a rocket to the asteroid: again too once we know of the asteroid, which comes after the flights on connecting)
    if (had && had.f === f && Math.abs(had.offset - offset) < 1000 && (f.kind !== 'asteroid' || had.plan.meet)) return had.plan;
    if (this.orbitPlans.size > 256) this.orbitPlans.clear(); // (bounded)
    const plan = this.workOrbitPlan(f, offset, this.earthPole());
    this.orbitPlans.set(f.id, { f, offset, plan });
    return plan;
  }
  private readonly orbitPlans = new Map<string, { f: FlightInfo; offset: number; plan: OrbitPlan }>();
  private workOrbitPlan(f: FlightInfo, offset: number, P: readonly number[]): OrbitPlan {
    const pad = f.pad ? this.earthTileAt(f.pad, f.mirror !== undefined ? f.mirror - f.launchAt : f.launchAt, offset) : null;
    const splash = f.splash && f.endAt !== null ? this.earthTileAt(f.splash, f.endAt, offset) : null;
    // (the communications satellite parks over its city: the city where it will be when it gets there)
    // (its place in the ring, picked at launch (geoSlot), on the equator; one from before that: over its spaceport)
    const { w, h } = this.mapSize('earth');
    const spot = f.slot !== undefined ? { x: ((f.slot + 180) / 360) * w - 0.5, y: h / 2 - 0.5 } : f.pad;
    const over =
      f.kind === 'comms' && spot ? { at: this.earthTileAt(spot, f.arriveAt, offset), hourLater: this.earthTileAt(spot, f.arriveAt + 3_600_000, offset) } : null;
    const plan = orbitPlan(f, P, pad, splash, over);
    // (a rocket to an asteroid: where it hits it)
    const a = f.kind === 'asteroid' ? this.rockOf(f) : null;
    if (a) {
      const clock = (t: number): number => sunAt(t - offset);
      plan.meet = hitPoint(f, plan, unpushed(a, clock), clock);
    }
    return plan;
  }
  /**
   * A satellite (satellite.png) at `at` (km from the sun) going to `ahead`, its middle at (x, y) (device px), in
   * pixels of `px`. As real ones, it keeps its dish to the Earth (its centre at `earth`) and its solar panels square to
   * its orbit, so it shows every side of itself as it goes round. False while the sheet loads.
   */
  private drawSatellite(
    g: CanvasRenderingContext2D,
    at: readonly number[],
    ahead: readonly number[],
    earth: readonly number[],
    x: number,
    y: number,
    px: number,
  ): boolean {
    const img = this.satelliteImg;
    if (!img.complete || !img.naturalWidth) return false;
    const dish = unitVec(sub(earth, at)),
      panels = unitVec(cross(dish, sub(ahead, at)));
    const ray = unitVec(sub(at, this.cam.pos));
    // how much of each shows across the screen: 1 side-on, 0 pointing straight at us or away
    const dishSide = Math.sqrt(Math.max(0, 1 - dot(dish, ray) ** 2)),
      panelSide = Math.sqrt(Math.max(0, 1 - dot(panels, ray) ** 2));
    // (the way a line from it goes on the screen, radians anticlockwise from right: a straight line stays straight
    // on the screen, so the dish's way is the way to the Earth's middle)
    const way = (v: readonly number[]): number => {
      const a = this.place(at, false),
        b = this.place(add(at, v, 100), false);
      return a && b ? Math.atan2(-(b.y - a.y), b.x - a.x) : 0;
    };
    let heading: number, row: number;
    if (dishSide >= 0.3) {
      // its dish to the Earth's middle (the sheet has it up: a quarter turn less)
      heading = way(dish) - Math.PI / 2;
      row = dishSide < 0.75 ? 1 : panelSide < 0.7 ? 2 : 0;
    } else {
      // nearly in front of the Earth's middle or behind it, the way there swings round fast and flips over as it
      // passes: seen end-on instead, the same either way up, turned by its panels (square to the dish, so they show
      // across the screen then)
      heading = way(panels);
      row = dot(dish, ray) > 0 ? 3 : 4;
    }
    const col = ((Math.round((heading / (2 * Math.PI)) * SAT_HEADINGS) % SAT_HEADINGS) + SAT_HEADINGS) % SAT_HEADINGS;
    const s = SAT_CELL * px;
    g.imageSmoothingEnabled = false;
    g.drawImage(img, col * SAT_CELL, row * SAT_CELL, SAT_CELL, SAT_CELL, Math.round(x - s / 2), Math.round(y - s / 2), s, s);
    return true;
  }
  /** Which way on the screen (radians, anticlockwise from right) something at `at` going to `ahead` goes. */
  private screenAngle(at: readonly number[], ahead: readonly number[]): number {
    const a = this.place(at, false),
      b = this.place(ahead, false);
    if (!a || !b || Math.hypot(b.x - a.x, b.y - a.y) < 0.01) return 0;
    return Math.atan2(-(b.y - a.y), b.x - a.x);
  }

  /**
   * A capsule coming home (orbits.ts entryAt), at share `s` of its way down from `from` (km from the Earth's centre
   * at `earthPos`) to the sea at `to` (unit): its dashed path, the burn out of orbit (`burn`: from orbit), the fire of re-entry streaming
   * back from its heat shield, then its parachutes; flight `f`'s (null: a lander's, unnamed) named while the mouse is on it.
   */
  private drawDescent(
    g: CanvasRenderingContext2D,
    dpr: number,
    key: string,
    earthPos: readonly number[],
    from: readonly number[],
    to: readonly number[],
    s: number,
    f: FlightInfo | null,
    burn = true,
  ): Hit | null {
    const W = (p: readonly number[]): number[] => add(earthPos, p);
    const place = (p: readonly number[]) => this.place(p);
    const st = entryAt(from, to, s);
    const at = W(st.pos);
    const path = Array.from({ length: 49 }, (_, i) => i / 48);
    this.dashed(g, dpr, place, [...path.filter((k) => k < s).map((k) => W(entryAt(from, to, k).pos)), at], 'rgba(150,200,255,0.22)');
    this.dashed(g, dpr, place, [at, ...path.filter((k) => k > s).map((k) => W(entryAt(from, to, k).pos))], 'rgba(150,200,255,0.7)');
    const lp = this.place(at);
    if (!lp) return null;
    const k = this.focus.kind === 'flight' && this.focus.key === key ? this.followedSize() : 2;
    const x = lp.x * dpr,
      y = lp.y * dpr,
      px = Math.round(k * dpr);
    const heading = this.screenAngle(at, W(entryAt(from, to, Math.min(1, s + 0.01)).pos));
    if (st.chutes > 0) {
      // (upright on the screen, whichever way the sky is from here: pixel art reads best so)
      if (st.chutes < 1) drawPixels(g, CAPSULE, x, y, px, -Math.PI / 2);
      else drawPixels(g, CHUTES, x, y - 6 * px, px);
    } else if (st.burning && burn) {
      // the burn out of orbit: engine first, slowing it down
      drawPixels(g, SPACECRAFT, x, y, px, heading + Math.PI);
      drawPlasma(g, x + Math.cos(heading) * 6 * px, y - Math.sin(heading) * 6 * px, px, heading + Math.PI, 0.1, performance.now());
    } else {
      drawPlasma(g, x, y, px, heading, st.fire, performance.now());
      drawPixels(g, CAPSULE, x, y, px, heading);
    }
    // (clear of it, and of the fire streaming back behind it)
    const plume = st.fire > 0 && st.chutes === 0 ? (11 + 22 * st.fire) * px : 0;
    if (st.chutes >= 1) this.solid(x, y - 10 * px, x, y - 2 * px, 7 * px, key);
    else this.solid(x, y, x - Math.cos(heading) * plume, y + Math.sin(heading) * plume, 5 * px, key);
    if (f) this.nameIfHovered(g, dpr, f, x, y, 12 * px, lp.dist);
    if (st.fire > 0 || st.burning) this.invalidate();
    return { x: lp.x, y: lp.y, r: 5 * k, at };
  }

  /** A dashed line through points (km from the sun), broken where `place` hides a point. */
  private dashed(
    g: CanvasRenderingContext2D,
    dpr: number,
    place: (p: readonly number[]) => { x: number; y: number } | null,
    pts: readonly (readonly number[])[],
    colour: string,
  ): void {
    if (pts.length < 2) return;
    g.strokeStyle = colour;
    g.lineWidth = dpr;
    g.setLineDash([4 * dpr, 5 * dpr]);
    g.beginPath();
    let pen = false;
    for (const p of pts) {
      const q = place(p);
      if (!q) {
        pen = false;
        continue;
      }
      if (pen) g.lineTo(q.x * dpr, q.y * dpr);
      else g.moveTo(q.x * dpr, q.y * dpr);
      pen = true;
    }
    g.stroke();
    g.setLineDash([]);
  }

  /** this frame's craft names asked for (nameBeside), sprites (solid) and bodies' names (drawNames), device px */
  private nameAsks: NameAsk[] = [];
  private solids: Solid[] = [];
  private bodyNames: Box[] = [];
  /** the asteroids' names (CSS px): they click as the body, so small */
  private rockNames: { id: BodyId; x: number; y: number; w: number }[] = [];
  /** the craft named last frame, and the side of each; those not named but clear, since when (performance.now) */
  private nameSides = new Map<string, NameSide>();
  private nameClearSince = new Map<string, number>();
  /** The flights as drawn last (CSS px), to click; with where each is (km from the sun) for its card. */
  private flightHits: (Hit & { key: string; f: FlightInfo })[] = [];
  /** every craft named, and what is in orbit round the Earth, where it was last drawn (CSS px), and the one the mouse
   *  is on (its name shows) */
  private orbiterHits: { key: string; x: number; y: number }[] = [];
  private hoverOrbiter: string | null = null;
  /** The mouse at (x, y) (CSS px, or null: gone): which orbiter it is on, if any; redrawn when that changes. */
  private hoverOrbiterAt(x: number | null, y: number | null): void {
    let best: string | null = null,
      d = 12; // (the sprites are small: a generous reach)
    if (x !== null && y !== null)
      for (const o of this.orbiterHits) {
        const e = Math.hypot(x - o.x, y - o.y);
        if (e <= d) {
          d = e;
          best = o.key;
        }
      }
    if (best === this.hoverOrbiter) return;
    this.hoverOrbiter = best;
    this.invalidate();
  }
  /** the rocket on its way, every heading (lander-flight.png, art/prototype/moon/rocket/rocket_sheet.py) */
  private readonly rocketSheet: FlightSheet = {
    img: Object.assign(new Image(), { src: versioned('/assets/lander-flight.png') }),
    cell: LANDER_CELL,
    lengths: [1, 0.74, 0.5],
    nose: 13,
    tail: 14,
    flame: 19,
    half: 3,
  };
  /** the Mars rockets on their way up (marscargo-flight.png, marscrew-flight.png: art/prototype/mars/rockets/make.py);
   *  `trail`: their base below their middle on the pad (rockets.ts ROCKETS) */
  private readonly marsRocketSheets: Partial<Record<MissionKind, FlightSheet>> = {
    marscargo: {
      img: Object.assign(new Image(), { src: versioned('/assets/marscargo-flight.png') }),
      cell: 70,
      lengths: MARS_LENGTHS,
      nose: 22,
      tail: 22,
      flame: 34,
      half: 3,
      trail: 30,
    },
    marscrew: {
      img: Object.assign(new Image(), { src: versioned('/assets/marscrew-flight.png') }),
      cell: 73,
      lengths: MARS_LENGTHS,
      nose: 24.5,
      tail: 24.5,
      flame: 35.5,
      half: 3.5,
      trail: 32.5,
    },
  };
  /** The rocket mission `kind` flies up. */
  private sheetOf(kind: MissionKind): FlightSheet {
    return this.marsRocketSheets[kind] ?? this.rocketSheet;
  }
  /** the Mars rockets' craft on their way and round Mars (ShipSheet): the cargo's cruising, its aeroshell alone, glowing
   *  (two), its cruise stage alone; the crew's coasting, firing (two), the crew lander alone */
  private readonly marsShips: Partial<Record<MissionKind, ShipSheet>> = {
    marscargo: {
      img: Object.assign(new Image(), { src: versioned('/assets/marscargo-ship-flight.png') }),
      cell: 25,
      coasting: 0,
      firing: [],
      down: 1,
      glow: [2, 3],
      left: 4,
      r: 8,
      first: 1,
      downAt: 2,
    },
    marscrew: {
      img: Object.assign(new Image(), { src: versioned('/assets/marscrew-ship-flight.png') }),
      cell: 44,
      coasting: 0,
      firing: [1, 2],
      down: 3,
      glow: [],
      r: 16,
      first: -1,
      downAt: 12.5,
    },
  };
  /** Frame `frame` of a Mars rocket's craft (ShipSheet) at `at` (km from the sun), its middle at (x, y) (device px), its
   *  nose along `nose`, `k` CSS px to its px; false till its picture is in. */
  private drawShip(
    g: CanvasRenderingContext2D,
    dpr: number,
    ship: ShipSheet,
    frame: number,
    at: readonly number[],
    nose: readonly number[],
    x: number,
    y: number,
    k: number,
  ): boolean {
    const img = ship.img,
      lp = this.place(at, false);
    if (!img.complete || !img.naturalWidth || !lp) return false;
    const { angle, side } = this.headingOf(at, add(at, unitVec(nose), NOSE_KM), lp);
    const row = frame * LANDER_LENGTHS + (side > 0.85 ? 0 : side > 0.55 ? 1 : 2);
    const col = ((Math.round((angle / (2 * Math.PI)) * LANDER_HEADINGS) % LANDER_HEADINGS) + LANDER_HEADINGS) % LANDER_HEADINGS;
    const C = ship.cell,
      s = C * k * dpr;
    g.imageSmoothingEnabled = false;
    g.drawImage(img, col * C, row * C, C, C, Math.round(x - s / 2), Math.round(y - s / 2), s, s);
    return true;
  }
  /** the lander alone, as the Moon's flat map draws it */
  private readonly landerImg = Object.assign(new Image(), { src: versioned('/assets/buildings/moon_lander.png') });
  /** the crew on their way home from the Moon, the command and service module, every heading (homeward.png,
   *  art/prototype/space/homeward_sheet.py: capsule.ts HOMEWARD) */
  private readonly homewardSheet: FlightSheet = {
    img: Object.assign(new Image(), { src: versioned('/assets/homeward.png') }),
    cell: 37,
    lengths: [1, 0.9, 0.8],
    nose: 10,
    tail: 10,
    flame: 17,
    half: 4.5,
  };
  /** the weather and communications satellites, every heading and side (satellite.png, art/prototype/space/satellite_sheet.py) */
  private readonly satelliteImg = Object.assign(new Image(), { src: versioned('/assets/satellite.png') });

  /** The flight drawn nearest a screen point (CSS px) that it is on, if any (its id). */
  private flightAt(x: number, y: number): string | null {
    let best: string | null = null,
      d = Infinity;
    for (const l of this.flightHits) {
      const e = Math.hypot(x - l.x, y - l.y);
      if (e <= l.r + 4 && e < d) [best, d] = [l.key, e];
    }
    return best;
  }

  /** The body drawn at a screen point (CSS px): the nearest whose disc (or dot, with a little to spare) it is on. */
  private bodyAt(x: number, y: number, touch: boolean): BodyId | null {
    const spare = touch ? PICK_PX_TOUCH : PICK_PX;
    for (const p of this.placed) if (Number.isFinite(p.x) && Math.hypot(x - p.x, y - p.y) <= p.r + (p.dot || p.r < 6 ? spare : 0)) return p.b.def.id;
    for (const n of this.rockNames) if (x >= n.x - 4 && x <= n.x + n.w + 4 && Math.abs(y - n.y) <= (touch ? 14 : 8)) return n.id;
    return null;
  }

  // ---------- picking and the card ----------
  /** Where the picked thing was drawn (CSS px), or null when it is hidden. */
  private pickedAt(): { x: number; y: number; r: number } | null {
    const p = this.picked;
    if (p?.kind === 'body') {
      const q = this.placed.find((x) => x.b.def.id === p.id);
      return q && Number.isFinite(q.x) ? { x: q.x, y: q.y, r: Math.min(q.r, 400) } : null;
    }
    if (p?.kind === 'flight') return this.flightHits.find((l) => l.key === p.key) ?? null;
    if (p?.kind === 'star' && this.stars) {
      const x = this.stars.sx[p.i];
      return Number.isNaN(x) ? null : { x, y: this.stars.sy[p.i], r: this.stars.r[p.i] };
    }
    return null;
  }

  /** A ring round the picked thing, and its card beside it (to the left near the right edge); both gone while it is
   *  behind something or off the screen. */
  private placeCard(g: CanvasRenderingContext2D, dpr: number, w: number, h: number): void {
    const at = this.pickedAt();
    if (!at) {
      this.card.style.display = 'none';
      return;
    }
    if (this.picked?.kind === 'body') this.fillCard(); // (its distance changes as we move)
    // the ring marks something small among the dots; a body big on the screen needs none (it fades out as it grows)
    const ring = Math.min(1, Math.max(0, (RING_UNTIL_PX - at.r) / (RING_UNTIL_PX / 2)));
    if (ring > 0) {
      g.strokeStyle = `rgba(255,255,255,${0.7 * ring})`;
      g.lineWidth = dpr;
      g.beginPath();
      g.arc(at.x * dpr, at.y * dpr, (at.r + 5) * dpr, 0, Math.PI * 2);
      g.stroke();
    }
    const card = this.card;
    card.style.display = 'block';
    const cw = card.offsetWidth,
      ch = card.offsetHeight;
    let x: number, y: number;
    if (at.r > Math.min(w, h) * 0.25) {
      // at it (it fills much of the screen): the card in the top left corner, out of its way
      x = 12;
      y = 56;
    } else {
      x = at.x + at.r + 12;
      if (x + cw > w - 8) x = at.x - at.r - 12 - cw;
      y = at.y - 14;
      if (x < 8) {
        // no room beside it (a phone): under it, or over it
        x = Math.min(w - 8 - cw, at.x - cw / 2);
        y = at.y + at.r + 16;
        if (y + ch > h - 8) y = at.y - at.r - 16 - ch;
      }
      y = Math.max(8, Math.min(h - ch - 8, y));
    }
    card.style.transform = `translate(${Math.round(Math.max(8, x))}px, ${Math.round(y)}px)`;
  }

  /** The brightest star within a few pixels of a screen point (CSS px), or null. */
  private starAt(x: number, y: number, touch: boolean): number {
    const st = this.stars;
    return st ? brightestNear(st.sx, st.sy, st.mag, x, y, touch ? PICK_PX_TOUCH : PICK_PX) : -1;
  }

  /** Found by flying to it (a double-click), as the worlds are by going to them: from now on it is named, with its
   *  orbit (bodiesseen.ts), and a message says so. */
  /** Found already: the world on the screen always is. */
  private found(id: BodyId): boolean {
    return id === this.home || isRock(id) || hasSeen(id);
  }
  private discover(id: BodyId): void {
    if (this.found(id) || !see(id)) return;
    this.select({ kind: 'body', id });
    this.host.discovered?.(bodyInText(id));
  }

  /** Pick a star, body or flight (or nothing) and show its card. */
  private select(p: SkyPick | null): void {
    this.picked = p;
    this.fillCard();
    if (!p) this.card.style.display = 'none';
    this.invalidate();
  }

  /** What the card says about the picked star (from the catalogue, stars-info.json), body or flight. */
  private fillCard(): void {
    const p = this.picked,
      card = this.card;
    card.replaceChildren();
    if (!p) return;
    const line = (text: string, dim = false): HTMLDivElement => {
      const d = document.createElement('div');
      d.textContent = text;
      if (dim) d.style.color = '#8f96a8';
      card.append(d);
      return d;
    };
    const title = (text: string, colour: string): void => {
      const d = line(text);
      Object.assign(d.style, { color: '#fff', fontWeight: 'bold' });
      const swatch = document.createElement('span');
      Object.assign(swatch.style, { display: 'inline-block', width: '8px', height: '8px', borderRadius: '50%', background: colour, marginRight: '6px' });
      d.prepend(swatch);
    };
    if (p.kind === 'flight') {
      const l = this.flightHits.find((x) => x.key === p.key);
      if (!l) return;
      const m = l.f,
        serverNow = Date.now() + (this.host.flights?.()?.offset ?? 0);
      const km = (n: number): string => `${Math.round(n).toLocaleString('en-US')} km`;
      const when = (t: number): string =>
        new Date(t - serverNow + Date.now()).toLocaleString(undefined, { weekday: 'short', hour: '2-digit', minute: '2-digit' });
      const share = (from: number, to: number): string => {
        const pct = Math.max(0, Math.min(100, ((serverNow - from) / Math.max(1, to - from)) * 100));
        return copy.space.card.way(pct < 10 ? pct.toFixed(1) : Math.floor(pct));
      };
      const earth = this.sys.get('earth')?.pos,
        moon = this.sys.get('moon')?.pos,
        planet = isPlanetKind(m.kind) ? this.sys.get(planetOf(m.kind))?.pos : undefined;
      const following = this.focus.kind === 'flight' && this.focus.key === p.key;
      if (m.drop) {
        const from = m.drop.at - DROP_MS;
        title(copy.space.card.sLander(m.cityName, m.drop.n > 1 ? ` ${m.drop.n}` : '', false), '#ffe2a8');
        if (serverNow >= from) line(`${PHASE_NAMES.descent} · ${share(from, m.drop.at)}`);
        if (planet) line(copy.space.card.aboveVenus(km(Math.max(0, len(sub(l.at, planet)) - BODY.venus.r))));
        line(copy.space.card.touchdownIn(fmtDuration(m.drop.at - serverNow)));
        line(copy.space.card.landsMayor(when(m.drop.at), m.mayor), true);
        if (!following) line(copy.space.card.doubleClickFollowIt, true);
        return;
      }
      if (m.kind !== 'lander') {
        // the probe, a satellite, crew in orbit, what flies to a planet
        const stage = flightStage(m, serverNow),
          toMars = TO_MARS.has(m.kind) && toPlanet(m) && serverNow >= cruiseStart(m);
        if ((m.kind === 'venus' || m.kind === 'venusprobe') && planet && toPlanet(m) && serverNow >= cruiseStart(m)) {
          title(`${m.cityName}’s ${missionLower(m.kind)}`, m.color);
          if (stage === 'up') {
            line(copy.space.card.onItsWayToVenus(share(m.launchAt, m.arriveAt)));
            if (earth) line(copy.space.card.fromEarth(km(Math.max(0, len(sub(l.at, earth)) - EARTH_KM))));
            line(copy.space.card.toVenus(km(Math.max(0, len(sub(l.at, planet)) - BODY.venus.r))));
            line(copy.space.card.atVenusIn(fmtDuration(m.arriveAt - serverNow)));
          } else {
            line(m.kind === 'venus' ? copy.space.card.shipRoundVenus : copy.space.card.atWorkRoundVenus);
            line(copy.space.card.aboveVenus(km(Math.max(0, len(sub(l.at, planet)) - BODY.venus.r))));
            if (m.kind === 'venusprobe') {
              line(copy.space.card.atWorkSinceMayor(true, true, when(m.arriveAt), m.mayor), true);
              if (!following) line(copy.space.card.doubleClickFollowIt, true);
              return;
            }
          }
          line(copy.space.card.mayor(m.mayor), true);
          if (!following) line(copy.space.card.doubleClickFollowIt, true);
          return;
        }
        if (m.kind !== 'mars' && MISSIONS[m.kind].researchOnly && planet && toPlanet(m) && serverNow >= cruiseStart(m)) {
          const body = planetOf(m.kind),
            name = bodyInText(body),
            high = km(Math.max(0, len(sub(l.at, planet)) - BODY[body].r));
          title(`${m.cityName}’s ${missionLower(m.kind)}`, m.color);
          if (stage === 'up') {
            line(copy.space.card.onItsWayTo(name, share(m.launchAt, m.arriveAt)));
            if (earth) line(copy.space.card.fromEarth(km(Math.max(0, len(sub(l.at, earth)) - EARTH_KM))));
            line(copy.space.card.toBody(high, name));
            line(copy.space.card.atBodyIn(name, fmtDuration(m.arriveAt - serverNow)));
          } else {
            line(copy.space.card.atWorkRound(name));
            line(copy.space.card.aboveBody(high, name));
          }
          line(copy.space.card.atWorkSinceMayor(stage === 'there', true, when(m.arriveAt), m.mayor), true);
          if (!following) line(copy.space.card.doubleClickFollowIt, true);
          return;
        }
        title(`${m.cityName}’s ${missionLower(m.kind)}`, m.color);
        // (a Mars rover on its way down)
        const down = m.marsLand && serverNow >= m.marsLand.at - MARS_ENTRY_MS ? m.marsLand : null;
        if (down) line(`${PHASE_NAMES.descent} · ${share(down.at - MARS_ENTRY_MS, down.down)}`);
        else
          line(
            stage === 'up'
              ? (toMars ? copy.space.card.onItsWayToMars : copy.space.card.onItsWayUp)(share(m.launchAt, m.arriveAt))
              : stage === 'home'
                ? m.marsUp && serverNow < m.endAt! - homeEntryMs(m)
                  ? copy.marsBase.crew.homeIn
                  : copy.space.card.reEnteringAtmosphere
                : m.kind === 'mars'
                  ? copy.space.card.atWorkRoundMars
                  : m.kind === 'probe'
                    ? copy.space.card.inOrbitBeeping
                    : MISSIONS[m.kind].satellite
                      ? copy.space.card.atWorkInOrbit
                      : copy.space.card.inOrbitOnly,
          );
        if (m.marsUp && earth) {
          const high = km(Math.max(0, len(sub(l.at, earth)) - EARTH_KM));
          line(serverNow < m.endAt! - homeEntryMs(m) ? copy.space.card.toBody(high, bodyInText('earth')) : copy.space.card.upFromEarth(high));
        } else if (TO_MARS.has(m.kind) && planet && (toMars || stage === 'there')) {
          if (stage === 'up' && earth) line(copy.space.card.fromEarth(km(Math.max(0, len(sub(l.at, earth)) - EARTH_KM))));
          line(copy.space.card.aboveMars(km(Math.max(0, len(sub(l.at, planet)) - BODY.mars.r)), stage === 'there'));
          if (m.marsLand) line(copy.space.card.touchdownIn(fmtDuration(Math.max(0, m.marsLand.down - serverNow))));
        } else if (earth) line(copy.space.card.upFromEarth(km(Math.max(0, len(sub(l.at, earth)) - EARTH_KM))));
        if (m.crew) line(copy.space.card.crewAboard(m.crew));
        if (m.kind === 'asteroid') line(copy.asteroid.flight.hitsIn(fmtDuration(m.arriveAt - serverNow)));
        else if (stage === 'up') line(copy.space.card.atMarsInOrbitIn(TO_MARS.has(m.kind), fmtDuration(m.arriveAt - serverNow)));
        else if (stage === 'there' && m.leaveAt !== null) line(copy.space.card.reEntersHeadsHomeIn(m.kind === 'probe', fmtDuration(m.leaveAt - serverNow)));
        else if (stage === 'home' && m.endAt !== null) line(copy.space.card.splashdownIn(fmtDuration(m.endAt - serverNow)));
        line(
          m.marsUp ? copy.space.card.mayor(m.mayor) : copy.space.card.atWorkSinceMayor(stage === 'there', m.leaveAt === null, when(m.arriveAt), m.mayor),
          true,
        );
        if (!following) line(copy.space.card.doubleClickFollowIt, true);
        return;
      }
      const f = missionFlight(m, serverNow);
      const end = m.cx === null && !m.home ? arrivesAt(m) : m.arriveAt; // (one with no plot yet: to the Moon)
      title(copy.space.card.sLander(m.cityName, (m.n ?? 1) > 1 ? ` ${m.n}` : '', m.home), m.home ? '#cfe6ff' : '#ffe2a8');
      line(`${PHASE_NAMES[f.phase]} · ${share(m.launchAt, end)}`);
      line(`${f.kmS.toFixed(2)} km/s (${Math.round(f.kmS * 3600).toLocaleString('en-US')} km/h)`);
      if (earth && !m.hop) line(copy.space.card.upFromEarth(km(Math.max(0, len(sub(l.at, earth)) - EARTH_KM))));
      if (moon) line(copy.space.card.moon(km(Math.max(0, len(sub(l.at, moon)) - MOON_R_KM))));
      if (m.home) {
        if (m.crew) line(copy.space.card.crewAboard(m.crew));
        if (shownHe3(m.goods?.he3)) line(copy.space.card.he3Aboard(fmtHe3(shownHe3(m.goods?.he3))));
        else if (!m.crew) line(copy.space.card.noOneAboard);
        line(copy.space.card.landerSplashdownIn(fmtDuration(m.arriveAt - serverNow)));
        line(copy.space.card.atSeaMayor(when(m.arriveAt), m.mayor), true);
      } else if (awaitingSite(m, serverNow)) {
        line(copy.space.card.orbitingUntilItsMayorPicks);
        line(copy.space.card.mayor(m.mayor), true);
      } else if (m.cx === null) {
        line(copy.space.card.atMoonIn(fmtDuration(arrivesAt(m) - serverNow)));
        line(copy.space.card.arrivesMayor(when(arrivesAt(m)), m.mayor), true);
      } else {
        line(copy.space.card.touchdownIn(fmtDuration(m.arriveAt - serverNow)));
        line(copy.space.card.landsMayor(when(m.arriveAt), m.mayor), true);
      }
      if (!following) line(copy.space.card.doubleClickFollowIt, true);
      return;
    }
    if (p.kind === 'body') {
      const b = this.sys.get(p.id);
      if (!b) return;
      const def = b.def;
      title(def.name, def.colour);
      if (isRock(def.id)) {
        const earth = this.sys.get('earth')!;
        line(copy.space.card.kmAcross(roughly(def.r * 2)));
        line(copy.space.card.fromEarth(distanceText(Math.max(0, len(sub(b.pos, earth.pos)) - earth.def.r))));
        if (!(this.focus.kind === 'body' && this.focus.id === def.id)) line(copy.space.card.doubleClickFlyThere, true);
        return;
      }
      line(
        def.kind === 'star'
          ? copy.space.card.starG2vYellowMainSequence
          : def.kind === 'planet'
            ? copy.space.card.planet
            : copy.space.card.moonOf(bodyInText(def.parent!)),
      );
      line(copy.space.card.kmAcross(roughly(def.r * 2)));
      line(copy.space.card.fromHere(distanceText(Math.max(0, len(sub(b.pos, this.cam.pos)) - def.r))));
      if (def.period) line(copy.space.card.orbitsEvery(def.parent ? bodyInText(def.parent) : null, periodText(def.period)));
      if (def.day && def.kind !== 'moon') line(copy.space.card.spinsBackwardsOnceEvery(def.day, periodText(Math.abs(def.day) / 24)));
      if (def.id === this.home) line(copy.space.card.thisWorld, true);
      if (!this.found(def.id)) line(copy.space.card.doubleClickFlyThereAnd, true);
      else if (!(this.focus.kind === 'body' && this.focus.id === def.id)) line(copy.space.card.doubleClickFlyThere, true);
      else if (def.id !== 'sun') {
        // seen from here: its direction among the stars from this world (the sky's coordinates)
        const home = this.sys.get(this.home);
        if (home && def.id !== this.home) line(raDecText(unitVec(sub(b.pos, home.pos))), true);
      }
      return;
    }
    const st = this.stars;
    if (!st) return;
    const i = p.i,
      mag = st.mag[i],
      colour = `rgb(${starRgb(Number.isNaN(st.bv[i]) ? 0.6 : st.bv[i]).join(',')})`;
    const info = this.starInfo?.stars[i];
    if (!info) {
      title(copy.space.card.star, colour);
      line(copy.space.card.magnitude(signed(mag, 2)));
      line('…', true);
      if (!this.starInfoAsked) this.loadStarInfo();
      return;
    }
    const [hr, bayer, flam, con, sp, plx, name] = info;
    const [conName, gen] = this.starInfo!.cons[con] ?? [con, con];
    const ids = [bayer ? `${bayer} ${gen}` : '', flam ? `${flam} ${gen}` : '', `HR ${hr}`].filter(Boolean);
    title(name || ids.shift()!, colour);
    if (ids.length) line(ids.join(' · '));
    line(copy.space.card.starIn(conName, signed(mag, 2)));
    if (sp) {
      const d = describeSpectrum(sp);
      line(d.colour || d.kind ? `${sp}: ${[d.colour, d.kind || 'star'].filter(Boolean).join(' ')}` : sp);
    }
    if (plx >= MIN_PARALLAX) line(copy.space.card.aboutLightYearsAway(roughly(LY_PER_PC / plx)));
    else if (plx > 0) line(copy.space.card.moreThanLightYearsAway(roughly(LY_PER_PC / MIN_PARALLAX)));
    line(raDecText([st.dir[i * 3], st.dir[i * 3 + 1], st.dir[i * 3 + 2]]), true);
  }

  /**
   * The star catalogue, once: a direction, magnitude, size and colour for each star (brighter: bigger and whiter-hot).
   * The colours are rounded (B-V to a tenth, the alpha to a tenth) into a few dozen buckets, one fill each.
   */
  private loadStars(): void {
    this.starsAsked = true;
    void fetch(versioned('/assets/stars.json'))
      .then((r) => r.json() as Promise<{ stars: [number, number, number, number | null][] }>)
      .then(({ stars }) => {
        const n = stars.length,
          dir = new Float32Array(n * 3),
          mag = new Float32Array(n),
          bv = new Float32Array(n),
          r = new Float32Array(n),
          bucket = new Uint16Array(n),
          styles: string[] = [],
          seen = new Map<string, number>();
        stars.forEach(([ra, dec, m, b], i) => {
          dir.set(skyUnit(ra, dec), i * 3);
          mag[i] = m;
          bv[i] = b ?? NaN;
          r[i] = Math.max(0.5, Math.min(2.8, 0.5 + (6 - m) * 0.33)); // (radius, CSS px: magnitude 6 to Sirius)
          const a = Math.round(Math.max(0.3, Math.min(1, 0.3 + (6 - m) * 0.14)) * 10) / 10;
          const style = `rgba(${starRgb(Math.round((b ?? 0.6) * 10) / 10).join(',')},${a})`;
          let k = seen.get(style);
          if (k === undefined) seen.set(style, (k = styles.push(style) - 1));
          bucket[i] = k;
        });
        const order = new Uint32Array(n).map((_, i) => i).sort((p, q) => bucket[p] - bucket[q] || p - q);
        const sx = new Float32Array(n).fill(NaN);
        this.stars = { dir, mag, bv, r, bucket, styles, order, sx, sy: sx.slice() };
        this.invalidate();
      })
      .catch(() => {
        /* no stars: the sky stays dark */
      });
  }

  /** The stars' names and details (stars-info.json), the first time one is clicked. */
  private loadStarInfo(): void {
    this.starInfoAsked = true;
    void fetch(versioned('/assets/stars-info.json'))
      .then((r) => r.json() as Promise<StarInfo>)
      .then((info) => {
        this.starInfo = info;
        if (this.picked?.kind === 'star') {
          this.fillCard();
          this.invalidate();
        }
      })
      .catch(() => {
        this.starInfoAsked = false; // (asked again on the next click)
      });
  }

  /** The layer over the bodies (sized and cleared once a frame): names, orbits, the landers, the other players. */
  private marksLayer(W: number, H: number, clear = false): CanvasRenderingContext2D {
    const c = this.marks;
    if (c.width !== W || c.height !== H) {
      c.width = W;
      c.height = H;
    }
    const g = c.getContext('2d')!;
    if (clear) g.clearRect(0, 0, W, H);
    return g;
  }

  /** Other players: a dot where each points (or looks, without a cursor) and their name, on the near side only. */
  private drawMarks(g: CanvasRenderingContext2D, dpr: number): void {
    const now = performance.now();
    const marks = this.presence?.markers(now) ?? [];
    if (!marks.length || this.pageRadius() < 30) return;
    g.save();
    g.font = `${Math.round(11 * dpr)}px ui-monospace, Menlo, Consolas, monospace`;
    g.textBaseline = 'middle';
    for (const m of marks) {
      const s = this.project(m.hasCursor && m.cx !== undefined ? m.cx + 0.5 : m.x, m.hasCursor && m.cy !== undefined ? m.cy + 0.5 : m.y);
      if (!s) continue;
      const x = s.x * dpr,
        y = s.y * dpr;
      g.globalAlpha = Math.min(1, s.facing / 0.15); // fading out towards the edge, round the back
      const r = 3.5 * dpr,
        colour = m.p.color || '#ffffff';
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.beginPath();
      g.arc(x, y, r + 1.5 * dpr, 0, Math.PI * 2);
      g.fill();
      g.fillStyle = colour;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fill();
      // the name in a small dark chip, as on the flat map
      const label = presenceLabel(m.p),
        pad = 5 * dpr,
        ch = 16 * dpr;
      const cw = g.measureText(label).width + pad * 2,
        cx = x + 8 * dpr,
        cy = y - 19 * dpr;
      g.fillStyle = 'rgba(8,10,16,0.78)';
      g.beginPath();
      g.roundRect(cx, cy, cw, ch, 3 * dpr);
      g.fill();
      g.fillStyle = colour;
      g.fillText(label, cx + pad, cy + ch / 2 + 0.5);
    }
    g.restore();
    if (this.presence?.animating(now)) this.invalidate();
  }

  /** This world's ball now: its centre (km from the sun), radius and axes. */
  private pageBall(): { c: number[]; R: number; F: number[] } | null {
    const b = this.sys.get(this.home);
    return b ? { c: b.pos, R: b.def.r, F: this.frameOf(this.home, sunNow()) } : null;
  }

  /** Where tile (tx, ty) of this world is on screen (CSS px), and how squarely it faces us (0 at the edge); null round
   *  the back, behind something or off the screen. (The inverse of pick.) */
  private project(tx: number, ty: number): { x: number; y: number; facing: number } | null {
    const ball = this.pageBall();
    if (!ball) return null;
    const n = applyFrame(ball.F, unitOf({ lat: (0.5 - ty / WORLD_H) * 180, lon: (tx / WORLD_W) * 360 - 180 }), true);
    const p = add(ball.c, n, ball.R);
    const toCam = sub(this.cam.pos, p);
    const facing = dot(n, toCam) / (len(toCam) || 1);
    if (facing < 0.02) return null;
    const s = this.place(p, false);
    return s ? { x: s.x, y: s.y, facing } : null;
  }

  /** The tile of this world under a screen point (CSS px), or null off it (or behind something nearer). */
  private pick(cx: number, cy: number): { tx: number; ty: number } | null {
    const ball = this.pageBall();
    if (!ball) return null;
    const { w, h } = this.host.cssSize();
    const c = this.cam;
    const d = unitVec(
      add(
        add(
          c.right.map((v) => v * ((cx - w / 2) / c.f)),
          c.up,
          -(cy - h / 2) / c.f,
        ),
        c.back,
        -1,
      ),
    );
    const o = sub(c.pos, ball.c);
    const b = dot(o, d),
      q = dot(o, o) - ball.R * ball.R,
      disc = b * b - q;
    if (disc < 0) return null;
    const t = -b - Math.sqrt(disc);
    if (t <= 0) return null;
    const hit = add(o, d, t);
    if (this.hidden(sub(add(ball.c, hit), c.pos), t)) return null;
    const n = applyFrame(ball.F, unitVec(hit));
    const lat = Math.asin(Math.max(-1, Math.min(1, n[1]))),
      lon = Math.atan2(n[0], n[2]);
    return { tx: ((lon + Math.PI) / (2 * Math.PI)) * WORLD_W, ty: (0.5 - lat / Math.PI) * WORLD_H };
  }

  /** The tile of this world facing the camera (straight below it). */
  private facingTile(): { tx: number; ty: number } | null {
    const ball = this.pageBall();
    if (!ball) return null;
    const n = applyFrame(ball.F, unitVec(sub(this.cam.pos, ball.c)));
    const lat = Math.asin(Math.max(-1, Math.min(1, n[1]))),
      lon = Math.atan2(n[0], n[2]);
    return { tx: ((lon + Math.PI) / (2 * Math.PI)) * WORLD_W, ty: (0.5 - lat / Math.PI) * WORLD_H };
  }

  /** The flat map's zoom where zooming in on this world hands over to it (zooming out past it comes back). */
  handoverZoom(): number {
    const { w, h } = this.host.cssSize();
    return (Math.min(w, h) * HANDOVER_RADIUS * 2 * Math.PI) / WORLD_W / TILE_PX;
  }
  /** Flat-map zoom with the same scale as this world's middle in the view (tiles per CSS px at the equator). */
  private flatZoom(): number {
    if (this.atHome && !this.fly) return this.zoomAt(this.dist);
    return (this.pageRadius() * 2 * Math.PI) / WORLD_W / TILE_PX;
  }

  /** Glide on to the flat map's zoom `zoom` (as a zoom step on the flat map that crossed into the globe was). */
  glideToZoom(zoom: number): void {
    if (!this.atHome) return;
    this.distTo = this.distForZoom(zoom);
    this.glideAt = performance.now();
    this.invalidate();
  }
  /** where a zoom is gliding to (km from the focus's centre), and the last step of it */
  private distTo: number | null = null;
  private glideAt = 0;
  /** A frame of the glide; true when it handed over to the flat map (nothing more to draw). */
  private stepGlide(now: number): boolean {
    if (this.distTo === null) return false;
    const R = this.focus.kind === 'body' ? defOf(this.focus.id).r : 0;
    const dt = Math.min(100, now - this.glideAt);
    this.glideAt = now;
    const alt = Math.max(1e-3, this.dist - R),
      to = Math.max(1e-3, this.distTo - R);
    const k = 1 - Math.exp(-dt / GLIDE_MS);
    const next = Math.exp(Math.log(alt) + (Math.log(to) - Math.log(alt)) * k);
    const heading = this.distTo;
    if (Math.abs(Math.log(to / next)) < 0.004) {
      this.dist = this.distTo;
      this.distTo = null;
    } else this.dist = R + next;
    // zoomed into the flat map's scale: over to it, gliding on to where this was going
    if (this.atHome && !this.fly && this.zoomAt(this.dist) >= this.handoverZoom() * 0.999) {
      if (this.host.flatLocked?.()) {
        this.dist = this.distForZoom(this.handoverZoom()); // (as close as it comes)
        this.distTo = null;
        return false;
      }
      const c = this.middleTile();
      const goal = this.zoomAt(heading);
      this.distTo = null;
      this.host.showFlat(c.tx, c.ty, this.handoverZoom(), goal > this.handoverZoom() * 1.01 ? goal : undefined);
      return true;
    }
    return false;
  }

  /** How near we get to flight `key`: one that has landed, as near as its world's flat map takes over. */
  private nearestTo(key: string): number {
    const fs = this.host.flights?.();
    const f = fs?.list.find((x) => x.id === key);
    const now = Date.now() + (fs?.offset ?? 0),
      leg = f && groundLegAt(f, now);
    if (leg?.way !== 'down' || now < leg.to) return LANDER_NEAREST_KM;
    const { w, h } = this.host.cssSize(),
      R = BODY[leg.world].r;
    return this.distForRadius(Math.min(w, h) * HANDOVER_RADIUS, R) - R;
  }

  /** Zoom by `f` (the wheel: gliding there; `now`: at once, as a pinch follows the fingers). */
  private zoomBy(f: number, now = false): void {
    const base = this.distTo ?? this.dist;
    this.glideAt = performance.now();
    if (this.inCockpit) {
      // inside: zooming out far enough (a couple of turns of the wheel) leaves, to just behind it
      this.zoomOut = Math.min(0, this.zoomOut + Math.log(f));
      if (this.zoomOut < Math.log(0.75)) {
        this.dist = this.distTo = LANDER_NEAREST_KM;
        this.leaveCockpit();
      }
      return;
    }
    if (this.focus.kind === 'flight') {
      // zoomed in as far as it goes, and further: inside it
      if (f > 1 && base <= LANDER_NEAREST_KM * 1.001 && !this.fly) {
        this.distTo = null;
        this.enterCockpit();
        return;
      }
      this.distTo = Math.max(this.nearestTo(this.focus.key), Math.min(1e9, base / f));
      if (now) this.dist = this.distTo;
      this.invalidate();
      return;
    }
    // towards the ground or away from it: by the height above it, so that close by it slows down (gliding there;
    // past the hand-over, on this world, the flat map takes over: stepGlide)
    const R = defOf(this.focus.id).r;
    const page = this.atHome;
    const alt = Math.max(R * MIN_ALT * (page ? 0.01 : 1), (base - R) / f);
    this.distTo = Math.min(MAX_DIST_KM, R + alt);
    // (space closed to us: no further out than this world filling a good part of the screen; quietly, no hint)
    if (page && f < 1) {
      const { w, h } = this.host.cssSize();
      const most = Math.max(this.dist, this.distForRadius(Math.min(w, h) * LOCKED_RADIUS, R));
      if (this.distTo > most && this.host.spaceLocked?.(false)) this.distTo = most;
    }
    if (now) this.dist = this.distTo; // (stepGlide hands over to the flat map, if it comes to that)
    this.invalidate();
  }

  private bindInput(): void {
    const c = this.canvas;
    const pointers = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    c.addEventListener('pointerdown', (e) => {
      this.spinning = false;
      if (this.cockpit.onPanel(e.clientX, e.clientY)) return; // (the panel: its buttons click, it doesn't drag)
      c.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      c.style.cursor = 'grabbing';
      if (pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        pinch = Math.hypot(a.x - b.x, a.y - b.y);
      }
    });
    c.addEventListener('pointermove', (e) => {
      if (e.pointerType === 'mouse') {
        this.hover = { x: e.clientX, y: e.clientY };
        this.hoverOrbiterAt(e.clientX, e.clientY);
        this.onView?.();
      }
      const p = pointers.get(e.pointerId);
      if (!p) return;
      if (pointers.size === 2) {
        p.x = e.clientX;
        p.y = e.clientY;
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        if (pinch > 0) this.zoomBy(d / pinch, true);
        pinch = d;
        return;
      }
      const dx = e.clientX - p.x,
        dy = e.clientY - p.y;
      p.x = e.clientX;
      p.y = e.clientY;
      const side = Math.min(this.host.cssSize().w, this.host.cssSize().h);
      if (this.fly) return;
      if (this.inCockpit) {
        // inside: the view turns as if the sky were dragged
        this.lookYaw += dx / (side * 0.6);
        this.lookPitch = Math.max(-1.45, Math.min(1.45, this.lookPitch + dy / (side * 0.6)));
        this.invalidate();
        return;
      }
      if (this.focus.kind === 'flight') {
        // following a flight: the view swings round it
        this.yaw -= dx / (side * 0.3);
        this.pitch = Math.max(-1.4, Math.min(1.4, this.pitch + dy / (side * 0.3)));
        this.invalidate();
        return;
      }
      // round the body: by its size on screen (zoomed far out, as at a fifth of the screen, not wildly faster)
      const r = Math.max(this.radiusAt(this.dist, defOf(this.focus.id).r), side * 0.2);
      this.lon -= dx / r;
      this.lat = Math.max(-1.45, Math.min(1.45, this.lat + dy / r));
      this.invalidate();
    });
    const up = (e: PointerEvent) => {
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = 0;
      if (!pointers.size) c.style.cursor = 'grab';
    };
    c.addEventListener('pointerleave', () => {
      this.hover = null;
      this.hoverOrbiterAt(null, null);
      this.onView?.();
    });
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        this.spinning = false;
        this.zoomBy(Math.exp(-e.deltaY * 0.0015));
      },
      { passive: false },
    );
    // a click (or tap) on a body, a flight or a star shows what it is, a click anywhere else puts that away; the pointer
    // shows what can be clicked.
    // (This world itself, big on the screen, is the ground: clicks on it put the card away.)
    let downAt: { x: number; y: number } | null = null,
      touch = false;
    const bodyPick = (x: number, y: number, t: boolean): BodyId | null => {
      const id = this.bodyAt(x, y, t);
      if (id === this.home && this.pageRadius() > 40) return null;
      return id;
    };
    c.addEventListener('pointerdown', (e) => {
      downAt = { x: e.clientX, y: e.clientY };
      touch = e.pointerType !== 'mouse';
    });
    c.addEventListener('pointermove', (e) => {
      if (!pointers.size && this.cockpit.onPanel(e.clientX, e.clientY)) c.style.cursor = this.cockpit.hit(e.clientX, e.clientY) ? 'pointer' : 'default';
      else if (!pointers.size)
        c.style.cursor =
          this.flightAt(e.clientX, e.clientY) || (!this.inCockpit && (bodyPick(e.clientX, e.clientY, false) || this.starAt(e.clientX, e.clientY, false) >= 0))
            ? 'pointer'
            : 'grab';
    });
    c.addEventListener('click', (e) => {
      const moved = downAt ? Math.hypot(e.clientX - downAt.x, e.clientY - downAt.y) : 0;
      if (moved >= 6) return; // (a drag)
      if (this.cockpit.onPanel(e.clientX, e.clientY)) {
        const b = this.cockpit.hit(e.clientX, e.clientY);
        if (b) this.pressCockpit(b);
        return;
      }
      if (this.inCockpit) return; // (no cards in there)
      const craft = this.flightAt(e.clientX, e.clientY);
      if (craft) return void (this.host.picked?.(craft) || this.select({ kind: 'flight', key: craft }));
      const body = bodyPick(e.clientX, e.clientY, touch);
      if (body) return this.select({ kind: 'body', id: body });
      const star = this.bodyAt(e.clientX, e.clientY, false) ? -1 : this.starAt(e.clientX, e.clientY, touch);
      this.select(star >= 0 ? { kind: 'star', i: star } : null);
    });
    c.addEventListener('dblclick', (e) => {
      // a flight: the camera follows it (a lander followed: from inside; another seen from inside: out, to follow it)
      const craft = this.flightAt(e.clientX, e.clientY);
      if (this.inCockpit) {
        if (!craft || (this.focus.kind === 'flight' && this.focus.key === craft)) return; // (else only the panel's buttons)
        this.inCockpit = false;
      }
      if (craft && this.focus.kind === 'flight' && this.focus.key === craft && !this.fly) return this.enterCockpit();
      if (craft) return this.follow(craft);
      // a body: fly there (this world, the camera round it: a double-click on its ground opens the flat map there)
      const body = this.bodyAt(e.clientX, e.clientY, touch);
      const onFocus = body && this.focus.kind === 'body' && this.focus.id === body;
      // (beyond this world: with an observatory, setFocus says so)
      if (body && body !== this.home && !this.host.spaceLocked?.(false)) this.discover(body);
      if (body && !onFocus) {
        this.setFocus({ kind: 'body', id: body });
        return;
      }
      if (body === this.home) {
        const t = this.pick(e.clientX, e.clientY);
        if (t && !this.host.flatLocked?.()) this.host.showFlat(t.tx, t.ty, Math.max(this.flatZoom() * 4, 0.06));
        return;
      }
      // following a flight: a double-click on nothing lets go (back round this world)
      if (!body && this.focus.kind === 'flight') this.setFocus({ kind: 'body', id: this.home });
    });
  }
}

const IDENTITY = [1, 0, 0, 0, 1, 0, 0, 0, 1];
/** 3x3 matrices as nine numbers, rows. */
function mul3(a: readonly number[], b: readonly number[]): number[] {
  const r = new Array<number>(9);
  for (let i = 0; i < 3; i++) for (let j = 0; j < 3; j++) r[i * 3 + j] = a[i * 3] * b[j] + a[i * 3 + 1] * b[3 + j] + a[i * 3 + 2] * b[6 + j];
  return r;
}
const transpose3 = (m: readonly number[]): number[] => [m[0], m[3], m[6], m[1], m[4], m[7], m[2], m[5], m[8]];
/** Rows -> the column-major order GLSL reads a mat3 in. */
const colMajor = transpose3;
