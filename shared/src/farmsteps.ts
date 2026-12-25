// What a farm can use, step by step, so that a new farmer starts with little: opened by its first harvest, then by all it
// has sold ($, FarmState.sold). The server refuses what isn't open; the page leaves it out, but for the next step's.
import { copy } from './copy/index.ts';
import { CROP, isCropId, type CropId } from './farmcrops.ts';
import type { FarmPlace } from './farm.ts';
import type { FarmView } from './farmmsg.ts';

type Tool = 'query' | 'bulldozer' | 'field' | 'unfield' | 'track' | 'silo' | 'pump' | 'pasture' | 'cowbarn' | 'road';
/** A tool, a crop, a view, or more tractors. */
export type FarmThing = Tool | CropId | FarmView | 'tractor';
export interface FarmStage {
  /** 'harvest': the first one brought in; else $ sold in all */
  needs: 'harvest' | number;
  opens: readonly FarmThing[];
}
export const FARM_STAGES: readonly FarmStage[] = [
  { needs: 0, opens: ['query', 'bulldozer', 'field', 'unfield', 'track', 'wheat', 'corn', 'clover', 'farm', 'ground'] },
  // (and loans)
  { needs: 'harvest', opens: ['silo', 'tractor', 'pump', 'canola', 'soy', 'water', 'food'] },
  { needs: 500_000, opens: ['pasture', 'cowbarn', 'potato'] },
  // (and spraying)
  { needs: 1_250_000, opens: ['pests'] },
  // (and selling ahead, and trucks to cities)
  { needs: 2_500_000, opens: ['road'] },
];
const THINGS: ReadonlySet<string> = new Set(FARM_STAGES.flatMap((s) => s.opens));
export const isFarmThing = (v: string): v is FarmThing => THINGS.has(v);

/** Does crop `id` ripen before the frost in a normal year at `p`? */
export function ripens(p: FarmPlace, id: CropId): boolean {
  const c = CROP[id];
  let grown = -1;
  for (let d = 61; d < 360; d++) {
    const at = (d + (p.south ? 180 : 0) + 345) % 360,
      m = Math.floor(at / 30),
      f = (at % 30) / 30,
      temp = p.temp[m] * (1 - f) + p.temp[(m + 1) % 12] * f;
    if (grown < 0) {
      if (d > c.sowBy) return false;
      if (temp >= c.sowTemp) grown = 0;
      continue;
    }
    // (nights are 6 degrees colder, a cold spell some more)
    if (grown > 0.1 && temp - 10 < c.frost) return false;
    grown += Math.max(0, Math.min(temp, 30) - c.base) / c.need;
    if (grown >= 1) return true;
  }
  return false;
}
/** The stages at a place: in a desert the pump is there from the start, as nothing grows without; where corn doesn't
 *  ripen canola is, and corn comes in its place. */
export function farmStages(p: FarmPlace): readonly FarmStage[] {
  const first: FarmThing[] = [],
    later: FarmThing[] = [];
  if (p.rain.reduce((a, b) => a + b, 0) < 200) first.push('pump', 'water');
  if (!ripens(p, 'corn')) {
    first.push('canola');
    later.push('corn');
  }
  if (!first.length) return FARM_STAGES;
  return FARM_STAGES.map(({ needs, opens }, k) => ({
    needs,
    opens: [...opens.filter((t) => (k ? !first.includes(t) : !later.includes(t))), ...(k === 0 ? first : k === 1 ? later : [])],
  }));
}
/** The stage that opens `t`. */
export const stageOf = (stages: readonly FarmStage[], t: FarmThing): number => stages.findIndex((s) => s.opens.includes(t));

/** What it is called. */
export function farmThingName(t: FarmThing): string {
  const F = copy.farm;
  if (t === 'tractor') return F.bar.tractors;
  if (isCropId(t)) return F.crops[t];
  if (Object.hasOwn(F.views, t)) return F.steps.view(F.views[t as FarmView]);
  return t === 'query' ? copy.buildings.tools.query.name : F.tools[t as Exclude<Tool, 'query'>];
}
/** What stage `s` still needs, short, for a locked tool ("$250k sold"). */
export const stageNeeds = (s: FarmStage): string => (s.needs === 'harvest' ? copy.farm.steps.harvest : copy.farm.steps.sold(s.needs));
