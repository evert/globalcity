// The ways along a map's track, for every train that follows one: the Earth's trade and passenger trains (server
// goodsnet.ts, passengers.ts) and Mars' freight trains (marsfreight.ts).

/** The track: its connected pieces. */
export interface RailNet {
  W: number;
  H: number;
  /** the connected piece track tile (x, y) belongs to, or undefined where there is none */
  track(x: number, y: number): number | undefined;
  /** are two track tiles next to each other joined? */
  joined(x: number, y: number, nx: number, ny: number): boolean;
}

/** The shortest way along the track from `a` to each of `to`, as lines through the tiles' middles that cut the corners
 *  as the track's curves do. */
export function trackLines(net: RailNet, a: { x: number; y: number }, to: readonly { x: number; y: number }[]): (number[] | null)[] {
  const at = (x: number, y: number): number => y * net.W + x;
  const start = at(a.x, a.y);
  const came = new Map<number, number>([[start, -1]]);
  const wanted = new Set(to.map((t) => at(t.x, t.y)));
  wanted.delete(start);
  let queue = [start];
  while (queue.length && wanted.size) {
    const next: number[] = [];
    for (const i of queue) {
      const x = i % net.W,
        y = (i - x) / net.W;
      for (const [nx, ny] of [
        [x + 1, y],
        [x - 1, y],
        [x, y + 1],
        [x, y - 1],
      ]) {
        if (nx < 0 || ny < 0 || nx >= net.W || ny >= net.H) continue;
        const j = at(nx, ny);
        if (came.has(j) || net.track(nx, ny) === undefined || !net.joined(x, y, nx, ny)) continue;
        came.set(j, i);
        wanted.delete(j);
        next.push(j);
      }
    }
    queue = next;
  }
  return to.map((t) => {
    const end = at(t.x, t.y);
    if (!came.has(end)) return null;
    const tiles: number[] = [];
    for (let i = end; i !== -1; i = came.get(i)!) tiles.unshift(i);
    return railLine(tiles.map((i) => [i % net.W, Math.floor(i / net.W)]));
  });
}

/** A line along neighbouring tiles: from the middle of the first, through the middles of the edges between them, to the
 *  middle of the last; points in line with their neighbours left out. */
export function railLine(tiles: readonly (readonly number[])[]): number[] {
  const all: [number, number][] = [[tiles[0][0] + 0.5, tiles[0][1] + 0.5]];
  for (let i = 1; i < tiles.length; i++) all.push([(tiles[i - 1][0] + tiles[i][0] + 1) / 2, (tiles[i - 1][1] + tiles[i][1] + 1) / 2]);
  const [lx, ly] = tiles[tiles.length - 1];
  all.push([lx + 0.5, ly + 0.5]);
  const out: number[] = [...all[0]];
  for (let i = 1; i < all.length; i++) {
    const [x, y] = all[i],
      px = out[out.length - 2],
      py = out[out.length - 1],
      n = all[i + 1];
    if (n && Math.abs((x - px) * (n[1] - y) - (y - py) * (n[0] - x)) < 1e-9) continue;
    out.push(x, y);
  }
  return out;
}
