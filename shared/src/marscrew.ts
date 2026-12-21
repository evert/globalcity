// The Mars base's crew (docs/mars-colony.md, the crew stage, Dec 20): people on Mars, the Moon's way. They come four at
// a time on crew rockets (missions.ts `marscrew`), live in powered habitats (HABITAT_CREW each), and breathe, drink and
// eat their own supplies, kept apart from the fuel tanks: what their lander brings (CREW_BRINGS_DAYS), what cargo
// rockets bring, the food greenhouses grow. Workers staff the greenhouses first, then the labs. Each crew lander on the
// ground flies up to four home on the tanks' methane and oxygen (marsbase.ts RETURN_KG a person): sent home by the
// mayor, or on their own once a supply is down to EVAC_DAYS, a lander at a time. Those left when a supply runs out are
// lost. Pure rules: the server runs them (server/src/marsbase.ts).
import { CREW_FOOD_KG_DAY, CREW_O2_KG_DAY, CREW_WATER_KG_DAY, HYDRO_FEEDS, HYDRO_WATER_KG_DAY } from './lunarlife.ts';
import { LAB_SCIENCE_PER_RESEARCHER } from './lunar.ts';
import { CREW_SEATS, RETURN_KG, type BaseMod, type BaseStock, type MarsSupplyId } from './marsbase.ts';

/** The crew a powered habitat holds (the Moon's). */
export const HABITAT_CREW = 10;
/** Days of supplies a crew lander brings for those aboard. */
export const CREW_BRINGS_DAYS = 30;
/** A cargo rocket's supply unit (kg). */
export const SUPPLY_KG = 1_000;
/** The most of each supply the base keeps (kg; more is lost). */
export const LIFE_MAX_KG = 20_000;
/** Down to this many days of a supply, a lander of crew flies home on its own (if the tanks hold their fuel). */
export const EVAC_DAYS = 3;
/** Workers a greenhouse and a lab take. */
export const GREENHOUSE_WORKERS = 1,
  LAB_WORKERS = 1;
/** A crew's needs a day, a person (kg). */
export const CREW_USE: Readonly<Record<MarsSupplyId, number>> = { water: CREW_WATER_KG_DAY, oxygen: CREW_O2_KG_DAY, food: CREW_FOOD_KG_DAY };
/** A greenhouse at full work, a day: the food it grows (kg) and the water it takes. */
export const GREENHOUSE_FOOD_KG_DAY = HYDRO_FEEDS * CREW_FOOD_KG_DAY,
  GREENHOUSE_WATER_KG_DAY = HYDRO_WATER_KG_DAY;
/** A lab's science an hour, a worker (the Moon's). */
export const LAB_SCIENCE_HOUR = LAB_SCIENCE_PER_RESEARCHER;

export type MarsLife = Record<MarsSupplyId, number>;
export const noLife = (): MarsLife => ({ water: 0, oxygen: 0, food: 0 });

/** The fuel to fly `n` home (kg). */
export const returnFuel = (n: number): { ch4: number; o2: number } => ({ ch4: RETURN_KG.ch4 * n, o2: RETURN_KG.o2 * n });
/** Do the tanks hold the fuel to fly `n` home? */
export const fuelFor = (s: Pick<BaseStock, 'ch4' | 'o2'>, n: number): boolean => {
  const f = returnFuel(n);
  return s.ch4 >= f.ch4 - 1e-6 && s.o2 >= f.o2 - 1e-6;
};
/** How many of a seats-4 lander can fly home now: the crew there, the seats, the fuel. */
export const canFlyHome = (s: Pick<BaseStock, 'ch4' | 'o2'>, crew: number): number => {
  let n = Math.min(crew, CREW_SEATS);
  while (n > 0 && !fuelFor(s, n)) n--;
  return n;
};

/** Which greenhouses and labs (ids) have their workers, from `crew` (greenhouses first). */
export function staffing(mods: readonly BaseMod[], crew: number): Set<number> {
  const out = new Set<number>();
  let left = crew;
  for (const kind of ['greenhouse', 'lab'] as const)
    for (const m of mods)
      if (m.kind === kind) {
        const w = kind === 'greenhouse' ? GREENHOUSE_WORKERS : LAB_WORKERS;
        if (left < w) return out;
        out.add(m.id);
        left -= w;
      }
  return out;
}
/** Room in the powered habitats (`work`: how hard each module worked last step). */
export const roomOf = (mods: readonly BaseMod[], work: ReadonlyMap<number, number> | Record<number, number>): number =>
  mods.filter((m) => m.kind === 'habitat' && ((work instanceof Map ? work.get(m.id) : (work as Record<number, number>)[m.id]) ?? 0) > 0).length * HABITAT_CREW;
/** What `crew` use a day, less what the greenhouses grow (`grow`: their work, summed) (kg; below 0: more is made). */
export function lifeUse(crew: number, grow: number): MarsLife {
  return {
    water: crew * CREW_USE.water + grow * GREENHOUSE_WATER_KG_DAY,
    oxygen: crew * CREW_USE.oxygen,
    food: crew * CREW_USE.food - grow * GREENHOUSE_FOOD_KG_DAY,
  };
}
/** A step of the crew's life (`hours` long): their supplies used, the greenhouses' food grown (changed in place). */
export function lifeStep(life: MarsLife, crew: number, grow: number, hours: number): void {
  const u = lifeUse(crew, grow);
  for (const k of ['water', 'oxygen', 'food'] as const) life[k] = Math.max(0, Math.min(LIFE_MAX_KG, life[k] - (u[k] * hours) / 24));
}
/** Days till the crew's first supply runs out (0: one is out, or they have no room in a powered habitat; null: none
 *  runs out, or no crew). */
export function daysLeft(life: MarsLife, crew: number, grow: number, room: number): number | null {
  if (crew <= 0) return null;
  if (room < crew) return 0;
  const u = lifeUse(crew, grow);
  let d: number | null = null;
  for (const k of ['water', 'oxygen', 'food'] as const) if (u[k] > 1e-9) d = Math.min(d ?? Infinity, life[k] / u[k]);
  return d;
}
