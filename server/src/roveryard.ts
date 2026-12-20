// The rover test yard on the server (docs/mars-rover.md): the levels each mayor has solved, kept with the mayor (a
// fresh start keeps them: what they learnt), from which their Mars rover's firmware is worked out. A solution counts
// only once it has run here on every test of its level (shared/src/roveryard.ts checkSolution), so unlocks can't be
// faked. At most one entry a level (and its kept solves, keepSolve: four programs), each program at most MAX_LINES
// lines: it can't grow. Each level has a leaderboard (boardOf), for the mayors who have solved it. And the mayor's
// sandbox map and stored programs (shared roversandbox.ts), checked there: one map of a fixed size, MAX_PROGRAMS
// programs of at most MAX_TEXT each.
import {
  deleteProgram,
  renameProgram,
  sandboxMap,
  saveProgram,
  type ProgramWhy,
  type RoverProgram,
  BOARD_TOP,
  YARD_KEYS,
  better,
  checkSolution,
  keepSolve,
  kitOf,
  levelById,
  parse,
  programText,
  type YardBoard,
  type YardBoardRow,
  type YardInfo,
  type YardKey,
} from '@globalcity/shared';
import type { PlayerRecord } from './players.ts';

/** What the mayor's page is sent of their yard. */
export const yardOf = (p: PlayerRecord): YardInfo => ({ solved: p.roverYard ?? {}, ...(p.roverSandbox ? { sandbox: p.roverSandbox } : {}) });

/** Keeps the sandbox map p's page sent, if it is one; true if it did. */
export function keepSandbox(p: PlayerRecord, map: unknown): boolean {
  const m = sandboxMap(map);
  if (m) p.roverSandbox = m;
  return !!m;
}
/** p's stored programs. */
export const programsOf = (p: PlayerRecord): RoverProgram[] => p.roverPrograms ?? [];
/** A change to p's stored programs: done (null), or why not. */
export function changePrograms(
  p: PlayerRecord,
  msg:
    | { t: 'roverProgramSave'; name: string; program: string }
    | { t: 'roverProgramRename'; name: string; to: string }
    | { t: 'roverProgramDelete'; name: string },
  now = Date.now(),
): ProgramWhy | null {
  const list = programsOf(p);
  const r =
    msg.t === 'roverProgramSave'
      ? saveProgram(list, msg.name, msg.program, now)
      : msg.t === 'roverProgramRename'
        ? renameProgram(list, msg.name, msg.to)
        : deleteProgram(list, msg.name);
  if (typeof r === 'string') return r;
  p.roverPrograms = r;
  return null;
}

/** A solution of level `level` sent by p's page: kept (with its scores) if it solves it, and true; else false. */
export function solveLevel(p: PlayerRecord, level: number, text: string, now = Date.now()): boolean {
  const solved = p.roverYard ?? {};
  const s = checkSolution(level, text, (id) => Object.hasOwn(solved, id));
  if (!s) return false;
  // (kept as it reads back: one instruction a line)
  const program = programText(parse(text, kitOf(level)).program);
  p.roverYard = { ...solved, [level]: better(solved[level], s, program, now) };
  // (and, for the leaderboards, the programs behind the first and the best scores)
  const runs = p.roverYardSolves ?? {};
  p.roverYardSolves = { ...runs, [level]: keepSolve(runs[level], { program, size: s.size, cycles: s.cycles, power: s.power, at: now }) };
  return true;
}

// --- the leaderboards --------------------------------------------------------------------------------------------------
// Worked out on asking, over every mayor: a few hundred records at most, a page asks a few times a minute (a token
// bucket per socket), so nothing is cached. Scores and names only: other mayors' programs never leave the server.

/** p's best of score k on level `level` and when (null: not solved). From the solves kept (roverYardSolves), or, for a
 *  best from before they were kept, roverYard's with the level's first solve. */
function bestOf(p: PlayerRecord, level: number, k: YardKey): { value: number; at?: number } | null {
  const b = p.roverYard?.[level];
  if (!b) return null;
  const s = p.roverYardSolves?.[level]?.[k];
  return s && s[k] <= b[k] ? { value: s[k], at: s.at } : { value: b[k], ...(b.at !== undefined ? { at: b.at } : {}) };
}
interface Mark {
  p: PlayerRecord;
  value: number;
  at?: number;
}
/** a ahead of b: the lower score; of equals the earlier (a time not known: the earliest), then by id */
const ahead = (a: Mark, b: Mark): number => a.value - b.value || (a.at ?? 0) - (b.at ?? 0) || a.p.id.localeCompare(b.p.id);
/** Everyone on the level's board for score k (monuments left out), in no order. */
function marks(players: Iterable<PlayerRecord>, level: number, k: YardKey): Mark[] {
  const out: Mark[] = [];
  for (const p of players) {
    if (p.monument) continue;
    const b = bestOf(p, level, k);
    if (b) out.push({ p, ...b });
  }
  return out;
}
const rowOf = (m: Mark, rank: number, me: PlayerRecord): YardBoardRow => ({
  rank,
  name: m.p.name,
  city: m.p.cityName,
  color: m.p.color,
  value: m.value,
  ...(m.at !== undefined ? { at: m.at } : {}),
  ...(m.p.id === me.id ? { me: true } : {}),
});

/** Level `level`'s leaderboard as `me` sees it: by each score the top BOARD_TOP and me. Null till me has solved it. */
export function boardOf(players: Iterable<PlayerRecord>, me: PlayerRecord, level: number): YardBoard | null {
  if (!levelById(level) || !me.roverYard?.[level] || me.monument) return null;
  const all = [...players];
  const scores = {} as YardBoard['scores'];
  for (const k of YARD_KEYS) {
    const ms = marks(all, level, k).sort(ahead);
    const i = ms.findIndex((m) => m.p.id === me.id);
    scores[k] = { top: ms.slice(0, BOARD_TOP).map((m, j) => rowOf(m, j + 1, me)), me: rowOf(ms[i], i + 1, me) };
  }
  return { level, scores };
}

/** me's best rank (of the three scores) on each level they have solved that is still there. */
export function ranksOf(players: Iterable<PlayerRecord>, me: PlayerRecord): Record<number, number> {
  const all = [...players],
    out: Record<number, number> = {};
  if (me.monument) return out;
  for (const id of Object.keys(me.roverYard ?? {}).map(Number)) {
    if (!levelById(id)) continue;
    let best = Infinity;
    for (const k of YARD_KEYS) {
      const ms = marks(all, id, k),
        mine = ms.find((m) => m.p.id === me.id);
      if (mine) best = Math.min(best, 1 + ms.filter((m) => m !== mine && ahead(m, mine) < 0).length);
    }
    if (best < Infinity) out[id] = best;
  }
  return out;
}
