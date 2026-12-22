// The test yard's sandbox and the mayor's stored programs (docs/mars-rover.md). The sandbox: a map of a fixed size the
// mayor lays rocks and sand on and puts the rover on, to run programs with what their Mars rover can (its kit and
// memory, marsrover.ts): no goal, no score. One map a mayor. Stored programs: named, MAX_PROGRAMS at most, each as
// programText writes it; loaded in the sandbox, the levels and the Mars rover's panel. Both kept on the server with the
// mayor (server/src/roveryard.ts), which checks them here.
import { copy } from './copy/index.ts';
import { ROVER_CAP } from './marsrover.ts';
import { blank, tileAt, type Level, type YardTest } from './roveryard.ts';
import { MAX_TEXT, parse, programText, type Dir } from './rovervm.ts';

// --- the sandbox ---------------------------------------------------------------------------------------------------------

export const SANDBOX_W = 24,
  SANDBOX_H = 16;
/** What a tile of the sandbox is, as its map keeps it: clear ground, a rock, sand. */
export const SANDBOX_TILES = { clear: '.', rock: 'r', sand: 's' } as const;
export type SandboxTile = (typeof SANDBOX_TILES)[keyof typeof SANDBOX_TILES];
/** A sandbox map: its tiles, a character each (SANDBOX_TILES), row by row; where the rover starts, and its way. */
export interface SandboxMap {
  tiles: string;
  x: number;
  y: number;
  dir: Dir;
}
/** (its ice: the same under every map) */
const SANDBOX_SEED = 900;
/** Where on the Mars crop (client/src/rovercrop.ts) the sandbox's ground lies. */
const SANDBOX_X0 = 16,
  SANDBOX_Y0 = 12;

export const emptySandbox = (): SandboxMap => ({ tiles: SANDBOX_TILES.clear.repeat(SANDBOX_W * SANDBOX_H), x: 2, y: 7, dir: 1 });
const isInt = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v);
/** `v` as a sandbox map, if it is one: every tile known, the rover on the map, on clear ground. */
export function sandboxMap(v: unknown): SandboxMap | null {
  if (!v || typeof v !== 'object') return null;
  const m = v as Record<string, unknown>;
  if (typeof m.tiles !== 'string' || m.tiles.length !== SANDBOX_W * SANDBOX_H || !/^[.rs]*$/.test(m.tiles)) return null;
  if (!isInt(m.x) || !isInt(m.y) || !isInt(m.dir) || m.x < 0 || m.y < 0 || m.x >= SANDBOX_W || m.y >= SANDBOX_H || m.dir < 0 || m.dir > 3) return null;
  if (m.tiles[m.y * SANDBOX_W + m.x] !== SANDBOX_TILES.clear) return null;
  return { tiles: m.tiles, x: m.x, y: m.y, dir: m.dir as Dir };
}
/** The sandbox as a level is shown and run (roveryard.ts yardStep): its own goal, none. */
export const SANDBOX: Level = {
  id: 0,
  n: 0,
  label: '',
  name: copy.roverYard.panel.sandbox,
  text: '',
  tip: '',
  goal: 'free',
  adds: [],
  reads: [],
  max: 0,
  x0: SANDBOX_X0,
  y0: SANDBOX_Y0,
  tests: [],
};
/** A sandbox map as a test to run on: the rover's full battery, no sun (a Wait does nothing). */
export function sandboxTest(m: SandboxMap): YardTest {
  const t = blank(SANDBOX_W, SANDBOX_H, { x: m.x, y: m.y, dir: m.dir }, SANDBOX_SEED, ROVER_CAP);
  for (let i = 0; i < m.tiles.length; i++) {
    if (m.tiles[i] === SANDBOX_TILES.rock) t.rocks.add(i);
    else if (m.tiles[i] === SANDBOX_TILES.sand) t.sand.add(i);
  }
  return t;
}
/** Tile (x, y) of map m made `tile` (the rover's own stays clear): the map changed, or m itself if nothing did. */
export function paintSandbox(m: SandboxMap, x: number, y: number, tile: SandboxTile): SandboxMap {
  if (x < 0 || y < 0 || x >= SANDBOX_W || y >= SANDBOX_H || (x === m.x && y === m.y)) return m;
  const i = tileAt({ w: SANDBOX_W }, x, y);
  if (m.tiles[i] === tile) return m;
  return { ...m, tiles: m.tiles.slice(0, i) + tile + m.tiles.slice(i + 1) };
}
/** The rover put on (x, y), what was there cleared; put where it stands, it turns right. */
export function placeRover(m: SandboxMap, x: number, y: number): SandboxMap {
  if (x < 0 || y < 0 || x >= SANDBOX_W || y >= SANDBOX_H) return m;
  if (x === m.x && y === m.y) return { ...m, dir: ((m.dir + 1) % 4) as Dir };
  const i = tileAt({ w: SANDBOX_W }, x, y);
  return { tiles: m.tiles.slice(0, i) + SANDBOX_TILES.clear + m.tiles.slice(i + 1), x, y, dir: m.dir };
}

// --- stored programs -----------------------------------------------------------------------------------------------------

/** The most programs a mayor keeps. */
export const MAX_PROGRAMS = 50;
/** A program's name: an identifier, a letter or _ first, up to 32 (no spaces: names may be used in programs later). */
export const PROGRAM_NAME = /^[A-Za-z_][A-Za-z0-9_]{0,31}$/;
export const programNameOk = (s: unknown): s is string => typeof s === 'string' && PROGRAM_NAME.test(s);
/** A stored program: its name, its text (programText's), when it was last saved (ms). */
export interface RoverProgram {
  name: string;
  text: string;
  at: number;
}
/** Why a change to the stored programs was refused: a name that isn't one, a program that doesn't read (or is too
 *  long), no room for another, a name another has, none by that name. */
export type ProgramWhy = 'name' | 'program' | 'full' | 'taken' | 'missing';
/** Names are told apart case aside ("findIce" and "FindIce" are one). */
const same = (a: string, b: string): boolean => a.toLowerCase() === b.toLowerCase();
/** The one named `name` in `list` (case aside), -1: none. */
export const programIndex = (list: readonly RoverProgram[], name: string): number => list.findIndex((p) => same(p.name, name));

/** `list` with `text` kept as `name`: a new one, or the one by that name over (named as now written). The text is
 *  kept as it reads back (any instruction: what may run is the kit's where it is loaded). */
export function saveProgram(list: readonly RoverProgram[], name: string, text: string, now: number): RoverProgram[] | ProgramWhy {
  if (!programNameOk(name)) return 'name';
  if (typeof text !== 'string' || text.length > MAX_TEXT) return 'program';
  const r = parse(text);
  if (r.error >= 0) return 'program';
  const kept: RoverProgram = { name, text: programText(r.program), at: now };
  const i = programIndex(list, name);
  if (i >= 0) return list.map((p, k) => (k === i ? kept : p));
  if (list.length >= MAX_PROGRAMS) return 'full';
  return [...list, kept];
}
/** `list` with the one named `name` named `to`. */
export function renameProgram(list: readonly RoverProgram[], name: string, to: string): RoverProgram[] | ProgramWhy {
  if (!programNameOk(to)) return 'name';
  const i = programIndex(list, name);
  if (i < 0) return 'missing';
  const j = programIndex(list, to);
  if (j >= 0 && j !== i) return 'taken';
  return list.map((p, k) => (k === i ? { ...p, name: to } : p));
}
/** `list` without the one named `name`. */
export function deleteProgram(list: readonly RoverProgram[], name: string): RoverProgram[] | ProgramWhy {
  const i = programIndex(list, name);
  return i < 0 ? 'missing' : list.filter((_, k) => k !== i);
}
