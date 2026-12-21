// Science: universities turn money into research, and the research of every city goes into one pool shared by the
// whole world. The pool unlocks technologies in their historical order, each harder than the last; a technology is
// unlocked for every mayor at once, but its buildings keep their population milestones. Coal and plain roads are
// where everyone starts; bike lanes, nuclear, wind, solar, offshore wind and
// the spaceport (which also needs the Moon discovered) come with research. After the spaceport, research unlocks
// missions rather than buildings (missions.ts `tech`): the satellites and the Venus landers. Buried power lines, for
// every city, came after those, then Deep space probes (as dear as Heat-proof electronics, the dearest).
import { copy } from './copy/index.ts';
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
  /** a picture of its own instead: /assets/ui/<picture>.png, 36x36 (art/icons/) */
  picture?: string;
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
/** ... and each one after it this much more science than the one before... */
export const TECH_NEED_GROWTH = 1.75;
/** ... up to this one: every technology after it takes the same science as the one before it (Dec 19: Mars rovers had
 *  grown too dear). */
export const TECH_NEED_LAST_GROWN = 'heatproof';
/** ... times this (Dec 19: halved again, the user's call). */
export const TECH_NEED_AFTER = 0.5;

/** The technologies in the order they are researched (each takes TECH_NEED_GROWTH times the science of the one
 *  before, till TECH_NEED_LAST_GROWN; then the need of the one before that). Mostly history's order, but a world's progress is a place in this list: keep it (Space missions came
 *  after Offshore wind before its year was Sputnik's). */
export const TECHS: readonly TechDef[] = (() => {
  // (needAs: takes the science that technology took, the others' needs going on as they would)
  const list: (Omit<TechDef, 'need' | 'cost'> & { needAs?: string })[] = [
    {
      id: 'bikelanes',
      name: copy.science.techs.bikelanes.name.bikeLanes,
      year: 1894,
      first: copy.science.techs.bikelanes.first.oceanParkway,
      tools: ['bikelane'],
    },
    {
      id: 'fission',
      name: copy.science.techs.fission.name.nuclearFission,
      year: 1954,
      first: copy.science.techs.fission.first.obninskUssrFirstNuclearPower,
      tools: ['nuclear'],
    },
    { id: 'wind', name: copy.science.techs.wind.name.windTurbines, year: 1980, first: copy.science.techs.wind.first.crotchedMountain, tools: ['windfarm'] },
    {
      id: 'photovoltaics',
      name: copy.science.techs.photovoltaics.name.photovoltaics,
      year: 1982,
      first: copy.science.techs.photovoltaics.first.hesperiaCaliforniaFirstMegawattSolar,
      tools: ['solar'],
    },
    {
      id: 'offshore',
      name: copy.science.techs.offshore.name.offshoreWind,
      year: 1991,
      first: copy.science.techs.offshore.first.vindebyDenmarkFirstOffshoreWind,
      tools: ['offshore'],
    },
    {
      id: 'spaceflight',
      name: copy.science.techs.spaceflight.name.spaceMissions,
      year: 1957,
      first: copy.science.techs.spaceflight.first.baikonurUssrSputnik1Goes,
      tools: ['spaceport'],
      unlocks: copy.science.techs.spaceflight.unlocks.spaceportAndLaunchesMoonFrom, // (MOON_TECH)
      news: copy.science.techs.spaceflight.news.citiesThatHaveFoundMoon,
    },
    // After the spaceport: missions rather than buildings (missions.ts `tech`), kept from the Research panel until
    // spaceflight is in. Append new ones here.
    {
      id: 'weathersat',
      name: copy.science.techs.weathersat.name.weatherSatellites,
      year: 1960,
      first: copy.science.techs.weathersat.first.capeCanaveral,
      tools: [],
      icon: 'spaceport',
      unlocks: copy.science.techs.weathersat.unlocks.weatherSatellites,
      news: copy.science.techs.weathersat.news.spaceportsCanNowLaunchWeather,
      hiddenUntil: 'spaceflight',
    },
    {
      id: 'commsat',
      name: copy.science.techs.commsat.name.communicationsSatellites,
      year: 1964,
      first: copy.science.techs.commsat.first.capeCanaveral,
      tools: [],
      icon: 'spaceport',
      unlocks: copy.science.techs.commsat.unlocks.communicationsSatellites,
      news: copy.science.techs.commsat.news.spaceportsCanNowLaunchCommunications,
      hiddenUntil: 'spaceflight',
    },
    {
      id: 'he3',
      name: copy.science.techs.he3.name.helium3Mining,
      year: null,
      first: copy.science.techs.he3.first.notDoneYet,
      tools: [],
      icon: 'spaceport',
      unlocks: copy.science.techs.he3.unlocks.helium3Mine,
      news: copy.science.techs.he3.news.moonBasesCanNowMine,
      hiddenUntil: 'spaceflight',
    },
    {
      id: 'fusion',
      name: copy.science.techs.fusion.name.fusionPower,
      year: null,
      first: copy.science.techs.fusion.first.notOnGridYet,
      tools: ['fusion'],
      news: copy.science.techs.fusion.news.citiesCanNowBuildFusion,
      hiddenUntil: 'spaceflight',
    },
    {
      id: 'heatproof',
      name: copy.science.techs.heatproof.name.heatProofElectronics,
      year: 2016,
      first: copy.science.techs.heatproof.first.cleveland,
      tools: [],
      picture: 'heatproof',
      unlocks: copy.science.techs.heatproof.unlocks.venusLanders, // (only for those who know of them: missions.ts techUnlocksFor)
      news: copy.science.techs.heatproof.news.electronicsCanNowWork, // (the same for everyone: no word of Venus)
      hiddenUntil: 'spaceflight',
    },
    {
      // (its mission, a rover sent to Mars, is still to be built: it has to be there before the world gets this far)
      id: 'marsrovers',
      name: copy.science.techs.marsRovers.name.marsRovers,
      year: 1997,
      first: copy.science.techs.marsRovers.first.aresVallis,
      tools: ['roveryard'], // (a secret until 10 minutes after the city's first rover lifted off: tools.ts milestone)
      icon: 'spaceport',
      unlocks: copy.science.techs.marsRovers.unlocks.marsRover,
      news: copy.science.techs.marsRovers.news.spaceportsCanNowSendRovers,
      hiddenUntil: 'spaceflight',
    },
    {
      id: 'buried',
      name: copy.science.techs.buried.name.buriedPowerLines,
      year: 1882,
      first: copy.science.techs.buried.first.pearlStreet,
      tools: ['buried'],
    },
    {
      // (a probe to any world the city has found but Mars and Venus: missions.ts deepSpaceOpen; as dear as the dearest)
      id: 'deepspace',
      name: copy.science.techs.deepspace.name.deepSpaceProbes,
      year: 1972,
      first: copy.science.techs.deepspace.first.pioneer10,
      tools: [],
      icon: 'spaceport',
      unlocks: copy.science.techs.deepspace.unlocks.deepSpaceProbe,
      news: copy.science.techs.deepspace.news.spaceportsCanNowSendProbes,
      hiddenUntil: 'spaceflight',
      needAs: 'heatproof',
    },
  ];
  let need = FIRST_TECH_NEED,
    before = need,
    cost = 0,
    growing = true;
  const defs: TechDef[] = [];
  for (const { needAs, ...t } of list) {
    const own = needAs ? defs.find((d) => d.id === needAs)!.need : Math.round(need);
    cost += own; // (the rounded needs add up to the cost exactly)
    const def: TechDef = Object.assign(t, { need: own, cost });
    defs.push(def);
    if (needAs) continue;
    if (t.id === TECH_NEED_LAST_GROWN) {
      growing = false;
      need = before * TECH_NEED_AFTER;
    }
    before = need;
    if (growing) need *= TECH_NEED_GROWTH;
  }
  return defs;
})();

/** Space missions and the technologies kept secret till then: space stays a secret, so their news goes only to the mayors of
 *  cities that have discovered the Moon or have a spaceport (server/src/net.ts). */
export const isSpaceTech = (t: TechDef): boolean => t.id === 'spaceflight' || t.hiddenUntil === 'spaceflight';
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
  name: copy.science.scienceMilestone.name,
  need: 1_000,
  unlock: copy.science.scienceMilestone.unlock,
  benefits: [
    copy.science.scienceMilestone.benefits.unlocksObservatory,
    copy.science.scienceMilestone.benefits.withObservatory,
    copy.science.scienceMilestone.benefits.onePerCity,
    copy.science.scienceMilestone.benefits.needsPower,
  ],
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
  if (h === 0) return copy.science.estimateText.researched;
  if (h === null) return copy.science.estimateText.stalledNoFundedUniversitiesRight;
  if (h < 1) return copy.science.estimateText.aboutMinutes(Math.max(1, Math.round(h * 60)));
  if (h < 48) return copy.science.estimateText.aboutHourS(Math.round(h));
  const d = Math.round(h / 24);
  return copy.science.estimateText.aboutDays(d);
}
