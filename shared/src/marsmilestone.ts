// The Mars base milestone (docs/mars-colony.md, stage 3): the first time a city's Mars base can take a crew (its tanks
// hold the fuel to fly everyone home, on Mars, on the way and aboard, and a powered habitat has room: server
// marsbase.ts crewReady), as the Moon base milestone (lunar.ts) is the Moon's core base. Kept for good
// (PlayerRecord.marsBase), till a fresh start. It unlocks the Mars crew rocket (missions.ts `lockedBy`) and Mars mission
// control on the Earth (tools.ts), which makes the city's industry pay MISSION_IND_TAX_BOOST more tax.
import { copy } from './copy/index.ts';
import { MISSION_IND_TAX_BOOST } from './constants.ts';
import { MARS_BASE } from './baseworld.ts';
import { SUSTAINED_SOLS } from './domelife.ts';
import { MODULES } from './lunar.ts';
import type { ModuleId } from './lunar.ts';
import type { ShopId } from './workshop.ts';

/** A milestone a mission can wait for (missions.ts MissionDef.lockedBy): its id in the city's unlocked list, its name
 *  for the lock ("🔒 Mars base"), and what earns it. */
export interface MissionMilestone {
  id: string;
  name: string;
  unlock: string;
}

const M = copy.marsBase.milestone;
/** One crew member's fuel home (MARS_BASE.returnFuel), as the steps say it */
const FUEL = MARS_BASE.returnFuel!;
const S = copy.marsBase.steps;
/** The steps before it (Dec 22, the user), in order, each a milestone of its own: a module at the base runs on solar
 *  power; the fuel plant made its first methane; the tanks hold one crew member's fuel home (MARS_BASE.returnFuel).
 *  Earned once each, a later one with those before it (server marsbase.ts), and kept (PlayerRecord.marsSteps: how many),
 *  as the Mars base milestone, which comes with them all. Like Fusion power, they unlock nothing. */
export const MARS_STEPS = [
  { id: 'marspower', name: S.power.name, unlock: S.power.unlock },
  { id: 'marsfuel', name: S.fuel.name, unlock: S.fuel.unlock },
  { id: 'marsreturnfuel', name: S.returnFuel.name, unlock: S.returnFuel.unlock(FUEL.methane, FUEL.oxygen) },
] as const satisfies readonly MissionMilestone[];
/** A city's Mars steps reached, of `n` (PlayerRecord.marsSteps; all of them with the Mars base milestone). */
export const marsStepIds = (n: number, base = false): string[] => MARS_STEPS.slice(0, base ? MARS_STEPS.length : n).map((s) => s.id);
export const MARSBASE_MILESTONE = {
  id: 'marsbase',
  name: M.name,
  unlock: M.unlock(FUEL.methane, FUEL.oxygen),
  benefits: [M.crewRocket, M.missionControl(Math.round(MISSION_IND_TAX_BOOST * 100)), M.onePerCity, M.needsPower],
} as const satisfies MissionMilestone & { benefits: readonly string[] };

/** A step of the ladder after it: this many people at the city's Mars base at once, each with a bed in a running habitat
 *  (LifeFlows.housed: a parked lander's don't count), and what it unlocks: a module (for the rockets' cargo, or the
 *  workshop), plots of land. */
export interface MarsPeopleStep extends MissionMilestone {
  people: number;
  module?: ModuleId;
  /** plots its base may claim, more than it had (plots.ts) */
  plots?: number;
  /** what else it unlocks, for the workshop to build */
  also?: readonly ShopId[];
  benefits: readonly string[];
  /** the lock on its module in the cargo list, its row once earned, and its news to the mayor */
  lock: string;
  unlocked: string;
  news: string;
}
const P = copy.marsBase.people;
/** The population ladder (docs/mars-colony.md), fewest first. Earned once each, a later one with those before it, and
 *  kept, whoever leaves (PlayerRecord.marsPeople: the `people` of the last one reached). */
export const MARS_PEOPLE: readonly MarsPeopleStep[] = [
  {
    id: 'marspeople8',
    people: 8,
    name: P.workshop.name,
    unlock: P.unlock(8),
    module: 'workshop',
    benefits: [P.workshop.builds, P.workshop.materials, P.workshop.crew(MODULES.workshop.workers)],
    lock: P.lock(8),
    unlocked: P.workshop.unlocked,
    news: P.workshop.news(8),
  },
  {
    id: 'marspeople16',
    people: 16,
    name: P.dome.name,
    unlock: P.unlock(16),
    module: 'dome7',
    also: ['airplant', 'freight', 'track', 'pipe'],
    benefits: [P.dome.builds, P.dome.needs],
    lock: P.lock(16),
    unlocked: P.dome.unlocked,
    news: P.dome.news(16),
  },
  {
    id: 'marspeople40',
    people: 40,
    name: P.dome11.name,
    unlock: P.unlock(40),
    module: 'dome11',
    plots: 1,
    benefits: [P.dome11.builds, P.dome11.rooms(8), P.plot.adds],
    lock: P.lock(40),
    unlocked: P.dome11.unlocked,
    news: P.dome11.news(40),
  },
];
/** The steps a city that reached `people` has. */
export const marsPeopleSteps = (people: number): readonly MarsPeopleStep[] => MARS_PEOPLE.filter((s) => s.people <= people);
/** Plots the base of a city that reached `people` may have, its first too. */
export const marsPlotsMax = (people: number): number => marsPeopleSteps(people).reduce((n, s) => n + (s.plots ?? 0), 1);
/** The step `id` (a module, or a tile of track or pipe) still waits for, in a city with these milestones (its unlocked list), or null. */
export const marsModuleLock = (id: string, unlocked: readonly string[]): MarsPeopleStep | null =>
  MARS_PEOPLE.find((s) => (s.module === id || (s.also as readonly string[] | undefined)?.includes(id)) && !unlocked.includes(s.id)) ?? null;
/** A dome has lived SUSTAINED_SOLS on what Mars makes, with nothing from the Earth used (domelife.ts isSustained). Earned
 *  once, for good (PlayerRecord.marsSustained); it unlocks nothing. */
export const SUSTAINED_MILESTONE = {
  id: 'marssustained',
  name: copy.marsBase.sustained.name,
  unlock: copy.marsBase.sustained.unlock(SUSTAINED_SOLS),
} as const satisfies MissionMilestone;
