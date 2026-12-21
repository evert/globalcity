// A mayor's rover levels' own page (roveronline.ts): what it kept in the browser (roverlocal.ts) and what the server
// keeps of the mayor (server/src/roveryard.ts) put together, the best of each score winning. The server only takes
// what it has run itself, so the page sends it the programs behind the bests it hasn't; what the server has the page
// takes in.
import { LEVELS, YARD_KEYS, levelById, programIndex, type RoverProgram, type YardBest, type YardKey } from '@globalcity/shared';
import type { LocalKept } from './roverlocal.ts';

type Solved = Pick<LocalKept, 'solved' | 'runs'>;

/** The solutions to send the server, in the levels' order (a level opens once the one before is solved): of each level
 *  solved here, the programs behind the scores better than the server's (all of one it hasn't), each once. */
export function solvesToSend(kept: Solved, server: Record<number, YardBest>): { level: number; program: string }[] {
  const out: { level: number; program: string }[] = [];
  for (const { id } of LEVELS) {
    const mine = kept.solved[id];
    if (!mine) continue;
    const theirs = server[id];
    const programs = new Set<string>();
    for (const k of YARD_KEYS) if (!theirs || mine[k] < theirs[k]) programs.add(kept.runs?.[id]?.[k] ?? mine.program);
    for (const program of programs) out.push({ level: id, program });
  }
  return out;
}

/** What is kept here once the server's yard is heard: each level's best scores, the lower of both; the programs behind
 *  the server's better ones aren't known here (it never sends them back but the latest), so those go. */
export function mergeSolved(kept: Solved, server: Record<number, YardBest>): Required<Solved> {
  const solved = { ...kept.solved },
    runs = { ...kept.runs };
  for (const [k, theirs] of Object.entries(server)) {
    const id = Number(k);
    if (!levelById(id)) continue;
    const mine = solved[id];
    if (!mine) {
      solved[id] = { ...theirs };
      delete runs[id];
      continue;
    }
    const best: YardBest = { ...mine },
      run: Partial<Record<YardKey, string>> = { ...runs[id] };
    for (const key of YARD_KEYS)
      if (theirs[key] < mine[key]) {
        best[key] = theirs[key];
        delete run[key];
      }
    const at = Math.min(mine.at ?? Infinity, theirs.at ?? Infinity);
    if (at < Infinity) best.at = at;
    solved[id] = best;
    runs[id] = run;
  }
  return { solved, runs };
}

/** The stored programs to send the server: those it hasn't by their name, and those changed here since. */
export function programsToSend(mine: readonly RoverProgram[], server: readonly RoverProgram[]): RoverProgram[] {
  return mine.filter((p) => {
    const i = programIndex(server, p.name);
    return i < 0 || (server[i].text !== p.text && p.at > server[i].at);
  });
}
