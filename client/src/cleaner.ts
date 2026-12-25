// The crew member who cleans a Moon base's solar arrays, on the map: out of the nearest habitat's airlock, round the
// modules to the array being cleaned (MoonBaseInfo.cleaning), along the aisle under each of its rows with a long brush,
// and home again. Every page works the trip out from the base's public list and the modules on its plot, on the wall
// clock, so all players see about the same without the server sending positions. Positions are art pixels (a 16th of a
// tile), of where the cleaner stands: 2 px wide and 2 deep, the feet on the lower row; the rest of them rises over it.
// In a solar storm (docs/solar-storms.md) the crew of each module set to shelter (MoonBaseInfo.shelter) walk to the
// nearest habitat as it starts, and back as it ends, one behind another, the same way on every page.
import { CHUNK, plotsOf, type MoonBaseInfo } from '@globalcity/shared';
import type { CustomLayer } from './custom.ts';
import type { RoverView } from './rovers.ts';

/** The image (custom.ts loads it): FRAME_W x FRAME_H frames, facing east then west, each two steps, then the strokes
 *  (art/prototype/moon/dust.py cleaner). */
export const SOLAR_CLEANER = 'moon_solar-cleaner';
const FRAME_W = 16,
  FRAME_H = 8,
  BODY_X = 7,
  BODY_Y = 6,
  STEPS = 2,
  STROKES = 8;
/** px walked to a step */
const STRIDE = 2;
/** ms a pixel's walk takes, and a stroke */
const WALK_MS = 160,
  STROKE_MS = 220;
/** times they go through the strokes at each stop, and ms spent inside between trips */
const SWEEPS = 2,
  INSIDE_MS = 12_000;
/** an array's rows' aisles (px down from its top), its lanes west and east of the panels, where they stop in an aisle, going
 *  east and west (the brush reaches out ahead of them) */
const AISLES = [8, 15, 22, 29],
  WEST = 0,
  EAST = 29,
  STOPS_EAST = [2, 9, 16, 23],
  STOPS_WEST = [27, 20, 13, 6];
/** the habitat's hatch, px from its top-left, and the bare ground along its foot, from this row down */
const HATCH = { x: 12, y: 41 },
  HABITAT_FOOT = 41;
/** smaller than this on the canvas (device px a tile) nobody is drawn */
const MIN_TILE = 12;
/** The crew walking to shelter and back, hands free (art/prototype/moon/dust.py walker): east then west, two steps. */
export const CREW_WALK = 'moon_crew-walk';
/** ms between one crew member setting out and the next */
const STAGGER_MS = 1600;
/** at most this many walk from one module (a helium 3 mine's 9: the rest are already in) */
const WALKERS_MAX = 5;

interface Px {
  x: number;
  y: number;
}
export interface Block extends Px {
  kind: string;
  w: number;
  h: number;
}
interface Leg {
  from: Px;
  to: Px;
  /** when it starts, and how long it takes, ms into the trip; `brush`: they stand and brush */
  at: number;
  ms: number;
  brush: boolean;
  west: boolean;
}
export interface CleanerTrip {
  legs: Leg[];
  /** the whole of it, the time inside included, ms */
  ms: number;
}

/** The shortest way from `from` to `to` (px) round `blocks`: its corners, `to` the last; null: none. */
export function wayRound(from: Px, to: Px, blocks: readonly Block[]): Px[] | null {
  const x0 = Math.min(from.x, to.x, ...blocks.map((b) => b.x * 16)) - 16,
    y0 = Math.min(from.y, to.y, ...blocks.map((b) => b.y * 16)) - 16,
    w = Math.max(from.x, to.x, ...blocks.map((b) => (b.x + b.w) * 16)) + 16 - x0,
    h = Math.max(from.y, to.y, ...blocks.map((b) => (b.y + b.h) * 16)) + 16 - y0;
  const wall = new Uint8Array(w * h);
  // (they stand on x..x+1, y..y+1: what's drawn from px0 to px1 keeps them off from px0 - 1)
  const solid = (px0: number, py0: number, px1: number, py1: number): void => {
    for (let y = Math.max(0, py0 - 1 - y0); y < Math.min(h, py1 - y0); y++) wall.fill(1, y * w + Math.max(0, px0 - 1 - x0), y * w + Math.min(w, px1 - x0));
  };
  for (const b of blocks) {
    const bx = b.x * 16,
      by = b.y * 16;
    if (b.kind === 'moon_solar') for (const a of AISLES) solid(bx + 2, by + a - 5, bx + 29, by + a);
    else if (b.kind === 'moon_habitat') solid(bx, by, bx + b.w * 16, by + HABITAT_FOOT);
    else solid(bx, by, bx + b.w * 16, by + b.h * 16);
  }
  const at = (p: Px): number => (p.y - y0) * w + p.x - x0;
  const start = at(from),
    goal = at(to);
  if (wall[start] || wall[goal]) return null;
  const back = new Int32Array(w * h).fill(-1);
  back[goal] = goal;
  const queue = [goal];
  for (let i = 0; i < queue.length && back[start] < 0; i++) {
    const c = queue[i],
      x = c % w;
    for (const [d, ok] of [
      [-1, x > 0],
      [1, x < w - 1],
      [-w, c >= w],
      [w, c < w * (h - 1)],
    ] as const)
      if (ok && !wall[c + d] && back[c + d] < 0) {
        back[c + d] = c;
        queue.push(c + d);
      }
  }
  if (back[start] < 0) return null;
  const cells = [start];
  while (cells[cells.length - 1] !== goal) cells.push(back[cells[cells.length - 1]]);
  const pt = (c: number): Px => ({ x: (c % w) + x0, y: Math.floor(c / w) + y0 });
  const clear = (a: Px, b: Px): boolean => {
    const n = Math.max(Math.abs(b.x - a.x), Math.abs(b.y - a.y));
    for (let k = 1; k < n; k++) if (wall[at({ x: Math.round(a.x + ((b.x - a.x) * k) / n), y: Math.round(a.y + ((b.y - a.y) * k) / n) })]) return false;
    return true;
  };
  // straight wherever nothing stands between
  const out: Px[] = [];
  for (let i = 0; i < cells.length - 1;) {
    const a = pt(cells[i]);
    let j = i + 1;
    for (let k = cells.length - 1; k > j; k--)
      if (clear(a, pt(cells[k]))) {
        j = k;
        break;
      }
    out.push(pt(cells[j]));
    i = j;
  }
  return out;
}

/** The trip that cleans the array at (x, y) (tiles), from the nearest of `homes` they can walk from; with none, they're
 *  at the array all along. */
export function cleanerTrip(array: Px, homes: readonly Px[], blocks: readonly Block[]): CleanerTrip {
  const ax = array.x * 16,
    ay = array.y * 16;
  const first = { x: ax + EAST, y: ay + AISLES[0] },
    last = { x: ax + EAST, y: ay + AISLES[AISLES.length - 1] };
  const near = [...homes].sort((a, b) => Math.hypot(a.x - array.x, a.y - array.y) - Math.hypot(b.x - array.x, b.y - array.y) || a.x - b.x || a.y - b.y);
  let here = first,
    out: Px[] = [],
    home: Px[] = [];
  for (const h of near) {
    const hatch = { x: h.x * 16 + HATCH.x, y: h.y * 16 + HATCH.y };
    const a = wayRound(hatch, first, blocks),
      b = a && wayRound(last, hatch, blocks);
    if (!a || !b) continue;
    [here, out, home] = [hatch, a, b];
    break;
  }
  const inside = out.length > 0;
  const legs: Leg[] = [];
  let t = 0,
    west = false;
  const walk = (to: Px): void => {
    const ms = Math.max(Math.abs(to.x - here.x), Math.abs(to.y - here.y)) * WALK_MS;
    if (to.x !== here.x) west = to.x < here.x;
    if (ms) legs.push({ from: here, to, at: t, ms, brush: false, west });
    t += ms;
    here = to;
  };
  out.forEach(walk);
  AISLES.forEach((a, i) => {
    const y = ay + a,
      back = i % 2 === 1;
    walk({ x: here.x, y });
    for (const s of back ? STOPS_EAST : STOPS_WEST) {
      walk({ x: ax + s, y });
      const ms = SWEEPS * STROKES * STROKE_MS;
      legs.push({ from: here, to: here, at: t, ms, brush: true, west });
      t += ms;
    }
    walk({ x: ax + (back ? EAST : WEST), y });
  });
  (inside ? home : [first]).forEach(walk);
  return { legs, ms: t + (inside ? INSIDE_MS : 0) };
}

/** Where they are `t` ms into a trip, their frame, and ms till that changes; null: inside. */
export function cleanerAt(trip: CleanerTrip, t: number): (Px & { frame: number; next: number }) | null {
  const l = trip.legs.find((q) => t < q.at + q.ms);
  if (!l) return null;
  const into = t - l.at,
    side = l.west ? STEPS + STROKES : 0;
  if (l.brush) return { ...l.from, frame: side + STEPS + (Math.floor(into / STROKE_MS) % STROKES), next: STROKE_MS - (into % STROKE_MS) };
  const px = Math.floor(into / WALK_MS),
    k = px / (l.ms / WALK_MS);
  return {
    x: Math.round(l.from.x + (l.to.x - l.from.x) * k),
    y: Math.round(l.from.y + (l.to.y - l.from.y) * k),
    frame: side + (Math.floor(px / STRIDE) % STEPS),
    next: WALK_MS - (into % WALK_MS),
  };
}

/** A walk from `from` to `to` (px) round `blocks`: its legs; null: no way. */
export function walkTrip(from: Px, to: Px, blocks: readonly Block[]): CleanerTrip | null {
  const way = wayRound(from, to, blocks);
  if (!way) return null;
  const legs: Leg[] = [];
  let here = from,
    t = 0,
    west = false;
  for (const p of way) {
    const ms = Math.max(Math.abs(p.x - here.x), Math.abs(p.y - here.y)) * WALK_MS;
    if (p.x !== here.x) west = p.x < here.x;
    if (ms) legs.push({ from: here, to: p, at: t, ms, brush: false, west });
    t += ms;
    here = p;
  }
  return { legs, ms: t };
}

/** The way from module `m` (tiles) to the nearest of `homes`' hatches they can walk to: out of the middle of its
 *  south side (or else its east, west or north side); null: none. */
export function shelterTrip(m: Block, homes: readonly Px[], blocks: readonly Block[]): CleanerTrip | null {
  const x0 = m.x * 16,
    y0 = m.y * 16,
    w = m.w * 16,
    h = m.h * 16;
  const doors = [
    { x: x0 + w / 2, y: y0 + h },
    { x: x0 + w + 1, y: y0 + h - 2 },
    { x: x0 - 2, y: y0 + h - 2 },
    { x: x0 + w / 2, y: y0 - 2 },
  ];
  const near = [...homes].sort((a, b) => Math.hypot(a.x - m.x, a.y - m.y) - Math.hypot(b.x - m.x, b.y - m.y) || a.x - b.x || a.y - b.y);
  for (const home of near)
    for (const door of doors) {
      const t = walkTrip(door, { x: home.x * 16 + HATCH.x, y: home.y * 16 + HATCH.y }, blocks);
      if (t) return t;
    }
  return null;
}

const reversed = (trip: CleanerTrip): Leg[] =>
  [...trip.legs].reverse().map((l): Leg => ({
    from: l.to,
    to: l.from,
    at: trip.ms - l.at - l.ms,
    ms: l.ms,
    brush: false,
    west: l.to.x === l.from.x ? !l.west : l.to.x > l.from.x,
  }));

type Placed = NonNullable<ReturnType<CustomLayer['at']>>;
/** What stands on base b's plots (one over their seam once), and whether any of them is in view. */
const blocksOf = (customs: CustomLayer, b: MoonBaseInfo): Placed[] => [
  ...new Map(
    plotsOf(b).flatMap(([cx, cy]) => [...customs.within(cx * CHUNK, cy * CHUNK, (cx + 1) * CHUNK, (cy + 1) * CHUNK)].map((m) => [`${m.x},${m.y}`, m])),
  ).values(),
];
const baseSeen = (b: MoonBaseInfo, v: RoverView): boolean =>
  plotsOf(b).some(([cx, cy]) => (cx + 1) * CHUNK >= v.x0 && cx * CHUNK <= v.x1 && (cy + 1) * CHUNK >= v.y0 && cy * CHUNK <= v.y1);

export class CleanerLayer {
  /** each base's trip under way (by base id): the array it's to, when it began */
  private readonly trips = new Map<string, { x: number; y: number; from: number; trip: CleanerTrip }>();

  constructor(private readonly customs: CustomLayer) {}

  /** Base `b`'s trip at `now`. One begun is finished, even when the array is clean before they're home; only then do
   *  they set out for the next. */
  private trip(b: MoonBaseInfo, now: number, off: ReadonlySet<string>): { x: number; y: number; from: number; trip: CleanerTrip } | null {
    const c = this.trips.get(b.id);
    if (c && now >= c.from && now < c.from + c.trip.ms && this.customs.at(c.x, c.y)?.kind === 'moon_solar') return c;
    this.trips.delete(b.id);
    if (!b.cleaning || b.cx === null || b.cy === null) return null;
    const { x, y } = b.cleaning;
    const blocks = blocksOf(this.customs, b);
    const homes = blocks.filter((m) => m.kind === 'moon_habitat' && !off.has(`${m.x},${m.y}`));
    const trip = cleanerTrip({ x, y }, homes, blocks);
    // (just back: off again now; else where the clock has it, the same on every page)
    const end = c ? c.from + c.trip.ms : 0;
    const from = c && now >= end && now - end < 1000 ? end : now - (now % trip.ms);
    const t = { x, y, from, trip };
    this.trips.set(b.id, t);
    return t;
  }

  /** Draw them over the modules, at `now` (the server's clock). `off`: my base's habitats that don't run ("x,y").
   *  Returns ms till one moves (Infinity: nobody out in view). */
  draw(g: CanvasRenderingContext2D, bases: readonly MoonBaseInfo[], v: RoverView, now: number, off: ReadonlySet<string>): number {
    const img = this.customs.ready(SOLAR_CLEANER);
    if (!img || v.tile < MIN_TILE) return Infinity;
    const u = v.tile / 16;
    let next = Infinity;
    for (const b of bases) {
      if (b.cx === null || b.cy === null) continue;
      if (!baseSeen(b, v)) continue;
      const c = this.trip(b, now, off);
      if (!c) continue;
      const p = cleanerAt(c.trip, now - c.from);
      if (!p) {
        next = Math.min(next, c.from + c.trip.ms - now);
        continue;
      }
      const ax = p.x - BODY_X,
        ay = p.y - BODY_Y;
      next = Math.min(next, p.next);
      if (ax + FRAME_W < v.x0 * 16 || ax > v.x1 * 16 || ay + FRAME_H < v.y0 * 16 || ay > v.y1 * 16) continue;
      const left = Math.round(v.dx(ax / 16)),
        top = Math.round(v.dy(ay / 16)),
        w = Math.round(FRAME_W * u),
        h = Math.round(FRAME_H * u);
      g.drawImage(img, p.frame * FRAME_W, 0, FRAME_W, FRAME_H, left, top, w, h);
      // (a click on them: the array they clean)
      v.hits?.add('tile', null, left, top, left + w, top + h, c.x, c.y);
    }
    return next;
  }
}

/** The crew walking to shelter from a solar storm as it starts, and back to work as it ends (MoonBaseInfo.shelter). */
export class ShelterLayer {
  /** the walks worked out (by base, module and the habitats they could go to), and the way back */
  private readonly trips = new Map<string, { trip: CleanerTrip | null; back: CleanerTrip | null }>();

  constructor(private readonly customs: CustomLayer) {}

  private walk(b: MoonBaseInfo, at: readonly number[], off: ReadonlySet<string>): { trip: CleanerTrip | null; back: CleanerTrip | null } {
    const blocks = blocksOf(this.customs, b);
    const homes = blocks.filter((m) => m.kind === 'moon_habitat' && !off.has(`${m.x},${m.y}`));
    const key = `${b.id}|${at[0]},${at[1]}|${blocks.length}|${homes.map((h) => `${h.x},${h.y}`).join(';')}`;
    let t = this.trips.get(key);
    if (!t) {
      const m = blocks.find((q) => q.x === at[0] && q.y === at[1]);
      const trip = m ? shelterTrip(m, homes, blocks) : null;
      t = { trip, back: trip && { legs: reversed(trip), ms: trip.ms } };
      if (this.trips.size > 200) this.trips.clear();
      this.trips.set(key, t);
    }
    return t;
  }

  /** Draw them at `now` (the server's clock) for `storms` (each start and end at the Moon). `off`: my base's habitats
   *  that don't run ("x,y"). Returns ms till one out moves (Infinity: none out in view), and till the next walks begin
   *  (Infinity: none to come). */
  draw(
    g: CanvasRenderingContext2D,
    bases: readonly MoonBaseInfo[],
    v: RoverView,
    now: number,
    off: ReadonlySet<string>,
    storms: readonly (readonly [number, number])[],
  ): { next: number; begins: number } {
    let next = Infinity,
      begins = Infinity;
    // (the walks begin at the storms' starts and ends)
    for (const [s, e] of storms) for (const t of [s, e]) if (t > now) begins = Math.min(begins, t - now);
    const img = this.customs.ready(CREW_WALK);
    if (!img || v.tile < MIN_TILE) return { next, begins };
    const u = v.tile / 16;
    for (const b of bases) {
      if (!b.shelter?.length || b.cx === null || b.cy === null) continue;
      if (!baseSeen(b, v)) continue;
      for (const at of b.shelter) {
        const n = Math.min(WALKERS_MAX, at[2]);
        for (const [s, e] of storms)
          for (const [from, back] of [
            [s, false],
            [e, true],
          ] as const) {
            if (now < from || now > from + 600_000) continue; // (a walk takes well under 10 minutes)
            const w = this.walk(b, at, off);
            const trip = back ? w.back : w.trip;
            if (!trip) continue;
            for (let k = 0; k < n; k++) {
              const t = now - from - k * STAGGER_MS;
              if (t < 0) next = Math.min(next, -t);
              const p = cleanerAt(trip, t);
              if (!p || t < 0) continue;
              next = Math.min(next, p.next);
              const frame = p.frame >= STEPS ? STEPS + (p.frame % STEPS) : p.frame % STEPS;
              const ax = p.x - BODY_X,
                ay = p.y - BODY_Y;
              // (a click on them: where they work)
              v.hits?.around('tile', null, v.dx((ax + FRAME_W / 2) / 16), v.dy((ay + FRAME_H / 2) / 16), (FRAME_H / 2) * u, at[0], at[1]);
              g.drawImage(
                img,
                frame * FRAME_W,
                0,
                FRAME_W,
                FRAME_H,
                Math.round(v.dx(ax / 16)),
                Math.round(v.dy(ay / 16)),
                Math.round(FRAME_W * u),
                Math.round(FRAME_H * u),
              );
            }
          }
      }
    }
    return { next, begins };
  }
}
