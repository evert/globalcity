// Power grids that trip in a solar storm at the Earth (docs/solar-storms.md): a city under the aurora band, round
// either magnetic pole (geomag.ts), day side or night side alike (the currents a storm drives in long lines need no
// dark), is rolled once a storm, the first moment its mayor is playing in it (as disasters: only cities being played,
// for a while); the more power line it has the likelier, less with its own solar watch probe in place. A trip puts its
// whole grid out for GRID_TRIP_MS, then power comes back by itself: nothing is lost but those minutes. Kept in memory
// only (a restart mid-storm may roll a city again).
import { GRID_TRIP_MS, gridTripChance, magLat, stormAt, type FlareInfo } from '@globalcity/shared';

export interface TripCity {
  id: string;
  lat: number;
  lon: number;
}

export class GridTrips {
  /** each city rolled: the start of the storm it was rolled in */
  private readonly rolled = new Map<string, number>();
  /** cities out: until when (ms) */
  private readonly until = new Map<string, number>();

  constructor(private readonly rand: () => number = Math.random) {}

  /** One step at `now`, with the flares shown and the cities being played (`lines`: a city's power line tiles,
   *  counted only when it's rolled; `watched`: its solar watch probe in place). Returns the cities that tripped now. */
  step(
    now: number,
    flares: readonly FlareInfo[],
    playing: readonly TripCity[],
    lines: (id: string) => number,
    watched: (id: string) => boolean,
  ): string[] {
    for (const [id, t] of this.until) if (now >= t) this.until.delete(id);
    const storm = stormAt(flares, 'earth', now);
    if (!storm) {
      this.rolled.clear();
      return [];
    }
    const tripped: string[] = [];
    for (const c of playing) {
      if (this.rolled.get(c.id) === storm.start) continue;
      const m = magLat(c.lat, c.lon);
      // (the lines counted only under the band)
      const odds = gridTripChance(m, 0, false) > 0 ? gridTripChance(m, lines(c.id), watched(c.id)) : 0;
      this.rolled.set(c.id, storm.start);
      if (odds > 0 && this.rand() < odds) {
        this.until.set(c.id, now + GRID_TRIP_MS);
        tripped.push(c.id);
      }
    }
    return tripped;
  }

  /** Is city `id`'s grid out at `now`? */
  out(id: string, now: number): boolean {
    const t = this.until.get(id);
    return t !== undefined && now < t;
  }
  get any(): boolean {
    return this.until.size > 0;
  }
  /** (tests, the dev hook) city `id`'s grid out from `now` */
  trip(id: string, now: number): void {
    this.until.set(id, now + GRID_TRIP_MS);
  }
}
