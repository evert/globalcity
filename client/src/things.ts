// What the Query tool calls the things drawn on the map that are no tile of it: a heat shield or a wreck lying on Mars,
// ice on the Moon, a lander on Venus. The server names only the tile under them (queryTile). Those that move are found
// as they are drawn instead (hits.ts). Every picture on the map is accounted for in client/test/things.test.ts.
import { AHEAD, copy, groundAt, isDirt, wrapX, type MarsBaseInfo, type MarsShield, type MarsWreck, type MoonBaseInfo } from '@globalcity/shared';
import type { MarsHeights } from './marsrocks.ts';
import type { MarsMine } from './marsmap.ts';

export type ThingId = keyof typeof copy.query.things;
/** What lies or stands on a tile: its name, and its city's colour. */
export interface Thing {
  name: string;
  color?: string;
}
const T = copy.query.things;
const cityThing = (id: ThingId, c: { cityName: string; color: string }): Thing => ({ name: copy.query.cityThing(c.cityName, T[id]), color: c.color });

/** A lander's footprint on Mars (tiles). */
const LANDER = 3;
const on = (q: { x: number; y: number }, x: number, y: number, size = 1): boolean => {
  const dx = wrapX(x - q.x);
  return dx < size && y >= q.y && y < q.y + size;
};

export interface MarsThings {
  wrecks: readonly MarsWreck[];
  shields: readonly MarsShield[];
  bases: readonly MarsBaseInfo[];
  mine: MarsMine | null;
  heights: MarsHeights;
}
/** What is on Mars' tile (x, y), `v` its tile, at `now` (the server's clock); the topmost drawn. */
export function marsThing(m: MarsThings, x: number, y: number, v: number, now: number): Thing | null {
  for (const b of m.bases) {
    if (b.parked?.some((q) => on(q, x, y, LANDER))) return cityThing(b.parkedCargo?.some((q) => on(q, x, y, LANDER)) ? 'cargoLander' : 'crewLander', b);
    const down = b.coming?.find((q) => q.down <= now && on(q, x, y, LANDER));
    if (down) return cityThing(down.crew ? 'crewLander' : 'cargoLander', b);
  }
  const wreck = m.wrecks.find((w) => on(w, x, y, w.lander ? LANDER : 1));
  if (wreck) return cityThing(wreck.lander ? 'landerWreck' : 'roverWreck', wreck);
  if (m.shields.some((q) => q.at <= now && on(q, x, y))) return { name: T.heatShield };
  if (m.bases.some((b) => b.meteorite && on(b.meteorite, x, y))) return { name: copy.marsBase.meteorite };
  if (!isDirt(v)) return null;
  if (m.mine && drilled(m.mine, x, y)) return { name: T.drillHole };
  // (the rocks are worked out from the heights round the tile: not till they are here)
  if (!m.heights.ready(x - 1, y - 1, x + 1, y + 1)) return null;
  const g = groundAt(m.heights, x, y);
  return g === AHEAD.rock ? { name: T.rock } : g === AHEAD.sand ? { name: T.sand } : null;
}
/** Has my rover drilled a hole there (marsmap.ts goals)? */
function drilled(mine: MarsMine, x: number, y: number): boolean {
  return mine.goals.some((g) => {
    const dx = wrapX(x - g.x),
      dy = y - g.y;
    if ((g.kind !== 'site' && g.kind !== 'river') || dx >= g.w || dy < 0 || dy >= g.h) return false;
    return mine.done[g.kind] !== undefined || (g.kind === 'site' && ((mine.site >> (dy * g.w + dx)) & 1) === 1);
  });
}

/** What the rovers found on the Moon's tile (x, y). */
export function moonThing(bases: readonly MoonBaseInfo[], x: number, y: number): Thing | null {
  for (const b of bases) {
    const d = b.survey?.deposits?.find((q) => q.x === x && q.y === y);
    if (d) return { name: d.kind === 'ice' ? T.richIce : T.richHe3 };
    if (b.ice?.x === x && b.ice.y === y) return { name: T.ice };
  }
  return null;
}
