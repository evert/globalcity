// The rover test yard's panel (docs/mars-rover.md): a click on the city's own yard opens it. A level's map and its tests,
// the registers, and the program as a listing beside it (under it on a phone), Run, Step, Stop; solved, the program goes
// to the server, which runs it on every test before it unlocks the level's instructions for the city's Mars rover.
// Rebuilt from the prototype (tools/prototype/mars-rover/game.ts, branch mars-rover). Programs being written are kept in
// the browser, solved ones on the server.
import {
  CMPS,
  LABELS,
  LEVELS,
  MINE,
  OPS,
  SPEC,
  copy,
  firmware,
  fits,
  judge,
  kitOf,
  levelById,
  levelOpen,
  parse,
  programText,
  readable,
  size,
  startRun,
  yardStep,
  type Event,
  type Level,
  type Line,
  type Op,
  type Program,
  type Reg,
  type Score,
  type YardRun,
} from '@globalcity/shared';
import type { Actions } from './actions.ts';
import { versioned } from './assets.ts';
import type { Panels } from './panels.ts';
import { CELL, ML, MT, Painter, loadArt, midX, midY, type Anim } from './roverpaint.ts';
import type { AppState } from './state.ts';

const T = copy.roverYard.panel;
const DRAFTS_KEY = 'globalcity.roverYard';
/** a phone: the program under the map */
const NARROW = '(max-width: 760px)';
const ROW = 26;
/** how long each instruction shows (ms), at 1× */
const MS: Partial<Record<Op, number>> = { FWD: 330, BCK: 330, LFT: 160, RGT: 160, DRL: 700, LOOK: 300, WAIT: 260 };

function el(tag: string, cls = '', ...kids: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}
/** A text: each `register` in backticks becomes a register, coloured as in the boxes over the listing; `@A` a label,
 *  in its colour. */
function rich(cls: string, text: string): HTMLElement {
  const parts = text.split('`');
  return el(
    cls ? 'div' : 'span',
    cls,
    ...parts.map((p, i) =>
      i % 2 === 0 ? p : p.startsWith('@') ? el('span', `lab l${p.slice(1)}`, p.slice(1)) : el('span', `ry-var${(MINE as readonly string[]).includes(p) ? '' : ' ro'}`, p),
    ),
  );
}
function button(cls: string, text: string, on: () => void, off = false, label = ''): HTMLButtonElement {
  const b = el('button', cls, text) as HTMLButtonElement;
  b.type = 'button';
  b.onclick = on;
  b.disabled = off;
  if (label) b.setAttribute('aria-label', label);
  return b;
}
const opName = (o: Op): string => copy.roverYard.ops[o];
/** each instruction's picture: a strip of them in OPS order (art/prototype/mars/roverops.py) */
function opIcon(o: Op): HTMLElement {
  const e = el('span', 'ry-icon');
  e.style.backgroundImage = `url(${versioned('/assets/rover-ops.png')})`;
  e.style.backgroundPosition = `${-32 * OPS.indexOf(o)}px 0`;
  return e;
}
/** the colour of a line's dot, by what it does (as the Venus lander's jobs) */
const KIND: Record<Op, string> = {
  FWD: 'move',
  BCK: 'move',
  LFT: 'move',
  RGT: 'move',
  LOOK: 'look',
  DRL: 'drill',
  WAIT: 'wait',
  SET: 'sum',
  ADD: 'sum',
  SUB: 'sum',
  INC: 'sum',
  DEC: 'sum',
  LABEL: 'jump',
  JMP: 'jump',
  JMPIF: 'jump',
};
/** A line in words, its registers and labels in backticks for rich(): "Jump to `@A` if `a` > 0". */
function lineWords(l: Line): string {
  const a = l.args.map((v, k) => {
    const kind = SPEC[l.op].args[k];
    return kind === 'label' ? `\`@${v}\`` : kind === 'cmp' || /^-?\d+$/.test(v) ? v : `\`${v}\``;
  });
  const say = (copy.roverYard.line as Partial<Record<Op, (...s: string[]) => string>>)[l.op];
  return say ? say(...a) : opName(l.op);
}
/** why a run stopped, in words */
function whyText(why: string, n?: number): string {
  const w = copy.roverYard.why;
  if (why === 'power') return w.power(n ?? 0);
  return Object.hasOwn(w, why) ? (w[why as Exclude<keyof typeof w, 'power'>] as string) : why;
}

interface Drafts {
  level: number;
  programs: Record<number, string>;
}

export class RoverYardPanel {
  readonly root: HTMLElement;
  private readonly title = el('span', 'ry-lname');
  private readonly goal = el('section', 'ry-goal');
  /** the level's tip, closed each time a level opens */
  private readonly tipText = el('div', 'ry-tiptext');
  private readonly tip = el('details', 'ry-tip', el('summary', '', T.tip), this.tipText) as HTMLDetailsElement;
  private readonly tabs = el('div', 'ry-tabs');
  private readonly stage = el('div', 'ry-stage');
  private readonly view = el('canvas', 'ry-view') as HTMLCanvasElement;
  private readonly result = el('section', 'ry-result hidden');
  private readonly regs = el('div', 'ry-regs');
  private readonly listingBox = el('div', 'ry-listing');
  private readonly text = el('textarea', 'ry-text hidden') as HTMLTextAreaElement;
  private readonly editorBox = el('div', 'ry-editor');
  private readonly paletteBox = el('div', 'ry-palette');
  private readonly count = el('span', 'ry-count');
  private readonly textBtn: HTMLButtonElement;
  private readonly runBtn: HTMLButtonElement;
  private readonly stepBtn: HTMLButtonElement;
  private readonly stopBtn: HTMLButtonElement;
  private readonly speedBtn: HTMLButtonElement;
  private readonly picker = el('div', 'ry-picker hidden');
  private readonly g: CanvasRenderingContext2D;

  private drafts: Drafts = { level: 1, programs: {} };
  private level: Level = LEVELS[0];
  private program: Program = [];
  private sel = -1;
  private test = 0;
  private painter!: Painter;
  private run!: YardRun;
  /** running: 'run' plays on by itself, 'step' waits */
  private mode: '' | 'run' | 'step' = '';
  private fast = false;
  private anim: { ev: Event; t0: number; ms: number } | null = null;
  /** the way the picture faces: 1 east, -1 west */
  private face: 1 | -1 = 1;
  private marks: ('pass' | 'fail' | '')[] = [];
  private score: Score | null = null;
  private textMode = false;
  private pick = -1;
  /** the pause between a passed test and the next */
  private waiting = 0;
  private frameId = 0;
  private ready = false;
  /** a level was picked, a program changed or run since the panel opened */
  private picked = true;

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly panels: Panels,
  ) {
    this.g = this.view.getContext('2d')!;
    const close = button('btn ghost round close', '×', () => this.panels.close(this.root), false, T.close);
    const levels = button('btn small', T.levels, () => this.togglePicker());
    this.textBtn = button('btn small', T.text, () => this.toggleText());
    this.runBtn = button('btn primary', T.run, () => this.start());
    this.stepBtn = button('btn', T.step, () => this.stepOnce());
    this.stopBtn = button('btn', T.stop, () => this.stop());
    this.speedBtn = button('btn', T.speedN(1), () => {
      this.fast = !this.fast;
      this.render();
    });
    this.speedBtn.setAttribute('aria-label', T.speed);
    this.stage.append(this.view);
    const head = el('div', 'ry-head', el('h2', '', T.title), this.title, el('span', 'ry-spacer'), levels);
    const left = el('div', 'ry-left', this.goal, this.tabs, this.stage, this.result);
    const prog = el(
      'section',
      'ry-prog',
      el('div', 'ry-row', el('strong', '', T.program), el('span', 'ry-spacer'), this.count, this.textBtn),
      this.regs,
      this.listingBox,
      this.text,
      this.editorBox,
      this.paletteBox,
      el('div', 'ry-row ry-controls', this.runBtn, this.stepBtn, this.stopBtn, el('span', 'ry-spacer'), this.speedBtn),
    );
    this.root = el('div', 'panel card hidden', close, head, el('div', 'ry-main', left, el('div', 'ry-right', prog)), this.picker);
    this.root.id = 'roverYard';
    this.text.spellcheck = false;
    this.text.setAttribute('autocapitalize', 'characters');
    this.text.addEventListener('input', () => this.readText(false));
    this.view.addEventListener('click', (e) => this.clickMap(e));
    this.picker.addEventListener('click', (e) => {
      if (e.target === this.picker) this.picker.classList.add('hidden');
    });
    this.root.addEventListener('keydown', (e) => this.key(e));
    this.panels.register(this.root, {
      onClose: () => {
        this.halt();
        cancelAnimationFrame(this.frameId);
        this.frameId = 0;
      },
    });
    try {
      const d = JSON.parse(localStorage.getItem(DRAFTS_KEY) ?? 'null') as Drafts | null;
      if (d && typeof d.level === 'number' && d.programs && typeof d.programs === 'object') this.drafts = d;
    } catch {
      /* (no drafts) */
    }
    state.on('roverYard', () => {
      if (!this.isOpen) return;
      // (the city's progress came in after the panel opened, before anything was done in it: start where it's left)
      if (this.ready && !this.picked && !this.mode && !this.anim) this.beginWhereLeft();
      else this.render();
    });
    addEventListener('resize', () => {
      if (this.isOpen) this.fit();
    });
  }

  get isOpen(): boolean {
    return this.panels.isOpen(this.root);
  }
  /** Open it on the level last played (or the first still open). */
  open(): void {
    this.actions.askRoverYard();
    this.panels.open(this.root);
    loadArt(() => {
      this.ready = true;
      this.beginWhereLeft();
      if (!this.frameId) this.frameId = requestAnimationFrame((t) => this.frame(t));
    });
  }

  /** The level last played while it's still unsolved, else the first one still to solve. */
  private beginWhereLeft(): void {
    const id = this.drafts.level,
      next = LEVELS.find((l) => this.isLevelOpen(l.id) && !Object.hasOwn(this.solved, l.id))?.id ?? LEVELS[LEVELS.length - 1].id;
    this.begin(this.isLevelOpen(id) && !Object.hasOwn(this.solved, id) ? id : next);
    this.picked = false;
  }

  // --- what is kept ------------------------------------------------------------------------------------------------------
  private get solved(): Record<number, { size: number; cycles: number; power: number; program: string }> {
    return this.state.roverYard?.solved ?? {};
  }
  private isLevelOpen(id: number): boolean {
    return levelOpen(id, (k) => Object.hasOwn(this.solved, k));
  }
  private save(): void {
    this.picked = true;
    // (in the text view, what is typed, even if it doesn't read yet)
    this.drafts.programs[this.level.id] = this.textMode ? this.text.value : programText(this.program);
    try {
      localStorage.setItem(DRAFTS_KEY, JSON.stringify(this.drafts));
    } catch {
      /* (it plays without) */
    }
  }

  // --- a level -----------------------------------------------------------------------------------------------------------
  private begin(id: number): void {
    this.halt();
    this.level = levelById(id) ?? LEVELS[0];
    this.drafts.level = this.level.id;
    const text = this.drafts.programs[this.level.id] ?? this.solved[this.level.id]?.program ?? '';
    const read = parse(text, kitOf(this.level.id));
    this.program = read.program;
    this.sel = this.program.length - 1;
    // (a program kept from before an instruction changed, that no longer reads: shown as the text it is, to fix)
    if (read.error >= 0) this.textMode = true;
    this.test = 0;
    this.marks = this.level.tests.map(() => '');
    this.score = null;
    this.pick = -1;
    this.tip.open = false;
    if (this.textMode) this.text.value = read.error >= 0 ? text : programText(this.program);
    this.text.classList.toggle('error', read.error >= 0);
    this.loadTest();
    this.save();
    this.fit();
    this.render();
  }
  /** The shown test's map and a fresh run on it. */
  private loadTest(): void {
    const t = this.level.tests[this.test];
    this.painter = new Painter(this.level, t);
    this.run = startRun(t);
    this.face = this.run.m.pose.dir === 3 ? -1 : 1;
    this.painter.sync(this.run);
  }
  /** Stops what runs, back to the shown test's start. */
  private halt(): void {
    this.mode = '';
    this.anim = null;
    clearTimeout(this.waiting);
    this.waiting = 0;
  }
  private reset(): void {
    this.halt();
    if (this.ready) this.loadTest();
  }

  // --- running -----------------------------------------------------------------------------------------------------------
  private get over(): boolean {
    return !fits(this.level, this.program);
  }
  private advance(): void {
    if (this.run.m.end) return this.finish();
    const ev = yardStep(this.level, this.level.tests[this.test], this.program, this.run);
    if (!ev) return this.finish();
    this.anim = { ev, t0: performance.now(), ms: (MS[ev.op] ?? 90) / (this.fast ? 5 : 1) };
    this.render();
  }
  private finish(): void {
    this.anim = null;
    this.marks[this.test] = this.run.m.end === 'pass' ? 'pass' : 'fail';
    if (this.run.m.end !== 'pass') {
      this.mode = '';
      return this.render();
    }
    // on with the next test not yet passed, on its own map
    const n = this.level.tests.length;
    let next = -1;
    for (let d = 1; d < n && next < 0; d++) if (this.marks[(this.test + d) % n] !== 'pass') next = (this.test + d) % n;
    if (next >= 0) {
      if (!this.mode) this.mode = 'run';
      this.render();
      this.waiting = window.setTimeout(
        () => {
          this.waiting = 0;
          this.test = next;
          this.pick = -1;
          this.loadTest();
          this.render();
          if (this.mode === 'run') this.advance();
        },
        this.fast ? 300 : 900,
      );
      return;
    }
    this.mode = '';
    this.score = judge(this.level, this.program);
    this.marks = this.score.pass.map((p) => (p ? 'pass' : 'fail'));
    if (this.score.pass.every(Boolean)) this.actions.solveYard(this.level.id, programText(this.program));
    this.save();
    this.render();
  }
  private start(): void {
    if (this.over || !this.program.length) return;
    if (this.mode === '' || this.run.m.end) this.reset();
    this.score = null;
    this.mode = 'run';
    this.picked = true;
    if (!this.anim && !this.waiting) this.advance();
    this.render();
  }
  private stepOnce(): void {
    if (this.over || !this.program.length || this.anim || this.waiting) return;
    if (this.mode === '' || this.run.m.end) {
      this.reset();
      this.score = null;
    }
    this.mode = 'step';
    this.picked = true;
    this.advance();
  }
  private stop(): void {
    this.reset();
    this.render();
  }

  // --- the listing ---------------------------------------------------------------------------------------------------------
  private listing(): void {
    const p = this.program;
    const running = this.mode !== '' || this.anim ? (this.anim ? this.anim.ev.line : this.run.m.pc) : -1;
    const rows = p.map((l, i) => {
      const row = el('div', `ry-line${i === this.sel ? ' sel' : ''}${i === running ? ' now' : ''}${l.op === 'LABEL' ? ' label' : ''}`);
      const power = SPEC[l.op].power;
      row.append(
        el('span', 'num', String(i + 1)),
        el('span', `ry-dot k-${KIND[l.op]}`),
        rich('', lineWords(l)),
        el('span', 'ry-spacer'),
        el('span', 'small muted', power ? T.wh(power) : ''),
      );
      row.onclick = () => {
        if (this.mode) return;
        this.sel = this.sel === i ? -1 : i;
        this.render();
      };
      return row;
    });
    // where it ends: insert here
    const end = el(
      'div',
      `ry-line end${this.sel === -1 || this.sel >= p.length ? ' sel' : ''}`,
      el('span', 'num', String(p.length + 1)),
      el('span', 'muted', p.length ? '' : '…'),
    );
    end.onclick = () => {
      if (this.mode) return;
      this.sel = p.length;
      this.render();
    };
    // the jumps: arcs in the margin from each jump to its label
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'arcs');
    svg.setAttribute('width', '30');
    svg.setAttribute('height', String((p.length + 1) * ROW));
    const jumps = p
      .map((l, i) => ({ l, i, to: l.op === 'JMP' || l.op === 'JMPIF' ? p.findIndex((x) => x.op === 'LABEL' && x.args[0] === l.args[l.args.length - 1]) : -2 }))
      .filter((j) => j.to !== -2)
      .sort((a, b) => Math.abs(a.i - a.to) - Math.abs(b.i - b.to));
    jumps.forEach((j, k) => {
      if (j.to < 0) return;
      const x = 26 - Math.min(5, k) * 4,
        y1 = j.i * ROW + ROW / 2,
        y2 = j.to * ROW + ROW / 2,
        lab = j.l.args[j.l.args.length - 1];
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', `M30 ${y1} H${x} V${y2} H27`);
      path.setAttribute('class', `arc l${lab}${j.i === this.sel ? ' on' : ''}`);
      const head = document.createElementNS(NS, 'path');
      head.setAttribute('d', `M30 ${y2} l-4 -3 v6 z`);
      head.setAttribute('class', `head l${lab}`);
      svg.append(path, head);
    });
    this.listingBox.replaceChildren(svg, ...rows, end);
    // (the line running kept in sight, in the listing alone: the page stays where it is)
    const row = running >= 0 ? rows[running] : undefined;
    if (row) {
      const box = this.listingBox,
        top = row.offsetTop,
        bottom = top + row.offsetHeight;
      if (top < box.scrollTop) box.scrollTop = top - ROW;
      else if (bottom > box.scrollTop + box.clientHeight) box.scrollTop = bottom - box.clientHeight + ROW;
    }
  }
  private options(kind: string): string[] {
    if (kind === 'reg') return [...MINE];
    if (kind === 'cmp') return [...CMPS];
    if (kind === 'label') return [...LABELS];
    return [...readable(this.level.id), ...Array.from({ length: 17 }, (_, k) => String(k - 1))];
  }
  private editor(): void {
    const l = this.program[this.sel];
    if (!l || this.mode) return void this.editorBox.replaceChildren();
    const parts: HTMLElement[] = [el('span', 'op', opName(l.op))];
    SPEC[l.op].args.forEach((kind, k) => {
      const s = el('select', `ry-pick${kind === 'label' ? ' lab' : ''}`) as HTMLSelectElement;
      const have = LABELS.filter((x) => this.program.some((p) => p.op === 'LABEL' && p.args[0] === x));
      const opts = kind === 'label' && l.op !== 'LABEL' && have.length ? have : this.options(kind);
      // (a number typed in the text that isn't in the list stays)
      if (!opts.includes(l.args[k])) opts.push(l.args[k]);
      for (const o of opts) s.append(new Option(kind === 'label' ? `@${o}` : o, o));
      s.value = l.args[k];
      s.onchange = () => {
        l.args[k] = s.value;
        this.changed();
      };
      parts.push(s);
    });
    const move = (d: number): void => {
      const j = this.sel + d;
      if (j < 0 || j >= this.program.length) return;
      [this.program[this.sel], this.program[j]] = [this.program[j], this.program[this.sel]];
      this.sel = j;
      this.changed();
    };
    parts.push(
      el('span', 'ry-spacer'),
      button('btn small', '↑', () => move(-1), false, T.moveUp),
      button('btn small', '↓', () => move(1), false, T.moveDown),
      button('btn small danger', '✕', () => this.remove(), false, T.remove),
    );
    this.editorBox.replaceChildren(el('div', 'ry-edit', ...parts));
  }
  private remove(): void {
    if (this.sel < 0 || this.sel >= this.program.length) return;
    this.program.splice(this.sel, 1);
    this.sel = Math.min(this.sel, this.program.length - 1);
    this.changed();
  }
  private insert(op: Op): void {
    const have = this.program.filter((p) => p.op === 'LABEL').map((p) => p.args[0]);
    const args = SPEC[op].args.map((kind) => {
      if (kind === 'reg') return 'a';
      if (kind === 'cmp') return '>';
      if (kind === 'val') return '0';
      if (op === 'LABEL') return LABELS.find((x) => !have.includes(x)) ?? 'A';
      return have[have.length - 1] ?? 'A';
    });
    if (op === 'JMPIF') args[0] = 'a';
    const at = this.sel < 0 || this.sel >= this.program.length ? this.program.length : this.sel + 1;
    this.program.splice(at, 0, { op, args });
    this.sel = at;
    this.changed();
  }
  private palette(): void {
    const kit = kitOf(this.level.id);
    const jumps = kit.ops.has('JMP') || kit.ops.has('JMPIF');
    this.paletteBox.replaceChildren(
      ...OPS.filter((o) => kit.ops.has(o) || (o === 'LABEL' && jumps)).map((o) => {
        const b = button(`ry-add${this.level.adds.includes(o) ? ' new' : ''}`, '', () => this.insert(o), !!this.mode);
        b.append(opIcon(o), el('span', '', opName(o), el('span', 'small muted', T.wh(SPEC[o].power))));
        return b;
      }),
    );
  }
  private changed(): void {
    this.score = null;
    this.marks = this.level.tests.map(() => '');
    this.save();
    this.render();
  }
  private toggleText(): void {
    if (this.mode) return;
    this.textMode = !this.textMode;
    if (this.textMode) {
      this.text.value = programText(this.program);
      this.text.focus();
    } else this.readText(true);
    this.render();
  }
  private readText(done: boolean): void {
    const r = parse(this.text.value, kitOf(this.level.id));
    this.text.classList.toggle('error', r.error >= 0);
    if (r.error >= 0) return this.save();
    this.program = r.program;
    if (done) {
      this.sel = this.program.length - 1;
      return this.changed();
    }
    this.score = null;
    this.marks = this.level.tests.map(() => '');
    this.save();
    this.counter();
  }
  private key(e: KeyboardEvent): void {
    if (e.key === 'Escape' && !this.picker.classList.contains('hidden')) {
      this.picker.classList.add('hidden');
      e.stopPropagation();
      return;
    }
    if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || this.mode || this.textMode) return;
    if (e.key === 'ArrowUp') this.sel = Math.max(0, this.sel - 1);
    else if (e.key === 'ArrowDown') this.sel = Math.min(this.program.length, this.sel + 1);
    else if (e.key === 'Delete' || e.key === 'Backspace') return void (this.remove(), e.preventDefault());
    else return;
    e.preventDefault();
    this.render();
  }

  // --- the panel -----------------------------------------------------------------------------------------------------------
  /** what the shown test did: "Test 2 · Stopped: rock", "Test 1 ✓", "Solved" */
  private status(): HTMLElement {
    const many = this.level.tests.length > 1,
      name = many ? T.testN(this.test + 1) : '',
      m = this.run.m;
    if (this.score?.pass.every(Boolean)) return el('span', 'ry-status good', T.solved);
    if (m.end === 'fail') return el('span', 'ry-status bad', many ? `${name} · ${whyText(m.why, m.whyN)}` : whyText(m.why, m.whyN));
    if (m.end === 'pass') return el('span', 'ry-status good', `${name} ✓`);
    return el('span', 'ry-status muted', this.mode ? name : '');
  }
  private counter(): void {
    const c = size(this.program);
    this.count.textContent = this.level.max ? `${c}/${this.level.max}` : String(c);
    this.count.className = `ry-count${this.over ? ' bad' : ' muted'}`;
  }
  private render(): void {
    if (!this.ready) return;
    const l = this.level,
      t = l.tests[this.test],
      m = this.run.m;
    this.title.textContent = `${l.id} · ${l.name}`;
    // the goal, its limits, what it adds
    const facts: string[] = [];
    if (l.max) facts.push(T.maxInstructions(l.max));
    facts.push(T.battery(t.cap));
    const adds = [...l.adds.filter((o) => o !== 'LABEL' || !l.adds.includes('JMP')).map(opName), ...l.reads.map((r) => `\`${r}\``)];
    this.tipText.replaceChildren(rich('', l.tip));
    this.goal.replaceChildren(
      rich('ry-gtext', l.text),
      this.tip,
      el(
        'div',
        'ry-row ry-facts',
        el('span', 'muted', facts.join(' · ')),
        el('span', 'ry-spacer'),
        ...(adds.length ? [rich('ry-new', T.newOps(adds.join(', ')))] : []),
      ),
    );
    // the tests
    this.tabs.replaceChildren(
      ...(l.tests.length > 1
        ? [
            el('span', 'muted', T.test),
            ...l.tests.map((x, k) =>
              button(
                `ry-tab${k === this.test ? ' on' : ''} ${this.marks[k]}`,
                [String(k + 1), ...Object.entries(x.regs).map(([r, v]) => `${r}=${v}`)].join(' '),
                () => {
                  if (this.mode) return;
                  this.test = k;
                  this.pick = -1;
                  this.reset();
                  this.fit();
                  this.render();
                },
              ),
            ),
          ]
        : []),
      el('span', 'ry-spacer'),
      this.status(),
    );
    // registers
    const cell = (r: Reg): HTMLElement => el('span', `ry-reg${(MINE as readonly string[]).includes(r) ? '' : ' ro'}`, el('b', '', r), String(m.regs[r]));
    const info: HTMLElement[] = [el('div', 'ry-row ry-regline', ...readable(l.id).map(cell))];
    info.push(
      el(
        'div',
        'ry-row ry-small',
        el('span', '', el('span', 'muted', `${T.cycles} `), String(m.cycles)),
        el('span', 'ry-spacer'),
        el('span', '', el('span', 'muted', `${T.power} `), el('span', m.why === 'power' ? 'bad' : '', T.powerIs(m.used, kitOf(l.id).ops.has('WAIT') ? null : t.cap))),
      ),
    );
    if (this.pick >= 0) info.push(el('div', 'ry-row ry-small muted', T.tile(this.pick % t.w, Math.floor(this.pick / t.w))));
    this.regs.replaceChildren(...info);
    // solved
    if (this.score?.pass.every(Boolean)) {
      const s = this.score,
        b = this.solved[l.id];
      const row = (name: string, v: number, best: number | undefined, unit: (n: number) => string = String): HTMLElement =>
        el(
          'div',
          'ry-row',
          el('span', 'muted', name),
          el('span', 'ry-spacer'),
          el('span', 'ry-val', unit(v)),
          el('span', 'muted ry-best', best === undefined ? '' : T.best(unit(best))),
        );
      const next = levelById(l.id + 1);
      this.result.replaceChildren(
        el('div', 'ry-row', el('strong', 'ry-big good', T.solved)),
        row(T.instructions, s.size, b?.size),
        row(T.cycles, s.cycles, b?.cycles),
        row(T.power, s.power, b?.power, T.wh),
        next ? button('btn primary ry-wide', T.next(next.name), () => this.begin(next.id), !this.isLevelOpen(next.id)) : el('div', 'muted', T.lastLevel),
      );
      this.result.classList.remove('hidden');
    } else this.result.classList.add('hidden');
    // the program
    this.counter();
    if (!this.textMode) this.listing();
    this.editor();
    this.palette();
    const busy = this.mode === 'run';
    this.runBtn.disabled = this.over || !this.program.length || busy;
    this.stepBtn.disabled = this.over || !this.program.length || busy || !!this.anim || !!this.waiting;
    this.stopBtn.disabled = !this.mode && !m.end && m.cycles === 0;
    this.speedBtn.textContent = T.speedN(this.fast ? 5 : 1);
    this.textBtn.classList.toggle('on', this.textMode);
    this.textBtn.disabled = !!this.mode;
    this.listingBox.classList.toggle('hidden', this.textMode);
    this.text.classList.toggle('hidden', !this.textMode);
    if (!this.picker.classList.contains('hidden')) this.levelGrid();
  }

  // --- the levels ------------------------------------------------------------------------------------------------------------
  private togglePicker(): void {
    this.levelGrid();
    this.picker.classList.toggle('hidden');
  }
  private levelGrid(): void {
    const items = LEVELS.map((l) => {
      const b = this.solved[l.id],
        ok = this.isLevelOpen(l.id);
      const btn = button(
        `ry-lvl${l.id === this.level.id ? ' on' : ''}${b ? ' solved' : ''}`,
        '',
        () => {
          this.picker.classList.add('hidden');
          this.begin(l.id);
        },
        !ok,
      );
      btn.append(
        el('b', '', String(l.id)),
        el('span', 'ry-lvlname', l.name),
        el('span', 'ry-lbest', b ? `${b.size} · ${b.cycles} · ${T.wh(b.power)}` : ok ? '' : T.locked),
      );
      return btn;
    });
    // what the city's rover can use: the instructions and registers of the levels solved
    const kit = firmware(Object.keys(this.solved).map(Number));
    const have = [...OPS.filter((o) => o !== 'LABEL' && kit.ops.has(o)).map(opName), ...[...kit.regs].map((r) => `\`${r}\``)];
    this.picker.replaceChildren(
      el(
        'section',
        'panel ry-levels',
        el('div', 'ry-row', el('strong', '', T.levels), el('span', 'ry-spacer'), el('span', 'muted ry-small', T.scoreKey)),
        el('div', 'ry-grid', ...items),
        el('div', 'ry-row ry-firmware', el('span', 'muted', T.firmware), rich('', have.join(', ') || '–')),
      ),
    );
  }

  // --- sizes and drawing -------------------------------------------------------------------------------------------------------
  private fit(): void {
    if (!this.ready) return;
    const p = this.painter;
    this.view.width = p.w;
    this.view.height = p.h;
    const narrow = matchMedia(NARROW).matches;
    const room = Math.max(200, (this.stage.clientWidth || (narrow ? innerWidth - 20 : 640)) - 2);
    let k = room / p.w;
    // (whole pixels where there's room; a wide map on a phone a little smaller than its art)
    if (k >= 2) k = Math.min(4, Math.floor(k));
    this.view.style.width = `${Math.floor(p.w * k)}px`;
    this.view.style.height = `${Math.floor(p.h * k)}px`;
  }
  private frame(now: number): void {
    this.frameId = 0;
    if (!this.isOpen) return;
    const m = this.run.m;
    const a: Anim = { x: midX(m.pose.x), y: midY(m.pose.y), dir: m.pose.dir, face: this.face, sunk: m.why === 'sand' };
    if (this.anim) {
      const share = Math.min(1, (now - this.anim.t0) / this.anim.ms),
        ev = this.anim.ev;
      if (ev.op === 'FWD' || ev.op === 'BCK') {
        const e = share * share * (3 - 2 * share);
        a.x = midX(ev.from.x) + (midX(ev.to.x) - midX(ev.from.x)) * e;
        a.y = midY(ev.from.y) + (midY(ev.to.y) - midY(ev.from.y)) * e;
        a.sunk = a.sunk && share > 0.85;
      } else if (ev.op === 'LFT' || ev.op === 'RGT') a.dir = share > 0.5 ? ev.to.dir : ev.from.dir;
      else if (ev.op === 'DRL' || ev.op === 'LOOK') {
        a.doing = ev.op === 'DRL' ? 'drill' : 'look';
        a.t = share;
      }
      if (share >= 1) {
        if (ev.to.dir === 1) this.face = 1;
        if (ev.to.dir === 3) this.face = -1;
        a.face = this.face;
        this.anim = null;
        this.painter.sync(this.run);
        if (m.end) this.finish();
        else if (this.mode === 'run') this.advance();
        else this.render();
      }
    }
    this.painter.draw(this.g, this.run, a, now, this.pick);
    this.frameId = requestAnimationFrame((t) => this.frame(t));
  }
  private clickMap(e: MouseEvent): void {
    const b = this.view.getBoundingClientRect(),
      t = this.level.tests[this.test];
    const x = Math.floor((((e.clientX - b.left) / b.width) * this.painter.w - ML) / CELL),
      y = Math.floor((((e.clientY - b.top) / b.height) * this.painter.h - MT) / CELL);
    const i = x >= 0 && y >= 0 && x < t.w && y < t.h ? y * t.w + x : -1;
    this.pick = i === this.pick ? -1 : i;
    this.render();
  }

  /** For the screenshots and checks: a program as text, run fast. */
  debug(): unknown {
    return {
      begin: (id: number) => this.begin(id),
      setText: (s: string) => {
        this.program = parse(s, kitOf(this.level.id)).program;
        this.sel = -1;
        this.changed();
      },
      run: () => this.start(),
      fast: () => (this.fast = true),
      test: (k: number) => {
        this.test = k;
        this.reset();
        this.render();
      },
      line: (l: Line) => l,
    };
  }
}
