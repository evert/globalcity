// The rover levels' own page (/rover, rover.ts): the yard kept in the browser, with no account and no server. The levels
// solved with their bests and programs, the sandbox's map and the stored programs, in localStorage under one key;
// solutions checked here as the server checks them (shared roveryard.ts solveInto), the stored programs changed by the
// same rules (shared roversandbox.ts). No leaderboards here: a mayor's page (roveronline.ts) has the server's too. What
// is read back is checked: anything that isn't what it should be is left out, the rest kept.
import {
  MAX_PROGRAMS,
  MAX_TEXT,
  levelById,
  deleteProgram,
  programIndex,
  renameProgram,
  sandboxMap,
  saveProgram,
  solveInto,
  type RoverProgram,
  type SandboxMap,
  type YardBest,
  type YardInfo,
  type YardKey,
  YARD_KEYS,
} from '@globalcity/shared';
import { Emitter } from './emitter.ts';
import type { YardBoards, YardHost } from './roverhost.ts';

/** where it is kept */
export const LOCAL_KEY = 'globalcity.roverLevels';
/** ...and the programs being written (roveryard.ts) */
export const LOCAL_DRAFTS_KEY = 'globalcity.roverLevels.drafts';

/** What is kept, as written. */
export interface LocalKept {
  v: 1;
  solved: Record<number, YardBest>;
  /** by level solved, the program behind each of its best scores (one not there: from before they were kept, or the
   *  server's best: then the level's own program) */
  runs?: Record<number, Partial<Record<YardKey, string>>>;
  sandbox?: SandboxMap;
  /** a mayor's page changed the sandbox's map while the server couldn't hear (roveronline.ts) */
  sandboxUnsent?: true;
  programs: RoverProgram[];
}

const count = (v: unknown): v is number => typeof v === 'number' && Number.isInteger(v) && v >= 0;
/** A level's best as read back, or null. */
function best(v: unknown): YardBest | null {
  if (!v || typeof v !== 'object') return null;
  const b = v as Record<string, unknown>;
  if (!count(b.size) || !count(b.cycles) || !count(b.power)) return null;
  if (typeof b.program !== 'string' || b.program.length > MAX_TEXT) return null;
  const at = typeof b.at === 'number' && Number.isFinite(b.at) ? { at: b.at } : {};
  return { size: b.size, cycles: b.cycles, power: b.power, program: b.program, ...at };
}

/** What was kept (text from localStorage, null: nothing), checked: nothing kept on anything that doesn't read. */
export function readKept(raw: string | null): LocalKept {
  const kept: LocalKept = { v: 1, solved: {}, programs: [] };
  let v: unknown;
  try {
    v = JSON.parse(raw ?? 'null');
  } catch {
    return kept;
  }
  if (!v || typeof v !== 'object' || Array.isArray(v)) return kept;
  const o = v as Record<string, unknown>;
  if (o.solved && typeof o.solved === 'object' && !Array.isArray(o.solved))
    for (const [k, s] of Object.entries(o.solved)) {
      const id = Number(k),
        b = best(s);
      if (b && String(id) === k && levelById(id)) kept.solved[id] = b;
    }
  if (o.runs && typeof o.runs === 'object' && !Array.isArray(o.runs))
    for (const [k, r] of Object.entries(o.runs)) {
      if (!Object.hasOwn(kept.solved, k) || !r || typeof r !== 'object') continue;
      const run: Partial<Record<YardKey, string>> = {};
      for (const key of YARD_KEYS) {
        const t = (r as Record<string, unknown>)[key];
        if (typeof t === 'string' && t.length <= MAX_TEXT) run[key] = t;
      }
      (kept.runs ??= {})[Number(k)] = run;
    }
  const m = sandboxMap(o.sandbox);
  if (m) kept.sandbox = m;
  if (m && o.sandboxUnsent === true) kept.sandboxUnsent = true;
  // (each as it would be saved: a name, a text that reads; the first of a name, MAX_PROGRAMS at most)
  if (Array.isArray(o.programs))
    for (const p of o.programs as unknown[]) {
      if (!p || typeof p !== 'object') continue;
      const { name, text, at } = p as Record<string, unknown>;
      if (typeof name !== 'string' || typeof text !== 'string' || programIndex(kept.programs, name) >= 0) continue;
      const r = saveProgram(kept.programs, name, text, typeof at === 'number' && Number.isFinite(at) ? at : 0);
      if (typeof r !== 'string') kept.programs = r.slice(0, MAX_PROGRAMS);
    }
  return kept;
}

type Store = Pick<Storage, 'getItem' | 'setItem'>;

/** The yard kept in the browser: `store` (null: none, as in some private windows; it plays, keeping nothing). Its
 *  events (YardHost's on) are the Emitter's. */
export class LocalYard extends Emitter<{ yard: void; board: void; programs: void }> implements YardHost {
  readonly draftsKey = LOCAL_DRAFTS_KEY;
  readonly baseLevels = false;
  protected kept: LocalKept;

  constructor(
    private readonly store: Store | null,
    protected readonly now: () => number = Date.now,
  ) {
    super();
    this.kept = readKept(this.read());
  }

  private read(): string | null {
    try {
      return this.store?.getItem(LOCAL_KEY) ?? null;
    } catch {
      return null;
    }
  }
  get boards(): YardBoards | null {
    return null;
  }
  protected write(): void {
    try {
      this.store?.setItem(LOCAL_KEY, JSON.stringify(this.kept));
    } catch {
      /* (full, or not allowed: it plays on, keeping nothing) */
    }
  }
  /** `what` changed: heard a moment later, as an answer from the server would be. */
  protected changed(...what: ('yard' | 'programs')[]): void {
    queueMicrotask(() => {
      for (const w of what) this.emit(w, undefined);
    });
  }
  /** Read again (another tab changed it). */
  reload(): void {
    this.kept = readKept(this.read());
    this.changed('yard', 'programs');
  }

  yard(): YardInfo {
    return { solved: this.kept.solved, ...(this.kept.sandbox ? { sandbox: this.kept.sandbox } : {}) };
  }
  programs(): RoverProgram[] {
    return this.kept.programs;
  }
  askYard(): void {
    this.changed('yard');
  }
  /** True if it solves the level (and is kept). */
  solve(level: number, program: string): boolean {
    const r = solveInto(this.kept.solved, level, program, this.now());
    if (!r) return false;
    // (the programs behind the best scores: one better than the best so far)
    const was = this.kept.solved[level],
      run = { ...this.kept.runs?.[level] };
    for (const k of YARD_KEYS) if (!was || r.score[k] < was[k]) run[k] = r.program;
    this.kept.runs = { ...this.kept.runs, [level]: run };
    this.kept.solved = r.solved;
    this.write();
    this.changed('yard');
    return true;
  }
  keepSandbox(map: SandboxMap): void {
    const m = sandboxMap(map);
    if (!m) return;
    this.kept.sandbox = m;
    this.write();
  }
  askPrograms(): boolean {
    this.changed('programs');
    return true;
  }
  protected programsAre(r: RoverProgram[] | string): void {
    if (typeof r === 'string') return;
    this.kept.programs = r;
    this.write();
    this.changed('programs');
  }
  saveProgram(name: string, text: string): void {
    this.programsAre(saveProgram(this.kept.programs, name, text, this.now()));
  }
  renameProgram(name: string, to: string): void {
    this.programsAre(renameProgram(this.kept.programs, name, to));
  }
  deleteProgram(name: string): void {
    this.programsAre(deleteProgram(this.kept.programs, name));
  }
}
