// Where the landers on Venus came down (docs/venus.md), whoever sent them: four places to a landing square, and what is left
// of those that stood there before. A wreck falls apart by itself after some days (shared wreckStage), and at once when its
// square is full and the next one comes down. Kept with the cities' work (venusmissions.ts), but not a city's own: a
// wreck stays, with the name of its city, when that is gone. The last KEEP of a square and the last ALL of them are
// kept one by one, the others as a count: so it is never much to save or to send.
import { SQUARE_PLACES, VENUS_H, VENUS_SQUARE, VENUS_W, placeOf, placeTile, wreckStage, type VenusLanderInfo } from '@globalcity/shared';
import { config } from './config.ts';

export const KEEP = 10,
  ALL = 1500;
const W = VENUS_W / VENUS_SQUARE;
export const SQUARES = W * (VENUS_H / VENUS_SQUARE);
const squareNo = (p: { x: number; y: number }): number => Math.floor(p.y / VENUS_SQUARE) * W + Math.floor(p.x / VENUS_SQUARE);

export interface LandingsSave {
  landings: VenusLanderInfo[];
  /** how many more came down, by square */
  older: [number, number][];
}
/** What changed: the landings as they are now, those only counted from now on, and the counts. */
export interface LandingsChange {
  landers: VenusLanderInfo[];
  gone: number[];
  older: [number, number][];
}

export class VenusLandings {
  /** the first to land first */
  private all: VenusLanderInfo[] = [];
  private older = new Map<number, number>();

  load(s: LandingsSave): void {
    this.all = s.landings;
    this.older = new Map(s.older);
  }
  saved(): LandingsSave {
    return { landings: this.all, older: [...this.older] };
  }
  list(): VenusLanderInfo[] {
    return this.all;
  }
  of(ownerId: string, n: number): VenusLanderInfo | undefined {
    return this.all.find((l) => l.ownerId === ownerId && l.n === n);
  }
  /** One more in the square of tile (x, y), at a free place by dice `r`; when there is none the oldest wreck there breaks up
   *  as it comes down. Null: landers at work have all of them. `there`: at that very place if it can be. */
  add(l: Omit<VenusLanderInfo, 'id' | 'x' | 'y'>, to: { x: number; y: number }, r: () => number, there = false): LandingsChange | null {
    const no = squareNo(to),
      here = this.all.filter((o) => squareNo(o) === no),
      stand = here.filter((o) => ['works', 'whole'].includes(wreckStage(o, l.at, config.landerMinuteMs))),
      taken = new Set(stand.map(placeOf)),
      free = Array.from({ length: SQUARE_PLACES }, (_, k) => k).filter((k) => !taken.has(k)),
      landers: VenusLanderInfo[] = [];
    let place = there && free.includes(placeOf(to)) ? placeOf(to) : free[Math.min(free.length - 1, Math.floor(r() * free.length))];
    if (!free.length) {
      const oldest = stand.find((o) => o.end !== undefined);
      if (!oldest) return null;
      oldest.broken = l.at;
      landers.push(oldest);
      place = placeOf(oldest);
    }
    const one = { id: (this.all.at(-1)?.id ?? 0) + 1, ...l, ...placeTile(no % W, Math.floor(no / W), place) };
    this.all.push(one);
    landers.push(one);
    // (the oldest that doesn't stand there any more: four do at most, and KEEP is more)
    const gone = [
      here.length >= KEEP ? here.find((o) => !stand.includes(o) || o.broken !== undefined) : undefined,
      this.all.length > ALL ? this.all.find((o) => o.end !== undefined) : undefined,
    ];
    const ids = new Set(gone.flatMap((o) => (o ? [o.id] : []))),
      counted = [...ids].map((id) => squareNo(this.all.find((o) => o.id === id)!));
    for (const k of counted) this.older.set(k, (this.older.get(k) ?? 0) + 1);
    this.all = this.all.filter((o) => !ids.has(o.id));
    return { landers, gone: [...ids], older: counted.map((k) => [k, this.older.get(k)!]) };
  }
  /** Mayor `id`'s city is gone: its wrecks stay, under its name. A lander at work went silent at `now`. */
  cityEnded(id: string, now: number): void {
    for (const l of this.all) {
      if (l.ownerId !== id) continue;
      l.ownerId = '';
      l.end ??= Math.max(0, Math.floor((now - l.at) / config.landerMinuteMs));
    }
  }
  /** City names as they are now. */
  name(cityOf: (id: string) => string | undefined): void {
    for (const l of this.all) if (l.ownerId) l.cityName = cityOf(l.ownerId) ?? l.cityName;
  }
  clear(): void {
    this.all = [];
    this.older.clear();
  }
}
