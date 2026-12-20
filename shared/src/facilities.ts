// Facilities: once a city has grown big, its residents expect a park and an elementary school near their homes.
// Judged per home (each residential lot, weighted by the people living there): a powered school (an elementary school
// within SCHOOL_RANGE of the lot's centre, or a university within UNIVERSITY_SCHOOL_RANGE), and a park within PARK_REACH, where a stadium, a Christmas tree, natural woods and water count as parks too (woods only as
// long as they stand). A home without a school stops growing past medium density; one without a park gets one step
// less land value, so cheaper buildings (in a big city, resDeclineStrength, it stops growing past FACILITY_PARK_CAP
// too, however many of the city's homes have one); and the share of homes without either drags the city's
// residential demand. A home already taller than that loses a floor now and then
// (RES_DECLINE_YEARS; big cities only, resDeclineStrength), and grows back once the school or park is there.
// It starts by peak population (like the milestones), phased in over FACILITY_RAMP people, so no city falls off a
// cliff, and a city that was already big when this came in gets FACILITY_GRACE_MONTHS before it bites in full.
// Once FACILITY_ENOUGH of its homes have one, the rest don't matter: no drag, and those homes aren't held back.
import { copy } from './copy/index.ts';
import { LOMASK, isTree, isWater, STADIUMBASE, FULLSTADIUMBASE, FOOTBALLGAME1, VBRDG0 } from './tiles.ts';
import { isParkTile } from './build.ts';
import { BIG_PARKS } from './tools.ts';
import { SCHOOL_RANGE } from './constants.ts';

/** A park, woods or water this close (Chebyshev, from a home's lot centre) counts. */
export const PARK_REACH = 6;
/** A powered university this close (Chebyshev) counts as a school for the homes around it. */
export const UNIVERSITY_SCHOOL_RANGE = 2 * SCHOOL_RANGE;
/** Residents expect a park nearby from this peak population... */
export const PARKS_FROM = 75_000;
/** ... and an elementary school (they unlock at 50,000) from this one. */
export const SCHOOLS_FROM = 100_000;
/** Each expectation comes in over this many people: none at its threshold, in full this many people later. */
export const FACILITY_RAMP = 100_000;
/** The mayor is warned this many people before each threshold. */
export const FACILITY_WARN_AHEAD = 15_000;
/** Residential demand drops by up to this much for each facility (all homes without it, in full). */
export const FACILITY_DRAG = 0.15;
/** The highest density (0..3) a home without a school grows to: medium. */
export const FACILITY_SCHOOL_CAP = 1;
/** The highest density (0..3) a home without a park grows to: one below the top, so no park, no tower. Milder than
 *  the school's cap: woods and water count as parks, so most homes that lack one sit in a dense, grey block. */
export const FACILITY_PARK_CAP = 2;
/** A home taller than its block allows now (no school, no park, smog: see the server's resSmogCap) loses one density
 *  step about once in this many game years (a chance every few game months), so a bad block thins over years. */
export const RES_DECLINE_YEARS = 2;
/** ... but only in a big city: none below this peak population (new mayors still learn to keep factories from homes),
 *  coming in over RES_DECLINE_RAMP people, in full from RES_DECLINE_FROM + RES_DECLINE_RAMP. */
export const RES_DECLINE_FROM = 500_000;
export const RES_DECLINE_RAMP = 500_000;
/** How hard the decline bites (0..1) at peak population `peak`. */
export const resDeclineStrength = (peak: number): number => Math.max(0, Math.min(1, (peak - RES_DECLINE_FROM) / RES_DECLINE_RAMP));
/** A city is told (the alert pill) when at least this share of its residents live in smog. */
export const SMOG_ALERT_SHARE = 0.1;
/** A city that was already past the thresholds when facilities came in gets this many game months to catch up. */
export const FACILITY_GRACE_MONTHS = 12;
/** Residents complain this often (game months) while a facility is missing for many homes. */
export const FACILITY_NAG_MONTHS = 24;
/** ... "many": fewer than this share of homes have it. */
export const FACILITY_NAG_BELOW = 0.7;
/** The R/C/I panel's facilities line shows a school or a park only once more than this share of homes go without
 *  one: a few homes without are the mayor's to find (the Query tool, the Facilities view). */
export const FACILITY_SHOW_WITHOUT = 0.25;

/** A city with this share of its homes covered meets the expectation: the last few homes don't count. */
export const FACILITY_ENOUGH = 0.9;

/** How far short of FACILITY_ENOUGH a city falls (0..1): 1 with no homes covered, 0 from FACILITY_ENOUGH up. */
export const facilityShortfall = (share: number): number => Math.max(0, FACILITY_ENOUGH - share) / FACILITY_ENOUGH;

/** How hard an expectation bites (0..1) at peak population `peak` for a threshold `from`. */
export const facilityStrength = (peak: number, from: number): number => Math.max(0, Math.min(1, (peak - from) / FACILITY_RAMP));

/** Custom-layer buildings that count as parks (the 2x2 parks, the Christmas tree). */
export const PARK_BUILDINGS: ReadonlySet<string> = new Set([...BIG_PARKS, 'christmastree', 'roveryard']);

/** A stadium's tile (empty or with a game on, or the game's animated cells). */
const isStadiumTile = (t: number): boolean => (t >= STADIUMBASE && t < FULLSTADIUMBASE + 16) || (t >= FOOTBALLGAME1 && t < VBRDG0);

/** Does this tile count as a park for the homes around it: a park, a stadium, standing woods (natural or planted) or
 *  water. (The 2x2 parks and the Christmas tree are on the custom layer: see PARK_BUILDINGS.) */
export const isParkLike = (v: number): boolean => isWater(v) || isTree(v) || isParkTile(v & LOMASK) || isStadiumTile(v & LOMASK);

/** "4 in 10" for a share of homes without something (rounded to tenths, at least 1 in 10). */
export const inTen = (share: number): string => copy.facilities.inTen.in10(Math.max(1, Math.round(share * 10)));
