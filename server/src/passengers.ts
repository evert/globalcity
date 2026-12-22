// The passenger trains' lines (shared/src/passenger.ts): the powered Grand Centrals on one connected track, each line
// from the westernmost to the nearest one not on it yet, and so on. Worked out anew only when the track or the stations
// changed, and told to those watching the Earth when that makes other lines. Bounded: STOPS_MAX stops a line, LINES_MAX lines.
import type { PassengerLine, PassengerStop } from '@globalcity/shared';
import { lineLength } from '@globalcity/shared';
import { trackLines } from './goodsnet.ts';

const STOPS_MAX = 8,
  LINES_MAX = 24;

/** The track: its connected pieces (undefined: none at that tile). */
export interface Track {
  W: number;
  H: number;
  track(x: number, y: number): number | undefined;
  joined(x: number, y: number, nx: number, ny: number): boolean;
}
export function passengerLines(net: Track, stations: readonly PassengerStop[]): PassengerLine[] {
  const by = new Map<number, PassengerStop[]>();
  for (const s of [...stations].sort((a, b) => a.x - b.x || a.y - b.y)) {
    const t = net.track(s.x, s.y);
    if (t === undefined) continue;
    const list = by.get(t);
    if (list) list.push(s);
    else by.set(t, [s]);
  }
  const out: PassengerLine[] = [];
  for (const left of by.values())
    while (left.length > 1 && out.length < LINES_MAX) {
      const stops = [left.shift()!],
        track: number[][] = [];
      while (left.length && stops.length < STOPS_MAX) {
        const ways = trackLines(net, stops[stops.length - 1], left);
        let best = -1,
          len = Infinity;
        ways.forEach((w, i) => {
          const n = w ? lineLength(w) : Infinity;
          if (n < len) [best, len] = [i, n];
        });
        if (best < 0) break;
        track.push(ways[best]!);
        stops.push(left.splice(best, 1)[0]);
      }
      // (track cut since the pieces were worked out)
      if (track.length) out.push({ id: `${stops[0].x},${stops[0].y}`, stops, track });
    }
  return out;
}

export class PassengerTrains {
  lines: PassengerLine[] = [];
  /** the lines are others now */
  changed: () => void = () => {};
  private seen = '';

  constructor(
    private readonly net: Track & { trackVersion: number },
    private readonly stations: () => PassengerStop[],
  ) {}

  tick(): void {
    const at = this.stations(),
      key = `${this.net.trackVersion};${JSON.stringify(at)}`;
    if (key === this.seen) return;
    this.seen = key;
    const lines = passengerLines(this.net, at);
    if (JSON.stringify(lines) === JSON.stringify(this.lines)) return;
    this.lines = lines;
    this.changed();
  }
}
