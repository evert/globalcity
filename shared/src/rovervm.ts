// The Mars rover's machine (docs/mars-rover.md): a small assembly language, the same for the home test yard
// (roveryard.ts) and, later, the city's rover on Mars. It knows nothing of levels or of Mars: the ground comes through
// `Ground`, and what a run is for (a flag, tiles to drill) is checked by whoever runs it, after each step.
//
// A program is a listing: one instruction a line, labels on lines of their own. Registers: a, b, c (the program's),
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
  | 'JMP'
  | 'JMPIF'
  | 'LABEL'
  | 'LAND';
/** an operand: a register the program writes, a value (a number or any register it may read), a comparison, a label */
export type Arg = 'reg' | 'val' | 'cmp' | 'label';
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
  JMP: { args: ['label'], power: 1, secs: 0.1 },
  JMPIF: { args: ['val', 'cmp', 'val', 'label'], power: 1, secs: 0.1 },
  LABEL: { args: ['label'], power: 0, secs: 0 },
  // (the Mars rover's one instruction in orbit, at the tile picked on the map: the server lands it, never the machine;
  // in no kit a program is parsed with: marsrover.ts ORBIT_KIT)
  LAND: { args: ['val', 'val'], power: 0, secs: 30 },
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
  'LABEL',
  'JMP',
  'JMPIF',
  'PIC',
  'AIR',
  'LAND',
];
export const MINE = ['a', 'b', 'c'] as const;
export const SENSORS = ['X', 'Y', 'L', 'D', 'P'] as const;
export type Mine = (typeof MINE)[number];
export type Sensor = (typeof SENSORS)[number];
export type Reg = Mine | Sensor;
export const CMPS = ['<', '>', '=', '≠'] as const;
export type Cmp = (typeof CMPS)[number];
export const LABELS = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H'] as const;
/** a sensor register before its first reading */
export const UNREAD = -1;
/** what LOOK sees ahead (L) */
export const AHEAD = { clear: 0, rock: 1, sand: 2, edge: 3 } as const;
export type Ahead = (typeof AHEAD)[keyof typeof AHEAD];

/** The longest listing, labels counted. */
export const MAX_LINES = 64;
/** The longest program text read. */
export const MAX_TEXT = 4000;
/** Numbers in a program: -9999 to 9999. */
export const MAX_NUMBER = 9999;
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

/** An operand as written: "@A" for a label. */
export const argText = (l: Line, k: number): string => (SPEC[l.op].args[k] === 'label' ? `@${l.args[k]}` : l.args[k]);
/** "JMPIF a < 3 @A", "@A:" */
export const lineText = (l: Line): string => (l.op === 'LABEL' ? `@${l.args[0]}:` : [l.op, ...l.args.map((_, k) => argText(l, k))].join(' '));
export const programText = (p: Program): string => p.map(lineText).join('\n');
/** Instructions, not counting labels. */
export const size = (p: Program): number => p.filter((l) => l.op !== 'LABEL').length;

/** The listing from text, one instruction a line (or split by ;). `error`: the first line (0 on) that doesn't read or
 *  uses what the kit hasn't got, -1 when all do; `program` has the lines before it. */
export function parse(text: string, kit?: Kit): { program: Program; error: number } {
  const program: Program = [];
  if (text.length > MAX_TEXT) return { program, error: 0 };
  const lines = text
    .split(/[\n;]/)
    .map((s) => s.trim())
    .filter(Boolean);
  if (lines.length > MAX_LINES) return { program, error: MAX_LINES };
  const jumps = !kit || kit.ops.has('JMP') || kit.ops.has('JMPIF');
  for (let k = 0; k < lines.length; k++) {
    const t = lines[k].replace(/:$/, '').split(/\s+/);
    if (/^@[A-H]$/i.test(t[0]) && t.length === 1) {
      if (!jumps) return { program, error: k };
      program.push({ op: 'LABEL', args: [t[0].slice(1).toUpperCase()] });
      continue;
    }
    const op = t[0].toUpperCase();
    if (!Object.hasOwn(SPEC, op) || op === 'LABEL' || (kit && !kit.ops.has(op as Op))) return { program, error: k };
    const spec = SPEC[op as Op].args;
    if (t.length - 1 !== spec.length) return { program, error: k };
    const args: string[] = [];
    for (let i = 0; i < spec.length; i++) {
      let v = t[i + 1];
      let ok: boolean;
      if (spec[i] === 'reg') {
        v = v.toLowerCase();
        ok = isMine(v);
      } else if (spec[i] === 'label') {
        v = v.replace(/^@/, '').toUpperCase();
        ok = (LABELS as readonly string[]).includes(v);
      } else if (spec[i] === 'cmp') {
        v = v === '!=' || v === '<>' ? '≠' : v === '==' ? '=' : v;
        ok = (CMPS as readonly string[]).includes(v);
      } else {
        if (/^[a-z]$/i.test(v)) v = /^[abc]$/i.test(v) ? v.toLowerCase() : v.toUpperCase();
        ok = /^-?\d{1,4}$/.test(v) || isMine(v) || (isSensor(v) && (!kit || kit.regs.has(v)));
        if (ok && /^-?\d+$/.test(v)) v = String(Number(v)); // (no -0, no leading zeros)
      }
      if (!ok) return { program, error: k };
      args.push(v);
    }
    program.push({ op: op as Op, args });
  }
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
}

/** Why a run stopped: the machine's own ('end' of the listing, a 'label' jumped to that isn't there, out of 'power',
 *  the 'edge' of the map, a 'rock' driven into, stuck in 'sand', too many steps: 'time'), or its runner's. */
export type Why = 'end' | 'label' | 'power' | 'edge' | 'rock' | 'sand' | 'time' | (string & {});

export interface Machine {
  pose: Pose;
  regs: Record<Reg, number>;
  /** the line it runs next */
  pc: number;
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
    regs: { a: regs.a ?? 0, b: regs.b ?? 0, c: regs.c ?? 0, X: start.x, Y: start.y, L: UNREAD, D: UNREAD, P: cap },
    pc: 0,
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
const value = (m: Machine, v: string): number => (/^-?\d+$/.test(v) ? Number(v) : m.regs[v as Reg]);
const compare = (a: number, c: string, b: number): boolean => (c === '<' ? a < b : c === '>' ? a > b : c === '=' ? a === b : a !== b);

/** Runs one instruction (labels are skipped); null when it has ended or ends now without running one. */
export function step(p: Program, m: Machine, g: Ground, maxCycles = MAX_CYCLES): Event | null {
  if (m.end) return null;
  while (m.pc < p.length && p[m.pc].op === 'LABEL') m.pc++;
  if (m.pc >= p.length) {
    halt(m, 'end');
    return null;
  }
  if (m.cycles >= maxCycles) {
    halt(m, 'time');
    return null;
  }
  const line = m.pc,
    ins = p[line],
    from = { ...m.pose },
    spec = SPEC[ins.op];
  if (m.regs.P < spec.power) {
    halt(m, 'power', m.regs.P);
    return null;
  }
  m.regs.P -= spec.power;
  m.used += spec.power;
  m.secs += spec.secs;
  m.cycles++;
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
      break;
    case 'RGT':
      m.pose = { ...m.pose, dir: ((m.pose.dir + 1) % 4) as Dir };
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
    case 'JMP':
    case 'JMPIF': {
      if (ins.op === 'JMP' || compare(value(m, ins.args[0]), ins.args[1], value(m, ins.args[2]))) {
        const to = ins.args[ins.args.length - 1];
        const target = p.findIndex((x) => x.op === 'LABEL' && x.args[0] === to);
        if (target < 0) halt(m, 'label');
        else m.pc = target;
      }
      break;
    }
    case 'LABEL':
    case 'LAND':
      break;
  }
  // (registers stay in a sane range whatever a loop adds up)
  if (ins.op === 'SET' || ins.op === 'ADD' || ins.op === 'SUB' || ins.op === 'INC' || ins.op === 'DEC')
    m.regs[a0] = Math.max(-1_000_000, Math.min(1_000_000, m.regs[a0]));
  ev.to = { ...m.pose };
  return ev;
}
