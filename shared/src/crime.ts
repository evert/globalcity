// Crime: a city's crime level (0..1) grows with its population (CRIME_PER_POP); a powered city hall and police
// stations near its homes bring it down. From moderate (CRIME_MODERATE: 15,000 people without police) it bites, the
// harder the higher it goes: fewer people want to move in (CRIME_DRAG off residential demand), some taxes go unpaid
// (CRIME_TAX_LOSS), and lots outside police cover lose land value (crimeLandValueLoss: a step when moderate, two when
// high, three when severe).
import { CITYHALL_CRIME_FACTOR, CRIME_PER_POP } from './constants.ts';

/** Police take this share of their cover off crime: with 90% of homes (by residents) within reach of a powered police
 *  station crime is at most 10%, and a city hall brings it lower still. */
export const POLICE_CRIME_CUT = 1;
/** The levels: moderate from here (it starts to bite)... */
export const CRIME_MODERATE = 0.25;
/** ... high from here... */
export const CRIME_HIGH = 0.5;
/** ... and severe from here. */
export const CRIME_SEVERE = 0.8;
/** Crime starts to bite at this level... */
export const CRIME_FELT = CRIME_MODERATE;
/** ... and at the most (crime 1) takes this much off residential demand... */
export const CRIME_DRAG = 0.25;
/** ... and this share of the taxes. */
export const CRIME_TAX_LOSS = 0.15;

/** A city's crime level (0..1): `policeShare` of its homes (by residents) are within reach of a police station. */
export const crimeLevel = (population: number, cityHall: boolean, policeShare: number): number =>
  Math.min(1, population * CRIME_PER_POP) * (cityHall ? CITYHALL_CRIME_FACTOR : 1) * (1 - POLICE_CRIME_CUT * Math.max(0, Math.min(1, policeShare)));

/** How hard crime bites (0..1): 0 up to CRIME_FELT, 1 at crime 1. */
export const crimeBite = (crime: number): number => Math.max(0, crime - CRIME_FELT) / (1 - CRIME_FELT);

/** Land value steps a lot outside police cover loses at this crime level: one when moderate, two high, three severe. */
export const crimeLandValueLoss = (crime: number): number => (crime >= CRIME_SEVERE ? 3 : crime >= CRIME_HIGH ? 2 : crime >= CRIME_MODERATE ? 1 : 0);

/** A crime level in words (the game's level isn't a real-world crime rate, so it isn't shown as a percentage). */
export const crimeWord = (crime: number): 'low' | 'moderate' | 'high' | 'severe' =>
  crime >= CRIME_SEVERE ? 'severe' : crime >= CRIME_HIGH ? 'high' : crime >= CRIME_MODERATE ? 'moderate' : 'low';
