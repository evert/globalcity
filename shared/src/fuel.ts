// Rocket fuel: a launch burns hydrogen for the weight it takes on from Earth orbit (docs/rockets.md, Fuel). The climb
// to Earth orbit is in the rocket's price. The same sum on client and server.
import { MARS_BASE, MOON_BASE } from './baseworld.ts';
import { addGood, type GoodsStock } from './goods.ts';
import { manifestTonnes, type Manifest } from './lunar.ts';
import { isPlanetKind, MISSIONS, planetOf, type MissionKind, type ResearchBody } from './missions.ts';
import { BODY } from './solar.ts';

/** A hydrogen engine's exhaust (km/s), and how much of its propellant, by weight, is hydrogen: the rest is oxygen,
 *  free on the Earth. */
const EXHAUST_KMS = 4.4,
  HYDROGEN_SHARE = 1 / 7;

/** From Earth orbit to each place (km/s): on the Moon; on Mars, slowed by its air; round Mars, Venus and the Sun; round
 *  each planet the research probes go to, a moon's as its planet's. */
const TO_MOON = 5.9,
  TO_MARS = 4.4,
  TO_ORBIT: Partial<Record<ResearchBody | 'mars' | 'venus' | 'sun', number>> = {
    sun: 3.3,
    mars: 4.6,
    venus: 4.4,
    mercury: 6,
    moon: 4,
    jupiter: 7.2,
    saturn: 8,
    uranus: 8.9,
    neptune: 9.3,
  };
/** What the missions that aren't packed weigh, tonnes (the research probes: 1). */
const WEIGHT_T: Partial<Record<MissionKind, number>> = { mars: 2, marsrover: 4, venusprobe: 2, venus: 8 };

function deltaV(k: MissionKind): number {
  if (MISSIONS[k].earthOrbit) return 0;
  if (k === 'lander') return TO_MOON;
  if (k === 'marsrover' || MISSIONS[k].moonBase) return TO_MARS;
  const to = isPlanetKind(k) ? planetOf(k) : 'sun';
  return TO_ORBIT[to] ?? TO_ORBIT[(BODY[to].parent ?? to) as ResearchBody] ?? 0;
}
/** What mission k's rocket carries, tonnes: `load` and `crew`, for one that is packed. */
const payloadT = (k: MissionKind, load: Manifest, crew: number): number =>
  k === 'lander' ? manifestTonnes(load, crew, MOON_BASE) : MISSIONS[k].moonBase ? manifestTonnes(load, crew, MARS_BASE) : (WEIGHT_T[k] ?? 1);

/** The hydrogen a launch of mission k burns, kg, in round figures: by 100 kg, and by 10 under a tonne. */
export function launchFuelKg(k: MissionKind, load: Manifest = {}, crew = 0): number {
  const kg = payloadT(k, load, crew) * 1000 * (Math.exp(deltaV(k) / EXHAUST_KMS) - 1) * HYDROGEN_SHARE;
  const step = kg < 1000 ? 10 : 100;
  return Math.round(kg / step) * step;
}
/** All the hydrogen a launch takes from its city's stock: its fuel, and what it carries. */
export const launchHydrogenKg = (k: MissionKind, load: Manifest = {}, crew = 0): number => launchFuelKg(k, load, crew) + (load.hydrogen ?? 0);

/** What a city with a spaceport is topped up to, once: at the start of all this, or with its first spaceport (Dec 23). */
export const FIRST_FUEL_KG = 12_000;
/** `stock` with at least that. */
export const withFirstFuel = (stock: GoodsStock | undefined): GoodsStock => addGood(stock, 'hydrogen', Math.max(0, FIRST_FUEL_KG - (stock?.hydrogen ?? 0)));
