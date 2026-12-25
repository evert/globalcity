// New Year's Eve: when each city enters the new year. Its time zone is the real one of the ground it was founded on (its
// first plot), looked up offline by latitude and longitude; a plot at sea has its nautical zone.
import tzLookup from '@photostructure/tz-lookup';
import { CHUNK, NEW_YEAR_AHEAD_MS, NEW_YEAR_MS, parseChunkKey, tileToLonLat, type NewYearCity } from '@globalcity/shared';
import { centroid } from './leaderboard.ts';
import type { PlayerRecord, Players } from './players.ts';

const HOUR = 3_600_000;

/** The time zone (IANA) at a place. */
export const timeZoneAt = (lat: number, lon: number): string => tzLookup(lat, lon);

/** How far zone `tz` is ahead of UTC at `at`, in ms. */
function offsetAt(tz: string, at: number): number {
  const f = new Intl.DateTimeFormat('en-US', {
    timeZone: tz,
    hourCycle: 'h23',
    year: 'numeric',
    month: 'numeric',
    day: 'numeric',
    hour: 'numeric',
    minute: 'numeric',
    second: 'numeric',
  });
  const v = Object.fromEntries(f.formatToParts(at).map((p) => [p.type, Number(p.value)]));
  return Date.UTC(v.year, v.month - 1, v.day, v.hour, v.minute, v.second) - Math.floor(at / 1000) * 1000;
}

/** When `year` begins at a place (ms epoch). */
export function newYearAt(year: number, lat: number, lon: number): number {
  const utc = Date.UTC(year, 0, 1);
  try {
    const tz = timeZoneAt(lat, lon);
    return utc - offsetAt(tz, utc - offsetAt(tz, utc));
  } catch {
    return utc - Math.round(lon / 15) * HOUR; // (a zone this Node doesn't know: by the sun)
  }
}

/** The new year that begins somewhere on Earth around `now` (UTC+14 to UTC-12, and the celebrations), else null. */
export function newYearAround(now: number): number | null {
  const year = new Date(now + 15 * HOUR).getUTCFullYear(),
    utc = Date.UTC(year, 0, 1);
  return now >= utc - 15 * HOUR && now < utc + 13 * HOUR ? year : null;
}

/** A celebrating city, with what its news needs. */
export interface Celebration {
  city: NewYearCity;
  name: string;
  population: number;
}

export class NewYear {
  /** when the year begins, by year and founding plot */
  private readonly midnights = new Map<string, number>();
  /** the time up to which midnights were announced */
  private heard: number;

  constructor(now: number) {
    this.heard = now;
  }

  /** The cities whose fireworks are on at `now`, or about to be: those with people, monuments too, whether their mayor
   *  is there or not. */
  celebrations(players: Players, now: number): Celebration[] {
    const year = newYearAround(now);
    if (year === null) {
      this.midnights.clear();
      return [];
    }
    const out: Celebration[] = [];
    for (const p of players.players.values()) {
      const population = peopleOf(p);
      if (!p.chunks.length || !(population > 0)) continue;
      const at = this.midnight(year, p.chunks[0]);
      if (now < at - NEW_YEAR_AHEAD_MS || now >= at + NEW_YEAR_MS) continue;
      const c = centroid(p);
      out.push({ city: { id: p.id, x: (c.cx + 0.5) * CHUNK, y: (c.cy + 0.5) * CHUNK, at }, name: p.cityName || p.name, population });
    }
    return out;
  }

  /** Of these, the ones whose midnight has struck since the last call, by the moment it did, the biggest city first.
   *  (None that is long over: a server that was stopped, or a clock put right.) */
  struck(list: readonly Celebration[], now: number): Celebration[][] {
    const from = Math.max(this.heard, now - NEW_YEAR_MS);
    this.heard = now;
    const by = new Map<number, Celebration[]>();
    for (const c of list) {
      if (c.city.at <= from || c.city.at > now) continue;
      const same = by.get(c.city.at);
      if (same) same.push(c);
      else by.set(c.city.at, [c]);
    }
    return [...by].sort((a, b) => a[0] - b[0]).map(([, l]) => l.sort((a, b) => b.population - a.population || a.name.localeCompare(b.name)));
  }

  private midnight(year: number, plot: string): number {
    const key = `${year} ${plot}`;
    let at = this.midnights.get(key);
    if (at === undefined) {
      const { cx, cy } = parseChunkKey(plot);
      const { lat, lon } = tileToLonLat((cx + 0.5) * CHUNK, (cy + 0.5) * CHUNK);
      this.midnights.set(key, (at = newYearAt(year, lat, lon)));
    }
    return at;
  }
}

const peopleOf = (p: PlayerRecord): number => p.monument?.population ?? p.stats.population;
