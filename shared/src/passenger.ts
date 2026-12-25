// The passenger trains between Grand Centrals joined by track: one a line, along its stations and back, stopping at each.
// The server says which lines there are (server/src/passengers.ts); where a train is follows from its line and the
// server's clock, the same for everyone (client/src/passengertrain.ts).
import { lineLength } from './trade.ts';
import { makeRound, roundAt, type TrainRound, type TrainNow } from './trainround.ts';

export interface PassengerStop {
  cityName: string;
  /** the middle of its track: the tile right of it */
  x: number;
  y: number;
}
export interface PassengerLine {
  id: string;
  stops: PassengerStop[];
  /** the track from each stop to the next, from the middle of one station's to that of the other's: x0, y0, x1, y1, ... */
  track: number[][];
}

/** Its cars: one to drive from at either end, coaches between; this far apart (tiles, middle to middle). */
export const PASSENGER_CARS = 5,
  PASSENGER_GAP = 1.3;
const LENGTH = (PASSENGER_CARS - 1) * PASSENGER_GAP;
/** Tiles a second, and how long it stands at a stop (ms). */
export const PASSENGER_SPEED = 3,
  PASSENGER_STOP_MS = 8000;

/** A line of track that a train `long` tiles from its first car to its last goes along, from standing in the middle of
 *  the station at `ax` (null: it doesn't stand there) to the middle of that at `bx`: it starts, and ends, half a train
 *  past the middle. `from`: how far along the train's head is as it starts. */
export function standingLine(line: readonly number[], ax: number | null, bx: number | null, long: number): { pts: number[]; from: number } {
  const pts = [...line],
    n = pts.length;
  const out = Math.sign(pts[2] - pts[0]),
    into = Math.sign(pts[n - 2] - pts[n - 4]);
  const from = ax !== null && out ? long : 0;
  if (from) pts[0] = ax! - (out * long) / 2;
  if (bx !== null && into) pts[n - 2] = bx + (into * long) / 2;
  return { pts, from };
}
export function reversedLine(pts: readonly number[]): number[] {
  const out: number[] = [];
  for (let i = pts.length - 2; i >= 0; i -= 2) out.push(pts[i], pts[i + 1]);
  return out;
}

const rounds = new WeakMap<PassengerLine, TrainRound<PassengerStop>>();
/** The line's round, there and back. */
function roundOf(l: PassengerLine): TrainRound<PassengerStop> {
  let r = rounds.get(l);
  if (r) return r;
  const legs = l.track.map((t, i) => ({ from: l.stops[i], to: l.stops[i + 1], t }));
  const back = legs.map(({ from, to, t }) => ({ from: to, to: from, t: reversedLine(t) })).reverse();
  r = makeRound(
    [...legs, ...back].map(({ from, to, t }) => {
      const { pts, from: d0 } = standingLine(t, from.x, to.x, LENGTH);
      return { from, to, pts, d0, d1: lineLength(pts) };
    }),
    PASSENGER_SPEED,
    PASSENGER_STOP_MS,
  );
  rounds.set(l, r);
  return r;
}

export type PassengerNow = TrainNow<PassengerStop>;
/** Where line `l`'s train is at `now` (the server's clock); null: a line of nothing. */
export const passengerAt = (l: PassengerLine, now: number): PassengerNow | null => roundAt(roundOf(l), now);
