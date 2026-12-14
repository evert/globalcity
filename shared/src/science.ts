// Science: universities turn money into research, and the research of every city goes into one pool shared by the
// whole world. The pool unlocks technologies in their historical order, each harder than the last; a technology is
// unlocked for every mayor at once, but its buildings keep their population milestones. Coal and plain roads are
// where everyone starts; bike lanes, nuclear, wind, solar, offshore wind and
// the spaceport (which also needs the Moon discovered) come with research. After the spaceport, research unlocks
// missions rather than buildings (missions.ts `tech`): the satellites, the Moon base's landers and the Mars probe.
import { TOOLS, type ToolId } from './tools.ts';

export interface TechDef {
  id: string;
  name: string;
  /** the year it was first used (a power plant: first produced power for a grid); null: not yet, anywhere (`first`
   *  says what came closest) */
  year: number | null;
  /** where that was */
  first: string;
  /** science this technology takes, after the one before it */
  need: number;
  /** science the world's pool must reach (all science ever produced): the needs so far added up */
  cost: number;
  /** the buildings it unlocks */
  tools: ToolId[];
  /** what it unlocks, when that isn't (only) buildings */
  unlocks?: string;
  /** the tool whose icon shows it, when it has no tools of its own */
  icon?: ToolId;
  /** the news when it's researched, when it unlocks no buildings ("Spaceports can now launch ...") */
  news?: string;
  /** kept secret until this technology is researched: the Research panel doesn't list it before then */
  hiddenUntil?: string;
}
/** What a technology unlocks, for the news and the research dialog. */
export const techUnlocks = (t: TechDef): string => t.unlocks ?? t.tools.map((id) => TOOLS[id].name).join(', ');
/** The tool whose icon shows a technology. */
export const techIcon = (t: TechDef): ToolId => t.icon ?? t.tools[0] ?? 'university';

/** The first technology (bike lanes) takes 40,000 science: ten universities at standard funding about five and a half
 *  hours (10 x 720 an hour)... */
export const FIRST_TECH_NEED = 40_000;
/** ... and each one after it this much more science than the one before. */
export const TECH_NEED_GROWTH = 1.75;

/** The technologies in the order they are researched (each takes TECH_NEED_GROWTH times the science of the one
 *  before). Mostly history's order, but a world's progress is a place in this list: keep it (Space missions came
 *  after Offshore wind before its year was Sputnik's). */
export const TECHS: readonly TechDef[] = (() => {
  const list: Omit<TechDef, 'need' | 'cost'>[] = [
    {
      id: 'bikelanes',
      name: 'Bike lanes',
      year: 1894,
      first: 'Ocean Parkway, Brooklyn: the first designated bike path in the United States',
      tools: ['bikelane'],
    },
    { id: 'fission', name: 'Nuclear fission', year: 1954, first: 'Obninsk, USSR: the first nuclear power station on a grid', tools: ['nuclear'] },
    { id: 'wind', name: 'Wind turbines', year: 1980, first: 'Crotched Mountain, New Hampshire: the first wind farm', tools: ['windfarm'] },
    { id: 'photovoltaics', name: 'Photovoltaics', year: 1982, first: 'Hesperia, California: the first megawatt solar plant', tools: ['solar'] },
    { id: 'offshore', name: 'Offshore wind', year: 1991, first: 'Vindeby, Denmark: the first offshore wind farm', tools: ['offshore'] },
    {
      id: 'spaceflight',
      name: 'Space missions',
      year: 1957,
      first: 'Baikonur, USSR: Sputnik 1 goes up, the first satellite in orbit',
      tools: ['spaceport'],
      unlocks: 'Spaceport, and launches to the Moon from it', // (MOON_TECH)
      news: 'Cities that have found the Moon in the sky and have 600,000 people can now build a spaceport.',
    },
    // After the spaceport: missions rather than buildings (missions.ts `tech`), kept from the Research panel until
    // spaceflight is in. Append new ones here.
    {
      id: 'weathersat',
      name: 'Weather satellites',
      year: 1960,
      first: 'Cape Canaveral, Florida: TIROS-1 sends back the first pictures of clouds from orbit',
      tools: [],
      icon: 'spaceport',
      unlocks: 'Weather satellites, launched from a spaceport',
      news: 'Spaceports can now launch weather satellites.',
      hiddenUntil: 'spaceflight',
    },
    {
      id: 'commsat',
      name: 'Communications satellites',
      year: 1964,
      first: 'Cape Canaveral, Florida: Syncom 3, the first satellite in geostationary orbit, relays the Tokyo Olympics',
      tools: [],
      icon: 'spaceport',
      unlocks: 'Communications satellites, launched from a spaceport',
      news: 'Spaceports can now launch communications satellites.',
      hiddenUntil: 'spaceflight',
    },
    {
      id: 'moonbase',
      name: 'Moon base',
      year: null,
      first: 'Not built yet. The US Army’s Project Horizon planned one for 12 people in 1959; it stayed on paper',
      tools: [],
      icon: 'spaceport',
      unlocks: 'Landers that build a base on the Moon',
      news: 'Cities that have flown a crewed orbit can now send landers to build a base there.',
      hiddenUntil: 'spaceflight',
    },
    {
      id: 'spaceprobes',
      name: 'Space probes',
      year: 1965,
      first: 'Mariner 4 flies past Mars and sends back the first close pictures of another planet',
      tools: [],
      icon: 'spaceport',
      unlocks: 'A probe to Mars, launched from a spaceport',
      news: 'Spaceports can now send a probe to Mars.',
      hiddenUntil: 'spaceflight',
    },
    {
      id: 'he3',
      name: 'Helium 3 mining',
      year: null,
      first: 'Not done yet. Apollo 11’s samples (1969) showed that the Moon’s dust holds helium 3 from the solar wind',
      tools: [],
      icon: 'spaceport',
      unlocks: 'The helium 3 mine, a Moon base module',
      news: 'Moon bases can now mine helium 3, and landers fly it home.',
      hiddenUntil: 'spaceflight',
    },
    {
      id: 'fusion',
      name: 'Fusion power',
      year: null,
      first: 'Not on a grid yet. In 2022 the National Ignition Facility in California got more energy out of a fusion shot than its lasers put in',
      tools: ['fusion'],
      news: 'Cities can now build fusion power plants. They run on helium 3 from the Moon.',
      hiddenUntil: 'spaceflight',
    },
  ];
  let need = FIRST_TECH_NEED,
    cost = 0;
  return list.map((t) => {
    cost += Math.round(need); // (the rounded needs add up to the cost exactly)
    const def: TechDef = Object.assign(t, { need: Math.round(need), cost });
    need *= TECH_NEED_GROWTH;
    return def;
  });
})();

/** Space missions and every technology after it: space stays a secret, so their news goes only to the mayors of
 *  cities that have discovered the Moon or have a spaceport (server/src/net.ts). */
export const isSpaceTech = (t: TechDef): boolean => TECHS.indexOf(t) >= TECHS.findIndex((x) => x.id === 'spaceflight');
/** A technology by its id. */
export const techById = (id: string): TechDef | undefined => TECHS.find((t) => t.id === id);
/** Has the world researched technology `id` with this much science in the pool? */
export const hasTech = (id: string, pool: number): boolean => pool >= (techById(id)?.cost ?? Infinity);
/** Is technology t listed in the Research panel yet (a secret one only once what it waits for is researched)? */
export const techShown = (t: TechDef, pool: number): boolean => !t.hiddenUntil || hasTech(t.hiddenUntil, pool);
/** A technology's name with its year: "Nuclear fission (1954)", "Moon base". */
export const techTitle = (t: TechDef): string => (t.year === null ? t.name : `${t.name} (${t.year})`);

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

/** The science milestone: reached once a city's universities have put this much into the world's research. Like
 *  Grand Central it isn't won by population; it shows in the stats' `unlocked` as 'science'. */
export const SCIENCE_MILESTONE = {
  id: 'science',
  name: 'Contribute to science',
  need: 1_000,
  unlock: "Have your universities put 1,000 science into the world's research",
  benefits: ['Unlocks the Observatory: lots within 12 tiles gain land value', 'With an observatory, the 🌐 Globe view opens', 'One per city', 'Needs power'],
} as const;

/** University funding levels a mayor can pick (1 = the standard budget). */
export const FUNDING_LEVELS: readonly number[] = [0, 0.5, 1, 1.5, 2];
/** Science a powered university makes per simulation step at funding 1 (720 an hour at 5 s a step). */
export const SCIENCE_PER_STEP = 1;
/** Research costs this much per 12 steps (a "year" of the money constants) per funding level, on top of upkeep. */
export const RESEARCH_COST = 1600;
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
