// Rocket fuel: a launch burns hydrogen for the weight it takes on from Earth orbit (docs/rockets.md, Fuel). The climb
// to Earth orbit is in the rocket's price. The same sum on client and server; where to and what with: launchplaces.ts.
import { addGood, type GoodsStock } from './goods.ts';

/** A hydrogen engine's exhaust (km/s), and how much of its propellant, by weight, is hydrogen: the rest is oxygen,
 *  free on the Earth. */
const EXHAUST_KMS = 4.4,
  HYDROGEN_SHARE = 1 / 7;

/** The hydrogen that takes `t` tonnes through `dv` km/s, kg, in round figures: by 100 kg, and by 10 under a tonne. */
export function fuelKg(t: number, dv: number): number {
  const kg = t * 1000 * (Math.exp(dv / EXHAUST_KMS) - 1) * HYDROGEN_SHARE;
  const step = kg < 1000 ? 10 : 100;
  return Math.round(kg / step) * step;
}

/** What a city with a spaceport is topped up to, once: at the start of all this, or with its first spaceport (Dec 23). */
export const FIRST_FUEL_KG = 12_000;
/** `stock` with at least that. */
export const withFirstFuel = (stock: GoodsStock | undefined): GoodsStock => addGood(stock, 'hydrogen', Math.max(0, FIRST_FUEL_KG - (stock?.hydrogen ?? 0)));
