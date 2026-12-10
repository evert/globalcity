// Rockets (docs/rockets.md): the player stacks stages from a few parts, and the rocket equation decides how far it
// gets. A mission (missions.ts) is a list of legs, each needing so much delta-v (Δv); stages burn from the bottom up,
// each one's Δv going into the leg under way and what is left over into the next, and three rules on thrust: off
// the pad, on the climb, and down onto the Moon. Pure and cheap: the Launch panel shows it as it is built, the server
// decides a launch's fate with it.

export type Fuel = 'kerolox' | 'hydrolox' | 'hypergolic';
export const FUEL_NAMES: Record<Fuel, string> = { kerolox: 'kerosene–oxygen', hydrolox: 'hydrogen–oxygen', hypergolic: 'hypergolic' };
/** What a tonne of each fuel costs. */
export const FUEL_PRICE: Record<Fuel, number> = { kerolox: 150, hydrolox: 600, hypergolic: 2000 };

export type EngineId = 'booster' | 'upper' | 'lander';
export interface EngineDef {
  id: EngineId;
  name: string;
  fuel: Fuel;
  /** kN */
  thrust: number;
  /** specific impulse in vacuum, s */
  isp: number;
  tonnes: number;
  price: number;
}
export const ENGINES: Record<EngineId, EngineDef> = {
  booster: { id: 'booster', name: 'Booster engine', fuel: 'kerolox', thrust: 7000, isp: 295, tonnes: 8.5, price: 60_000 },
  upper: { id: 'upper', name: 'Upper-stage engine', fuel: 'hydrolox', thrust: 1000, isp: 425, tonnes: 1.6, price: 40_000 },
  lander: { id: 'lander', name: 'Lander engine', fuel: 'hypergolic', thrust: 100, isp: 315, tonnes: 0.4, price: 15_000 },
};
export const ENGINE_IDS = Object.keys(ENGINES) as EngineId[];

export type TankId = 'keroloxL' | 'keroloxS' | 'hydroloxL' | 'hydroloxS' | 'hypergolic';
export interface TankDef {
  id: TankId;
  name: string;
  fuel: Fuel;
  /** fuel it holds, tonnes */
  fuelT: number;
  /** empty, tonnes */
  emptyT: number;
  /** the tank, without its fuel */
  price: number;
}
export const TANKS: Record<TankId, TankDef> = {
  keroloxL: { id: 'keroloxL', name: 'Large kerosene–oxygen tank', fuel: 'kerolox', fuelT: 400, emptyT: 16, price: 30_000 },
  keroloxS: { id: 'keroloxS', name: 'Small kerosene–oxygen tank', fuel: 'kerolox', fuelT: 100, emptyT: 5, price: 10_000 },
  hydroloxL: { id: 'hydroloxL', name: 'Large hydrogen–oxygen tank', fuel: 'hydrolox', fuelT: 120, emptyT: 11, price: 40_000 },
  hydroloxS: { id: 'hydroloxS', name: 'Small hydrogen–oxygen tank', fuel: 'hydrolox', fuelT: 30, emptyT: 3.5, price: 12_000 },
  hypergolic: { id: 'hypergolic', name: 'Hypergolic tank', fuel: 'hypergolic', fuelT: 8, emptyT: 0.6, price: 6_000 },
};
export const TANK_IDS = Object.keys(TANKS) as TankId[];
/** A tank full: the tank and its fuel. */
export const tankPrice = (t: TankDef): number => t.price + t.fuelT * FUEL_PRICE[t.fuel];

/** Landing legs, on the top stage: needed to land. */
export const LEGS_TONNES = 2.5;
export const LEGS_PRICE = 50_000;
/** Every stage's interstage (its fairing, its joint to the stage above), dropped with it. */
export const INTERSTAGE_TONNES = 1;
/** What every launch pays on top of its rocket: the pad and the crew. */
export const LAUNCH_FEE = 250_000;

/** Standard gravity (m/s²): Isp to exhaust speed, and the Earth's pull at liftoff. */
export const G0 = 9.80665;
/** The Moon's surface gravity (m/s²). */
export const MOON_G = 1.62;
/** Thrust over weight it takes: off the pad, for a later stage still on the climb, and down onto the Moon. */
export const LIFTOFF_TWR = 1.2;
export const CLIMB_TWR = 0.7;
export const LANDING_TWR = 2;

/** The legs a mission is made of, and the Δv each takes (m/s; the climb with its gravity and drag losses). */
export type LegId = 'climb' | 'climbPolar' | 'gto' | 'geo' | 'tli' | 'loi' | 'descent';
export interface LegDef {
  id: LegId;
  name: string;
  dv: number;
}
export const LEGS: Record<LegId, LegDef> = {
  climb: { id: 'climb', name: 'Climb to Earth orbit', dv: 9400 },
  climbPolar: { id: 'climbPolar', name: 'Climb to polar orbit', dv: 9700 },
  gto: { id: 'gto', name: 'Transfer to geostationary', dv: 2440 },
  geo: { id: 'geo', name: 'Circularise at geostationary', dv: 1470 },
  tli: { id: 'tli', name: 'Trans-lunar injection', dv: 3150 },
  loi: { id: 'loi', name: 'Lunar orbit insertion', dv: 850 },
  descent: { id: 'descent', name: 'Descent and landing', dv: 1900 },
};
export const isClimb = (l: LegId): boolean => l === 'climb' || l === 'climbPolar';

/** A design's bounds: stages, and how many of a part in one stage... */
export const MAX_STAGES = 6;
export const MAX_PER_PART = 20;
/** ...and the designs a mayor keeps. */
export const MAX_DESIGNS = 5;
export const MAX_DESIGN_NAME = 30;

export interface RocketStage {
  engines: Partial<Record<EngineId, number>>;
  tanks: Partial<Record<TankId, number>>;
  /** landing legs (the top stage only) */
  legs?: boolean;
}
/** A rocket, its stages from the bottom up. */
export interface RocketDesign {
  name?: string;
  stages: RocketStage[];
}

const isCount = (v: unknown): v is number => Number.isInteger(v) && (v as number) >= 0 && (v as number) <= MAX_PER_PART;

/** Why `d` is no rocket (its shape, its parts, fuels that don't match, too big), or null when it is one. */
export function checkDesign(d: unknown): string | null {
  if (!d || typeof d !== 'object') return 'No rocket';
  const { name, stages } = d as { name?: unknown; stages?: unknown };
  if (name !== undefined && (typeof name !== 'string' || name.length > MAX_DESIGN_NAME)) return 'Bad name';
  if (!Array.isArray(stages) || stages.length === 0) return 'A rocket needs a stage';
  if (stages.length > MAX_STAGES) return `At most ${MAX_STAGES} stages`;
  for (const [i, s] of stages.entries()) {
    const n = i + 1;
    if (!s || typeof s !== 'object') return `Stage ${n} is empty`;
    const { engines, tanks, legs } = s as { engines?: unknown; tanks?: unknown; legs?: unknown };
    if (!engines || typeof engines !== 'object' || !tanks || typeof tanks !== 'object') return `Stage ${n} is empty`;
    if (legs !== undefined && typeof legs !== 'boolean') return 'Bad legs';
    if (legs && i !== stages.length - 1) return 'Landing legs go on the top stage';
    const fuels = new Set<Fuel>();
    let nEngines = 0,
      nTanks = 0;
    for (const [k, v] of Object.entries(engines)) {
      if (!(k in ENGINES)) return `No such engine: ${k}`;
      if (!isCount(v)) return `Stage ${n}: at most ${MAX_PER_PART} of a part`;
      if (v) fuels.add(ENGINES[k as EngineId].fuel);
      nEngines += v;
    }
    for (const [k, v] of Object.entries(tanks)) {
      if (!(k in TANKS)) return `No such tank: ${k}`;
      if (!isCount(v)) return `Stage ${n}: at most ${MAX_PER_PART} of a part`;
      if (v) fuels.add(TANKS[k as TankId].fuel);
      nTanks += v;
    }
    if (!nEngines) return `Stage ${n} needs an engine`;
    if (!nTanks) return `Stage ${n} needs a tank`;
    if (fuels.size > 1) return `Stage ${n}: its engines and tanks must burn the same fuel`;
  }
  return null;
}

/** One stage's part in a flight. */
export interface StageReport {
  /** empty: engines, tanks, legs, interstage (t) */
  dryT: number;
  fuelT: number;
  /** the whole rocket from this stage up, at its ignition (t) */
  massT: number;
  /** kN */
  thrust: number;
  /** s (the engines' thrust-weighted mean) */
  isp: number;
  /** Δv it has with what it carries (m/s) */
  dv: number;
  /** at its ignition, in the Earth's gravity */
  twr: number;
  /** the Δv it spent on each leg it burned in (m/s), in order */
  spent: { leg: LegId; dv: number }[];
}
export type FailReason = 'fuel' | 'twr' | 'legs';
/** How a rocket does on a mission. */
export interface RocketReport {
  stages: StageReport[];
  /** at liftoff, payload included (t) */
  massT: number;
  /** the rocket and the launch fee */
  price: number;
  /** the mission's legs it completes */
  done: number;
  /** the leg it fails in (null: it gets there) */
  failsIn: LegId | null;
  why: FailReason | null;
  /** the stage it fails on (index from the bottom; the last one when it runs out of fuel), null when it gets there */
  failStage: number | null;
  /** Δv still needed when it fails (m/s): the rest of its leg and the legs after */
  short: number;
  /** Δv left over at the end (m/s), when it gets there */
  margin: number;
}

/** The rocket's price: its parts, full, and the launch fee. */
export function designPrice(d: RocketDesign): number {
  let p = LAUNCH_FEE;
  for (const s of d.stages) {
    for (const id of ENGINE_IDS) p += (s.engines[id] ?? 0) * ENGINES[id].price;
    for (const id of TANK_IDS) p += (s.tanks[id] ?? 0) * tankPrice(TANKS[id]);
    if (s.legs) p += LEGS_PRICE;
  }
  return p;
}

/** How rocket `d` (checkDesign'd) does carrying `payloadT` tonnes through `legs`. */
export function flyDesign(d: RocketDesign, payloadT: number, legs: readonly LegId[]): RocketReport {
  const top = d.stages.length - 1;
  const parts = d.stages.map((s) => {
    let dry = INTERSTAGE_TONNES + (s.legs ? LEGS_TONNES : 0),
      fuel = 0,
      thrust = 0,
      flow = 0;
    for (const id of ENGINE_IDS) {
      const n = s.engines[id] ?? 0,
        e = ENGINES[id];
      dry += n * e.tonnes;
      thrust += n * e.thrust;
      flow += (n * e.thrust) / e.isp;
    }
    for (const id of TANK_IDS) {
      const n = s.tanks[id] ?? 0;
      dry += n * TANKS[id].emptyT;
      fuel += n * TANKS[id].fuelT;
    }
    return { dry, fuel, thrust, isp: flow > 0 ? thrust / flow : 0 };
  });
  const massT = payloadT + parts.reduce((t, p) => t + p.dry + p.fuel, 0);
  // every stage as it would fly, whether or not the rocket gets that far (the panel shows them all)
  let above = massT;
  const stages: StageReport[] = parts.map((p) => {
    const dv = p.fuel > 0 && p.isp > 0 ? p.isp * G0 * Math.log(above / (above - p.fuel)) : 0;
    const st: StageReport = { dryT: p.dry, fuelT: p.fuel, massT: above, thrust: p.thrust, isp: p.isp, dv, twr: p.thrust / (above * G0), spent: [] };
    above -= p.dry + p.fuel;
    return st;
  });
  const price = designPrice(d);
  // then the flight: each stage's Δv into the leg under way, the rules on thrust as it goes
  const need = legs.map((l) => LEGS[l].dv);
  let leg = 0,
    fail: { why: FailReason; stage: number } | null = null;
  for (const [i, st] of stages.entries()) {
    if (i === 0 && st.twr < LIFTOFF_TWR) fail = { why: 'twr', stage: i };
    else if (i > 0 && isClimb(legs[leg]) && st.twr < CLIMB_TWR) fail = { why: 'twr', stage: i };
    let left = st.dv;
    while (!fail && left > 1e-9 && leg < legs.length) {
      if (legs[leg] === 'descent' && need[leg] === LEGS.descent.dv) {
        // starting down onto the Moon: only the top stage lands (a stage below it is dropped in lunar orbit with
        // whatever it has left), with legs, and the thrust to hold it in the Moon's pull
        if (i !== top) break;
        const mass = st.massT / Math.exp((st.dv - left) / (st.isp * G0));
        if (!d.stages[i].legs) fail = { why: 'legs', stage: i };
        else if (st.thrust / (mass * MOON_G) < LANDING_TWR) fail = { why: 'twr', stage: i };
        if (fail) break;
      }
      const use = Math.min(left, need[leg]);
      st.spent.push({ leg: legs[leg], dv: use });
      left -= use;
      need[leg] -= use;
      if (need[leg] <= 1e-6) {
        need[leg] = 0;
        leg++;
      }
    }
    if (fail) break;
    if (leg >= legs.length) {
      // there: what this stage has left, and the stages above it, unburnt
      const margin = left + stages.slice(i + 1).reduce((t, s) => t + s.dv, 0);
      return { stages, massT, price, done: legs.length, failsIn: null, why: null, failStage: null, short: 0, margin };
    }
  }
  // (out of stages with legs to go: the last one ran dry)
  fail ??= { why: 'fuel', stage: stages.length - 1 };
  const short = need.slice(leg).reduce((t, v) => t + v, 0);
  return { stages, massT, price, done: leg, failsIn: legs[leg], why: fail.why, failStage: fail.stage, short, margin: 0 };
}
