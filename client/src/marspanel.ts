// My rover on Mars (shared/src/marsrover.ts): its panel beside Mars' map, in the Venus lander panel's looks. One panel
// for every stage (marsprogram.ts panelModel): its program, written as in the test yard (its lines in words, the keys
// of what it can run, or as text), Send, and the status of a command on its way and of what it runs. In orbit the
// program is a single Land, at the tile picked on the map, and the kit that one key; on the ground, how it is (battery,
// wear, where, the sun, the light time), its goals, the program, Stop and its log. A command takes the light time to
// reach Mars; what the rover does is seen here as it happens (server/src/marsrovers.ts). Under it all, while the survey
// goes on, its reports (marssurvey.ts; complete, they are the dock's Survey). Its goals all done, the rover parks, its
// survey complete, and takes programs still till it joins the base. One machine at a time: the survey rover, a lander of
// the base's rockets in orbit (its program the same single Land; then its way down) or one of the base's rovers (its
// ‹ › step through them); the base itself is the Base panel's (baseSection).
import {
  AIR_SAMPLES,
  CARGO_LANDING_MS,
  CMPS,
  LABELS,
  MINE,
  ROVER_CAP,
  MARS_BASE,
  onPad,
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
  type MyCargo,
  type MyMarsRover,
  type Op,
  type Program,
  type RoverLogEntry,
  unlockedBy,
} from '@globalcity/shared';
import type { Actions } from './actions.ts';
import { goToWorld } from './address.ts';
import { draggableSheet, isSheet } from './draggable.ts';
import { roverCard, siteCard, type FlightCard } from './flightcard.ts';
import { LinkStatus, clock, hhmm } from './linkstatus.ts';
import { EMPTY, atWork, landerRover, linkView, panelModel, roverInOrbit, shownNext, shownRover, type PanelModel } from './marsprogram.ts';
import { baseBlock } from './marsbasepanel.ts';
import { reportTable, surveyDone } from './marssurvey.ts';
import type { BaseGhosts } from './marsbaseart.ts';
import { baseCentre, cargoLabel, fmtDuration } from './moonui.ts';
import type { Renderer } from './renderer.ts';
import { insertLine, nudged, removeLine } from './roveredit.ts';
import { drawListing, numberedText, showTextError, valueField } from './roverlisting.ts';
import { gameYard } from './roverhost.ts';
import { ProgramShelf, clearButton } from './roverprograms.ts';
import { opIcon, opName, regLabel, regTip, whyText, withSandboxIcon } from './roveryard.ts';
import type { AppState } from './state.ts';
import { bar, button, codeField, elc as el } from './dom.ts';

const T = copy.marsRover.panel,
  Y = copy.roverYard.panel;
const DRAFT_KEY = 'globalcity.marsRover';
/** A lander's subject: this, then its rocket's flight id (MyCargo id). */
const LANDER = 'lander:';
/** (a test server: devBase) a first cargo, as a dev button lands it */
const DEV_CARGO = { rover: 3, solar: 4, battery: 1, icemine: 1, fuelplant: 1, tankch4: 1, tanko2: 1, cable: 2 };
/** is the log open ('1'), kept in the browser */
const LOG_KEY = 'globalcity.marsRover.log';
/** is the report open ('1') */
const REPORT_KEY = 'globalcity.marsRover.report';
/** How much of a phone's height it takes, open and half open (style.css, as Venus'). */
const FULL = 0.56,
  HALF = 0.3;
/** Log lines shown. */
const LOG_SHOWN = 20;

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
  /** × : shut (Dec 21, the user: not always open, only when a rover is clicked or the dock's Rover) */
  private readonly shut = el('button', 'vp-fold vp-close', '×') as HTMLButtonElement;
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
  private readonly text = el('textarea', 'ry-text') as HTMLTextAreaElement;
  private readonly textErr = el('div', 'ry-texterr hidden');
  private readonly textBox = numberedText(this.text);
  private readonly sendBtn: HTMLButtonElement;
  private readonly stopBtn: HTMLButtonElement;
  private folded = false;
  /** shut till asked for: a rover clicked, the dock's Rover, its news (Dec 21, the user) */
  private closed = true;
  /** come to Mars, the base's news still to come (arrive) */
  private arriving = false;
  private half = true;
  private globe = false;
  /** the program being written, the line picked (-1: none), as text */
  private program: Program = [];
  /** the program was written here (or taken from the rover once): an empty one stays empty */
  private written = false;
  private sel = -1;
  private textMode = false;
  private readonly clearBtn = clearButton(() => this.clear());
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
  /** my survey's report to show (the dock's Survey: UI) */
  onSurvey: () => void = () => {};
  /** another city's rover's card to show, by (cssX, cssY) (UI.showCard) */
  onCard: (card: FlightCard, cssX: number, cssY: number) => void = () => {};
  /** a heads-up toast, its button's words, and what it (or a click on it) does (UI.toast) */
  onHeadsUp: (msg: string, button: string, go: () => void) => void = () => {};
  /** (main.ts) follow my rover on its way down from orbit in the space view, if it can be (`id`: that lander's) */
  follow: (id?: string) => boolean = () => false;
  /** the machine the panel programs: '' the survey rover, LANDER and a rocket's id, else one of the base's machines
   *  (marsbase.ts) by id */
  private subject = '';
  /** the ‹ › beside its name: the other machines */
  private readonly prevBtn: HTMLButtonElement;
  private readonly nextBtn: HTMLButtonElement;
  /** it was opened (by the player: the dock, a machine clicked): the Base panel, in the same place, closes (UI) */
  onOpen: () => void = () => {};
  /** a rover of mine was clicked on the map (the UI's) */
  onMyRover: () => void = () => {};
  private titleEl!: HTMLElement;

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly renderer: Renderer,
  ) {
    this.arrow.type = 'button';
    this.arrow.setAttribute('aria-label', T.title);
    this.titleEl = el('strong', '', T.title);
    const step = (cls: string, text: string, label: string, by: number): HTMLButtonElement => {
      const b = button(`mr-step ${cls}`, text, () => this.step(by), false, label);
      b.addEventListener('click', (e) => e.stopPropagation()); // (not the head's: fold)
      return b;
    };
    this.prevBtn = step('prev', '‹', T.prev, -1);
    this.nextBtn = step('next', '›', T.next, 1);
    this.shut.type = 'button';
    this.shut.title = copy.moonStats.moonStats.close;
    this.shut.addEventListener('click', (e) => {
      e.stopPropagation(); // (not the head's: fold)
      this.close();
    });
    this.head = el('div', 'vp-head side-head', this.prevBtn, this.titleEl, this.nextBtn, this.count, this.arrow, this.shut);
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
    codeField(this.text);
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
    // (the page opened on Mars: as come to it)
    this.arriving = state.here.world === 'mars';
    state.on('mars', () => {
      this.arrive();
      this.changed();
      this.headsUp();
    });
    state.on('world', () => {
      // (shut on leaving Mars; on arriving open only with my rover in orbit, its landing to pick, or a lander)
      this.arriving = this.state.here.world === 'mars';
      if (!this.arriving) this.closed = true;
      else if (this.mine?.stage === 'orbit') {
        this.closed = false;
        this.arriving = false;
      }
      this.arrive();
      this.changed();
    });
    state.on('me', () => this.changed());
    state.on('roverYard', () => this.changed());
  }

  /** the machine the panel programs as shown: in step with its sprite on the map (marsprogram.ts shownRover); my
   *  survey rover, or the base's machine picked (null till its news is here) */
  private get mine(): MyMarsRover | null {
    if (this.subject.startsWith(LANDER)) {
      const k = this.lander;
      return k && landerRover(k);
    }
    if (this.subject) {
      const w = this.state.marsMachine;
      return w?.id === this.subject && w.mine ? shownRover(w.mine, this.now) : null;
    }
    return this.survey;
  }
  /** Just come to Mars, a lander of mine in orbit: its panel open, once my base is heard of (its news can come after). */
  private arrive(): void {
    const b = this.state.myBase;
    if (!this.arriving || b === undefined) return;
    this.arriving = false;
    const k = b?.cargo.find((q) => q.stage === 'orbit' && !q.landing);
    if (!k) return;
    this.closed = false;
    this.select(LANDER + k.id);
  }
  /** the lander shown (LANDER subject) */
  private get lander(): MyCargo | null {
    if (!this.subject.startsWith(LANDER)) return null;
    const id = this.subject.slice(LANDER.length);
    return this.state.myBase?.cargo.find((k) => k.id === id) ?? null;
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
  private select(id: string, again = false): void {
    if (id === this.subject && !again) return;
    this.subject = id;
    this.actions.watchMachine(id);
    this.sel = -1;
    this.textMode = false;
    this.spot = this.spotSite = null;
    this.spotOk = null;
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
  /** The machines it steps through: the survey rover while it works on its own, the landers in orbit or on their way
   *  down, then the base's. */
  private get subjects(): string[] {
    const m = this.state.myMars,
      b = this.state.myBase,
      now = this.now;
    return [
      ...(m && !m.joined ? [''] : []),
      ...(b?.cargo.filter((k) => k.stage === 'orbit' || (k.landing && now < k.landing.down)).map((k) => LANDER + k.id) ?? []),
      ...(b?.machines.filter((q) => !q.lost).map((q) => q.id) ?? []),
    ];
  }
  /** ‹ ›: the machine before or after this one (round). */
  private step(by: number): void {
    const all = this.subjects;
    if (all.length < 2) return;
    const i = all.indexOf(this.subject);
    this.select(all[(i + by + all.length) % all.length]);
    const q = this.subject.startsWith(LANDER) ? this.subjectAt() : this.state.myBase?.machines.find((k) => k.id === this.subject);
    if (q && this.state.here.world === 'mars' && !this.globe) this.actions.flyToTile(q.x + 0.5, q.y + 0.5, Math.max(this.renderer.cam.zoom, 2));
  }
  /** My rocket `id` clicked (in orbit in the space view; its lander coming down on the map): its lander's panel, open
   *  on Mars' map at the base (the dock's Rover's way); my survey rover in orbit: the dock's Rover's own, its landing
   *  to pick. Whether it was one of mine. */
  showLander(id: string, inOrbit = false): boolean {
    if (inOrbit && roverInOrbit(this.state.flights, id, this.state.me?.id, this.now)) {
      this.select('');
      this.show();
      return true;
    }
    const k = this.state.myBase?.cargo.find((q) => q.id === id);
    if (!k || (inOrbit ? k.stage !== 'orbit' || !!k.landing : !this.subjects.includes(LANDER + id))) return false;
    this.select(LANDER + id);
    this.show();
    return true;
  }
  /** Shut it (the Base panel opened in its place). */
  close(): void {
    if (!this.isOpen) return;
    this.closed = true;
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
  /** Where the machine shown stands (a base machine, else the survey rover); a lander, where it lands (the spot picked,
   *  else the base's site). */
  private subjectAt(): { x: number; y: number } | null {
    const l = this.lander;
    if (l) {
      const s = this.state.myBase!.site;
      return l.landing ? { x: l.landing.x + 1, y: l.landing.y + 1 } : (this.spot ?? { x: s.x + Math.floor(s.w / 2), y: s.y + Math.floor(s.h / 2) });
    }
    const q = this.subject ? this.state.myBase?.machines.find((k) => k.id === this.subject) : null;
    return q ?? this.mine?.last ?? null;
  }
  /** From anywhere: to Mars' map, at the machine shown, with the panel open (the dock's Rover). */
  show(): void {
    this.closed = false;
    this.fold(false);
    this.onOpen();
    const at = this.subjectAt();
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
      this.onOpen();
      this.onMyRover();
      return this.fold(false);
    }
    const r = this.state.marsRovers.find((o) => o.ownerId === ownerId && o.mid === mid);
    if (r) this.onCard(roverCard(r, this.now), cssX, cssY);
  }
  /** A claimed base site clicked on the map: its card (my own: the report). */
  showSite(ownerId: string, cssX: number, cssY: number): void {
    if (ownerId === this.state.me?.id && this.there && this.survey?.reports.length) return this.onSurvey();
    const s = this.state.marsSites.find((o) => o.ownerId === ownerId);
    if (s) this.onCard(siteCard(s), cssX, cssY);
  }

  /** The map was tapped at (x, y): in orbit, that's where it is to land. Whether it took it. */
  pick(x: number, y: number): boolean {
    if (!this.isOpen || this.folded || this.mine?.stage !== 'orbit') return false;
    // (a lander's, picked anywhere on a landing pad: the pad's middle, where it stands on it, Dec 22, the user)
    const pad = this.lander ? this.padAt(x, y) : null;
    this.spot = pad ? onPad(pad) : { x, y };
    this.spotOk = null;
    this.spotSite = null;
    this.check();
    this.changed();
    return true;
  }

  /** My base's landing pad with tile (x, y) on it (its top-left), or null. */
  private padAt(x: number, y: number): { x: number; y: number } | null {
    const d = MARS_BASE.defs.pad!;
    const w = d.w ?? 5,
      h = d.h ?? 5;
    const pad = this.state.myBase?.life?.modules.find((m) => m.id === 'pad' && x >= m.x && x < m.x + w && y >= m.y && y < m.y + h);
    return pad ? { x: pad.x, y: pad.y } : null;
  }
  private changed(): void {
    const { there, isOpen } = this;
    this.root.classList.toggle('hidden', !isOpen);
    document.body.classList.toggle('on-mars', isOpen);
    this.onChange();
    // (the machine picked gone, or the survey rover one of the base's now: the first there is)
    const all = this.subjects;
    if (!all.includes(this.subject) && (all.length || this.subject)) return this.select(all[0] ?? '', true);
    if (this.mine?.stage !== 'orbit') this.spot = null;
    this.renderer.marsGhosts = there ? this.ghosts() : null;
    const m = this.survey;
    // (the tile it is to land on: picked, or Land on its way there; a lander's: ghosts)
    const pick = m?.stage === 'orbit' ? (this.subject ? null : this.spot) : m?.landing && this.now < m.landing.arrives ? m.landing : null;
    this.renderer.marsMine =
      there && m
        ? {
            goals: m.goals,
            done: m.done,
            site: m.progress.site,
            shade: isOpen && this.mine?.stage === 'orbit',
            pick: pick && { x: pick.x, y: pick.y },
            plot: m.stage === 'orbit' ? this.spotSite : null,
            over: surveyDone(m),
          }
        : null;
    this.renderer.invalidate();
    if (isOpen) this.render();
    else this.stopTimer();
  }
  /** What of my base the map shows besides: where the lander shown lands, picked or Land on its way there (my
   *  blueprints: the renderer's, marsPlans). */
  private ghosts(): BaseGhosts | null {
    const k = this.lander;
    const land = !k ? null : k.stage === 'orbit' && !k.landing ? this.spot : k.landing && this.now < k.landing.arrives ? k.landing : null;
    return land ? { land: { x: land.x, y: land.y } } : null;
  }
  /** Mars' part of the Base panel (moonui.ts BasePanel), with my base: what its stores hold, the crew's fuel, and a
   *  test server's buttons (its rockets are the Missions panel's and their landers' own panels, its machines the
   *  dock's Rover's). */
  baseSection(): HTMLElement[] {
    const base = this.state.myBase;
    if (!base) return [];
    const out: HTMLElement[] = [baseBlock(base, this.now)];
    if (this.state.myMars?.dev) out.push(el('div', 'vp-dev', ...this.baseDev()));
    return [el('div', 'mb-mars', ...out)];
  }

  /** The panel now: one model for orbit, the landing and the ground (marsprogram.ts). */
  private model(now = this.now): PanelModel {
    return panelModel(this.mine ?? EMPTY, this.spot, this.program, now);
  }
  /** What tick() redraws the panel for: the commands' phases, the line lit. */
  private keyOf(p: PanelModel, now: number): string {
    return `${p.links.map((k) => `${k.kind}${+(now < k.arrives)}${k.arrives}`).join()}|${p.lit}|${+p.landing}|${this.spotOk}|${this.mine?.last?.seen}`;
  }
  // ---- what shows
  private render(): void {
    const now = this.now;
    // (its name; ‹ › with more than one)
    const q = this.subject ? this.state.myBase?.machines.find((k) => k.id === this.subject) : null;
    const l = this.lander;
    this.titleEl.textContent = l ? this.landerName(l) : q ? copy.marsBase.machine.rover(q.n) : T.title;
    const many = this.subjects.length > 1;
    this.prevBtn.classList.toggle('hidden', !many);
    this.nextBtn.classList.toggle('hidden', !many);
    this.root.classList.toggle('folded', this.folded);
    this.root.classList.toggle('half', this.half);
    this.arrow.setAttribute('aria-expanded', String(!this.folded));
    const m = this.mine;
    if (!m) {
      // (a machine picked, its news on its way)
      this.linkBox.clear();
      this.count.textContent = '';
      this.body.replaceChildren(el('div', 'vp-hint muted', copy.moonPanel.basePanel.askingMissionControl));
      return;
    }
    const p = this.model(now);
    this.drawnKey = this.keyOf(p, now);
    this.linkBox.clear();
    if (this.folded) {
      this.heardEl = this.sunEl = this.spotSunEl = null;
      return this.tick();
    }
    const scroll = this.body.scrollTop;
    const parts: HTMLElement[] = [this.live];
    this.renderLive(p);
    // (nothing written here yet: the program it runs, to start from)
    if (!p.landing && atWork(m) && !this.written && m.program && !this.textMode) {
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
    // (the survey's report while it goes on; complete, the dock's Survey has it)
    if (!this.subject && m.reports.length && !surveyDone(m)) parts.push(this.renderReport());
    if (m.log.length) parts.push(this.renderLog());
    // (a test server's buttons; with a base, the Base panel has them)
    if (m.dev && !this.state.myBase)
      parts.push(
        el(
          'div',
          'vp-dev',
          button('btn', T.devOrbit, () => this.dev({ clear: true, orbit: true })),
          button('btn', T.devSkip(1), () => this.dev({ skip: 1 })),
          button('btn', T.devSkip(10), () => this.dev({ skip: 10 })),
          button('btn', T.devSkip(120), () => this.dev({ skip: 120 })),
          ...(m.stage === 'ground' && m.last && !this.subject ? [button('btn', T.devDone, () => this.dev({ done: true }))] : []),
          ...(this.survey?.stage === 'parked' ? this.baseDev() : []),
        ),
      );
    this.body.replaceChildren(...parts);
    this.linkBox.draw(p.links, now);
    this.actionsBox.replaceChildren(this.linkBox.root, this.btns);
    this.body.scrollTop = scroll;
    this.tick();
  }
  /** A lander's name: a cargo or crew lander, numbered among its rockets when there are more. */
  private landerName(k: MyCargo): string {
    const same = this.state.myBase?.cargo.filter((q) => !q.crew === !k.crew) ?? [];
    const n = same.length > 1 ? same.indexOf(k) + 1 : 0;
    return k.crew ? copy.marsBase.lander.crew(n) : copy.marsBase.lander.cargo(n);
  }
  /** (a test server) the base's dev buttons: a cargo down, the tanks full, two hours on */
  private baseDev(): HTMLElement[] {
    // (a cargo rocket in orbit with a manifest typed in, "rover 2, habitat 1"; a crew rocket in orbit, 4 aboard)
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
        lost = m.stage === 'lost';
      if (lost) out.push(el('div', 'vp-hint bad', T.lost));
      // (no "Survey complete" here: Dec 21, the user)
      if (m.machine?.carry) out.push(el('div', 'vp-hint', copy.marsBase.panel.holds(cargoLabel(m.machine.carry, MARS_BASE))));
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
            const cap = ROVER_CAP;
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
      if (!lost) {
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
    this.left(p, now);
    const l = m.last;
    if (l && this.heardEl) this.heardEl.textContent = ago(now - l.at);
    if (l && this.sunEl) this.sunEl.textContent = sunAt(l.x, l.y, now) > 0 ? T.day : T.night;
    const spot = m.stage === 'orbit' ? this.spot : null;
    if (spot && this.spotSunEl) this.spotSunEl.textContent = this.landingSun(spot);
    // (folded: the clock in its head)
    const first = p.links[0];
    const power = atWork(m) && l ? `${l.regs[5]} Wh` : m.stage === 'lost' ? T.lost : '';
    this.count.textContent = this.folded && first ? [power, clock(linkView(first, now).clock)].filter(Boolean).join(' · ') : power;
    this.buttons(p, now);
    const wait =
      spot && this.spotOk === null
        ? 300
        : p.links.length || p.litUntil > now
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
    // (greyed out: why, on hover, Dec 22, the user)
    const C = copy.marsRover.cant;
    const why = p.landing
      ? m.stage !== 'orbit'
        ? C.notInOrbit
        : !this.spot
          ? T.pickSpot
          : this.spotOk === null
            ? T.checking
            : !this.spotOk
              ? C.notThere
              : null
      : upOn
        ? C.onItsWay
        : !this.program.length
          ? C.empty
          : size(this.program) > this.memory
            ? C.memory(this.memory)
            : !atWork(m)
              ? C.noRover
              : null;
    this.clearBtn.disabled = !(this.textMode ? this.text.value : this.program.length);
    this.sendBtn.disabled = why !== null;
    this.sendBtn.title = why ?? '';
    this.sendBtn.classList.toggle('busy', upOn);
    this.stopBtn.disabled = stopOn || !atWork(m) || (!m.running && !m.uplink);
    this.stopBtn.classList.toggle('busy', stopOn);
  }

  /** Can it land on the tile picked? Its goals must all be in its reach (landingGoals), worked out from the map's
   *  heights round it, and its base site (the plot picked with it) shown; while they load, not yet known (tick asks
   *  again). */
  private check(): void {
    const s = this.spot;
    if (!s) return;
    // (a lander: the server finds its pad, or bare ground near)
    if (this.lander) {
      this.spotOk = true;
      this.spotWhy = this.spotSite = null;
      return;
    }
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
    const lander = this.lander?.id;
    const go = (): void => void ((next.kind === 'land' && this.follow(lander)) || this.watch(next.x, next.y));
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

  /** The survey reports, folded under their head as the log is (marssurvey.ts), while the survey goes on. */
  private renderReport(): HTMLElement {
    const m = this.survey!;
    const R = T.report;
    const head = button(`mr-logh${this.reportOpen ? ' open' : ''}`, '', () => this.toggleReport());
    head.setAttribute('aria-expanded', String(this.reportOpen));
    head.append(el('span', 'mr-arrow', '▸'), el('span', 'mr-logtitle', R.title), el('span', 'small muted', R.count(m.reports.length)));
    if (!this.reportOpen) return el('div', 'mr-log mr-report', head);
    return el('div', 'mr-log mr-report open', head, reportTable(m, this.state, this.actions, this.renderer));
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
      ...(p.head
        ? [el('span', `ry-count${n > this.memory ? ' bad' : ' muted'}`, T.memory(n, this.memory)), el('span', 'ry-spacer'), progs, this.clearBtn, text]
        : []),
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
    if (!p.landing || m.stage !== 'orbit') return [];
    // (no free pad for it: the chance it crashes, as the Launch panel says)
    const risk = this.lander?.bare ? [el('div', 'mr-spot bad', copy.moonPanel.launchPanel.noFreePad(Math.round(1 / MARS_BASE.bareCrashOdds)))] : [];
    return [...risk, ...this.spotSunLine()];
  }
  /** ... the sun there, once a spot is picked. */
  private spotSunLine(): HTMLElement[] {
    if (!this.spot) return [];
    if (this.spotOk === false) return [el('div', 'mr-spot bad', copy.marsRover.cant.landing[this.spotWhy ?? 'boxed'])];
    if (this.spotOk === null) return [el('div', 'mr-spot muted', T.checking)];
    this.spotSunEl = el('span', '', this.landingSun(this.spot));
    return [el('div', 'mr-spot', el('span', 'muted', T.sun), this.spotSunEl)];
  }
  /** The sun where the machine shown would land (landingSun): a lander's command takes the base's delay (none with crew
   *  there), and its way down is its own. */
  private landingSun(at: { x: number; y: number }): string {
    const now = this.now;
    return this.lander
      ? landingSun(at.x, at.y, now, (this.state.myBase?.delay ?? lightMs(now)) + CARGO_LANDING_MS)
      : landingSun(at.x, at.y, now, lightMs(now) + ROVER_LANDING_MS);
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
      // (Lay cable: the base's cable left, as the Base panel said it till Mars had none, Dec 22)
      const cable = o === 'CABLE' && this.subject && this.state.myBase ? ` · ${copy.marsBase.panel.tiles(this.state.myBase.stock.cable ?? 0)}` : '';
      b.append(opIcon(o), el('span', '', opName(o), el('span', 'small muted', o === 'LAND' ? '' : Y.wh(SPEC[o].power) + cable)));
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
      // (a lander: by the base, the map going there from wherever it is, the globe too, Dec 22, the user)
      const base = this.lander ? baseCentre(this.state.myBase ?? null) : null;
      if (base) {
        const at = { x: Math.floor(base.x), y: Math.floor(base.y) };
        this.spot ??= at;
        if (this.state.here.world === 'mars' && !this.globe) this.actions.flyToTile(at.x + 0.5, at.y + 0.5, Math.max(this.renderer.cam.zoom, 2));
        else goToWorld('mars', false, { x: at.x + 0.5, y: at.y + 0.5, zoom: 2 });
      }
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
  /** Clear: the whole program gone, listing or text (what the rover runs goes on). */
  private clear(): void {
    this.program = [];
    this.sel = -1;
    this.text.value = '';
    showTextError(this.text, this.textErr, null);
    this.edited();
  }
  private readText(done: boolean): void {
    const r = parse(this.text.value, this.kit);
    showTextError(this.text, this.textErr, r);
    this.shelf.refresh();
    if (r.error >= 0) return this.buttons();
    this.program = r.program as Line[];
    this.saveDraft();
    if (done) this.render();
    else this.buttons();
  }

  /** Send: in orbit the Land (roverLand), on the ground the program. */
  private send(): void {
    if (this.mine?.stage === 'orbit') {
      const k = this.lander;
      if (this.spot && this.spotOk) this.actions.net.send(k ? { t: 'cargoLand', id: k.id, ...this.spot } : { t: 'roverLand', x: this.spot.x, y: this.spot.y });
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

/** The sun where a rover would land: Land here reaches Mars a light time from now and it touches down a landing later
 *  (`ahead` ms in all), so day or night then, and how long from now till that changes, to the minute ("Day · sunset in
 *  5 h 20 min"); just day or night where it doesn't change in a sol. */
function landingSun(x: number, y: number, now: number, ahead: number): string {
  const down = now + ahead;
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
