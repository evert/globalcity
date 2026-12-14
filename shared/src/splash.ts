// Where crews come home (docs/rockets.md): a capsule splashes down at sea near its city's spaceport, and floats there a
// while till it is picked up. The server picks the spot once (it has the world's water), from the flight's id, so the
// toast, the space view and the flat map all agree; then it keeps the splashdown in a short list for everyone.

/** A capsule floats this long after its splashdown (real ms, whatever the missions' pace), then it's picked up. */
export const FLOAT_MS = 10 * 60_000;

/** A capsule down at sea: whose, where (tile) and when it splashed down (ms epoch, the server's). */
export interface SplashInfo {
  id: string;
  ownerId: string | null;
  cityName: string;
  color: string;
  x: number;
  y: number;
  at: number;
}
/** Is it still floating at `now`? */
export const floating = (s: Pick<SplashInfo, 'at'>, now: number): boolean => now >= s.at && now < s.at + FLOAT_MS;

/** The open sea is looked for in blocks of this many tiles square... */
export const SEA_BLOCK = 8;
/** ...and a spot is open sea when the blocks this far round it, every way, are all water (about 80 km on the Earth:
 *  the open sea, not a lake or a river). */
export const OPEN_SEA_BLOCKS = 4;

/** The world's water by blocks: a summed-area table of the all-water blocks, to ask "all water round here?" at once. */
export interface SeaMap {
  bw: number;
  bh: number;
  /** (bw + 1) x (bh + 1): all-water blocks above and left of each corner */
  sat: Int32Array;
}

/** The sea map of a world W x H tiles: a block counts as water when nine tiles spread over it are. */
export function seaMap(W: number, H: number, isWater: (x: number, y: number) => boolean): SeaMap {
  const B = SEA_BLOCK,
    bw = Math.floor(W / B),
    bh = Math.floor(H / B);
  const sat = new Int32Array((bw + 1) * (bh + 1));
  const at = [1, Math.floor(B / 2), B - 2];
  for (let by = 0; by < bh; by++) {
    let row = 0;
    for (let bx = 0; bx < bw; bx++) {
      let wet = 1;
      for (const dy of at) {
        for (const dx of at)
          if (!isWater(bx * B + dx, by * B + dy)) {
            wet = 0;
            break;
          }
        if (!wet) break;
      }
      row += wet;
      sat[(by + 1) * (bw + 1) + bx + 1] = sat[by * (bw + 1) + bx + 1] + row;
    }
  }
  return { bw, bh, sat };
}

/** All-water blocks in [x0, x1) x [y0, y1) (x0..x1 within the map). */
function wetIn(m: SeaMap, x0: number, y0: number, x1: number, y1: number): number {
  const w = m.bw + 1;
  return m.sat[y1 * w + x1] - m.sat[y0 * w + x1] - m.sat[y1 * w + x0] + m.sat[y0 * w + x0];
}

/** Is block (bx, by) open sea: every block within OPEN_SEA_BLOCKS of it water (the world wraps east and west)? */
export function openSea(m: SeaMap, bx: number, by: number): boolean {
  const r = OPEN_SEA_BLOCKS;
  if (by - r < 0 || by + r >= m.bh) return false;
  const x0 = bx - r,
    x1 = bx + r + 1,
    side = 2 * r + 1;
  const wrap = (x: number): number => ((x % m.bw) + m.bw) % m.bw;
  let n: number;
  if (x0 >= 0 && x1 <= m.bw) n = wetIn(m, x0, by - r, x1, by + r + 1);
  else {
    // (across the date line: the two pieces)
    const a = wrap(x0),
      cut = m.bw - a;
    n = wetIn(m, a, by - r, m.bw, by + r + 1) + wetIn(m, 0, by - r, side - cut, by + r + 1);
  }
  return n === side * side;
}

/** A string's hash (FNV-1a), for picks every client and the server agree on. */
export function hashOf(s: string): number {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h >>> 0;
}

/**
 * Where a capsule from the spaceport at tile `pad` splashes down: the open sea nearest to it (one of the nearest few
 * spots, picked by `seed`, the flight's id), as a tile; null with no open sea within `maxBlocks` blocks.
 */
export function splashSpot(m: SeaMap, pad: { x: number; y: number }, seed: string, maxBlocks = 400): { x: number; y: number } | null {
  const B = SEA_BLOCK,
    px = pad.x / B,
    py = pad.y / B;
  const cx = Math.floor(px),
    cy = Math.floor(py);
  const found: { bx: number; by: number; d: number }[] = [];
  const dist = (bx: number, by: number): number => {
    let dx = Math.abs(bx + 0.5 - px);
    dx = Math.min(dx, m.bw - dx);
    return Math.hypot(dx, by + 0.5 - py);
  };
  let first = -1;
  for (let r = 0; r <= maxBlocks && (first < 0 || r <= first + 2); r++) {
    const look = (bx: number, by: number): void => {
      if (by < 0 || by >= m.bh) return;
      const x = ((bx % m.bw) + m.bw) % m.bw;
      if (openSea(m, x, by)) found.push({ bx: x, by, d: dist(x, by) });
    };
    if (r === 0) look(cx, cy);
    else
      for (let i = -r; i < r; i++) {
        look(cx + i, cy - r);
        look(cx + r, cy + i);
        look(cx - i, cy + r);
        look(cx - r, cy - i);
      }
    if (found.length && first < 0) first = r;
  }
  if (!found.length) return null;
  const near = Math.min(...found.map((f) => f.d));
  // the nearest, and those hardly further (in a fixed order, so the pick is the same everywhere)
  const close = found.filter((f) => f.d <= near + 1.5).sort((a, b) => a.by - b.by || a.bx - b.bx);
  const h = hashOf(seed);
  const c = close[h % close.length];
  return { x: c.bx * B + 2 + ((h >>> 8) % (B - 4)), y: c.by * B + 2 + ((h >>> 16) % (B - 4)) };
}
