// What a spaceport launches (docs/rockets.md), one mission unlocking the next for its city:
//
//   probe ─┬─ weather satellite
//          ├─ communications satellite
//          ├─ Mars probe
//          ├─ Mars rover (marsrover.ts) ── the Mars base's cargo and crew rockets
//          ├─ Venus probe
//          ├─ Venus landers (venuslander.ts): a ship with five of them
//          ├─ solar watch probe (sunwatch.ts): kept secret till its city has found the Sun
//          ├─ a research probe to every other body of the solar system its mayor has found (RESEARCH_BODIES)
//          └─ crewed orbit ── Moon base landers (lunar.ts, moonbases.ts)
//
// Each mission has a fixed price and flight. Rockets aren't designed: a launch fails now and then, less often as the
// city gets the hang of it (failChance). The probe circles a few days and re-enters; the satellites stay and work
// until a space hazard destroys one (debris in Earth orbit, a solar storm now and then for all at once); crew come
// home and splash down at sea. A city has at most one satellite of each kind. The Mars and Venus probes count as one:
// they stay at their planets and work there, out of the hazards' reach; the Mars probe discovers Mars for its city when
// it gets there. Crewed orbit and the two probes fly again for less science each time (missionScience); a city's new
// probe takes over from its old one at the planet. A mayor isn't told of a planet's missions till they have found it
// (missionsShown); its rover or landers don't wait for a probe there (Dec 22, the user).
import type { GoodsStock } from './goods.ts';
import type { VenusDropInfo } from './venusdrop.ts';
import { copy } from './copy/index.ts';
import { ENTRY_H, FLIGHT_H, FLIGHT_MS, LAUNCH_COST, MOONBASE_MILESTONE, manifestPrice, type Manifest } from './lunar.ts';
import { MARS_BASE } from './baseworld.ts';
import { MARSBASE_MILESTONE, type MissionMilestone } from './marsmilestone.ts';
import { hasTech, techById, techUnlocks, type TechDef } from './science.ts';
import { BODIES, BODY, bodyAt, type BodyId } from './solar.ts';

/** A leg of a flight: a burn and what the craft is in after it (the cockpit's lamps, cockpitfeed.ts). */
export type LegId = 'climb' | 'climbPolar' | 'gto' | 'geo' | 'tli' | 'loi' | 'descent';

/** The bodies with a research probe made from the one pattern (researchProbes): all but the Earth, and Mars, Venus and
 *  the Sun, whose probes have their own entries. */
export type ResearchBody = Exclude<BodyId, 'earth' | 'mars' | 'venus' | 'sun'>;
export type ResearchProbe = `${ResearchBody}probe`;
export type MissionKind =
  | 'probe'
  | 'weather'
  | 'comms'
  | 'mars'
  | 'marsrover'
  | 'marsbuild1'
  | 'marsbuild2'
  | 'marscargo'
  | 'marscrew'
  | 'venusprobe'
  | 'venus'
  | 'sunprobe'
  | 'crewed'
  | 'lander'
  | ResearchProbe;
export interface MissionDef {
  kind: MissionKind;
  name: string;
  emoji: string;
  /** where it goes, for its card */
  where: string;
  /** what it brings its city */
  does: string;
  /** the mission its city must have done first (null: the first) */
  needs: MissionKind | null;
  /** the milestone its city must have first (shown locked by its name till then: missionLock) */
  lockedBy?: MissionMilestone;
  /** a rocket to the city's Mars base: it waits for the Moon base milestone (Dec 22, the user), but for a city that sent
   *  one before that (SpaceProgram.marsStarted) */
  moonBase?: true;
  /** the world's research it needs besides spaceflight (science.ts TECHS id; null: none) */
  tech: string | null;
  /** science it adds to the world's research when it succeeds (in orbit for the probe and satellites, splashdown for
   *  crew, touchdown for a city's first Moon base lander only, with FIRST_LANDING_SCIENCE more), credited to its mayor:
   *  docs/rockets.md has the sums */
  science: number;
  /** what a launch costs ($) */
  price: number;
  legs: readonly LegId[];
  /** launch to arrival (orbit, or the surface), at the real pace (ms); to a planet, from REF_KM away: flightMsAt */
  flightMs: number;
  /** how long it stays there before it's over (re-entry, or the flight home), at the real pace (ms); null: it stays */
  stayMs: number | null;
  /** home again after its stay: the flight back down to a splashdown (ms) */
  homeMs: number;
  /** crew aboard (0: none) */
  crew: number;
  /** stays in place once there and works (one per city) */
  satellite: boolean;
  /** may be flown again once done, for less science each time (crewed orbit, the Mars and Venus probes; missionScience) */
  repeatable?: true;
  /** in Earth orbit (debris can hit a satellite there), how high (km), and how exposed it is to solar storms */
  earthOrbit: boolean;
  altKm: number;
  stormLoss: number;
  /** brings science and nothing else, and opens nothing: the panel says so, and lists these apart */
  researchOnly?: true;
  /** a Mars cargo rocket with a fixed load (baseworld.ts MARS_BASE.kits[kit]): flown as `marscargo`, once a city, its
   *  row gone once launched, and it never fails (Dec 22, the user) */
  kit?: number;
}

const MIN = 60_000,
  H = 3_600_000,
  DAY = 24 * H;

/** The way to Venus: Venera 13 took four months. 20 days here, 2 at the server's pace, from REF_KM away: flightMsAt has
 *  today's. */
const VENUS_FLIGHT_MS = 20 * DAY;
/** The way to the Moon: a lander's, as far as lunar orbit. */
const MOON_PROBE_MS = FLIGHT_H.loi * H;

/** A communications satellite's productivity: the city's tax income goes up by this share. */
export const COMMS_INCOME_BONUS = 0.05; // (was 0.1 till Dec 15)

/** A solar storm at the Earth destroys each satellite in Earth orbit with this chance (the geostationary ring, out of
 *  the Earth's shelter, more): launches.ts, at the storm's start. */
export const STORM_LOSS = 0.1;
export const STORM_LOSS_GEO = 0.2;

/** Each research probe's emoji. */
const RESEARCH_EMOJI: Record<ResearchBody, string> = {
  mercury: '⚪',
  moon: '🌙',
  phobos: '🟤',
  deimos: '🟤',
  jupiter: '🟠',
  io: '🟡',
  europa: '⚪',
  ganymede: '🟤',
  callisto: '🟤',
  saturn: '🪐',
  enceladus: '⚪',
  tethys: '⚪',
  dione: '⚪',
  rhea: '⚪',
  titan: '🟠',
  iapetus: '🟤',
  uranus: '🔵',
  titania: '🟤',
  oberon: '🟤',
  neptune: '🔵',
  triton: '⚪',
};
export const RESEARCH_BODIES = BODIES.map((b) => b.id).filter((id): id is ResearchBody => Object.hasOwn(RESEARCH_EMOJI, id));
const researchProbe = (id: ResearchBody): ResearchProbe => `${id}probe`;
/** A body's name in a sentence: "the Sun", "the Moon", "Jupiter". */
export const bodyInText = (id: BodyId): string => (id === 'sun' || id === 'moon' || id === 'earth' ? copy.space.nameIn.the(BODY[id].name) : BODY[id].name);

/** The research probes: one a city to each body its mayor has found, there to stay. The planets' cost and bring what
 *  the Mars probe does, the moons' half the price for a quarter of the science. */
function researchProbes(): Record<ResearchProbe, MissionDef> {
  const def = (id: ResearchBody): MissionDef => {
    const moon = BODY[id].kind === 'moon';
    return {
      kind: researchProbe(id),
      name: copy.missions.researchProbe.name(BODY[id].name),
      emoji: RESEARCH_EMOJI[id],
      where: copy.missions.researchProbe.where(BODY[id].name),
      does: copy.missions.researchProbe.does(bodyInText(id)),
      needs: 'probe',
      tech: 'deepspace',
      science: moon ? 50_000 : 200_000,
      price: moon ? 1_000_000 : 2_000_000,
      legs: ['climb'],
      flightMs: id === 'moon' ? MOON_PROBE_MS : 30 * DAY, // (from REF_KM.mars away: flightMsAt)
      stayMs: null,
      homeMs: 0,
      crew: 0,
      satellite: true,
      earthOrbit: false,
      altKm: 0,
      stormLoss: 0,
      researchOnly: true,
    };
  };
  return Object.fromEntries(RESEARCH_BODIES.map((id) => [researchProbe(id), def(id)])) as Record<ResearchProbe, MissionDef>;
}

export const MISSIONS: Record<MissionKind, MissionDef> = {
  probe: {
    kind: 'probe',
    name: copy.missions.missions.probe.name,
    emoji: '📻',
    where: copy.missions.missions.probe.where,
    does: copy.missions.missions.probe.does,
    needs: null,
    tech: null,
    science: 60_000, // (Dec 16: every mission's science halved)
    price: 240_000,
    legs: ['climb'],
    flightMs: 10 * MIN,
    stayMs: 3 * DAY,
    homeMs: 0,
    crew: 0,
    satellite: false,
    earthOrbit: true,
    altKm: 600,
    stormLoss: 0,
  },
  weather: {
    kind: 'weather',
    name: copy.missions.missions.weather.name,
    emoji: '🛰️',
    where: copy.missions.missions.weather.where,
    does: copy.missions.missions.weather.does,
    needs: 'probe',
    tech: 'weathersat',
    science: 90_000,
    price: 400_000,
    legs: ['climbPolar'],
    flightMs: 15 * MIN,
    stayMs: null,
    homeMs: 0,
    crew: 0,
    satellite: true,
    earthOrbit: true,
    altKm: 800,
    stormLoss: STORM_LOSS,
  },
  comms: {
    kind: 'comms',
    name: copy.missions.missions.comms.name,
    emoji: '📡',
    where: copy.missions.missions.comms.where,
    does: copy.missions.missions.comms.does(COMMS_INCOME_BONUS * 100),
    needs: 'probe',
    tech: 'commsat',
    science: 0, // (Dec 15: its extra tax is its reward; was 240,000)
    price: 640_000,
    legs: ['climb', 'gto', 'geo'],
    // the climb, then half the transfer orbit (10.6 h round) to its top
    flightMs: 10 * MIN + 5.3 * H,
    stayMs: null,
    homeMs: 0,
    crew: 0,
    satellite: true,
    earthOrbit: true,
    altKm: 35_786,
    stormLoss: STORM_LOSS_GEO,
  },
  mars: {
    kind: 'mars',
    name: copy.missions.missions.mars.name,
    emoji: '🔴',
    where: copy.missions.missions.mars.where,
    does: copy.missions.missions.mars.does,
    needs: 'probe',
    tech: null, // (the Space probes research is gone, Dec 15: Mars found and the probe flown are enough)
    science: 200_000,
    price: 2_000_000,
    legs: ['climb'],
    // A real transfer to Mars takes about 7 months (Mariner 4: 228 days). A month here: at the server's pace (10x)
    // that's 3 real days, a long voyage that a player still sees through. From REF_KM away: flightMsAt has
    // today's.
    flightMs: 30 * DAY,
    stayMs: null,
    homeMs: 0,
    crew: 0,
    satellite: true,
    repeatable: true, // (Dec 18)
    earthOrbit: false,
    altKm: 0,
    stormLoss: 0,
  },
  marsrover: {
    kind: 'marsrover',
    name: copy.missions.missions.marsrover.name,
    emoji: '🔴',
    where: copy.missions.missions.marsrover.where,
    does: copy.missions.missions.marsrover.does,
    needs: 'probe', // (not the Mars probe: Dec 22)
    tech: 'marsrovers',
    science: 0, // (its goals are its reward: docs/mars-rover.md)
    price: 3_000_000,
    legs: ['climb'],
    flightMs: 30 * DAY, // (as the Mars probe's: 3 real days at the server's pace)
    stayMs: null, // (in orbit till its mayor picks where it lands: server marsrovers.ts)
    homeMs: 0,
    crew: 0,
    satellite: false,
    repeatable: true, // (another, once the last is lost)
    earthOrbit: false,
    altKm: 0,
    stormLoss: 0,
  },
  // (the Mars base's first two cargo rockets, their loads fixed (Dec 22, the user): what makes the crew's fuel, then on
  // its pad the habitat and power for the night; each once, never failing, before the cargo rockets the mayor packs)
  marsbuild1: {
    kind: 'marsbuild1',
    name: copy.missions.missions.marsbuild1.name,
    emoji: '🔴',
    where: copy.missions.missions.marscargo.where,
    does: copy.missions.missions.marsbuild1.does,
    needs: 'marsrover', // (no row till the city's survey is complete: launches.ts knows)
    tech: null,
    science: 0,
    price: 4_000_000, // (the rocket; its load on top: lunar.ts manifestPrice)
    legs: ['climb'],
    flightMs: 30 * DAY,
    stayMs: null,
    homeMs: 0,
    crew: 0,
    satellite: false,
    earthOrbit: false,
    altKm: 0,
    stormLoss: 0,
    kit: 0,
    moonBase: true,
  },
  marsbuild2: {
    kind: 'marsbuild2',
    name: copy.missions.missions.marsbuild2.name,
    emoji: '🔴',
    where: copy.missions.missions.marscargo.where,
    does: copy.missions.missions.marsbuild2.does,
    needs: 'marsbuild1', // (no row till the first has lifted off: launches.ts knows)
    tech: null,
    science: 0,
    price: 4_000_000,
    legs: ['climb'],
    flightMs: 30 * DAY,
    stayMs: null,
    homeMs: 0,
    crew: 0,
    satellite: false,
    earthOrbit: false,
    altKm: 0,
    stormLoss: 0,
    kit: 1,
    moonBase: true,
  },
  // (the Mars base, docs/mars-colony.md stage 3: once the city's rover survey is complete, cargo rockets bring
  // rovers and modules to its base site; the price is the rocket's, what it carries comes on top: marsbase.ts)
  marscargo: {
    kind: 'marscargo',
    name: copy.missions.missions.marscargo.name,
    emoji: '🔴',
    where: copy.missions.missions.marscargo.where,
    does: copy.missions.missions.marscargo.does,
    needs: 'marsrover', // (no row till the city's survey is complete: launches.ts knows)
    moonBase: true,
    tech: null,
    science: 0,
    price: 4_000_000, // (the rocket; what it carries on top: lunar.ts manifestPrice, baseworld.ts MARS_BASE)
    legs: ['climb'],
    flightMs: 30 * DAY,
    stayMs: null, // (in orbit till its mayor picks where it lands: server marsbase.ts)
    homeMs: 0,
    crew: 0,
    satellite: false,
    repeatable: true,
    earthOrbit: false,
    altKm: 0,
    stormLoss: 0,
  },
  // (locked till the Mars base milestone: the base's tanks hold a crew's fuel home and a powered habitat has room)
  marscrew: {
    kind: 'marscrew',
    name: copy.missions.missions.marscrew.name,
    emoji: '🔴',
    where: copy.missions.missions.marscrew.where,
    does: copy.missions.missions.marscrew.does,
    needs: 'marscargo',
    lockedBy: MARSBASE_MILESTONE,
    moonBase: true,
    tech: null,
    science: 0,
    price: 8_000_000,
    legs: ['climb'],
    flightMs: 30 * DAY,
    stayMs: null,
    homeMs: 0,
    crew: MARS_BASE.crewSeats, // (at most: its mayor picks how many, FlightRec.crew)
    satellite: false,
    repeatable: true, // (a crew after a crew, as the cargo rockets: the server never held it to one)
    earthOrbit: false,
    altKm: 0,
    stormLoss: 0,
  },
  venusprobe: {
    kind: 'venusprobe',
    name: copy.missions.missions.venusprobe.name,
    emoji: '🟡',
    where: copy.missions.missions.venusprobe.where,
    does: copy.missions.missions.venusprobe.does,
    needs: 'probe',
    tech: null,
    science: 200_000, // (as the Mars probe)
    price: 2_000_000,
    legs: ['climb'],
    flightMs: VENUS_FLIGHT_MS,
    stayMs: null,
    homeMs: 0,
    crew: 0,
    satellite: true,
    repeatable: true, // (Dec 18)
    earthOrbit: false,
    altKm: 0,
    stormLoss: 0,
  },
  venus: {
    kind: 'venus',
    name: copy.missions.missions.venus.name,
    emoji: '🟡',
    where: copy.missions.missions.venus.where,
    does: copy.missions.missions.venus.does,
    needs: 'probe', // (not the Venus probe: Dec 22)
    tech: 'heatproof',
    science: 0, // (what it teaches its city is its reward: venus.ts)
    price: 4_000_000,
    legs: ['climb'],
    flightMs: VENUS_FLIGHT_MS,
    stayMs: null, // (till its landers are gone: server venusmissions.ts)
    homeMs: 0,
    crew: 0,
    satellite: false,
    earthOrbit: false,
    altKm: 0,
    stormLoss: 0,
  },
  // (SOHO took four months to L1: ten days here, one at the server's pace; a city's one for good, out of every hazard)
  sunprobe: {
    kind: 'sunprobe',
    name: copy.missions.missions.sunprobe.name,
    emoji: '☀️',
    where: copy.missions.missions.sunprobe.where,
    does: copy.missions.missions.sunprobe.does,
    needs: 'probe',
    tech: null,
    science: 100_000,
    price: 1_500_000,
    legs: ['climb'],
    flightMs: 10 * DAY,
    stayMs: null,
    homeMs: 0,
    crew: 0,
    satellite: true,
    earthOrbit: false,
    altKm: 0,
    stormLoss: 0,
  },
  crewed: {
    kind: 'crewed',
    name: copy.missions.missions.crewed.name,
    emoji: '👩‍🚀',
    where: copy.missions.missions.crewed.where,
    does: copy.missions.missions.crewed.does,
    needs: 'probe',
    tech: null,
    science: 150_000,
    price: 800_000,
    legs: ['climb'],
    flightMs: 10 * MIN,
    stayMs: DAY,
    homeMs: ENTRY_H * H,
    crew: 2,
    satellite: false,
    repeatable: true,
    earthOrbit: true,
    altKm: 300,
    stormLoss: 0,
  },
  lander: {
    kind: 'lander',
    name: copy.missions.missions.lander.name,
    emoji: '🚀',
    where: copy.missions.missions.lander.where,
    does: copy.missions.missions.lander.does,
    needs: 'crewed',
    tech: null, // (the Moon base research is gone, Dec 15: landers fly once the crewed orbit has)
    science: 0, // (its city's first touchdown adds FIRST_LANDING_SCIENCE, Dec 15: none for the lander itself)
    price: LAUNCH_COST,
    legs: ['climb', 'tli', 'loi', 'descent'],
    flightMs: FLIGHT_MS,
    stayMs: null,
    homeMs: 0,
    crew: 0,
    satellite: false,
    earthOrbit: false,
    altKm: 0,
    stormLoss: 0,
  },
  ...researchProbes(),
};
export const MISSION_KINDS = Object.keys(MISSIONS) as MissionKind[];
/** The first Moon base lander a city lands adds this much science on top of its own: its city's first Moon landing.
 *  (A Moon landing mission came before the landers and added it, till Dec 14.) */
export const FIRST_LANDING_SCIENCE = 150_000; // (Dec 16; was 300,000)
export const isMissionKind = (v: unknown): v is MissionKind => typeof v === 'string' && Object.hasOwn(MISSIONS, v);

/** Mission k's fixed load (MissionDef.kit: a Base Building rocket's), or null. */
export const missionKit = (k: MissionKind): Manifest | null => {
  const i = MISSIONS[k].kit;
  return i === undefined ? null : (MARS_BASE.kits?.[i] ?? null);
};
/** What mission k costs: a fixed load's on top of its rocket. */
/** The Mars crew rocket's cargo, as a world's cargo rules see it (lunar.ts checkManifest, manifestPrice): MARS_BASE's
 *  goods and prices, its crewPayloadT, the rocket's own price. */
export const MARS_CREW_CARGO = { ...MARS_BASE, payloadT: MARS_BASE.crewPayloadT, launchPrice: MISSIONS.marscrew.price };

export const missionPrice = (k: MissionKind): number => {
  const kit = missionKit(k);
  return kit ? manifestPrice(kit, MARS_BASE) : MISSIONS[k].price;
};

/** The worlds missions fly to (planets, their moons), and the missions that do (planetflight.ts), each to its own. */
export type MissionPlanet = Exclude<BodyId, 'earth' | 'sun'>;
export type PlanetKind = 'mars' | 'marsrover' | 'marsbuild1' | 'marsbuild2' | 'marscargo' | 'marscrew' | 'venusprobe' | 'venus' | ResearchProbe;
const PLANET_OF: Record<PlanetKind, MissionPlanet> = {
  mars: 'mars',
  marsrover: 'mars',
  marsbuild1: 'mars',
  marsbuild2: 'mars',
  marscargo: 'mars',
  marscrew: 'mars',
  venusprobe: 'venus',
  venus: 'venus',
  ...(Object.fromEntries(RESEARCH_BODIES.map((id) => [researchProbe(id), id])) as Record<ResearchProbe, MissionPlanet>),
};
export const isPlanetKind = (k: MissionKind): k is PlanetKind => Object.hasOwn(PLANET_OF, k);
export const planetOf = (k: PlanetKind): MissionPlanet => PLANET_OF[k];
/** How far the planet is when its mission takes its `flightMs` (km): Mars as on Dec 15 2026, Venus about its median. */
const REF_KM = { mars: 157_000_000, venus: 120_000_000 };
/** How far a body is from the Earth at `ms` (km): Mars 55 to 400 million, Venus 38 to 261, Neptune about 4,500. */
export function planetKm(k: MissionPlanet, ms: number): number {
  const e = bodyAt('earth', ms),
    m = bodyAt(k, ms);
  return Math.hypot(m[0] - e[0], m[1] - e[1], m[2] - e[2]);
}
/** Mission k's way there launched at `ms`, at the real pace (ms): to a planet longer the further it is. The research
 *  probes' with the square root of that, or Neptune would take three months at the server's pace (so: 16 days). */
export function flightMsAt(k: MissionKind, ms: number): number {
  const { flightMs } = MISSIONS[k];
  if (!isPlanetKind(k) || k === 'moonprobe') return flightMs;
  const to = planetOf(k);
  if (to === 'mars' || to === 'venus') return (flightMs * planetKm(to, ms)) / REF_KM[to];
  return flightMs * Math.sqrt(planetKm(to, ms) / REF_KM.mars);
}

/** The research probes (the one Deep Space Probe of the Custom missions tab, its target picked) open for a city once
 *  the world has researched Deep space probes and the city's own Mars and Venus probes have got there; `done`: the
 *  missions it has done, `pool`: the world's research. (Of the bodies, those it has found: launches.ts knows; the Moon's
 *  is left out.) */
export const deepSpaceOpen = (done: readonly MissionKind[], pool: number): boolean =>
  hasTech('deepspace', pool) && done.includes('mars') && done.includes('venusprobe');
/** The bodies the Deep Space Probe may be sent to (not the Moon: Dec 21). */
export const isDeepSpaceTarget = (k: MissionKind): boolean => !!MISSIONS[k].researchOnly && k !== 'moonprobe';

/** The research mission k still waits for (its name), with `pool` science in the world's pool; null: none. */
export function missionWaitsFor(k: MissionKind, pool: number): string | null {
  const t = MISSIONS[k].tech;
  return t && !hasTech(t, pool) ? (techById(t)?.name ?? t) : null;
}
/** Why a launch waits for research: "Needs Weather satellites research". */
export const needsResearch = (name: string): string => copy.missions.needsResearch.needsResearch(name);
/** A mission's name mid-sentence: "crewed orbit", "Moon base lander", "Mars probe". */
export const missionLower = (k: MissionKind): string =>
  MISSIONS[k].name
    .toLowerCase()
    .replace(/^[a-z]+/, (w) => (Object.hasOwn(BODY, w) ? BODY[w].name : w))
    .replace(/\bmoon\b/, 'Moon')
    .replace(/\bmars\b/, 'Mars')
    .replace(/\bvenus\b/, 'Venus');
/** May a city send rockets to its Mars base (once it has a base site there): it has the Moon base milestone, or
 *  `started` its Mars base before that was asked. `unlocked`: its milestones. */
export const marsBaseOpen = (unlocked: readonly string[], started: boolean): boolean => started || unlocked.includes(MOONBASE_MILESTONE.id);
/** What mission k's row in the Launch panel says while it's locked: the milestone its city needs first ("🔒 Mars
 *  base", with what earns it), the mission to fly first ("🔒 Probe"), or that it waits for research ("🔒 Research",
 *  with what it needs, "Needs Weather satellites research"); null when it isn't locked (nor is one its city has done
 *  before: a Venus lander from before there was a probe). `unlocked`: the city's unlocked list (its milestones). A
 *  milestone's lock names it (`milestone`, its id); it stands for the mission before too (the Mars base comes after the
 *  cargo rockets that built it). */
export function missionLock(
  k: MissionKind,
  space: SpaceProgram | null,
  unlocked: readonly string[] = [],
): { text: string; why: string; milestone?: string } | null {
  const m = MISSIONS[k];
  if (m.moonBase && !marsBaseOpen(unlocked, !!space?.marsStarted))
    return { text: `🔒 ${MOONBASE_MILESTONE.name}`, why: MOONBASE_MILESTONE.unlock, milestone: MOONBASE_MILESTONE.id };
  if (m.lockedBy) {
    if (!unlocked.includes(m.lockedBy.id) && !space?.done.includes(k))
      return { text: `🔒 ${m.lockedBy.name}`, why: m.lockedBy.unlock, milestone: m.lockedBy.id };
  } else if (m.needs && !space?.done.includes(m.needs) && !space?.done.includes(k))
    return { text: `🔒 ${MISSIONS[m.needs].name}`, why: copy.missions.missionLock.firstFly(missionLower(m.needs)) };
  const research = space?.research?.[k];
  if (research) return { text: copy.missions.missionLock.research, why: needsResearch(research) };
  return null;
}
/** The missions a mayor is shown, in order: those the server tells them of (it leaves out those to a planet they
 *  haven't found: launches.ts knows); before it has told, none to a
 *  planet. */
export const missionsShown = (space: SpaceProgram | null): MissionKind[] =>
  MISSION_KINDS.filter((k) => (space ? k in space.cant : !isPlanetKind(k) && k !== 'sunprobe'));
/** What technology `t` unlocks, for the Research panel of a mayor with this program; null when that is a mission to a
 *  planet they aren't told of (missionsShown). */
export function techUnlocksFor(t: TechDef, space: SpaceProgram | null): string | null {
  // (the Mars rovers research is no secret: its name says what it is for; its test yard is a secret till the city's
  // rover has lifted off, tools.ts)
  // (nor Deep space probes': its name says it too)
  const secret = MISSION_KINDS.some(
    (k) => isPlanetKind(k) && k !== 'marsrover' && !MISSIONS[k].researchOnly && MISSIONS[k].tech === t.id && !missionsShown(space).includes(k),
  );
  return secret ? null : techUnlocks(t);
}
/** A mission flown again adds this share of the science its city's last one did. */
export const REPEAT_SCIENCE = 0.8; // (Dec 16; was 0.9)
/** The science a city's next mission `k` adds, after `flown` that made it (none again for one that isn't repeatable). */
export function missionScience(k: MissionKind, flown: number): number {
  const m = MISSIONS[k];
  return flown > 0 && !m.repeatable ? 0 : Math.round(m.science * REPEAT_SCIENCE ** flown);
}
/** "+60,000 science for the world's research", for a mission's news. */
export const scienceNews = (n: number): string => copy.missions.scienceNews.scienceForWorldsResearch(n);

/** The missions launches.ts flies (the Moon base landers are moonbases.ts's); all of them fly through the one store
 *  of flights (server spaceflights.ts). */
export type LaunchKind = Exclude<MissionKind, 'lander'>;
export const LAUNCH_KINDS = MISSION_KINDS.filter((k): k is LaunchKind => k !== 'lander');
export const isLaunchKind = (v: unknown): v is LaunchKind => isMissionKind(v) && v !== 'lander';
/** The satellites (each stays in place once there): the probes at other worlds too. */
export type SatelliteKind = 'weather' | 'comms' | 'mars' | 'venusprobe' | 'sunprobe' | ResearchProbe;

/** A launch fails with this chance on a city's first try, less by FAIL_STEP for each of its launches that made it,
 *  down to FAIL_MIN. (The Moon base landers have their own risk: landing with no pad.) */
export const FAIL_FIRST = 0.2;
export const FAIL_STEP = 0.05;
export const FAIL_MIN = 0.05;
export const failChance = (madeIt: number): number => Math.max(FAIL_MIN, FAIL_FIRST - FAIL_STEP * madeIt);
/** After each launch from a city's spaceport (every mission, and the Moon base landers) its next rocket arrives this
 *  much later: none can launch till then. Real time, at the server's usual pace (MISSION_SPEED). */
export const SPACEPORT_COOLDOWN_MS = 10 * MIN;
/** A spaceport waiting for its next rocket (ServerMsg 'moonBases'): whose, its last launch and when the next rocket is
 *  on the pad (ms epoch). Everyone hears: the pad stands empty for all (client rockets.ts). */
export interface PadWait {
  ownerId: string;
  /** its last launch's ignition */
  launchAt: number;
  readyAt: number;
  /** when that launch was ordered: from then till launchAt the rocket counts down on the pad (absent: no countdown, as
   *  launches from before it) */
  orderAt?: number;
  /** what that launch was (its rocket: client rockets.ts rocketOf; absent: not known) */
  kind?: MissionKind;
}
/** "Next rocket arrives in 8 min", `ms` before it does (the last minute: in seconds). */
export function rocketArrives(ms: number): string {
  const s = Math.max(1, Math.ceil(ms / 1000));
  return copy.launchEvents.cantLaunch.nextRocketArrivesIn(s < 60 ? `${s} s` : `${Math.ceil(s / 60)} min`);
}

/** A launch that fails does so this long after liftoff, on the climb (at the real pace, ms), but not before its rocket has
 *  left the flat map (FAIL_LEAST_MS). */
export const FAIL_AFTER_MS = 2 * MIN;

/** Debris strikes each satellite in Earth orbit with this chance per real day (about 3% a month). A solar storm at
 *  the Earth (flares.ts) takes each with its stormLoss once, at the storm's start... */
export const DEBRIS_PER_DAY = 1 / 1000;
/** ...times this for a city whose solar watch probe is in place (sunwatch.ts). */
export const STORM_LOSS_WATCHED = 0.5;

/**
 * A flight, as everyone sees it (ServerMsg 'moonBases': the space view, its city's panels): every mission in one
 * shape, the Moon base landers (both ways) and the others alike, from the one store of flights (server
 * spaceflights.ts). Times are ms epoch, each step already scaled to the server's pace.
 *
 * The probe, the satellites and crew: `arriveAt` in orbit (or at Mars or Venus), `leaveAt` the end of its stay (re-entry, or
 * the burn for home), `endAt` splashdown. A Moon base lander (`kind` 'lander'): `arriveAt` touchdown on the Moon,
 * or flying home (`home`) splashdown at sea, its way lunar.ts's (missionFlight); `leaveAt` and `endAt` null.
 * A ship with Venus landers stays too, till it has none left (its landers: ServerMsg 'venus').
 */
export interface FlightInfo {
  id: string;
  kind: MissionKind;
  /** its city's mayor; null: a lander flying home from a base whose city is gone */
  ownerId: string | null;
  cityName: string;
  mayor: string;
  color: string;
  launchAt: number;
  /** where it is going: in orbit, at Mars, down on the Moon (a lander), down at sea (a lander flying home) */
  arriveAt: number;
  /** its stay over: it re-enters (the probe) or leaves for home (crew); null: it stays (a satellite), or a lander */
  leaveAt: number | null;
  /** splashdown (crew), or leaveAt; null as leaveAt */
  endAt: number | null;
  /** crew aboard */
  crew: number;
  /** its city's spaceport (tile), and for crew where they splash down (splash.ts); absent when not known */
  pad?: { x: number; y: number };
  splash?: { x: number; y: number };
  /** the communications satellite's place in the geostationary ring (longitude, degrees; geoSlot), picked at launch */
  slot?: number;
  // ---- a Moon base lander's ----
  /** flying home from its base, to splash down at sea at arriveAt (lunar.ts flightHomeAt) */
  home?: boolean;
  /** its base's launch number, 1 for the first (absent: a rescue's, that counts for no base) */
  n?: number;
  /** another city's (ownerId's), on its way to a base whose crew was stranded when it left: `cx`, `cy` are that base's */
  rescue?: boolean;
  /** (a rescue) flown from its city's own base, not from the Earth: where it lifted off (its top-left tile) */
  hop?: { x: number; y: number };
  /** flying home: the goods aboard (absent: none) */
  goods?: GoodsStock;
  /** it has no pad to land on: it comes down on the bare ground beside its base, and may crash (BARE_CRASH_ODDS) */
  bare?: boolean;
  /** its base's plot on the Moon; null till the first lander reaches the Moon and its mayor picks one */
  cx?: number | null;
  cy?: number | null;
  /** where on the Moon it comes down (the lander's top-left tile, 2x2): the middle of its pad, or with none (`bare`)
   *  the free ground it would be put on now; absent till its base has a plot. Flying home: where it lifted off from
   *  (absent when not known: it left before that was kept) */
  land?: { x: number; y: number };
  // ---- a ship's with Venus landers, there ----
  /** the landers it has left, and the one on its way down or at work (venusdrop.ts) */
  venus?: { left: number; drop?: VenusDropInfo };
  /** a Mars rover's, sent Land here: the tile it comes down on, when the landing the Mars map shows starts (Land here
   *  reaches it; the space view shows it go down before that, marsentry.ts) and when it is down (server ms) */
  marsLand?: { x: number; y: number; at: number; down: number };
  // ---- one of those on its way down, as a flight of its own (venusdrop.ts withDrops; never sent) ----
  drop?: VenusDropInfo;
}

/** Communications satellites keep at least this far apart round the geostationary ring (degrees): about 11,000 km,
 *  so two from nearby cities don't sit on top of each other. */
export const GEO_SLOT_SEP = 15;
/** A communications satellite's place in the ring: over its city's longitude `lon` (degrees), or the nearest place,
 *  stepping east and west in turn, at least GEO_SLOT_SEP from every one `taken`. */
export function geoSlot(lon: number, taken: readonly number[]): number {
  const apart = (a: number, b: number): number => Math.abs(((((a - b) % 360) + 540) % 360) - 180);
  const wrap = (a: number): number => ((((a + 180) % 360) + 360) % 360) - 180;
  for (let i = 0; i < 360 / GEO_SLOT_SEP; i++) {
    const c = wrap(lon + (i % 2 ? 1 : -1) * Math.ceil(i / 2) * GEO_SLOT_SEP);
    if (taken.every((t) => apart(c, t) >= GEO_SLOT_SEP - 1e-9)) return c;
  }
  return wrap(lon); // (the ring full: over its city after all)
}

/** Where a flight is at `now`: on its way, there (a satellite at work, a probe beeping, crew in orbit), on the way
 *  home, or over. (A Moon base lander's way is lunar.ts's: missionFlight.) */
export type FlightStage = 'up' | 'there' | 'home' | 'over';
export function flightStage(f: FlightInfo, now: number): FlightStage {
  if (now < f.arriveAt) return 'up';
  if (f.leaveAt === null || now < f.leaveAt) return 'there';
  if (f.endAt !== null && now < f.endAt) return 'home';
  return 'over';
}

/** A city's missions: what it has done, what each launch would be refused for, and its satellites at work. */
export interface SpaceProgram {
  done: MissionKind[];
  /** why each mission can't launch now (null: it can); one not in it is kept from this mayor (missionsShown) */
  cant: Partial<Record<MissionKind, string | null>>;
  /** the research each mission still waits for (its name), once the mission before it is done */
  research: Partial<Record<MissionKind, string>>;
  /** the chance its next launch fails (0..1) */
  failChance: number;
  /** the science its next flight of each repeatable mission adds (missionScience) */
  nextScience: Partial<Record<MissionKind, number>>;
  /** its fire level: how many of its Venus requests are answered (venus.ts) */
  fireLevel: number;
  /** it has a Mars base, or a rocket on its way to one: no Moon base asked (marsBaseOpen) */
  marsStarted?: true;
}
