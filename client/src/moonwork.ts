// A Moon module's workers and state, in words, for its dialog (moonui.ts ModulePanel): pure, no page, so the tests
// can read it.
import {
  CREW_O2_KG_DAY,
  CREW_WATER_KG_DAY,
  FC_IN_KW,
  FC_KWH_PER_KG_H2,
  FC_OUT_KW,
  FC_WATER_RETURN,
  SPLIT_KWH_PER_KG,
  fmtHe3,
  HE3_KG_DAY,
  HYDRO_FEEDS,
  ICE_KG_DAY,
  LAB_RESEARCHERS_MAX,
  LAB_SCIENCE_PER_RESEARCHER,
  LIFE_STEP_MS,
  tankVent,
  canisterVent,
  CANISTER_HOLDS,
  CANISTER_KG,
  WATER_RESERVE_DAYS,
  roverDriven,
  roverTiles,
  type CanisterHolds,
  type FuelCellMode,
  type LifeStocks,
  type MoonBaseInfo,
  type TankHolds,
  type LifeStock,
  type ModuleId,
  type MoonLife,
  type MoonModuleInfo,
} from '@globalcity/shared';

/** The status colours (.mb-verdict) */
export type StatusLevel = 'ok' | 'warn' | 'bad' | 'idle';

const n = (v: number): string => v.toLocaleString('en-US');
const people = (w: number, one = 'worker'): string => `${w} ${one}${w === 1 ? '' : 's'}`;

/** A lab's science with `w` researchers: "1,440 science an hour", and a word when the base's labs have more
 *  researchers than count (LAB_RESEARCHERS_MAX). */
export function labScience(w: number, modules: readonly MoonModuleInfo[]): string {
  const all = modules.reduce((t, q) => t + (q.id === 'lab' ? q.workers : 0), 0);
  const text = `${n(w * LAB_SCIENCE_PER_RESEARCHER)} science an hour`;
  return all > LAB_RESEARCHERS_MAX ? `${text}, but only ${LAB_RESEARCHERS_MAX} researchers count at a base` : text;
}

/** What a module is doing, in a line for the top of its dialog (and, without the icon, its row in the Base panel),
 *  and its colour. */
export function moduleStatus(m: MoonModuleInfo, life: Pick<MoonLife, 'sunUp'>): { icon: string; text: string; level: StatusLevel } {
  switch (m.state) {
    case 'running':
      return { icon: '✅', text: 'Running', level: 'ok' };
    case 'unstaffed':
      return m.inLander
        ? { icon: '⚠', text: 'No workers: they live in the lander, and can’t work', level: 'warn' }
        : { icon: '⚠', text: 'No workers: assign crew', level: 'warn' };
    case 'shed':
      return { icon: '⚠', text: 'Shut down: not enough power', level: 'bad' };
    case 'dark':
      return { icon: '⚠', text: 'No power: lay a power line to a solar array', level: 'bad' };
    case 'off':
      return m.on && !m.night && !life.sunUp
        ? { icon: '🌑', text: 'Off for the lunar night', level: 'idle' }
        : { icon: '⏸', text: 'Switched off', level: 'idle' };
  }
}

/** What `w` workers make in a module of `id`, all together and each (each: '' for a module one worker runs). */
export function workOutput(id: ModuleId, w: number, modules: readonly MoonModuleInfo[]): { total: string; each: string } {
  switch (id) {
    case 'icemine':
      return { total: `${n(ICE_KG_DAY * w)} kg of water a day`, each: `${n(ICE_KG_DAY)} kg a day each` };
    case 'he3mine':
      return { total: `${fmtHe3(HE3_KG_DAY * w)} of helium 3 a day`, each: `${fmtHe3(HE3_KG_DAY)} a day each` };
    case 'hydroponics':
      return { total: `food for ${people(HYDRO_FEEDS * w, 'crew member')}`, each: `each feeds ${HYDRO_FEEDS}` };
    case 'lab':
      return { total: labScience(w, modules), each: `${n(LAB_SCIENCE_PER_RESEARCHER)} an hour each` };
    case 'control':
      return { total: 'keeps the link to Earth open', each: '' };
    case 'fuelcell':
      return { total: 'runs the plant', each: '' };
    case 'garage':
      return { total: 'drives the rover', each: '' };
    default:
      return { total: '', each: '' };
  }
}

/** The line under the workers: "2 workers → 200 kg of water a day" (or what one would make, with none). */
export function workLine(id: ModuleId, w: number, modules: readonly MoonModuleInfo[]): { text: string; sub: string } {
  const out = workOutput(id, Math.max(1, w), modules);
  if (w === 0) return { text: 'Nobody works here, so it makes nothing', sub: out.total ? `1 worker → ${out.total}` : '' };
  return { text: `${people(w)} → ${out.total}`, sub: w > 1 ? out.each : '' };
}

/** The base's crew with no work: why + can or can't add one. Only the crew in the habitats can work; the rest (in a
 *  lander, or on the way) can be given work ahead, and start when a habitat with power houses them. */
export function freeCrewLine(life: Pick<MoonLife, 'crew' | 'free' | 'idle' | 'housed' | 'inLander'>): { text: string; none: boolean } {
  const waiting = Math.max(0, life.free - life.idle);
  const lander = Math.min(waiting, life.inLander),
    coming = waiting - lander;
  const where = life.inLander ? 'in the habitats' : 'at the base';
  const later = [
    lander ? `${lander} in the lander: they start once a habitat with power has room` : '',
    coming ? `${coming} still on the way: they start when they land` : '',
  ].filter(Boolean);
  if (life.idle > 0) return { text: [`Free crew: ${life.idle} of ${life.housed} ${where}`, ...later].join('. '), none: false };
  if (waiting > 0) return { text: [`No free crew ${where}`, ...later.map((t) => `Work can be given ahead to ${t}`)].join('. '), none: false };
  if (life.inLander)
    return {
      text: `No free crew: all ${life.crew} have work, but ${life.inLander} live in the lander and can’t work until a habitat with power has room`,
      none: true,
    };
  return {
    text: life.crew
      ? `No free crew: all ${life.crew} have work. Take someone off another module, or fly more crew up`
      : 'No free crew: nobody is at the base yet',
    none: true,
  };
}

/** The crew living in the landers (the habitats with power have no room for them), in words: what it means, and what
 *  to do about it. Null when they all live in habitats. */
export function landerLine(life: Pick<MoonLife, 'inLander' | 'landers' | 'modules' | 'sunUp'>): { text: string; fix: string } | null {
  const crew = life.inLander;
  if (crew <= 0) return null;
  const habs = life.modules.filter((m) => m.id === 'habitat');
  const fix = habs.some((m) => m.state === 'shed')
    ? life.sunUp
      ? 'The habitats are short of power: switch modules off, or add solar arrays'
      : 'The habitats are short of power for the night: switch modules off, or send fuel cell charge'
    : habs.some((m) => m.state === 'dark')
      ? 'Link a habitat to a solar array or fuel cell plant with a power line'
      : habs.length
        ? 'The habitats are full: place another, with power'
        : 'Place a habitat with power';
  return { text: `${crew} crew living in the lander${life.landers > 1 ? 's' : ''}: they can’t work`, fix };
}

/** A fuel cell plant at full tilt, each way, kg an hour: by day spare power splits water into hydrogen and oxygen (1 to
 *  8 by weight); by night its fuel cells burn them back into power, and most of the water. */
export function fuelCellRates(): {
  split: { kw: number; water: number; hydrogen: number; oxygen: number };
  burn: { kw: number; hydrogen: number; oxygen: number; water: number; waterBack: number };
} {
  const water = FC_IN_KW / SPLIT_KWH_PER_KG;
  const h2 = FC_OUT_KW / FC_KWH_PER_KG_H2;
  return {
    split: { kw: FC_IN_KW, water, hydrogen: water / 9, oxygen: (water * 8) / 9 },
    burn: { kw: FC_OUT_KW, hydrogen: h2, oxygen: h2 * 8, water: h2 * 9 * FC_WATER_RETURN, waterBack: FC_WATER_RETURN },
  };
}

const FC_MODE_NAMES: Record<FuelCellMode, string> = { auto: 'Auto', hydrogen: 'Make hydrogen', power: 'Make power' };
const kw = (v: number): string => `${Number.isInteger(v) ? v : v.toFixed(1)} kW`;

/** What a fuel cell plant is doing right now, in a line under its mode picker, and whether it's at work (`on`).
 *  The power figures are the whole base's, so with more than one plant at it, it says "the plants". The reasons it
 *  is idle are lifeFlows' own: no spare sunlight, no water above the drinking reserve, full tanks, nothing short,
 *  empty tanks; when none of them fits (say the spare sunlight is on another grid), it just says idle. */
export function fuelCellNow(
  m: Pick<MoonModuleInfo, 'state' | 'mode' | 'workers'>,
  life: Pick<MoonLife, 'crew' | 'sunUp' | 'power' | 'stocks' | 'caps' | 'modules'>,
): { text: string; on: boolean } {
  const mode = m.mode ?? 'auto',
    name = FC_MODE_NAMES[mode];
  const idle = (why = ''): { text: string; on: boolean } => ({ text: `${name}: idle${why ? `. ${why}` : ''}`, on: false });
  if (life.crew <= 0) return idle('Nobody is at the base');
  const { power: p, stocks: st } = life;
  // (full: the stores, which splitting fills; what supply canisters hold is on top, and only runs down)
  const caps = storeCaps(life);
  const tiny = 1e-6;
  const splits = mode !== 'power',
    burns = mode !== 'hydrogen';
  // (empty tanks at night leave the habitats without power, so the crew sits in the lander and the plant has no one:
  // the tanks are the reason to say)
  // (its worker lives in the lander, the habitats without power: why that is is the reason to give, as if at work)
  if (m.state === 'unstaffed' && !m.workers) return idle('It has no workers');
  if (m.state !== 'running' && m.state !== 'unstaffed') return idle();
  // (the plants at work that can do it: with more than one, the base's figure is theirs together)
  const plants = (no: FuelCellMode): number => life.modules.filter((q) => q.id === 'fuelcell' && q.state === 'running' && (q.mode ?? 'auto') !== no).length;
  const who = (no: FuelCellMode): string => (plants(no) > 1 ? 'the plants are ' : '');
  const storing = splits && p.split > tiny,
    giving = burns && p.fuelCell > tiny;
  // (as lifeFlows: a step's breathing comes off first, and the water reserve is kept back from splitting)
  const stepDays = LIFE_STEP_MS / 86_400_000;
  const breath = life.crew * CREW_O2_KG_DAY * stepDays;
  const noWater = st.water <= life.crew * CREW_WATER_KG_DAY * (WATER_RESERVE_DAYS + stepDays) + tiny;
  const h2Full = st.hydrogen >= caps.hydrogen - tiny;
  // (full oxygen tanks still take what the crew breathes: splitting tops that up)
  const o2Full = st.oxygen >= caps.oxygen - 2 * breath - tiny;
  const sunDown = !life.sunUp;
  const why = sunDown ? 'the sun is down' : 'the solar arrays fall short';
  if (storing && giving) return { text: `${name}: the plants are giving ${kw(p.fuelCell)} on one grid and storing ${kw(p.split)} on another`, on: true };
  if (giving) return { text: `${name}: ${who('hydrogen')}giving ${kw(p.fuelCell)} from the fuel cells, ${why}`, on: true };
  if (storing) {
    const text = !h2Full
      ? `${who('power')}storing ${kw(p.split)} of spare sunlight as hydrogen${o2Full ? '; the oxygen tanks are full, the rest is vented' : ''}`
      : o2Full
        ? `the tanks are full; ${kw(p.split)} of spare sunlight tops up the oxygen the crew breathes`
        : `${who('power')}storing ${kw(p.split)} of spare sunlight as oxygen; the hydrogen tanks are full`;
    return { text: `${name}: ${text}`, on: true };
  }
  const short = p.load > p.solar + tiny || life.modules.some((q) => q.state === 'shed');
  const spare = p.waste > tiny;
  const empty = st.hydrogen <= tiny ? 'The tanks are empty' : st.oxygen <= breath + tiny ? 'No oxygen left to burn' : '';
  if (burns && short) return idle(empty);
  if (splits && sunDown) return idle(mode === 'auto' ? 'Nothing is short, and no sunlight to store at night' : 'No spare sunlight at night');
  if (splits && spare) {
    if (noWater) return idle('No water to split');
    // (no room in either tank, after this step's breathing: say oxygen from cargo over the tanks' size)
    if (h2Full && st.oxygen >= caps.oxygen + breath - tiny) return idle(mode === 'auto' ? 'The tanks are full and nothing is short' : 'The tanks are full');
    return idle();
  }
  if (splits) return idle(short ? 'No spare sunlight: the solar arrays fall short' : 'No spare sunlight: the base uses it all');
  return idle(spare ? 'Nothing is short, so the spare sunlight goes to waste' : 'Nothing is short');
}

/** A small amount, readably: 0.83, 5.5, 12. */
export const fmtAmount = (v: number): string => (v >= 10 ? n(Math.round(v)) : String(+v.toFixed(v < 1 ? 2 : 1)));

/** Below this a stock counts as steady, kg an hour (a gram). */
export const RATE_EPS = 1e-3;
/** A stock's rate (MoonLife.rates), for the small + or − beside it: rising or falling, and by how much ("−1.2 kg an
 *  hour"; the fuel cells' hydrogen as power, "+36 kWh an hour"). Null when it's steady, or full and not changing. */
export function rateMark(k: LifeStock, kgPerHour: number | undefined): { up: boolean; text: string } | null {
  if (kgPerHour === undefined || !Number.isFinite(kgPerHour) || Math.abs(kgPerHour) < RATE_EPS) return null;
  const a = Math.abs(kgPerHour);
  const amount = k === 'hydrogen' ? `${fmtAmount(a * FC_KWH_PER_KG_H2)} kWh` : a < 0.1 ? `${fmtAmount(a * 1000)} g` : `${fmtAmount(a)} kg`;
  return { up: kgPerHour > 0, text: `${kgPerHour > 0 ? '+' : '−'}${amount} an hour` };
}

/** "1 h 20 min", "45 min" */
const hm = (ms: number): string => {
  const m = Math.round(ms / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
};

/** The base's search for ice (rover.ts), in a line: found, the rover out, or why it's parked, and its colour. `short`
 *  for the corner box. */
export function roverStatus(
  b: Pick<MoonBaseInfo, 'ice' | 'rover'>,
  life: Pick<MoonLife, 'modules' | 'sunUp'>,
  now: number,
): { icon: string; text: string; short: string; level: StatusLevel } {
  const r = b.rover;
  const driven = r ? roverDriven(r, now) : 0;
  const tiles = n(Math.round(roverTiles(driven)));
  if (b.ice)
    return {
      icon: '🧊',
      text: r && driven > 0 ? `Ice found after ${hm(driven)} of driving (${tiles} tiles): the ice mine is unlocked` : 'Ice found: the ice mine is unlocked',
      short: 'Ice found',
      level: 'ok',
    };
  const g = r && life.modules.find((m) => m.id === 'garage' && m.x === r.x && m.y === r.y);
  if (!r || !g)
    return {
      icon: '🧊',
      text: 'No ice found yet: place a rover garage, with power and a driver, to look for it',
      short: 'Find ice: place a rover garage',
      level: 'warn',
    };
  const so = driven > 0 ? ` (${tiles} tiles so far)` : '';
  if (r.out)
    return {
      icon: '🚙',
      text: `The rover is out looking for ice: ${tiles} tiles in ${hm(driven)}`,
      short: `Rover looking for ice · ${tiles} tiles`,
      level: 'ok',
    };
  const why =
    g.state === 'unstaffed' || !g.workers
      ? 'the garage needs a driver'
      : g.state === 'dark'
        ? 'the garage has no power'
        : g.state === 'shed'
          ? 'not enough power'
          : g.state === 'off'
            ? g.on && !g.night && !life.sunUp
              ? 'it waits for the lunar day'
              : 'the garage is switched off'
            : 'setting out';
  return { icon: '🅿', text: `The rover is parked: ${why}${so}`, short: `Rover parked: ${why}`, level: why === 'setting out' ? 'ok' : 'warn' };
}

// ---- a storage tank ----
/** What a tank can hold, as its dialog's buttons name it. */
export const TANK_NAMES: Record<TankHolds, { icon: string; name: string }> = {
  water: { icon: '💧', name: 'Water' },
  oxygen: { icon: '🫧', name: 'Oxygen' },
  hydrogen: { icon: '🔋', name: 'Hydrogen' },
};
const kgOf = (v: number): string => `${fmtAmount(v)} kg`;
/** How full the base's stock of `k` is, all its stores together, for a tank's button: "2,400 of 3,000 kg". */
export function stockFill(k: CanisterHolds, life: Pick<MoonLife, 'stocks' | 'caps'>): string {
  return `${fmtAmount(life.stocks[k])} of ${kgOf(life.caps[k])}`;
}
/** What switching a tank that holds `holds` to something else does to it, said before the mayor switches: what the
 *  base's other stores can't take is vented (tankVent). `vents`: kg. */
export function tankSwitchLine(holds: TankHolds, life: Pick<MoonLife, 'stocks' | 'caps'>): { text: string; vents: number } {
  const vents = tankVent(life.stocks, life.caps, holds);
  if (vents > 1e-6) return { text: `Switching vents ${kgOf(vents)} of ${holds}: the base’s other stores can’t hold it`, vents };
  if (life.stocks[holds] <= 1e-6) return { text: `The base has no ${holds}: switching vents nothing`, vents: 0 };
  return { text: `Switching vents nothing: the base’s other stores have room for its ${kgOf(life.stocks[holds])} of ${holds}`, vents: 0 };
}
/** A tank's state, for the top of its dialog and its row in the Base panel: "Holds water: the base has 2,400 of
 *  3,000 kg". */
export function tankStatus(holds: TankHolds, life: Pick<MoonLife, 'stocks' | 'caps'>): { icon: string; text: string; level: StatusLevel } {
  return { icon: TANK_NAMES[holds].icon, text: `Holds ${holds}: the base has ${stockFill(holds, life)}`, level: 'ok' };
}

// ---- supply canisters ----
/** What a supply canister holds, in its dialog and the Base panel. */
export const CANISTER_NAMES: Record<CanisterHolds, { icon: string; name: string }> = {
  water: { icon: '💧', name: 'water' },
  oxygen: { icon: '🫧', name: 'oxygen' },
  hydrogen: { icon: '🔋', name: 'hydrogen' },
  food: { icon: '🥫', name: 'food' },
};
/** The base's supply canisters of each stock: how many, and the kg they hold when full. */
export function canistersOf(modules: readonly Pick<MoonModuleInfo, 'id' | 'contents'>[]): Record<CanisterHolds, { n: number; kg: number }> {
  const out = Object.fromEntries(CANISTER_HOLDS.map((k) => [k, { n: 0, kg: 0 }])) as Record<CanisterHolds, { n: number; kg: number }>;
  for (const m of modules)
    if (m.id === 'canister' && m.contents) {
      out[m.contents].n++;
      out[m.contents].kg += CANISTER_KG[m.contents];
    }
  return out;
}
/** What the base's stores hold, its supply canisters aside (life.caps counts them): what production fills. */
export function storeCaps(life: Pick<MoonLife, 'caps' | 'modules'>): LifeStocks {
  const c = canistersOf(life.modules);
  const out = { ...life.caps };
  for (const k of CANISTER_HOLDS) out[k] = Math.max(0, out[k] - c[k].kg);
  return out;
}
/** A supply canister's state, for the top of its dialog: what of the base's stock is in canisters, all told. */
export function canisterStatus(
  contents: CanisterHolds,
  life: Pick<MoonLife, 'stocks' | 'caps' | 'modules'>,
): { icon: string; text: string; level: StatusLevel } {
  const c = canistersOf(life.modules)[contents];
  const inCans = Math.max(0, Math.min(c.kg, life.stocks[contents] - storeCaps(life)[contents]));
  const all = c.n === 1 ? 'it' : `the ${c.n} canisters of ${contents}`;
  return {
    icon: CANISTER_NAMES[contents].icon,
    text: `Holds ${contents}: ${kgOf(inCans)} in ${all}, of ${kgOf(c.kg)}`,
    level: 'ok',
  };
}
/** How a supply canister runs down: the base uses its contents first, and the canisters of a stock go one by one as
 *  they empty, the last once the stores hold it all. */
export function canisterLine(contents: CanisterHolds, life: Pick<MoonLife, 'stocks' | 'caps' | 'modules'>): string {
  const store = storeCaps(life)[contents];
  const c = canistersOf(life.modules)[contents];
  return c.n > 1
    ? `The base uses what’s in its canisters first. They go one by one as they empty, the last when the ${contents} is down to ${kgOf(store)}: what its stores hold`
    : `The base uses what’s in it first. Empty, it goes: when the ${contents} is down to ${kgOf(store)}, what its stores hold`;
}
/** What taking a supply canister up vents (canisterVent), said before: kg, and in words. */
export function canisterVentLine(contents: CanisterHolds, life: Pick<MoonLife, 'stocks' | 'caps'>): { text: string; vents: number } {
  const vents = canisterVent(life.stocks, life.caps, contents);
  if (vents > 1e-6) return { text: `Taking it up with the bulldozer vents ${kgOf(vents)} of ${contents}: the base’s stores can’t hold it`, vents };
  return { text: 'Taking it up vents nothing: the base’s other stores have room for what it holds', vents: 0 };
}
