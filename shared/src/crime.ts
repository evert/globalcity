// Crime: a city's crime level (0..1) grows with its population (CRIME_PER_POP); a powered city hall and police
// stations near its homes bring it down. Past CRIME_FELT (30,000 people without police, when police stations unlock)
// it bites, the harder the higher it goes: fewer people want to move in (CRIME_DRAG off residential demand), some
// taxes go unpaid (CRIME_TAX_LOSS), and lots outside police cover lose land value (crimeLandValueLoss).
import { CITYHALL_CRIME_FACTOR, CRIME_LAND_VALUE_THRESHOLD, CRIME_PER_POP } from './constants.ts';

/** With every home (by residents) within reach of a powered police station, crime is this much lower. */
export const POLICE_CRIME_CUT = 0.7;
/** Crime starts to bite at this level... */
export const CRIME_FELT = CRIME_LAND_VALUE_THRESHOLD;
/** ... and at the most (crime 1) takes this much off residential demand... */
export const CRIME_DRAG = 0.15;
/** ... and this share of the taxes. */
export const CRIME_TAX_LOSS = 0.1;
/** From this crime level lots outside police cover lose two land value steps (one from CRIME_LAND_VALUE_THRESHOLD). */
export const CRIME_LAND_VALUE_SEVERE = 0.8;

/** A city's crime level (0..1): `policeShare` of its homes (by residents) are within reach of a police station. */
export const crimeLevel = (population: number, cityHall: boolean, policeShare: number): number =>
  Math.min(1, population * CRIME_PER_POP) * (cityHall ? CITYHALL_CRIME_FACTOR : 1) * (1 - POLICE_CRIME_CUT * Math.max(0, Math.min(1, policeShare)));

/** How hard crime bites (0..1): 0 up to CRIME_FELT, 1 at crime 1. */
export const crimeBite = (crime: number): number => Math.max(0, crime - CRIME_FELT) / (1 - CRIME_FELT);

/** Land value steps a lot outside police cover loses at this crime level. */
export const crimeLandValueLoss = (crime: number): number => (crime >= CRIME_LAND_VALUE_SEVERE ? 2 : crime >= CRIME_LAND_VALUE_THRESHOLD ? 1 : 0);

/** A crime level in words (the game's level isn't a real-world crime rate, so it isn't shown as a percentage): high
 *  from CRIME_FELT, where it starts to bite, severe from CRIME_LAND_VALUE_SEVERE. */
export const crimeWord = (crime: number): 'low' | 'moderate' | 'high' | 'severe' =>
  crime >= CRIME_LAND_VALUE_SEVERE ? 'severe' : crime >= CRIME_FELT ? 'high' : crime >= CRIME_FELT / 2 ? 'moderate' : 'low';
