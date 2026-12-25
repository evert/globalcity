// Mars' pipes (docs/mars-colony.md, "Pipes"): one pipe carries air and water to a dome. The mayor lays it tile by tile. A
// connected piece of it carries the air of every air plant it touches, and, touching a water tank or an ice mine, the
// base's water (one shared stock), to every dome it reaches at one of its gates. It flows at each life step. Pure: the
// server keeps the stocks (marsbase.ts). Every number a default to confirm.
import { CHUNK } from './constants.ts';
import { DOMES, isDomeId, type DomeId } from './dome.ts';
import { addKept, domeHolds, kept, takeKept, type DomeLife, type DomeStock, type Kept } from './domelife.ts';
import { moduleOfKind } from './lunar.ts';
import { isPipe, pipeWays } from './tiles.ts';

/** The most tiles of pipe a base may have. */
export const PIPE_MAX = 200;
/** What a pipe ends at, anywhere along its edge (a dome: only at its gates). */
const SOURCES: ReadonlySet<string> = new Set(['airplant', 'tank', 'icemine']);
/** North 1, east 2, south 4, west 8: the sides of a tile, as its pipe's kind has them (tiles.ts PIPEBASE). */
export const SIDES: readonly { bit: number; dx: number; dy: number }[] = [
  { bit: 1, dx: 0, dy: -1 },
  { bit: 2, dx: 1, dy: 0 },
  { bit: 4, dx: 0, dy: 1 },
  { bit: 8, dx: -1, dy: 0 },
];
const across = (bit: number): number => (bit < 4 ? bit * 4 : bit / 4);

/** The tiles outside a dome's four gates, where pipes and track end: north, east, south, west. */
export function portTiles(dome: DomeId, x: number, y: number): { x: number; y: number }[] {
  const { size } = DOMES[dome],
    c = (size - 1) / 2;
  return [
    { x: x + c, y: y - 1 },
    { x: x + size, y: y + c },
    { x: x + c, y: y + size },
    { x: x - 1, y: y + c },
  ];
}

export interface PipeMap {
  readonly W: number;
  readonly H: number;
  get(x: number, y: number): number | undefined;
  readonly buildings: { at(x: number, y: number): { kind: string; x: number; y: number } | undefined };
}
const wrap = (x: number, w: number): number => ((x % w) + w) % w;
/** Does the pipe on (x, y) go on to the pipe beside it on side `s`? */
function joins(world: Pick<PipeMap, 'W' | 'get'>, x: number, y: number, s: (typeof SIDES)[number]): boolean {
  const ways = pipeWays(world.get(x, y) ?? 0),
    next = pipeWays(world.get(wrap(x + s.dx, world.W), y + s.dy) ?? 0);
  return (ways & s.bit) !== 0 && (next & across(s.bit)) !== 0;
}
/** The building the pipe on (x, y) ends at on side `s`: an air plant, a tank, an ice mine, a dome by its gate. */
function endsAt(world: PipeMap, x: number, y: number, s: (typeof SIDES)[number]): { id: string; x: number; y: number } | null {
  const at = y + s.dy >= 0 && y + s.dy < world.H && pipeWays(world.get(x, y) ?? 0) & s.bit ? world.buildings.at(wrap(x + s.dx, world.W), y + s.dy) : undefined,
    id = at && moduleOfKind(at.kind);
  if (!at || !id) return null;
  if (!SOURCES.has(id) && !(isDomeId(id) && portTiles(id, at.x, at.y).some((p) => wrap(p.x, world.W) === x && p.y === y))) return null;
  return { id, x: at.x, y: at.y };
}
/** The sides the pipe on (x, y) goes on at: to pipe, or into a building. */
export const pipeSides = (world: PipeMap, x: number, y: number): number =>
  SIDES.reduce((m, s) => m | (joins(world, x, y, s) || endsAt(world, x, y, s) ? s.bit : 0), 0);

/** Where pipe goes into the building at `b`, along its edge: the side (SIDES' order) and the tile of it, from the north or the west. */
export function pipePorts(world: Pick<PipeMap, 'W' | 'get'>, b: { x: number; y: number; w: number; h: number }): { side: number; tile: number }[] {
  return SIDES.flatMap(({ bit, dx, dy }, side) =>
    Array.from({ length: dx ? b.h : b.w }, (_, tile) => tile).flatMap((tile) => {
      const x = b.x + (dx ? (dx > 0 ? b.w : -1) : tile),
        y = b.y + (dy ? (dy > 0 ? b.h : -1) : tile);
      return pipeWays(world.get(wrap(x, world.W), y) ?? 0) & across(bit) ? [{ side, tile }] : [];
    }),
  );
}

/** A connected piece of pipe that ends at something: the keys ("x,y", their top-left tile) of the buildings it ends at. */
export interface PipePiece {
  plants: string[];
  /** its tanks, whatever they hold, and ice mines */
  tanks: string[];
  mines: string[];
  domes: string[];
}
/** The pieces of pipe on the CHUNK x CHUNK plot at (x0, y0). */
export function pipePieces(world: PipeMap, x0: number, y0: number): PipePiece[] {
  const on = (x: number, y: number): boolean => x >= x0 && y >= y0 && x < x0 + CHUNK && y < y0 + CHUNK;
  const seen = new Set<number>(),
    at = (x: number, y: number): number => (y - y0) * CHUNK + x - x0,
    out: PipePiece[] = [];
  for (let y = y0; y < y0 + CHUNK; y++)
    for (let x = x0; x < x0 + CHUNK; x++) {
      if (seen.has(at(x, y)) || !isPipe(world.get(x, y) ?? 0)) continue;
      const ends = { airplant: new Set<string>(), tank: new Set<string>(), icemine: new Set<string>(), dome: new Set<string>() };
      const queue: [number, number][] = [[x, y]];
      seen.add(at(x, y));
      for (let q; (q = queue.pop());)
        for (const s of SIDES) {
          const [nx, ny] = [q[0] + s.dx, q[1] + s.dy];
          const e = endsAt(world, q[0], q[1], s);
          if (e) ends[isDomeId(e.id) ? 'dome' : (e.id as 'airplant' | 'tank' | 'icemine')].add(`${e.x},${e.y}`);
          if (!on(nx, ny) || seen.has(at(nx, ny)) || !joins(world, q[0], q[1], s)) continue;
          seen.add(at(nx, ny));
          queue.push([nx, ny]);
        }
      const piece = { plants: [...ends.airplant], tanks: [...ends.tank], mines: [...ends.icemine], domes: [...ends.dome] };
      if (Object.values(piece).some((l) => l.length)) out.push(piece);
    }
  return out;
}

/** What pipes bring a dome: false, none of its gates has a pipe that carries it. */
export interface PipedTo {
  /** a pipe ends at one of its gates */
  pipe: boolean;
  air: boolean;
  water: boolean;
}
/** ... each dome's, by its key; `holdsWater`: is the tank at a key one for water? */
export function pipedTo(pieces: readonly PipePiece[], holdsWater: (tank: string) => boolean): Map<string, PipedTo> {
  const out = new Map<string, PipedTo>();
  for (const p of pieces)
    for (const d of p.domes) {
      const to = out.get(d) ?? { pipe: true, air: false, water: false };
      to.air ||= p.plants.length > 0;
      to.water ||= p.mines.length > 0 || p.tanks.some(holdsWater);
      out.set(d, to);
    }
  return out;
}

/** `kg` shared out over `rooms`, as much of each as of the others. */
export function shareOut(kg: number, rooms: readonly number[]): number[] {
  const all = rooms.reduce((n, r) => n + r, 0);
  return rooms.map((r) => (all > 0 ? r * Math.min(1, kg / all) : 0));
}
/** Stock `k` from `from` into the domes, shared by the room each has: up to `most` kg in all, and to `fill` of what each
 *  holds. In place in the domes; what is left of it. */
export function fillDomes(from: Kept, k: DomeStock, domes: readonly { id: DomeId; life: DomeLife }[], most = Infinity, fill = 1): Kept {
  let left = from;
  const room = domes.map((d) => Math.max(0, domeHolds(d.id, k) * fill - d.life.stock[k].kg));
  shareOut(Math.min(most, from.kg), room).forEach((kg, i) => {
    const t = takeKept(left, kg);
    left = t.left;
    const { life } = domes[i];
    domes[i].life = { ...life, stock: { ...life.stock, [k]: addKept(life.stock[k], t.got) } };
  });
  return left;
}
/** All of `list` together. */
export const allKept = (list: readonly Kept[]): Kept => list.reduce(addKept, kept());
