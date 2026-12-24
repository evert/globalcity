// A farm on the map's tiles: its fields and what grows there are tiles like any other (saved, sent and drawn with them),
// their kind worked out from the farm's state.
import { CROPS } from './farmcrops.ts';
import { Cover, type FarmTiles } from './farm.ts';
import {
  CROP_STAGES,
  CROP_STATES,
  DIRT,
  FIELD_SOILS,
  LOMASK,
  describeField,
  fieldKind,
  isBuried,
  isFieldId,
  isRoad,
  isRubble,
  isTrack,
  isTree,
} from './tiles.ts';

/** share grown from which each stage after the first shows */
const STAGE_AT = [0.07, 0.2, 0.4, 0.62, 1];
const CORN = CROPS.findIndex((c) => c.id === 'corn');

/** What a map tile is to a farm. */
export function farmCover(v: number): Cover {
  if (isTrack(v)) return Cover.Track;
  if (isRoad(v)) return Cover.Road;
  if (isTree(v) || isRubble(v)) return Cover.Trees;
  const id = v & LOMASK;
  return id === DIRT || id === 1 || isFieldId(id) || isBuried(v) ? Cover.Open : Cover.Other;
}

/** The kind of field tile i, now `was` (soil dries and wets with some play, so that it doesn't change with every
 *  shower); `holds`: the water its ground holds. */
export function fieldTile(t: FarmTiles, i: number, holds: number, was: number): number {
  const c = t.crop[i],
    ruts = t.worn[i] === 0 ? 0 : t.worn[i] < 3 ? 1 : 2;
  let look: number;
  if (c) {
    let stage = 0;
    while (stage < CROP_STAGES - 1 && t.grown[i] >= STAGE_AT[stage]) stage++;
    const state = t.dead[i] ? 3 : t.pests[c - 1][i] > 0.35 ? 2 : t.health[i] < 0.6 ? 1 : 0;
    look = FIELD_SOILS + ((c - 1) * CROP_STAGES + stage) * CROP_STATES + state;
  } else if (t.stubble[i]) look = t.stubble[i] - 1 === CORN ? 3 : 2;
  else {
    const wasWet = isFieldId(was) && describeField(was).look === 1;
    look = t.water[i] / holds > (wasWet ? 0.55 : 0.75) ? 1 : 0;
  }
  return fieldKind(look, ruts, t.field[i]);
}
