// Rocket fuel: a launch burns hydrogen to get the rocket up, by its size, and for the weight it takes on from Earth
// orbit (docs/rockets.md, Fuel). The same sum on client and server; where to and what with: launchplaces.ts.
import { addGood, type GoodsStock } from './goods.ts';
import type { RocketSize } from './steel.ts';

/** What a rocket burns to get up, whatever it carries, kg (Dec 24, the user: none makes no sense). */
export const LIFT_FUEL_KG: Record<RocketSize, number> = { small: 500, medium: 1000, heavy: 2000 };
/** A hydrogen engine's exhaust (km/s), and how much hydrogen goes with a tonne of its propellant: a seventh of it by
 *  weight (the rest is oxygen, free on the Earth), less a sixth for what LIFT_FUEL_KG covers, so that a full Moon
 *  lander still takes 12.1 t. */
const EXHAUST_KMS = 4.4,
  HYDROGEN_SHARE = 5 / 42;

/** The hydrogen a rocket of this `size` burns to take `t` tonnes on through `dv` km/s, kg, in round figures: by 100 kg,
 *  and by 10 under a tonne. */
export function fuelKg(size: RocketSize, t: number, dv: number): number {
  const kg = LIFT_FUEL_KG[size] + t * 1000 * (Math.exp(dv / EXHAUST_KMS) - 1) * HYDROGEN_SHARE;
  const step = kg < 1000 ? 10 : 100;
  return Math.round(kg / step) * step;
}

/** What a city with a spaceport is topped up to, once: at the start of all this, or with its first spaceport (Dec 23). */
export const FIRST_FUEL_KG = 12_000;
/** `stock` with at least that. */
export const withFirstFuel = (stock: GoodsStock | undefined): GoodsStock => addGood(stock, 'hydrogen', Math.max(0, FIRST_FUEL_KG - (stock?.hydrogen ?? 0)));
