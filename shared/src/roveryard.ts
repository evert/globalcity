// The home test yard's levels (docs/mars-rover.md): practice for the city's Mars rover, on the machine of rovervm.ts.
// Each level is played on a few tests (rocks, starts, registers and the battery changed), all of which must pass; it
// opens once the level before it is solved, and solving it unlocks its instructions for the city's rover. A level's id
// is what its solves are kept by: a level redone gets a new one, never one used before (1 and 2 are gone, Dec 19). The server
// checks a solution by running it here (server/src/roveryard.ts), the page plays the same runs to watch them.
import { copy } from './copy/index.ts';
import type { SandboxMap } from './roversandbox.ts';
import {
  AHEAD,
  DX,
  DY,
  MINE,
  SENSORS,
  boot,
  halt,
  parse,
  programText,
  size,
  step,
  type Ahead,
  type Dir,
  type Event,
  type Ground,
  type Kit,
  type Machine,
  type Mine,
  type Op,
  type Pose,
  type Program,
  type Reg,
  type Sensor,
} from './rovervm.ts';

export interface YardTest {
  w: number;
  h: number;
  start: Pose;
  rocks: Set<number>;
  sand: Set<number>;
  /** tiles to drill */
  marks: number[];
  flag: number;
  /** the photo's target (-1: none): it stands in the way, as a rock does */
  target: number;
  /** ice under each tile (cm) */
  ice: Int16Array;
  /** registers set at the start */
  regs: Partial<Record<Mine, number>>;
  /** the battery, full */
  cap: number;
  /** what a WAIT charges */
  sun: number;
  /** the base levels': packed modules to pick up (tile: its footprint, w x h), and the cable on the drum (tiles) */
  crates?: Map<number, [number, number]>;
  /** the base levels': blueprints, modules to build (a crate of the same footprint set down facing any of its tiles) */
  plans?: YardRect[];
  cable?: number;
}
/** A footprint on a test's map. */
export interface YardRect {
  x: number;
  y: number;
  w: number;
  h: number;
}
/** the flag; every marked tile drilled; every marked tile drilled, then ending on the one with the shallowest ice; a
 *  photo from a marked tile, facing the target; none (the sandbox: roversandbox.ts); the base levels': every
 *  blueprint built, cable on every marked tile, every marked tile cleared */
export type Goal = 'flag' | 'drill' | 'shallow' | 'photo' | 'free' | 'build' | 'cable' | 'clear';
export interface Level {
  /** what its solves are kept by (never reused) */
  id: number;
  /** its number as shown: where it is in the list, from 1 */
  n: number;
  /** what it's called in the list: its number; a base level's B and its place among them (Dec 21, the user: B1, B2,
   *  B3, under Basic Movement, never the roof's number) */
  label: string;
  name: string;
  /** the goal as shown */
  text: string;
  /** a hint, shown when asked for */
  tip: string;
  goal: Goal;
  /** the instructions it adds */
  adds: Op[];
  /** the read-only registers it adds */
  reads: Sensor[];
  /** the most instructions (labels not counted); 0: no limit */
  max: number;
  /** where on the Mars crop (client/src/rovercrop.ts) its map lies */
  x0: number;
  y0: number;
  tests: YardTest[];
  /** a base level (a base rover's arm, the clean-up): practice for the Mars base, its own track after the rest, played
   *  with the first levels' instructions, its own and those the mayor has unlocked; unlocks nothing; only for mayors in the game (Dec 20) */
  base?: true;
}

const hash = (a: number, b: number, c = 0): number => {
  let h = (a * 374_761_393 + b * 668_265_263 + c * 2_147_483_647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  h = Math.imul(h ^ (h >>> 15), 1_103_515_245);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};
function rng(seed: number): () => number {
  let k = 0;
  return () => hash(seed, k++, 77);
}
/** A test's map of w x h clear tiles, its ice from `seed`. */
export function blank(w: number, h: number, start: Pose, seed: number, cap: number): YardTest {
  const ice = new Int16Array(w * h);
  for (let i = 0; i < w * h; i++) ice[i] = 60 + Math.floor(hash(seed, i, 1) * 500);
  return { w, h, start, rocks: new Set(), sand: new Set(), marks: [], flag: -1, target: -1, ice, regs: {}, cap, sun: 0 };
}
export const tileAt = (t: { w: number }, x: number, y: number): number => y * t.w + x;
const E = 1 as Dir;
const words = copy.roverYard.levels;

type LevelDef = Omit<Level, 'id' | 'n' | 'label' | 'tests' | 'name' | 'text' | 'tip' | 'reads'> & { reads?: Sensor[]; power: number };
function levels(): Level[] {
  const L: Level[] = [];
  const add = (key: keyof typeof words, id: number, l: LevelDef, n: number, make: (k: number, r: () => number, cap: number) => YardTest): void => {
    const { power, reads = [], ...rest } = l;
    L.push({
      ...rest,
      reads,
      id,
      n: L.length + 1,
      label: l.base ? `B${L.filter((q) => q.base).length + 1}` : String(L.length + 1),
      name: words[key].name,
      text: words[key].goal,
      tip: words[key].tip,
      tests: Array.from({ length: n }, (_, k) => make(k, rng(id * 1000 + k), power)),
    });
  };
  // 1: forward to a marked tile, and drill it
  add('forward', 12, { goal: 'drill', adds: ['FWD', 'DRL'], max: 0, power: 300, x0: 3, y0: 4 }, 1, (_k, _r, cap) => {
    const t = blank(8, 3, { x: 1, y: 1, dir: E }, 12, cap);
    t.marks = [tileAt(t, 5, 1)];
    for (const [x, y] of [
      [3, 0],
      [6, 2],
      [0, 2],
    ])
      t.rocks.add(tileAt(t, x, y));
    return t;
  });
  // 2: turns: to a marked tile off the rover's row, then a photo of the target from there (facing it takes another turn)
  add('turning', 13, { goal: 'photo', adds: ['LFT', 'RGT', 'PIC'], max: 0, power: 300, x0: 13, y0: 17 }, 1, (_k, _r, cap) => {
    const t = blank(8, 5, { x: 1, y: 3, dir: E }, 13, cap);
    t.marks = [tileAt(t, 5, 1)];
    t.target = tileAt(t, 2, 1);
    for (const [x, y] of [
      [3, 4],
      [7, 0],
      [0, 0],
    ])
      t.rocks.add(tileAt(t, x, y));
    return t;
  });
  // 3: a loop
  add('longDrive', 3, { goal: 'flag', adds: ['JMP', 'LABEL'], max: 2, power: 400, x0: 2, y0: 12 }, 1, (_k, _r, cap) => {
    const t = blank(16, 3, { x: 0, y: 1, dir: E }, 3, cap);
    t.flag = tileAt(t, 15, 1);
    for (const x of [2, 5, 6, 9, 13]) t.rocks.add(tileAt(t, x, x % 2 ? 0 : 2));
    return t;
  });
  // 4: count down: the marked tile is a tiles ahead (a While; it added Jump if until Dec 19, which comes with it now)
  add('count', 4, { goal: 'drill', adds: ['DEC', 'WHILE'], max: 5, power: 400, x0: 20, y0: 21 }, 3, (k, _r, cap) => {
    const t = blank(12, 3, { x: 0, y: 1, dir: E }, 40 + k, cap);
    const d = [4, 9, 6][k];
    t.regs.a = d;
    t.marks = [tileAt(t, d, 1)];
    for (const x of [3, 7, 10]) t.rocks.add(tileAt(t, x, k % 2 ? 0 : 2));
    return t;
  });
  // 5: every n-th tile
  add('surveyLine', 5, { goal: 'drill', adds: ['SET', 'INC'], max: 8, power: 600, x0: 12, y0: 2 }, 3, (k, _r, cap) => {
    const t = blank(16, 3, { x: 0, y: 1, dir: E }, 50 + k, cap);
    const n = [3, 2, 4][k];
    t.regs.a = n;
    for (let x = n; x < 16; x += n) t.marks.push(tileAt(t, x, 1));
    for (const x of [1, 6, 11, 14]) t.rocks.add(tileAt(t, x, (x + k) % 2 ? 0 : 2));
    return t;
  });
  // 6: rocks in the way (an If round each)
  add('boulders', 6, { goal: 'flag', adds: ['LOOK', 'IF'], reads: ['L'], max: 20, power: 900, x0: 22, y0: 8 }, 3, (k, r, cap) => {
    const t = blank(14, 5, { x: 0, y: 2, dir: E }, 60 + k, cap);
    t.flag = tileAt(t, 13, 2);
    // on the rover's row, never two side by side, never just before the flag; the row above clear
    let x = 2 + Math.floor(r() * 2);
    while (x <= 11) {
      if (r() < 0.75) {
        if (r() < 0.25 && k > 0) t.sand.add(tileAt(t, x, 2));
        else t.rocks.add(tileAt(t, x, 2));
        x += 2 + Math.floor(r() * 2);
      } else x++;
    }
    for (let i = 0; i < 6; i++) {
      const rx = Math.floor(r() * 14),
        ry = r() < 0.5 ? 0 : 3 + Math.floor(r() * 2);
      if (ry === 0 || rx > 0) (r() < 0.3 ? t.sand : t.rocks).add(tileAt(t, rx, ry));
    }
    return t;
  });
  // 7: heading (Dec 20, the user; after Boulders, before Coordinates; id 14, so the ids solved before keep): facing a
  // different way each test, the flag south of it a different way off: turn till H is 2, then drive
  add('heading', 14, { goal: 'flag', adds: [], reads: ['H'], max: 5, power: 300, x0: 30, y0: 5 }, 3, (k, r, cap) => {
    const dirs = [0, 3, 1] as Dir[],
      d = [3, 5, 4][k];
    const t = blank(7, 7, { x: 3, y: 0, dir: dirs[k] }, 140 + k, cap);
    t.flag = tileAt(t, 3, d);
    for (let i = 0; i < 6; i++) {
      const x = Math.floor(r() * 7),
        y = Math.floor(r() * 7);
      if (x !== 3) t.rocks.add(tileAt(t, x, y));
    }
    return t;
  });
  // 8: go to (a, b) from anywhere
  add('coordinates', 7, { goal: 'flag', adds: ['BCK'], reads: ['X', 'Y'], max: 40, power: 900, x0: 28, y0: 18 }, 3, (k, r, cap) => {
    const t = blank(10, 8, { x: 0, y: 0, dir: E }, 70 + k, cap);
    const pick = (): [number, number] => [Math.floor(r() * 10), Math.floor(r() * 8)];
    let [sx, sy] = pick(),
      [fx, fy] = pick();
    while (Math.abs(sx - fx) < 3 || sy === fy || (k === 0 && sx > fx) || (k === 1 && sx < fx)) {
      [sx, sy] = pick();
      [fx, fy] = pick();
    }
    t.start = { x: sx, y: sy, dir: E };
    t.flag = tileAt(t, fx, fy);
    t.regs = { a: fx, b: fy };
    return t;
  });
  // 9: every tile of a square somewhere
  add('baseSite', 8, { goal: 'drill', adds: ['ADD', 'SUB'], max: 40, power: 1200, x0: 18, y0: 2 }, 3, (k, r, cap) => {
    const t = blank(10, 7, { x: 0, y: 0, dir: E }, 80 + k, cap);
    const a = [2, 1, 5][k],
      b = [1, 2, 0][k];
    t.start = { x: a - 1, y: b, dir: E };
    t.regs = { a, b };
    for (let y = b; y < b + 4; y++) for (let x = a; x < a + 4; x++) t.marks.push(tileAt(t, x, y));
    for (let i = 0; i < 5; i++) {
      const x = Math.floor(r() * 10),
        y = Math.floor(r() * 7);
      if (x >= a - 1 && x <= a + 3 && y >= b && y <= b + 3) continue;
      t.rocks.add(tileAt(t, x, y));
    }
    return t;
  });
  // 10: the shallowest ice: drill them all, keep the least D and where, go back there
  add('shallowIce', 9, { goal: 'shallow', adds: [], reads: ['D'], max: 0, power: 900, x0: 6, y0: 22 }, 3, (k, _r, cap) => {
    const t = blank(12, 3, { x: 1, y: 1, dir: E }, 90 + k, cap);
    for (let x = 2; x <= 9; x++) t.marks.push(tileAt(t, x, 1));
    for (const x of [3, 8, 11]) t.rocks.add(tileAt(t, x, k % 2 ? 2 : 0));
    return t;
  });
  // 11: everything at once, as on Mars: a tile a east and b south, rocks and sand on the way. (Battery, id 10, with
  // WAIT and P, dropped Dec 21: the real rover charges itself when it runs low, so the battery is gone from here too)
  add('longHaul', 11, { goal: 'drill', adds: [], max: 26, power: 1200, x0: 8, y0: 19 }, 3, (k, r, cap) => {
    const sy = [1, 2, 1][k],
      a = [17, 21, 19][k],
      b = [3, 2, 4][k];
    const t = blank(24, 7, { x: 0, y: sy, dir: E }, 110 + k, cap);
    t.regs = { a, b };
    t.marks = [tileAt(t, a, sy + b)];
    // on the rover's row, before its turn south: never two side by side; the row above clear, and the way south
    let x = 2 + Math.floor(r() * 2);
    while (x <= a - 1) {
      if (r() < 0.6) {
        (r() < 0.3 ? t.sand : t.rocks).add(tileAt(t, x, sy));
        x += 2 + Math.floor(r() * 3);
      } else x++;
    }
    for (let i = 0; i < 14; i++) {
      const rx = Math.floor(r() * 24),
        ry = Math.floor(r() * 7);
      if (ry === sy - 1 || ry === sy || (rx === a && ry > sy && ry <= sy + b)) continue;
      (r() < 0.3 ? t.sand : t.rocks).add(tileAt(t, rx, ry));
    }
    return t;
  });
  // the base levels: a base rover's arm, then the clean-up
  add('setDown', 21, { goal: 'build', adds: ['GRAB', 'DROP'], max: 0, power: 300, x0: 4, y0: 8, base: true }, 1, (_k, _r, cap) => {
    const t = blank(9, 5, { x: 1, y: 1, dir: E }, 21, cap);
    t.crates = new Map([[tileAt(t, 2, 1), [2, 2]]]);
    // (the crate taken up, then set down facing the blueprint, a solar array two rows south of where it lay; Dec 21, the
    // user: the marks are a blueprint, built from any side)
    t.plans = [{ x: 5, y: 3, w: 2, h: 2 }];
    for (const [x, y] of [
      [8, 0],
      [0, 4],
    ])
      t.rocks.add(tileAt(t, x, y));
    return t;
  });
  add('layCable', 22, { goal: 'cable', adds: ['CABLE'], max: 0, power: 300, x0: 24, y0: 14, base: true }, 1, (_k, _r, cap) => {
    // (one test, Dec 21, the user: a tutorial for Lay cable, not a programming challenge)
    const n = 6;
    const t = blank(12, 3, { x: 1, y: 1, dir: E }, 220, cap);
    t.cable = n;
    for (let x = 2; x < 2 + n; x++) t.marks.push(tileAt(t, x, 1));
    return t;
  });
  add(
    'clearWay',
    23,
    { goal: 'clear', adds: ['SMASH', 'FILL', 'LOOK', 'IF'], reads: ['L'], max: 0, power: 600, x0: 16, y0: 6, base: true },
    1,
    (_k, r, cap) => {
      // (one test with a fixed pattern, Dec 21, the user: a tutorial, solvable by hand)
      const t = blank(12, 3, { x: 0, y: 1, dir: E }, 230, cap);
      // (rocks and sand on the rover's row, marked: all of them cleared)
      for (let x = 2; x < 11; x += 2 + Math.floor(r() * 2)) {
        const i = tileAt(t, x, 1);
        (r() < 0.5 ? t.sand : t.rocks).add(i);
        t.marks.push(i);
      }
      for (let x = 0; x < 12; x++) if (r() < 0.3) t.rocks.add(tileAt(t, x, r() < 0.5 ? 0 : 2));
      return t;
    },
  );
  return L;
}
export const LEVELS: readonly Level[] = levels();
export const levelById = (id: number): Level | undefined => LEVELS.find((l) => l.id === id);

const indexOf = (id: number): number => LEVELS.findIndex((l) => l.id === id);
/** The base levels' track, and the first levels whose instructions it plays with (as every rover has them). */
export const BASE_LEVELS: readonly Level[] = LEVELS.filter((l) => l.base);
const BASE_WITH = 3;
/** What the levels up to `id` add (in the list's order): the kit a level is played with. None for a level not there.
 *  A base level's: the first levels', the base levels' up to it, and what the levels in `solved` unlocked (Dec 25, the
 *  user: If, Jump and While there too, for a better score). */
export function kitOf(id: number, solved: Iterable<number> = []): Kit {
  const l = levelById(id);
  if (l?.base) {
    const ids = new Set(solved),
      rest = LEVELS.filter((q) => !q.base);
    return kitFrom([...rest.filter((q, i) => i < BASE_WITH || ids.has(q.id)), ...BASE_LEVELS.slice(0, BASE_LEVELS.indexOf(l) + 1)]);
  }
  return kitFrom(LEVELS.slice(0, indexOf(id) + 1));
}
function kitFrom(ls: readonly Level[]): Kit {
  const ops = new Set<Op>(),
    regs = new Set<Sensor>();
  for (const l of ls) {
    for (const o of l.adds) ops.add(o);
    for (const r of l.reads) regs.add(r);
  }
  return { ops, regs };
}
/** The city's rover's firmware: what the levels it has solved add. */
export const firmware = (solved: Iterable<number>): Kit => {
  const ids = new Set(solved);
  return kitFrom(LEVELS.filter((l) => ids.has(l.id) && !l.base));
};
/** The registers a level's programs read, its own first. */
export const readable = (id: number, solved: Iterable<number> = []): Reg[] => {
  const kit = kitOf(id, solved);
  return [...MINE, ...SENSORS.filter((r) => kit.regs.has(r))];
};
/** The yard's overview in two groups: basic, the levels played with only what every rover has (`base`, marsrover.ts
 *  ROVER_BASE; no sensors), and advanced, the rest, which unlock more for the real rover. Each in level order. */
export function levelGroups(base: readonly Op[]): { basic: Level[]; advanced: Level[]; build: Level[] } {
  const basic: Level[] = [],
    advanced: Level[] = [];
  for (const l of LEVELS) {
    if (l.base) continue;
    const kit = kitOf(l.id);
    (!kit.regs.size && [...kit.ops].every((o) => base.includes(o)) ? basic : advanced).push(l);
  }
  return { basic, advanced, build: [...BASE_LEVELS] };
}
/** Is level `id` open, with these solved? The first always, the rest once the one before is solved; and any the
 *  mayor is already past, it or one after it solved (a level put in between later, Heading Dec 20, locks nothing
 *  solved before it). */
export const levelOpen = (id: number, solved: (id: number) => boolean, building = false): boolean => {
  const l = levelById(id);
  // (the base levels: their own track, open once the city can build on Mars (`building`), or with one of them solved
  // before that was asked)
  if (l?.base && !building && !BASE_LEVELS.some((q) => solved(q.id))) return false;
  const list = l?.base ? BASE_LEVELS : LEVELS.filter((q) => !q.base);
  const k = l ? list.indexOf(l) : -1;
  return k === 0 || (k > 0 && (solved(list[k - 1].id) || list.slice(k).some((q) => solved(q.id))));
};

// --- running -----------------------------------------------------------------------------------------------------------

/** The ground of a test; with a run, what the run changed on it (crates taken up, modules set down, cable laid,
 *  rocks broken and sand filled), and its arm and clean-up instructions. */
export function yardGround(t: YardTest, r?: YardRun): Ground {
  const inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < t.w && y < t.h;
  const natural = (i: number): Ahead => (t.rocks.has(i) || i === t.target ? AHEAD.rock : t.sand.has(i) ? AHEAD.sand : AHEAD.clear);
  const crate = (i: number): boolean => (!!t.crates?.has(i) && !r?.taken.has(i)) || !!r?.dropped.has(i);
  const placedAt = (x: number, y: number): number => r?.placed.findIndex((p) => x >= p.x && y >= p.y && x < p.x + p.w && y < p.y + p.h) ?? -1;
  const at = (x: number, y: number): Ahead => {
    if (!inside(x, y)) return AHEAD.edge;
    const i = tileAt(t, x, y);
    if (crate(i) || placedAt(x, y) >= 0) return AHEAD.rock;
    return r?.cleared.has(i) ? AHEAD.clear : natural(i);
  };
  return {
    at,
    ice: (x, y) => t.ice[tileAt(t, x, y)],
    sun: () => t.sun,
    ...(r
      ? {
          act: (op: Op, m: Machine) => {
            const { x, y, dir } = m.pose;
            const ax = x + DX[dir],
              ay = y + DY[dir];
            const ahead = inside(ax, ay) ? tileAt(t, ax, ay) : -1;
            if (op === 'GRAB') {
              if (r.carry) return 'full';
              if (ahead >= 0 && crate(ahead)) {
                const set = r.dropped.get(ahead);
                if (set) r.dropped.delete(ahead);
                else r.taken.add(ahead);
                r.carry = set ?? t.crates!.get(ahead)!;
                return null;
              }
              const k = placedAt(ax, ay);
              if (k < 0) return 'nothing';
              const [p] = r.placed.splice(k, 1);
              r.carry = [p.w, p.h];
              return null;
            }
            if (op === 'DROP') {
              if (!r.carry) return 'empty';
              // (facing a blueprint: its module built on it, if it is what the arm holds; else the crate set down ahead)
              const d = yardPlanAt(t, r, ax, ay);
              if (d) {
                if (d.w !== r.carry[0] || d.h !== r.carry[1]) return 'wrong';
                for (let j = 0; j < d.h; j++)
                  for (let i = 0; i < d.w; i++) {
                    const tx = d.x + i,
                      ty = d.y + j;
                    if (at(tx, ty) !== AHEAD.clear || r.cables.has(tileAt(t, tx, ty)) || (tx === x && ty === y)) return 'blocked';
                  }
                r.placed.push({ ...d });
                r.carry = null;
                return null;
              }
              if (ahead < 0 || at(ax, ay) !== AHEAD.clear || r.cables.has(ahead)) return 'blocked';
              r.dropped.set(ahead, r.carry);
              r.carry = null;
              return null;
            }
            if (op === 'CABLE') {
              const i = tileAt(t, x, y);
              if (r.cables.has(i)) return 'laid';
              if (r.cables.size >= (t.cable ?? Infinity)) return 'noCable';
              r.cables.add(i);
              return null;
            }
            if (op === 'SMASH' || op === 'FILL') {
              const want = op === 'SMASH' ? AHEAD.rock : AHEAD.sand;
              if (ahead < 0 || crate(ahead) || placedAt(ax, ay) >= 0 || ahead === t.target || r.cleared.has(ahead) || natural(ahead) !== want)
                return op === 'SMASH' ? 'noRock' : 'noSand';
              r.cleared.add(ahead);
              return null;
            }
            return 'act';
          },
        }
      : {}),
  };
}
/** A run on a test: the machine and what it left (for the pictures). */
export interface YardRun {
  m: Machine;
  /** tile: the ice its drill found (cm) */
  drilled: Map<number, number>;
  /** each move: from tile, to tile */
  tracks: [number, number][];
  /** the base levels': what the arm holds (its footprint), the crates taken up, the crates set down (tile: footprint),
   *  the modules built, the cable laid and the tiles cleared */
  carry: [number, number] | null;
  taken: Set<number>;
  dropped: Map<number, [number, number]>;
  placed: YardRect[];
  cables: Set<number>;
  cleared: Set<number>;
}
export const startRun = (t: YardTest): YardRun => ({
  m: boot(t.start, t.regs, t.cap),
  drilled: new Map(),
  tracks: [],
  carry: null,
  taken: new Set(),
  dropped: new Map(),
  placed: [],
  cables: new Set(),
  cleared: new Set(),
});

/** The way from tile `a` to tile `b` on its row or column: the way to face to photograph it. */
export function facingOf(t: YardTest, a: number, b: number): Dir {
  const dx = (b % t.w) - (a % t.w),
    dy = Math.floor(b / t.w) - Math.floor(a / t.w);
  return (Math.abs(dx) >= Math.abs(dy) ? (dx > 0 ? 1 : 3) : dy > 0 ? 2 : 0) as Dir;
}
/** The shallowest ice under the marked tiles (any tile with it will do). */
export const shallowest = (t: YardTest): number => Math.min(...t.marks.map((i) => t.ice[i]));
const allDrilled = (t: YardTest, r: YardRun): boolean => t.marks.every((i) => r.drilled.has(i));

/** Runs one line of a test, and checks the level's goal; null when it has ended. A run fails on the level's own
 *  terms too: a drill of an unmarked tile where drilling is the goal ('unmarked'); on Shallow ice, the program ending
 *  with every mark drilled but the rover off the shallowest ice ('park'). A photo passes from a marked tile facing the
 *  target; one from anywhere else is just a photo. */
export function yardStep(l: Level, t: YardTest, p: Program, r: YardRun, g: Ground = yardGround(t, r)): Event | null {
  const m = r.m;
  const ev = step(p, m, g);
  if (!ev) {
    // (Shallow ice is done when the program ends, so it can drive back first)
    if (l.goal === 'shallow' && m.why === 'end' && allDrilled(t, r)) {
      const here = tileAt(t, m.pose.x, m.pose.y);
      if (t.marks.includes(here) && t.ice[here] === shallowest(t)) {
        m.end = 'pass';
        m.why = '';
      } else m.why = 'park';
    }
    return null;
  }
  const here = tileAt(t, m.pose.x, m.pose.y);
  if (here !== tileAt(t, ev.from.x, ev.from.y)) r.tracks.push([tileAt(t, ev.from.x, ev.from.y), here]);
  if (ev.op === 'DRL') {
    r.drilled.set(here, ev.value!);
    if ((l.goal === 'drill' || l.goal === 'shallow') && !m.end && !t.marks.includes(here)) halt(m, 'unmarked');
  }
  if (ev.op === 'PIC' && l.goal === 'photo' && !m.end && t.marks.includes(here) && m.pose.dir === facingOf(t, here, t.target)) m.end = 'pass';
  if (!m.end && l.goal === 'flag' && here === t.flag) m.end = 'pass';
  if (!m.end && l.goal === 'drill' && allDrilled(t, r)) m.end = 'pass';
  if (!m.end && l.goal === 'build' && ev.op === 'DROP' && (t.plans ?? []).every((q) => planBuilt(r, q))) m.end = 'pass';
  if (!m.end && l.goal === 'cable' && ev.op === 'CABLE' && t.marks.every((i) => r.cables.has(i))) m.end = 'pass';
  if (!m.end && l.goal === 'clear' && (ev.op === 'SMASH' || ev.op === 'FILL') && t.marks.every((i) => r.cleared.has(i))) m.end = 'pass';
  return ev;
}
const under = (q: YardRect, x: number, y: number): boolean => x >= q.x && y >= q.y && x < q.x + q.w && y < q.y + q.h;
/** Is blueprint q built? */
export const planBuilt = (r: YardRun, q: YardRect): boolean => r.placed.some((p) => p.x === q.x && p.y === q.y && p.w === q.w && p.h === q.h);
/** The blueprint not yet built over tile (x, y) of a test, or null. */
export const yardPlanAt = (t: YardTest, r: YardRun, x: number, y: number): YardRect | null =>
  (t.plans ?? []).find((q) => under(q, x, y) && !planBuilt(r, q)) ?? null;
/** Runs a test to its end. */
export function runTest(l: Level, t: YardTest, p: Program): YardRun {
  const r = startRun(t),
    g = yardGround(t, r);
  while (!r.m.end) yardStep(l, t, p, r, g);
  return r;
}

export interface Score {
  pass: boolean[];
  /** instructions */
  size: number;
  /** the slowest test's steps */
  cycles: number;
  /** the most battery a test used */
  power: number;
}
/** All of a level's tests; the scores from the slowest and the hungriest. */
export function judge(l: Level, p: Program): Score {
  const rs = l.tests.map((t) => runTest(l, t, p));
  return {
    pass: rs.map((r) => r.m.end === 'pass'),
    size: size(p),
    cycles: Math.max(...rs.map((r) => r.m.cycles)),
    power: Math.max(...rs.map((r) => r.m.used)),
  };
}
/** Is it within the level's limit? */
export const fits = (l: Level, p: Program): boolean => !l.max || size(p) <= l.max;

/** A level's best: the least of each score, and the program that last solved it. */
export interface YardBest {
  size: number;
  cycles: number;
  power: number;
  program: string;
  /** when it was first solved (ms; absent on the first records kept) */
  at?: number;
}
/** What the server keeps of a mayor's yard, and sends them. */
export interface YardInfo {
  solved: Record<number, YardBest>;
  /** the city can build a base on Mars (its base site claimed): its base levels are open */
  building?: true;
  /** the city has a rover test yard */
  yard?: true;
  /** the sandbox's map (roversandbox.ts; absent: none kept yet) */
  sandbox?: SandboxMap;
}

/** The server's check of a solution sent: a program for level `id` that reads with the level's kit, fits its limit and
 *  passes every test, on a level that is open. Its scores, or null. */
export function checkSolution(id: number, text: string, solved: (id: number) => boolean, building = false): Score | null {
  const l = levelById(id);
  if (!l || !levelOpen(id, solved, building)) return null;
  const { program, error } = parse(text, kitOf(id, LEVELS.map((q) => q.id).filter(solved)));
  if (error >= 0 || !program.length || !fits(l, program)) return null;
  const s = judge(l, program);
  return s.pass.every(Boolean) ? s : null;
}
/** The best after a solve: each score the least so far, the program the latest. */
export const better = (b: YardBest | undefined, s: Score, program: string, now: number): YardBest =>
  b
    ? {
        size: Math.min(b.size, s.size),
        cycles: Math.min(b.cycles, s.cycles),
        power: Math.min(b.power, s.power),
        program,
        ...(b.at !== undefined ? { at: b.at } : {}),
      }
    : { size: s.size, cycles: s.cycles, power: s.power, program, at: now };

/** `solved` after a solution of level `id`: the level's best taken in (the program kept as it reads back, one
 *  instruction a line), with its scores and that program; null if it doesn't solve it (checkSolution). The server's,
 *  and the rover levels' own page's (client/src/roverlocal.ts). */
export function solveInto(
  solved: Record<number, YardBest>,
  id: number,
  text: string,
  now: number,
  building = false,
): { solved: Record<number, YardBest>; score: Score; program: string } | null {
  const score = checkSolution(id, text, (k) => Object.hasOwn(solved, k), building);
  if (!score) return null;
  const program = programText(parse(text, kitOf(id, Object.keys(solved).map(Number))).program);
  return { solved: { ...solved, [id]: better(solved[id], score, program, now) }, score, program };
}

/** One solve, kept for later (leaderboards): the program as it reads back, its scores, when it was sent. */
export interface YardSolve {
  program: string;
  size: number;
  cycles: number;
  power: number;
  at: number;
}
/** What is kept of a mayor's solves of one level: the first, the best by each score (of equals, the earliest) and
 *  how many there were. Four programs at most: it can't grow. */
export interface YardSolves {
  first: YardSolve;
  size: YardSolve;
  cycles: YardSolve;
  power: YardSolve;
  count: number;
}
/** `runs` with the solve `run` taken in. */
export function keepSolve(runs: YardSolves | undefined, run: YardSolve): YardSolves {
  if (!runs) return { first: run, size: run, cycles: run, power: run, count: 1 };
  const pick = (k: 'size' | 'cycles' | 'power'): YardSolve => (run[k] < runs[k][k] ? run : runs[k]);
  return { first: runs.first, size: pick('size'), cycles: pick('cycles'), power: pick('power'), count: runs.count + 1 };
}

/** A leaderboard's scores: fewest instructions, fewest cycles, least power. */
export type YardKey = 'size' | 'cycles' | 'power';
export const YARD_KEYS: readonly YardKey[] = ['size', 'cycles', 'power'];
/** How many mayors a leaderboard lists. */
export const BOARD_TOP = 10;
/** What a page may send of the yard's messages (a token bucket each: at most `burst` at once, then `perSec`): the
 *  server drops what goes over, so a page with many to send (rover.ts) paces them. */
export const YARD_RATES = {
  /** solutions: each is run on all of its level's tests */
  solve: { burst: 10, perSec: 0.5 },
  /** questions about the leaderboards: a page opening asks a few at once */
  board: { burst: 20, perSec: 2 },
  /** the sandbox's map kept, stored programs asked for, saved, renamed, deleted */
  keep: { burst: 20, perSec: 1 },
} as const;
/** A mayor on a level's leaderboard: names and a score, never a program. */
export interface YardBoardRow {
  /** 1 the best; of equal scores the earlier is ahead */
  rank: number;
  name: string;
  city: string;
  color: string;
  value: number;
  /** when it was reached (ms; absent if not known) */
  at?: number;
  /** the asking mayor's own */
  me?: boolean;
}
/** A level's leaderboard, by score: the top BOARD_TOP, and the asking mayor's own row (in the top or not). */
export interface YardBoard {
  level: number;
  scores: Record<YardKey, { top: YardBoardRow[]; me: YardBoardRow }>;
}

/** The highest level solved, by its number (0: none), painted on the yard's roof for everyone to see (ClaimInfo
 *  yardLevel). Solves of levels no longer there don't count. */
export const topLevel = (solved: Record<number, YardBest> | undefined): number =>
  solved
    ? Object.keys(solved).reduce((m, k) => {
        const l = levelById(Number(k));
        return l && !l.base ? Math.max(m, l.n) : m;
      }, 0)
    : 0;
