// What the rover test yard (roveryard.ts) and its stored programs (roverprograms.ts) need of where they run: the levels
// solved, the sandbox's map, the stored programs and, where there are any, the leaderboards. In the game they are the
// city's, kept on the server (gameYard); on the rover levels' own page (/rover, rover.ts) the browser's
// (roverlocal.ts), with no leaderboards.
import type { RoverProgram, SandboxMap, YardBoard, YardInfo } from '@globalcity/shared';
import type { Actions } from './actions.ts';
import type { AppState } from './state.ts';

/** The leaderboards: my best rank on each level solved, and each level's board as last heard. */
export interface YardBoards {
  ranks(): Record<number, number>;
  /** level `id`'s board (null: refused; undefined: not heard yet) */
  board(id: number): YardBoard | null | undefined;
  askRanks(): void;
  askBoard(id: number): void;
}

export interface YardHost {
  /** where the programs being written are kept in the browser (localStorage) */
  readonly draftsKey: string;
  /** the base levels shown (a city's yard; not the rover levels' own page: their solves need a city) */
  readonly baseLevels: boolean;
  /** the levels solved and the sandbox's map (null: not heard yet) */
  yard(): YardInfo | null;
  /** the stored programs (null: not heard yet) */
  programs(): RoverProgram[] | null;
  /** null: no leaderboards */
  readonly boards: YardBoards | null;
  askYard(): void;
  /** a level's solution, to check and keep (heard back as 'yard') */
  solve(level: number, program: string): void;
  keepSandbox(map: SandboxMap): void;
  /** asked (false: couldn't be, ask again later) */
  askPrograms(): boolean;
  saveProgram(name: string, text: string): void;
  renameProgram(name: string, to: string): void;
  deleteProgram(name: string): void;
  /** `fn` whenever the yard, a leaderboard or the stored programs change */
  on(what: 'yard' | 'board' | 'programs', fn: () => void): void;
}

/** The city's yard: the server's, through the game's state and actions. */
export function gameYard(state: AppState, actions: Actions): YardHost {
  const event = { yard: 'roverYard', board: 'roverBoard', programs: 'roverPrograms' } as const;
  return {
    draftsKey: 'globalcity.roverYard',
    baseLevels: true,
    yard: () => state.roverYard,
    programs: () => state.roverPrograms,
    boards: {
      ranks: () => state.roverRanks,
      board: (id) => state.roverBoards.get(id),
      askRanks: () => void actions.askRoverRanks(),
      askBoard: (id) => void actions.askRoverBoard(id),
    },
    askYard: () => void actions.askRoverYard(),
    solve: (level, program) => void actions.solveYard(level, program),
    keepSandbox: (map) => void actions.keepSandbox(map),
    askPrograms: () => actions.askRoverPrograms(),
    saveProgram: (name, text) => void actions.saveRoverProgram(name, text),
    renameProgram: (name, to) => void actions.renameRoverProgram(name, to),
    deleteProgram: (name) => void actions.deleteRoverProgram(name),
    on: (what, fn) => void state.on(event[what], fn),
  };
}
