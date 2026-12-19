// The rover test yard on the server (docs/mars-rover.md): the levels each mayor has solved, kept with the mayor (a
// fresh start keeps them: what they learnt), from which their Mars rover's firmware is worked out. A solution counts
// only once it has run here on every test of its level (shared/src/roveryard.ts checkSolution), so unlocks can't be
// faked. At most one entry a level (and its kept solves, keepSolve: four programs), each program at most MAX_LINES
// lines: it can't grow.
import { better, checkSolution, keepSolve, kitOf, parse, programText, type YardInfo } from '@globalcity/shared';
import type { PlayerRecord } from './players.ts';

/** What the mayor's page is sent of their yard. */
export const yardOf = (p: PlayerRecord): YardInfo => ({ solved: p.roverYard ?? {} });

/** A solution of level `level` sent by p's page: kept (with its scores) if it solves it, and true; else false. */
export function solveLevel(p: PlayerRecord, level: number, text: string, now = Date.now()): boolean {
  const solved = p.roverYard ?? {};
  const s = checkSolution(level, text, (id) => Object.hasOwn(solved, id));
  if (!s) return false;
  // (kept as it reads back: one instruction a line)
  const program = programText(parse(text, kitOf(level)).program);
  p.roverYard = { ...solved, [level]: better(solved[level], s, program, now) };
  // (and, for leaderboards later, the programs behind the first and the best scores)
  const runs = p.roverYardSolves ?? {};
  p.roverYardSolves = { ...runs, [level]: keepSolve(runs[level], { program, size: s.size, cycles: s.cycles, power: s.power, at: now }) };
  return true;
}
