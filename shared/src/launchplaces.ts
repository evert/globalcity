// The places a city launches to, one table for the Launch panel and the server's checks: what a rocket there costs in
// money, steel and hydrogen, what it carries, and where it shows.
import { MARS_BASE, MOON_BASE, type BaseWorld } from './baseworld.ts';
import { copy } from './copy/index.ts';
import { fuelKg } from './fuel.ts';
import { manifestTonnes, type Manifest } from './lunar.ts';
import { isDeepSpaceTarget, isPlanetKind, MISSION_KINDS, MISSIONS, missionsShown, planetOf, type MissionKind, type SpaceProgram } from './missions.ts';
import { BODIES, BODY, type BodyId } from './solar.ts';
import { ROCKET_STEEL_T, type RocketSize } from './steel.ts';

/** A tab of the Launch panel. */
export interface LaunchRegion {
  id: string;
  name: string;
  /** its picture: the first of these there is a place at, else the first place's body */
  faces: readonly BodyId[];
  /** many bodies, one mission each: tiles, not rows */
  grid?: true;
}
export interface LaunchPlace {
  id: string;
  /** null: not shown (the Moon's research probe) */
  region: string | null;
  /** the body it is on, or round */
  body: BodyId;
  name: string;
  /** the mission its rocket flies as (by its crew) */
  flies(crew: number): MissionKind;
  /** a load to pack, by these rules (payload, seats and what each weighs, goods, modules); none: a fixed mission */
  pack?: BaseWorld;
  /** what a fixed mission weighs, tonnes */
  weightT: number;
  price: number;
  size: RocketSize;
  /** its rocket's steel, tonnes, where it isn't its size's */
  steelT?: number;
  /** km/s from Earth orbit */
  dv: number;
  /** is its mayor told of it (why it can't go now, if so: SpaceProgram.cant)? */
  shown(space: SpaceProgram | null): boolean;
  /** a load: can it be packed yet (else it shows among the missions, locked)? */
  open(space: SpaceProgram | null): boolean;
}

const R = copy.moonPanel.launchPanel.places;
export const LAUNCH_REGIONS: LaunchRegion[] = [
  // (while one is on its way: asteroid.ts. Its face: Deimos, a rock too)
  { id: 'asteroid', name: copy.asteroid.space.name, faces: ['deimos'] },
  { id: 'orbit', name: R.orbit, faces: ['earth'] },
  { id: 'moon', name: R.moon, faces: ['moon'] },
  { id: 'mars', name: R.mars, faces: ['mars'] },
  { id: 'venus', name: R.venus, faces: ['venus'] },
  { id: 'deep', name: R.deep, faces: ['saturn', 'jupiter', 'neptune', 'uranus', 'mercury', 'titan'], grid: true },
];

/** On the Moon; on Mars, slowed by its air. */
const TO_MOON = 5.9,
  TO_MARS = 4.4;
/** Into orbit round each body (a moon's as its planet's). */
const TO_ORBIT: Partial<Record<BodyId, number>> = { sun: 3.3, mars: 4.6, venus: 4.4, mercury: 6, moon: 4, jupiter: 7.2, saturn: 8, uranus: 8.9, neptune: 9.3 };
/** What the fixed missions weigh, tonnes (the others: 1). */
const WEIGHT_T: Partial<Record<MissionKind, number>> = { mars: 2, marsrover: 4, venusprobe: 2, venus: 8, asteroid: 4 };

/** The place mission k goes to by itself, nothing packed. */
function fixed(k: MissionKind): LaunchPlace {
  const m = MISSIONS[k],
    body: BodyId = m.earthOrbit ? 'earth' : isPlanetKind(k) ? planetOf(k) : k === 'asteroid' ? 'deimos' : 'sun';
  const deep = isDeepSpaceTarget(k);
  return {
    id: k,
    // (the solar watch probe with the Earth's: it keeps between the Sun and the Earth, a million miles out)
    region: k === 'asteroid' ? k : m.earthOrbit || k === 'sunprobe' ? 'orbit' : deep ? 'deep' : body === 'mars' || body === 'venus' ? body : null,
    body,
    name: deep ? BODY[body].name : m.name,
    flies: () => k,
    weightT: WEIGHT_T[k] ?? 1,
    price: m.price,
    // (the asteroid's: a small one, half a medium one's steel: Dec 24, the user)
    size: m.earthOrbit || k === 'asteroid' ? 'small' : 'medium',
    ...(k === 'asteroid' ? { steelT: 12 } : {}),
    dv: m.earthOrbit ? 0 : k === 'marsrover' ? TO_MARS : k === 'asteroid' ? TO_ORBIT.sun! : (TO_ORBIT[body] ?? TO_ORBIT[BODY[body].parent!] ?? 0),
    shown: (space) => missionsShown(space).includes(k),
    open: () => true,
  };
}
/** Out from the Sun, each planet's moons after it. */
const order = ({ body }: LaunchPlace): number => {
  const at = (id: BodyId): number => BODIES.findIndex((b) => b.id === id),
    { parent } = BODY[body];
  return parent ? at(parent) + at(body) / 100 : at(body);
};
const isDeep = (p: LaunchPlace): boolean => p.region === 'deep';
const missions = MISSION_KINDS.filter((k) => k !== 'lander' && !MISSIONS[k].moonBase).map(fixed);

export const LAUNCH_PLACES: LaunchPlace[] = [
  {
    id: 'moonbase',
    region: 'moon',
    body: 'moon',
    name: copy.moonPanel.launchPanel.yourBase,
    flies: () => 'lander',
    pack: MOON_BASE,
    weightT: 0,
    price: MISSIONS.lander.price,
    size: 'heavy',
    dv: TO_MOON,
    shown: (space) => missionsShown(space).includes('lander'),
    open: (space) => (!MISSIONS.lander.needs || !!space?.done.includes(MISSIONS.lander.needs)) && !space?.research?.lander,
  },
  {
    id: 'marsbase',
    region: 'mars',
    body: 'mars',
    name: copy.moonPanel.launchPanel.yourBase,
    // (no crew aboard: a cargo rocket, which its saves and rules hang on)
    flies: (crew) => (crew ? 'marscrew' : 'marscargo'),
    pack: MARS_BASE,
    weightT: 0,
    price: MISSIONS.marscargo.price,
    size: 'heavy',
    dv: TO_MARS,
    shown: (space) => !!space && 'marscargo' in space.cant,
    open: () => true,
  },
  ...missions.filter((p) => !isDeep(p)),
  ...missions.filter(isDeep).sort((a, b) => order(a) - order(b)),
];

const BY_KIND = new Map<MissionKind, LaunchPlace>(LAUNCH_PLACES.flatMap((p) => [p.flies(0), p.flies(1)].map((k) => [k, p] as const)));
/** The place mission k's rocket goes to. */
export const launchPlace = (k: MissionKind): LaunchPlace => BY_KIND.get(k)!;
/** The places in region `id` a mayor is told of. */
export const placesIn = (id: string, space: SpaceProgram | null): LaunchPlace[] => LAUNCH_PLACES.filter((p) => p.region === id && p.shown(space));
/** The regions a mayor has places in. */
export const regionsFor = (space: SpaceProgram | null): LaunchRegion[] => LAUNCH_REGIONS.filter((r) => placesIn(r.id, space).length > 0);

/** The hydrogen a rocket to `p` burns for what it carries, kg. */
export const placeFuelKg = (p: LaunchPlace, load: Manifest = {}, crew = 0): number =>
  fuelKg(p.size, p.pack ? manifestTonnes(load, crew, p.pack) : p.weightT, p.dv);
const rocketSteelT = (p: LaunchPlace): number => p.steelT ?? ROCKET_STEEL_T[p.size];
/** All a launch to `p` takes from its city's stock: steel (t) and hydrogen (kg), what it carries of them too. */
export const launchTakes = (p: LaunchPlace, load: Manifest = {}, crew = 0): { steel: number; hydrogen: number } => ({
  steel: rocketSteelT(p) + (load.steel ?? 0),
  hydrogen: placeFuelKg(p, load, crew) + (load.hydrogen ?? 0),
});
/** May a rocket to `p` fail on its climb? All but the Moon landers. (A Mars base's starter loads don't either: launches.ts.) */
export const placeMayFail = (p: LaunchPlace): boolean => p.pack !== MOON_BASE;

/** The same, by mission. */
export const rocketSize = (k: MissionKind): RocketSize => launchPlace(k).size;
export const launchSteelT = (k: MissionKind): number => rocketSteelT(launchPlace(k));
export const mayFail = (k: MissionKind): boolean => placeMayFail(launchPlace(k));
export const launchFuelKg = (k: MissionKind, load: Manifest = {}, crew = 0): number => placeFuelKg(launchPlace(k), load, crew);
export const launchHydrogenKg = (k: MissionKind, load: Manifest = {}, crew = 0): number => launchTakes(launchPlace(k), load, crew).hydrogen;
