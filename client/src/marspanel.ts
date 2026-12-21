// My rover on Mars (shared/src/marsrover.ts): its panel beside Mars' map, in the Venus lander panel's looks. One panel
// for every stage (marsprogram.ts panelModel): its program, written as in the test yard (its lines in words, the keys
// of what it can run, or as text), Send, and the status of a command on its way and of what it runs. In orbit the
// program is a single Land, at the tile picked on the map, and the kit that one key; on the ground, how it is (battery,
// wear, where, the sun, the light time), its goals, the program, Stop and its log. A command takes the light time to
// reach Mars; what the rover does is seen here as it happens (server/src/marsrovers.ts). Under it all, the survey
// reports of the city's landing sites, side by side; once a rover has done all its goals it parks, its survey done.
import {
  AIR_SAMPLES,
  noProgress,
  claimClash,
  CMPS,
  LABELS,
  MINE,
  ROVER_CAP,
  MARS_GOAL_KINDS,
  HEAT_PER_H,
  KEYS,
  ROVER_LANDING_MS,
  ROVER_MEMORY,
  ROVER_WORN,
  SPEC,
  copy,
  kitHas,
  dropWhy,
  landingGoals,
  landingWhy,
  lightMs,
  marsGoalName,
  parse,
  REACH_R,
  programText,
  size,
  sunAt,
  sunPower,
  type Kit,
  type Line,
  type LandingWhy,
  type MarsGoal,
  type MarsGoalKind,
  type MyMarsRover,
  type Op,
  type Program,
  type RoverLogEntry,
  type AirSample,
  type SurveyReport,
  unlockedBy,
  MARS_CARGO,
  under,
} from '@globalcity/shared';
import type { Actions } from './actions.ts';
import { goToWorld } from './address.ts';
import { draggableSheet, isSheet } from './draggable.ts';
import { roverCard, siteCard, type FlightCard } from './flightcard.ts';
import { LinkStatus, clock, hhmm } from './linkstatus.ts';
import { linkView, panelModel, shownNext, shownRover, type Link, type PanelModel } from './marsprogram.ts';
import { baseBlock, baseGround, landText, machineChips, type CrewTool } from './marsbasepanel.ts';
import type { BaseGhosts } from './marsbaseart.ts';
import { fmtDuration } from './moonui.ts';
import type { Renderer } from './renderer.ts';
import { insertLine, nudged, removeLine } from './roveredit.ts';
import { drawListing, numberedText, showTextError, valueField } from './roverlisting.ts';
import { gameYard } from './roverhost.ts';
import { ProgramShelf } from './roverprograms.ts';
import { opIcon, opName, regLabel, regTip, whyText, withSandboxIcon } from './roveryard.ts';
import type { AppState } from './state.ts';

const T = copy.marsRover.panel,
  Y = copy.roverYard.panel;
const DRAFT_KEY = 'globalcity.marsRover';
/** the panel's model while a machine picked has yet to be heard of (nothing drawn from it) */
const EMPTY = {
  stage: 'flying',
  ops: [],
  regs: [],
  memory: 0,
  last: null,
  running: false,
  program: '',
  uplink: null,
  stop: null,
  landing: null,
  log: [],
  goals: [],
  progress: noProgress(),
  done: {},
  reports: [],
  landedAt: 0,
  light: 0,
} as MyMarsRover;
/** (a test server: devBase) a first cargo, as a dev button lands it */
const DEV_CARGO = { robot: 2, rover: 1, solar: 4, battery: 1, icemine: 1, fuelplant: 1, tankch4: 1, tanko2: 1, cable: 2 };
/** is the log open ('1'), kept in the browser */
const LOG_KEY = 'globalcity.marsRover.log';
/** is the report open ('1') */
const REPORT_KEY = 'globalcity.marsRover.report';
/** How much of a phone's height it takes, open and half open (style.css, as Venus'). */
const FULL = 0.56,
  HALF = 0.3;
/** Log lines shown. */
const LOG_SHOWN = 20;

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
const bar = (share: number, warn = false): HTMLElement => {
  const i = el('i', warn ? 'warn' : '');
  i.style.width = `${Math.max(0, Math.min(100, share * 100))}%`;
  return el('div', 'vp-bar', i);
};
/** A day and time, for the report. */
const when = (ms: number): string => `${new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${hhmm(ms)}`;
const minutes = (ms: number): string => T.minutes(Math.max(1, Math.round(ms / 60_000)));

/** How long till a rover at (x, y) with `P` Wh is full, left to the sun as the server charges it (ten minutes at a time,
 *  the heaters taking theirs at night): ms, 0 when full, null if not within a few sols. */
export function untilFull(x: number, y: number, P: number, now: number, cap = ROVER_CAP): number | null {
  const SEG = 600_000;
  let wh = P;
  for (let t = now; t < now + 4 * 88_775_000; t += SEG) {
    if (wh >= cap) return t - now;
    const mid = t + SEG / 2;
    wh = sunAt(x, y, mid) <= 0 ? Math.max(0, wh - HEAT_PER_H / 6) : wh + sunPower(x, y, mid);
  }
  return null;
}
/** A time ahead, in hours and minutes. */
const hoursMinutes = (ms: number): string => {
  const m = Math.max(1, Math.round(ms / 60_000));
  return m < 60 ? T.minutes(m) : T.hoursMinutes(Math.floor(m / 60), m % 60);
};
/** how long ago, to the minute past one */
const ago = (ms: number): string => T.ago(fmtDuration(ms < 60_000 ? ms : Math.floor(ms / 60_000) * 60_000));
/** the instruction that does each goal (its icon) */
const GOAL_OP: Readonly<Record<MarsGoal['kind'], Op>> = {
  ice: 'DRL',
  site: 'DRL',
  rim: 'PIC',
  river: 'DRL',
  shield: 'PIC',
  far: 'FWD',
  photo: 'PIC',
  air: 'AIR',
};
/** A heads-up this long before a command reaches Mars, if the player isn't watching (ms). */
const HEADS_UP_MS = 20_000;
/** The zoom the map flies to, to watch the rover (its landing reads well there). */
const WATCH_ZOOM = 3;
/** The rover's registers in the log's order (RoverLogEntry regs). */
const LOG_REGS = ['a', 'b', 'c', 'H', 'L', 'D', 'P'] as const;
/** a log entry's register r (H from the way it faced; the rest kept in its regs, LOG_REGS without H) */
const logReg = (e: RoverLogEntry, r: (typeof LOG_REGS)[number]): number => (r === 'H' ? e.dir : e.regs[LOG_REGS.filter((q) => q !== 'H').indexOf(r as never)]);

export class MarsPanel {
  readonly root: HTMLElement;
  private readonly head: HTMLElement;
  private readonly count = el('span', 'vp-count');
  private readonly arrow = el('button', 'vp-fold', '▾') as HTMLButtonElement;
  private readonly body = el('div', 'vp-body');
  /** what it does now (Running line n, End of program) and its registers: under the program */
  private readonly stateBox = el('div', 'mr-statebox');
  /** what is on its way, over Stop and Send: under the program, over the report and the log */
  private readonly actionsBox = el('div', 'mr-actions');
  /** how it is: the stage, battery, wear, where, the sun, the light time, what it does */
  private readonly live = el('div', 'mr-live');
  /** what is on its way, over the Send and Stop buttons (linkstatus.ts) */
  private readonly linkBox = new LinkStatus(linkView);
  private readonly btns = el('div', 'mr-btns');
  private readonly goalsBox = el('div', 'mr-goals');
  private readonly progBox = el('div', 'mr-prog');
  private readonly listingBox = el('div', 'ry-listing');
  private readonly editorBox = el('div', '');
  private readonly paletteBox = el('div', 'ry-palette');
  private readonly logBox = el('div', 'mr-log');
  private readonly text = el('textarea', 'ry-text') as HTMLTextAreaElement;
  private readonly textErr = el('div', 'ry-texterr hidden');
  private readonly textBox = numberedText(this.text);
  private readonly sendBtn: HTMLButtonElement;
  private readonly stopBtn: HTMLButtonElement;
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
  /** the test yard's sandbox opened with the program written here (ui.ts: only for a city with a yard) */
  onSandbox: ((text: string) => void) | null = null;
  private readonly sandboxBtn: HTMLButtonElement;
  /** the stored programs (roverprograms.ts), under the program's head once opened */
  private readonly shelf: ProgramShelf;
  private shelfOpen = false;
  /** where it is to land (in orbit), and whether it can: a rover there would have its goals in reach (landingGoals);
   *  null while the map's heights round it load */
  private spot: { x: number; y: number } | null = null;
  private spotOk: boolean | null = null;
  /** why it can't land on the tile picked (spotOk false) */
  private spotWhy: LandingWhy | null = null;
  /** the base site a landing there would have (the plot picked with it), once checked */
  private spotSite: MarsGoal | null = null;
  /** the panel as last drawn: what tick() compares with (a phase begun or ended, a line lit: drawn anew) */
  private drawnKey = '';
  /** the heads-up: its timer, and the arrivals already told of */
  private headsTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly warned = new Set<number>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  /** what tick() changes in place: last heard, the sun, the countdowns (and which phases they were drawn in) */
  private heardEl: HTMLElement | null = null;
  private sunEl: HTMLElement | null = null;
  /** the sun where it is to land (in orbit) */
  private spotSunEl: HTMLElement | null = null;
  private logOpen = false;
  private reportOpen = false;
  /** the keys still locked shown */
  private lockedOpen = false;
  /** the newest log entry drawn (a newer one flashes) */
  private logAt = 0;
  /** it opened, closed, or has news (UI.refreshDock) */
  onChange: () => void = () => {};
  /** another city's rover's card to show, by (cssX, cssY) (UI.showCard) */
  onCard: (card: FlightCard, cssX: number, cssY: number) => void = () => {};
  /** a heads-up toast, its button's words, and what it (or a click on it) does (UI.toast) */
  onHeadsUp: (msg: string, button: string, go: () => void) => void = () => {};
  /** (main.ts) follow my rover on its way down from orbit in the space view, if it can be */
  follow: () => boolean = () => false;
  /** the machine the panel programs: '' the survey rover, else one of the base's (marsbase.ts) by id */
  private subject = '';
  /** the cargo rocket whose landing spot is being picked on the map, and the spot */
  private cargoPick: string | null = null;
  private titleEl!: HTMLElement;
  /** what the crew's clicks on the map do (crew on Mars) */
  private tool: CrewTool = null;
  private cargoSpot: { x: number; y: number } | null = null;
  /** the commands on their way to my cargo landers (linkstatus.ts) */
  private readonly cargoLinks = new LinkStatus(linkView);

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly renderer: Renderer,
  ) {
    this.arrow.type = 'button';
    this.arrow.setAttribute('aria-label', T.title);
    this.titleEl = el('strong', '', T.title);
    this.head = el('div', 'vp-head side-head', this.titleEl, this.count, this.arrow);
    this.head.addEventListener('click', () => {
      this.half = false;
      this.fold(!this.folded);
    });
    this.root = el('div', 'panel side hidden', this.head, this.body);
    this.root.id = 'marsPanel';
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', T.open);
    this.sendBtn = button('btn primary', T.send, () => this.send());
    this.sandboxBtn = button('btn', '', () => this.onSandbox?.(this.model().landing ? '' : this.textMode ? this.text.value : programText(this.program)));
    withSandboxIcon(this.sandboxBtn, Y.openSandbox);
    this.stopBtn = button('btn danger', T.stop, () => this.actions.net.send(this.subject ? { t: 'baseStop', id: this.subject } : { t: 'roverStop' }));
    try {
      this.logOpen = localStorage.getItem(LOG_KEY) === '1';
      this.reportOpen = localStorage.getItem(REPORT_KEY) === '1';
    } catch {
      /* (closed) */
    }
    this.shelf = new ProgramShelf(gameYard(state, actions), {
      text: () => this.keepText(),
      load: (text) => this.load(text),
      close: () => {
        this.shelfOpen = false;
        this.render();
      },
      closable: () => true,
    });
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
    state.on('mars', () => {
      this.changed();
      this.headsUp();
    });
    state.on('world', () => {
      this.closed = false; // (arriving opens it)
      this.changed();
    });
    state.on('me', () => this.changed());
    state.on('roverYard', () => this.changed());
  }

  /** the machine the panel programs as shown: in step with its sprite on the map (marsprogram.ts shownRover); my
   *  survey rover, or the base's machine picked (null till its news is here) */
  private get mine(): MyMarsRover | null {
    if (this.subject) {
      const w = this.state.marsMachine;
      return w?.id === this.subject && w.mine ? shownRover(w.mine, this.now) : null;
    }
    return this.survey;
  }
  /** my survey rover as shown */
  private get survey(): MyMarsRover | null {
    const m = this.state.myMars;
    return m ? shownRover(m, this.now) : null;
  }
  /** On Mars (its map or its globe), once my rover is there (or while another is on its way, a survey reported), or
   *  my base. */
  private get there(): boolean {
    const m = this.survey;
    return this.state.here.world === 'mars' && ((!!m && (m.stage !== 'flying' || m.reports.length > 0)) || !!this.state.myBase);
  }
  /** Program machine `id` ('' my survey rover): its own draft, its news asked for. */
  private select(id: string): void {
    if (id === this.subject) return;
    this.subject = id;
    this.actions.watchMachine(id);
    this.sel = -1;
    this.textMode = false;
    try {
      const draft = localStorage.getItem(this.draftKey);
      this.written = draft !== null;
      this.program = parse(draft ?? '').program as Line[];
    } catch {
      this.written = false;
      this.program = [];
    }
    this.changed();
  }
  private get draftKey(): string {
    return this.subject ? `${DRAFT_KEY}.${this.subject}` : DRAFT_KEY;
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
  showRover(ref: string, cssX: number, cssY: number): void {
    const [ownerId, mid] = ref.split('#');
    if (ownerId === this.state.me?.id && this.there) {
      this.closed = false;
      this.select(mid ?? '');
      return this.fold(false);
    }
    const r = this.state.marsRovers.find((o) => o.ownerId === ownerId && o.mid === mid);
    if (r) this.onCard(roverCard(r, this.now), cssX, cssY);
  }
  /** Something at a Mars base clicked on the map (marsbaseart.ts): its card. */
  showBase(ref: { ownerId: string; what: 'mod' | 'crate' | 'lander'; id: number }, cssX: number, cssY: number): void {
    const b = this.state.marsBases.find((q) => q.ownerId === ref.ownerId);
    if (!b) return;
    const B = copy.marsBase;
    // (my crew's hands: a crate clicked is the one to place, a module clicked packed up with Pack up on)
    if (ref.ownerId === this.state.me?.id && this.state.myBase?.crew.here) {
      if (ref.what === 'crate' && this.tool?.kind !== 'pack') {
        this.setTool({ kind: 'place', crate: ref.id });
        if (this.isOpen) return;
      } else if (ref.what === 'mod' && this.tool?.kind === 'pack') {
        this.actions.net.send({ t: 'marsUnbuild', id: ref.id });
        return;
      }
    }
    const whose = { text: B.panel.sBase(b.cityName), muted: true };
    if (ref.what === 'mod') {
      const m = b.mods.find((q) => q.id === ref.id);
      if (m) this.onCard({ title: B.items[m.kind], color: b.color, rows: [{ text: m.on ? B.panel.working : B.panel.idle }, whose] }, cssX, cssY);
    } else if (ref.what === 'crate') {
      const c = b.crates.find((q) => q.id === ref.id);
      if (c) this.onCard({ title: B.items[c.kind], color: b.color, rows: [{ text: B.panel.packed }, whose] }, cssX, cssY);
    } else {
      const l = b.landers[ref.id];
      if (l)
        this.onCard(
          { title: l.crew ? B.panel.crewLander : B.panel.lander, color: b.color, rows: [{ text: `${B.panel.landed} ${when(l.at)}` }, whose] },
          cssX,
          cssY,
        );
    }
  }

  /** A claimed base site clicked on the map: its card (my own: the report). */
  showSite(ownerId: string, cssX: number, cssY: number): void {
    if (ownerId === this.state.me?.id && this.there && this.mine?.reports.length) return this.openReport();
    const s = this.state.marsSites.find((o) => o.ownerId === ownerId);
    if (s) this.onCard(siteCard(s), cssX, cssY);
  }

  /** The map was tapped at (x, y): in orbit, that's where it is to land. Whether it took it. */
  pick(x: number, y: number): boolean {
    const t = this.tool;
    if (t && this.state.myBase?.crew.here) {
      if (t.kind === 'cable') this.actions.net.send({ t: 'marsCable', x, y });
      else if (t.kind === 'place') {
        const c = this.state.marsBases.find((q) => q.ownerId === this.state.me?.id)?.crates.find((q) => q.id === t.crate);
        if (c) {
          const d = MARS_CARGO[c.kind];
          this.actions.net.send({ t: 'marsBuild', id: c.id, x: x - Math.floor((d.w! - 1) / 2), y: y - Math.floor((d.h! - 1) / 2) });
        }
        this.setTool(null);
      } else {
        const m = this.state.marsBases.find((q) => q.ownerId === this.state.me?.id)?.mods.find((q) => under(q, x, y));
        if (m) this.actions.net.send({ t: 'marsUnbuild', id: m.id });
      }
      return true;
    }
    if (this.isOpen && !this.folded && this.cargoPick) {
      this.cargoSpot = { x, y };
      this.changed();
      return true;
    }
    if (!this.isOpen || this.folded || this.mine?.stage !== 'orbit') return false;
    this.spot = { x, y };
    this.spotOk = null;
    this.spotSite = null;
    this.check();
    this.changed();
    return true;
  }

  private changed(): void {
    const { there, isOpen } = this;
    this.root.classList.toggle('hidden', !isOpen);
    document.body.classList.toggle('on-mars', isOpen);
    this.onChange();
    // (the machine picked gone: back to the survey rover)
    const base = this.state.myBase;
    if (this.subject && !base?.machines.some((q) => q.id === this.subject && !q.lost)) {
      this.subject = '';
      this.actions.watchMachine('');
      return this.changed();
    }
    if (this.cargoPick && !base?.cargo.some((q) => q.id === this.cargoPick && q.stage === 'orbit')) this.cargoPick = this.cargoSpot = null;
    if (!base?.crew.here) this.tool = null;
    this.renderer.marsGhosts = there ? this.ghosts() : null;
    const m = this.survey;
    if (m?.stage !== 'orbit') this.spot = null;
    // (the tile it is to land on: picked, or Land on its way there)
    const pick = m?.stage === 'orbit' ? this.spot : m?.landing && this.now < m.landing.arrives ? m.landing : null;
    this.renderer.marsMine =
      there && m
        ? {
            goals: m.goals,
            done: m.done,
            site: m.progress.site,
            shade: isOpen && m.stage === 'orbit',
            pick: pick && { x: pick.x, y: pick.y },
            plot: m.stage === 'orbit' ? this.spotSite : null,
          }
        : null;
    this.renderer.invalidate();
    if (isOpen) this.render();
    else this.stopTimer();
  }
  private setTool(t: CrewTool): void {
    this.tool = t;
    this.changed();
  }
  /** What of my base the map shows besides: where my robot picked sets down what it holds, where my cargo lands. */
  private ghosts(): BaseGhosts | null {
    const mm = this.subject ? this.mine : null,
      carry = mm?.machine?.carry;
    const drop = carry && mm?.last && !mm.running ? { kind: carry, x: mm.last.x, y: mm.last.y, dir: mm.last.dir } : null;
    const s = this.cargoPick ? this.cargoSpot : null;
    const land = s ? { x: s.x, y: s.y, ok: this.cargoWhy(s.x, s.y) === null } : null;
    return drop || land ? { drop, land } : null;
  }
  /** Why my cargo lander can't land with its top-left on (x, y) (null: it can, or not known yet). */
  private cargoWhy(x: number, y: number): string | null {
    const base = this.state.myBase,
      h = this.renderer.marsHeights;
    if (!base || !h.ready(x - 1, y - 1, x + 3, y + 3)) return null;
    const me = this.state.me?.id;
    const g = baseGround(
      base,
      this.state.marsBases.find((b) => b.ownerId === me),
      h,
      this.state.marsRovers.filter((r) => r.ownerId === me && r.mid !== undefined),
    );
    return landText(g, x, y);
  }
  /** The base's part of the panel: the machines to pick, then (the survey rover picked) what the base holds. */
  private baseParts(now: number): HTMLElement[] {
    const base = this.state.myBase;
    if (!base) return [];
    const hooks = {
      subject: this.subject,
      survey: this.state.myMars?.joined ? copy.marsBase.panel.base : this.state.myMars ? T.title : null,
      select: (id: string) => this.select(id),
      picking: this.cargoPick,
      spot: this.cargoSpot && { ...this.cargoSpot, why: this.cargoWhy(this.cargoSpot.x, this.cargoSpot.y) },
      pick: (id: string | null) => {
        this.cargoPick = id;
        this.cargoSpot = null;
        this.changed();
      },
      land: (id: string) => {
        const s = this.cargoSpot;
        if (s) this.actions.net.send({ t: 'cargoLand', id, x: s.x, y: s.y });
        this.cargoPick = this.cargoSpot = null;
        this.changed();
      },
      tool: this.tool,
      setTool: (t: CrewTool) => this.setTool(t),
      sendHome: () => this.actions.net.send({ t: 'marsSendHome' }),
      now,
    };
    const chips = machineChips(base, hooks);
    const out = chips ? [chips] : [];
    if (!this.subject) out.push(baseBlock(base, hooks));
    // (the cargo landings on their way: as the rover's commands show)
    const links: Link[] = base.cargo.flatMap((k) =>
      k.landing && now < k.landing.down ? [{ kind: 'land' as const, sent: k.landing.at, arrives: k.landing.arrives, end: k.landing.down }] : [],
    );
    this.cargoLinks.clear();
    if (links.length) {
      this.cargoLinks.draw(links, now);
      out.push(this.cargoLinks.root);
    }
    return out;
  }

  /** The panel now: one model for orbit, the landing and the ground (marsprogram.ts). */
  private model(now = this.now): PanelModel {
    return panelModel(this.mine ?? EMPTY, this.spot, this.program, now);
  }
  /** What tick() redraws the panel for: the commands' phases, the line lit. */
  private keyOf(p: PanelModel, now: number): string {
    return `${p.links.map((k) => `${k.kind}${+(now < k.arrives)}${k.arrives}`).join()}|${p.lit}|${+p.landing}|${this.spotOk}|${this.mine?.last?.seen}|${this.baseKey(now)}`;
  }
  /** What of the base tick() redraws the panel for: its cargo's stages and their minutes, its landings' phases. */
  private baseKey(now: number): string {
    const b = this.state.myBase;
    if (!b) return '';
    return b.cargo
      .map(
        (k) =>
          `${k.stage}${k.stage === 'flying' ? Math.floor((k.arriveAt - now) / 60_000) : ''}${k.landing ? +(now < k.landing.arrives) + +(now < k.landing.down) : ''}`,
      )
      .join();
  }

  // ---- what shows
  private render(): void {
    const now = this.now;
    // (once the city has a base: the Mars base)
    this.titleEl.textContent = this.state.myBase ? copy.marsBase.panel.title : T.title;
    const m = this.mine;
    if (!m) {
      // (a machine picked, its news on its way: the base's part only)
      this.body.replaceChildren(...this.baseParts(now));
      return;
    }
    if (!this.subject && m.joined) {
      // (the survey rover works at the base now: the base, and the survey's report)
      this.linkBox.clear();
      const parts = this.baseParts(now);
      if (m.reports.length) parts.push(this.renderReport());
      if (m.dev) parts.push(el('div', 'vp-dev', ...this.baseDev()));
      this.body.replaceChildren(...parts);
      return;
    }
    this.root.classList.toggle('folded', this.folded);
    this.root.classList.toggle('half', this.half);
    this.arrow.setAttribute('aria-expanded', String(!this.folded));
    const p = this.model(now);
    this.drawnKey = this.keyOf(p, now);
    this.linkBox.clear();
    if (this.folded) {
      this.heardEl = this.sunEl = this.spotSunEl = null;
      return this.tick();
    }
    const scroll = this.body.scrollTop;
    const parts: HTMLElement[] = [...this.baseParts(now), this.live];
    this.renderLive(p);
    // (nothing written here yet: the program it runs, to start from)
    if (!p.landing && m.stage === 'ground' && !this.written && m.program && !this.textMode) {
      this.program = parse(m.program, p.kit).program as Line[];
      this.written = true;
      p.lines = this.program;
    }
    if (p.goals) {
      this.renderGoals();
      parts.push(el('h3', '', T.goals), this.goalsBox);
    }
    if (p.buttons.length) {
      this.renderProgram(p);
      parts.push(this.progBox);
    }
    if (this.stateBox.childElementCount) parts.push(this.stateBox);
    if (p.buttons.length) parts.push(this.actionsBox);
    // (Stop on the left; the sandbox, to try the program first, beside Send)
    const sb = this.onSandbox ? [this.sandboxBtn] : [];
    this.btns.replaceChildren(...p.buttons.flatMap((k) => (k === 'stop' ? [this.stopBtn] : [el('span', 'ry-spacer'), ...sb, this.sendBtn])));
    if (m.reports.length) parts.push(this.renderReport());
    if (m.log.length) parts.push(this.renderLog());
    if (m.dev)
      parts.push(
        el(
          'div',
          'vp-dev',
          button('btn', T.devOrbit, () => this.dev({ clear: true, orbit: true })),
          button('btn', T.devSkip(1), () => this.dev({ skip: 1 })),
          button('btn', T.devSkip(10), () => this.dev({ skip: 10 })),
          button('btn', T.devSkip(120), () => this.dev({ skip: 120 })),
          ...(m.stage === 'ground' && m.last && !this.subject ? [button('btn', T.devDone, () => this.dev({ done: true }))] : []),
          ...(this.survey?.stage === 'parked' || this.state.myBase ? this.baseDev() : []),
        ),
      );
    this.body.replaceChildren(...parts);
    this.linkBox.draw(p.links, now);
    this.actionsBox.replaceChildren(this.linkBox.root, this.btns);
    this.body.scrollTop = scroll;
    this.tick();
  }
  /** (a test server) the base's dev buttons: a cargo down, the tanks full, two hours on */
  private baseDev(): HTMLElement[] {
    // (a cargo rocket in orbit with a manifest typed in, "robot 2, habitat 1"; a crew rocket in orbit, 4 aboard)
    const orbitCargo = (): void => {
      const text = window.prompt(
        T.devOrbitCargoAsk,
        Object.entries(DEV_CARGO)
          .map(([k, n]) => `${k} ${n}`)
          .join(', '),
      );
      if (!text) return;
      const cargo: Record<string, number> = {};
      for (const part of text.split(',')) {
        const [k, n] = part.trim().split(/\s+/);
        if (k) cargo[k] = Number(n ?? 1);
      }
      this.actions.net.send({ t: 'devBase', orbitCargo: cargo } as never);
    };
    return [
      button('btn', T.devOrbitCargo, orbitCargo),
      button('btn', T.devOrbitCrew, () => this.actions.net.send({ t: 'devBase', orbitCrew: 4 } as never)),
      button('btn', T.devCargo, () => this.actions.net.send({ t: 'devBase', cargo: DEV_CARGO } as never)),
      button('btn', T.devFuel, () => this.actions.net.send({ t: 'devBase', fuel: true } as never)),
      button('btn', T.devCrew, () => this.actions.net.send({ t: 'devBase', crew: 4 } as never)),
      button('btn', `${T.devSkip(120)} · ${copy.marsBase.panel.base}`, () => this.actions.net.send({ t: 'devBase', skip: 120 } as never)),
    ];
  }
  /** (a test server takes it: net.ts onDevMessage) */
  private dev(o: object): void {
    this.actions.net.send({ t: 'devRover', ...o } as never);
  }
  private get now(): number {
    return Date.now() + this.state.serverOffset;
  }

  /** How it is: on the ground its readings (battery, wear, the sun, where, the light time, when last heard), what it
   *  does and its registers; in orbit, before a site is picked, what to do. */
  private renderLive(p: PanelModel): void {
    const m = this.mine!,
      now = this.now,
      out: HTMLElement[] = [];
    this.heardEl = this.sunEl = this.spotSunEl = null;
    this.stateBox.replaceChildren();
    if (m.stage === 'orbit' && !this.spot) out.push(el('div', 'vp-hint', T.pickSpot));
    else if (p.stats && m.last) {
      const l = m.last;
      const P = l.regs[5],
        lost = m.stage === 'lost',
        parked = m.stage === 'parked';
      if (lost) out.push(el('div', 'vp-hint bad', T.lost));
      if (parked) out.push(el('div', 'vp-hint good', T.parked));
      if (m.machine?.carry) out.push(el('div', 'vp-hint', copy.marsBase.panel.holds(copy.marsBase.items[m.machine.carry])));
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
          (() => {
            const cap = m.machine?.cap ?? ROVER_CAP;
            const b = stat(T.battery, el('span', P < cap / 5 ? 'bad' : '', T.batteryWh(P, cap)), bar(P / cap, P < cap / 5));
            // (hovered: how long the sun takes to fill it, left alone)
            const t = P >= cap ? 0 : untilFull(l.x, l.y, P, now, cap);
            b.title = t === 0 ? T.full : t === null ? T.notFullSoon : T.fullIn(hoursMinutes(t));
            return b;
          })(),
          stat(T.wear, el('span', l.wear >= ROVER_WORN / 2 ? 'bad' : '', `${l.wear}%`), bar(l.wear / ROVER_WORN, true)),
          stat(T.sun, this.sunEl),
          place,
          stat(T.light, minutes(lightMs(now))),
          stat(T.heard, this.heardEl),
        ),
      );
      if (!lost && !parked) {
        const ops = new Set(m.ops),
          mine = ['SET', 'ADD', 'SUB', 'INC', 'DEC', 'IF', 'WHILE', 'JMPIF'].some((o) => ops.has(o as Op));
        const regs = m.regs.filter(
          (r) => (LOG_REGS as readonly string[]).includes(r) && (mine || !(MINE as readonly string[]).includes(r)),
        ) as (typeof LOG_REGS)[number][];
        const why = !m.running && l.why && l.why !== 'end' && l.why !== 'stop';
        this.stateBox.replaceChildren(
          el(
            'div',
            'mr-state',
            el('span', `mr-dot${m.running ? ' good' : why ? ' bad' : ''}`),
            el(
              'span',
              m.running ? 'good' : why ? 'bad' : '',
              m.running ? (l.op === 'CHARGE' ? logWords(l) : T.running(l.line + 1)) : l.why ? whyOf(l.why, l) : T.idle,
            ),
          ),
          ...(regs.length
            ? [
                el(
                  'div',
                  'ry-row ry-regline',
                  ...regs.map((r) =>
                    regTip(el('span', `ry-reg${(MINE as readonly string[]).includes(r) ? '' : ' ro'}`, el('b', '', regLabel(r)), String(logReg(l, r))), r),
                  ),
                ),
              ]
            : []),
        );
      }
    }
    this.live.replaceChildren(...out);
  }

  /** What goes by the clock, changed in place: the commands' clocks, last heard, the sun, the buttons; the panel drawn
   *  anew when a phase begins or ends. Again in a second while something counts, else when last heard next changes;
   *  never while the panel is shut. */
  private tick(): void {
    this.stopTimer();
    const m = this.mine;
    if (!m || !this.isOpen) return;
    const now = this.now;
    // (the site picked: can it land there, once the heights round it are here)
    if (m.stage === 'orbit' && this.spot && this.spotOk === null) this.check();
    const p = this.model(now);
    if (this.keyOf(p, now) !== this.drawnKey) return this.changed();
    this.linkBox.tick(now);
    this.cargoLinks.tick(now);
    this.left(p, now);
    const l = m.last;
    if (l && this.heardEl) this.heardEl.textContent = ago(now - l.at);
    if (l && this.sunEl) this.sunEl.textContent = sunAt(l.x, l.y, now) > 0 ? T.day : T.night;
    const spot = m.stage === 'orbit' ? this.spot : null;
    if (spot && this.spotSunEl) this.spotSunEl.textContent = landingSun(spot.x, spot.y, now);
    // (folded: the clock in its head)
    const first = p.links[0];
    const power = m.stage === 'ground' && l ? `${l.regs[5]} Wh` : m.stage === 'lost' ? T.lost : '';
    this.count.textContent = this.folded && first ? [power, clock(linkView(first, now).clock)].filter(Boolean).join(' · ') : power;
    this.buttons(p, now);
    const cargoBusy = !!this.state.myBase?.cargo.some((k) => k.stage !== 'orbit');
    const wait =
      spot && this.spotOk === null
        ? 300
        : p.links.length || p.litUntil > now || cargoBusy
          ? 1000 - (now % 1000) + 10
          : spot
            ? 30_000
            : l && now - l.at >= 60_000
              ? 60_000 - ((now - l.at) % 60_000) + 10
              : l
                ? 1000
                : 0;
    // (and when what is held back for the map's rover is shown)
    const held = this.state.myMars ? shownNext(this.state.myMars, now) - now + 10 : Infinity;
    if (wait || held < Infinity) this.timer = setTimeout(() => this.tick(), Math.min(wait || Infinity, held));
  }
  /** Beside the lit line: how long what it does still takes ("2:14"), nothing for what is over in a moment. */
  private left(p: PanelModel, now: number): void {
    const e = this.listingBox.querySelector<HTMLElement>('.ry-left');
    if (e) e.textContent = p.litUntil - now >= 1500 ? clock(p.litUntil - now) : '';
  }
  private stopTimer(): void {
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }
  /** Send while nothing is on its way (busy while it is): in orbit a site it can land on, on the ground a program that
   *  fits. Stop while there is something to stop. */
  private buttons(p = this.model(), now = this.now): void {
    const m = this.mine;
    if (!m) return;
    const upOn = (!!m.uplink && now < m.uplink.arrives) || (!!m.landing && now < m.landing.arrives),
      stopOn = !!m.stop && now < m.stop.arrives;
    this.sendBtn.disabled = p.landing
      ? m.stage !== 'orbit' || !this.spot || !this.spotOk
      : upOn || !this.program.length || size(this.program) > this.memory || m.stage !== 'ground';
    this.sendBtn.classList.toggle('busy', upOn);
    this.stopBtn.disabled = stopOn || m.stage !== 'ground' || (!m.running && !m.uplink);
    this.stopBtn.classList.toggle('busy', stopOn);
  }

  /** Can it land on the tile picked? Its goals must all be in its reach (landingGoals), worked out from the map's
   *  heights round it, and its base site (the plot picked with it) shown; while they load, not yet known (tick asks
   *  again). */
  private check(): void {
    const s = this.spot;
    if (!s) return;
    const h = this.renderer.marsHeights;
    if (!h.ready(s.x - REACH_R - 2, s.y - REACH_R - 2, s.x + REACH_R + 2, s.y + REACH_R + 2)) return;
    // (going on with a lost rover's survey: any clear tile, no base site of its own)
    if (this.mine?.resume) {
      this.spotWhy = dropWhy(h, s.x, s.y);
      this.spotOk = this.spotWhy === null;
      this.spotSite = null;
    } else {
      const goals = landingGoals(h, s.x, s.y);
      this.spotOk = goals !== null;
      this.spotWhy = goals ? null : landingWhy(h, s.x, s.y);
      this.spotSite = goals?.find((g) => g.kind === 'site') ?? null;
    }
    const mm = this.renderer.marsMine;
    if (mm) {
      mm.plot = this.spotSite;
      this.renderer.invalidate();
    }
  }

  /** 20 s before a command reaches Mars (Land, a program), when what it does starts to show: if the player isn't
   *  watching the rover's place, a toast that takes them there; with the page hidden, a notification instead, if this
   *  browser already lets the game show them (never asked for here). */
  private headsUp(): void {
    if (this.headsTimer) clearTimeout(this.headsTimer);
    this.headsTimer = null;
    const m = this.mine;
    if (!m) return;
    const now = this.now;
    const next =
      m.landing && now < m.landing.arrives
        ? { kind: 'land' as const, at: m.landing.arrives, x: m.landing.x, y: m.landing.y }
        : m.uplink && now < m.uplink.arrives && m.last
          ? { kind: 'up' as const, at: m.uplink.arrives, x: m.last.x, y: m.last.y }
          : null;
    if (!next || this.warned.has(next.at)) return;
    const wait = next.at - HEADS_UP_MS - now;
    if (wait > 0) {
      this.headsTimer = setTimeout(() => this.headsUp(), Math.min(wait, 2 ** 30));
      return;
    }
    this.warned.add(next.at);
    if (this.watching(next.x, next.y)) return;
    const msg = T.headsUp[next.kind];
    // (a landing: its way down in space, where that can be followed; then the map has it)
    const go = (): void => void ((next.kind === 'land' && this.follow()) || this.watch(next.x, next.y));
    if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted' && 'serviceWorker' in navigator) {
      const url = `/?world=mars#x=${next.x + 0.5}&y=${next.y + 0.5}&z=${WATCH_ZOOM}`;
      void navigator.serviceWorker.ready
        .then((reg) => reg.showNotification(T.title, { body: msg, tag: 'mars-rover', icon: '/icons/icon-192.png', data: { url } }))
        .catch(() => {});
    }
    this.onHeadsUp(msg, T.headsUp.watch, go);
  }
  /** Is the player looking at tile (x, y): on Mars' map (not the globe), this panel open, the tile in view? */
  private watching(x: number, y: number): boolean {
    if (this.state.here.world !== 'mars' || this.globe || !this.isOpen || this.folded) return false;
    const v = this.renderer.viewRect();
    return x >= v.x0 && x <= v.x1 && y >= v.y0 && y <= v.y1;
  }
  /** To the rover's place on Mars' map, close enough to watch it, with the panel open. */
  private watch(x: number, y: number): void {
    this.closed = false;
    this.fold(false);
    if (this.state.here.world === 'mars' && !this.globe) this.actions.flyToTile(x + 0.5, y + 0.5, WATCH_ZOOM);
    else goToWorld('mars', false, { x: x + 0.5, y: y + 0.5, zoom: WATCH_ZOOM });
  }

  private renderGoals(): void {
    const m = this.mine!;
    this.goalsBox.replaceChildren(
      // (in the goals' order, the base site first: rovers landed before it was keep theirs as saved)
      ...[...m.goals]
        .sort((a, b) => MARS_GOAL_KINDS.indexOf(a.kind) - MARS_GOAL_KINDS.indexOf(b.kind))
        .map((g) => {
          const done = m.done[g.kind] !== undefined;
          const b = button(`mr-goal${done ? ' done' : ''}`, '', () => this.look(g), g.kind === 'air');
          const what = this.goalWhat(g);
          b.append(
            el('span', 'vp-box', done ? '✓' : ''),
            opIcon(GOAL_OP[g.kind]),
            el('span', 'mr-gtext', el('span', '', marsGoalName(g)), el('span', 'small muted', what)),
            el('span', 'small muted', g.kind === 'air' ? '' : T.tile(g.x, g.y)),
          );
          return b;
        }),
    );
  }
  /** What goal g asks, and how far it has got (the panel's list, its card). */
  private goalWhat(g: MarsGoal): string {
    const m = this.mine!,
      how = T.goalHow,
      done = m.done[g.kind] !== undefined;
    return g.kind === 'site'
      ? how.site(done ? g.w * g.h : bits(m.progress.site), g.w * g.h)
      : g.kind === 'air'
        ? how.air(done ? AIR_SAMPLES : m.progress.air.length, AIR_SAMPLES)
        : g.kind === 'rim'
          ? how.rim(g.facing ?? 0)
          : how[g.kind];
  }
  /** One of my rover's goals clicked on the map (its flag, drill area or the photo's hill): its card. */
  showGoal(kind: MarsGoalKind, cssX: number, cssY: number): void {
    const g = this.mine?.goals.find((q) => q.kind === kind);
    if (!g) return;
    const done = this.mine!.done[kind] !== undefined;
    this.onCard(
      {
        title: marsGoalName(g),
        color: this.state.me?.color ?? '#ffffff',
        rows: [{ text: this.goalWhat(g) }, ...(done ? [{ text: T.goalDone }] : []), { text: T.tile(g.x, g.y), muted: true }],
      },
      cssX,
      cssY,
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
      if (e.air) what.push(T.air(...e.air));
      if (e.close) what.push(T.tooClose);
      if (e.why && e.op !== 'STOP' && e.op !== 'LOST') what.push(whyOf(e.why, e));
      if (e.hurt) what.push(T.hurt(e.hurt));
      for (const k of e.goals ?? [])
        what.push(
          T.done(
            marsGoalName(
              m.goals.find((g) => g.kind === k),
              k,
            ),
          ),
        );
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

  /** The survey reports, a column a landing (this rover's first), folded under their head as the log is: the site, its
   *  latitude, the ice found, the sun, the ground, the photo and the air, facts only. */
  private renderReport(): HTMLElement {
    const m = this.mine!;
    const R = T.report;
    const head = button(`mr-logh${this.reportOpen ? ' open' : ''}`, '', () => this.toggleReport());
    head.setAttribute('aria-expanded', String(this.reportOpen));
    head.append(el('span', 'mr-arrow', '▸'), el('span', 'mr-logtitle', R.title), el('span', 'small muted', R.count(m.reports.length)));
    if (!this.reportOpen) return el('div', 'mr-log mr-report', head);
    const dash = R.none;
    const air = (a: AirSample | undefined): (string | Node)[] => (a ? [R.pa(a.pa), el('br'), R.c(a.c), el('br'), R.dust(a.dust)] : [dash]);
    const had = (k: 'rim' | 'river' | 'shield'): boolean => m.reports.some((s) => s[k] !== undefined) || m.goals.some((g) => g.kind === k);
    const drive: [string, (s: SurveyReport) => (string | Node)[], boolean][] = [
      [R.crater, (s) => [s.rim ? (s.rim.name ?? R.unnamed) : dash], had('rim')],
      [R.rimHeight, (s) => [s.rim ? R.m(s.rim.depthM) : dash], had('rim')],
      [R.riverbed, (s) => [s.river ? (s.river.name ?? R.unnamed) : dash], had('river')],
      [R.riverIce, (s) => [s.river ? R.cm(s.river.iceCm) : dash], had('river')],
      [R.shield, (s) => [s.shield ? R.km(s.shield.km) : dash], had('shield')],
    ];
    const me = this.state.me?.id ?? '';
    // (the city's claimed site; a button on each other site drilled, or why it can't be)
    const base = (s: SurveyReport): (string | Node)[] => {
      if (!s.site) return [dash];
      if (m.claim === s.id) return [el('span', 'mr-claimed', R.claimed)];
      if (claimClash(this.state.marsSites, me, s.site)) return [el('span', 'muted', R.tooClose)];
      return [button('btn small mr-claim', R.claim, () => this.actions.net.send({ t: 'marsClaim', id: s.id }))];
    };
    const rows: [string, (s: SurveyReport) => (string | Node)[]][] = [
      [R.base, base],
      [R.latitude, (s) => [R.lat(s.lat)]],
      [R.state, (s) => [s.lost ? R.lost : s.done ? R.done : R.working]],
      [R.ice, (s) => [s.ice ? R.cm(s.ice.cm) : dash]],
      [R.siteIce, (s) => [s.site ? R.cm(s.site.iceCm) : dash]],
      [R.daylight, (s) => [s.dayH !== undefined ? R.h(s.dayH) : dash]],
      [R.night, (s) => [s.nightH !== undefined ? R.h(s.nightH) : dash]],
      [R.rock, (s) => [R.pct(s.rock)]],
      [R.sand, (s) => [R.pct(s.sand)]],
      [R.photo, (s) => [s.photo ? when(s.photo.at) : dash]],
      [R.hill, (s) => [s.photo ? R.m(s.photo.hillM) : dash]],
      // (the drive's goals, those any of these sites had)
      ...drive.filter(([, , any]) => any).map(([label, cell]): [string, (s: SurveyReport) => (string | Node)[]] => [label, cell]),
      ...Array.from({ length: AIR_SAMPLES }, (_, i): [string, (s: SurveyReport) => (string | Node)[]] => [R.air(i + 1), (s) => air(s.air[i])]),
    ];
    const table = el('table', 'mr-rtable');
    const top = el('tr', '', el('th', '', R.site));
    for (const s of m.reports) {
      const go = button('mr-rsite', T.tile(s.x, s.y), () => this.actions.flyToTile(s.x + 0.5, s.y + 0.5, Math.max(this.renderer.cam.zoom, 2)));
      top.append(el('th', m.claim === s.id ? 'mr-rclaim' : '', go));
    }
    table.append(top, ...rows.map(([label, cell]) => el('tr', '', el('th', 'muted', label), ...m.reports.map((s) => el('td', '', ...cell(s))))));
    return el('div', 'mr-log mr-report open', head, el('div', 'mr-rwrap', table));
  }
  private toggleReport(on = !this.reportOpen): void {
    this.reportOpen = on;
    try {
      localStorage.setItem(REPORT_KEY, on ? '1' : '0');
    } catch {
      /* (for as long as the page is open) */
    }
    this.render();
  }
  /** The survey report, open (its news, the inbox): to the panel, with the report open. */
  openReport(): void {
    if (!this.mine?.reports.length) return;
    this.reportOpen = true;
    try {
      localStorage.setItem(REPORT_KEY, '1');
    } catch {
      /* (for as long as the page is open) */
    }
    this.show();
    this.changed();
    this.root.querySelector('.mr-report')?.scrollIntoView({ block: 'nearest' });
  }

  // ---- the program: as in the test yard (in orbit, one Land)
  private get kit(): Kit {
    return this.model().kit;
  }
  /** the instructions the rover holds (from a server older than this field: the first rover's) */
  private get memory(): number {
    return this.mine?.memory ?? ROVER_MEMORY;
  }
  private renderProgram(p: PanelModel): void {
    const n = size(p.lines);
    const text = button(`btn small${this.textMode ? ' on' : ''}`, T.text, () => this.toggleText());
    text.setAttribute('aria-pressed', String(this.textMode));
    const progs = button(`btn small${this.shelfOpen ? ' on' : ''}`, copy.roverYard.programs.title, () => {
      this.shelfOpen = !this.shelfOpen;
      this.render();
    });
    progs.setAttribute('aria-pressed', String(this.shelfOpen));
    const tabs = el(
      'div',
      'mr-proghead',
      el('h3', '', T.program),
      ...(p.head ? [el('span', `ry-count${n > this.memory ? ' bad' : ' muted'}`, T.memory(n, this.memory)), el('span', 'ry-spacer'), progs, text] : []),
    );
    const shelf = p.head && this.shelfOpen ? [this.shelf.root] : [];
    if (shelf.length) this.shelf.render();
    if (this.textMode && p.head) {
      this.progBox.replaceChildren(tabs, ...shelf, this.textBox, this.textErr);
      return;
    }
    this.listing(p);
    this.left(p, this.now);
    this.editor(p);
    this.palette(p);
    this.progBox.replaceChildren(tabs, ...shelf, this.listingBox, ...this.spotLine(p), this.editorBox, this.paletteBox);
  }
  /** In orbit, under the Land line: day or night where it would land, when it lands; or that it can't land there. */
  private spotLine(p: PanelModel): HTMLElement[] {
    const m = this.mine!;
    if (!p.landing || m.stage !== 'orbit' || !this.spot) return [];
    if (this.spotOk === false) return [el('div', 'mr-spot bad', copy.marsRover.cant.landing[this.spotWhy ?? 'boxed'])];
    if (this.spotOk === null) return [el('div', 'mr-spot muted', T.checking)];
    this.spotSunEl = el('span', '', landingSun(this.spot.x, this.spot.y, this.now));
    return [el('div', 'mr-spot', el('span', 'muted', T.sun), this.spotSunEl)];
  }
  private listing(m: PanelModel): void {
    const p = m.lines;
    drawListing(this.listingBox, p, {
      sel: this.sel,
      lit: m.lit,
      countdown: true,
      // (the line after the last, to add to: not where the program is one Land, nor while it can't be changed)
      endRow: m.editable && !(m.landing && p.length),
      row: (row, i) => {
        if (!m.editable) return;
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
      },
      end: (end) => {
        end.onclick = () => {
          this.sel = p.length;
          this.render();
        };
      },
    });
  }
  private options(kind: string): string[] {
    if (kind === 'reg') return [...MINE];
    if (kind === 'cmp') return [...CMPS];
    if (kind === 'label') return [...LABELS];
    return [...(this.mine?.regs ?? MINE), ...Array.from({ length: 17 }, (_, k) => String(k - 1))];
  }
  private editor(m: PanelModel): void {
    const l = m.lines[this.sel];
    if (!l || !m.editable) return void this.editorBox.replaceChildren();
    const parts: HTMLElement[] = [el('span', 'op', opName(l.op))];
    // (Land's tile is the one picked on the map)
    if (l.op === 'LAND') parts.push(el('span', '', T.tile(+l.args[0], +l.args[1])));
    else
      SPEC[l.op].args.forEach((kind, k) => {
        // (a comment's text: edited in the text)
        if (kind === 'text') return void parts.push(el('span', 'ry-note', l.args[k]));
        if (kind === 'val')
          return void parts.push(
            valueField(l.args[k], this.mine?.regs ?? MINE, (v) => {
              l.args[k] = v;
              this.edited();
            }),
          );
        const s = el('select', `ry-pick${kind === 'label' ? ' lab' : ''}`) as HTMLSelectElement;
        const have = [...new Set(this.program.filter((p) => p.op === 'LABEL').map((p) => p.args[0]))];
        const opts = kind === 'label' && l.op !== 'LABEL' && have.length ? have : this.options(kind);
        if (!opts.includes(l.args[k])) opts.push(l.args[k]);
        for (const o of opts) s.append(kind === 'reg' ? regTip(new Option(o, o), o) : new Option(kind === 'label' ? `@${o}` : o, o));
        s.value = l.args[k];
        if (kind === 'reg') regTip(s, s.value);
        s.onchange = () => {
          l.args[k] = s.value;
          this.edited();
        };
        parts.push(s);
      });
    const move = (d: -1 | 1): void => {
      const to = nudged(this.program, this.sel, d);
      if (!to) return;
      this.program = to.program as Line[];
      this.sel = to.at;
      this.edited();
    };
    parts.push(
      el('span', 'ry-spacer'),
      ...(m.lines.length > 1 ? [button('btn small', '↑', () => move(-1), false, Y.moveUp), button('btn small', '↓', () => move(1), false, Y.moveDown)] : []),
      button('btn small danger', '✕', () => this.remove(), false, Y.remove),
    );
    this.editorBox.replaceChildren(el('div', 'ry-edit', ...parts));
  }
  /** The keys of what it can run; then, folded under a toggle, the ones the yard has yet to unlock, each with its level. */
  private palette(m: PanelModel): void {
    if (!m.editable) return void this.paletteBox.replaceChildren();
    const kit = m.kit;
    const key = (o: Op): HTMLButtonElement => {
      const b = button('ry-add', '', () => this.insert(o));
      b.append(opIcon(o), el('span', '', opName(o), el('span', 'small muted', o === 'LAND' ? '' : Y.wh(SPEC[o].power))));
      return b;
    };
    // (in orbit only Land: the rest comes after touchdown)
    const locked = m.landing ? [] : KEYS.filter((o) => !kitHas(kit, o) && unlockedBy(o)).sort((a, b) => unlockedBy(a) - unlockedBy(b));
    const out: HTMLElement[] = KEYS.filter((o) => kitHas(kit, o)).map(key);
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
    if (op === 'LAND') {
      // (at the tile picked, else the middle of the view: picking on the map moves it)
      const v = this.renderer.viewRect();
      this.spot ??= { x: Math.floor((v.x0 + v.x1) / 2), y: Math.floor((v.y0 + v.y1) / 2) };
      this.spotOk = null;
      this.check();
      this.sel = -1;
      return this.changed();
    }
    const at = this.sel < 0 || this.sel >= this.program.length ? this.program.length : this.sel + 1;
    this.sel = insertLine(this.program, op, at);
    this.edited();
  }
  private remove(): void {
    if (this.model().landing) {
      this.spot = null;
      this.sel = -1;
      return this.changed();
    }
    if (this.sel < 0 || this.sel >= this.program.length) return;
    this.sel = removeLine(this.program, this.sel, this.sel);
    this.edited();
  }
  private edited(): void {
    this.saveDraft();
    this.render();
    this.shelf.refresh();
  }
  private saveDraft(): void {
    this.written = true;
    try {
      localStorage.setItem(this.draftKey, programText(this.program));
    } catch {
      /* (kept as long as the page is) */
    }
  }
  private toggleText(): void {
    // (text that doesn't read stays text, its error shown, rather than be lost)
    if (this.textMode && parse(this.text.value, this.kit).error >= 0) return void this.text.focus();
    this.textMode = !this.textMode;
    if (this.textMode) this.text.value = programText(this.program);
    else this.readText(true);
    this.render();
    if (this.textMode) this.text.focus();
  }
  /** The program to keep as a stored one, as text: null while it has errors or is empty. */
  private keepText(): string | null {
    if (!this.textMode) return this.program.length ? programText(this.program) : null;
    const r = parse(this.text.value);
    return r.error < 0 && r.program.length ? programText(r.program) : null;
  }
  /** A stored program in place of the one written: as text with its error shown, if the rover can't run it. */
  private load(text: string): void {
    const r = parse(text, this.kit);
    if (r.error >= 0) {
      this.textMode = true;
      this.text.value = text;
      showTextError(this.text, this.textErr, r);
      this.written = true;
      try {
        localStorage.setItem(this.draftKey, text);
      } catch {
        /* (kept as long as the page is) */
      }
      return this.render();
    }
    this.program = r.program as Line[];
    this.sel = this.program.length - 1;
    if (this.textMode) {
      this.text.value = programText(this.program);
      showTextError(this.text, this.textErr, r);
    }
    this.edited();
  }
  private readText(done: boolean): void {
    const r = parse(this.text.value, this.kit);
    showTextError(this.text, this.textErr, r);
    this.shelf.refresh();
    if (r.error >= 0) return;
    this.program = r.program as Line[];
    this.saveDraft();
    if (done) this.render();
    else this.buttons();
  }

  /** Send: in orbit the Land (roverLand), on the ground the program. */
  private send(): void {
    if (this.mine?.stage === 'orbit') {
      if (this.spot && this.spotOk) this.actions.net.send({ t: 'roverLand', x: this.spot.x, y: this.spot.y });
      this.sel = -1;
      return;
    }
    if (this.textMode) this.readText(true);
    if (!this.program.length) return;
    if (this.subject) this.actions.net.send({ t: 'baseUplink', id: this.subject, program: programText(this.program) });
    else
      this.actions.net.send({
        t: 'roverUplink',
        program: programText(this.program),
      });
  }
}

/** The sun where a rover would land: Land here reaches Mars a light time from now and it touches down a landing later,
 *  so day or night then, and how long from now till that changes, to the minute ("Day · sunset in 5 h 20 min"); just
 *  day or night where it doesn't change in a sol. */
function landingSun(x: number, y: number, now: number): string {
  const down = now + lightMs(now) + ROVER_LANDING_MS;
  const day = sunAt(x, y, down) > 0;
  const SOL = 24.7 * 3_600_000,
    STEP = 600_000;
  let t = down + STEP;
  while (t < down + SOL && sunAt(x, y, t) > 0 === day) t += STEP;
  if (t >= down + SOL) return day ? T.day : T.night;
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
