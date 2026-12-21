// The trade network (shared/src/trade.ts): the ways goods can go from one city to the others. Trains run on connected
// track between powered Grand Centrals and
// container terminals; container ships sail the sea routes between powered seaports (shipping.ts); and
// at a seaport with track near it goods change between the two, so a city can be reached through others. A city trades
// from its own Grand Central or seaport and takes delivery at one; those the goods pass through need no station.
import {
  CAR_GAP,
  LEG_MIN_MS,
  PORT_RAIL_RANGE,
  TERMINAL_TRANSFER_MS,
  TRADE_SPEED,
  TRAIN_CARS,
  TRANSFER_MS,
  lineLength,
  type Dock,
  type PortInfo,
  type SeaRoute,
  type TradeMode,
} from '@globalcity/shared';

export interface Station {
  ownerId: string;
  /** its rail tile */
  x: number;
  y: number;
  /** a container terminal's (shared/src/terminal.ts; its quay is among the ports) */
  terminal?: boolean;
}
export interface NetWorld {
  W: number;
  H: number;
  /** the powered Grand Centrals and container terminals, by a tile of their track */
  stations(): Station[];
  ports(): readonly PortInfo[];
  routes(): readonly SeaRoute[];
  /** the connected track tile (x, y) belongs to, or undefined where there is none */
  track(x: number, y: number): number | undefined;
}
export interface WayLeg {
  mode: TradeMode;
  pts: number[];
  ms: number;
  /** its train starts this far along: standing in a terminal */
  from?: number;
  /** from and to a terminal's dock: which way a ship lies there (a train: 0, 0) */
  load?: Omit<Dock, 'ms'>;
  unload?: Omit<Dock, 'ms'>;
}
export interface Way {
  cityId: string;
  /** where the goods come in (tiles) */
  x: number;
  y: number;
  ms: number;
  legs: WayLeg[];
}

/** Places on the way: a Grand Central ('g'), and a seaport's track ('r'), its quay for ships coming in ('i') and for
 *  ships going out ('o'), apart so that a city's own seaport loads no trains and one that a train passes takes no delivery. */
interface Node {
  kind: 'g' | 'r' | 'i' | 'o';
  ownerId: string;
  x: number;
  y: number;
  /** the port's index */
  port: number;
  /** its track, for 'g' and 'r' */
  track?: number;
  terminal?: boolean;
}
interface Edge {
  to: number;
  ms: number;
  leg: WayLeg | null;
}

/** A sea leg, between a quay of a terminal's or a seaport at either end. */
function seaLeg(pts: number[], a: PortInfo, b: PortInfo): WayLeg {
  const n = pts.length;
  // a ship lies along the quay, its bow the way it goes (or came)
  const lies = (p: PortInfo, dx: number, dy: number): Omit<Dock, 'ms'> | undefined =>
    p.terminal && {
      close: p.terminal.close,
      ...(p.terminal.side === 'n' || p.terminal.side === 's' ? { vx: dx < 0 ? -1 : 1, vy: 0 } : { vx: 0, vy: dy < 0 ? -1 : 1 }),
    };
  const load = lies(a, pts[2] - pts[0], pts[3] - pts[1]),
    unload = lies(b, pts[n - 2] - pts[n - 4], pts[n - 1] - pts[n - 3]);
  // (and closes in on it from its berth's water)
  const quay = (p: PortInfo, x: number, y: number): number[] => {
    const { side, close } = p.terminal!;
    if (!close) return [];
    return side === 'n' ? [x, y + close] : side === 's' ? [x, y - close] : side === 'e' ? [x - close, y] : [x + close, y];
  };
  pts = [...(load ? quay(a, pts[0], pts[1]) : []), ...pts, ...(unload ? quay(b, pts[n - 2], pts[n - 1]) : [])];
  return { mode: 'sea', pts, ms: legMs('sea', pts), ...(load ? { load } : {}), ...(unload ? { unload } : {}) };
}
/** A rail leg. At a terminal the train stands in the middle of its track: the line starts, or ends, half a train past
 *  it (the stations' x are the tile right of the middle). */
function railLeg(line: number[], a: Station, b: Station): WayLeg {
  const pts = [...line],
    n = pts.length;
  const train = (TRAIN_CARS - 1) * CAR_GAP;
  const out = Math.sign(pts[2] - pts[0]),
    into = Math.sign(pts[n - 2] - pts[n - 4]);
  const from = a.terminal && out ? train : 0;
  if (from) pts[0] = a.x - (out * train) / 2;
  if (b.terminal && into) pts[n - 2] = b.x + (into * train) / 2;
  const still = { vx: 0, vy: 0 };
  return {
    mode: 'rail',
    pts,
    ms: Math.max(LEG_MIN_MS, ((lineLength(pts) - from) / TRADE_SPEED.rail) * 1000),
    ...(from ? { from } : {}),
    ...(a.terminal ? { load: still } : {}),
    ...(b.terminal ? { unload: still } : {}),
  };
}

const legMs = (mode: TradeMode, pts: readonly number[]): number => Math.max(LEG_MIN_MS, (lineLength(pts) / TRADE_SPEED[mode]) * 1000);

/** The ways from city `from` to every other it can reach, the quickest to each, nearest first. */
export function waysFrom(net: NetWorld, from: string): Way[] {
  const ports = net.ports();
  const nodes: Node[] = net.stations().map((s) => ({ ...s, kind: 'g', port: -1, track: net.track(s.x, s.y) }));
  const inOf: number[] = [],
    outOf: number[] = [],
    railOf: number[] = [];
  const stations = nodes.length;
  const change = (port: number): number => (ports[port].terminal ? TERMINAL_TRANSFER_MS : TRANSFER_MS);
  ports.forEach((p, i) => {
    inOf[i] = nodes.push({ kind: 'i', ownerId: p.ownerId, x: p.x, y: p.y, port: i }) - 1;
    outOf[i] = nodes.push({ kind: 'o', ownerId: p.ownerId, x: p.x, y: p.y, port: i }) - 1;
    const q = p.terminal;
    if (q) {
      // (its own track is a station)
      railOf[i] = nodes.findIndex((s, k) => k < stations && s.x === q.x && s.y === q.y);
      if (railOf[i] >= 0) nodes[railOf[i]].port = i;
      return;
    }
    const t = p.ownerId === from ? null : nearTrack(net, p);
    railOf[i] = t ? nodes.push({ kind: 'r', ownerId: p.ownerId, port: i, ...t }) - 1 : -1;
  });
  const sea = new Map<number, { to: number; r: SeaRoute; back: boolean }[]>();
  const sail = (a: number, to: number, r: SeaRoute, back: boolean): void => void (sea.get(a) ?? sea.set(a, []).get(a)!).push({ to, r, back });
  for (const r of net.routes()) {
    sail(r.a, r.b, r, false);
    sail(r.b, r.a, r, true);
  }
  const edges = (n: number): Edge[] => {
    const a = nodes[n];
    if (a.kind === 'o')
      return (sea.get(a.port) ?? []).map(({ to, r, back }) => {
        const pts = back ? reversed(r.pts) : r.pts;
        const leg = seaLeg(pts, ports[a.port], ports[to]);
        return { to: inOf[to], ms: leg.ms, leg };
      });
    const move: Edge[] = [];
    if (a.kind === 'i') {
      move.push({ to: outOf[a.port], ms: change(a.port), leg: null });
      if (railOf[a.port] >= 0) move.push({ to: railOf[a.port], ms: change(a.port), leg: null });
      return move;
    }
    if (a.port >= 0) move.push({ to: outOf[a.port], ms: change(a.port), leg: null });
    if (a.track === undefined) return move;
    const there = nodes.flatMap((b, i) => (i !== n && b.track === a.track ? [i] : []));
    if (!there.length) return move;
    const lines = trackLines(
      net,
      a,
      there.map((i) => nodes[i]),
    );
    there.forEach((to, k) => {
      const pts = lines[k];
      if (!pts) return;
      const leg = railLeg(pts, a, nodes[to]);
      move.push({ to, ms: leg.ms, leg });
    });
    return move;
  };

  // the quickest first (Dijkstra): a few dozen places
  const best = nodes.map(() => Infinity),
    via: ({ n: number; leg: WayLeg | null } | null)[] = nodes.map(() => null),
    done = nodes.map(() => false);
  nodes.forEach((a, i) => {
    if (a.ownerId === from && (a.kind === 'g' || a.kind === 'o')) best[i] = a.terminal || (a.port >= 0 && ports[a.port].terminal) ? TERMINAL_TRANSFER_MS : 0;
  });
  const out = new Map<string, Way>();
  /** Does the way to place `n` go through city `id` before it gets there (on to another by sea, and back)? */
  const passes = (n: number, id: string): boolean => {
    for (let v = via[n]; v; v = via[v.n]) if (nodes[v.n].ownerId === id) return true;
    return false;
  };
  for (;;) {
    let n = -1;
    for (let i = 0; i < nodes.length; i++) if (!done[i] && best[i] < Infinity && (n < 0 || best[i] < best[n])) n = i;
    if (n < 0) break;
    done[n] = true;
    const a = nodes[n];
    if (a.ownerId !== from && (a.kind === 'g' || a.kind === 'i') && !out.has(a.ownerId) && !passes(n, a.ownerId)) {
      const legs: WayLeg[] = [];
      for (let v = via[n]; v; v = via[v.n]) if (v.leg) legs.unshift(v.leg);
      out.set(a.ownerId, { cityId: a.ownerId, x: a.x, y: a.y, ms: best[n] + (legs.at(-1)?.unload ? TERMINAL_TRANSFER_MS : 0), legs });
    }
    for (const e of edges(n))
      if (best[n] + e.ms < best[e.to]) {
        best[e.to] = best[n] + e.ms;
        via[e.to] = { n, leg: e.leg };
      }
  }
  return [...out.values()];
}

/** The track nearest a seaport, within PORT_RAIL_RANGE tiles. */
function nearTrack(net: NetWorld, p: PortInfo): { x: number; y: number; track: number } | null {
  for (let r = 1; r <= PORT_RAIL_RANGE; r++)
    for (let dy = -r; dy <= r; dy++)
      for (let dx = -r; dx <= r; dx += Math.abs(dy) === r ? 1 : 2 * r) {
        const x = p.x + dx,
          y = p.y + dy;
        const track = x >= 0 && y >= 0 && x < net.W && y < net.H ? net.track(x, y) : undefined;
        if (track !== undefined) return { x, y, track };
      }
  return null;
}

/** The shortest way along the track from `a` to each of `to`, as lines through the tiles' middles that cut the corners
 *  as the track's curves do. */
function trackLines(net: NetWorld, a: { x: number; y: number }, to: readonly { x: number; y: number }[]): (number[] | null)[] {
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
        if (came.has(j) || net.track(nx, ny) === undefined) continue;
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

const reversed = (pts: readonly number[]): number[] => {
  const out: number[] = [];
  for (let i = pts.length - 2; i >= 0; i -= 2) out.push(pts[i], pts[i + 1]);
  return out;
};
