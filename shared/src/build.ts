// The build rules (the 'build' client message): what a tool does to the tiles. A simplified Micropolis tool.cpp.
// Pure tile logic behind small interfaces, so the server applies it to the world and the client can run the
// same rules on its copy of the map to show a build straight away (a prediction the server then confirms).

import { IMPACT } from './asteroid.ts';
import { copy } from './copy/index.ts';
import { isResearched, techFor, techTitle, SCIENCE_MILESTONE } from './science.ts';
import {
  LOMASK,
  ZONEBIT,
  ANIMBIT,
  BULLBIT,
  CONDBIT,
  BLBNBIT,
  BNCNBIT,
  DIRT,
  RUBBLE,
  WOODS2,
  FOUNTAIN,
  PARKBASE,
  LASTPARK,
  PARK_SPECIAL,
  PARK_SPECIALBASE,
  FIRE,
  LASTFIRE,
  FLOOD,
  LASTFLOOD,
  RADTILE,
  FIRSTRIVEDGE,
  LASTRIVEDGE,
  HBRIDGE,
  VBRIDGE,
  ROADBASE,
  ROADS,
  HROADPOWER,
  VROADPOWER,
  LTRFBASE,
  HTRFBASE,
  HPOWER,
  VPOWER,
  UWPOWER_NE,
  UWPOWER_SE,
  UWPOWER_SW,
  UWPOWER_NW,
  isUnderwaterWireId,
  BURIEDBASE,
  isBuried,
  isBuriedId,
  isSinkhole,
  SINKHOLEBASE,
  SINKHOLE_SHAPES,
  LHPOWER,
  LVPOWER,
  LVPOWER10,
  RAILHPOWERV,
  RAILVPOWERH,
  HRAIL,
  VRAIL,
  LHRAIL,
  LVRAIL,
  LVRAIL10,
  HRAILROAD,
  VRAILROAD,
  RADAR0,
  RADAR7,
  SMOKEBASE,
  FOOTBALLGAME2,
  NUKESWIRL1,
  NUCLEARBASE,
  NUKESWIRL4,
  ROAD_TABLE,
  RAIL_TABLE,
  WIRE_TABLE,
  isDirt,
  isWater,
  isTree,
  isRubble,
  isRoad,
  isRail,
  isWire,
  isHouse,
  isOverWater,
  RIVER,
  CUSTOMCENTRE,
  CUSTOMFILL,
  isCustomTile,
  isOffshoreTile,
  isZoneTile,
  zoneSizeForCenter,
  roadSetOf,
  plainRoadId,
  inRoadSet,
  isBikeRoad,
  isTrack,
  isTrackId,
  TRACKBASE,
  type RoadSet,
  PIPEBASE,
  PIPEHPOWERV,
  PIPEHRAILV,
  PIPEVPOWERH,
  PIPEVRAILH,
  isPipe,
  isPlainPipe,
} from './tiles.ts';
import { SIDES as PIPE_SIDES, pipeSides } from './marspipe.ts';
import { hallTrack } from './marsstation.ts';
import { CHUNK, HELIPORTS_MAX } from './constants.ts';
import { discoveryFor, discoveryUnlock } from './discover.ts';
import { crateOfKind, moduleOfKind, MOONBASE_MILESTONE } from './lunar.ts';
import { MARSBASE_MILESTONE } from './marsmilestone.ts';
import { DEPOTS_MAX } from './depot.ts';
import { SINKHOLE_FILL_COST } from './sinkhole.ts';
import { TERMINAL_KINDS, terminalKindAt } from './terminal.ts';
import { chunkOf, inWorld } from './geo.ts';
import { roadPiece, trafficTile } from './animation.ts';
import {
  TOOLS,
  type ToolId,
  BRIDGE_COST,
  UNDERWATER_WIRE_COST,
  UNDERWATER_RAIL_COST,
  AUTO_BULLDOZE_COST,
  footprintOrigin,
  toolW,
  toolH,
  toolHidden,
  MILESTONE_BUILDINGS,
  isMilestoneTool,
  toolPlural,
  milestoneLower,
  CUSTOM_BUILDINGS,
  BIG_PARKS,
  GRAND_CENTRAL,
  roomOfTool,
  isFarmTool,
} from './tools.ts';

// ---- what the rules need ----

/** A custom-layer building as the registry holds it. */
export interface BuildBuilding {
  kind: string;
  x: number;
  y: number;
  w: number;
  h: number;
}

/** The tiles the rules read and write. */
export interface BuildWorld {
  /** its size in tiles (the Earth's, the Moon's, ...) */
  readonly W: number;
  readonly H: number;
  /** tile value at (x,y) (in the world; looks above bit 16 are ignored) */
  get(x: number, y: number): number;
  set(x: number, y: number, v: number): void;
  /** is the water at (x,y) frozen (from the landscape; it never changes) */
  frozen(x: number, y: number): boolean;
  /** Is a buried power line at (x,y), bare or under what was built on it (BURIEDBIT)? (without it, only the bare ones
   *  are known) */
  buriedAt?(x: number, y: number): boolean;
  /** Take the buried power line at (x,y) away (the server's: its tile is set to plain dirt after) */
  unbury?(x: number, y: number): void;
  /** the custom-building layer */
  readonly buildings: {
    at(x: number, y: number): BuildBuilding | undefined;
    add(kind: string, x: number, y: number): unknown;
    remove(b: BuildBuilding): void;
  };
}

/** The player building, as far as the rules care. */
export interface BuildPlayer {
  readonly funds: number;
  ownsChunk(cx: number, cy: number): boolean;
  /** milestone buildings this player may build */
  unlocked(): readonly string[];
  /** can this (seasonal) tool be built now */
  inSeason(tool: ToolId): boolean;
  /** has their rail reached another mayor's city (unlocks Grand Central) */
  readonly railLinked: boolean;
  /** how many of milestone building `b` stand in their plots */
  countMilestone(b: string): number;
  /** how many custom-layer buildings of `kind` stand in their plots */
  countCustom(kind: string): number;
  /** their city's peak population (some buildings need one besides their milestone; unknown: no refusal) */
  readonly peakPop?: number;
  /** the world's research pool (science.ts): technologies unlock buildings for everyone */
  readonly sciencePool: number;
  /** the colour of their bike lanes (a road set: 1 green, 2 orange for a city that started in the Netherlands, 3 blue
   *  for one that started in Japan) */
  readonly bikeSet?: RoadSet;
}

/** Random integer 0..n inclusive (rubble variants, fountains). */
export type BuildRng = (n: number) => number;
export const mathRandInt: BuildRng = (n) => Math.floor(Math.random() * (n + 1));

/** Extra build choices: `fill`: part of a dragged box (the park tool keeps to the parks made for big ones);
 * `variant`: which design (the bigpark tool: an index into BIG_PARKS). */
export interface BuildOpts {
  ignoreMilestones?: boolean;
  /** building a Moon base (lunar.ts): only its modules, and Pick up (the tool 'bulldozer') on them; what has landed is the caller's to check */
  moonBase?: boolean;
  /** (a base on Mars) ground nothing can go on: rock or sand no one has cleared */
  blocked?: (x: number, y: number) => boolean;
  /** (a base on Mars) its freight track can be laid */
  track?: boolean;
  /** a farm's land (farm.ts): only roads, tracks and taking them up, where `blocked` lets it (its fields don't) */
  farm?: boolean;
  fill?: boolean;
  variant?: number;
  /** the bulldozer: the most this tile may cost, the price the mayor said yes to. A sinkhole is filled in only with one that
   *  covers it; anything else dearer than it by now (it changed meanwhile) is left as it is. */
  max?: number;
}

/** `already`: what the tool lays is there already (a drag over a stretch of road): nothing to do, nothing to say. */
export type BuildResult = { ok: true; cost: number; msg?: string } | { ok: false; msg: string; kind: 'error' | 'info'; already?: true };

const fail = (msg: string, kind: 'error' | 'info' = 'error'): BuildResult => ({ ok: false, msg, kind });
const already = (msg: string): BuildResult => ({ ok: false, msg, kind: 'info', already: true });

// ---- zone geometry ----
// Micropolis convention: a zone's hot-spot (ZONEBIT tile) is at offset (1,1) from the footprint's top-left for
// every size (3x3, 4x4, 6x6).

/**
 * True for any tile that belongs to a multi-tile zone/building: the plain footprint ids (isZoneTile) plus the
 * animated cells the simulator swaps in (airport radar 832..839, industrial smoke 852..859 and 884..915,
 * coal smoke 916..931, stadium game 932..947, nuclear swirl 952..955). Use this, not isZoneTile, wherever a
 * hit on one tile must find the whole building (bulldozer, fire, query).
 */
export const isBuildingTile = (v: number): boolean => {
  if (isZoneTile(v)) return true;
  const t = v & LOMASK;
  return (
    (t >= RADAR0 && t <= RADAR7) ||
    (t >= SMOKEBASE && t <= SMOKEBASE + 7) ||
    (t >= SMOKEBASE + 32 && t <= FOOTBALLGAME2 + 7) ||
    (t >= NUKESWIRL1 && t <= NUKESWIRL4)
  );
};

/** A tile of a nuclear plant (its 4x4 footprint, the swirl included): fire-proof (sim.ts ignite). */
export const isNuclearTile = (v: number): boolean => {
  const t = v & LOMASK;
  return (t >= NUCLEARBASE && t <= NUCLEARBASE + 15) || (t >= NUKESWIRL1 && t <= NUKESWIRL4);
};

/**
 * The building covering (x,y): its hot-spot tile (cx, cy) at footprint offset (1,1), width and height
 * (size = the larger side, for square-only callers). Custom-layer buildings come from the registry.
 * Centres lie within [x-4, x+1] x [y-4, y+1] for footprints up to 6x6 with the (1,1) hot-spot.
 */
export function findZoneCenter(
  world: Pick<BuildWorld, 'get' | 'buildings' | 'W' | 'H'>,
  x: number,
  y: number,
): { cx: number; cy: number; size: number; w: number; h: number } | null {
  if (isCustomTile(world.get(x, y))) {
    const b = world.buildings.at(x, y);
    return b ? { cx: b.x + 1, cy: b.y + 1, size: Math.max(b.w, b.h), w: b.w, h: b.h } : null;
  }
  for (let cy = y - 4; cy <= y + 1; cy++) {
    for (let cx = x - 4; cx <= x + 1; cx++) {
      if (!inWorld(cx, cy, world.W, world.H)) continue;
      const v = world.get(cx, cy);
      if ((v & ZONEBIT) === 0) continue;
      const size = zoneSizeForCenter(v);
      if (size === 0) continue;
      const ox = cx - 1,
        oy = cy - 1;
      if (x >= ox && x < ox + size && y >= oy && y < oy + size) return { cx, cy, size, w: size, h: size };
    }
  }
  return null;
}

/** Clear a building's footprint to `tile(dx,dy)`, dropping it from the custom layer if it is one. */
export function clearFootprint(world: BuildWorld, z: { cx: number; cy: number; w: number; h: number }, tile: (dx: number, dy: number) => number): void {
  // (looked up at the footprint's top-left tile: (cx, cy) lies outside a 1x1's, a Moon base's supply canister)
  // (that tile may be a station's track: a terminal's with its quay to the south)
  const top = world.buildings.at(z.cx - 1, z.cy - 1),
    b = top && top.x === z.cx - 1 && top.y === z.cy - 1 ? top : undefined;
  const keepRow = b ? CUSTOM_BUILDINGS[b.kind]?.railRow : undefined; // a station's track outlives the station
  for (let dy = 0; dy < z.h; dy++)
    for (let dx = 0; dx < z.w; dx++) {
      if (dy === keepRow) continue;
      world.set(z.cx - 1 + dx, z.cy - 1 + dy, tile(dx, dy));
    }
  if (b) {
    world.buildings.remove(b);
    fixStationTrack(world, b); // (plain track again)
  }
}

// ---- neighbour classification for connection tables ----
const roadLike = (v: number): boolean => {
  const id = v & LOMASK;
  return isRoad(v) || id === HRAILROAD || id === VRAILROAD;
};
const railLike = (v: number): boolean => isRail(v); // includes rail/road crossings and rail/wire crossings
/** Road piece 0..15 of a road tile at any traffic level (ROAD_PIECE_* below), or -1 for anything else. */
const pieceOf = (v: number): number => (isRoad(v) ? (roadPiece(v & LOMASK) ?? -1) : -1);
const PIECE_HROADPOWER = HROADPOWER - ROADBASE,
  PIECE_VROADPOWER = VROADPOWER - ROADBASE;
const PIECE_ROADS = 2,
  PIECE_ROADS2 = 3,
  PIECE_INTERSECTION = 12;
/** Wires, underwater wires, rail/wire crossings and road/wire crossings at any traffic level. */
const wireLike = (v: number): boolean => {
  const p = pieceOf(v);
  return isWire(v) || isBuried(v) || p === PIECE_HROADPOWER || p === PIECE_VROADPOWER;
};
/** The buried power line piece for (x,y): BURIEDBASE + the sides it links, to the buried lines beside it (under
 *  whatever stands on them too, when the world knows: buriedAt) and to the power lines. */
export function buriedPiece(world: Pick<BuildWorld, 'W' | 'H' | 'get' | 'buriedAt'>, x: number, y: number): number {
  let m = 0;
  const link = (tx: number, ty: number, bit: number): void => {
    if (inWorld(tx, ty, world.W, world.H) && (world.buriedAt?.(tx, ty) || wireLike(world.get(tx, ty)))) m |= bit;
  };
  link(x, y - 1, 1);
  link(x + 1, y, 2);
  link(x, y + 1, 4);
  link(x - 1, y, 8);
  return BURIEDBASE + m;
}
/** Re-tablable road pieces: the 11 plain shapes ROADS..INTERSECTION, at any traffic level. */
const isPlainRoadPiece = (p: number): boolean => p >= PIECE_ROADS && p <= PIECE_INTERSECTION;
/** Traffic level 0/1/2 of a road tile id. */
export const trafficLevel = (id: number): 0 | 1 | 2 => {
  const r = plainRoadId(id); // bike-lane roads mirror the plain ones
  return r < LTRFBASE ? 0 : r < HTRFBASE ? 1 : 2;
};
const isPlainRail = (id: number): boolean => id >= LHRAIL && id <= LVRAIL10;
/** The crossing pipe makes with the straight power line or track `id`; undefined: none. */
const PIPE_OVER = new Map<number, number>([
  [LVPOWER, PIPEHPOWERV],
  [LHPOWER, PIPEVPOWERH],
  [LVRAIL, PIPEHRAILV],
  [LHRAIL, PIPEVRAILH],
]);
/** A pipe's way, by the sides it goes on at: east-west, north-south, or neither (it turns, or parts). */
const pipeAxis = (id: number): 'h' | 'v' | null => {
  const m = id - PIPEBASE;
  return m === 0 || m === 2 || m === 8 || m === 10 ? 'h' : m === 1 || m === 4 || m === 5 ? 'v' : null;
};
const isPlainWire = (id: number): boolean => id >= LHPOWER && id <= LVPOWER10;
export const isParkTile = (id: number): boolean => (id >= WOODS2 && id <= WOODS2 + 3) || id === FOUNTAIN || (id >= PARKBASE && id <= LASTPARK);

/** A park in a dragged box: mostly plain lawn (the box reads as one park), now and then a tree, a bench or a lamp,
 *  and about one tile in eleven something special. Plain weights in PARK_PLAIN's order: lawn a, b, c, mown, one
 *  tree, two trees, big tree, bush, wildflowers, bench, lamp. */
const PARK_PLAIN_WEIGHTS = [20, 20, 20, 12, 12, 12, 16, 8, 8, 4, 4];
const PARK_FILL_WEIGHTS: readonly (readonly [number, number])[] = [
  ...PARK_PLAIN_WEIGHTS.map((w, i) => [PARKBASE + i, w] as const),
  ...PARK_SPECIAL.map((_, i) => [PARK_SPECIALBASE + i, 2] as const),
];
const PARK_FILL_TOTAL = PARK_FILL_WEIGHTS.reduce((s, [, w]) => s + w, 0);
/** A park on its own: any of them, all as likely (Micropolis' fountain too), for variety among small parks. */
const PARK_SINGLE: readonly number[] = [...Array.from({ length: LASTPARK - PARKBASE + 1 }, (_, i) => PARKBASE + i), FOUNTAIN];

function neighbourMask(world: BuildWorld, x: number, y: number, pred: (v: number) => boolean): number {
  let m = 0;
  if (y > 0 && pred(world.get(x, y - 1))) m |= 1;
  if (inWorld(x + 1, y, world.W, world.H) && pred(world.get(x + 1, y))) m |= 2;
  if (inWorld(x, y + 1, world.W, world.H) && pred(world.get(x, y + 1))) m |= 4;
  if (x > 0 && pred(world.get(x - 1, y))) m |= 8;
  return m;
}

/** What railJoined reads: the server's world, or the client's map and its buildings. */
export interface RailMap {
  readonly W: number;
  get(x: number, y: number): number | undefined;
  readonly buildings: { at(x: number, y: number): { kind: string; y: number } | undefined };
}
/** Is (x, y) the track of a station (a building's railRow)? */
function stationTrack(world: RailMap, x: number, y: number): boolean {
  if (!isRail(world.get(x, y) ?? 0)) return false;
  const b = world.buildings.at(x, y),
    row = b && CUSTOM_BUILDINGS[b.kind]?.railRow;
  return row !== undefined && y === b!.y + row;
}
/** Are two rail tiles next to each other joined? They are, but for a station's track and one that runs alongside it: a
 *  station is joined at its two ends, and by a line that comes straight up (or down) to it. */
export function railJoined(world: RailMap, x: number, y: number, nx: number, ny: number): boolean {
  if (y === ny) return true;
  const rail = (tx: number, ty: number): boolean => tx >= 0 && tx < world.W && isRail(world.get(tx, ty) ?? 0);
  const alongside = (tx: number, ty: number): boolean => rail(tx - 1, ty) || rail(tx + 1, ty);
  return !((stationTrack(world, x, y) && alongside(nx, ny)) || (stationTrack(world, nx, ny) && alongside(x, y)));
}
/** Re-table the track of the station `b`, and what lies along it. */
export function fixStationTrack(world: BuildWorld, b: { kind: string; x: number; y: number }): void {
  const def = CUSTOM_BUILDINGS[b.kind];
  if (def?.railRow !== undefined) for (let dx = 0; dx < def.w; dx++) fixZone(world, b.x + dx, b.y + def.railRow);
}

/** The sinkhole piece for (x, y): its shape from the hole's tiles around it, corners too (SINKHOLE_SHAPES). */
function sinkholePiece(world: BuildWorld, x: number, y: number): number {
  let m = neighbourMask(world, x, y, isSinkhole);
  for (const [k, sides, dx, dy] of [
    [16, 3, 1, -1],
    [32, 6, 1, 1],
    [64, 12, -1, 1],
    [128, 9, -1, -1],
  ])
    if ((m & sides) === sides && isSinkhole(world.get(x + dx, y + dy))) m |= k;
  return SINKHOLEBASE + SINKHOLE_SHAPES.indexOf(m);
}
/** (x, y) became part of a sinkhole, or was filled in: the tiles beside it take their shape, the hole's at the corners too. */
export function fixSinkhole(world: BuildWorld, x: number, y: number): void {
  fixZone(world, x, y);
  for (const dx of [-1, 1])
    for (const dy of [-1, 1]) if (inWorld(x + dx, y + dy, world.W, world.H) && isSinkhole(world.get(x + dx, y + dy))) fixTile(world, x + dx, y + dy);
}

/** The sides of (x, y) at which the track of a Mars freight station comes out (marsstation.ts). */
const hallMask = (world: BuildWorld, x: number, y: number): number =>
  PIPE_SIDES.reduce((m, s) => {
    const [tx, ty] = [x + s.dx, y + s.dy];
    if (!inWorld(tx, ty, world.W, world.H) || !isCustomTile(world.get(tx, ty))) return m;
    return hallTrack(world.buildings, tx, ty) === (s.dy ? 'ns' : 'ew') ? m | s.bit : m;
  }, 0);
/** The dirt track piece for (x, y): it joins track, paved roads, and the way out of the farm's yard (the second tile of its
 *  south side). */
function trackPiece(world: BuildWorld, x: number, y: number): number {
  const yard = y > 0 ? world.buildings.at(x, y - 1) : undefined;
  return TRACKBASE + (neighbourMask(world, x, y, (v) => roadLike(v) || isTrack(v)) | (yard?.kind === 'farmhouse' && yard.x + 1 === x ? 1 : 0));
}

/** Re-table a plain road/rail/wire tile from its same-kind neighbours (Micropolis fixSingle). */
export function fixTile(world: BuildWorld, x: number, y: number): void {
  if (!inWorld(x, y, world.W, world.H)) return;
  const v = world.get(x, y);
  const id = v & LOMASK;
  const flags = v & ~LOMASK;
  const piece = pieceOf(v);
  // Traffic variants keep their level (and ANIMBIT, already in flags) while the shape follows the neighbours.
  if (isPlainRoadPiece(piece))
    world.set(x, y, trafficTile(ROAD_TABLE[neighbourMask(world, x, y, roadLike)] - ROADBASE, trafficLevel(id), 0, roadSetOf(id) as RoadSet) | flags);
  else if (isPlainRail(id)) {
    let m = neighbourMask(world, x, y, railLike);
    if (m & 1 && !railJoined(world, x, y, x, y - 1)) m &= ~1;
    if (m & 4 && !railJoined(world, x, y, x, y + 1)) m &= ~4;
    world.set(x, y, RAIL_TABLE[m | hallMask(world, x, y)] | flags);
  } else if (isPlainWire(id)) world.set(x, y, WIRE_TABLE[neighbourMask(world, x, y, wireLike)] | flags);
  else if (isUnderwaterWireId(id)) {
    const uw = underwaterWire(neighbourMask(world, x, y, wireLike), id);
    if (uw !== id) world.set(x, y, uw | flags);
  } else if (isBuriedId(id)) {
    const b = buriedPiece(world, x, y);
    if (b !== id) world.set(x, y, b | flags);
  } else if (isPlainPipe(id)) {
    const to = PIPEBASE + pipeSides(world, x, y);
    if (to !== id) world.set(x, y, to | flags);
  } else if (isTrackId(id)) {
    const t = trackPiece(world, x, y);
    if (t !== id) world.set(x, y, t | flags);
  } else if (isSinkhole(v)) {
    const h = sinkholePiece(world, x, y);
    if (h !== id) world.set(x, y, h | flags);
  }
}

/**
 * Underwater power line piece for a neighbour mask (N=1 E=2 S=4 W=8): a corner when it links exactly one
 * N/S and one E/W neighbour, otherwise a straight run that keeps its axis where it can; unchanged when alone.
 * Micropolis' names are misleading: 208 (HPOWER) draws the cable north-south and 209 (VPOWER) east-west.
 */
function underwaterWire(m: number, current: number): number {
  switch (m) {
    case 1 | 2:
      return UWPOWER_NE;
    case 4 | 2:
      return UWPOWER_SE;
    case 4 | 8:
      return UWPOWER_SW;
    case 1 | 8:
      return UWPOWER_NW;
  }
  const ns = (m & 5) === 5,
    ew = (m & 10) === 10;
  if (ns && !ew) return HPOWER;
  if (ew && !ns) return VPOWER;
  // ambiguous (a T or cross, or a lone link): keep a straight that still links along its own axis
  if (current === HPOWER && m & 5) return HPOWER;
  if (current === VPOWER && m & 10) return VPOWER;
  if (m & 10) return VPOWER;
  if (m & 5) return HPOWER;
  return current;
}

/** Fix the tile and its 4 neighbours (Micropolis fixZone). */
export function fixZone(world: BuildWorld, x: number, y: number): void {
  fixTile(world, x, y);
  fixTile(world, x, y - 1);
  fixTile(world, x + 1, y);
  fixTile(world, x, y + 1);
  fixTile(world, x - 1, y);
  // (whether a station's track is joined to the tile along it depends on the tiles beside that one)
  for (const dx of [-1, 1]) for (const dy of [-1, 1]) if (stationTrack(world, x + dx, y + dy)) fixTile(world, x + dx, y + dy);
}

/** Extra cost to clear a tile for building, or -1 if the tile cannot be built on (incl. fire: wait for rubble). */
function clearCost(v: number): number {
  if (isDirt(v)) return 0;
  if (isTree(v) || isRubble(v)) return AUTO_BULLDOZE_COST;
  return -1;
}

// ---- counting a city's buildings ----

/** How many custom-layer buildings of `kind` stand in the plots `chunks` ("cx,cy" keys). */
export function countCustomIn(world: Pick<BuildWorld, 'get' | 'buildings'>, chunks: Iterable<string>, kind: string): number {
  let n = 0;
  for (const key of chunks) {
    const [cx, cy] = key.split(',').map(Number);
    for (let dy = 0; dy < CHUNK; dy++)
      for (let dx = 0; dx < CHUNK; dx++) {
        const x = cx * CHUNK + dx,
          y = cy * CHUNK + dy,
          v = world.get(x, y);
        if (v & ZONEBIT && (v & LOMASK) === CUSTOMCENTRE && world.buildings.at(x, y)?.kind === kind) n++;
      }
  }
  return n;
}

/** How many of milestone building `b` stand in the plots `chunks` (tile buildings by centre id, custom ones by kind). */
export function countMilestoneIn(world: Pick<BuildWorld, 'get' | 'buildings'>, chunks: Iterable<string>, b: string): number {
  const m = MILESTONE_BUILDINGS[b as keyof typeof MILESTONE_BUILDINGS];
  if (m.centres.length) return countCentres(world, chunks, m.centres);
  return countCustomIn(world, chunks, b);
}

/** Number of buildings in the plots whose centre tile id is one of `centres` (ZONEBIT set). */
function countCentres(world: Pick<BuildWorld, 'get'>, chunks: Iterable<string>, centres: number[]): number {
  let n = 0;
  for (const key of chunks) {
    const [cx, cy] = key.split(',').map(Number);
    for (let dy = 0; dy < CHUNK; dy++)
      for (let dx = 0; dx < CHUNK; dx++) {
        const v = world.get(cx * CHUNK + dx, cy * CHUNK + dy);
        if (v & ZONEBIT && centres.includes(v & LOMASK)) n++;
      }
  }
  return n;
}

/** Horizontal if a same-kind neighbour is E/W, vertical if N/S, else horizontal. */
function orientation(world: BuildWorld, x: number, y: number, pred: (v: number) => boolean): 'h' | 'v' {
  const m = neighbourMask(world, x, y, pred);
  if (m & (2 | 8)) return 'h';
  if (m & (1 | 4)) return 'v';
  return 'h';
}

// ---- the rules ----

/** The landing pad at (x, y), any tile of it, or null. */
export function padAt(world: Pick<BuildWorld, 'buildings'>, x: number, y: number): BuildBuilding | null {
  const b = world.buildings.at(x, y);
  return b && moduleOfKind(b.kind) === 'pad' ? b : null;
}
/** Can an extra lander from a Moon base's cargo go at (x, y): on a pad of the base's (any tile of it) that no lander is
 *  on or coming in to (`taken`)? Nothing is built: the lander is parked there (moonbases.ts). */
export function parkLanderRules(
  world: BuildWorld,
  p: Pick<BuildPlayer, 'ownsChunk'>,
  x: number,
  y: number,
  taken: (pad: BuildBuilding) => 'parked' | 'coming' | undefined,
): BuildResult {
  if (!Number.isInteger(x) || !Number.isInteger(y) || !inWorld(x, y, world.W, world.H)) return fail(copy.buildRules.applyBuildRules.outsideWorld);
  const c = chunkOf(x, y);
  if (!p.ownsChunk(c.cx, c.cy)) return fail(copy.buildRules.applyBuildRules.youCanOnlyBuildOn);
  const pad = padAt(world, x, y);
  if (!pad) return fail(copy.buildRules.applyBuildRules.landerGoesOnPad, 'info');
  const by = taken(pad);
  if (by) return fail(by === 'parked' ? copy.moonEvents.moonBases.theresLanderOnThisPad : copy.moonEvents.moonBases.landerComingInThisPad, 'info');
  return { ok: true, cost: 0 };
}

/**
 * Apply tool `toolId` at (x,y) for player `p`: checks, then the tile changes. On success the result carries the
 * cost; spending it is up to the caller.
 */
export function applyBuildRules(
  world: BuildWorld,
  p: BuildPlayer,
  toolId: ToolId,
  x: number,
  y: number,
  opts: BuildOpts = {},
  rng: BuildRng = mathRandInt,
): BuildResult {
  const tool = TOOLS[toolId];
  if (!tool || toolId === 'query') return fail(copy.buildRules.applyBuildRules.unknownTool);
  if (!Number.isInteger(x) || !Number.isInteger(y) || !inWorld(x, y, world.W, world.H)) return fail(copy.buildRules.applyBuildRules.outsideWorld);
  // (a room goes up inside a Mars dome, not on a map: marsbase.ts)
  if (roomOfTool(toolId)) return fail(copy.buildRules.applyBuildRules.unknownTool);
  const { x0, y0 } = footprintOrigin(tool, x, y);
  // Every footprint tile must be in the world and in a chunk owned by this player.
  for (let dy = 0; dy < toolH(tool); dy++) {
    for (let dx = 0; dx < toolW(tool); dx++) {
      const tx = x0 + dx,
        ty = y0 + dy;
      if (!inWorld(tx, ty, world.W, world.H)) return fail(copy.buildRules.applyBuildRules.outsideWorld);
      const c = chunkOf(tx, ty);
      if (!p.ownsChunk(c.cx, c.cy)) return fail(copy.buildRules.applyBuildRules.youCanOnlyBuildOn);
    }
  }

  // A Moon base: its modules, placed free (from what has landed), and taken back up with Pick up (the tool 'bulldozer').
  const mod = moduleOfKind(tool.custom ?? '');
  if (opts.moonBase) {
    if (opts.blocked && toolId !== 'bulldozer')
      for (let dy = 0; dy < toolH(tool); dy++)
        for (let dx = 0; dx < toolW(tool); dx++) if (opts.blocked(x0 + dx, y0 + dy)) return fail(copy.marsBase.cant.land.blocked, 'info');
    if (mod || crateOfKind(tool.custom ?? '')) {
      const r = placeCustom(world, p, tool.custom!, 0, x0, y0);
      if (r.ok) fixLines(world, x0, y0, toolW(tool), toolH(tool));
      return r;
    }
    const v = world.get(x, y);
    if (toolId === 'wire') {
      // power cable: modules it touches share power (the base's grids: moonbases.ts); over straight track, as on the Earth
      if (isPlainRail(v & LOMASK)) return layWire(world, p, x, y);
      if (isPlainPipe(v & LOMASK)) return overPipe(world, x, y, 'wire');
      if (wireLike(v)) return already(copy.buildRules.applyBuildRules.theresAlreadyPowerLineHere);
      if (world.buildings.at(x, y) || !isDirt(v)) return fail(copy.buildRules.applyBuildRules.powerLinesGoOnOpen, 'info');
      world.set(x, y, LHPOWER | CONDBIT | BULLBIT);
      fixZone(world, x, y);
      return { ok: true, cost: 0 };
    }
    // (Mars' freight track: marsfreight.ts)
    if (toolId === 'rail' && opts.track) {
      if (isPlainPipe(v & LOMASK)) return overPipe(world, x, y, 'rail');
      if (world.buildings.at(x, y) || !(isDirt(v) || isWire(v) || isRail(v))) return fail(copy.buildRules.layRail.cantBuildRailHere, 'info');
      return layRail(world, p, x, y);
    }
    if (toolId === 'pipe' && opts.track) return layPipe(world, x, y);
    if (toolId !== 'bulldozer') return fail(copy.buildRules.applyBuildRules.onlyBaseModulesAndPower, 'info');
    if ((isRail(v) || isPipe(v)) && !world.buildings.at(x, y)) {
      world.set(x, y, DIRT);
      fixZone(world, x, y);
      return { ok: true, cost: 0 };
    }
    if (wireLike(v) && !world.buildings.at(x, y)) {
      world.set(x, y, DIRT);
      fixZone(world, x, y);
      return { ok: true, cost: 0 };
    }
    const b = world.buildings.at(x, y);
    const bm = b ? moduleOfKind(b.kind) : null;
    if (!b || !bm) return fail(copy.buildRules.applyBuildRules.nothingPickUpHere, 'info');
    if (bm === 'lander') return fail(copy.buildRules.applyBuildRules.landerCantBeMoved, 'info');
    clearFootprint(world, { cx: b.x + 1, cy: b.y + 1, w: b.w, h: b.h }, () => DIRT);
    fixLines(world, b.x, b.y, b.w, b.h);
    return { ok: true, cost: 0 };
  }
  if (mod || toolId === 'pipe') return fail(copy.buildRules.applyBuildRules.moonBaseModulesBuiltOn, 'info');
  if (opts.farm) {
    const v = world.get(x, y);
    if (opts.blocked?.(x, y)) return fail(copy.farm.cant.notHere, 'info');
    if (toolId === 'bulldozer')
      return isRoad(v) || isTrack(v) || isTree(v) || isRubble(v)
        ? bulldoze(world, p, x, y, rng, opts.max)
        : fail(copy.buildRules.bulldoze.nothingBulldoze, 'info');
    if (isWater(v)) return fail(copy.farm.cant.notHere, 'info');
    return toolId === 'track' ? layTrack(world, p, x, y) : toolId === 'road' ? layRoad(world, p, x, y) : fail(copy.buildRules.applyBuildRules.unknownTool);
  }
  if (toolId === 'track' || isFarmTool(toolId)) return fail(copy.buildRules.applyBuildRules.unknownTool);
  // The Moon rock museum: unlocked by the Moon base milestone (lunar.ts); one per city.
  if (toolId === 'moonrockmuseum' && !opts.ignoreMilestones) {
    if (!p.unlocked().includes(MOONBASE_MILESTONE.id)) return fail(copy.buildRules.applyBuildRules.moonRockMuseumUnlocksWhen);
    if (p.countCustom('moonrockmuseum') >= 1) return fail(copy.buildRules.applyBuildRules.yourCityAlreadyHasMoon);
  }
  // Mars mission control: unlocked by the Mars base milestone (marsmilestone.ts); one per city.
  if (toolId === 'missioncontrol' && !opts.ignoreMilestones) {
    if (!p.unlocked().includes(MARSBASE_MILESTONE.id)) return fail(copy.buildRules.applyBuildRules.missionControlUnlocksWhen);
    if (p.countCustom('missioncontrol') >= 1) return fail(copy.buildRules.applyBuildRules.yourCityAlreadyHasMissionControl);
  }

  // The fire helicopters' base: a city has it from its fourth Venus lander (venus.ts); before that, no word of it.
  if (toolId === 'helibase' && !opts.ignoreMilestones) {
    if (!p.unlocked().includes('helibase')) return fail(copy.buildRules.applyBuildRules.unknownTool);
    if (p.countCustom('helibase') >= HELIPORTS_MAX) return fail(copy.buildRules.applyBuildRules.heliportsMax(HELIPORTS_MAX));
  }
  // The ground station: a city has it once its solar watch probe is in place (sunwatch.ts), one; before that, no word of it.
  if (toolId === 'groundstation' && !opts.ignoreMilestones) {
    if (!p.unlocked().includes('groundstation')) return fail(copy.buildRules.applyBuildRules.unknownTool);
    if (p.countCustom('groundstation') >= 1) return fail(copy.buildRules.applyBuildRules.yourCityAlreadyHasGroundStation);
  }

  // The asteroid monument: a city has it once an asteroid its rocket hit has missed the Earth (asteroid.ts), one.
  if (toolId === 'asteroidstone' && !opts.ignoreMilestones) {
    if (!p.unlocked().includes('asteroidstone')) return fail(copy.buildRules.applyBuildRules.unknownTool);
    if (p.countCustom('asteroidstone') >= 1) return fail(copy.buildRules.applyBuildRules.yourCityAlreadyHasAsteroidMonument);
  }

  // The rover test yard: one per city (it needs the research and Mars found: below).
  if (toolId === 'roveryard' && !opts.ignoreMilestones && p.countCustom('roveryard') >= 1)
    return fail(copy.buildRules.applyBuildRules.yourCityAlreadyHasRoverYard);

  // The repair depot: a few a city (its milestone: below).
  if (toolId === 'depot' && !opts.ignoreMilestones && p.countCustom('depot') >= DEPOTS_MAX) return fail(copy.buildRules.applyBuildRules.depotsMax(DEPOTS_MAX));

  // The container terminal: one per city (its milestone: below).
  if (toolId === 'terminal' && !opts.ignoreMilestones && TERMINAL_KINDS.some((k) => p.countCustom(k) > 0))
    return fail(copy.buildRules.applyBuildRules.yourCityAlreadyHasTerminal);

  // The fusion plant: hidden until the city's Moon base has mined helium 3 (helium3.ts); before that, no such tool.
  if (!opts.ignoreMilestones && toolHidden(toolId, p.unlocked())) return fail(copy.buildRules.applyBuildRules.unknownTool);

  // Milestone buildings: unlocked by population (or grandfathered); some have a per-city limit.
  if (isMilestoneTool(toolId) && !opts.ignoreMilestones) {
    const m = MILESTONE_BUILDINGS[toolId];
    if (!p.unlocked().includes(toolId)) return fail(copy.buildRules.applyBuildRules.unlocksAtPeople(milestoneLower(m), m.pop));
    if (!p.inSeason(toolId)) return fail(copy.buildRules.applyBuildRules.canOnlyBeBuiltIn(milestoneLower(m), m.seasonName), 'info');
    if (m.max !== undefined && p.countMilestone(toolId) >= m.max) return fail(copy.buildRules.applyBuildRules.yourCityAlreadyHas(milestoneLower(m)));
  }

  // Research: some buildings need a technology the whole world researches first (science.ts).
  if (!opts.ignoreMilestones && !isResearched(toolId, p.sciencePool)) {
    const t = techFor(toolId)!;
    return fail(copy.buildRules.applyBuildRules.needWhichWorldHasntResearched(toolPlural(toolId), techTitle(t).replace(t.name, t.name.toLowerCase())), 'info');
  }

  // The observatory: unlocked by the science milestone (science.ts); one per city.
  if (toolId === 'observatory' && !opts.ignoreMilestones) {
    if (!p.unlocked().includes(SCIENCE_MILESTONE.id))
      return fail(copy.buildRules.applyBuildRules.observatoryUnlocksWhenYourUniversities(SCIENCE_MILESTONE.need));
    if (p.countCustom('observatory') >= 1) return fail(copy.buildRules.applyBuildRules.yourCityAlreadyHasObservatory);
  }

  // Grand Central: unlocked by the first rail link to another mayor's city; one per city.
  if (toolId === 'grandcentral' && !opts.ignoreMilestones) {
    if (!p.railLinked) return fail(copy.buildRules.applyBuildRules.grandCentralUnlocksWhenYou(GRAND_CENTRAL.unlock.toLowerCase()));
    if (p.countCustom('grandcentral') >= 1) return fail(copy.buildRules.applyBuildRules.yourCityAlreadyHasGrand);
  }
  // The discoveries' buildings (discover.ts): the tidal plant on the coast, the spaceport one per city. A city that
  // built one before its discovery brought it (a spaceport from Mars's time) has it grandfathered, in its unlocked list.
  const found = discoveryFor(toolId);
  if (found && !opts.ignoreMilestones) {
    const u = discoveryUnlock(toolId)!;
    if (!p.unlocked().includes(found.id) && !p.unlocked().includes(toolId))
      return fail(copy.buildRules.applyBuildRules.unlocksWhenYouDiscoverMoon(tool.name.toLowerCase(), found.world === 'moon'));
    if (u.pop !== undefined && (p.peakPop ?? Infinity) < u.pop) return fail(copy.buildRules.applyBuildRules.alsoNeedsPeople(tool.name.toLowerCase(), u.pop));
    if (toolId === 'spaceport' && p.countCustom('spaceport') >= 1) return fail(copy.buildRules.applyBuildRules.yourCityAlreadyHasSpaceport);
  }
  if (toolId === 'tidal' && !waterNearRect(world, x0, y0, toolW(tool), toolH(tool), 1, true))
    return fail(copy.buildRules.applyBuildRules.tidalPowerPlantMustStand);
  if (toolId === 'seaport' && !touchesWater(world, x0, y0, tool.size)) return fail(copy.buildRules.applyBuildRules.seaportMustTouchWater);
  // Tiles inside a custom building (e.g. Grand Central's track) only change through the building itself.
  if ((toolId === 'road' || toolId === 'rail' || toolId === 'wire' || toolId === 'park') && world.buildings.at(x, y)) {
    return fail(copy.buildRules.applyBuildRules.thatPart((CUSTOM_BUILDINGS[world.buildings.at(x, y)!.kind]?.name ?? 'building').toLowerCase()), 'info');
  }

  switch (toolId) {
    case 'bulldozer':
      return bulldoze(world, p, x, y, rng, opts.max);
    case 'road':
      return layRoad(world, p, x, y);
    case 'bikelane':
      return layBikeLane(world, p, x, y);
    case 'rail':
      return layRail(world, p, x, y);
    case 'wire':
      return layWire(world, p, x, y);
    case 'buried':
      return layBuried(world, p, x, y);
    case 'park':
      return layPark(world, p, x, y, rng, opts.fill ?? false);
    case 'bigpark': {
      const v = opts.variant;
      const kind = BIG_PARKS[v !== undefined && Number.isInteger(v) && v >= 0 && v < BIG_PARKS.length ? v : rng(BIG_PARKS.length - 1)];
      return placeCustom(world, p, kind, tool.cost, x0, y0);
    }
    case 'offshore':
      return placeOffshore(world, p, tool.base!, tool.size, tool.cost, x0, y0);
    case 'university':
    case 'observatory':
      return placeCustom(world, p, tool.custom!, tool.cost, x0, y0);
    case 'grandcentral':
      return placeCustom(world, p, tool.custom!, tool.cost, x0, y0);
    case 'terminal':
      return placeCustom(world, p, terminalKindAt(x0, y0, openWater(world)), tool.cost, x0, y0);
    case 'christmastree':
    case 'moonrockmuseum':
    case 'missioncontrol':
    case 'helibase':
    case 'groundstation':
    case 'asteroidstone':
    case 'roveryard':
    case 'depot':
    case 'tidal':
    case 'fusion':
    case 'spaceport':
    case 'solar':
    case 'windfarm':
      return placeCustom(world, p, tool.custom!, tool.cost, x0, y0);
    default:
      return placeZone(world, p, tool.base!, tool.size, tool.cost, x0, y0);
  }
}

function bulldoze(world: BuildWorld, p: BuildPlayer, x: number, y: number, rng: BuildRng, max?: number): BuildResult {
  const v = world.get(x, y);
  const id = v & LOMASK;
  if (max !== undefined && max < 1) return fail(copy.buildRules.bulldoze.nothingBulldoze, 'info'); // (nothing was there to pay for)
  const inside = world.buildings.at(x, y);
  if (inside && !isCustomTile(v)) {
    // a building's rail row: the track belongs to the building and is kept when the building goes
    return fail(copy.buildRules.bulldoze.trackRunsThroughBuilding(CUSTOM_BUILDINGS[inside.kind]?.name), 'info');
  }
  if (inside?.kind === 'crater' && !IMPACT.craterClears) return fail(copy.buildRules.bulldoze.cantBulldozeThat, 'info');
  if (isBuildingTile(v)) {
    const z = findZoneCenter(world, x, y);
    if (!z) {
      // Orphan zone tile (should not happen): clear just this one.
      if (p.funds < 1) return fail(copy.buildRules.bulldoze.notEnoughFunds);
      world.set(x, y, (RUBBLE + rng(3)) | BULLBIT);
      return { ok: true, cost: 1 };
    }
    const cost = z.w * z.h;
    if (cost > (max ?? Infinity)) return fail(copy.buildRules.bulldoze.cantBulldozeThat, 'info');
    if (p.funds < cost) return fail(copy.buildRules.bulldoze.notEnoughFunds);
    const offshore = isOffshoreTile(world.get(z.cx, z.cy));
    clearFootprint(world, z, () => (offshore ? RIVER : (RUBBLE + rng(3)) | BULLBIT));
    if (offshore)
      for (let i = -1; i <= z.size; i++) {
        fixZone(world, z.cx - 1 + i, z.cy - 2);
        fixZone(world, z.cx - 1 + i, z.cy - 1 + z.size);
      }
    return { ok: true, cost };
  }
  if (isBuried(v)) {
    // a buried power line on bare ground: dug up (one with something on it stays: that goes first)
    if (p.funds < 1) return fail(copy.buildRules.bulldoze.notEnoughFunds);
    world.unbury?.(x, y);
    world.set(x, y, DIRT);
    fixZone(world, x, y);
    return { ok: true, cost: 1 };
  }
  if (isDirt(v)) return fail(copy.buildRules.bulldoze.nothingBulldoze, 'info');
  if (id >= FIRE && id <= LASTFIRE) return fail(copy.buildRules.bulldoze.cantBulldozeFire, 'info');
  if (id === RADTILE) return fail(copy.buildRules.bulldoze.cantBulldozeRadiation, 'info');
  if (isSinkhole(v) && SINKHOLE_FILL_COST !== null && (max ?? 0) >= SINKHOLE_FILL_COST) {
    if (p.funds < SINKHOLE_FILL_COST) return fail(copy.buildRules.bulldoze.notEnoughFunds);
    world.set(x, y, DIRT);
    fixSinkhole(world, x, y);
    return { ok: true, cost: SINKHOLE_FILL_COST };
  }
  if (isWater(v)) {
    // Shoreline edges are bulldozable: landfill. Open water is not.
    if (id >= FIRSTRIVEDGE && id <= LASTRIVEDGE && v & BULLBIT) {
      if (p.funds < 1) return fail(copy.buildRules.bulldoze.notEnoughFunds);
      world.set(x, y, DIRT);
      return { ok: true, cost: 1 };
    }
    return fail(copy.buildRules.bulldoze.cantBulldozeOpenWater, 'info');
  }
  if (isOverWater(v)) {
    // Bridges and underwater lines revert to water: bulldozing them must never create land.
    if (p.funds < 1) return fail(copy.buildRules.bulldoze.notEnoughFunds);
    world.set(x, y, RIVER);
    fixZone(world, x, y);
    return { ok: true, cost: 1 };
  }
  const clearable =
    isRoad(v) || isTrack(v) || isRail(v) || isWire(v) || isTree(v) || isRubble(v) || isHouse(v) || isParkTile(id) || (id >= FLOOD && id <= LASTFLOOD);
  if (!clearable) return fail(copy.buildRules.bulldoze.cantBulldozeThat, 'info');
  if (p.funds < 1) return fail(copy.buildRules.bulldoze.notEnoughFunds);
  world.set(x, y, DIRT);
  fixZone(world, x, y);
  return { ok: true, cost: 1 };
}

function layRoad(world: BuildWorld, p: BuildPlayer, x: number, y: number): BuildResult {
  const v = world.get(x, y);
  const id = v & LOMASK;
  let tile: number;
  let cost: number;
  if (isWater(v)) {
    // Bridge: orientation follows adjacent roads (horizontal by default).
    tile = (orientation(world, x, y, roadLike) === 'h' ? HBRIDGE : VBRIDGE) | BULLBIT;
    cost = BRIDGE_COST;
  } else if (isPlainWire(id)) {
    if (id === LHPOWER) tile = VROADPOWER | CONDBIT | BLBNBIT; // vertical road over horizontal wire
    else if (id === LVPOWER) tile = HROADPOWER | CONDBIT | BLBNBIT;
    else return fail(copy.buildRules.layRoad.roadsCrossStraightPowerLines);
    cost = TOOLS.road.cost;
  } else if (isPlainRail(id)) {
    if (id === LHRAIL) tile = HRAILROAD | BLBNBIT; // horizontal rail, vertical road
    else if (id === LVRAIL) tile = VRAILROAD | BLBNBIT;
    else return fail(copy.buildRules.layRoad.roadsCrossStraightRail);
    cost = TOOLS.road.cost;
  } else if (isRoad(v) || id === HRAILROAD || id === VRAILROAD) {
    return already(copy.buildRules.layRoad.alreadyRoad);
  } else {
    const extra = isTrack(v) ? 0 : clearCost(v);
    if (extra < 0) return fail(copy.buildRules.layRoad.cantBuildRoadHere);
    tile = ROADS | BLBNBIT;
    cost = TOOLS.road.cost + extra;
  }
  if (p.funds < cost) return fail(copy.buildRules.layRoad.notEnoughFunds);
  world.set(x, y, tile);
  fixZone(world, x, y);
  return { ok: true, cost };
}

/** A farm's dirt track. */
function layTrack(world: BuildWorld, p: BuildPlayer, x: number, y: number): BuildResult {
  const v = world.get(x, y);
  if (roadLike(v) || isTrack(v)) return already(copy.buildRules.layRoad.alreadyRoad);
  const extra = clearCost(v);
  if (extra < 0) return fail(copy.farm.cant.notHere, 'info');
  const cost = TOOLS.track.cost + extra;
  if (p.funds < cost) return fail(copy.buildRules.layRoad.notEnoughFunds);
  world.set(x, y, TRACKBASE | BULLBIT);
  fixZone(world, x, y);
  return { ok: true, cost };
}

/** Bike lanes: paint them on a road (any shape, a road/power line crossing too, at its traffic level), or lay a road
 *  with them on open land (the road's cost on top). Not on bridges. Across straight rail the road crosses it like any
 *  road (Micropolis' level crossing; the lanes carry on either side), and a crossing already there is passed over. */
function layBikeLane(world: BuildWorld, p: BuildPlayer, x: number, y: number): BuildResult {
  const set: RoadSet = p.bikeSet ?? 1;
  const v = world.get(x, y);
  if (isBikeRoad(v)) return already(copy.buildRules.layBikeLane.thisRoadAlreadyHasBike);
  let extra = 0;
  if (!isRoad(v)) {
    if (isWater(v)) return fail(copy.buildRules.layBikeLane.bikeLanesCantGoOn, 'info');
    const id = v & LOMASK;
    if (id === HRAILROAD || id === VRAILROAD) return { ok: true, cost: 0 }; // a level crossing: nothing to paint
    if (isRail(v)) return layRoad(world, p, x, y); // straight rail: a level crossing, at a road's price
    // open land (or a power line): a road first, at the road's price
    if (p.funds < TOOLS.road.cost + TOOLS.bikelane.cost) return fail(copy.buildRules.layBikeLane.notEnoughFunds);
    const r = layRoad(world, p, x, y);
    if (!r.ok) return r;
    extra = r.cost;
  }
  const now = world.get(x, y);
  const piece = pieceOf(now);
  if (piece < PIECE_ROADS || piece > PIECE_VROADPOWER) return fail(copy.buildRules.layBikeLane.bikeLanesCantGoOn, 'info');
  if (p.funds < extra + TOOLS.bikelane.cost) return fail(copy.buildRules.layBikeLane.notEnoughFunds);
  // the same piece at the same traffic level and animation frame, in the bike-lane road set; flags kept
  world.set(x, y, inRoadSet(plainRoadId(now & LOMASK), set) | (now & ~LOMASK));
  return { ok: true, cost: extra + TOOLS.bikelane.cost };
}

function layRail(world: BuildWorld, p: BuildPlayer, x: number, y: number): BuildResult {
  const v = world.get(x, y);
  const id = v & LOMASK;
  let tile: number;
  let cost: number;
  if (isWater(v)) {
    tile = (orientation(world, x, y, railLike) === 'h' ? HRAIL : VRAIL) | BULLBIT;
    cost = UNDERWATER_RAIL_COST;
  } else if (isPlainRoadPiece(pieceOf(v))) {
    const piece = pieceOf(v); // traffic variants cross like the plain road
    if (piece === PIECE_ROADS) tile = VRAILROAD | BLBNBIT; // vertical rail over horizontal road
    else if (piece === PIECE_ROADS2) tile = HRAILROAD | BLBNBIT;
    else return fail(copy.buildRules.layRail.railCrossesStraightRoads);
    cost = TOOLS.rail.cost;
  } else if (isPlainWire(id)) {
    if (id === LHPOWER) tile = RAILVPOWERH | CONDBIT | BLBNBIT;
    else if (id === LVPOWER) tile = RAILHPOWERV | CONDBIT | BLBNBIT;
    else return fail(copy.buildRules.layRail.railCrossesStraightPowerLines);
    cost = TOOLS.rail.cost;
  } else if (isRail(v)) {
    return already(copy.buildRules.layRail.alreadyRail);
  } else {
    const extra = clearCost(v);
    if (extra < 0) return fail(copy.buildRules.layRail.cantBuildRailHere);
    tile = LHRAIL | BLBNBIT;
    cost = TOOLS.rail.cost + extra;
  }
  if (p.funds < cost) return fail(copy.buildRules.layRail.notEnoughFunds);
  world.set(x, y, tile);
  fixZone(world, x, y);
  return { ok: true, cost };
}

/** Pipe on (x, y) of a Mars base: on open ground, or straight over a power line or track. */
function layPipe(world: BuildWorld, x: number, y: number): BuildResult {
  const v = world.get(x, y);
  if (isPipe(v)) return already(copy.buildRules.layPipe.alreadyPipe);
  if (world.buildings.at(x, y) || !(isDirt(v) || isWire(v) || isRail(v))) return fail(copy.buildRules.layPipe.cantLayHere, 'info');
  const over = PIPE_OVER.get(v & LOMASK);
  if (!isDirt(v) && over === undefined) return fail(copy.buildRules.layPipe.crossesStraight, 'info');
  world.set(x, y, over === undefined ? PIPEBASE | BULLBIT : over | (v & ~LOMASK));
  fixZone(world, x, y);
  return { ok: true, cost: 0 };
}
/** A power line or track over the pipe on (x, y), straight at a right angle. */
function overPipe(world: BuildWorld, x: number, y: number, what: 'wire' | 'rail'): BuildResult {
  const way = pipeAxis(world.get(x, y) & LOMASK);
  if (!way) return fail(copy.buildRules.layPipe.straightPipe, 'info');
  world.set(x, y, what === 'wire' ? (way === 'h' ? PIPEHPOWERV : PIPEVPOWERH) | CONDBIT | BULLBIT : (way === 'h' ? PIPEHRAILV : PIPEVRAILH) | BULLBIT);
  fixZone(world, x, y);
  return { ok: true, cost: 0 };
}
/** The pipes and track round a building that was placed or went: they go into it, or no longer. */
function fixLines(world: BuildWorld, x0: number, y0: number, w: number, h: number): void {
  const fix = (x: number, y: number): void => {
    if (inWorld(x, y, world.W, world.H) && (isPlainPipe(world.get(x, y) & LOMASK) || isPlainRail(world.get(x, y) & LOMASK))) fixTile(world, x, y);
  };
  for (let x = x0; x < x0 + w; x++) for (const y of [y0 - 1, y0 + h]) fix(x, y);
  for (let y = y0; y < y0 + h; y++) for (const x of [x0 - 1, x0 + w]) fix(x, y);
}

function layWire(world: BuildWorld, p: BuildPlayer, x: number, y: number): BuildResult {
  const v = world.get(x, y);
  const id = v & LOMASK;
  let tile: number;
  let cost: number;
  if (isWater(v)) {
    // Micropolis' names are misleading here: tile 208 (HPOWER) draws the cable north-south and 209 (VPOWER)
    // east-west, so a horizontal run uses VPOWER.
    tile = (orientation(world, x, y, wireLike) === 'h' ? VPOWER : HPOWER) | CONDBIT | BULLBIT;
    cost = UNDERWATER_WIRE_COST;
  } else if (isPlainRoadPiece(pieceOf(v))) {
    const piece = pieceOf(v),
      set = roadSetOf(id) as RoadSet; // a road with bike lanes keeps them
    if (piece === PIECE_ROADS) tile = trafficTile(PIECE_HROADPOWER, 0, 0, set) | CONDBIT | BLBNBIT;
    else if (piece === PIECE_ROADS2) tile = trafficTile(PIECE_VROADPOWER, 0, 0, set) | CONDBIT | BLBNBIT;
    else return fail(copy.buildRules.layWire.powerLinesCrossStraightRoads);
    cost = TOOLS.wire.cost;
  } else if (isPlainRail(id)) {
    if (id === LHRAIL) tile = RAILHPOWERV | CONDBIT | BLBNBIT;
    else if (id === LVRAIL) tile = RAILVPOWERH | CONDBIT | BLBNBIT;
    else return fail(copy.buildRules.layWire.powerLinesCrossStraightRail);
    cost = TOOLS.wire.cost;
  } else if (wireLike(v)) {
    return already(copy.buildRules.layWire.alreadyPowerLine);
  } else {
    const extra = clearCost(v);
    // (a zone or building carries power across itself: a drag from one over a road to the next joins them)
    if (extra < 0 && v & CONDBIT) return already(copy.buildRules.layWire.cantBuildPowerLineHere);
    if (extra < 0) return fail(copy.buildRules.layWire.cantBuildPowerLineHere);
    tile = LHPOWER | CONDBIT | BLBNBIT;
    cost = TOOLS.wire.cost + extra;
  }
  if (p.funds < cost) return fail(copy.buildRules.layWire.notEnoughFunds);
  world.set(x, y, tile);
  fixZone(world, x, y);
  return { ok: true, cost };
}

/** A buried power line: on bare ground only (not on trees or rubble, not across anything); after, anything can be
 *  built on it, and it carries power under that (BURIEDBIT, kept by the server's World.set). */
function layBuried(world: BuildWorld, p: BuildPlayer, x: number, y: number): BuildResult {
  const v = world.get(x, y);
  if (isBuried(v) || world.buriedAt?.(x, y)) return already(copy.buildRules.layBuried.alreadyBuried);
  if ((v & LOMASK) !== DIRT || world.buildings.at(x, y)) return fail(copy.buildRules.layBuried.onlyOnBareGround, 'info');
  const cost = TOOLS.buried.cost;
  if (p.funds < cost) return fail(copy.buildRules.layBuried.notEnoughFunds);
  world.set(x, y, BURIEDBASE | CONDBIT | BULLBIT);
  fixZone(world, x, y);
  return { ok: true, cost };
}

/** A park tile: on its own any park, all as likely (PARK_SINGLE); in a dragged box (`fill`) mostly plain lawn and never
 *  Micropolis' fountain, which only suits a park on its own (PARK_FILL_WEIGHTS). */
function layPark(world: BuildWorld, p: BuildPlayer, x: number, y: number, rng: BuildRng, fill: boolean): BuildResult {
  const v = world.get(x, y);
  if (!isDirt(v) && !isRubble(v)) return fail(copy.buildRules.layPark.parksNeedClearLand);
  const cost = TOOLS.park.cost;
  if (p.funds < cost) return fail(copy.buildRules.layPark.notEnoughFunds);
  let kind = PARK_SINGLE[rng(PARK_SINGLE.length - 1)];
  if (fill) {
    let r = rng(PARK_FILL_TOTAL - 1);
    for (const [k, w] of PARK_FILL_WEIGHTS) {
      if (r < w) {
        kind = k;
        break;
      }
      r -= w;
    }
  }
  const tile = kind === FOUNTAIN ? FOUNTAIN | BLBNBIT | ANIMBIT : kind | BLBNBIT;
  world.set(x, y, tile);
  return { ok: true, cost };
}

/**
 * Zones (3x3) and buildings (4x4, 6x6): footprint must be dirt/tree/rubble or overland power line;
 * those are auto-bulldozed at AUTO_BULLDOZE_COST each. Zone tiles conduct, so a line running through
 * the footprint keeps carrying power across the zone.
 */
function placeZone(world: BuildWorld, p: BuildPlayer, base: number, size: number, baseCost: number, x0: number, y0: number): BuildResult {
  let cost = baseCost;
  let clearedWire = false;
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      const v = world.get(x0 + dx, y0 + dy);
      if (isPlainWire(v & LOMASK)) {
        cost += AUTO_BULLDOZE_COST;
        clearedWire = true;
        continue;
      }
      const extra = clearCost(v);
      if (extra < 0) return fail(isWater(v) ? copy.buildRules.placeZone.cantBuildOnWater : copy.buildRules.placeZone.areaMustBeClear);
      cost += extra;
    }
  }
  if (p.funds < cost) return fail(copy.buildRules.placeZone.notEnoughFunds);
  let t = base;
  for (let dy = 0; dy < size; dy++) {
    for (let dx = 0; dx < size; dx++) {
      let v = t | BNCNBIT;
      if (dx === 1 && dy === 1) v |= ZONEBIT | BULLBIT;
      world.set(x0 + dx, y0 + dy, v);
      t++;
    }
  }
  if (clearedWire) {
    // power lines that ran into the footprint now end at the zone: re-table the pieces around it
    for (let i = -1; i <= size; i++) {
      fixTile(world, x0 + i, y0 - 1);
      fixTile(world, x0 + i, y0 + size);
      fixTile(world, x0 - 1, y0 + i);
      fixTile(world, x0 + size, y0 + i);
    }
  }
  return { ok: true, cost };
}

/**
 * Custom-layer building (any w x h): footprint must be clear like a zone; tiles are CUSTOMFILL, the hot-spot
 * tile at (1,1) is CUSTOMCENTRE with ZONEBIT, all burnable and conductive; the registry records the kind.
 */
function placeCustom(world: BuildWorld, p: BuildPlayer, kind: string, baseCost: number, x0: number, y0: number): BuildResult {
  const def = CUSTOM_BUILDINGS[kind];
  let cost = baseCost;
  for (let dy = 0; dy < def.h; dy++)
    for (let dx = 0; dx < def.w; dx++) {
      const v = world.get(x0 + dx, y0 + dy);
      if (dy === def.railRow) {
        // the rail row: clear land, or an existing straight east-west line that the station is built over
        if ((v & LOMASK) === LHRAIL) continue;
        if (isRail(v)) return fail(copy.buildRules.placeCustom.needsStraightEastWestStretch(def.name));
      }
      if (isPlainWire(v & LOMASK)) {
        cost += AUTO_BULLDOZE_COST;
        continue;
      }
      const extra = clearCost(v);
      if (extra < 0) return fail(isWater(v) ? copy.buildRules.placeCustom.cantBuildOnWater : copy.buildRules.placeCustom.areaMustBeClear);
      cost += extra;
    }
  if (p.funds < cost) return fail(copy.buildRules.placeCustom.notEnoughFunds);
  for (let dy = 0; dy < def.h; dy++)
    for (let dx = 0; dx < def.w; dx++) {
      if (dy === def.railRow) {
        const old = world.get(x0 + dx, y0 + dy);
        if ((old & LOMASK) !== LHRAIL) world.set(x0 + dx, y0 + dy, LHRAIL | BLBNBIT);
        continue;
      }
      world.set(x0 + dx, y0 + dy, dx === 1 && dy === 1 ? CUSTOMCENTRE | BNCNBIT | ZONEBIT | BULLBIT : CUSTOMFILL | BNCNBIT);
    }
  world.buildings.add(kind, x0, y0);
  // join the station's track to rail built up to either end (and any line running into it)
  fixStationTrack(world, { kind, x: x0, y: y0 });
  return { ok: true, cost };
}

/**
 * Offshore wind farm: every footprint tile must be water (open sea or shoreline). The tiles conduct power
 * (connect with an underwater power line) but don't burn, and removing the farm leaves water.
 */
function placeOffshore(world: BuildWorld, p: BuildPlayer, base: number, size: number, cost: number, x0: number, y0: number): BuildResult {
  for (let dy = 0; dy < size; dy++)
    for (let dx = 0; dx < size; dx++) {
      if (!isWater(world.get(x0 + dx, y0 + dy))) return fail(copy.buildRules.placeOffshore.offshoreWindFarmMustBe);
      if (world.frozen(x0 + dx, y0 + dy)) return fail(copy.buildRules.placeOffshore.offshoreWindFarmNeedsOpen);
    }
  if (p.funds < cost) return fail(copy.buildRules.placeOffshore.notEnoughFunds);
  let t = base;
  for (let dy = 0; dy < size; dy++)
    for (let dx = 0; dx < size; dx++) {
      let v = t++ | CONDBIT | BULLBIT;
      if (dx === 1 && dy === 1) v |= ZONEBIT;
      world.set(x0 + dx, y0 + dy, v);
    }
  return { ok: true, cost };
}

/** Tiles from the footprint edge within which a seaport must find water to work (server/src/sim.ts). A new one must touch it: touchesWater. */
export const SEAPORT_WATER_RANGE = 6;

/** Any open (unfrozen) water tile within `range` tiles (Chebyshev) of the size x size footprint whose top-left is (x0,y0)? */
export function waterNear(world: Pick<BuildWorld, 'get' | 'frozen' | 'W' | 'H'>, x0: number, y0: number, size: number, range: number): boolean {
  return waterNearRect(world, x0, y0, size, size, range);
}

/** Is there open water (not ice) at a tile? */
export const openWater =
  (world: Pick<BuildWorld, 'get' | 'frozen' | 'W' | 'H'>) =>
  (x: number, y: number): boolean =>
    x >= 0 && y >= 0 && x < world.W && y < world.H && isWater(world.get(x, y)) && !world.frozen(x, y);

/** Open water right against a side of the size x size footprint at (x0, y0), a corner not counting: where a seaport may
 *  be built. (Those from before Dec 21 2026 stand up to SEAPORT_WATER_RANGE tiles inland, and work on.) */
export function touchesWater(world: Pick<BuildWorld, 'get' | 'frozen' | 'W' | 'H'>, x0: number, y0: number, size: number): boolean {
  const open = openWater(world);
  for (let i = 0; i < size; i++) if (open(x0 + i, y0 - 1) || open(x0 + i, y0 + size) || open(x0 - 1, y0 + i) || open(x0 + size, y0 + i)) return true;
  return false;
}
/** Open water within `range` tiles of a w x h footprint at (x0, y0); `iceToo`: frozen water counts as well (the tide
 *  runs under the ice). */
export function waterNearRect(
  world: Pick<BuildWorld, 'get' | 'frozen' | 'W' | 'H'>,
  x0: number,
  y0: number,
  w: number,
  h: number,
  range: number,
  iceToo = false,
): boolean {
  for (let y = y0 - range; y < y0 + h + range; y++) {
    if (y < 0 || y >= world.H) continue;
    for (let x = x0 - range; x < x0 + w + range; x++) {
      if (x >= 0 && x < world.W && isWater(world.get(x, y)) && (iceToo || !world.frozen(x, y))) return true;
    }
  }
  return false;
}
