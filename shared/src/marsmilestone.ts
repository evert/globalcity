// The Mars base milestone (docs/mars-colony.md, stage 3): the first time a city's Mars base can take a crew (its tanks
// hold the fuel to fly everyone home, on Mars, on the way and aboard, and a powered habitat has room: server
// marsbase.ts crewReady), as the Moon base milestone (lunar.ts) is the Moon's core base. Kept for good
// (PlayerRecord.marsBase), till a fresh start. It unlocks the Mars crew rocket (missions.ts `lockedBy`) and Mars mission
// control on the Earth (tools.ts), which makes the city's industry pay MISSION_IND_TAX_BOOST more tax.
import { copy } from './copy/index.ts';
import { MISSION_IND_TAX_BOOST } from './constants.ts';
import { MARS_BASE } from './baseworld.ts';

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
