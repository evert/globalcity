// A Moon module's workers and state, in words, for its dialog (moonui.ts ModulePanel): pure, no page, so the tests
// can read it.
import {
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
