// A train that goes round its stops for ever: where it is follows from its runs and the clock, the same for everyone,
// with nothing to simulate (passenger.ts, marsfreight.ts).

/** From one stop to the next: along `pts`, its head from `d0` to `d1` (tiles). */
export interface Leg<S> {
  from: S;
  to: S;
  pts: number[];
  d0: number;
  d1: number;
  /** it doesn't stand before it (a train backing out of a branch) */
  goes?: boolean;
}
export interface Run<S> extends Leg<S> {
  /** when it is off, and there (ms into the round; before it is off it stands at its stop) */
  off: number;
  there: number;
}
export interface Round<S> {
  runs: Run<S>[];
  ms: number;
}
/** The round along `legs`, at `speed` tiles a second, standing `stopMs` before each that doesn't go straight on. */
export function makeRound<S>(legs: readonly Leg<S>[], speed: number, stopMs: number): Round<S> {
  let ms = 0;
  const runs = legs.map((l): Run<S> => {
    const off = ms + (l.goes ? 0 : stopMs);
    ms = off + ((l.d1 - l.d0) / speed) * 1000;
    return { ...l, off, there: ms };
  });
  return { runs, ms };
}

export interface TrainNow<S> {
  from: S;
  to: S;
  pts: number[];
  /** how far along pts its first car is (tiles) */
  d: number;
  /** till it is there (ms) */
  left: number;
}
/** Where a round's train is at `now` (the server's clock); null: a round of nothing. */
export function roundAt<S>({ runs, ms }: Round<S>, now: number): TrainNow<S> | null {
  if (!(ms > 0)) return null;
  const t = ((now % ms) + ms) % ms;
  const r = runs.find((q) => t < q.there) ?? runs[runs.length - 1];
  const gone = Math.max(0, Math.min(1, (t - r.off) / (r.there - r.off || 1)));
  return { from: r.from, to: r.to, pts: r.pts, d: r.d0 + gone * (r.d1 - r.d0), left: r.there - t };
}
/** The rounds it ended after `from`, up to `to`. */
export const roundsDone = ({ ms }: Round<unknown>, from: number, to: number): number => (ms > 0 && to > from ? Math.floor(to / ms) - Math.floor(from / ms) : 0);
