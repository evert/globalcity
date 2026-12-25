// The world on the screen: which one, and what only its map has (whose plots are whose, who is looking round). One of
// these at a time, replaced whole as the page goes to another world, so nothing of one world shows on the next. What
// is the same wherever we look (the mayor, the date, the Moon bases, ...) is AppState's, which holds this as `here`.
import type { ClaimInfo, PlayerPublic, Presence, WorldId } from '@globalcity/shared';
import { WORLD_DEFS, type WorldDef } from './worlddefs.ts';
import { CHUNKS_X, CHUNKS_Y, MAX_CHUNKS_PER_PLAYER, chunkKey, hasPlot, plotsOf, type PlotAt } from '@globalcity/shared';

export class WorldView {
  /** what is different about it */
  readonly def: WorldDef;
  /** whose plots are whose: the cities' on the Earth, the bases' on the Moon */
  readonly claims = new Map<string, ClaimInfo>();
  /** latest presence frame (other online players looking at this world), replaced wholesale */
  presence: Presence[] = [];
  presenceAt = 0; // performance.now() of the last frame, 0 = never

  constructor(
    readonly world: WorldId,
    private readonly game: { me: PlayerPublic | null; myBase?: { cx: number | null; cy: number | null; plots?: readonly PlotAt[] } | null },
  ) {
    this.def = WORLD_DEFS[world];
  }

  claimAt(cx: number, cy: number): ClaimInfo | undefined {
    return this.claims.get(chunkKey(cx, cy));
  }
  ownsChunk(cx: number, cy: number): boolean {
    const c = this.claimAt(cx, cy);
    if (c) return !!this.game.me && c.ownerId === this.game.me.id;
    // (my Mars base's plots aren't claims: they are its base's, Dec 20)
    const b = this.world === 'mars' ? this.game.myBase : null;
    return !!b && hasPlot(plotsOf(b), cx, cy);
  }
  /** May I build on this plot (one of mine; the server has the final say). */
  canBuildOn(cx: number, cy: number): boolean {
    return this.ownsChunk(cx, cy) || this.ownsFarm(cx, cy);
  }
  /** Is my farm on this plot? */
  ownsFarm(cx: number, cy: number): boolean {
    const c = this.claimAt(cx, cy);
    return !!c?.farm && !!this.game.me && c.ownerId === `farm:${this.game.me.id}`;
  }
  /** My plots on this world. */
  myChunks(): ClaimInfo[] {
    const me = this.game.me?.id;
    return me ? [...this.claims.values()].filter((c) => c.ownerId === me) : [];
  }
  /** Centroid (in chunk units, fractional) of my plots here, or null. */
  myCentroid(): { cx: number; cy: number } | null {
    const mine = this.myChunks();
    if (!mine.length) return null;
    let sx = 0,
      sy = 0;
    for (const c of mine) {
      sx += c.cx + 0.5;
      sy += c.cy + 0.5;
    }
    return { cx: sx / mine.length, cy: sy / mine.length };
  }
  isAdjacentToMine(cx: number, cy: number): boolean {
    return this.ownsChunk(cx - 1, cy) || this.ownsChunk(cx + 1, cy) || this.ownsChunk(cx, cy - 1) || this.ownsChunk(cx, cy + 1);
  }
  /** Client-side hint only; the server is authoritative. Released plots, buildings and all, are plain unclaimed chunks. */
  canClaim(cx: number, cy: number): boolean {
    if (cx < 0 || cy < 0 || cx >= CHUNKS_X || cy >= CHUNKS_Y) return false;
    if (this.claims.has(chunkKey(cx, cy))) return false;
    const owned = this.myChunks().length;
    if (owned >= MAX_CHUNKS_PER_PLAYER) return false;
    return owned === 0 || this.isAdjacentToMine(cx, cy);
  }
  /**
   * The people living here: the sum of every city's population. Each claim carries its whole city's
   * population, so count one value per owner. Returns the total and the number of inhabited cities.
   */
  population(): { total: number; cities: number } {
    const perCity = new Map<string, number>();
    for (const c of this.claims.values()) perCity.set(c.ownerId, c.pop ?? 0);
    let total = 0,
      cities = 0;
    for (const pop of perCity.values())
      if (pop > 0) {
        total += pop;
        cities++;
      }
    return { total, cities };
  }
}
