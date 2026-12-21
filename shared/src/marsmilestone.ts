// The Mars base milestone (docs/mars-colony.md, stage 3): the first time a city's Mars base can take a crew (its tanks
// hold the fuel to fly everyone home, on Mars, on the way and aboard, and a powered habitat has room: server
// marsbase.ts crewReady), as the Moon base milestone (lunar.ts) is the Moon's core base. Kept for good
// (PlayerRecord.marsBase), till a fresh start. It unlocks the Mars crew rocket (missions.ts `lockedBy`) and Mars mission
// control on the Earth (tools.ts), which makes the city's industry pay MISSION_IND_TAX_BOOST more tax.
import { copy } from './copy/index.ts';
import { MISSION_IND_TAX_BOOST } from './constants.ts';

/** A milestone a mission can wait for (missions.ts MissionDef.lockedBy): its id in the city's unlocked list, its name
 *  for the lock ("🔒 Mars base"), and what earns it. */
export interface MissionMilestone {
  id: string;
  name: string;
  unlock: string;
}

const M = copy.marsBase.milestone;
export const MARSBASE_MILESTONE = {
  id: 'marsbase',
  name: M.name,
  unlock: M.unlock,
  benefits: [M.crewRocket, M.missionControl(Math.round(MISSION_IND_TAX_BOOST * 100)), M.onePerCity, M.needsPower],
} as const satisfies MissionMilestone & { benefits: readonly string[] };
