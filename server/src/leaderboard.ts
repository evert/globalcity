// Leaderboard: top cities by population, recomputed every LEADERBOARD_PUSH_TICKS ticks and cached.
// Rank is among all players with population > 0 (1-based); players with 0 population are not listed.
// Monuments (retired cities) are left out of the ranking and listed separately, largest first.
// Each entry says whether its mayor is connected now: recompute() again when someone connects or leaves.

import { unlockedOf } from './players.ts';
import {
  LEADERBOARD_SIZE,
  milestonePercent,
  missionWaitsFor,
  parseChunkKey,
  type LeaderboardEntry,
  type MonumentEntry,
  type ServerMsg,
} from '@globalcity/shared';
import type { Players, PlayerRecord } from './players.ts';
import { settings } from './settings.ts';

export class Leaderboard {
  entries: LeaderboardEntry[] = [];
  monuments: MonumentEntry[] = [];
  /** JSON of `entries` and `monuments`, for cheap change detection */
  json = '[]';
  private ranks = new Map<string, number>();

  constructor(
    private readonly players: Players,
    private readonly isOnline: (id: string) => boolean = () => false,
  ) {
    this.recompute();
  }

  /** Recompute ranks, the top list and the monuments. Returns true if either list changed. */
  recompute(): boolean {
    const ranked = [...this.players.players.values()]
      .filter((p) => p.stats.population > 0 && p.chunks.length > 0 && !p.monument)
      .sort((a, b) => b.stats.population - a.stats.population || b.chunks.length - a.chunks.length || a.id.localeCompare(b.id));
    this.ranks = new Map(ranked.map((p, k) => [p.id, k + 1]));
    // (nobody can answer a thing on Venus before its research is done: till then it doesn't count)
    const venusOpen = settings.venusLanders && missionWaitsFor('venus', this.players.science) === null;
    const entries = ranked.slice(0, LEADERBOARD_SIZE).map((p): LeaderboardEntry => {
      const c = centroid(p);
      return {
        id: p.id,
        name: p.name,
        cityName: p.cityName,
        color: p.color,
        population: p.stats.population,
        chunks: p.chunks.length,
        cx: c.cx,
        cy: c.cy,
        fires: p.stats.fires,
        milestones: milestonePercent(unlockedOf(p), this.players.science, venusOpen ? (p.fireLevel ?? 0) : null),
        online: this.isOnline(p.id),
      };
    });
    const monuments = [...this.players.players.values()]
      .filter((p) => p.monument && p.chunks.length > 0)
      .map((p): MonumentEntry => {
        const c = centroid(p),
          m = p.monument!;
        return {
          id: p.id,
          name: p.name,
          cityName: p.cityName,
          color: p.color,
          population: m.population,
          chunks: p.chunks.length,
          cx: c.cx,
          cy: c.cy,
          at: m.at,
        };
      })
      .sort((a, b) => b.population - a.population || a.at - b.at);
    const json = JSON.stringify([entries, monuments]);
    if (json === this.json) return false;
    this.entries = entries;
    this.monuments = monuments;
    this.json = json;
    return true;
  }

  /** The 'leaderboard' message for player p (`me` only if p is ranked). */
  messageFor(p: PlayerRecord | null): ServerMsg {
    const rank = p ? this.ranks.get(p.id) : undefined;
    return rank !== undefined && p
      ? { t: 'leaderboard', entries: this.entries, me: { rank, population: p.stats.population }, monuments: this.monuments }
      : { t: 'leaderboard', entries: this.entries, monuments: this.monuments };
  }
}

/** Rounded centroid of a player's chunks. */
export function centroid(p: PlayerRecord): { cx: number; cy: number } {
  let sx = 0,
    sy = 0;
  for (const k of p.chunks) {
    const c = parseChunkKey(k);
    sx += c.cx;
    sy += c.cy;
  }
  const n = p.chunks.length || 1;
  return { cx: Math.round(sx / n), cy: Math.round(sy / n) };
}
