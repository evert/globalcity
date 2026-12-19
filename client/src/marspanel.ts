// My rover on Mars (shared/src/marsrover.ts): its panel beside Mars' map, in the Venus lander panel's looks. In orbit,
// a tap on the map picks where it lands; on the ground, how it is as last heard (battery, wear, where, the sun, the
// light time), its goals, the program to send it (written as in the test yard: its lines in words, the keys of what it
// can run, or as text) and Stop, and its log. Everything about it reaches the Earth a light time late: the server only
// says what has (server/src/marsrovers.ts).
import {
  CMPS,
  LABELS,
  MINE,
  OPS,
  ROVER_CAP,
  ROVER_MEMORY,
  ROVER_WORN,
  SPEC,
  copy,
  lightMs,
  parse,
  programText,
  size,
  sunAt,
  type Kit,
  type Line,
  type MarsGoal,
  type MyMarsRover,
  type Op,
  type Program,
  type RoverLogEntry,
  type Sensor,
} from '@globalcity/shared';
import type { Actions } from './actions.ts';
import { goToWorld } from './address.ts';
import { draggableSheet, isSheet } from './draggable.ts';
import { fmtDuration } from './moonui.ts';
import type { Renderer } from './renderer.ts';
import { lineWords, opIcon, opName, rich, whyText } from './roveryard.ts';
import type { AppState } from './state.ts';

const T = copy.marsRover.panel,
  Y = copy.roverYard.panel;
const DRAFT_KEY = 'globalcity.marsRover';
/** How much of a phone's height it takes, open and half open (style.css, as Venus'). */
const FULL = 0.56,
  HALF = 0.3;
/** Log lines shown. */
const LOG_SHOWN = 20;
/** a listing row's height (px; style.css .ry-line), and the jump arcs' lanes (as the yard's) */
const ROW = 36,
  LANE = 7,
  LANES = 6;

function el(tag: string, cls = '', ...kids: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}
function button(cls: string, text: string, on: () => void, off = false, label = ''): HTMLButtonElement {
  const b = el('button', cls, text) as HTMLButtonElement;
  b.type = 'button';
  b.onclick = on;
  b.disabled = off;
  if (label) b.setAttribute('aria-label', label);
  return b;
}
const row2 = (a: string, b: string | Node, cls = ''): HTMLElement =>
  el('div', `vp-row ${cls}`, el('span', 'muted', a), typeof b === 'string' ? el('span', '', b) : b);
const bar = (share: number, warn = false): HTMLElement => {
  const i = el('i', warn ? 'warn' : '');
  i.style.width = `${Math.max(0, Math.min(100, share * 100))}%`;
  return el('div', 'vp-bar', i);
};
const hhmm = (ms: number): string => new Date(ms).toTimeString().slice(0, 5);
const minutes = (ms: number): string => T.minutes(Math.max(1, Math.round(ms / 60_000)));
/** The rover's registers in the log's order (RoverLogEntry regs). */
const LOG_REGS = ['a', 'b', 'c', 'L', 'D', 'P'] as const;

export class MarsPanel {
  readonly root: HTMLElement;
  private readonly head: HTMLElement;
  private readonly count = el('span', 'vp-count');
  private readonly arrow = el('button', 'vp-fold', '▾') as HTMLButtonElement;
  private readonly body = el('div', 'vp-body');
  private readonly foot = el('div', 'vp-foot');
  /** what changes by the clock (the times), drawn again every second */
  private readonly live = el('div', 'mr-live');
  private readonly goalsBox = el('div', 'mr-goals');
  private readonly progBox = el('div', 'mr-prog');
  private readonly listingBox = el('div', 'ry-listing');
  private readonly editorBox = el('div', '');
  private readonly paletteBox = el('div', 'ry-palette');
  private readonly logBox = el('div', 'mr-log');
  private readonly text = el('textarea', 'ry-text') as HTMLTextAreaElement;
  private readonly sendBtn: HTMLButtonElement;
  private readonly stopBtn: HTMLButtonElement;
  private readonly landBtn: HTMLButtonElement;
  private folded = false;
  private closed = false;
  private half = true;
  private globe = false;
  /** the program being written, the line picked (-1: none), as text */
  private program: Program = [];
  /** the program was written here (or taken from the rover once): an empty one stays empty */
  private written = false;
  private sel = -1;
  private textMode = false;
  /** where it is to land (in orbit) */
  private spot: { x: number; y: number } | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  /** it opened, closed, or has news (UI.refreshDock) */
  onChange: () => void = () => {};

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly renderer: Renderer,
  ) {
    this.arrow.type = 'button';
    this.arrow.setAttribute('aria-label', T.title);
    this.head = el('div', 'vp-head side-head', el('strong', '', T.title), this.count, this.arrow);
    this.head.addEventListener('click', () => {
      this.half = false;
      this.fold(!this.folded);
    });
    this.root = el('div', 'panel side hidden', this.head, this.body, this.foot);
    this.root.id = 'marsPanel';
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', T.open);
    this.sendBtn = button('btn primary', T.send, () => this.send());
    this.stopBtn = button('btn danger', T.stop, () => this.actions.net.send({ t: 'roverStop' }));
    this.landBtn = button('btn primary vp-go', T.land, () => this.land());
    this.text.spellcheck = false;
    this.text.oninput = () => this.readText(false);
    this.text.onblur = () => this.readText(false);
    try {
      const draft = localStorage.getItem(DRAFT_KEY);
      this.written = draft !== null;
      this.program = parse(draft ?? '').program;
    } catch {
      /* (a new one) */
    }
    draggableSheet(
      this.root,
      this.head,
      () => ({ folded: this.head.offsetHeight + 1, half: innerHeight * HALF, full: innerHeight * FULL }),
      () => {
        this.half = false;
        this.fold(false);
      },
      (s) => {
        this.half = s === 'half';
        this.fold(s === 'folded');
      },
    );
    state.on('mars', () => this.changed());
    state.on('world', () => {
      this.closed = false; // (arriving opens it)
      this.changed();
    });
    state.on('me', () => this.changed());
    state.on('roverYard', () => this.changed());
  }

  private get mine(): MyMarsRover | null {
    return this.state.myMars ?? null;
  }
  /** On Mars' own map, once it is open to us. */
  private get there(): boolean {
    const m = this.mine;
    return this.state.here.world === 'mars' && !this.globe && !!m && m.stage !== 'flying';
  }
  get isOpen(): boolean {
    return this.there && !this.closed;
  }
  get sheetHeight(): number {
    return isSheet() ? this.root.offsetHeight : 0;
  }
  /** Is there a panel to open (the dock's Rover)? */
  get available(): boolean {
    return this.there;
  }
  setGlobe(on: boolean): void {
    this.globe = on;
    this.changed();
  }
  toggle(): void {
    if (!this.isOpen) return this.show();
    this.closed = true;
    this.changed();
  }
  /** From anywhere: to Mars' map, at my rover, with the panel open. */
  show(): void {
    this.closed = false;
    this.fold(false);
    const at = this.mine?.last;
    if (this.state.here.world === 'mars' && !this.globe) {
      if (at) this.actions.flyToTile(at.x + 0.5, at.y + 0.5, Math.max(this.renderer.cam.zoom, 2));
      return;
    }
    goToWorld('mars', false, at ? { x: at.x + 0.5, y: at.y + 0.5, zoom: 2 } : { x: 4096, y: 2048, zoom: 0.01 });
  }
  private fold(on: boolean): void {
    this.folded = on;
    this.changed();
  }

  /** The map was tapped at (x, y): in orbit, that's where it is to land. Whether it took it. */
  pick(x: number, y: number): boolean {
    if (!this.isOpen || this.folded || this.mine?.stage !== 'orbit') return false;
    this.spot = { x, y };
    this.changed();
    return true;
  }

  private changed(): void {
    const { there, isOpen } = this;
    this.root.classList.toggle('hidden', !isOpen);
    document.body.classList.toggle('on-mars', isOpen);
    this.onChange();
    const m = this.mine;
    if (m?.stage !== 'orbit') this.spot = null;
    this.renderer.marsMine = there && m ? { goals: m.goals, done: m.done, pick: m.stage === 'orbit' ? this.spot : null } : null;
    this.renderer.invalidate();
    if (isOpen && !this.timer)
      this.timer = setInterval(() => {
        if (!this.isOpen) {
          clearInterval(this.timer!);
          this.timer = null;
        } else this.renderLive();
      }, 1000);
    if (isOpen) this.render();
  }

  // ---- what shows
  private render(): void {
    const m = this.mine!;
    this.root.classList.toggle('folded', this.folded);
    this.root.classList.toggle('half', this.half);
    this.arrow.setAttribute('aria-expanded', String(!this.folded));
    this.count.textContent = m.stage === 'ground' && m.last ? `${m.last.regs[5]} Wh` : m.stage === 'lost' ? T.lost : '';
    if (this.folded) return;
    const scroll = this.body.scrollTop;
    const parts: HTMLElement[] = [this.live];
    const foot: HTMLElement[] = [];
    if (m.stage === 'orbit') {
      if (this.spot) foot.push(this.landBtn);
    } else if (m.stage === 'ground' && m.last) {
      // (nothing written here yet: the program it runs, to start from)
      if (!this.written && m.program && !this.textMode) {
        this.program = parse(m.program, this.kit).program as Line[];
        this.written = true;
      }
      this.renderGoals();
      this.renderProgram();
      parts.push(el('h3', '', T.goals), this.goalsBox, el('h3', '', T.program), this.progBox);
      foot.push(this.stopBtn, el('span', 'ry-spacer'), this.sendBtn);
    }
    if (m.log.length) {
      this.renderLog();
      parts.push(el('h3', '', T.log), this.logBox);
    }
    if (m.dev)
      parts.push(
        el(
          'div',
          'vp-dev',
          button('btn', T.devOrbit, () => this.dev({ clear: true, orbit: true })),
          button('btn', T.devSkip(10), () => this.dev({ skip: 10 })),
          button('btn', T.devSkip(120), () => this.dev({ skip: 120 })),
        ),
      );
    this.renderLive();
    this.body.replaceChildren(...parts);
    this.foot.replaceChildren(...foot);
    this.foot.classList.toggle('hidden', !foot.length);
    this.body.scrollTop = scroll;
  }
  /** (a test server takes it: net.ts onDevMessage) */
  private dev(o: object): void {
    this.actions.net.send({ t: 'devRover', ...o } as never);
  }

  /** The rows that go by the clock: the stage, battery, wear, where, the sun, the light time, what is on its way. */
  private renderLive(): void {
    const m = this.mine;
    if (!m || this.folded) return;
    const now = Date.now() + this.state.serverOffset,
      out: HTMLElement[] = [];
    if (m.stage === 'orbit') {
      out.push(el('div', 'vp-hint', T.pickSpot));
      if (this.spot) out.push(row2(T.place, T.tile(this.spot.x, this.spot.y)));
    } else if (!m.last) out.push(el('div', 'vp-hint', T.landing));
    else {
      const l = m.last;
      const P = l.regs[5],
        lost = m.stage === 'lost';
      if (lost) out.push(el('div', 'vp-hint bad', T.lost));
      out.push(
        el('div', 'vp-row', el('span', 'muted', T.battery), el('span', '', `${P} / ${ROVER_CAP} Wh`)),
        bar(P / ROVER_CAP, P < ROVER_CAP / 5),
        el('div', 'vp-row', el('span', 'muted', T.wear), el('span', l.wear >= ROVER_WORN / 2 ? 'bad' : '', `${l.wear}%`)),
        bar(l.wear / ROVER_WORN, true),
      );
      const place = button('vp-line mr-place', '', () => this.actions.flyToTile(l.x + 0.5, l.y + 0.5, Math.max(this.renderer.cam.zoom, 2)));
      place.append(el('span', 'muted', T.place), el('span', 'ry-spacer'), el('span', '', T.tile(l.x, l.y)));
      out.push(place);
      out.push(row2(T.sun, sunAt(l.x, l.y, now - lightMs(now)) > 0 ? T.day : T.night));
      out.push(row2(T.light, minutes(lightMs(now))), row2(T.heard, T.ago(fmtDuration(now - l.at))));
      if (!lost) {
        out.push(
          row2(
            '',
            m.running ? T.running(l.line + 1) : l.why ? whyOf(l.why, l) : T.idle,
            m.running ? 'good' : l.why && l.why !== 'end' && l.why !== 'stop' ? 'bad' : '',
          ),
        );
        const regs = m.regs.filter((r) => (LOG_REGS as readonly string[]).includes(r)) as (typeof LOG_REGS)[number][];
        out.push(
          el(
            'div',
            'ry-row ry-regline',
            ...regs.map((r) =>
              el('span', `ry-reg${(MINE as readonly string[]).includes(r) ? '' : ' ro'}`, el('b', '', r), String(l.regs[LOG_REGS.indexOf(r)])),
            ),
          ),
        );
      }
      const back = (arrives: number): string => T.arrives(fmtDuration(arrives - now), fmtDuration(arrives + lightMs(arrives) - now));
      if (m.uplink) out.push(row2(T.sent, back(m.uplink.arrives)));
      if (m.stop) out.push(row2(T.stopSent, back(m.stop.arrives)));
    }
    this.live.replaceChildren(...out);
    this.sendBtn.disabled = !!m.uplink || !this.program.length || size(this.program) > ROVER_MEMORY || m.stage !== 'ground';
    this.stopBtn.disabled = !!m.stop || m.stage !== 'ground' || (!m.running && !m.uplink);
  }

  private renderGoals(): void {
    const m = this.mine!;
    this.goalsBox.replaceChildren(
      ...m.goals.map((g) => {
        const done = m.done[g.kind] !== undefined;
        const b = button(`vp-ask mr-goal${done ? ' done' : ''}`, '', () => this.look(g), g.kind === 'air');
        const more: string[] = [];
        if (!done && g.kind === 'site') more.push(T.siteDrilled(bits(m.progress.site), g.w * g.h));
        if (!done && g.kind === 'air') more.push(`${T.airDay} ${m.progress.airDay ? '✓' : '–'} · ${T.airNight} ${m.progress.airNight ? '✓' : '–'}`);
        if (g.kind !== 'air') more.push(T.tile(g.x, g.y));
        b.append(el('span', 'vp-box', done ? '✓' : ''), el('div', '', copy.marsRover.goals[g.kind], ...more.map((t) => el('div', 'small muted', t))));
        return b;
      }),
    );
  }
  private look(g: MarsGoal): void {
    this.actions.flyToTile(g.x + g.w / 2, g.y + g.h / 2, Math.max(this.renderer.cam.zoom, 2));
    if (isSheet() && !this.half) {
      this.half = true;
      this.changed();
    }
  }

  private renderLog(): void {
    const m = this.mine!;
    this.logBox.replaceChildren(
      ...m.log
        .slice(-LOG_SHOWN)
        .reverse()
        .map((e) => {
          const what: string[] = [logWords(e)];
          if (e.op === 'DRL' && e.value !== undefined) what.push(T.ice(e.value));
          if (e.why && e.op !== 'STOP' && e.op !== 'LOST') what.push(whyOf(e.why, e));
          if (e.hurt) what.push(T.hurt(e.hurt));
          for (const k of e.goals ?? []) what.push(T.done(copy.marsRover.goals[k]));
          return el(
            'div',
            `mr-logline${e.hurt || e.op === 'LOST' ? ' bad' : e.goals ? ' good' : ''}`,
            el('span', 'small muted', hhmm(e.at)),
            el('span', '', what.join(' · ')),
            el('span', 'ry-spacer'),
            el('span', 'small muted', T.tile(e.x, e.y)),
          );
        }),
    );
  }

  // ---- the program: as in the test yard
  private get kit(): Kit {
    const m = this.mine;
    return { ops: new Set((m?.ops ?? []) as Op[]), regs: new Set((m?.regs ?? []).filter((r) => !(MINE as readonly string[]).includes(r)) as Sensor[]) };
  }
  private renderProgram(): void {
    const n = size(this.program);
    const tabs = el(
      'div',
      'vp-steps',
      button(`btn${this.textMode ? '' : ' on'}`, T.program, () => this.textMode && this.toggleText()),
      button(`btn${this.textMode ? ' on' : ''}`, T.text, () => !this.textMode && this.toggleText()),
      el('span', 'ry-spacer'),
      el('span', `ry-count${n > ROVER_MEMORY ? ' bad' : ' muted'}`, T.memory(n, ROVER_MEMORY)),
    );
    if (this.textMode) {
      this.progBox.replaceChildren(tabs, this.text);
      return;
    }
    this.listing();
    this.editor();
    this.palette();
    this.progBox.replaceChildren(tabs, this.listingBox, this.editorBox, this.paletteBox);
  }
  private listing(): void {
    const p = this.program;
    const rows = p.map((l, i) => {
      const label = l.op === 'LABEL';
      const row = el('div', `ry-line${i === this.sel ? ' sel' : ''}${label ? ` label l${l.args[0]}` : ''}`);
      const power = SPEC[l.op].power;
      // (as the yard's: a label heads what follows it, its letter and a rule in its colour)
      if (label) row.append(el('span', 'num', String(i + 1)), rich('ry-lhead', lineWords(l)), el('span', 'ry-rule'));
      else
        row.append(
          el('span', 'num', String(i + 1)),
          opIcon(l.op),
          rich('', lineWords(l)),
          el('span', 'ry-spacer'),
          el('span', 'small muted', power ? Y.wh(power) : ''),
        );
      const x = button('ry-x', '✕', () => {}, false, Y.remove);
      x.onclick = (e) => {
        e.stopPropagation();
        this.sel = i;
        this.remove();
      };
      row.append(x);
      row.onclick = () => {
        this.sel = this.sel === i ? -1 : i;
        this.render();
      };
      return row;
    });
    const end = el(
      'div',
      `ry-line end${this.sel === -1 || this.sel >= p.length ? ' sel' : ''}`,
      el('span', 'num', String(p.length + 1)),
      el('span', 'muted', p.length ? '' : '…'),
    );
    end.onclick = () => {
      this.sel = p.length;
      this.render();
    };
    // the jumps: arcs in the margin from each jump to its label, each in its own lane (as the yard's)
    const NS = 'http://www.w3.org/2000/svg';
    const svg = document.createElementNS(NS, 'svg');
    svg.setAttribute('class', 'arcs');
    const jumps = p
      .map((l, i) => ({ l, i, to: l.op === 'JMP' || l.op === 'JMPIF' ? p.findIndex((x) => x.op === 'LABEL' && x.args[0] === l.args[l.args.length - 1]) : -1 }))
      .filter((j) => j.to >= 0)
      .sort((a, b) => Math.abs(a.i - a.to) - Math.abs(b.i - b.to));
    const lanes: { lo: number; hi: number; lane: number }[] = [];
    for (const j of jumps) {
      const lo = Math.min(j.i, j.to),
        hi = Math.max(j.i, j.to);
      lanes.push({
        lo,
        hi,
        lane: Math.min(
          LANES - 1,
          lanes.reduce((m, o) => (o.lo <= hi && lo <= o.hi ? Math.max(m, o.lane + 1) : m), 0),
        ),
      });
    }
    const gutter = Math.max(30, 10 + LANE * lanes.reduce((m, o) => Math.max(m, o.lane), 0));
    this.listingBox.style.setProperty('--gutter', `${gutter}px`);
    svg.setAttribute('width', String(gutter));
    svg.setAttribute('height', String((p.length + 1) * ROW));
    jumps.forEach((j, k) => {
      const x = gutter - 7 - LANE * lanes[k].lane,
        y1 = j.i * ROW + ROW / 2,
        y2 = j.to * ROW + ROW / 2,
        lab = j.l.args[j.l.args.length - 1];
      const path = document.createElementNS(NS, 'path');
      path.setAttribute('d', `M${gutter} ${y1} H${x} V${y2} H${gutter - 4}`);
      path.setAttribute('class', `arc l${lab}${j.i === this.sel ? ' on' : ''}`);
      const head = document.createElementNS(NS, 'path');
      head.setAttribute('d', `M${gutter} ${y2} l-5 -4 v8 z`);
      head.setAttribute('class', `head l${lab}`);
      svg.append(path, head);
    });
    this.listingBox.replaceChildren(svg, ...rows, end);
  }
  private options(kind: string): string[] {
    if (kind === 'reg') return [...MINE];
    if (kind === 'cmp') return [...CMPS];
    if (kind === 'label') return [...LABELS];
    return [...(this.mine?.regs ?? MINE), ...Array.from({ length: 17 }, (_, k) => String(k - 1))];
  }
  private editor(): void {
    const l = this.program[this.sel];
    if (!l) return void this.editorBox.replaceChildren();
    const parts: HTMLElement[] = [el('span', 'op', opName(l.op))];
    SPEC[l.op].args.forEach((kind, k) => {
      const s = el('select', `ry-pick${kind === 'label' ? ' lab' : ''}`) as HTMLSelectElement;
      const have = LABELS.filter((x) => this.program.some((p) => p.op === 'LABEL' && p.args[0] === x));
      const opts = kind === 'label' && l.op !== 'LABEL' && have.length ? have : this.options(kind);
      if (!opts.includes(l.args[k])) opts.push(l.args[k]);
      for (const o of opts) s.append(new Option(kind === 'label' ? `@${o}` : o, o));
      s.value = l.args[k];
      s.onchange = () => {
        l.args[k] = s.value;
        this.edited();
      };
      parts.push(s);
    });
    const move = (d: number): void => {
      const j = this.sel + d;
      if (j < 0 || j >= this.program.length) return;
      [this.program[this.sel], this.program[j]] = [this.program[j], this.program[this.sel]];
      this.sel = j;
      this.edited();
    };
    parts.push(
      el('span', 'ry-spacer'),
      button('btn small', '↑', () => move(-1), false, Y.moveUp),
      button('btn small', '↓', () => move(1), false, Y.moveDown),
      button('btn small danger', '✕', () => this.remove(), false, Y.remove),
    );
    this.editorBox.replaceChildren(el('div', 'ry-edit', ...parts));
  }
  private palette(): void {
    const kit = this.kit;
    const jumps = kit.ops.has('JMP') || kit.ops.has('JMPIF');
    this.paletteBox.replaceChildren(
      ...OPS.filter((o) => kit.ops.has(o) || (o === 'LABEL' && jumps)).map((o) => {
        const b = button('ry-add', '', () => this.insert(o));
        b.append(opIcon(o), el('span', '', opName(o), el('span', 'small muted', Y.wh(SPEC[o].power))));
        return b;
      }),
    );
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
    this.edited();
  }
  private remove(): void {
    if (this.sel < 0 || this.sel >= this.program.length) return;
    this.program.splice(this.sel, 1);
    this.sel = Math.min(this.sel, this.program.length - 1);
    this.edited();
  }
  private edited(): void {
    this.saveDraft();
    this.render();
  }
  private saveDraft(): void {
    this.written = true;
    try {
      localStorage.setItem(DRAFT_KEY, programText(this.program));
    } catch {
      /* (kept as long as the page is) */
    }
  }
  private toggleText(): void {
    this.textMode = !this.textMode;
    if (this.textMode) this.text.value = programText(this.program);
    else this.readText(true);
    this.render();
    if (this.textMode) this.text.focus();
  }
  private readText(done: boolean): void {
    const r = parse(this.text.value, this.kit);
    this.text.classList.toggle('error', r.error >= 0);
    if (r.error >= 0) return;
    this.program = r.program as Line[];
    this.saveDraft();
    if (done) this.render();
    else this.renderLive();
  }

  private send(): void {
    if (this.textMode) this.readText(true);
    if (!this.program.length) return;
    this.actions.net.send({ t: 'roverUplink', program: programText(this.program) });
  }
  private land(): void {
    if (this.spot) this.actions.net.send({ t: 'roverLand', x: this.spot.x, y: this.spot.y });
  }
}

/** How many tiles of the site are drilled (bits set). */
const bits = (n: number): number => {
  let k = 0;
  for (let v = n; v; v &= v - 1) k++;
  return k;
};
/** A log line's words: the instruction's name, or what happened. */
function logWords(e: RoverLogEntry): string {
  const special = copy.marsRover.log as Record<string, string>;
  return Object.hasOwn(special, e.op) ? special[e.op] : opName(e.op as Op);
}
/** Why a run stopped: the rover's own reasons, else the yard's. */
function whyOf(why: string, e: RoverLogEntry): string {
  const own = copy.marsRover.why as Record<string, string>;
  return Object.hasOwn(own, why) ? own[why] : whyText(why, e.regs[5]);
}
