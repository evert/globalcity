// A building taken down and its ground laid as a park, whoever's it is and for free: the Moon rock museums at the Moon
// reset (moonreset.ts), the Christmas trees after the holidays (game.ts).
import { CHUNK, DIRT, applyBuildRules, chunkKey, clearFootprint, type BuildPlayer } from '@globalcity/shared';
import type { World } from './world.ts';

/** The custom building with its top-left tile at (x, y) becomes a park, tile by tile as the Park tool lays one (a
 *  dragged box: mostly lawn); returns the tiles laid. */
export function buildingToPark(world: World, x: number, y: number): number {
  const b = world.buildings.at(x, y);
  if (!b) return 0;
  const mine = new Set<string>();
  for (let dy = 0; dy < b.h; dy++) for (let dx = 0; dx < b.w; dx++) mine.add(chunkKey(Math.floor((b.x + dx) / CHUNK), Math.floor((b.y + dy) / CHUNK)));
  clearFootprint(world, { cx: b.x + 1, cy: b.y + 1, w: b.w, h: b.h }, () => DIRT);
  const builder: BuildPlayer = {
    funds: Number.MAX_SAFE_INTEGER,
    ownsChunk: (cx, cy) => mine.has(chunkKey(cx, cy)),
    unlocked: () => [],
    inSeason: () => true,
    railLinked: false,
    countMilestone: () => 0,
    countCustom: () => 0,
    sciencePool: 0,
  };
  let laid = 0;
  for (let dy = 0; dy < b.h; dy++) for (let dx = 0; dx < b.w; dx++) if (applyBuildRules(world, builder, 'park', b.x + dx, b.y + dy, { fill: true }).ok) laid++;
  return laid;
}
