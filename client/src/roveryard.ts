// The rover test yard's panel (docs/mars-rover.md): a click on the city's own yard opens it, on the overview of its
// levels (Basic Movement, Advanced Controls), a click on a level opens it. A level's map and its tests,
// the registers, and the program as a listing beside it (under it on a phone), Send, Step, Stop; solved, the program
// goes to the server, which runs it on every test before it unlocks the level's instructions for the city's Mars rover.
// Send works as the Mars rover's (marspanel.ts): the program takes 5 s to reach the rover, its status block
// (linkstatus.ts) counting down, then the rover runs it; the listing can be changed meanwhile, which changes nothing
// sent. Step and Stop are at once.
// Rebuilt from the prototype (tools/prototype/mars-rover/game.ts, branch mars-rover). Programs being written are kept in
// the browser, solved ones on the server.
import {
  CMPS,
  LABELS,
  KEYS,
  LEVELS,
  MINE,
  MEMORY_BY_LEVEL,
  OPS,
  ROVER_BASE,
  SPEC,
  copy,
  fits,
  judge,
  kitHas,
  kitOf,
  levelById,
  levelGroups,
  levelOpen,
  parse,
  programText,
  readable,
  roverKit,
  roverMemory,
  SANDBOX,
  SENSORS,
  emptySandbox,
  paintSandbox,
  placeRover,
  sandboxTest,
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
  type YardBoard,
  type YardBoardRow,
  type YardKey,
  type Kit,
  type SandboxMap,
  type YardRun,
  type YardTest,
  YARD_KEYS,
} from '@globalcity/shared';
import { versioned } from './assets.ts';
import { LinkStatus } from './linkstatus.ts';
import { linkView, type Link } from './marsprogram.ts';
import type { Panels } from './panels.ts';
import { CELL, ML, MT, Painter, loadArt, midX, midY, type Anim } from './roverpaint.ts';
import { insertLine, moved, nudged, removeLine, spanOf } from './roveredit.ts';
import type { YardHost } from './roverhost.ts';
import { ProgramShelf, clearButton, type ShelfHost } from './roverprograms.ts';
import { ROW, drawListing, numberedText, showTextError, valueField } from './roverlisting.ts';
import { button, codeField, elc as el } from './dom.ts';

const T = copy.roverYard.panel;
/** How long a program sent takes to reach the rover (ms): Mars' light time, made short. */
export const YARD_DELAY_MS = 5000;
/** a phone: the program under the map */
const NARROW = '(max-width: 760px)';
/** how long a level just solved, and the one it opened, light up in the overview (ms; as the CSS's ry-flash) */
const FLASH_MS = 2400;
/** how long each instruction shows (ms), at 1× */
const MS: Partial<Record<Op, number>> = { FWD: 330, BCK: 330, LFT: 160, RGT: 160, DRL: 700, LOOK: 300, PIC: 600, AIR: 700, WAIT: 260 };
/** the rover levels' own page: a level's map at most this many times its art's size */
const PAGE_MAX_K = 6;
/** the program's column in the sandbox, at its narrowest (px; style.css) */
const PROG_MIN = 420;
/** the sandbox's map tools */
type Tool = 'rock' | 'sand' | 'erase' | 'rover';
const TOOLS: readonly Tool[] = ['rock', 'sand', 'erase', 'rover'];
/** how long after the last change to the sandbox's map it is sent to be kept (ms) */
const KEEP_MS = 1500;

/** A text: each `register` in backticks becomes a register, coloured as in the boxes over the listing; `@A` a label,
 *  in its colour. */
/** Button b as the sandbox's: the rover on its ground, then `label` (the picture once the rover's art is loaded). */
export function withSandboxIcon(b: HTMLElement, label: string): void {
  b.classList.add('ry-sbbtn');
  b.replaceChildren(label);
  loadArt(() => {
    const c = new Painter(SANDBOX, sandboxTest(emptySandbox())).icon(0, 0, 'rover');
    c.className = 'ry-sbicon';
    b.prepend(c);
  });
}
/** A register as shown: the battery as 🔋, the rest by their letter (the text of a program keeps P). */
export const regLabel = (r: string): string => (r === 'P' ? '🔋' : r);
/** Element e, a register r drawn: what r holds as its tooltip. */
export function regTip<E extends HTMLElement>(e: E, r: string): E {
  const tips = copy.roverYard.regs as Record<string, string>;
  if (Object.hasOwn(tips, r)) e.title = tips[r];
  return e;
}
export function rich(cls: string, text: string): HTMLElement {
  const parts = text.split('`');
  return el(
    cls ? 'div' : 'span',
    cls,
    ...parts.map((p, i) =>
      i % 2 === 0
        ? p
        : p.startsWith('@')
          ? el('span', `lab l${p.slice(1)}`, p.slice(1))
          : regTip(el('span', `ry-var${(MINE as readonly string[]).includes(p) ? '' : ' ro'}`, regLabel(p)), p),
    ),
  );
}
export const opName = (o: Op): string => copy.roverYard.ops[o];
/** each instruction's picture: a strip of them in OPS order (art/prototype/mars/roverops.py) */
export function opIcon(o: Op): HTMLElement {
  const e = el('span', 'ry-icon');
  e.style.backgroundImage = `url(${versioned('/assets/rover-ops.png')})`;
  e.style.backgroundPosition = `${-32 * OPS.indexOf(o)}px 0`;
  return e;
}
/** A line in words, its registers and labels in backticks for rich(): "Jump to `@A` if `a` > 0". */
export function lineWords(l: Line): string {
  const a = l.args.map((v, k) => {
    const kind = SPEC[l.op].args[k];
    return kind === 'label' ? `\`@${v}\`` : kind === 'cmp' || /^-?\d+$/.test(v) ? v : `\`${v}\``;
  });
  const say = (copy.roverYard.line as Partial<Record<Op, (...s: string[]) => string>>)[l.op];
  return say ? say(...a) : opName(l.op);
}
/** why a run stopped, in words */
export function whyText(why: string, n?: number): string {
  const w = copy.roverYard.why;
  if (why === 'power') return w.power(n ?? 0);
  return Object.hasOwn(w, why) ? (w[why as Exclude<keyof typeof w, 'power'>] as string) : why;
}

/** A line or a key being dragged: a line to move (out of the listing: removed), a key to insert where it's dropped. */
interface Drag {
  what: { line: number } | { op: Op };
  id: number;
  src: HTMLElement;
  touch: boolean;
  /** where it was pressed, where the pointer is */
  x0: number;
  y0: number;
  x: number;
  y: number;
  /** moved far enough (or held, on a touch screen): it's a drag, not a click */
  live: boolean;
  /** the touch screen's hold */
  timer: number;
  raf: number;
  ghost: HTMLElement | null;
  mark: HTMLElement | null;
  /** where in the ghost it's held */
  gx: number;
  gy: number;
  /** where it would land: before line `gap`; `out` off the listing */
  gap: number;
  out: boolean;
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
  private readonly textErr = el('div', 'ry-texterr hidden');
  private readonly textBox = numberedText(this.text);
  private readonly editorBox = el('div', 'ry-editor');
  private readonly paletteBox = el('div', 'ry-palette');
  private readonly count = el('span', 'ry-count');
  private readonly textBtn: HTMLButtonElement;
  private readonly sendBtn: HTMLButtonElement;
  /** a program on its way, or running, over the buttons (as on Mars) */
  private readonly linkBox = new LinkStatus((k, now) => linkView(k, now, T.toRover), false);
  private readonly stepBtn: HTMLButtonElement;
  private readonly stopBtn: HTMLButtonElement;
  private readonly speedBtn: HTMLButtonElement;
  /** the overview of the levels, shown on opening and between levels */
  private readonly overBox = el('div', 'ry-over');
  private readonly main: HTMLElement;
  private readonly backBtn: HTMLButtonElement;
  private readonly g: CanvasRenderingContext2D;

  private drafts: Drafts = { level: 1, programs: {} };
  /** the mayor's stored programs: in the sandbox under its map, in a level over the program (Programs opens it) */
  private readonly shelf: ProgramShelf;
  private readonly shelfBtn: HTMLButtonElement;
  private readonly clearBtn = clearButton(() => this.clear());
  private shelfOpen = false;
  private readonly left: HTMLElement;
  private readonly prog: HTMLElement;
  /** the sandbox open (full screen) rather than a level */
  private sandbox = false;
  /** its map as last edited here (null: none yet, the server's is taken), its test, the tool picked */
  private sbMap: SandboxMap | null = null;
  /** ...edited here since the page opened (else the server's is shown, as it comes) */
  private sbEdited = false;
  private sbTest: YardTest | null = null;
  private tool: Tool = 'rock';
  private readonly toolsBox = el('section', 'ry-tools');
  private toolIcons: Partial<Record<Tool, HTMLCanvasElement>> = {};
  /** the map's changes not yet sent to be kept */
  private keepTimer = 0;
  /** painting with the pointer: its id and the last tile painted */
  private painting: { id: number; x: number; y: number } | null = null;
  /** the overview shown, or a level */
  private onOverview = true;
  /** on the overview: the level whose leaderboard is shown instead of the list (0: the list) */
  private boardLevel = 0;
  /** the leaderboard's score shown */
  private boardKey: YardKey = 'size';
  /** a board opened from its rank: shown, once it comes, on the score that rank is from */
  private boardBest = false;
  /** a level just solved, and the level it opened (0: none): lit up in the overview, from `at` (0: not shown yet) */
  private fresh: { solved: number; opened: number; at: number } | null = null;
  private level: Level = LEVELS[0];
  private program: Program = [];
  private sel = -1;
  private test = 0;
  private painter!: Painter;
  private run!: YardRun;
  /** running: 'run' plays on by itself, 'step' waits */
  private mode: '' | 'run' | 'step' = '';
  /** a program sent, on its way to the rover: what was sent, when, and when it arrives (Date.now ms) */
  private uplink: { program: Program; sent: number; arrives: number } | null = null;
  /** when the program running arrived, if it was sent (0: stepped, or nothing runs) */
  private since = 0;
  /** what runs: the program sent, or (stepping) the listing */
  private ran: Program = [];
  private fast = false;
  private anim: { ev: Event; t0: number; ms: number } | null = null;
  /** the way the picture faces: 1 east, -1 west */
  private face: 1 | -1 = 1;
  private marks: ('pass' | 'fail' | '')[] = [];
  private score: Score | null = null;
  private textMode = false;
  /** the tile picked (a level), or under the pointer (the sandbox) */
  private pick = -1;
  /** the pause between a passed test and the next */
  private waiting = 0;
  private frameId = 0;
  private ready = false;
  private drag: Drag | null = null;
  /** a drag just ended: the click that follows it isn't one */
  private noClick = false;

  /** its head: the way back, the title, the level's name, the sandbox's button */
  readonly head: HTMLElement;

  constructor(
    private readonly host: YardHost,
    private readonly panels: Panels,
    /** the rover levels' own page (rover.ts): the whole window, nothing to close it */
    private readonly page = false,
  ) {
    this.g = this.view.getContext('2d')!;
    const close = button('btn ghost round close', '×', () => this.panels.close(this.root), false, T.close);
    this.backBtn = button('btn ghost round ry-back', '←', () => this.showOverview(), false, T.back);
    this.textBtn = button('btn small', T.text, () => this.toggleText());
    this.shelfBtn = button('btn small', copy.roverYard.programs.title, () => {
      this.shelfOpen = !this.shelfOpen;
      this.render();
    });
    const shelf: ShelfHost = {
      text: () => this.keepText(),
      load: (text) => this.load(text),
      close: () => {
        this.shelfOpen = false;
        this.render();
      },
      closable: () => !this.sandbox,
    };
    this.shelf = new ProgramShelf(host, shelf);
    this.sendBtn = button('btn primary', copy.marsRover.panel.send, () => this.send());
    this.stepBtn = button('btn', T.step, () => this.stepOnce());
    this.stopBtn = button('btn', T.stop, () => this.stop());
    this.speedBtn = button('btn', T.speedN(1), () => {
      this.fast = !this.fast;
      this.render();
    });
    this.speedBtn.setAttribute('aria-label', T.speed);
    this.stage.append(this.view);
    // (the sandbox: a small button at the top right of the levels' list, to try a program whenever)
    const sb = button('btn small ry-sbbtn', '', () => this.begin(SANDBOX.id));
    withSandboxIcon(sb, T.openSandbox);
    const head = (this.head = el(
      'div',
      'ry-head',
      this.backBtn,
      el('h2', '', page ? copy.roverYard.page.title : T.title),
      this.title,
      el('span', 'ry-spacer'),
      sb,
    ));
    const left = (this.left = el('div', 'ry-left', this.toolsBox, this.goal, this.tabs, this.stage, this.result));
    const prog = (this.prog = el(
      'section',
      'ry-prog',
      el('div', 'ry-row', el('strong', '', T.program), el('span', 'ry-spacer'), this.count, this.shelfBtn, this.clearBtn, this.textBtn),
      this.regs,
      this.listingBox,
      this.textBox,
      this.textErr,
      this.editorBox,
      this.paletteBox,
      this.linkBox.root,
      el('div', 'ry-row ry-controls', this.sendBtn, this.stepBtn, this.stopBtn, el('span', 'ry-spacer'), this.speedBtn),
    ));
    this.main = el('div', 'ry-main', left, el('div', 'ry-right', prog));
    this.root = page ? el('div', 'panel ry-page hidden', head, this.overBox, this.main) : el('div', 'panel card hidden', close, head, this.overBox, this.main);
    this.root.id = 'roverYard';
    codeField(this.text);
    this.text.addEventListener('input', () => this.readText(false));
    this.view.addEventListener('click', (e) => this.clickMap(e));
    this.view.addEventListener('pointerdown', (e) => this.paintDown(e));
    this.view.addEventListener('pointermove', (e) => this.paintMove(e));
    this.view.addEventListener('pointerup', (e) => this.paintUp(e));
    this.view.addEventListener('pointercancel', (e) => this.paintUp(e));
    this.view.addEventListener('pointerleave', () => {
      if (this.sandbox && !this.painting) this.pick = -1;
    });
    this.root.addEventListener('keydown', (e) => this.key(e));
    // (the page's level's map fits under its goal, its tip open or not)
    if (page) this.tip.addEventListener('toggle', () => this.fit());
    // (a drag on a touch screen: the page holds still, no menu for the long press)
    this.root.addEventListener(
      'touchmove',
      (e) => {
        if (this.drag?.live) e.preventDefault();
      },
      { passive: false },
    );
    this.root.addEventListener('contextmenu', (e) => {
      if (this.drag) e.preventDefault();
    });
    this.panels.register(this.root, {
      onClose: () => {
        this.keepSandbox();
        this.leaveSandbox();
        this.halt();
        cancelAnimationFrame(this.frameId);
        this.frameId = 0;
      },
    });
    try {
      const d = JSON.parse(localStorage.getItem(host.draftsKey) ?? 'null') as Drafts | null;
      if (d && typeof d.level === 'number' && d.programs && typeof d.programs === 'object') this.drafts = d;
    } catch {
      /* (no drafts) */
    }
    host.on('yard', () => {
      if (!this.isOpen) return;
      // (the ranks, and a level's board just solved, as they are now)
      if (Object.keys(this.solved).length) host.boards?.askRanks();
      // (the sandbox's map, once the server's comes, if none was edited here)
      const kept = host.yard()?.sandbox;
      if (this.sandbox && !this.sbEdited && kept && !this.running) {
        this.sbMap = kept;
        this.sbTest = sandboxTest(kept);
        this.reset();
      }
      if (!this.onOverview && this.score?.pass.every(Boolean) && Object.hasOwn(this.solved, this.level.id)) host.boards?.askBoard(this.level.id);
      this.render();
      this.goWanted();
    });
    host.on('board', () => {
      if (this.isOpen && (this.onOverview || this.score)) this.render();
    });
    addEventListener('resize', () => {
      if (this.isOpen) this.fit();
    });
  }

  get isOpen(): boolean {
    return this.panels.isOpen(this.root);
  }
  /** Open it on the overview of its levels. */
  open(then?: () => void): void {
    this.wanted = 0;
    this.host.askYard();
    this.panels.open(this.root);
    this.showOverview();
    loadArt(() => {
      this.ready = true;
      this.render();
      then?.();
    });
  }
  /** Open it on level `id` (news of it), once its art is there and the levels solved are heard; if it is open. */
  openLevel(id: number): void {
    this.open(() => this.goWanted());
    this.wanted = id;
    this.goWanted();
  }
  /** the level openLevel waits to show (0: none) */
  private wanted = 0;
  private goWanted(): void {
    const id = this.wanted;
    if (!id || !this.ready || !this.host.yard() || !this.isLevelOpen(id)) return;
    this.wanted = 0;
    if (this.onOverview) this.begin(id);
  }
  /** Open it on the sandbox, with program `text` in it (the Mars rover's panel: try it before sending it). */
  openSandbox(text = ''): void {
    this.open();
    this.begin(SANDBOX.id);
    if (text) this.load(text);
  }
  /** Back to the overview: what runs stops. */
  private showOverview(): void {
    this.halt();
    this.keepSandbox();
    this.leaveSandbox();
    this.onOverview = true;
    this.boardLevel = 0;
    cancelAnimationFrame(this.frameId);
    this.frameId = 0;
    this.render();
  }

  // --- what is kept ------------------------------------------------------------------------------------------------------
  private get solved(): Record<number, { size: number; cycles: number; power: number; program: string }> {
    return this.host.yard()?.solved ?? {};
  }
  private isLevelOpen(id: number): boolean {
    return levelOpen(id, (k) => Object.hasOwn(this.solved, k), !!this.host.yard()?.building);
  }
  /** the levels solved */
  private get solvedIds(): number[] {
    return Object.keys(this.solved).map(Number);
  }
  /** the tests shown and run: the level's, or the sandbox's map */
  private get tests(): YardTest[] {
    return this.sandbox && this.sbTest ? [this.sbTest] : this.level.tests;
  }
  /** what a program may use: the level's kit (a base level's with what I have unlocked), or in the sandbox the city's Mars rover's */
  private get kit(): Kit {
    return this.sandbox ? roverKit(this.solvedIds) : kitOf(this.level.id, this.solvedIds);
  }
  /** the registers shown and offered: the program's, then the read-only ones the kit has */
  private get readRegs(): Reg[] {
    if (!this.sandbox) return readable(this.level.id, this.solvedIds);
    const k = this.kit;
    return [...MINE, ...SENSORS.filter((r) => k.regs.has(r))];
  }
  /** the most instructions (0: no limit): the level's, or the rover's memory */
  private get limit(): number {
    return this.sandbox ? roverMemory(this.solvedIds) : this.level.max;
  }
  private save(): void {
    // (in the text view, what is typed, even if it doesn't read yet)
    this.drafts.programs[this.level.id] = this.textMode ? this.text.value : programText(this.program);
    try {
      localStorage.setItem(this.host.draftsKey, JSON.stringify(this.drafts));
    } catch {
      /* (it plays without) */
    }
  }

  // --- a level -----------------------------------------------------------------------------------------------------------
  private begin(id: number): void {
    if (!this.ready) return;
    this.wanted = 0;
    this.halt();
    this.onOverview = false;
    if (!this.frameId) this.frameId = requestAnimationFrame((t) => this.frame(t));
    this.sandbox = id === SANDBOX.id;
    this.root.classList.toggle('ry-full', this.sandbox);
    this.level = this.sandbox ? SANDBOX : (levelById(id) ?? LEVELS[0]);
    if (this.sandbox) {
      if (!this.sbEdited || !this.sbMap) this.sbMap = this.host.yard()?.sandbox ?? emptySandbox();
      this.sbTest = sandboxTest(this.sbMap);
      this.left.append(this.shelf.root);
    } else this.prog.insertBefore(this.shelf.root, this.regs);
    this.drafts.level = this.level.id;
    const text = this.drafts.programs[this.level.id] ?? this.solved[this.level.id]?.program ?? '';
    const read = parse(text, this.kit);
    this.program = read.program;
    this.sel = this.program.length - 1;
    // (a program kept from before an instruction changed, that no longer reads: shown as the text it is, to fix)
    if (read.error >= 0) this.textMode = true;
    this.test = 0;
    this.marks = this.tests.map(() => '');
    this.score = null;
    this.pick = -1;
    this.tip.open = false;
    if (this.textMode) this.text.value = read.error >= 0 ? text : programText(this.program);
    showTextError(this.text, this.textErr, this.textMode ? read : null);
    this.loadTest();
    this.save();
    this.fit();
    this.render();
    // (the sandbox's room is known once it is laid out full screen; the page's level's, under its goal)
    if (this.sandbox || this.page) this.fit();
  }
  /** The shown test's map and a fresh run on it. */
  private loadTest(): void {
    const t = this.tests[this.test];
    this.painter = new Painter(this.level, t);
    this.run = startRun(t);
    this.face = this.run.m.pose.dir === 3 ? -1 : 1;
    this.painter.sync(this.run);
  }
  /** Stops what runs, and what is on its way. */
  private stopRun(): void {
    this.mode = '';
    this.anim = null;
    clearTimeout(this.waiting);
    this.waiting = 0;
    this.uplink = null;
    this.since = 0;
  }
  /** Stops what runs and what is on its way, and a drag. */
  private halt(): void {
    this.endDrag(false);
    this.stopRun();
  }
  private reset(): void {
    this.halt();
    if (this.ready) this.loadTest();
  }

  // --- running -----------------------------------------------------------------------------------------------------------
  private get over(): boolean {
    return this.sandbox ? size(this.program) > this.limit : !fits(this.level, this.program);
  }
  /** On its way, or running from a Send: its status block (linkstatus.ts). */
  private get links(): Link[] {
    const u = this.uplink;
    if (u) return [{ kind: 'up', sent: u.sent, arrives: u.arrives }];
    if (this.since && this.mode === 'run') return [{ kind: 'up', sent: this.since - YARD_DELAY_MS, arrives: this.since }];
    return [];
  }
  private get sending(): boolean {
    return !!this.uplink || (!!this.since && this.mode === 'run');
  }
  private advance(): void {
    if (this.run.m.end) return this.finish();
    const ev = yardStep(this.level, this.tests[this.test], this.ran, this.run);
    if (!ev) return this.finish();
    this.anim = { ev, t0: performance.now(), ms: (MS[ev.op] ?? 90) / (this.fast ? 5 : 1) };
    this.render();
  }
  private finish(): void {
    this.anim = null;
    // (the sandbox: no goal, nothing to judge)
    if (this.sandbox) {
      this.mode = '';
      this.marks = [this.run.m.end === 'pass' ? 'pass' : 'fail'];
      return this.render();
    }
    this.marks[this.test] = this.run.m.end === 'pass' ? 'pass' : 'fail';
    if (this.run.m.end !== 'pass') {
      this.mode = '';
      return this.render();
    }
    // on with the next test not yet passed, on its own map
    const n = this.tests.length;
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
    this.score = judge(this.level, this.ran);
    this.marks = this.score.pass.map((p) => (p ? 'pass' : 'fail'));
    if (this.score.pass.every(Boolean)) {
      const after = LEVELS[LEVELS.indexOf(this.level) + 1];
      this.fresh = { solved: this.level.id, opened: after && !this.isLevelOpen(after.id) ? after.id : 0, at: 0 };
      this.host.solve(this.level.id, programText(this.ran));
    }
    this.save();
    this.render();
  }
  /** Send: the listing as it is now goes to the rover, which runs it from the shown test's start once it arrives
   *  (arrive). One sent while another runs takes over when it arrives, as on Mars; not while one is on its way. */
  private send(): void {
    if (this.over || !this.program.length || this.uplink) return;
    if (this.mode !== 'run') this.reset();
    this.score = null;
    const now = Date.now();
    this.uplink = { program: structuredClone(this.program), sent: now, arrives: now + YARD_DELAY_MS };
    this.render();
  }
  /** What was sent reaches the rover: it runs it, from the shown test's start. */
  private arrive(): void {
    const u = this.uplink!;
    this.stopRun();
    this.runs(u.program);
    this.since = u.arrives;
    this.score = null;
    this.loadTest();
    this.mode = 'run';
    this.advance();
  }
  /** What runs from now on: the tests it passed are those of what ran before, if it's the same. */
  private runs(p: Program): void {
    if (programText(p) !== programText(this.ran)) this.marks = this.tests.map(() => '');
    this.ran = p;
  }
  /** Step: at once, the listing itself (it can't be changed while stepping). */
  private stepOnce(): void {
    if (this.over || !this.program.length || this.anim || this.waiting || this.sending) return;
    if (this.mode === '' || this.run.m.end) {
      this.reset();
      this.score = null;
      this.runs(structuredClone(this.program));
    }
    this.mode = 'step';
    this.advance();
  }
  private stop(): void {
    this.reset();
    this.render();
  }

  // --- the listing ---------------------------------------------------------------------------------------------------------
  /** stepping: the program can't be changed (while what was sent runs, it can: that changes nothing sent) */
  private get locked(): boolean {
    return !this.sending && (!!this.mode || !!this.anim || !!this.waiting);
  }
  private listing(): void {
    const p = this.program,
      locked = this.locked;
    this.listingBox.classList.toggle('locked', locked);
    // (the line it runs, if what is in the listing is what it runs)
    const running = (this.mode !== '' || this.anim) && programText(p) === programText(this.ran) ? (this.anim ? this.anim.ev.line : this.run.m.pc) : -1;
    const rows = drawListing(this.listingBox, p, {
      sel: this.sel,
      lit: running,
      endRow: true,
      row: (row, i) => {
        const x = button('ry-x', '✕', () => {}, locked, T.remove);
        x.onclick = (e) => {
          e.stopPropagation();
          if (!this.noClick && !this.locked) this.removeAt(i);
        };
        x.onpointerdown = (e) => e.stopPropagation();
        row.append(x);
        row.onclick = () => {
          if (this.locked || this.noClick) return;
          this.sel = this.sel === i ? -1 : i;
          this.render();
        };
        row.onpointerdown = (e) => this.grab(e, row, { line: i });
      },
      // where it ends: insert here
      end: (end) => {
        end.onclick = () => {
          if (this.locked || this.noClick) return;
          this.sel = p.length;
          this.render();
        };
      },
    });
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
    return [...this.readRegs, ...Array.from({ length: 17 }, (_, k) => String(k - 1))];
  }
  private editor(): void {
    const l = this.program[this.sel];
    if (!l || this.locked) return void this.editorBox.replaceChildren();
    const parts: HTMLElement[] = [el('span', 'op', opName(l.op))];
    SPEC[l.op].args.forEach((kind, k) => {
      // (a comment's text: edited in the text)
      if (kind === 'text') return void parts.push(el('span', 'ry-note', l.args[k]));
      if (kind === 'val')
        return void parts.push(
          valueField(l.args[k], this.readRegs, (v) => {
            l.args[k] = v;
            this.changed();
          }),
        );
      const s = el('select', `ry-pick${kind === 'label' ? ' lab' : ''}`) as HTMLSelectElement;
      const have = [...new Set(this.program.filter((p) => p.op === 'LABEL').map((p) => p.args[0]))];
      const opts = kind === 'label' && l.op !== 'LABEL' && have.length ? have : this.options(kind);
      // (a number typed in the text that isn't in the list stays)
      if (!opts.includes(l.args[k])) opts.push(l.args[k]);
      for (const o of opts) s.append(kind === 'reg' ? regTip(new Option(o, o), o) : new Option(kind === 'label' ? `@${o}` : o, o));
      s.value = l.args[k];
      if (kind === 'reg') regTip(s, s.value);
      s.onchange = () => {
        l.args[k] = s.value;
        this.changed();
      };
      parts.push(s);
    });
    const move = (d: -1 | 1): void => {
      const to = nudged(this.program, this.sel, d);
      if (!to) return;
      this.program = to.program;
      this.sel = to.at;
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
    this.removeAt(this.sel);
  }
  /** Takes out line i (an If or While with its End); what was picked stays picked (the line after, if it was this
   *  one). */
  private removeAt(i: number): void {
    if (i < 0 || i >= this.program.length) return;
    this.sel = removeLine(this.program, i, this.sel);
    this.changed();
  }
  /** A new line for `op` (an If or While with its End), after the line picked, or before line `at`. */
  private insert(op: Op, at?: number): void {
    at ??= this.sel < 0 || this.sel >= this.program.length ? this.program.length : this.sel + 1;
    this.sel = insertLine(this.program, op, at);
    this.changed();
  }
  private palette(): void {
    const kit = this.kit;
    this.paletteBox.replaceChildren(
      ...KEYS.filter((o) => kitHas(kit, o)).map((o) => {
        const b = button(
          `ry-add${this.level.adds.includes(o) ? ' new' : ''}`,
          '',
          () => {
            if (!this.noClick && !this.locked) this.insert(o);
          },
          this.locked,
        );
        b.append(opIcon(o), el('span', '', opName(o), el('span', 'small muted', T.wh(SPEC[o].power))));
        b.onpointerdown = (e) => this.grab(e, b, { op: o });
        return b;
      }),
    );
  }

  // --- dragging: a line up or down, off the listing, or a key into it ---------------------------------------------------
  /** Pressed on a line or a key: a drag once it moves a little (with a mouse) or is held (on a touch screen, where a
   *  swipe scrolls). */
  private grab(e: PointerEvent, src: HTMLElement, what: Drag['what']): void {
    if (e.button !== 0 || this.locked || this.drag || ('line' in what && this.textMode)) return;
    const touch = e.pointerType === 'touch';
    this.drag = {
      what,
      id: e.pointerId,
      src,
      touch,
      x0: e.clientX,
      y0: e.clientY,
      x: e.clientX,
      y: e.clientY,
      live: false,
      timer: touch ? window.setTimeout(() => this.lift(), 280) : 0,
      raf: 0,
      ghost: null,
      mark: null,
      gx: 0,
      gy: 0,
      gap: -1,
      out: false,
    };
    addEventListener('pointermove', this.onDragMove);
    addEventListener('pointerup', this.onDragUp);
    addEventListener('pointercancel', this.onDragCancel);
    addEventListener('keydown', this.onDragKey, true);
  }
  private readonly onDragMove = (e: PointerEvent): void => {
    const d = this.drag;
    if (!d || e.pointerId !== d.id) return;
    d.x = e.clientX;
    d.y = e.clientY;
    if (!d.live) {
      const far = Math.hypot(d.x - d.x0, d.y - d.y0);
      // (a touch that moves before it's held is a scroll)
      if (d.touch && far > 8) this.endDrag(false);
      else if (!d.touch && far > 5) this.lift();
      return;
    }
    e.preventDefault();
    this.place();
  };
  private readonly onDragUp = (e: PointerEvent): void => {
    if (e.pointerId === this.drag?.id) this.endDrag(true);
  };
  private readonly onDragCancel = (e: PointerEvent): void => {
    if (e.pointerId === this.drag?.id) this.endDrag(false);
  };
  private readonly onDragKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape' || !this.drag) return;
    e.stopPropagation();
    e.preventDefault();
    this.endDrag(false);
  };
  /** It's a drag: a copy of the line or key under the pointer, the line itself faded, a mark where it lands. */
  private lift(): void {
    const d = this.drag;
    if (!d || d.live) return;
    if (this.locked) return this.endDrag(false);
    d.live = true;
    const r = d.src.getBoundingClientRect();
    d.gx = Math.max(0, Math.min(r.width, d.x - r.left));
    d.gy = Math.max(0, Math.min(r.height, d.y - r.top));
    const g = d.src.cloneNode(true) as HTMLElement;
    g.querySelector('.ry-x')?.remove();
    g.classList.remove('sel', 'now', 'new');
    g.classList.add('ry-ghost');
    g.removeAttribute('aria-label');
    g.style.width = `${r.width}px`;
    g.style.left = '0px';
    g.style.top = '0px';
    this.root.append(g);
    d.ghost = g;
    d.mark = el('div', 'ry-mark hidden');
    this.listingBox.append(d.mark);
    if ('line' in d.what) {
      // (an If or While takes its block with it)
      const [s, e] = spanOf(this.program, d.what.line),
        rows = this.listingBox.querySelectorAll('.ry-line');
      for (let k = s; k <= e; k++) rows[k]?.classList.add('lifted');
    }
    this.root.classList.add('ry-dragging');
    if (d.touch) navigator.vibrate?.(12);
    this.place();
    d.raf = requestAnimationFrame(this.dragTick);
  }
  /** near the listing's top or bottom it scrolls */
  private readonly dragTick = (): void => {
    const d = this.drag;
    if (!d?.live) return;
    const box = this.listingBox,
      r = box.getBoundingClientRect(),
      EDGE = 32;
    if (!d.out && r.height > 0) {
      const up = r.top + EDGE - d.y,
        down = d.y - (r.bottom - EDGE);
      if (up > 0) box.scrollTop -= Math.min(14, 2 + Math.floor(up / 4));
      else if (down > 0) box.scrollTop += Math.min(14, 2 + Math.floor(down / 4));
    }
    this.place();
    d.raf = requestAnimationFrame(this.dragTick);
  };
  /** The ghost under the pointer; where it lands, or (a line) that it goes. */
  private place(): void {
    const d = this.drag;
    if (!d?.live || !d.ghost || !d.mark) return;
    const box = this.listingBox,
      r = box.getBoundingClientRect(),
      n = this.program.length;
    d.out = this.textMode || r.height === 0 || d.x < r.left - 16 || d.x > r.right + 16 || d.y < r.top - 24 || d.y > r.bottom + 24;
    d.gap = Math.max(0, Math.min(n, Math.round((d.y - r.top - box.clientTop + box.scrollTop - 4) / ROW)));
    const line = 'line' in d.what ? d.what.line : -1,
      // (where it can't go: where it is, or where its blocks wouldn't close)
      still = line >= 0 && !moved(this.program, line, d.gap);
    d.mark.classList.toggle('hidden', d.out || still);
    d.mark.style.top = `${4 + d.gap * ROW - 1}px`;
    // (the ghost is placed in the panel, which may be what `fixed` is measured from)
    const g = d.ghost,
      at = g.getBoundingClientRect(),
      ox = at.left - parseFloat(g.style.left),
      oy = at.top - parseFloat(g.style.top);
    g.style.left = `${Math.round(d.x - d.gx - ox)}px`;
    g.style.top = `${Math.round(d.y - d.gy - oy)}px`;
    if (line >= 0) {
      g.classList.toggle('out', d.out);
      for (const lifted of this.listingBox.querySelectorAll('.ry-line.lifted')) lifted.classList.toggle('gone', d.out);
    } else g.classList.toggle('away', d.out);
  }
  /** Let go: dropped (moved, removed, inserted) or not. */
  private endDrag(drop: boolean): void {
    const d = this.drag;
    if (!d) return;
    this.drag = null;
    clearTimeout(d.timer);
    cancelAnimationFrame(d.raf);
    removeEventListener('pointermove', this.onDragMove);
    removeEventListener('pointerup', this.onDragUp);
    removeEventListener('pointercancel', this.onDragCancel);
    removeEventListener('keydown', this.onDragKey, true);
    d.ghost?.remove();
    d.mark?.remove();
    d.src.classList.remove('lifted', 'gone');
    for (const r of this.listingBox.querySelectorAll('.ry-line.lifted')) r.classList.remove('lifted', 'gone');
    this.root.classList.remove('ry-dragging');
    if (!d.live) return;
    this.noClick = true;
    setTimeout(() => (this.noClick = false));
    if (!drop || this.locked) return this.render();
    if ('op' in d.what) return d.out ? this.render() : this.insert(d.what.op, d.gap);
    const i = d.what.line;
    if (d.out) return this.removeAt(i);
    const to = moved(this.program, i, d.gap);
    if (!to) return this.render();
    this.program = to.program;
    this.sel = to.at;
    this.changed();
  }

  private changed(): void {
    this.unjudged();
    this.save();
    this.render();
  }
  /** The program to keep as a stored one: as text, null while it has errors or is empty. */
  private keepText(): string | null {
    if (!this.textMode) return this.program.length ? programText(this.program) : null;
    const r = parse(this.text.value);
    return r.error < 0 && r.program.length ? programText(r.program) : null;
  }
  /** A stored program loaded in place of the listing: as text with its error shown, if it doesn't read here. */
  private load(text: string): void {
    if (this.onOverview) return;
    if (this.locked) this.reset();
    const r = parse(text, this.kit);
    if (r.error >= 0) {
      this.textMode = true;
      this.text.value = text;
      this.program = r.program;
      this.sel = -1;
    } else {
      this.program = r.program;
      this.sel = this.program.length - 1;
      if (this.textMode) this.text.value = programText(this.program);
    }
    showTextError(this.text, this.textErr, this.textMode ? r : null);
    this.changed();
  }
  /** Clear: the whole program gone, listing or text. */
  private clear(): void {
    if (this.locked) return;
    this.program = [];
    this.sel = -1;
    this.text.value = '';
    showTextError(this.text, this.textErr, null);
    this.changed();
  }
  /** The listing changed: its tests not yet run (while what was sent runs, they are that program's). */
  private unjudged(): void {
    if (this.sending) return;
    this.score = null;
    this.marks = this.tests.map(() => '');
  }
  private toggleText(): void {
    if (this.locked) return;
    // (text that doesn't read stays text, its error shown, rather than be lost)
    if (this.textMode && parse(this.text.value, this.kit).error >= 0) return void this.text.focus();
    this.textMode = !this.textMode;
    if (this.textMode) {
      this.text.value = programText(this.program);
      this.text.focus();
    } else this.readText(true);
    this.render();
  }
  private readText(done: boolean): void {
    const r = parse(this.text.value, this.kit);
    showTextError(this.text, this.textErr, r);
    if (r.error >= 0) {
      this.save();
      return this.buttons();
    }
    this.program = r.program;
    if (done) {
      this.sel = this.program.length - 1;
      return this.changed();
    }
    this.unjudged();
    this.save();
    this.counter();
    this.buttons();
    this.shelf.refresh();
  }
  private key(e: KeyboardEvent): void {
    if (this.onOverview) return;
    // (the sandbox fills the screen: Escape goes back to the yard's levels)
    if (e.key === 'Escape' && this.sandbox && !this.drag) {
      e.preventDefault();
      e.stopPropagation();
      return this.showOverview();
    }
    if (e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement || this.locked || this.textMode) return;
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
    if (this.sandbox) {
      const m = this.run.m;
      return m.end === 'fail' ? el('span', `ry-status ${m.why === 'end' ? 'muted' : 'bad'}`, whyText(m.why, m.whyN)) : el('span', 'ry-status muted', '');
    }
    const many = this.tests.length > 1,
      name = many ? T.testN(this.test + 1) : '',
      m = this.run.m;
    if (this.score?.pass.every(Boolean)) return el('span', 'ry-status good', T.solved);
    if (m.end === 'fail') return el('span', 'ry-status bad', many ? `${name} · ${whyText(m.why, m.whyN)}` : whyText(m.why, m.whyN));
    if (m.end === 'pass') return el('span', 'ry-status good', `${name} ✓`);
    return el('span', 'ry-status muted', this.mode ? name : '');
  }
  private counter(): void {
    const c = size(this.program),
      max = this.limit;
    this.count.textContent = max ? `${c}/${max}` : String(c);
    this.count.className = `ry-count${this.over ? ' bad' : ' muted'}`;
  }
  private render(): void {
    this.root.classList.toggle('ry-inlevel', !this.onOverview);
    this.overBox.classList.toggle('hidden', !this.onOverview);
    this.main.classList.toggle('hidden', this.onOverview);
    this.backBtn.classList.toggle('hidden', this.onOverview && !this.boardLevel);
    if (this.onOverview) {
      const bl = this.boardLevel ? levelById(this.boardLevel) : undefined;
      this.title.textContent = bl ? `${bl.label} · ${bl.name}` : '';
      return bl ? this.boardPage(bl) : this.overview();
    }
    if (!this.ready) return;
    const l = this.level,
      t = this.tests[this.test],
      m = this.run.m;
    this.title.textContent = this.sandbox ? l.name : `${l.label} · ${l.name}`;
    this.goal.classList.toggle('hidden', this.sandbox);
    this.tabs.classList.toggle('hidden', this.sandbox);
    this.toolsBox.classList.toggle('hidden', !this.sandbox);
    if (this.sandbox) this.tools(t);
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
      ...(this.tests.length > 1
        ? [
            el('span', 'muted', T.test),
            ...this.tests.map((x, k) =>
              button(
                `ry-tab${k === this.test ? ' on' : ''} ${this.marks[k]}`,
                [String(k + 1), ...Object.entries(x.regs).map(([r, v]) => `${r}=${v}`)].join(' '),
                () => {
                  if (this.mode || this.uplink) return;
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
    const cell = (r: Reg): HTMLElement =>
      regTip(el('span', `ry-reg${(MINE as readonly string[]).includes(r) ? '' : ' ro'}`, el('b', '', regLabel(r)), String(m.regs[r])), r);
    const info: HTMLElement[] = [el('div', 'ry-row ry-regline', ...this.readRegs.map(cell))];
    info.push(
      el(
        'div',
        'ry-row ry-small',
        el('span', '', el('span', 'muted', `${T.cycles} `), String(m.cycles)),
        el('span', 'ry-spacer'),
        el(
          'span',
          '',
          el('span', 'muted', `${T.power} `),
          el('span', m.why === 'power' ? 'bad' : '', T.powerIs(m.used, this.kit.ops.has('WAIT') && !this.sandbox ? null : t.cap)),
        ),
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
      // (the way back next to Solved, in sight however tall the level)
      this.result.replaceChildren(
        el(
          'div',
          'ry-row',
          el('strong', 'ry-big good', T.solved),
          el('span', 'ry-spacer'),
          button('btn primary', `← ${T.levels}`, () => this.showOverview()),
        ),
        row(T.instructions, s.size, b?.size),
        row(T.cycles, s.cycles, b?.cycles),
        row(T.power, s.power, b?.power, T.wh),
        ...(b && this.host.boards ? [this.board(l.id)] : []),
      );
      const shown = this.result.classList.contains('hidden');
      this.result.classList.remove('hidden');
      if (shown) this.result.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    } else this.result.classList.add('hidden');
    // the program
    this.counter();
    // (not while something is dragged: its line and key stay)
    if (!this.drag?.live) {
      if (!this.textMode) this.listing();
      this.palette();
    }
    this.editor();
    this.linkBox.show(this.links, Date.now());
    this.buttons();
    this.speedBtn.textContent = T.speedN(this.fast ? 5 : 1);
    this.textBtn.classList.toggle('on', this.textMode);
    this.textBtn.disabled = this.locked;
    this.listingBox.classList.toggle('hidden', this.textMode);
    this.text.classList.toggle('hidden', !this.textMode);
    this.textBox.classList.toggle('hidden', !this.textMode);
    // the stored programs: always in the sandbox, in a level once opened
    this.shelfBtn.classList.toggle('hidden', this.sandbox);
    this.shelfBtn.classList.toggle('on', this.shelfOpen);
    this.shelfBtn.setAttribute('aria-pressed', String(this.shelfOpen));
    const shelf = this.sandbox || this.shelfOpen;
    this.shelf.root.classList.toggle('hidden', !shelf);
    if (shelf) this.shelf.render();
  }

  // --- the sandbox -----------------------------------------------------------------------------------------------------------
  /** Its tools, each with its tile's picture (the map's own art), and the battery. */
  private tools(t: YardTest): void {
    if (!this.toolIcons.rock) {
      // (from the sandbox's own ground: a tile of it with a rock, with sand, bare, with the rover)
      const ground = { ...t, rocks: new Set<number>(), sand: new Set([1]) };
      const p = new Painter(this.level, ground);
      this.toolIcons = { rock: p.icon(0, 0, 'rock'), sand: p.icon(1, 0, ''), erase: p.icon(0, 0, ''), rover: p.icon(0, 0, 'rover') };
    }
    const off = this.running;
    this.toolsBox.replaceChildren(
      ...TOOLS.map((k) => {
        const b = button(`ry-tool${k === this.tool ? ' on' : ''}`, '', () => {
          this.tool = k;
          this.render();
        });
        b.setAttribute('aria-pressed', String(k === this.tool));
        const icon = this.toolIcons[k]!.cloneNode() as HTMLCanvasElement;
        icon.getContext('2d')!.drawImage(this.toolIcons[k]!, 0, 0);
        b.append(icon, el('span', '', T.tools[k]));
        return b;
      }),
      el('span', 'ry-spacer'),
      this.status(),
      el('span', 'muted ry-small', T.battery(t.cap)),
    );
    this.toolsBox.classList.toggle('off', off);
  }
  /** Something runs, or is on its way: the map can't be changed. */
  private get running(): boolean {
    return !!this.mode || !!this.anim || !!this.waiting || !!this.uplink;
  }
  /** The tile under a pointer event, or null off the map. */
  private tileOf(e: MouseEvent): { x: number; y: number } | null {
    const b = this.view.getBoundingClientRect(),
      t = this.tests[this.test];
    const x = Math.floor((((e.clientX - b.left) / b.width) * this.painter.w - ML) / CELL),
      y = Math.floor((((e.clientY - b.top) / b.height) * this.painter.h - MT) / CELL);
    return x >= 0 && y >= 0 && x < t.w && y < t.h ? { x, y } : null;
  }
  private paintDown(e: PointerEvent): void {
    if (!this.sandbox || e.button !== 0 || this.running || !this.sbMap) return;
    const at = this.tileOf(e);
    if (!at) return;
    e.preventDefault();
    if (this.tool === 'rover') return this.edit(placeRover(this.sbMap, at.x, at.y));
    this.painting = { id: e.pointerId, ...at };
    this.view.setPointerCapture(e.pointerId);
    this.edit(this.paintAt(this.sbMap, at.x, at.y));
  }
  private paintMove(e: PointerEvent): void {
    if (!this.sandbox) return;
    const at = this.tileOf(e);
    this.pick = at ? at.y * this.tests[this.test].w + at.x : -1;
    const p = this.painting;
    if (!p || e.pointerId !== p.id || !at || !this.sbMap) return;
    if (at.x === p.x && at.y === p.y) return;
    // (every tile on the way from the last one: a quick stroke leaves no gaps)
    let m = this.sbMap;
    const n = Math.max(Math.abs(at.x - p.x), Math.abs(at.y - p.y));
    for (let k = 1; k <= n; k++) m = this.paintAt(m, Math.round(p.x + ((at.x - p.x) * k) / n), Math.round(p.y + ((at.y - p.y) * k) / n));
    p.x = at.x;
    p.y = at.y;
    this.edit(m);
  }
  private paintUp(e: PointerEvent): void {
    if (this.painting?.id === e.pointerId) this.painting = null;
  }
  private paintAt(m: SandboxMap, x: number, y: number): SandboxMap {
    return paintSandbox(m, x, y, this.tool === 'rock' ? 'r' : this.tool === 'sand' ? 's' : '.');
  }
  /** The map changed: drawn anew, the run back at its start, kept a moment later. */
  private edit(m: SandboxMap): void {
    if (m === this.sbMap) return;
    this.sbMap = m;
    this.sbEdited = true;
    this.sbTest = sandboxTest(m);
    this.reset();
    this.render();
    clearTimeout(this.keepTimer);
    this.keepTimer = window.setTimeout(() => this.keepSandbox(), KEEP_MS);
  }
  /** The map's changes sent to be kept, if any wait. */
  private keepSandbox(): void {
    if (!this.keepTimer) return;
    clearTimeout(this.keepTimer);
    this.keepTimer = 0;
    if (this.sbMap) this.host.keepSandbox(this.sbMap);
  }
  private leaveSandbox(): void {
    this.painting = null;
    if (!this.sandbox) return;
    this.sandbox = false;
    this.left.style.flex = '';
    this.root.classList.remove('ry-full');
  }

  /** Send while nothing is on its way (busy while it is, as on Mars); Step at once, while nothing sent runs; Stop
   *  while there is something to stop. */
  private buttons(): void {
    const m = this.run.m,
      bad = this.over || !this.program.length;
    this.clearBtn.disabled = this.locked || !(this.textMode ? this.text.value : this.program.length);
    this.sendBtn.disabled = bad || !!this.uplink;
    this.sendBtn.classList.toggle('busy', !!this.uplink);
    this.stepBtn.disabled = bad || this.sending || this.mode === 'run' || !!this.anim || !!this.waiting;
    this.stopBtn.disabled = !this.mode && !this.uplink && !m.end && m.cycles === 0;
  }

  // --- the overview ----------------------------------------------------------------------------------------------------------
  /** Every level in its group: its state (solved with its best, open, locked) and the instructions it unlocks for the
   *  rover, or (basic) practises; the next to solve marked, one just solved and the one it opened lit up a moment. */
  private overview(): void {
    const groups = levelGroups(ROVER_BASE),
      next = LEVELS.find((l) => (!l.base || this.host.baseLevels) && this.isLevelOpen(l.id) && !Object.hasOwn(this.solved, l.id))?.id ?? 0;
    // (lit only once the server has the solve; from the first time it shows, so a redraw carries on where it was)
    const f = this.fresh && Object.hasOwn(this.solved, this.fresh.solved) ? this.fresh : null;
    if (f && !f.at) f.at = performance.now();
    const lit = f ? performance.now() - f.at : 0;
    if (f && lit > FLASH_MS) this.fresh = null;
    const anySolved = Object.keys(this.solved).length > 0;
    const row = (l: Level, basic: boolean): HTMLElement => {
      const b = this.solved[l.id],
        ok = this.isLevelOpen(l.id);
      const btn = button(`ry-lvl${b ? ' solved' : ''}${l.id === next ? ' next' : ''}`, '', () => this.begin(l.id), !ok);
      if (f && lit <= FLASH_MS && (l.id === f.solved || (l.id === f.opened && ok))) {
        btn.classList.add('flash');
        btn.style.animationDelay = `-${Math.round(lit)}ms`;
      }
      const ops = l.adds.filter((o) => o !== 'LABEL' || !l.adds.includes('JMP'));
      btn.append(
        el('b', '', l.label),
        el(
          'span',
          'ry-linfo',
          el('span', 'ry-lvlname', l.name),
          el('span', `ry-lbest${b ? ' good' : ''}`, b ? `✓ ${b.size} · ${b.cycles} · ${T.wh(b.power)}` : ok ? '' : T.locked),
        ),
        el(
          'span',
          'ry-lops',
          ...ops.map(opIcon),
          ...l.reads.map((r) => rich('', `\`${r}\``)),
          // (and the rover's memory grows)
          ...(MEMORY_BY_LEVEL[l.id] ? [el('span', 'ry-mem', T.memoryN(MEMORY_BY_LEVEL[l.id]))] : []),
        ),
      );
      const more = MEMORY_BY_LEVEL[l.id] ? [T.memoryN(MEMORY_BY_LEVEL[l.id])] : [];
      if (basic || ops.length || l.reads.length || more.length) btn.title = [...ops.map(opName), ...l.reads.map(regLabel), ...more].join(', ');
      const boards = this.host.boards;
      if (!anySolved || !boards) return btn;
      // my best place on its leaderboard, which it opens (nothing by a level not solved)
      const r = b ? boards.ranks()[l.id] : undefined;
      const chip = b
        ? button(`ry-rank${r && r <= 3 ? ` r${r}` : ''}`, r ? T.rankN(r) : '·', () => this.openBoard(l.id), false, T.board)
        : el('span', 'ry-rank none');
      if (b) chip.title = T.board;
      return el('div', 'ry-lrow', btn, chip);
    };
    const group = (name: string, over: string, ls: Level[], basic: boolean): HTMLElement[] =>
      ls.length
        ? [
            el('div', 'ry-row ry-ghead', el('h3', '', name), el('span', 'ry-spacer'), el('span', 'muted ry-small', over)),
            el('div', 'ry-grid', ...ls.map((l) => row(l, basic))),
          ]
        : [];
    // what the city's rover can use: what every rover has, and the instructions and registers of the levels solved
    const kit = roverKit(Object.keys(this.solved).map(Number));
    const have = [...KEYS.filter((o) => o !== 'LABEL' && kit.ops.has(o)).map(opName), ...[...kit.regs].map((r) => `\`${r}\``)];
    this.overBox.replaceChildren(
      // (the base levels: tutorials, under Basic Movement as B1, B2, B3, Dec 21; for mayors only)
      ...group(T.basic, '', [...groups.basic, ...(this.host.baseLevels ? groups.build : [])], true),
      ...group(T.advanced, T.unlocks, groups.advanced, false),
      el(
        'div',
        'ry-overfoot',
        ...(Object.keys(this.solved).length ? [el('div', 'muted ry-small', T.scoreKey)] : []),
        el('div', 'ry-row ry-firmware', el('span', 'muted', T.firmware), rich('', have.join(', '))),
      ),
    );
  }

  // --- the leaderboards ------------------------------------------------------------------------------------------------------
  /** From the overview: level `id`'s leaderboard in place of the list. */
  private openBoard(id: number): void {
    this.boardLevel = id;
    this.boardBest = true;
    this.host.boards?.askBoard(id);
    this.render();
  }
  /** The overview's page of one level's leaderboard. */
  private boardPage(l: Level): void {
    this.overBox.replaceChildren(
      el(
        'div',
        'ry-boardpage',
        this.board(l.id),
        button('btn primary ry-wide', `← ${T.levels}`, () => this.showOverview()),
      ),
    );
  }
  /** Level `id`'s leaderboard as last heard: a tab a score, its top ten, my row lit, and mine under them if I'm not in
   *  it. Empty till it comes. */
  private board(id: number): HTMLElement {
    const box = el('div', 'ry-board');
    const b: YardBoard | null | undefined = this.host.boards?.board(id);
    const name = { size: T.instructions, cycles: T.cycles, power: T.power } satisfies Record<YardKey, string>;
    const tabs = el(
      'div',
      'ry-btabs',
      ...YARD_KEYS.map((k) =>
        button(`ry-btab${k === this.boardKey ? ' on' : ''}`, name[k], () => {
          this.boardKey = k;
          this.render();
        }),
      ),
    );
    box.append(el('div', 'ry-row ry-bhead', el('strong', '', T.board), el('span', 'ry-spacer'), tabs));
    if (!b) return box;
    if (this.boardBest && this.onOverview) {
      this.boardBest = false;
      // (re-drawn with that tab lit)
      const best = YARD_KEYS.reduce((a, k) => (b.scores[k].me.rank < b.scores[a].me.rank ? k : a));
      if (best !== this.boardKey) {
        this.boardKey = best;
        return this.board(id);
      }
    }
    const s = b.scores[this.boardKey],
      unit = this.boardKey === 'power' ? T.wh : String;
    const row = (r: YardBoardRow): HTMLElement => {
      const sw = el('span', 'ry-sw');
      sw.style.background = r.color;
      const who = el('span', 'ry-who', el('b', '', r.city || r.name), ...(r.city ? [el('span', 'muted', r.me ? T.you : r.name)] : []));
      who.style.color = r.color;
      const e = el(
        'div',
        `ry-brow${r.me ? ' me' : ''}${r.rank <= 3 ? ` r${r.rank}` : ''}`,
        el('span', 'ry-brank', T.rankN(r.rank)),
        sw,
        who,
        el('span', 'ry-bval', unit(r.value)),
      );
      if (r.at) e.title = new Date(r.at).toLocaleString();
      return e;
    };
    const inTop = s.top.some((r) => r.me);
    box.append(el('div', 'ry-blist', ...s.top.map(row), ...(inTop ? [] : [el('div', 'ry-bgap', '⋮'), row(s.me)])));
    return box;
  }

  // --- sizes and drawing -------------------------------------------------------------------------------------------------------
  private fit(): void {
    if (!this.ready) return;
    const p = this.painter;
    this.view.width = p.w;
    this.view.height = p.h;
    const narrow = matchMedia(NARROW).matches;
    if (this.sandbox) return this.fitSandbox(narrow);
    const room = Math.max(200, (this.stage.clientWidth || (narrow ? innerWidth - 20 : 640)) - 2);
    let k = room / p.w;
    // (whole pixels where there's room; a wide map on a phone a little smaller than its art)
    if (this.page && !narrow) {
      // (the page: as large as whole pixels allow under the goal and the tests, as the sandbox; a small map not huge)
      const h = this.left.clientHeight - this.goal.offsetHeight - this.tabs.offsetHeight - 8 - 2;
      k = Math.max(1, Math.min(PAGE_MAX_K, Math.floor(Math.min(k, h / p.h))));
    } else if (k >= 2) k = Math.min(4, Math.floor(k));
    this.view.style.width = `${Math.floor(p.w * k)}px`;
    this.view.style.height = `${Math.floor(p.h * k)}px`;
  }
  /** The sandbox's map as large as the screen has room for, beside the program (on a phone over it), the stored
   *  programs under it given a little: in whole pixels, unless even its art's size is too big. */
  private fitSandbox(narrow: boolean): void {
    const p = this.painter,
      shelf = narrow ? 0 : 110,
      // (beside the program at its narrowest; the program takes what the map leaves)
      w = (narrow ? this.left.clientWidth : this.main.clientWidth - PROG_MIN - 12) - 2,
      h = this.left.clientHeight - this.toolsBox.offsetHeight - shelf - 2 * 8 - 2;
    let k = narrow ? w / p.w : Math.min(w / p.w, h / p.h);
    if (k >= 1) k = Math.floor(k);
    const vw = Math.floor(p.w * k);
    this.view.style.width = `${vw}px`;
    this.view.style.height = `${Math.floor(p.h * k)}px`;
    this.left.style.flex = narrow ? '' : `0 0 ${Math.max(vw + 2, 460)}px`;
  }
  private frame(now: number): void {
    this.frameId = 0;
    if (!this.isOpen) return;
    const t = Date.now();
    if (this.uplink && t >= this.uplink.arrives) this.arrive();
    this.linkBox.show(this.links, t);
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
      else if (ev.op === 'DRL' || ev.op === 'LOOK' || ev.op === 'PIC' || ev.op === 'AIR') {
        a.doing = ev.op === 'DRL' ? 'drill' : ev.op === 'LOOK' ? 'look' : ev.op === 'AIR' ? 'air' : 'photo';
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
    if (this.sandbox) return;
    const b = this.view.getBoundingClientRect(),
      t = this.tests[this.test];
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
      sandbox: () => this.begin(SANDBOX.id),
      overview: () => this.showOverview(),
      setText: (s: string) => {
        this.program = parse(s, this.kit).program;
        this.sel = -1;
        this.changed();
      },
      send: () => this.send(),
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
