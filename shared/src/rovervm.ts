// The Mars rover's machine (docs/mars-rover.md): a small assembly language, the same for the home test yard
// (roveryard.ts) and, later, the city's rover on Mars. It knows nothing of levels or of Mars: the ground comes through
// `Ground`, and what a run is for (a flag, tiles to drill) is checked by whoever runs it, after each step.
//
// A program is a listing: one instruction a line, labels on lines of their own. If and While open a block that the
// End after them closes (blocks nest): If's runs its lines once if its condition holds, While's over and over while
// it holds. Jump if (JMPIF) is the same jump done by hand; it has no key but reads and runs from the text, as do Call
// (CALL @A: a jump to the label that remembers the line after it) and Return (RET: back to the line after the latest
// Call), Stop (STOP: the program ends there, as at the listing's end), and comments ("# text", a line of their own, run as nothing). Registers: a, b, c (the program's),
// and, read only, X and Y (where the rover is), P (its battery) and one for each sensor's last reading: L (LOOK: what
// is ahead), D (DRL: how deep the ice is under it, cm).

export type Dir = 0 | 1 | 2 | 3;
/** north, east, south, west */
export const DX = [0, 1, 0, -1] as const,
  DY = [-1, 0, 1, 0] as const;
export interface Pose {
  x: number;
  y: number;
  dir: Dir;
}

export type Op =
  | 'FWD'
  | 'BCK'
  | 'LFT'
  | 'RGT'
  | 'LOOK'
  | 'DRL'
  | 'PIC'
  | 'AIR'
  | 'WAIT'
  | 'SET'
  | 'ADD'
  | 'SUB'
  | 'INC'
  | 'DEC'
  | 'IF'
  | 'WHILE'
  | 'END'
  | 'JMP'
  | 'JMPIF'
  | 'LABEL'
  | 'LAND'
  | 'CALL'
  | 'RET'
  | 'STOP'
  | 'NOTE'
  | 'GRAB'
  | 'DROP'
  | 'CABLE'
  | 'SMASH'
  | 'FILL';
/** an operand: a register the program writes, a value (a number or any register it may read), a comparison, a label,
 *  a comment's text */
export type Arg = 'reg' | 'val' | 'cmp' | 'label' | 'text';
export interface OpSpec {
  args: readonly Arg[];
  /** battery it takes */
  power: number;
  /** how long it takes on Mars (s); the yard doesn't go by time */
  secs: number;
}
export const SPEC: Readonly<Record<Op, OpSpec>> = {
  FWD: { args: [], power: 5, secs: 1.2 },
  BCK: { args: [], power: 5, secs: 1.2 },
  LFT: { args: [], power: 3, secs: 0.2 },
  RGT: { args: [], power: 3, secs: 0.2 },
  LOOK: { args: [], power: 2, secs: 10 },
  DRL: { args: [], power: 15, secs: 180 },
  // (a photo of the view ahead, in the yard from Turning on; an air sample, the real rover's own; marsrover.ts)
  PIC: { args: [], power: 5, secs: 60 },
  AIR: { args: [], power: 10, secs: 300 },
  WAIT: { args: [], power: 0, secs: 600 },
  SET: { args: ['reg', 'val'], power: 1, secs: 0.1 },
  ADD: { args: ['reg', 'val'], power: 1, secs: 0.1 },
  SUB: { args: ['reg', 'val'], power: 1, secs: 0.1 },
  INC: { args: ['reg'], power: 1, secs: 0.1 },
  DEC: { args: ['reg'], power: 1, secs: 0.1 },
  // (a block's condition is Jump if's, and costs what it does; a While's End costs a Jump: it is the jump back, which
  // checks the condition again. An If's End is a step of its own, as long as a While's, but for nothing: no power,
  // not counted)
  IF: { args: ['val', 'cmp', 'val'], power: 1, secs: 0.1 },
  WHILE: { args: ['val', 'cmp', 'val'], power: 1, secs: 0.1 },
  END: { args: [], power: 1, secs: 0.1 },
  JMP: { args: ['label'], power: 1, secs: 0.1 },
  JMPIF: { args: ['val', 'cmp', 'val', 'label'], power: 1, secs: 0.1 },
  LABEL: { args: ['label'], power: 0, secs: 0 },
  // (the Mars rover's one instruction in orbit, at the tile picked on the map: the server lands it, never the machine;
  // in no kit a program is parsed with: marsrover.ts ORBIT_KIT)
  LAND: { args: ['val', 'val'], power: 0, secs: 30 },
  // (a Call and a Return cost what a Jump does)
  CALL: { args: ['label'], power: 1, secs: 0.1 },
  RET: { args: [], power: 1, secs: 0.1 },
  // (the program ends there, for nothing: as at the listing's end)
  STOP: { args: [], power: 0, secs: 0 },
  // (a comment: skipped as a label is, for nothing)
  NOTE: { args: ['text'], power: 0, secs: 0 },
  // (the Mars base's (marsbase.ts): a robot's arm picks up what is ahead, sets it down ahead, lays a cable where it
  // stands; once its city's first cargo is down, a machine breaks up the rock ahead or fills the sand ahead. What each
  // does is its runner's: Ground.act)
  GRAB: { args: [], power: 5, secs: 60 },
  DROP: { args: [], power: 20, secs: 600 },
  CABLE: { args: [], power: 2, secs: 60 },
  SMASH: { args: [], power: 25, secs: 900 },
  FILL: { args: [], power: 15, secs: 600 },
};
/** Every instruction, in the order the keys show them. */
export const OPS: readonly Op[] = [
  'FWD',
  'BCK',
  'LFT',
  'RGT',
  'LOOK',
  'DRL',
  'WAIT',
  'SET',
  'ADD',
  'SUB',
  'INC',
  'DEC',
  'IF',
  'WHILE',
  'END',
  'LABEL',
  'JMP',
  'JMPIF',
  'PIC',
  'AIR',
  'LAND',
  'CALL',
  'RET',
  'STOP',
  'NOTE',
  'GRAB',
  'DROP',
  'CABLE',
  'SMASH',
  'FILL',
];
/** The instructions a robot's arm and a machine's clean-up run (Ground.act), none of the survey rover's. */
export const ACTS: readonly Op[] = ['GRAB', 'DROP', 'CABLE', 'SMASH', 'FILL'];
export const isAct = (o: Op): boolean => ACTS.includes(o);
/** The instructions only the text has (and the listing shows): Jump if, Call, Return, Stop, comments. */
export const TEXT_ONLY: readonly Op[] = ['JMPIF', 'CALL', 'RET', 'STOP', 'NOTE'];
/** The instructions with a key, in OPS order: all but End, which comes with each If and While, and those only the
 *  text has. */
export const KEYS: readonly Op[] = OPS.filter((o) => o !== 'END' && !TEXT_ONLY.includes(o));
export const MINE = ['a', 'b', 'c'] as const;
/** H: the way it faces (0 north, 1 east, 2 south, 3 west; Dec 20, the user) */
export const SENSORS = ['X', 'Y', 'H', 'L', 'D', 'P'] as const;
export type Mine = (typeof MINE)[number];
export type Sensor = (typeof SENSORS)[number];
export type Reg = Mine | Sensor;
export const CMPS = ['<', '>', '=', '≠'] as const;
export type Cmp = (typeof CMPS)[number];
export const LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
/** A label's name as written: one word, a letter or _ first, up to 16 (A to H the keys' own; the text may name its
 *  own, "@findIce"). */
const LABEL_NAME = /^[A-Za-z_]\w{0,15}$/;
/** A label as kept: a one-letter one in capitals (the keys'), a longer one as first written (parse matches the others
 *  to it, case aside). */
const labelName = (v: string): string => (v.length === 1 ? v.toUpperCase() : v);
/** a sensor register before its first reading */
export const UNREAD = -1;
/** what LOOK sees ahead (L) */
export const AHEAD = { clear: 0, rock: 1, sand: 2, edge: 3 } as const;
export type Ahead = (typeof AHEAD)[keyof typeof AHEAD];

/** The longest listing, labels, Ends and comments counted (200 since Dec 20, 64 before: room for 100 instructions). */
export const MAX_LINES = 200;
/** The longest program text read: room for any listing as programText() writes it back, indented and its comments
 *  MAX_NOTE long (the server keeps a program so, and reads it again). */
export const MAX_TEXT = 32_768;
/** Numbers in a program: -9999 to 9999. */
export const MAX_NUMBER = 9999;
/** The most Calls not yet returned from: one more halts the run ('stack'). */
export const MAX_STACK = 8;
/** The longest comment (characters; more is cut). */
export const MAX_NOTE = 60;
/** The most steps of a run, unless its runner says otherwise (a loop of WAITs would never end). */
export const MAX_CYCLES = 5000;

const isMine = (v: string): v is Mine => (MINE as readonly string[]).includes(v);
const isSensor = (v: string): v is Sensor => (SENSORS as readonly string[]).includes(v);

// --- text ----------------------------------------------------------------------------------------------------------------

export interface Line {
  op: Op;
  args: string[];
}
export type Program = Line[];

/** What a program may use: its instructions (labels come with the jumps) and the read-only registers it may read. */
export interface Kit {
  ops: ReadonlySet<Op>;
  regs: ReadonlySet<Sensor>;
}
/** Can a program with this kit use `op`? End and Jump if come with If or While; labels with the jumps, and Call and
 *  Return with labels; comments with anything. */
export function kitHas(kit: Kit, op: Op): boolean {
  if (op === 'NOTE' || op === 'STOP') return true;
  if (op === 'CALL' || op === 'RET') return kitHas(kit, 'LABEL');
  const block = kit.ops.has('IF') || kit.ops.has('WHILE');
  if (op === 'END') return block;
  if (op === 'JMPIF') return block || kit.ops.has('JMPIF');
  if (op === 'LABEL') return kit.ops.has('JMP') || kitHas(kit, 'JMPIF');
  return kit.ops.has(op);
}
const opens = (op: Op): boolean => op === 'IF' || op === 'WHILE';

/** The blocks of a listing: for each If, While and End the line of the other end of its block (-1: none, or not one
 *  of them); how deep in blocks each line is (an If and its End as deep as what holds them); and the first line of
 *  one that doesn't close (an End with nothing to close; an If or While with no End), -1 when all do. */
export function blocks(p: readonly Line[]): { match: number[]; depth: number[]; error: number } {
  const match = p.map(() => -1),
    depth = p.map(() => 0),
    open: number[] = [];
  let error = -1;
  p.forEach((l, i) => {
    depth[i] = open.length;
    if (opens(l.op)) open.push(i);
    else if (l.op === 'END') {
      const o = open.pop();
      if (o === undefined) {
        if (error < 0) error = i;
        return;
      }
      match[o] = i;
      match[i] = o;
      depth[i] = open.length;
    }
  });
  if (open.length && (error < 0 || open[0] < error)) error = open[0];
  return { match, depth, error };
}
/** The End that closes the block line i opens, or the If or While that opens the one line i closes (-1: none). */
function partner(p: Program, i: number): number {
  const back = p[i].op === 'END',
    d = back ? -1 : 1;
  let n = 0;
  for (let j = i + d; j >= 0 && j < p.length; j += d) {
    const o = p[j].op;
    if (back ? o === 'END' : opens(o)) n++;
    else if (back ? opens(o) : o === 'END') {
      if (!n) return j;
      n--;
    }
  }
  return -1;
}
/** Is line i an End that closes an If (run for nothing: step())? */
const ifEnd = (p: Program, i: number): boolean => p[i].op === 'END' && p[partner(p, i)]?.op === 'IF';

/** An operand as written: "@A" for a label. */
/** An operand as the text writes it: a label with its @, the battery as the panels show it (🔋; parse reads P too). */
export const argText = (l: Line, k: number): string => {
  const kind = SPEC[l.op].args[k];
  return kind === 'label' ? `@${l.args[k]}` : kind === 'val' && l.args[k] === 'P' ? '🔋' : l.args[k];
};
/** "JMPIF a < 3 @A", "@A:", "a = 0", "a++", "# a comment" */
export const lineText = (l: Line): string =>
  l.op === 'LABEL'
    ? `@${l.args[0]}:`
    : l.op === 'SET'
      ? `${l.args[0]} = ${argText(l, 1)}`
      : l.op === 'INC' || l.op === 'DEC'
        ? `${l.args[0]}${l.op === 'INC' ? '++' : '--'}`
        : l.op === 'NOTE'
          ? `#${l.args[0] ? ` ${l.args[0]}` : ''}`
          : [l.op, ...l.args.map((_, k) => argText(l, k))].join(' ');
/** A comment's text as kept: no control characters (nor ones that turn text round), trimmed, at most MAX_NOTE long. */
export const noteText = (s: string): string =>
  Array.from(s.replace(/[\p{Cc}\u200e\u200f\u202a-\u202e\u2066-\u2069]/gu, ' ').trim())
    .slice(0, MAX_NOTE)
    .join('')
    .trim();
/** The listing as text, the lines in an If or While indented two spaces a level (parse() reads it with or without). */
export function programText(p: Program): string {
  const { depth } = blocks(p);
  return p.map((l, i) => '  '.repeat(depth[i]) + lineText(l)).join('\n');
}
/** Instructions, not counting labels, Ends and comments. */
export const size = (p: Program): number => p.filter((l) => l.op !== 'LABEL' && l.op !== 'END' && l.op !== 'NOTE').length;
/** What line i costs each time it runs (an If's End: nothing). */
export const linePower = (p: Program, i: number): number => (ifEnd(p, i) ? 0 : SPEC[p[i].op].power);

/** Instructions written out in full, as their keys say, read as their short names (and written back short). */
const ALIASES: Readonly<Record<string, string>> = {
  FORWARD: 'FWD',
  BACK: 'BCK',
  BACKWARD: 'BCK',
  LEFT: 'LFT',
  RIGHT: 'RGT',
  DRILL: 'DRL',
  PHOTO: 'PIC',
  JUMP: 'JMP',
  RETURN: 'RET',
  HALT: 'STOP',
  EXIT: 'STOP',
  PICK: 'GRAB',
  PUT: 'DROP',
  CBL: 'CABLE',
  BREAK: 'SMASH',
};
/** A program's text in the pieces parse() reads, a line of the program each, and the row of the text (0 on) each is
 *  on: its rows split by ;, blank pieces left out, but a # and what follows it on its row one piece (a comment). */
export function pieces(text: string): { text: string; row: number }[] {
  const out: { text: string; row: number }[] = [];
  text.split('\n').forEach((line, row) => {
    const h = line.indexOf('#');
    for (const s of (h < 0 ? line : line.slice(0, h)).split(';')) if (s.trim()) out.push({ text: s.trim(), row });
    if (h >= 0) out.push({ text: line.slice(h), row });
  });
  return out;
}
/** The listing from text, one instruction a line (or split by ;). A # starts a comment, to the end of its line (a ;
 *  in it too): one after an instruction becomes a comment line of its own, after it. `error`: the first line (0 on)
 *  that doesn't read, uses what the kit hasn't got, or opens or closes a block that isn't closed or open (blocks()),
 *  -1 when all do; `program` has the lines before it; `why` it doesn't, and `word` the word it is about (an
 *  instruction, a value). Comparisons read with or without spaces round them ("WHILE a<4"). */
export type ParseWhy = 'long' | 'word' | 'kit' | 'count' | 'value' | 'end' | 'open' | 'label';
export interface Parsed {
  program: Program;
  error: number;
  why?: ParseWhy;
  word?: string;
}
export function parse(text: string, kit?: Kit): Parsed {
  const program: Program = [];
  const refuse = (error: number, why: ParseWhy, word?: string): Parsed => ({ program, error, why, ...(word === undefined ? {} : { word }) });
  if (text.length > MAX_TEXT) return refuse(0, 'long');
  const lines = pieces(text).map((x) => x.text);
  if (lines.length > MAX_LINES) return refuse(MAX_LINES, 'long');
  const jumps = !kit || kitHas(kit, 'LABEL');
  /** the blocks open: their lines */
  const open: number[] = [];
  for (let k = 0; k < lines.length; k++) {
    // (a comment, before anything else reads it)
    if (lines[k].startsWith('#')) {
      program.push({ op: 'NOTE', args: [noteText(lines[k].slice(1))] });
      continue;
    }
    // ("a = 0" is Set a to 0, "a++" Inc a, "a--" Dec a)
    const line = lines[k]
      .replace(/^([a-z])\s*=\s*(\S+)$/i, 'SET $1 $2')
      .replace(/^([a-z])\s*\+\+$/i, 'INC $1')
      .replace(/^([a-z])\s*--$/i, 'DEC $1');
    let t = line.replace(/:$/, '').split(/\s+/);
    // (a condition's comparison with no spaces round it: "a<4")
    const head = ALIASES[t[0].toUpperCase()] ?? t[0].toUpperCase();
    if (head === 'IF' || head === 'WHILE' || head === 'JMPIF')
      t = [
        t[0],
        ...t
          .slice(1)
          .join(' ')
          .replace(/(!=|<>|==|≠|<|>|=)/g, ' $1 ')
          .trim()
          .split(/\s+/),
      ];
    if (t[0].startsWith('@') && LABEL_NAME.test(t[0].slice(1)) && t.length === 1) {
      if (!jumps) return refuse(k, 'kit', t[0]);
      program.push({ op: 'LABEL', args: [labelName(t[0].slice(1))] });
      continue;
    }
    const op = ALIASES[t[0].toUpperCase()] ?? t[0].toUpperCase();
    if (!Object.hasOwn(SPEC, op) || op === 'LABEL' || op === 'NOTE') return refuse(k, 'word', t[0]);
    if (kit && !kitHas(kit, op as Op)) return refuse(k, 'kit', op);
    const spec = SPEC[op as Op].args;
    if (t.length - 1 !== spec.length) return refuse(k, 'count', op);
    const args: string[] = [];
    for (let i = 0; i < spec.length; i++) {
      let v = t[i + 1];
      let ok: boolean;
      if (spec[i] === 'reg') {
        v = v.toLowerCase();
        ok = isMine(v);
      } else if (spec[i] === 'label') {
        v = labelName(v.replace(/^@/, ''));
        ok = LABEL_NAME.test(v);
      } else if (spec[i] === 'cmp') {
        v = v === '!=' || v === '<>' ? '≠' : v === '==' ? '=' : v;
        ok = (CMPS as readonly string[]).includes(v);
      } else {
        if (v === '🔋') v = 'P'; // (the battery as the panels show it)
        if (/^[a-z]$/i.test(v)) v = /^[abc]$/i.test(v) ? v.toLowerCase() : v.toUpperCase();
        ok = /^-?\d{1,4}$/.test(v) || isMine(v) || (isSensor(v) && (!kit || kit.regs.has(v)));
        if (ok && /^-?\d+$/.test(v)) v = String(Number(v)); // (no -0, no leading zeros)
      }
      if (!ok) return refuse(k, 'value', t[i + 1]);
      args.push(v);
    }
    // (an End with nothing to close)
    if (op === 'END' && open.pop() === undefined) return refuse(k, 'end', 'END');
    if (opens(op as Op)) open.push(k);
    program.push({ op: op as Op, args });
  }
  // (a jump to a label that isn't there; the others named as their label is, case aside)
  const named = new Map(program.filter((l) => l.op === 'LABEL').map((l) => [l.args[0].toLowerCase(), l.args[0]]));
  let lost = -1;
  for (let k = 0; k < program.length && lost < 0; k++) {
    const l = program[k];
    if (l.op !== 'JMP' && l.op !== 'JMPIF' && l.op !== 'CALL') continue;
    const n = l.args.length - 1,
      to = named.get(l.args[n].toLowerCase());
    if (to) l.args[n] = to;
    else lost = k;
  }
  // (an If or While never closed; whichever comes first)
  if (open.length && (lost < 0 || open[0] < lost)) return { program: program.slice(0, open[0]), error: open[0], why: 'open', word: program[open[0]].op };
  if (lost >= 0) return { program: program.slice(0, lost), error: lost, why: 'label', word: `@${program[lost].args[program[lost].args.length - 1]}` };
  return { program, error: -1 };
}

// --- running -------------------------------------------------------------------------------------------------------------

/** What the rover drives over, reads and charges from. */
export interface Ground {
  /** what is at tile (x, y): clear, a rock, sand, or the edge (off the map) */
  at(x: number, y: number): Ahead;
  /** ice under tile (x, y): how deep, cm */
  ice(x: number, y: number): number;
  /** what a WAIT charges the battery with, now (m.secs on) */
  sun(m: Machine): number;
  /** an arm's or clean-up instruction (ACTS) done by machine m: why it couldn't (the run stops there), or null.
   *  Without it they stop the run ('act'). */
  act?(op: Op, m: Machine): Why | null;
}

/** Why a run stopped: the machine's own ('end' of the listing, or a Return with no Call to go back to; a 'label'
 *  jumped to that isn't there, a 'block' with no End (or an End with no block: never in a listing that reads), out of
 *  'power', the 'edge' of the map, a 'rock' driven into, stuck in 'sand', too many steps: 'time', Calls too deep:
 *  'stack'), or its runner's. */
export type Why = 'end' | 'label' | 'block' | 'power' | 'edge' | 'rock' | 'sand' | 'time' | 'stack' | (string & {});

export interface Machine {
  pose: Pose;
  regs: Record<Reg, number>;
  /** the line it runs next */
  pc: number;
  /** the lines to go back to, the latest Call's last (absent in machines saved before Call) */
  stack?: number[];
  /** steps run */
  cycles: number;
  /** battery used, all told (charging doesn't take it back) */
  used: number;
  /** what the battery holds when full (the battery itself is register P) */
  cap: number;
  /** how long it has taken (on Mars) */
  secs: number;
  /** '' while it runs */
  end: '' | 'pass' | 'fail';
  why: Why;
  /** a number that goes with why (the battery left, out of power) */
  whyN?: number;
}
/** What one step did. */
export interface Event {
  line: number;
  op: Op;
  from: Pose;
  to: Pose;
  /** DRL: what it read */
  value?: number;
}

export function boot(start: Pose, regs: Partial<Record<Mine, number>>, cap: number): Machine {
  return {
    pose: { ...start },
    regs: { a: regs.a ?? 0, b: regs.b ?? 0, c: regs.c ?? 0, X: start.x, Y: start.y, H: start.dir, L: UNREAD, D: UNREAD, P: cap },
    pc: 0,
    stack: [],
    cycles: 0,
    used: 0,
    cap,
    secs: 0,
    end: '',
    why: '',
  };
}
export function halt(m: Machine, why: Why, n?: number): void {
  m.end = 'fail';
  m.why = why;
  if (n !== undefined) m.whyN = n;
}
/** The line of label `l` (-1: none). */
const labelLine = (p: Program, l: string): number => p.findIndex((x) => x.op === 'LABEL' && x.args[0] === l);
const value = (m: Machine, v: string): number => (/^-?\d+$/.test(v) ? Number(v) : m.regs[v as Reg]);
const compare = (a: number, c: string, b: number): boolean => (c === '<' ? a < b : c === '>' ? a > b : c === '=' ? a === b : a !== b);

/** Runs one instruction (labels and comments are skipped); null when it has ended or ends now without running one (a
 *  Return with nothing to go back to ends as the listing's end does). An If's End is a step, so that the run is seen
 *  passing it, but one for nothing: no power, not a cycle. */
export function step(p: Program, m: Machine, g: Ground, maxCycles = MAX_CYCLES): Event | null {
  if (m.end) return null;
  while (m.pc < p.length && (p[m.pc].op === 'LABEL' || p[m.pc].op === 'NOTE')) m.pc++;
  if (m.pc >= p.length) {
    halt(m, 'end');
    return null;
  }
  const free = ifEnd(p, m.pc);
  if (!free && m.cycles >= maxCycles) {
    halt(m, 'time');
    return null;
  }
  if ((p[m.pc].op === 'RET' && !m.stack?.length) || p[m.pc].op === 'STOP') {
    halt(m, 'end');
    return null;
  }
  const line = m.pc,
    ins = p[line],
    from = { ...m.pose },
    spec = SPEC[ins.op],
    power = free ? 0 : spec.power;
  if (m.regs.P < power) {
    halt(m, 'power', m.regs.P);
    return null;
  }
  m.regs.P -= power;
  m.used += power;
  m.secs += spec.secs;
  if (!free) m.cycles++;
  m.pc++;
  const ev: Event = { line, op: ins.op, from, to: from };
  const ahead = (d: Dir): Ahead => g.at(m.pose.x + DX[d], m.pose.y + DY[d]);
  const a0 = ins.args[0] as Mine;
  switch (ins.op) {
    case 'FWD':
    case 'BCK': {
      const d = ins.op === 'FWD' ? m.pose.dir : (((m.pose.dir + 2) % 4) as Dir);
      const what = ahead(d);
      if (what === AHEAD.edge) halt(m, 'edge');
      else if (what === AHEAD.rock) halt(m, 'rock');
      else {
        m.pose = { x: m.pose.x + DX[d], y: m.pose.y + DY[d], dir: m.pose.dir };
        m.regs.X = m.pose.x;
        m.regs.Y = m.pose.y;
        if (what === AHEAD.sand) halt(m, 'sand');
      }
      break;
    }
    case 'LFT':
      m.pose = { ...m.pose, dir: ((m.pose.dir + 3) % 4) as Dir };
      m.regs.H = m.pose.dir;
      break;
    case 'RGT':
      m.pose = { ...m.pose, dir: ((m.pose.dir + 1) % 4) as Dir };
      m.regs.H = m.pose.dir;
      break;
    case 'LOOK':
      m.regs.L = ahead(m.pose.dir);
      break;
    case 'DRL':
      ev.value = m.regs.D = g.ice(m.pose.x, m.pose.y);
      break;
    case 'PIC':
    case 'AIR':
      break;
    case 'WAIT':
      m.regs.P = Math.min(m.cap, m.regs.P + Math.max(0, g.sun(m)));
      break;
    case 'SET':
      m.regs[a0] = value(m, ins.args[1]);
      break;
    case 'ADD':
      m.regs[a0] += value(m, ins.args[1]);
      break;
    case 'SUB':
      m.regs[a0] -= value(m, ins.args[1]);
      break;
    case 'INC':
      m.regs[a0]++;
      break;
    case 'DEC':
      m.regs[a0]--;
      break;
    case 'IF':
    case 'WHILE': {
      // (false: an If's on to its End, passed next; a While's on after its End)
      if (!compare(value(m, ins.args[0]), ins.args[1], value(m, ins.args[2]))) {
        const end = partner(p, line);
        if (end < 0) halt(m, 'block');
        else m.pc = ins.op === 'IF' ? end : end + 1;
      }
      break;
    }
    case 'END': {
      // (an If's: on; a While's: back to the line after it while its condition holds)
      if (free) break;
      const w = partner(p, line);
      if (w < 0) halt(m, 'block');
      else if (compare(value(m, p[w].args[0]), p[w].args[1], value(m, p[w].args[2]))) m.pc = w + 1;
      break;
    }
    case 'JMP':
    case 'JMPIF': {
      if (ins.op === 'JMP' || compare(value(m, ins.args[0]), ins.args[1], value(m, ins.args[2]))) {
        const target = labelLine(p, ins.args[ins.args.length - 1]);
        if (target < 0) halt(m, 'label');
        else m.pc = target;
      }
      break;
    }
    case 'CALL': {
      const target = labelLine(p, ins.args[0]),
        stack = (m.stack ??= []);
      if (target < 0) halt(m, 'label');
      else if (stack.length >= MAX_STACK) halt(m, 'stack');
      else {
        stack.push(m.pc);
        m.pc = target;
      }
      break;
    }
    case 'RET':
      m.pc = m.stack!.pop()!;
      break;
    case 'GRAB':
    case 'DROP':
    case 'CABLE':
    case 'SMASH':
    case 'FILL': {
      const why = g.act ? g.act(ins.op, m) : 'act';
      if (why) halt(m, why);
      break;
    }
    case 'LABEL':
    case 'LAND':
    case 'STOP':
    case 'NOTE':
      break;
  }
  // (registers stay in a sane range whatever a loop adds up)
  if (ins.op === 'SET' || ins.op === 'ADD' || ins.op === 'SUB' || ins.op === 'INC' || ins.op === 'DEC')
    m.regs[a0] = Math.max(-1_000_000, Math.min(1_000_000, m.regs[a0]));
  ev.to = { ...m.pose };
  return ev;
}

/** The footprint a machine facing `dir` at (x, y) sets a w x h module on (DROP): the tile ahead its corner nearest the
 *  machine, the rest away from it and to its right. */
export function dropRect(x: number, y: number, dir: Dir, w: number, h: number): { x: number; y: number; w: number; h: number } {
  const ax = x + DX[dir],
    ay = y + DY[dir];
  if (dir === 0) return { x: ax, y: ay - h + 1, w, h };
  if (dir === 1) return { x: ax, y: ay, w, h };
  if (dir === 2) return { x: ax - w + 1, y: ay, w, h };
  return { x: ax - w + 1, y: ay - h + 1, w, h };
}
