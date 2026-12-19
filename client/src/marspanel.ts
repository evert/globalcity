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
  unlockedBy,
} from '@globalcity/shared';
import type { Actions } from './actions.ts';
import { goToWorld } from './address.ts';
import { draggableSheet, isSheet } from './draggable.ts';
import { roverCard, type FlightCard } from './flightcard.ts';
import { fmtDuration } from './moonui.ts';
import type { Renderer } from './renderer.ts';
import { lineWords, opIcon, opName, rich, whyText } from './roveryard.ts';
import type { AppState } from './state.ts';

const T = copy.marsRover.panel,
  Y = copy.roverYard.panel;
const DRAFT_KEY = 'globalcity.marsRover';
/** is the log open ('1'), kept in the browser */
const LOG_KEY = 'globalcity.marsRover.log';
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
/** a countdown: "4:07", "1:02:07" */
const clock = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000)),
    h = Math.floor(s / 3600),
    mm = Math.floor((s % 3600) / 60),
    ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
};
/** how long ago, to the minute past one */
const ago = (ms: number): string => T.ago(fmtDuration(ms < 60_000 ? ms : Math.floor(ms / 60_000) * 60_000));
/** the instruction that does each goal (its icon) */
const GOAL_OP: Readonly<Record<MarsGoal['kind'], Op>> = {
  ice: 'DRL',
  site: 'DRL',
  far: 'FWD',
  photo: 'PIC',
  air: 'AIR',
};
/** A program or Stop sent: when it left, reaches the rover, and what it does there is seen here. */
interface Link {
  stop: boolean;
  sent: number;
  arrives: number;
  seen: number;
}
/** a link as drawn, the parts the clock changes */
interface LinkView {
  link: Link;
  label: HTMLElement;
  clock: HTMLElement;
  fill: HTMLElement;
}
/** The rover's registers in the log's order (RoverLogEntry regs). */
const LOG_REGS = ['a', 'b', 'c', 'L', 'D', 'P'] as const;

export class MarsPanel {
  readonly root: HTMLElement;
  private readonly head: HTMLElement;
  private readonly count = el('span', 'vp-count');
  private readonly arrow = el('button', 'vp-fold', '▾') as HTMLButtonElement;
  private readonly body = el('div', 'vp-body');
  private readonly foot = el('div', 'vp-foot');
  /** how it is: the stage, battery, wear, where, the sun, the light time, what it does */
  private readonly live = el('div', 'mr-live');
  /** what is on its way, over the Send and Stop buttons */
  private readonly linkBox = el('div', 'mr-links');
  private readonly btns = el('div', 'mr-btns');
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
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** what tick() changes in place: last heard, the sun, the countdowns (and which phases they were drawn in) */
  private heardEl: HTMLElement | null = null;
  private sunEl: HTMLElement | null = null;
  /** the sun where it is to land (in orbit) */
  private spotSunEl: HTMLElement | null = null;
  private links: LinkView[] = [];
  private linkKey = '';
  private logOpen = false;
  /** the keys still locked shown */
  private lockedOpen = false;
  /** the newest log entry drawn (a newer one flashes) */
  private logAt = 0;
  /** it opened, closed, or has news (UI.refreshDock) */
  onChange: () => void = () => {};
  /** another city's rover's card to show, by (cssX, cssY) (UI.showCard) */
  onCard: (card: FlightCard, cssX: number, cssY: number) => void = () => {};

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
    try {
      this.logOpen = localStorage.getItem(LOG_KEY) === '1';
    } catch {
      /* (closed) */
    }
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
      () => ({
        folded: this.head.offsetHeight + 1,
        half: innerHeight * HALF,
        full: innerHeight * FULL,
      }),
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

  /** A rover was clicked on the map (hits.ts), at (cssX, cssY): mine opens this panel, another city's shows its card. */
  showRover(ownerId: string, cssX: number, cssY: number): void {
    if (ownerId === this.state.me?.id && this.there) {
      this.closed = false;
      return this.fold(false);
    }
    const r = this.state.marsRovers.find((o) => o.ownerId === ownerId);
    if (r) this.onCard(roverCard(r, this.now), cssX, cssY);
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
    this.renderer.marsMine =
      there && m
        ? {
            goals: m.goals,
            done: m.done,
            site: m.progress.site,
            shade: isOpen && m.stage === 'orbit',
            pick: m.stage === 'orbit' ? this.spot : null,
          }
        : null;
    this.renderer.invalidate();
    if (isOpen) this.render();
    else this.stopTimer();
  }

  // ---- what shows
  private render(): void {
    const m = this.mine!;
    this.root.classList.toggle('folded', this.folded);
    this.root.classList.toggle('half', this.half);
    this.arrow.setAttribute('aria-expanded', String(!this.folded));
    this.linkKey = '?'; // (drawn anew)
    if (this.folded) {
      this.heardEl = this.sunEl = null;
      return this.tick();
    }
    const scroll = this.body.scrollTop;
    const parts: HTMLElement[] = [this.live];
    let foot = false;
    this.renderLive();
    if (m.stage === 'orbit') {
      foot = !!this.spot;
      this.btns.replaceChildren(this.landBtn);
    } else if (m.stage === 'ground' && m.last) {
      // (nothing written here yet: the program it runs, to start from)
      if (!this.written && m.program && !this.textMode) {
        this.program = parse(m.program, this.kit).program as Line[];
        this.written = true;
      }
      this.renderGoals();
      this.renderProgram();
      parts.push(el('h3', '', T.goals), this.goalsBox, this.progBox);
      foot = true;
      this.btns.replaceChildren(this.stopBtn, el('span', 'ry-spacer'), this.sendBtn);
    }
    if (m.log.length) parts.push(this.renderLog());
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
    this.body.replaceChildren(...parts);
    this.foot.replaceChildren(this.linkBox, this.btns);
    this.foot.classList.toggle('hidden', !foot);
    this.body.scrollTop = scroll;
    this.tick();
  }
  /** (a test server takes it: net.ts onDevMessage) */
  private dev(o: object): void {
    this.actions.net.send({ t: 'devRover', ...o } as never);
  }
  private get now(): number {
    return Date.now() + this.state.serverOffset;
  }

  /** How it is, as last heard: the stage, battery, wear, where, the sun, the light time, what it does, its registers. */
  private renderLive(): void {
    const m = this.mine!,
      now = this.now,
      out: HTMLElement[] = [];
    this.heardEl = this.sunEl = this.spotSunEl = null;
    if (m.stage === 'orbit') {
      out.push(el('div', 'vp-hint', T.pickSpot));
      if (this.spot) {
        this.spotSunEl = el('span', '', '');
        out.push(row2(T.place, T.tile(this.spot.x, this.spot.y)), row2(T.sun, this.spotSunEl));
      }
    } else if (!m.last) out.push(el('div', 'vp-hint', T.landing));
    else {
      const l = m.last;
      const P = l.regs[5],
        lost = m.stage === 'lost';
      if (lost) out.push(el('div', 'vp-hint bad', T.lost));
      const stat = (label: string, value: HTMLElement | string, more?: HTMLElement): HTMLElement =>
        el('div', 'mr-stat', el('span', 'small muted', label), typeof value === 'string' ? el('span', '', value) : value, ...(more ? [more] : []));
      const place = button('mr-stat mr-place', '', () => this.actions.flyToTile(l.x + 0.5, l.y + 0.5, Math.max(this.renderer.cam.zoom, 2)));
      place.append(el('span', 'small muted', T.place), el('span', '', T.tile(l.x, l.y)));
      this.sunEl = el('span', '', '');
      this.heardEl = el('span', '', '');
      out.push(
        el(
          'div',
          'mr-stats',
          stat(T.battery, el('span', P < ROVER_CAP / 5 ? 'bad' : '', T.batteryWh(P, ROVER_CAP)), bar(P / ROVER_CAP, P < ROVER_CAP / 5)),
          stat(T.wear, el('span', l.wear >= ROVER_WORN / 2 ? 'bad' : '', `${l.wear}%`), bar(l.wear / ROVER_WORN, true)),
          stat(T.sun, this.sunEl),
          place,
          stat(T.light, minutes(lightMs(now))),
          stat(T.heard, this.heardEl),
        ),
      );
      if (!lost) {
        const ops = new Set(m.ops),
          mine = ['SET', 'ADD', 'SUB', 'INC', 'DEC', 'JMPIF'].some((o) => ops.has(o as Op));
        const regs = m.regs.filter(
          (r) => (LOG_REGS as readonly string[]).includes(r) && (mine || !(MINE as readonly string[]).includes(r)),
        ) as (typeof LOG_REGS)[number][];
        const why = !m.running && l.why && l.why !== 'end' && l.why !== 'stop';
        out.push(
          el(
            'div',
            'mr-state',
            el('span', `mr-dot${m.running ? ' good' : why ? ' bad' : ''}`),
            el('span', m.running ? 'good' : why ? 'bad' : '', m.running ? T.running(l.line + 1) : l.why ? whyOf(l.why, l) : T.idle),
          ),
          ...(regs.length
            ? [
                el(
                  'div',
                  'ry-row ry-regline',
                  ...regs.map((r) =>
                    el('span', `ry-reg${(MINE as readonly string[]).includes(r) ? '' : ' ro'}`, el('b', '', r), String(l.regs[LOG_REGS.indexOf(r)])),
                  ),
                ),
              ]
            : []),
        );
      }
    }
    this.live.replaceChildren(...out);
  }

  /** A program and Stop on their way, or arrived and not yet seen to. */
  private linksNow(now: number): Link[] {
    const m = this.mine;
    if (!m || m.stage !== 'ground') return [];
    const out: Link[] = [];
    const add = (stop: boolean, on: { at: number; arrives: number } | null, back: { arrives: number; seen: number } | null): void => {
      if (on)
        out.push({
          stop,
          sent: on.at,
          arrives: on.arrives,
          seen: on.arrives + lightMs(on.arrives),
        });
      else if (back) out.push({ stop, sent: back.arrives - lightMs(back.arrives), ...back });
    };
    add(false, m.uplink, m.upBack);
    add(true, m.stop, m.stopBack);
    return out.filter((k) => now < k.seen);
  }
  /** The countdowns, drawn anew when one starts, changes leg or ends. */
  private renderLinks(links: Link[], now: number): void {
    this.links = links.map((link) => {
      const label = el('span', 'mr-what', ''),
        clk = el('b', 'mr-clock', ''),
        fill = el('i', 'fill');
      const mid = el('i', 'mid');
      mid.style.left = `${(100 * (link.arrives - link.sent)) / (link.seen - link.sent)}%`;
      const view = el(
        'div',
        `mr-link${link.stop ? ' stop' : ''}${now < link.arrives ? ' up' : ' back'}`,
        el('div', 'mr-linkrow', label, clk),
        el('div', 'mr-track', fill, mid),
        el('div', 'mr-times small muted', el('span', '', hhmm(link.sent)), el('span', '', hhmm(link.arrives)), el('span', '', hhmm(link.seen))),
      );
      view.setAttribute('role', 'timer');
      this.linkBox.append(view);
      return { link, label, clock: clk, fill };
    });
  }
  /** What goes by the clock, changed in place: the countdowns, last heard, the sun, the buttons. Again in a second while
   *  something counts down, else when last heard next changes; never while the panel is shut. */
  private tick(): void {
    this.stopTimer();
    const m = this.mine;
    if (!m || !this.isOpen) return;
    const now = this.now;
    const links = this.linksNow(now);
    const key = links.map((k) => `${+k.stop}${+(now < k.arrives)}${k.arrives}`).join();
    if (key !== this.linkKey) {
      this.linkKey = key;
      this.linkBox.replaceChildren();
      this.links = [];
      if (!this.folded) this.renderLinks(links, now);
    }
    for (const v of this.links) {
      const k = v.link,
        up = now < k.arrives;
      v.label.textContent = k.stop ? (up ? T.stopTo : T.stopBack) : up ? T.upTo : T.upBack;
      v.clock.textContent = clock((up ? k.arrives : k.seen) - now);
      v.fill.style.width = `${Math.min(100, (100 * (now - k.sent)) / (k.seen - k.sent))}%`;
    }
    const l = m.last;
    if (l && this.heardEl) this.heardEl.textContent = ago(now - l.at);
    if (l && this.sunEl) this.sunEl.textContent = sunAt(l.x, l.y, now - lightMs(now)) > 0 ? T.day : T.night;
    const spot = m.stage === 'orbit' && this.spotSunEl && this.spot;
    if (spot) this.spotSunEl!.textContent = landingSun(spot.x, spot.y, now);
    // (folded: the countdown in its head)
    const first = links[0];
    const power = m.stage === 'ground' && l ? `${l.regs[5]} Wh` : m.stage === 'lost' ? T.lost : '';
    this.count.textContent = this.folded && first ? `${power} · ${clock((now < first.arrives ? first.arrives : first.seen) - now)}` : power;
    this.buttons(now);
    const wait = spot ? 30_000 : links.length ? 1000 - (now % 1000) + 10 : l && now - l.at >= 60_000 ? 60_000 - ((now - l.at) % 60_000) + 10 : l ? 1000 : 0;
    if (wait) this.timer = setTimeout(() => this.tick(), wait);
  }
  private stopTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
  /** Send while no program is on its way (busy while one is), Stop while there is something to stop. */
  private buttons(now = this.now): void {
    const m = this.mine;
    if (!m) return;
    const upOn = !!m.uplink && now < m.uplink.arrives,
      stopOn = !!m.stop && now < m.stop.arrives;
    this.sendBtn.disabled = upOn || !this.program.length || size(this.program) > ROVER_MEMORY || m.stage !== 'ground';
    this.sendBtn.classList.toggle('busy', upOn);
    this.stopBtn.disabled = stopOn || m.stage !== 'ground' || (!m.running && !m.uplink && !m.upBack);
    this.stopBtn.classList.toggle('busy', stopOn);
  }

  private renderGoals(): void {
    const m = this.mine!;
    const how = T.goalHow;
    this.goalsBox.replaceChildren(
      ...m.goals.map((g) => {
        const done = m.done[g.kind] !== undefined;
        const b = button(`mr-goal${done ? ' done' : ''}`, '', () => this.look(g), g.kind === 'air');
        const mark = (on: boolean): string => (on ? '✓' : '–');
        const what =
          g.kind === 'site'
            ? how.site(done ? g.w * g.h : bits(m.progress.site), g.w * g.h)
            : g.kind === 'air'
              ? how.air(mark(done || m.progress.airDay), mark(done || m.progress.airNight))
              : how[g.kind];
        b.append(
          el('span', 'vp-box', done ? '✓' : ''),
          opIcon(GOAL_OP[g.kind]),
          el('span', 'mr-gtext', el('span', '', copy.marsRover.goals[g.kind]), el('span', 'small muted', what)),
          el('span', 'small muted', g.kind === 'air' ? '' : T.tile(g.x, g.y)),
        );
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

  /** The log: folded, its newest line only (one newer than last drawn flashes); open, the latest LOG_SHOWN. */
  private renderLog(): HTMLElement {
    const m = this.mine!;
    const newest = m.log[m.log.length - 1];
    const fresh = this.logAt > 0 && newest.at > this.logAt;
    this.logAt = newest.at;
    const line = (e: RoverLogEntry, tile: boolean): HTMLElement => {
      const what: string[] = [logWords(e)];
      if (e.op === 'DRL' && e.value !== undefined) what.push(T.ice(e.value));
      if (e.why && e.op !== 'STOP' && e.op !== 'LOST') what.push(whyOf(e.why, e));
      if (e.hurt) what.push(T.hurt(e.hurt));
      for (const k of e.goals ?? []) what.push(T.done(copy.marsRover.goals[k]));
      return el(
        'span',
        `mr-logline${e.hurt || e.op === 'LOST' ? ' bad' : e.goals ? ' good' : ''}`,
        el('span', 'small muted', hhmm(e.at)),
        el('span', 'mr-logwhat', what.join(' · ')),
        ...(tile ? [el('span', 'ry-spacer'), el('span', 'small muted', T.tile(e.x, e.y))] : []),
      );
    };
    const head = button(`mr-logh${this.logOpen ? ' open' : ''}`, '', () => {
      this.logOpen = !this.logOpen;
      try {
        localStorage.setItem(LOG_KEY, this.logOpen ? '1' : '0');
      } catch {
        /* (for as long as the page is open) */
      }
      this.render();
    });
    head.setAttribute('aria-expanded', String(this.logOpen));
    head.append(el('span', 'mr-arrow', '▸'), el('span', 'mr-logtitle', T.log));
    if (!this.logOpen) {
      const last = line(newest, false);
      if (fresh) last.classList.add('new');
      head.append(last);
      return el('div', 'mr-log', head);
    }
    const rows = m.log
      .slice(-LOG_SHOWN)
      .reverse()
      .map((e) => line(e, true));
    if (fresh) rows[0].classList.add('new');
    return el('div', 'mr-log open', head, el('div', 'mr-loglines', ...rows));
  }

  // ---- the program: as in the test yard
  private get kit(): Kit {
    const m = this.mine;
    return {
      ops: new Set((m?.ops ?? []) as Op[]),
      regs: new Set((m?.regs ?? []).filter((r) => !(MINE as readonly string[]).includes(r)) as Sensor[]),
    };
  }
  private renderProgram(): void {
    const n = size(this.program);
    const text = button(`btn small${this.textMode ? ' on' : ''}`, T.text, () => this.toggleText());
    text.setAttribute('aria-pressed', String(this.textMode));
    const tabs = el(
      'div',
      'mr-proghead',
      el('h3', '', T.program),
      el('span', `ry-count${n > ROVER_MEMORY ? ' bad' : ' muted'}`, T.memory(n, ROVER_MEMORY)),
      el('span', 'ry-spacer'),
      text,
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
      .map((l, i) => ({
        l,
        i,
        to: l.op === 'JMP' || l.op === 'JMPIF' ? p.findIndex((x) => x.op === 'LABEL' && x.args[0] === l.args[l.args.length - 1]) : -1,
      }))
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
  /** The keys of what it can run; then, folded under a toggle, the ones the yard has yet to unlock, each with its level. */
  private palette(): void {
    const kit = this.kit;
    const key = (o: Op): HTMLButtonElement => {
      const b = button('ry-add', '', () => this.insert(o));
      b.append(opIcon(o), el('span', '', opName(o), el('span', 'small muted', Y.wh(SPEC[o].power))));
      return b;
    };
    const locked = OPS.filter((o) => !kit.ops.has(o) && unlockedBy(o)).sort((a, b) => unlockedBy(a) - unlockedBy(b));
    const out: HTMLElement[] = OPS.filter((o) => kit.ops.has(o)).map(key);
    if (locked.length) {
      const t = button(`mr-more${this.lockedOpen ? ' open' : ''}`, '', () => {
        this.lockedOpen = !this.lockedOpen;
        this.render();
      });
      t.setAttribute('aria-expanded', String(this.lockedOpen));
      t.append(el('span', 'mr-arrow', '▸'), el('span', '', T.locked(locked.length)));
      out.push(t);
      if (this.lockedOpen)
        for (const o of locked) {
          const b = button('ry-add locked', '', () => {}, true);
          b.append(opIcon(o), el('span', '', opName(o), el('span', 'small muted', T.yardLevel(unlockedBy(o)))));
          out.push(b);
        }
    }
    this.paletteBox.replaceChildren(...out);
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
    else this.buttons();
  }

  private send(): void {
    if (this.textMode) this.readText(true);
    if (!this.program.length) return;
    this.actions.net.send({
      t: 'roverUplink',
      program: programText(this.program),
    });
  }
  private land(): void {
    if (this.spot) this.actions.net.send({ t: 'roverLand', x: this.spot.x, y: this.spot.y });
  }
}

/** The sun where a rover lands now (it touches down as Land here reaches the server): day or night, and how long till
 *  that changes, to the minute ("Day · 5 h 20 min of light left"); just day or night where it doesn't change in a sol. */
function landingSun(x: number, y: number, now: number): string {
  const day = sunAt(x, y, now) > 0;
  const SOL = 24.7 * 3_600_000,
    STEP = 600_000;
  let t = now + STEP;
  while (t < now + SOL && sunAt(x, y, t) > 0 === day) t += STEP;
  if (t >= now + SOL) return day ? T.day : T.night;
  // (to the minute, within the last ten)
  t -= STEP;
  while (sunAt(x, y, t) > 0 === day) t += 60_000;
  const left = fmtDuration(Math.max(60_000, Math.round((t - now) / 60_000) * 60_000));
  return day ? T.landDay(left) : T.landNight(left);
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
