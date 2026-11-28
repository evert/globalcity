// Science: universities turn money into research, and the research of every city goes into one pool shared by the
// whole world. The pool unlocks technologies in their historical order, each harder than the last; a technology is
// unlocked for every mayor at once, but its buildings keep their population milestones. Coal is where everyone
// starts; nuclear, wind, solar and offshore wind come with research.
import type { ToolId } from './tools.ts';

export interface TechDef {
  id: string;
  name: string;
  /** the year it first produced power for a grid */
  year: number;
  /** where that was */
  first: string;
  /** science the world's pool must reach (all science ever produced) */
  cost: number;
  /** the buildings it unlocks */
  tools: ToolId[];
}

/** The technologies in the order they are researched (by cost; history decides the order, the cost doubles-ish). */
export const TECHS: readonly TechDef[] = [
  { id: 'fission', name: 'Nuclear fission', year: 1954, first: 'Obninsk, USSR: the first nuclear power station on a grid', cost: 50_000, tools: ['nuclear'] },
  { id: 'wind', name: 'Wind turbines', year: 1980, first: 'Crotched Mountain, New Hampshire: the first wind farm', cost: 150_000, tools: ['windfarm'] },
  { id: 'photovoltaics', name: 'Photovoltaics', year: 1982, first: 'Hesperia, California: the first megawatt solar plant', cost: 350_000, tools: ['solar'] },
  { id: 'offshore', name: 'Offshore wind', year: 1991, first: 'Vindeby, Denmark: the first offshore wind farm', cost: 800_000, tools: ['offshore'] },
];

/** The technology a tool needs, if any. */
export const techFor = (tool: ToolId): TechDef | undefined => TECHS.find((t) => t.tools.includes(tool));
/** Technologies researched with this much science in the pool. */
export const researchedTechs = (pool: number): TechDef[] => TECHS.filter((t) => pool >= t.cost);
/** Is this tool researched (or needs no research)? */
export const isResearched = (tool: ToolId, pool: number): boolean => {
  const t = techFor(tool);
  return !t || pool >= t.cost;
};
/** The next technology to come, or null when everything is researched. */
export const nextTech = (pool: number): TechDef | null => TECHS.find((t) => pool < t.cost) ?? null;

/** University funding levels a mayor can pick (1 = the standard budget). */
export const FUNDING_LEVELS: readonly number[] = [0, 0.5, 1, 1.5, 2];
/** Science a powered university makes per simulation step at funding 1 (720 an hour at 5 s a step). */
export const SCIENCE_PER_STEP = 1;
/** Research costs this much per 12 steps (a "year" of the money constants) per funding level, on top of upkeep. */
export const RESEARCH_COST = 400;
/** Science per step at a funding level: more money helps, with diminishing returns. */
export const scienceAt = (funding: number): number => (funding > 0 ? SCIENCE_PER_STEP * Math.pow(funding, 0.75) : 0);

/** What every client knows about the world's research. */
export interface ScienceInfo {
  /** all science ever produced */
  pool: number;
  /** science per real hour over the last while (all universities) */
  perHour: number;
  /** powered universities with funding */
  universities: number;
  /** the mayors who have contributed the most science, most first */
  top: { id: string; name: string; cityName: string; science: number }[];
}
/** How many contributors the Research panel lists. */
export const SCIENCE_TOP = 10;

/** Hours until the pool reaches `cost` at `perHour`, or null when research has stalled. */
export function hoursUntil(cost: number, info: ScienceInfo): number | null {
  if (info.pool >= cost) return 0;
  return info.perHour > 0 ? (cost - info.pool) / info.perHour : null;
}

/** An unlock estimate in words: "about 5 hours", "about 3 days", "stalled: no funded universities". */
export function estimateText(cost: number, info: ScienceInfo): string {
  const h = hoursUntil(cost, info);
  if (h === 0) return 'researched';
  if (h === null) return 'stalled: no funded universities right now';
  if (h < 1) return `about ${Math.max(1, Math.round(h * 60))} minutes`;
  if (h < 48) return `about ${Math.round(h)} hour${Math.round(h) === 1 ? '' : 's'}`;
  const d = Math.round(h / 24);
  return `about ${d} days`;
}
