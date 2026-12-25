// A Moon module's workers and state, in words, for its dialog (moonui.ts ModulePanel): pure, no page, so the tests
// can read it.
import {
  stockOf,
  CREW_FOOD_KG_DAY,
  CREW_O2_KG_DAY,
  CREW_WATER_KG_DAY,
  HABITAT_ROOM,
  SOLAR_KW,
  solarKw,
  FC_IN_KW,
  FC_KWH_PER_KG_H2,
  FC_OUT_KW,
  FC_WATER_RETURN,
  SPLIT_KWH_PER_KG,
  fmtHe3,
  HE3_KG_DAY,
  HYDRO_FEEDS,
  HYDRO_WATER_KG_DAY,
  ICE_KG_DAY,
  LAB_RESEARCHERS_MAX,
  LAB_SCIENCE_PER_RESEARCHER,
  LIFE_STEP_MS,
  moduleMinWorkers,
  cantHire,
  tankVent,
  noRoomWithout,
  emptyLoses,
  materialCap,
  GOODS,
  type GoodsStock,
  canisterVent,
  CANISTER_HOLDS,
  CANISTER_KG,
  CRATE_HOLDS,
  isCanisterHolds,
  splitKeeps,
  RICH_BONUS,
  SHOP_TONNES_H,
  shopAhead,
  shopLeft,
  shopMade,
  shopRows,
  shopTonnes,
  MATERIAL_IDS,
  type MarsPlan,
  TRACKED_TRIP,
  roverDriven,
  roverTiles,
  type CanisterHolds,
  type CrateHolds,
  type StoreHolds,
  type FuelCellMode,
  type LifeStocks,
  type MoonBaseInfo,
  type SurveyFind,
  type SurveyInfo,
  type TankHolds,
  type BaseWorld,
  type LifeStock,
  type ModuleId,
  type MoonLife,
  type MoonModuleInfo,
  copy,
  type MaterialId,
  defOf,
  MOON_BASE,
  MODULES,
  SMELTER,
  SOIL_MINE,
  ironShare,
  isSteelWork,
} from '@globalcity/shared';
import { kw } from './dom.ts';

/** The status colours (.mb-verdict) */
export type StatusLevel = 'ok' | 'warn' | 'bad' | 'idle';

const n = (v: number): string => v.toLocaleString('en-US');
const { workers, crewMembers } = copy.moonModules.workOutput;

/** A lab's science with `w` researchers: "1,440 science an hour", and a word when the base's labs have more
 *  researchers than count (LAB_RESEARCHERS_MAX). */
export function labScience(w: number, modules: readonly MoonModuleInfo[]): string {
  const all = modules.reduce((t, q) => t + (q.id === 'lab' ? q.workers : 0), 0);
  const text = copy.moonModules.labScience.scienceHour(w * LAB_SCIENCE_PER_RESEARCHER);
  return all > LAB_RESEARCHERS_MAX ? copy.moonModules.labScience.butOnlyResearchersCountAt(text, LAB_RESEARCHERS_MAX) : text;
}

/** What a module is doing, in a line for the top of its dialog (and, without the icon, its row in the Base panel),
 *  and its colour. */
export function moduleStatus(m: MoonModuleInfo, life: Pick<MoonLife, 'sunUp'>, mars = false): { icon: string; text: string; level: StatusLevel } {
  switch (m.state) {
    case 'running':
      return { icon: '✅', text: copy.moonModules.moduleStatus.running, level: 'ok' };
    case 'unstaffed': {
      const min = moduleMinWorkers(m.id);
      // (too few for its shift; with all it takes but none at work, a habitat lost its power and they live in a
      // lander till the server frees their work: no workers)
      if (m.workers > 0 && m.workers < min) return { icon: '⚠', text: copy.moonModules.moduleStatus.needsWorkersRun(min, m.workers), level: 'warn' };
      return { icon: '⚠', text: min > 1 ? copy.moonModules.moduleStatus.noWorkers(min) : copy.moonModules.moduleStatus.noWorkersAssign, level: 'warn' };
    }
    case 'shed':
      return { icon: '⚠', text: copy.moonModules.moduleStatus.shutDown, level: 'bad' };
    case 'dark':
      return { icon: '⚠', text: copy.moonModules.moduleStatus.noPower, level: 'bad' };
    case 'dry':
      return {
        icon: '⚠',
        text: m.id === 'airplant' ? copy.moonModules.moduleStatus.noSpareOxygen : copy.moonModules.moduleStatus.notEnoughWater,
        level: 'bad',
      };
    case 'storm':
      return { icon: '☀', text: copy.moonModules.moduleStatus.sheltering, level: 'idle' };
    case 'full':
      return { icon: '✅', text: copy.moonModules.moduleStatus.tanksFull, level: 'idle' };
    case 'idle':
      return { icon: '⏸', text: copy.moonModules.moduleStatus.idle, level: 'idle' };
    case 'off':
      return m.on && !m.night && !life.sunUp
        ? { icon: '🌑', text: mars ? copy.moonModules.moduleStatus.offForNight : copy.moonModules.moduleStatus.offForLunarNight, level: 'idle' }
        : { icon: '⏸', text: copy.moonModules.moduleStatus.switchedOff, level: 'idle' };
  }
}

/** Tonnes: "4.2", "30". */
export const fmtTonnes = (t: number): string => String(+t.toFixed(1));
/** What makes module `m`'s ground richer or poorer (workOutput). */
export const groundOf = (m: Pick<MoonModuleInfo, 'id' | 'x' | 'y' | 'rich'>): boolean | number | undefined =>
  m.id === 'soilmine' ? ironShare(m.x + (MODULES.soilmine.w >> 1), m.y + (MODULES.soilmine.h >> 1)) : m.rich;

/** What `w` workers make in a module of `id`, all together and each (each: '' for a module one worker runs); `rich`:
 *  a mine on a rich patch (rover.ts), RICH_BONUS more; a number: a soil mine's ground, of the average (marssteel.ts ironShare). */
export function workOutput(id: ModuleId, w: number, modules: readonly MoonModuleInfo[], rich: boolean | number = false): { total: string; each: string } {
  const k = typeof rich === 'number' ? rich : rich ? 1 + RICH_BONUS : 1;
  switch (id) {
    case 'icemine':
      return {
        total: copy.moonModules.workOutput.kgWaterDay(Math.round(ICE_KG_DAY * k * w)),
        each: copy.moonModules.workOutput.kgDayEach(Math.round(ICE_KG_DAY * k)),
      };
    case 'he3mine':
      return { total: copy.moonModules.workOutput.helium3Day(fmtHe3(HE3_KG_DAY * k * w)), each: copy.moonModules.workOutput.dayEach(fmtHe3(HE3_KG_DAY * k)) };
    case 'hydroponics':
      return { total: copy.moonModules.workOutput.foodFor(crewMembers(HYDRO_FEEDS * w)), each: copy.moonModules.workOutput.eachFeeds(HYDRO_FEEDS) };
    case 'lab':
      return { total: labScience(w, modules), each: copy.moonModules.workOutput.hourEach(LAB_SCIENCE_PER_RESEARCHER) };
    case 'fuelcell':
      return { total: copy.moonModules.workOutput.runsPlant, each: '' };
    case 'workshop':
      return { total: copy.moonModules.workOutput.tonnesHour(SHOP_TONNES_H), each: '' };
    case 'soilmine':
    case 'smelter': {
      const each = id === 'soilmine' ? (SOIL_MINE.day * k) / MODULES[id].workers : (SMELTER.day * SMELTER.yield) / MODULES[id].workers,
        T = copy.moonModules.workOutput;
      return { total: (id === 'soilmine' ? T.soilDay : T.steelDay)(fmtTonnes(each * w)), each: T.tonnesEach(fmtTonnes(each)) };
    }
    case 'garage':
      return { total: copy.moonModules.workOutput.drivesRover, each: '' };
    default:
      return { total: '', each: '' };
  }
}

/** The line under the workers: "4 workers → 400 kg of water a day" (or, with too few to run it, what the fewest it
 *  runs with would make). `rich`: on a rich patch its base's rover found. */
export function workLine(id: ModuleId, w: number, modules: readonly MoonModuleInfo[], rich: boolean | number = false): { text: string; sub: string } {
  const min = Math.max(1, moduleMinWorkers(id));
  const out = workOutput(id, Math.max(min, w), modules, rich);
  if (w === 0) return { text: copy.moonModules.workLine.nobodyWorksHere, sub: out.total ? `${workers(min)} → ${out.total}` : '' };
  if (w < min) return { text: copy.moonModules.workLine.needsWorkersRun(min, w), sub: `${workers(min)} → ${out.total}` };
  return { text: `${workers(w)} → ${out.total}`, sub: w > 1 ? out.each : '' };
}

/** Why `more` crew can't be given work at module `m` (its + in the dialog, or a seat further on), or null if they
 *  can: the server's rule (lunarlife.ts cantHire), said at once. Only the crew the habitats with power house work;
 *  crew on their way get work once they've landed. */
export function cantAddWorker(m: Pick<MoonModuleInfo, 'hire'>, life: Pick<MoonLife, 'crew' | 'free' | 'room' | 'modules'>, more = 1): string | null {
  if (life.free >= more || (m.hire && more === 1)) return null;
  const jobs = life.modules.reduce((t, q) => t + q.workers, 0);
  return cantHire(jobs + more, life.crew, life.room) ?? copy.moonModules.cantAddWorker.everyoneHasJob;
}

/** The crew living in the landers (the habitats with power have no room for them), in words: what it means, and what
 *  to do about it ('' with a habitat switched off: its mayor did that). Null when they all live in habitats. */
export function landerLine(life: Pick<MoonLife, 'inLander' | 'landers' | 'modules' | 'sunUp'>): { text: string; fix: string } | null {
  const crew = life.inLander;
  if (crew <= 0) return null;
  const habs = life.modules.filter((m) => m.id === 'habitat');
  const fix = habs.some((m) => m.state === 'shed')
    ? life.sunUp
      ? copy.moonModules.landerLine.habitatsShortPower
      : copy.moonModules.landerLine.habitatsShortPowerForNight
    : habs.some((m) => m.state === 'off')
      ? ''
      : habs.some((m) => m.state === 'dark')
        ? copy.moonModules.landerLine.linkHabitatSolarArrayOr
        : habs.length
          ? copy.moonModules.landerLine.habitatsFull
          : copy.moonModules.landerLine.placeHabitatWithPower;
  return { text: copy.moonModules.landerLine.crewLivingInLanderS(crew, life.landers), fix };
}
/** landerLine in a line: all of it, or only what to do about it where `said` (the headline) has the rest; '' when
 *  that leaves nothing. */
export const landerSays = (l: { text: string; fix: string }, said = ''): string => [said.includes(l.text) ? '' : l.text, l.fix].filter(Boolean).join('. ');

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

const FC_MODE_NAMES: Record<FuelCellMode, string> = {
  auto: copy.moonModules.fcModeNames.auto,
  hydrogen: copy.moonModules.fcModeNames.hydrogen,
  power: copy.moonModules.fcModeNames.power,
};
/** An amount by the hour, in kg: "0.28 kg", "5.5 kg", "12.5 kg", "140 kg". */
const kgh = (v: number): string => `${v >= 100 ? n(Math.round(v)) : String(+v.toFixed(v < 1 ? 2 : 1))} kg`;

/** What a module that runs is doing now, in plain words with numbers, for the top of its dialog (fuelCellNow is the
 *  fuel cell plant's; tankStatus a tank's): what it makes or does, and when the base's stock of it still falls, or
 *  can't take more, why. Null for a module that isn't running (moduleStatus says why: no workers, no power, off) or
 *  that has nothing more to say. `rover`: a garage's rover, in a few words (roverStatus's short); `world`: the base's. */
export function moduleNow(
  m: MoonModuleInfo,
  life: Pick<MoonLife, 'crew' | 'sunUp' | 'power' | 'stocks' | 'caps' | 'rates' | 'modules'>,
  rover?: string,
  world: BaseWorld = MOON_BASE,
): { icon: string; text: string; level: StatusLevel } | null {
  if (m.id === 'solar') {
    if (!life.sunUp) return null;
    const arrays = life.modules.filter((q) => q.id === 'solar').length;
    const waste = life.power.waste;
    const use =
      waste > 0.05 ? copy.moonModules.moduleNow.itGoesUnused(kw(waste)) : copy.moonModules.moduleNow.allItUsed(life.power.split, kw(life.power.split));
    return { icon: '☀', text: copy.moonModules.moduleNow.making(kw(solarKw(m.dust)), arrays, kw(life.power.solar), use), level: 'ok' };
  }
  // (disabled till it does something: lunar.ts)
  if (m.id === 'control') return { icon: '📡', text: copy.moonModules.moduleNow.idleItDoesNothingFor, level: 'idle' };
  if (m.state !== 'running') return null;
  if (isSteelWork(m.id)) return { icon: '⛏', text: workOutput(m.id, m.workers, life.modules, groundOf(m)).total, level: 'ok' };
  const working = m.workers;
  const k = m.rich ? 1 + RICH_BONUS : 1;
  const tiny = 1e-6;
  const { stocks: st, caps, rates } = life;
  switch (m.id) {
    case 'icemine': {
      // (Mars' tent, with no one in it: so much for each)
      if (!defOf(m.id, world).workers) {
        const text = copy.moonModules.workOutput.kgWaterDay(Math.round(world.iceKgDay * k));
        return st.water >= caps.water - tiny
          ? { icon: '💧', text: copy.moonModules.moduleNow.butBasesWaterStoresFull(text), level: 'warn' }
          : { icon: '💧', text, level: 'ok' };
      }
      const made = (working * ICE_KG_DAY * k) / 24;
      const text = copy.moonModules.moduleNow.diggingKgIce(working * ICE_KG_DAY * k, kgh(made));
      if (st.water >= caps.water - tiny) return { icon: '⛏', text: copy.moonModules.moduleNow.butBasesWaterStoresFull(text), level: 'warn' };
      const r = rates?.water ?? 0;
      if (r < -RATE_EPS) {
        // (the biggest user: the fuel cell plants splitting it, the hydroponics bays, or the crew drinking it)
        const split = life.power.split / SPLIT_KWH_PER_KG,
          drink = (life.crew * CREW_WATER_KG_DAY) / 24;
        const bays = life.modules.filter((q) => q.id === 'hydroponics' && q.state === 'running'),
          grow = bays.reduce((t, q) => t + (q.water ?? 0), 0) / 24;
        const plants = life.modules.filter((q) => q.id === 'fuelcell' && q.state === 'running').length;
        const who =
          split >= Math.max(drink, grow)
            ? copy.moonModules.moduleNow.fuelCellPlantsSplitFuel(plants, kgh(split))
            : grow >= drink
              ? copy.moonModules.moduleNow.hydroponicsUse(bays.length, kgh(grow))
              : copy.moonModules.moduleNow.crewDrinksHour(kgh(drink));
        return { icon: '⛏', text: copy.moonModules.moduleNow.butBasesWaterFallsHour(text, kgh(-r), who), level: 'warn' };
      }
      return { icon: '⛏', text, level: 'ok' };
    }
    case 'he3mine': {
      const text = copy.moonModules.moduleNow.diggingHelium3Day(fmtHe3(working * HE3_KG_DAY * k));
      if (st.he3 >= caps.he3 - tiny) return { icon: '⚛', text: copy.moonModules.moduleNow.butItsTanksFull(text, fmtHe3(caps.he3)), level: 'warn' };
      return { icon: '⚛', text: copy.moonModules.moduleNow.storedNextLanderHomeTakes(text, fmtHe3(st.he3), fmtHe3(caps.he3)), level: 'ok' };
    }
    case 'hydroponics': {
      if (m.short) return { icon: '⚠', text: copy.moonModules.moduleStatus.notEnoughWater, level: 'warn' };
      const feeds = working * HYDRO_FEEDS;
      const text = copy.moonModules.moduleNow.growingFoodFor(crewMembers(feeds), kgh((feeds * CREW_FOOD_KG_DAY) / 24));
      if (st.food >= caps.food - tiny) return { icon: '🌱', text: copy.moonModules.moduleNow.butFoodStoresFull(text), level: 'warn' };
      const r = rates?.food ?? 0;
      if (r < -RATE_EPS)
        return {
          icon: '🌱',
          text: copy.moonModules.moduleNow.butBasesFoodFallsHour(text, kgh(-r), crewMembers(life.crew), kgh((life.crew * CREW_FOOD_KG_DAY) / 24)),
          level: 'warn',
        };
      return { icon: '🌱', text, level: 'ok' };
    }
    case 'lab':
      return { icon: '🔬', text: copy.moonModules.moduleNow.forWorldsResearch(labScience(working, life.modules)), level: 'ok' };
    case 'habitat':
      return m.crew
        ? { icon: '🏠', text: copy.moonModules.moduleNow.home(crewMembers(m.crew), HABITAT_ROOM), level: 'ok' }
        : { icon: '🏠', text: copy.moonModules.moduleNow.noOneLivesHere(HABITAT_ROOM), level: 'idle' };
    case 'garage':
      return rover ? { icon: '🚙', text: rover, level: 'ok' } : null;
    case 'dish':
      return { icon: '📡', text: copy.moonModules.moduleNow.trackingLandersLaunchedOrFrom(Math.round((1 - TRACKED_TRIP) * 100)), level: 'ok' };
    default:
      return null;
  }
}

/** What a hydroponics bay uses of the base's water a day: now, or (not running) with its workers, one at least. */
export function bayWater(m: Pick<MoonModuleInfo, 'state' | 'workers' | 'water'>): string {
  const on = m.state === 'running';
  return copy.moonModules.bayWater.uses(kgOf(on && m.water !== undefined ? m.water : Math.max(1, m.workers) * HYDRO_WATER_KG_DAY), on);
}
/** The base's hydroponics bays standing still for want of water, or when they will (`inTime`: a time from now, in
 *  words), in a line; null when there's water for them as far as the forecast goes. */
export function baysLine(life: Pick<MoonLife, 'modules' | 'toDry'>, inTime: (at: number) => string): string | null {
  if (life.modules.some((m) => m.id === 'hydroponics' && m.state === 'dry')) return copy.moonModules.bayWater.hydroponics(null);
  return life.toDry === null || life.toDry === undefined ? null : copy.moonModules.bayWater.hydroponics(inTime(life.toDry));
}

/** What a fuel cell plant is doing right now, in a line under its mode picker, and whether it's at work (`on`).
 *  The power figures are the whole base's, so with more than one plant at it, it says "the plants". The reasons it
 *  is idle are lifeFlows' own: no spare sunlight, no water above what splitting leaves (splitKeeps), full tanks, nothing short,
 *  empty tanks; when none of them fits (say the spare sunlight is on another grid), it just says idle. */
export function fuelCellNow(
  m: Pick<MoonModuleInfo, 'state' | 'mode' | 'workers'>,
  life: Pick<MoonLife, 'crew' | 'sunUp' | 'power' | 'stocks' | 'caps' | 'modules'>,
): { text: string; sub?: string; on: boolean } {
  const mode = m.mode ?? 'auto',
    name = FC_MODE_NAMES[mode];
  const idle = (why = ''): { text: string; on: boolean } => ({ text: copy.moonModules.fuelCellNow.idle(name, why), on: false });
  if (life.crew <= 0) return idle(copy.moonModules.fuelCellNow.nobodyAtBase);
  const { power: p, stocks: st } = life;
  // (full: the stores, which splitting fills; what supply canisters hold is on top, and only runs down)
  const caps = storeCaps(life);
  const tiny = 1e-6;
  const splits = mode !== 'power',
    burns = mode !== 'hydrogen';
  // (as lifeFlows: a step's breathing comes off first, and the water reserve is kept back from splitting)
  const stepDays = LIFE_STEP_MS / 86_400_000;
  const breath = life.crew * CREW_O2_KG_DAY * stepDays;
  const empty = st.hydrogen <= tiny ? copy.moonModules.fuelCellNow.tanksEmpty : st.oxygen <= breath + tiny ? copy.moonModules.fuelCellNow.noOxygenLeftBurn : '';
  if (m.state === 'unstaffed') {
    // (by night the habitats may have no power, so the crew lives in the lander and none can work here, its worker
    // too till the server frees their work: what the plant couldn't do anyway is the reason to say)
    if (!life.sunUp && burns && empty) return idle(empty);
    if (!life.sunUp && !burns) return idle(copy.moonModules.fuelCellNow.noSpareSunlightAtNight);
    return idle(copy.moonModules.fuelCellNow.itHasNoWorkers);
  }
  if (m.state !== 'running') return idle();
  // (the plants at work that can do it: with more than one, the base's figure is theirs together)
  const plants = (no: FuelCellMode): number => life.modules.filter((q) => q.id === 'fuelcell' && q.state === 'running' && (q.mode ?? 'auto') !== no).length;
  const storing = splits && p.split > tiny,
    giving = burns && p.fuelCell > tiny;
  const farmers = life.modules.reduce((t, q) => t + (q.id === 'hydroponics' && q.state === 'running' ? q.workers : 0), 0);
  const noWater = st.water <= splitKeeps(life.crew, farmers) + life.crew * CREW_WATER_KG_DAY * stepDays + tiny;
  const h2Full = st.hydrogen >= caps.hydrogen - tiny;
  // (full oxygen tanks still take what the crew breathes: splitting tops that up)
  const o2Full = st.oxygen >= caps.oxygen - 2 * breath - tiny;
  const sunDown = !life.sunUp;
  const why = sunDown ? copy.moonModules.fuelCellNow.night : copy.moonModules.fuelCellNow.notEnoughSun;
  // (what goes through the plants, kg an hour, as fuelCellRates works it out: water split, hydrogen burnt, water back)
  const splitKg = kgh(p.split / SPLIT_KWH_PER_KG),
    burnH2 = p.fuelCell / FC_KWH_PER_KG_H2,
    burnKg = kgh(burnH2),
    backKg = kgh(burnH2 * 9 * FC_WATER_RETURN);
  // (two lines: what it does and why, then what goes in and comes out an hour)
  if (storing && giving)
    return {
      text: copy.moonModules.fuelCellNow.makingOnOneGrid(name, kw(p.fuelCell), kw(p.split)),
      sub: copy.moonModules.fuelCellNow.hydrogenHInWaterH(burnKg, backKg, splitKg),
      on: true,
    };
  if (giving)
    return {
      text: copy.moonModules.fuelCellNow.making(name, kw(p.fuelCell), plants('hydrogen'), why),
      sub: copy.moonModules.fuelCellNow.hydrogenHInWaterH2(burnKg, backKg),
      on: true,
    };
  if (storing) {
    const spare = copy.moonModules.fuelCellNow.spareSun(kw(p.split), plants('power'));
    if (!h2Full)
      return {
        text: copy.moonModules.fuelCellNow.splittingWaterWith(name, spare),
        sub: copy.moonModules.fuelCellNow.waterHInHydrogenAnd(splitKg, o2Full),
        on: true,
      };
    return o2Full
      ? { text: copy.moonModules.fuelCellNow.tanksFull(name, spare), sub: copy.moonModules.fuelCellNow.waterHInOxygenOut(splitKg), on: true }
      : {
          text: copy.moonModules.fuelCellNow.splittingWaterForOxygenWith(name, spare),
          sub: copy.moonModules.fuelCellNow.waterInOxygenOutHydrogenFull(splitKg),
          on: true,
        };
  }
  const short = p.load > p.solar + tiny || life.modules.some((q) => q.state === 'shed');
  const spare = p.waste > tiny;
  if (burns && short) return idle(empty);
  if (splits && sunDown) return idle(mode === 'auto' ? copy.moonModules.fuelCellNow.nothingShortAtNight : copy.moonModules.fuelCellNow.noSpareSunlightAtNight);
  if (splits && spare) {
    if (noWater) return idle(copy.moonModules.fuelCellNow.noWaterSplit);
    // (no room in either tank, after this step's breathing: say oxygen from cargo over the tanks' size)
    if (h2Full && st.oxygen >= caps.oxygen + breath - tiny)
      return idle(mode === 'auto' ? copy.moonModules.fuelCellNow.tanksFullAndNothingShort : copy.moonModules.fuelCellNow.tanksAreFull);
    return idle();
  }
  if (splits) return idle(short ? copy.moonModules.fuelCellNow.noSpareSunlight : copy.moonModules.fuelCellNow.noSpareSunlightAllUsed);
  return idle(spare ? copy.moonModules.fuelCellNow.nothingShortSunWasted : copy.moonModules.fuelCellNow.nothingIsShort);
}

/** A small amount, readably: 0.83, 5.5, 12. */
export const fmtAmount = (v: number): string => (v >= 10 ? n(Math.round(v)) : String(+v.toFixed(v < 1 ? 2 : 1)));

/** Below this a stock counts as steady, kg an hour (a gram). */
export const RATE_EPS = 1e-3;
/** A stock's rate (MoonLife.rates), for the small + or − beside it: rising or falling, and by how much ("−1.2 kg an
 *  hour"). Null when it's steady, or full and not changing. */
export function rateMark(k: LifeStock, kgPerHour: number | undefined): { up: boolean; text: string } | null {
  if (kgPerHour === undefined || !Number.isFinite(kgPerHour) || Math.abs(kgPerHour) < RATE_EPS) return null;
  const a = Math.abs(kgPerHour);
  const amount = a < 0.1 ? `${fmtAmount(a * 1000)} g` : `${fmtAmount(a)} kg`;
  return { up: kgPerHour > 0, text: copy.moonModules.rateMark.hour(kgPerHour, amount) };
}

/** "1 h 20 min", "45 min" */
const hm = (ms: number): string => {
  const m = Math.round(ms / 60_000);
  return m >= 60 ? `${Math.floor(m / 60)} h${m % 60 ? ` ${m % 60} min` : ''}` : `${m} min`;
};

/** Where the base's ice search stands once it found ice (rover.ts IceFind): after how long a drive. */
export function iceStatus(b: Pick<MoonBaseInfo, 'ice'>): { icon: string; text: string } {
  const d = b.ice?.driven;
  return {
    icon: '🧊',
    text: d ? copy.moonModules.iceStatus.iceFoundAfterDriving(hm(d), Math.round(roverTiles(d))) : copy.moonModules.iceStatus.iceFound,
  };
}

/** The base's rover (rover.ts), in a line: out looking for ice or surveying the plot, or why it's parked (or, with
 *  no garage, the ice found or the need of one), and its colour. `short` for the corner box. */
export function roverStatus(
  b: Pick<MoonBaseInfo, 'ice' | 'rover'>,
  life: Pick<MoonLife, 'modules' | 'sunUp'>,
  now: number,
): { icon: string; text: string; short: string; level: StatusLevel } {
  const r = b.rover;
  const driven = r ? roverDriven(r, now) : 0;
  const tiles = n(Math.round(roverTiles(driven)));
  const g = r && life.modules.find((m) => m.id === 'garage' && m.x === r.x && m.y === r.y);
  if (b.ice && (!r || !g)) return { ...iceStatus(b), short: copy.moonModules.roverStatus.iceFound, level: 'ok' };
  if (!r || !g)
    return {
      icon: '🧊',
      text: copy.moonModules.roverStatus.noIceFoundYet,
      short: copy.moonModules.roverStatus.findIce,
      level: 'warn',
    };
  const looking = !b.ice;
  if (r.out)
    return looking
      ? {
          icon: '🚙',
          text: copy.moonModules.roverStatus.roverOutLookingForIce(tiles, hm(driven)),
          short: copy.moonModules.roverStatus.roverLookingForIceTiles(tiles),
          level: 'ok',
        }
      : { icon: '🚙', text: copy.moonModules.roverStatus.roverOutSurveyingPlot, short: copy.moonModules.roverStatus.roverSurveying, level: 'ok' };
  const why =
    g.state === 'unstaffed' || !g.workers
      ? copy.moonModules.roverStatus.garageNeedsDriver
      : g.state === 'dark'
        ? copy.moonModules.roverStatus.garageHasNoPower
        : g.state === 'shed'
          ? copy.moonModules.roverStatus.notEnoughPower
          : g.state === 'off'
            ? g.on && !g.night && !life.sunUp
              ? copy.moonModules.roverStatus.itWaitsForLunarDay
              : copy.moonModules.roverStatus.garageSwitchedOff
            : copy.moonModules.roverStatus.settingOut;
  // (once ice is found a parked rover is the mayor's choice, not a worry)
  return {
    icon: '🅿',
    text: copy.moonModules.roverStatus.roverParked(why, looking && driven > 0 ? tiles : null),
    short: copy.moonModules.roverStatus.roverParkedShort(why),
    level: looking && why !== copy.moonModules.roverStatus.settingOut ? 'warn' : 'ok',
  };
}

/** What the rover found after the ice (rover.ts SurveyInfo), in a line: "12 samples (+5,400 science) · 2 rich
 *  patches"; '' before its first find. */
export function surveyLine(s: SurveyInfo | undefined): string {
  if (!s || (!s.samples && !s.deposits.length)) return '';
  const parts: string[] = [];
  if (s.samples) parts.push(copy.moonModules.surveyLine.sampleS(s.samples, Math.round(s.science)));
  if (s.deposits.length) parts.push(copy.moonModules.surveyLine.richPatchEs(s.deposits.length));
  return parts.join(' · ');
}
/** A find's icon (SurveyFind.kind). */
export const findIcon = (k: SurveyFind['kind']): string => (k === 'ice' ? '🧊' : k === 'he3' ? '⚛' : '🪨');

// ---- a storage tank ----
/** What a tank can hold, as its dialog's buttons name it. */
export const TANK_NAMES: Record<TankHolds, { icon: string; name: string }> = {
  water: { icon: '💧', name: copy.moonModules.tankNames.water.name },
  oxygen: { icon: '🫧', name: copy.moonModules.tankNames.oxygen.name },
  hydrogen: { icon: '🔋', name: copy.moonModules.tankNames.hydrogen.name },
  methane: { icon: '🔥', name: copy.moonModules.tankNames.methane.name },
};
/** ... of steel or glass, tonnes to a tenth. */
export const tonnesOf = (v: number): string => `${+v.toFixed(1)} t`;
export const kgOf = (v: number): string => `${fmtAmount(v)} kg`;
/** How full the base's stock of `k` is, all its stores together, for a tank's button: "2,400 of 3,000 kg". */
export function stockFill(k: CanisterHolds | TankHolds, life: Pick<MoonLife, 'stocks' | 'caps'>): string {
  return `${fmtAmount(stockOf(life.stocks, k))} of ${kgOf(stockOf(life.caps, k))}`;
}
/** What switching a tank that holds `holds` to something else does to it, said before the mayor switches: what the
 *  base's other stores can't take is vented (tankVent). `vents`: kg. */
export function tankSwitchLine(holds: TankHolds, life: Pick<MoonLife, 'stocks' | 'caps'>, world?: BaseWorld): { text: string; vents: number } {
  const vents = tankVent(life.stocks, life.caps, holds, world);
  if (vents > 1e-6) return { text: copy.moonModules.tankSwitchLine.switchingVents(kgOf(vents), holds), vents };
  if (stockOf(life.stocks, holds) <= 1e-6) return { text: copy.moonModules.tankSwitchLine.baseHasNo(holds), vents: 0 };
  return { text: copy.moonModules.tankSwitchLine.switchingVentsNothing(kgOf(stockOf(life.stocks, holds)), holds), vents: 0 };
}
/** A tank's state, for the top of its dialog and its row in the Base panel: "Holds water: the base has 2,400 of
 *  3,000 kg", or empty (nothing picked yet). */
export function tankStatus(holds: TankHolds | undefined, life: Pick<MoonLife, 'stocks' | 'caps'>): { icon: string; text: string; level: StatusLevel } {
  if (!holds) return { icon: '◌', text: copy.moonModules.tankStatus.empty, level: 'idle' };
  return { icon: TANK_NAMES[holds].icon, text: copy.moonModules.tankStatus.holdsBaseHas(holds, stockFill(holds, life)), level: 'ok' };
}

// ---- supply canisters ----
/** What a supply canister holds, in its dialog and the Base panel. */
export const CANISTER_NAMES: Record<CrateHolds, { icon: string; name: string }> = {
  water: { icon: '💧', name: copy.moonModules.canisterNames.water.name },
  oxygen: { icon: '🫧', name: copy.moonModules.canisterNames.oxygen.name },
  hydrogen: { icon: '🔋', name: copy.moonModules.canisterNames.hydrogen.name },
  food: { icon: '🥫', name: copy.moonModules.canisterNames.food.name },
  steel: { icon: GOODS.steel.icon, name: GOODS.steel.name.toLowerCase() },
  glass: { icon: GOODS.glass.icon, name: GOODS.glass.name.toLowerCase() },
};
/** The base's supply canisters of each stock: how many, and the kg they hold when full. */
export function canistersOf(modules: readonly Pick<MoonModuleInfo, 'id' | 'contents'>[]): Record<CrateHolds, { n: number; kg: number }> {
  const out = Object.fromEntries(CRATE_HOLDS.map((k) => [k, { n: 0, kg: 0 }])) as Record<CrateHolds, { n: number; kg: number }>;
  for (const m of modules)
    if (m.id === 'canister' && m.contents) {
      out[m.contents].n++;
      if (isCanisterHolds(m.contents)) out[m.contents].kg += CANISTER_KG[m.contents];
    }
  return out;
}
/** What the base's stores hold, its supply canisters aside (life.caps counts them): what production fills. */
export function storeCaps(life: Pick<MoonLife, 'caps' | 'modules' | 'crated'>): LifeStocks {
  const c = canistersOf(life.modules);
  const out = { ...life.caps };
  for (const k of CANISTER_HOLDS) out[k] = Math.max(0, out[k] - (life.crated ? (life.crated[k] ?? 0) : c[k].kg));
  return out;
}
/** What is in the base's supply canisters of `k` (Mars: as the server says, `crated`). */
export function inCanisters(k: CrateHolds, life: Pick<MoonLife, 'stocks' | 'caps' | 'modules' | 'crated'>): number {
  if (life.crated || !isCanisterHolds(k)) return life.crated?.[k] ?? 0;
  return Math.max(0, Math.min(canistersOf(life.modules)[k].kg, life.stocks[k] - storeCaps(life)[k]));
}
/** A supply canister's state, for the top of its dialog: what of the base's stock is in canisters, all told. */
export function canisterStatus(
  contents: CrateHolds,
  life: Pick<MoonLife, 'stocks' | 'caps' | 'modules' | 'crated'>,
): { icon: string; text: string; level: StatusLevel } {
  const inCans = inCanisters(contents, life);
  return {
    icon: CANISTER_NAMES[contents].icon,
    text: copy.moonModules.canisterStatus.leftInCanisters(
      isCanisterHolds(contents) ? kgOf(inCans) : tonnesOf(inCans),
      contents,
      canistersOf(life.modules)[contents].n,
    ),
    level: 'ok',
  };
}
/** How a supply canister runs down (the base uses canisters first; an empty one is taken away). */
export function canisterLine(): string {
  return copy.moonModules.canisterLine.usedUpFirst;
}
/** What taking a supply canister up vents (canisterVent), said before: kg, and in words. */
export function canisterVentLine(contents: CanisterHolds, life: Pick<MoonLife, 'stocks' | 'caps'>): { text: string; vents: number } {
  const vents = canisterVent(life.stocks, life.caps, contents);
  if (vents > 1e-6) return { text: copy.moonModules.canisterVentLine.removingItLoses(kgOf(vents), contents), vents };
  return { text: copy.moonModules.canisterVentLine.removingItLosesNothing, vents: 0 };
}

// ---- a store for solids ----
/** A store's state, for the top of its dialog and its row in the Base panel: "Holds food: the base has 2,400 of
 *  3,000 kg". */
export function storeStatus(holds: StoreHolds | undefined, base: StoreBase): { icon: string; text: string; level: StatusLevel } {
  if (!holds) return { icon: '◌', text: copy.moonModules.storeStatus.empty, level: 'idle' };
  return { icon: storeName(holds).icon, text: copy.moonModules.storeStatus.holdsBaseHas(storeName(holds).name, storeFill(holds, base).text), level: 'ok' };
}
/** What a store's panel needs of its base. */
export interface StoreBase {
  life: Pick<MoonLife, 'stocks' | 'caps' | 'aboard' | 'crated' | 'modules'>;
  goods?: GoodsStock;
  world: BaseWorld;
}
export const storeName = (k: StoreHolds): { icon: string; name: string } =>
  k === 'food' ? CANISTER_NAMES.food : { icon: GOODS[k].icon, name: GOODS[k].name.toLowerCase() };
/** The base's stock of `k` and what it can be, all stores (and what is still aboard the landers, and in crates). */
export function storeFill(k: StoreHolds, { life, goods, world }: StoreBase): { have: number; cap: number; text: string } {
  const have = k === 'food' ? life.stocks.food : (goods?.[k] ?? 0),
    cap = k === 'food' ? life.caps.food : materialCap(life.modules, k, world) + (life.aboard?.[k] ?? 0) + (life.crated?.[k] ?? 0);
  const n = k === 'food' ? fmtAmount(have) : String(+have.toFixed(1));
  return { have, cap, text: `${n} of ${k === 'food' ? kgOf(cap) : tonnesOf(cap)}` };
}
/** Why module `m` of a base where nothing is ever lost (Mars) can't be switched, or null: the other stores have no room
 *  for what it holds. */
export function noRoomLine(m: Pick<MoonModuleInfo, 'x' | 'y'>, { life, goods, world }: StoreBase): string | null {
  const at = life.modules.find((q) => q.x === m.x && q.y === m.y);
  if (!world.landerHolds || !at) return null;
  const lost = noRoomWithout({ modules: life.modules, stocks: life.stocks, goods, aboard: life.aboard, world }, at);
  return lost.length ? copy.moonEvents.moonBases.noRoomFor(lost) : null;
}

/** What emptying tank or store `m` would throw away (emptyLoses), and how much of that the base's crew needs for their
 *  flight home, kg. */
export function emptying(m: Pick<MoonModuleInfo, 'x' | 'y'>, crew: number, { life, goods, world }: StoreBase): { lost: number; home: number } {
  const at = life.modules.find((q) => q.x === m.x && q.y === m.y);
  const lost = at ? emptyLoses({ modules: life.modules, stocks: life.stocks, goods, aboard: life.aboard, world }, at) : 0;
  const k = at?.holds;
  if (k !== 'oxygen' && k !== 'methane') return { lost, home: 0 };
  const has = inTanks(life, k),
    need = (world.returnFuel?.[k] ?? 0) * crew;
  return { lost, home: Math.max(0, Math.min(need, has) - (has - lost)) };
}

// ---- dust on the solar arrays (lunardust.ts) ----
/** What these solar arrays make in sunlight, kW, what they would clean, and the share lost to dust, in whole percent. */
export function arraysMake(arrays: readonly Pick<MoonModuleInfo, 'dust'>[]): { kw: number; clean: number; lost: number } {
  const clean = arrays.length * SOLAR_KW;
  const made = arrays.reduce((t, m) => t + solarKw(m.dust), 0);
  return { kw: Math.round(made * 10) / 10, clean, lost: clean ? Math.round((1 - made / clean) * 100) : 0 };
}

// ---- the Base panel's module list ----
/** Modules the Base panel lists as one row for all of them ("Solar array × 10"): those with no workers, no switches
 *  and nothing held. The solar arrays, and the landing pads (a click steps through their parked landers: rowOpens). */
export const ROW_GROUPED: ReadonlySet<ModuleId> = new Set<ModuleId>(['solar', 'pad']);

/** What keeps a module from its work that its mayor can fix: no power where it stands, shut down for power, or
 *  switched off (not off for the night, as set, nor a base on standby: its modules are on). Null: nothing. */
export function moduleTrouble(m: Pick<MoonModuleInfo, 'state' | 'on'>): 'dark' | 'shed' | 'off' | null {
  if (m.state === 'dark' || m.state === 'shed') return m.state;
  return m.state === 'off' && !m.on ? 'off' : null;
}
const TROUBLE_WORDS = { dark: copy.moonModules.troubleWords.dark, shed: copy.moonModules.troubleWords.shed, off: copy.moonModules.troubleWords.off } as const;

/** A row of the Base panel's module list. */
export interface ModuleRow {
  /** the one a click opens: the first with trouble, else with a lander parked, else with one coming in, else the first */
  open: MoonModuleInfo;
  /** the modules it stands for, in the base's order (just one, but for ROW_GROUPED) */
  members: MoonModuleInfo[];
  /** of a row of more than one, those with trouble: "1 unpowered, 2 switched off"; '' when none */
  trouble: string;
  /** of them, those with no trouble */
  working: number;
}

/** The Base panel's module rows, in the base's order: a row each, but the ROW_GROUPED modules of a kind in one, where
 *  the first of them stands. */
export function moduleRows(mods: readonly MoonModuleInfo[]): ModuleRow[] {
  const rows: ModuleRow[] = [];
  const grouped = new Map<ModuleId, ModuleRow>();
  for (const m of mods) {
    const row = ROW_GROUPED.has(m.id) ? grouped.get(m.id) : undefined;
    if (row) {
      row.members.push(m);
      continue;
    }
    const r: ModuleRow = { open: m, members: [m], trouble: '', working: 0 };
    rows.push(r);
    if (ROW_GROUPED.has(m.id)) grouped.set(m.id, r);
  }
  for (const r of rows) {
    const bad = r.members.filter((m) => moduleTrouble(m));
    r.open = bad[0] ?? r.members.find((m) => m.lander === 'parked') ?? r.members.find((m) => m.lander === 'coming') ?? r.members[0];
    r.working = r.members.length - bad.length;
    if (r.members.length > 1)
      r.trouble = (['dark', 'shed', 'off'] as const)
        .map((k) => [bad.filter((m) => moduleTrouble(m) === k).length, TROUBLE_WORDS[k]] as const)
        .filter(([c]) => c > 0)
        .map(([c, w]) => `${c} ${w}`)
        .join(', ');
  }
  return rows;
}
/** The module a click on row `r` opens. With landers parked on more than one of its pads: the next of those after
 *  `last`, the pad the row opened before, round and round, so each can be flown home or scrapped. */
export function rowOpens(r: ModuleRow, last: { x: number; y: number } | null): MoonModuleInfo {
  const i = last ? r.members.findIndex((m) => m.x === last.x && m.y === last.y) : -1;
  if (i < 0 || r.open.lander !== 'parked') return r.open;
  return r.members.slice(i + 1).find((m) => m.lander === 'parked') ?? r.open;
}
/** What the landing pads of a row hold together, only what there is: "2 free · 1 lander parked · 1 coming in" (a narrow
 *  row breaks it between these, not inside one: no-break spaces). */
export function padsLine(pads: readonly Pick<MoonModuleInfo, 'lander'>[]): string {
  const parked = pads.filter((m) => m.lander === 'parked').length;
  const coming = pads.filter((m) => m.lander === 'coming').length;
  const free = pads.length - parked - coming;
  const c = copy.moonModules.padsLine;
  return [free && c.free(free), parked && c.parked(parked), coming && c.comingIn(coming, parked)]
    .flatMap((t) => (t ? [t.replaceAll(' ', '\u00a0')] : []))
    .join('\u00a0· ');
}

/** The fuel for the way home, kg: what the tanks and crates hold, not the landers (but `on`, the one leaving). */
export const inTanks = (life: Pick<MoonLife, 'stocks' | 'aboard'>, k: 'methane' | 'oxygen', on?: Pick<MoonModuleInfo, 'aboard'>): number =>
  Math.max(0, stockOf(life.stocks, k) - (k === 'oxygen' ? (life.aboard?.oxygen ?? 0) - (on?.aboard?.oxygen ?? 0) : 0));

/** How an outline or blueprint on the map stands (Query on it): being built, waiting its turn, or what holds it up. */
export interface OutlineNow {
  state: 'building' | 'queued' | 'short' | 'stopped' | 'noShop' | 'blocked' | 'rover';
  /** its tiles: a line of power cable is one row (shopRows); its row's place in the queue, from 1, and the rows there */
  tiles: MarsPlan[];
  place: number;
  of: number;
  /** tonnes of it made, and all told */
  done: number;
  all: number;
  /** the material it waits for, once what is there is in it; null: it can be finished */
  waits: MaterialId | null;
  /** the materials it still takes, and what those before it in the queue leave */
  needs: Record<MaterialId, number>;
  left: Record<MaterialId, number>;
  /** ms till it's done at this pace; null: not with what is there */
  ms: number | null;
}
/** `shops`: the base's workshops, and how many of them run. */
export function outlineNow(
  plan: MarsPlan,
  plans: readonly MarsPlan[],
  goods: GoodsStock | undefined,
  shops: { all: number; running: number },
  world: BaseWorld,
): OutlineNow {
  const rows = shopRows(plans),
    i = rows.findIndex((r) => r.some((q) => q.x === plan.x && q.y === plan.y && q.id === plan.id));
  const tiles = rows[i] ?? [plan],
    each = shopTonnes(plan.id, world);
  const before = i < 0 ? [] : rows.slice(0, i).flat(),
    ahead = shopAhead([...before, ...tiles], goods, world),
    mine = ahead.slice(before.length),
    needs = shopLeft(tiles, {}, world);
  for (const k of MATERIAL_IDS) needs[k] = Math.abs(needs[k]);
  const out = {
    tiles,
    place: i + 1,
    of: rows.length,
    done: tiles.reduce((t, q) => t + (q.done ?? 0), 0),
    all: each * tiles.length,
    waits: mine.find((a) => a.waits)?.waits ?? null,
    needs,
    left: shopLeft(before, goods, world),
    ms: null,
  };
  if (i < 0) return { ...out, state: 'rover' };
  if (tiles.every((q) => shopMade(q, world))) return { ...out, state: 'blocked' };
  if (!shops.all) return { ...out, state: 'noShop' };
  if (!shops.running) return { ...out, state: 'stopped' };
  // (one waiting before it is passed by)
  if (!mine.some((a) => a.can > 0)) return { ...out, state: 'short' };
  const ms = out.waits ? null : (ahead.reduce((t, a) => t + a.can, 0) / (SHOP_TONNES_H * shops.running)) * 3_600_000;
  return { ...out, state: ahead.findIndex((a) => a.can > 0) >= before.length ? 'building' : 'queued', ms };
}
