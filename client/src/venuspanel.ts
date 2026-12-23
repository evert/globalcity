// The Venus landers' panel, beside Venus' map: what the scientists want, the ship in orbit, and for the next lander its
// spot (picked on the map), its pack and its jobs; then the lander at work, and the records of all of them, each of which
// can start the next plan. What a lander finds out is the server's to tell (venusmissions.ts); the times a plan comes to
// are worked out here, as the server does (venuslander.ts landerTimetable).
import {
  BATTERY_WH,
  FIRESTBASE,
  LANDER_FALL,
  LANDER_JOBS,
  LANDER_JOBS_MAX,
  LANDER_JOB_IDS,
  LANDER_LAST,
  LANDER_LIMIT,
  LANDER_MINUTE_MS,
  LANDER_PARTS,
  RECORD_EVERY,
  SEND_RATE,
  SHIP_LANDERS,
  VENUS_ASKS,
  VENUS_LANDERS,
  VENUS_ROUGH_MAX,
  VENUS_SQUARE,
  copy,
  emptyPack,
  fireStationKind,
  flightStage,
  inWorld,
  jobMinutes,
  landerTimetable,
  packFrom,
  packWeight,
  venusGroundAt,
  type VenusGroundMap,
  venusSurface,
  type LanderFinding,
  type LanderJob,
  type LanderJobId,
  type LanderPack,
  type LanderPart,
  type LanderSpan,
  type MyVenus,
  type VenusFragile,
  type VenusRecord,
  type VenusTask,
} from '@globalcity/shared';
import type { Actions } from './actions.ts';
import { drawTile, versioned, type SpriteSheet } from './assets.ts';
import { goToWorld } from './address.ts';
import { draggableSheet, isSheet } from './draggable.ts';
import { fmtDuration } from './moonui.ts';
import type { Renderer } from './renderer.ts';
import type { AppState } from './state.ts';
import { PHOTO_W, SHIP_H, drawShip, paintFinding } from './venuspaint.ts';
import type { VenusSquare } from './venuslanders.ts';
import { venusOn } from './venussurface.ts';
import { venusGroundLoader } from './venusviews.ts';
import { bar, button, elc as el } from './dom.ts';

const T = copy.venusMissions,
  R = copy.roverYard.panel;

const clock = (m: number): string => `${Math.floor(m / 60)}:${String(Math.floor(m % 60)).padStart(2, '0')}`;
const km = (m: number): string => `${(Math.round(m / 100) / 10).toFixed(1).replace('-', '−')} km`;
const tenth = (v: number): number => Math.round(v * 10) / 10;
const span = (w: LanderSpan): string => `${clock(w.from)}–${clock(w.to)}`;
const kv = (rows: (readonly [string, string])[]): HTMLElement => el('div', 'vp-kv', ...rows.flatMap(([a, b]) => [el('span', '', a), el('span', '', b)]));
const row2 = (a: string, b: string, cls = ''): HTMLElement => el('div', `vp-row ${cls}`, el('span', 'muted', a), el('span', '', b));
/** The strip of venus-parts.png (art/prototype/venus/parts). */
const ICONS = ['insulation', 'coolant', 'battery', 'antenna', 'ring', 'camera', 'drill', 'air', 'mic', 'wait'];
const JOB_ICON: Record<LanderJobId, LanderPart | 'wait'> = { photo: 'camera', air: 'air', drill: 'drill', listen: 'mic', send: 'antenna', wait: 'wait' };
const icon = (name: string): HTMLElement => {
  const e = el('span', 'vp-icon');
  e.style.backgroundImage = `url(${versioned('/assets/venus-parts.png')})`;
  e.style.backgroundPosition = `${-32 * ICONS.indexOf(name)}px 0`;
  return e;
};

/** What the scientists want, and what of it they have (`brief`: not what the answers were). */
export function venusAsks(mine: MyVenus, brief = false): HTMLElement {
  return el(
    'div',
    'vp-asks',
    el('div', 'muted', T.panel.want),
    ...mine.asks.map(({ ask, have, done }) =>
      el(
        'div',
        `vp-ask${done ? ' done' : ''}`,
        el('span', 'vp-box', done ? '✓' : ''),
        el(
          'div',
          '',
          T.asks[ask],
          ...(done && !brief ? [el('div', 'small muted', T.answers[ask])] : []),
          ...(done || VENUS_ASKS[ask].length < 2
            ? []
            : have.map((t) => el('div', 'small muted', T.panel.half((T.halves as Partial<Record<VenusTask, string>>)[t]!)))),
        ),
      ),
    ),
  );
}

/** The time line of a plan, or of a lander's run. */
function strip(p: {
  passes: readonly LanderSpan[];
  jobs: readonly LanderJob[];
  spans: readonly (LanderSpan | null)[];
  /** whether a job of sending left some behind */
  torn: (i: number) => boolean;
  flat?: number;
  lacks?: LanderSpan;
  eruptions?: readonly number[];
  rec?: VenusRecord;
}): HTMLElement {
  const { rec } = p,
    far = 150,
    pc = (m: number): string => `${(100 * Math.min(far, m)) / far}%`,
    s = el('div', `vp-strip${rec ? ' hot' : ''}`);
  const add = (cls: string, from: number, to?: number): HTMLElement => {
    const e = el('div', cls);
    e.style.left = pc(from);
    if (to !== undefined) e.style.width = `calc(${pc(to)} - ${pc(from)})`;
    s.append(e);
    return e;
  };
  for (const w of p.passes) if (w.from < far) add('pass', w.from, w.to);
  p.jobs.forEach((j, i) => {
    const a = p.spans[i];
    if (!a) return;
    if (j.id !== 'send') {
      // (a job cut short: its part gave out)
      const over = !!rec && (!!rec.why || rec.now!.job !== i);
      add(`job j-${j.id}${over && a.to - a.from < jobMinutes(j) ? ' cut' : ''}`, a.from, a.to);
      return;
    }
    // (waiting for the ship first)
    const begins = Math.min(a.to, Math.max(a.from, p.passes.find((w) => w.to > a.from)?.from ?? Infinity));
    if (begins > a.from) add('job j-hold', a.from, begins);
    if (a.to > begins) add(`job j-send${p.torn(i) ? ' torn' : ''}`, begins, a.to);
  });
  rec?.skipped.forEach((m, i) => m !== null && add(`skip j-${p.jobs[i].id}`, m, m + Math.max(6, jobMinutes(p.jobs[i]))));
  if (p.lacks) add('job lacks', p.lacks.from, p.lacks.to);
  if (p.flat !== undefined) add('flat', p.flat, far);
  for (const m of p.eruptions ?? []) if (m < far) add('mark puff', m, m + 6);
  for (let m = 0; m < far; m += 30) add('tick', m).textContent = clock(m);
  if (rec) {
    const line = rec.temps.map((c, i) => `${(((i + 1) * RECORD_EVERY) / far) * 1000},${98 - Math.min(1, c / 130) * 56}`).join(' ');
    s.insertAdjacentHTML(
      'beforeend',
      `<svg viewBox="0 0 1000 100" preserveAspectRatio="none"><polyline points="0,96 ${line}" fill="none" stroke="#ff8a5c" stroke-width="2" vector-effect="non-scaling-stroke"/></svg>`,
    );
    for (const b of rec.broke) add('broke', b.at);
    if (!rec.why) add('now', rec.end);
  }
  return s;
}

interface Plan {
  x: number;
  y: number;
  pack: LanderPack;
  jobs: LanderJob[];
}
const PLAN_KEY = 'globalcity.venusPlan';
const blank = (): Plan => ({ x: -1, y: -1, pack: emptyPack(), jobs: [] });
/** How much of a phone's height the panel takes, open and half open (style.css). */
const FULL = 0.56,
  HALF = 0.3;

type Step = 'spot' | 'pack' | 'jobs' | 'record';

export class VenusPanel {
  readonly root: HTMLElement;
  private readonly head: HTMLElement;
  private readonly count = el('span', 'vp-count');
  private readonly arrow = el('button', 'vp-fold', '▾') as HTMLButtonElement;
  private readonly body = el('div', 'vp-body');
  private readonly foot = el('div', 'vp-foot');
  private readonly ship = el('canvas', 'vp-ship') as HTMLCanvasElement;
  private readonly shipImg = Object.assign(new Image(), { src: versioned('/assets/venus-ship.png') });
  private step: Step = 'spot';
  private folded = false;
  /** put away altogether (the dock's Venus), all of the map free; what it does goes on */
  private closed = false;
  /** a lander's run ended while it was closed */
  private news = false;
  private busy = false;
  /** it opened, closed, or has news (UI.refreshDock) */
  onChange: () => void = () => {};
  /** on a phone: open part of the way, with the whole planet above it (at first) */
  private half = true;
  private plan: Plan = blank();
  /** the job picked in the list (-1: none, the next goes last) */
  private sel = -1;
  /** what is known of the spot picked (ServerMsg 'venusSpot') */
  private spot: { x: number; y: number; passes: LanderSpan[]; eruptions: number[] } | null = null;
  /** the record open, and the lander at work that shows by itself till it is done */
  private open = 0;
  private watching = 0;
  private doneAt = 0;
  private globe = false;
  private shipTimer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly renderer: Renderer,
    private readonly sheet: SpriteSheet,
  ) {
    this.arrow.type = 'button';
    this.arrow.setAttribute('aria-label', T.panel.title);
    this.head = el('div', 'vp-head side-head', el('strong', '', T.panel.title), this.count, this.arrow);
    this.head.addEventListener('click', () => {
      this.half = false;
      this.fold(!this.folded);
    });
    this.root = el('div', 'panel side hidden', this.head, this.body, this.foot);
    this.root.id = 'venusPanel';
    this.root.setAttribute('role', 'region');
    this.root.setAttribute('aria-label', T.panel.open);
    try {
      const p = JSON.parse(localStorage.getItem(PLAN_KEY) ?? 'null') as Plan | null;
      if (p && inWorldOrNone(p) && p.pack && Array.isArray(p.jobs))
        this.plan = { ...p, pack: { ...emptyPack(), ...p.pack }, jobs: p.jobs.filter((j) => Object.hasOwn(LANDER_JOBS, j.id)) };
    } catch {
      /* (a new plan) */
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
    state.on('venus', () => this.changed());
    state.on('world', () => {
      this.closed = this.news = false; // (arriving opens it)
      this.changed();
    });
    state.on('me', () => {
      this.spot = null;
      this.changed();
    });
    state.on('moon', () => this.changed());
  }

  /** On Venus' own map, once it is open to us. */
  private get there(): boolean {
    return this.state.here.world === 'venus' && !this.globe && !!this.state.myVenus?.open;
  }
  /** What it takes of the bottom of a phone (px). */
  get sheetHeight(): number {
    return isSheet() ? this.root.offsetHeight : 0;
  }
  setGlobe(on: boolean): void {
    this.globe = on;
    this.changed();
  }
  /** Open on the screen, folded or not. */
  get isOpen(): boolean {
    return this.there && !this.closed;
  }
  get hasNews(): boolean {
    return this.news;
  }
  /** The dock's Venus: put it away, or open it (from the globe: on the map). */
  toggle(): void {
    if (!this.isOpen) return this.show();
    this.closed = true;
    this.changed();
  }
  /** The map to one of my landers, clear of the sheet on a phone. */
  visit(l: { x: number; y: number }): void {
    if (isSheet() && !this.folded) this.half = true;
    goToWorld('venus', false, { x: l.x + 0.5, y: l.y + 0.5, zoom: Math.max(this.globe ? 0 : this.renderer.cam.zoom, 2) });
    this.changed();
  }
  /** From anywhere: to Venus' map, with the panel open. */
  show(): void {
    this.closed = this.news = false;
    this.fold(false);
    if (this.state.here.world === 'venus' && !this.globe) return;
    // (to the last lander, or all of it)
    const last = this.state.myVenus?.records.at(-1);
    goToWorld('venus', false, last ? { x: last.x + 0.5, y: last.y + 0.5, zoom: 1 } : { x: 0, y: 256, zoom: 0.01 });
  }
  private fold(on: boolean): void {
    this.folded = on;
    this.changed();
  }

  private changed(): void {
    const { there, isOpen } = this,
      working = !!this.state.myVenus?.working;
    if (this.busy && !working && this.closed) this.news = true;
    this.busy = working;
    this.root.classList.toggle('hidden', !isOpen);
    document.body.classList.toggle('on-venus', isOpen);
    this.onChange();
    if (!isOpen && this.renderer.venusSpot) {
      this.renderer.venusSpot = null;
      this.renderer.invalidate();
    }
    if (!there) return;
    const mine = this.state.myVenus!;
    // a lander at work shows by itself, whatever was open; done, its record stays for a look
    if (mine.working) {
      const n = this.workingN(mine);
      if (this.watching !== n) {
        this.watching = n;
        this.doneAt = 0;
        this.folded = false;
        this.body.scrollTop = 0;
        if (!this.state.venusRecords.has(n)) this.actions.net.send({ t: 'venusRecord', n });
      }
    } else if (this.watching && !this.doneAt) {
      this.doneAt = Date.now();
      const n = this.watching;
      setTimeout(() => {
        if (this.watching !== n || this.state.myVenus?.working) return;
        this.watching = 0;
        this.openRecord(n, false);
      }, 2500);
    }
    if (this.plan.x >= 0 && mine.ship && this.spot === null) this.askSpot();
    this.render();
  }
  private workingN(mine: MyVenus): number {
    const n = Math.max(0, ...[...this.state.venusRecords.values()].filter((r) => !r.why).map((r) => r.n));
    const mineNow = this.state.venusLanders.find((l) => l.ownerId === this.state.me?.id && l.end === undefined);
    return mineNow?.n ?? (n || (mine.records.at(-1)?.n ?? 0) + 1);
  }
  private get canPlan(): boolean {
    const m = this.state.myVenus;
    return !!m?.ship && m.ship.landers > 0 && !m.working && !this.watching;
  }

  // ---- the spot
  /** The map was clicked there: it picks the next lander's spot, or opens the record of my lander that stands there.
   *  Whether it did either (else the tile's card shows). */
  pick(x: number, y: number): boolean {
    if (!this.isOpen || !inWorld(x, y)) return false;
    const me = this.state.me?.id,
      rec = this.renderer.venusLayer.at(x, y),
      kept = rec?.ownerId === me && rec?.end !== undefined && this.state.myVenus?.records.some((r) => r.n === rec.n);
    // (again: the square it stands on)
    if (rec && kept && !this.watching && !(this.step === 'record' && this.open === rec.n) && !(this.step === 'spot' && this.isPlanned(x, y))) {
      this.folded = false;
      this.place(rec.x, rec.y);
      this.openRecord(rec.n, false);
      return true;
    }
    if (this.folded || !this.canPlan) return false;
    this.place(x, y);
    this.go('spot');
    if (this.half && isSheet()) this.body.querySelector('.vp-steps')?.scrollIntoView({ block: 'start' }); // (what is known of it)
    return true;
  }
  /** Whether tile (x, y) is in the square that is picked. */
  private isPlanned(x: number, y: number): boolean {
    return [x - this.plan.x, y - this.plan.y].every((d) => d >= 0 && d < VENUS_SQUARE);
  }
  /** Tile (x, y)'s square it is (the plan keeps its top left tile). */
  private place(x: number, y: number): void {
    this.plan.x = x - (x % VENUS_SQUARE);
    this.plan.y = y - (y % VENUS_SQUARE);
    this.save();
    this.askSpot();
  }
  private askSpot(): void {
    const { x, y } = this.plan;
    if (this.spot?.x === x && this.spot.y === y) return;
    this.spot = null;
    if (this.state.myVenus?.ship) this.actions.net.send({ t: 'venusSpot', x, y });
  }
  setSpot(s: { x: number; y: number; passes: LanderSpan[]; eruptions: number[] }): void {
    if (s.x !== this.plan.x || s.y !== this.plan.y) return;
    this.spot = s;
    this.render();
  }
  private save(): void {
    try {
      localStorage.setItem(PLAN_KEY, JSON.stringify(this.plan));
    } catch {
      /* (kept as long as the page is) */
    }
  }
  private change(f: () => void): void {
    f();
    this.save();
    this.render();
  }
  private go(s: Step): void {
    this.step = s;
    if (s !== 'spot') this.half = false; // (more to see than fits)
    if (s === 'pack' || s === 'jobs') this.warm();
    this.body.scrollTop = 0;
    this.render();
  }
  private openRecord(n: number, show: boolean): void {
    this.open = n;
    if (this.state.venusRecords.get(n)?.why === undefined) this.actions.net.send({ t: 'venusRecord', n });
    const head = this.state.myVenus?.records.find((r) => r.n === n);
    if (show && head) this.actions.flyToTile(head.x + 1, head.y + 0.5, Math.max(this.renderer.cam.zoom, 2));
    this.go('record');
  }
  /** The map to a tile, for a look at it. */
  private look(x: number, y: number): void {
    this.actions.flyToTile(x + VENUS_SQUARE / 2, y + VENUS_SQUARE / 2, Math.max(this.renderer.cam.zoom, 2));
    if (!isSheet() || this.half) return;
    this.half = true; // (out of the way of the middle of the map)
    this.render();
  }

  // ---- what shows
  private render(): void {
    if (!this.isOpen) return;
    const mine = this.state.myVenus!,
      { ship } = mine;
    this.root.classList.toggle('folded', this.folded);
    this.root.classList.toggle('half', this.half);
    this.arrow.setAttribute('aria-expanded', String(!this.folded));
    this.count.textContent = ship ? T.panel.landersLeft(ship.landers, SHIP_LANDERS) : '';
    this.renderer.venusSpot = !this.folded && this.step !== 'record' && this.canPlan && this.plan.x >= 0 ? { x: this.plan.x, y: this.plan.y } : null;
    this.renderer.invalidate();
    if (this.folded) return;
    const scroll = this.body.scrollTop;
    let body: HTMLElement[],
      foot: HTMLElement[] = [];
    const live = this.watching ? this.state.venusRecords.get(this.watching) : undefined;
    if (this.watching) body = this.running(live);
    else if (this.step === 'record') [body, foot] = this.record();
    else if (!this.canPlan || this.step === 'spot' || this.plan.x < 0) [body, foot] = this.home(mine);
    else if (this.step === 'pack') [body, foot] = this.pack(mine.ship!.hold);
    else [body, foot] = this.jobs();
    this.body.replaceChildren(...body);
    this.foot.replaceChildren(...foot);
    this.foot.classList.toggle('hidden', !foot.length);
    this.body.scrollTop = scroll;
    this.drawShip();
  }

  private drawShip(): void {
    const draw = (): void => {
      if (!this.ship.isConnected || !this.ship.clientWidth) return;
      const d = window.devicePixelRatio || 1,
        s = Math.max(1, Math.round(2 * d)),
        w = Math.ceil((this.ship.clientWidth * d) / s);
      if (this.ship.width !== w * s) this.ship.width = w * s;
      if (this.ship.height !== SHIP_H * s) this.ship.height = SHIP_H * s;
      drawShip(this.ship.getContext('2d')!, this.shipImg, this.state.myVenus?.ship?.landers ?? 0, w, s, performance.now());
    };
    draw();
    this.shipTimer ??= setInterval(() => {
      if (this.ship.isConnected) return draw();
      clearInterval(this.shipTimer!);
      this.shipTimer = null;
    }, 400);
  }
  /** What's wanted and the steps: the same above each step, and in sight while the rest scrolls (where there's room). */
  private top(): HTMLElement {
    return el('div', 'vp-top', venusAsks(this.state.myVenus!, this.step !== 'spot'), this.tabs());
  }
  private tabs(): HTMLElement {
    return el(
      'div',
      'vp-steps',
      ...(['spot', 'pack', 'jobs'] as const).map((s, i) =>
        button(`btn${this.step === s ? ' on' : ''}`, `${i + 1} ${T.panel.steps[s]}`, () => this.go(s), s !== 'spot' && this.plan.x < 0),
      ),
    );
  }

  private home(mine: MyVenus): [HTMLElement[], HTMLElement[]] {
    const out: HTMLElement[] = [],
      foot: HTMLElement[] = [],
      all = mine.asks.every((a) => a.done);
    if (mine.ship) out.push(this.ship);
    out.push(this.canPlan ? this.top() : venusAsks(mine));
    if (this.canPlan) {
      const { x, y } = this.plan;
      if (x < 0) out.push(el('div', 'vp-hint', T.panel.tapSpot));
      else {
        out.push(this.spotFacts(x, y));
        foot.push(button('btn primary vp-go', T.panel.packLander, () => this.go('pack')));
      }
    } else if (!mine.ship) {
      const id = this.state.me?.id,
        f = this.state.flights.find((g) => g.ownerId === id && g.kind === 'venus'),
        now = Date.now() + this.state.serverOffset;
      if (all) out.push(el('div', 'vp-hint', T.panel.allAnswered));
      else out.push(el('div', 'vp-hint', f && flightStage(f, now) === 'up' ? T.panel.shipOnItsWay(fmtDuration(f.arriveAt - now)) : T.panel.noShip));
    }
    if (mine.records.length)
      out.push(
        el('h3', '', T.panel.landers),
        ...[...mine.records].reverse().map((r) => {
          const b = button('vp-line', '', () => this.openRecord(r.n, true));
          b.append(
            el('span', 'vp-num', String(r.n)),
            el('span', '', this.heightOf(r)),
            el('span', 'small muted', r.answered.length ? '' : T.record.sentOf(r.sent, r.made)),
            el('span', `small${r.answered.length ? ' good' : ' muted'}`, r.answered.length ? '✓'.repeat(r.answered.length) : clock(r.end)),
          );
          return b;
        }),
      );
    if (mine.ship && this.canPlan) out.push(el('h3', '', T.panel.hold), this.hold(mine.ship.hold));
    if (mine.dev)
      out.push(
        el(
          'div',
          'vp-dev',
          button('btn', T.panel.devShip, () => this.dev({ ship: true })),
          button('btn', T.panel.devFresh, () => {
            this.plan = blank();
            this.save();
            this.spot = null;
            this.dev({ fresh: true, ship: true, asks: mine.asks.map((a) => a.ask) });
          }),
        ),
      );
    return [out, foot];
  }
  /** (a test server takes it: net.ts onDevMessage) */
  private dev(o: object): void {
    this.actions.net.send({ t: 'devVenus', ...o } as never);
  }
  /** Venus' ground; null: it isn't here yet (the panel is drawn again when it is). */
  private ground(): VenusGroundMap | null {
    const map = venusGroundLoader.get();
    if (!map && !this.groundAsked) {
      this.groundAsked = true;
      void venusGroundLoader.load().then(() => {
        this.groundAsked = false;
        if (venusGroundLoader.get()) this.render();
      });
    }
    return map;
  }
  private groundAsked = false;
  private heightOf(r: Pick<VenusRecord, 'x' | 'y' | 'metres'>): string {
    if (r.metres !== undefined) return km(r.metres);
    const map = this.ground();
    return map ? km(venusGroundAt(map, r.x, r.y).metres) : '';
  }
  private spotFacts(x: number, y: number): HTMLElement {
    const map = this.ground(),
      g = map && venusGroundAt(map, x, y),
      s = this.spot;
    const air = g && venusSurface(g.metres);
    const facts = kv([
      ...(g && air
        ? ([
            [T.panel.surface, venusOn(x, y).join(', ') || T.map.surface.plain],
            [T.panel.height, km(g.metres)],
            [T.panel.ground, T.panel.groundIs(Math.round(air.tempC), Math.round(air.bar))],
            [T.panel.rough, T.panel.roughIs(g.rough, VENUS_ROUGH_MAX)],
          ] as const)
        : []),
      [T.panel.overhead, s ? overhead(s.passes) : '…'],
      ...(s?.eruptions.length ? [[T.panel.eruptions, s.eruptions.map(clock).join('  ')] as const] : []),
    ]);
    const landed = landedRows(this.renderer.venusLayer.in(x, y));
    return landed.length ? el('div', '', facts, el('h3', '', T.map.landedHere), ...landed.map((t) => el('div', 'small', t))) : facts;
  }
  private hold(h: LanderPack): HTMLElement {
    return el(
      'div',
      'vp-hold',
      ...LANDER_PARTS.map((p) => el('span', h[p.id] ? '' : 'none', icon(p.id), el('b', '', String(h[p.id])), el('i', '', T.parts[p.id]))),
    );
  }

  private pack(h: LanderPack): [HTMLElement[], HTMLElement[]] {
    const p = this.plan.pack;
    // (what the last one took may not be there any more)
    for (const d of LANDER_PARTS) p[d.id] = Math.min(p[d.id], h[d.id], d.max);
    const w = packWeight(p);
    const more: Partial<Record<LanderPart, string>> = {
      battery: T.panel.batteryAdds(BATTERY_WH),
      antenna: T.panel.antennaSends(SEND_RATE[1]),
      ring: T.panel.ringFor,
    };
    return [
      [
        this.top(),
        row2(T.panel.weight, T.panel.weightIs(w, LANDER_LIMIT)),
        bar(w / LANDER_LIMIT),
        ...LANDER_PARTS.map((d) => {
          const n = p[d.id],
            left = h[d.id] - n;
          const set = (v: number): void => this.change(() => (p[d.id] = v));
          const less = button('btn', '−', () => set(n - 1), n <= 0),
            plus = button('btn', '+', () => set(n + 1), n >= d.max || left <= 0 || w + d.kg > LANDER_LIMIT);
          less.setAttribute('aria-label', `− ${T.parts[d.id]}`);
          plus.setAttribute('aria-label', `+ ${T.parts[d.id]}`);
          return el(
            'div',
            `vp-part${n ? '' : ' off'}`,
            icon(d.id),
            el('div', 'name', T.parts[d.id], el('div', 'small muted', `${T.panel.partKg(d.kg)}${more[d.id] ?? ''}`)),
            el('span', `small ${left ? 'muted' : 'bad'}`, T.panel.left(left)),
            el('div', 'vp-count2', less, el('span', n ? 'on' : '', String(n)), plus),
          );
        }),
      ],
      [button('btn primary vp-go', T.panel.steps.jobs, () => this.go('jobs'))],
    ];
  }

  private jobs(): [HTMLElement[], HTMLElement[]] {
    const n = this.plan,
      passes = this.spot?.passes ?? [],
      plan = landerTimetable(passes, n.pack, n.jobs),
      rate = SEND_RATE[n.pack.antenna ? 1 : 0],
      last = Math.max(0, ...plan.spans.map((s) => s?.to ?? 0)),
      has = (1 + n.pack.battery) * BATTERY_WH,
      uses = has - (plan.minutes[last - 1]?.power ?? has),
      flat = uses > has ? plan.minutes.findIndex((m) => m.power <= 0) + 1 : undefined;
    // (nothing goes out any more once the batteries are flat)
    const made = plan.packets.reduce((s, p) => s + p.size, 0),
      sent = plan.minutes[Math.min(plan.minutes.length, flat ?? Infinity) - 1]?.sent ?? 0,
      left = tenth(made - sent),
      ends = Math.max(0, ...plan.spans.map((z, i) => (n.jobs[i].id === 'send' ? (z?.to ?? 0) : 0)));
    const out = (a: LanderSpan): string => {
      const z = plan.minutes[a.to - 1],
        mb = z.sent - (plan.minutes[a.from - 1]?.sent ?? 0);
      return z.held > 0.001 ? T.panel.mbOfOut(tenth(mb), tenth(mb + z.held)) : T.panel.mbOut(tenth(mb));
    };
    const cost = (id: LanderJobId): string =>
      id === 'send'
        ? T.panel.sendCost(rate)
        : id === 'wait'
          ? T.panel.waitCost(LANDER_JOBS.wait.min)
          : T.panel.jobCost(LANDER_JOBS[id].min, LANDER_JOBS[id].power);
    const e = this.spot?.eruptions ?? [];
    const key = (cls: string, t: string, m: readonly number[]): HTMLElement =>
      el('div', 'vp-row vp-key', el('span', 'muted', el('i', cls), t), el('span', '', m.map(clock).join('  ')));
    const ok = !!packFrom(n.pack, this.state.myVenus!.ship!.hold) && n.jobs.every((j) => able(j.id, n.pack));
    const body = [
      this.top(),
      strip({
        passes,
        jobs: n.jobs,
        spans: plan.spans,
        torn: (i) => plan.minutes[(plan.spans[i]?.to ?? 1) - 1].held > 0.001,
        flat,
        lacks: left && ends ? { from: ends, to: ends + left / rate } : undefined,
        eruptions: e,
      }),
      ...(e.length ? [key('puff', T.panel.eruptions, e)] : []),
      el(
        'div',
        'vp-row',
        el('span', '', el('span', 'muted', `${T.panel.power} `), el('span', uses > has ? 'bad' : '', T.panel.powerIs(Math.round(uses), has))),
        left || !plan.packets.length
          ? el('span', '', el('span', 'muted', `${T.panel.notSent} `), el('span', left ? 'bad' : '', T.panel.mb(String(left))))
          : el('span', '', el('span', 'muted', `${T.panel.allSentBy} `), clock(ends)),
      ),
      ...(flat === undefined ? [] : [el('div', 'bad', T.panel.flatAt(clock(flat)))]),
      this.listing(plan.spans, (i, a) => {
        const { id } = n.jobs[i],
          { data } = LANDER_JOBS[id];
        return id === 'send' ? out(a) : data ? T.panel.mb(String(data)) : '';
      }),
      ...this.editor(),
      this.palette(cost),
      kv([[T.panel.overhead, overhead(passes)]]),
    ];
    return [body, [button('btn primary vp-go', T.panel.land, () => this.land(), !ok || !n.jobs.length || !this.spot)]];
  }
  /** The jobs as the Mars rover's program is listed (roverlisting.ts, the .ry- styles): a row each, then one to add to.
   *  A click picks a row; `brings`: what of its data a job makes or sends. */
  private listing(spans: readonly (LanderSpan | null)[], brings: (i: number, a: LanderSpan) => string): HTMLElement {
    const { jobs, pack } = this.plan;
    if (this.sel >= jobs.length) this.sel = -1;
    const rows = jobs.map((j, i) => {
      const a = spans[i],
        mb = a ? brings(i, a) : '';
      const x = button('ry-x', '✕', () => this.remove(i), false, R.remove);
      const row = el(
        'div',
        `ry-line${i === this.sel ? ' sel' : ''}${a && able(j.id, pack) ? '' : ' off'}`,
        el('span', 'num', String(i + 1)),
        el('span', `vp-dot j-${j.id}`),
        icon(JOB_ICON[j.id]),
        el('span', '', `${T.jobs[j.id]}${j.id === 'wait' ? ` ${j.min ?? 5}` : ''}`),
        el('span', 'ry-spacer'),
        el('span', 'small muted', a ? `${span(a)}${mb ? `, ${mb}` : ''}` : '–'),
        x,
      );
      row.onclick = (e) => {
        if (!x.contains(e.target as Node)) this.pickJob(this.sel === i ? -1 : i);
      };
      return row;
    });
    const end = el('div', `ry-line end${this.sel < 0 ? ' sel' : ''}`, el('span', 'num', String(jobs.length + 1)), el('span', 'muted', jobs.length ? '' : '…'));
    end.onclick = () => this.pickJob(-1);
    return el('div', 'ry-listing', ...rows, end);
  }
  private pickJob(i: number): void {
    this.sel = i;
    this.render();
  }
  private remove(i: number): void {
    this.change(() => {
      this.plan.jobs.splice(i, 1);
      if (this.sel > i || this.sel >= this.plan.jobs.length) this.sel--;
    });
  }
  /** Under the list, for the job picked: how long to wait, its place, away with it. */
  private editor(): HTMLElement[] {
    const { jobs } = this.plan,
      i = this.sel,
      j = jobs[i];
    if (!j) return [];
    const longer = (by: number): void => this.change(() => (j.min = Math.max(5, Math.min(LANDER_LAST, (j.min ?? 5) + by))));
    const move = (to: number): void =>
      this.change(() => {
        [jobs[i], jobs[to]] = [jobs[to], jobs[i]];
        this.sel = to;
      });
    return [
      el(
        'div',
        'ry-edit',
        el('span', 'op', T.jobs[j.id]),
        ...(j.id === 'wait' ? [button('btn small', '−5', () => longer(-5)), button('btn small', '+5', () => longer(5))] : []),
        el('span', 'ry-spacer'),
        ...(jobs.length > 1
          ? [button('btn small', '↑', () => move(i - 1), i === 0, R.moveUp), button('btn small', '↓', () => move(i + 1), i === jobs.length - 1, R.moveDown)]
          : []),
        button('btn small danger', '✕', () => this.remove(i), false, R.remove),
      ),
    ];
  }
  /** The jobs' keys: one goes in after the job picked, else at the end. */
  private palette(cost: (id: LanderJobId) => string): HTMLElement {
    const { jobs, pack } = this.plan;
    const add = (id: LanderJobId): void =>
      this.change(() => {
        const at = this.sel < 0 ? jobs.length : this.sel + 1,
          before = jobs[at - 1];
        // (waiting longer, if it was waiting already)
        if (id === 'wait' && before?.id === 'wait') return void (before.min = Math.min(LANDER_LAST, (before.min ?? 5) + 5));
        jobs.splice(at, 0, id === 'wait' ? { id, min: 5 } : { id });
        if (this.sel >= 0) this.sel = at;
      });
    return el(
      'div',
      'ry-palette',
      ...LANDER_JOB_IDS.map((id) => {
        const b = button('ry-add', '', () => add(id), jobs.length >= LANDER_JOBS_MAX || !able(id, pack));
        b.append(icon(JOB_ICON[id]), el('span', '', T.jobs[id], el('span', 'small muted', cost(id))));
        return b;
      }),
    );
  }
  private land(): void {
    const { x, y, pack, jobs } = this.plan;
    const space = this.inSpace();
    if (!this.actions.net.send({ t: 'venusDrop', x, y, pack, jobs, quick: !space })) return;
    this.plan = blank();
    this.sel = -1;
    this.save();
    this.spot = null;
    this.step = 'spot';
    if (!space) return this.look(x, y);
    this.half = isSheet(); // (main.ts follows it down, to the middle of the map)
    this.render();
  }
  /** (main.ts) can its way down be followed from space? */
  inSpace: () => boolean = () => false;
  /** (main.ts) get the space view ready for that */
  warm: () => void = () => {};
  /** (main.ts) follow my lander on its way down, if it still is */
  follow: () => boolean = () => false;

  // ---- a lander at work
  private running(r: VenusRecord | undefined): HTMLElement[] {
    if (!r) return [el('div', 'vp-hint', T.run.comingDown)];
    const { now } = r,
      over = !!r.why || this.doneAt > 0,
      left = r.at - Date.now() - this.state.serverOffset,
      down = over || left <= 0,
      job = now && r.jobs[now.job],
      dead = new Set(r.broke.map((b) => b.part)),
      power = now?.power ?? r.power.at(-1) ?? (1 + r.pack.battery) * BATTERY_WH,
      inside = now?.inside ?? r.temps.at(-1) ?? 0,
      erupts = r.eruptions.some((t) => r.end >= t && r.end < t + 6) && !over;
    if (!down) setTimeout(() => this.render(), Math.min(left, LANDER_FALL * LANDER_MINUTE_MS) + 20);
    const doing = !down ? T.run.comingDown : over ? T.run.silent : !now ? '' : !job ? T.run.idle : now!.waits ? T.run.waiting : T.run.doing[job.id];
    const chips = (['air', 'camera', 'mic', 'drill', 'sender', 'computer'] as const).filter((z) => z === 'sender' || z === 'computer' || r.pack[z]);
    const sent = r.packets.reduce((s, p) => s + p.sent, 0);
    return [
      el('div', 'vp-row big', el('span', '', clock(r.end)), el('span', '', down && (now || over) ? T.run.inside(inside) : '')),
      el(
        'div',
        'vp-row',
        el('span', over ? 'bad' : erupts ? 'erupt' : '', `${erupts ? T.run.erupting : ''}${doing}${r.tipped && now && !over ? T.run.onItsSide : ''}`),
        down ? el('span', 'muted', now ? T.run.outside(now.outside) : '') : button('btn', T.run.show, () => this.follow() || this.look(r.x, r.y)),
      ),
      el('div', 'vp-chips', ...chips.map((z) => el('span', `vp-chip${dead.has(z) || over ? ' dead' : ''}`, T.fragile[z]))),
      ...(r.pack.coolant ? [row2(T.run.coolant, `${Math.round(100 * (now?.coolant ?? (over ? 0 : 1)))}%`), bar(now?.coolant ?? (over ? 0 : 1))] : []),
      row2(T.panel.power, T.panel.wh(power)),
      bar(power / ((1 + r.pack.battery) * BATTERY_WH), power < 8),
      row2(T.run.held, T.panel.mb((now?.held ?? 0).toFixed(1))),
      row2(T.run.sent, T.panel.mb(sent.toFixed(1))),
      this.runStrip(r),
      ...(down ? [failures(r)] : []),
    ];
  }
  private runStrip(r: VenusRecord): HTMLElement {
    const lost = (i: number): boolean => {
      const s = r.spans[i];
      return !!s && (!!r.why || r.now!.job !== i) && r.packets.some((p) => p.to <= s.from && (p.home ?? Infinity) > s.to);
    };
    return strip({ passes: r.passes, jobs: r.jobs, spans: r.spans, torn: lost, eruptions: r.eruptions, rec: r });
  }

  // ---- a lander's record
  private record(): [HTMLElement[], HTMLElement[]] {
    const r = this.state.venusRecords.get(this.open),
      mine = this.state.myVenus!;
    const back = button('btn', `‹ ${T.record.back}`, () => this.go('spot')),
      map = button('btn', T.run.show, () => r && this.look(r.x, r.y)),
      top = el('div', 'vp-row vp-top', back, el('strong', '', T.record.lander(this.open)), map);
    if (!r?.why) return [[top], []];
    const out: HTMLElement[] = [top, el('div', 'muted', T.record.landed(this.heightOf(r)))];
    const home = r.packets.filter((p) => p.finding),
      part = r.packets.filter((p) => !p.finding && p.sent > 0);
    // (which of the city's answers these were: the pictures of what each brought come in that order)
    const later = mine.records.filter((x) => x.n >= r.n).reduce((s, x) => s + x.answered.length, 0),
      before = mine.past + mine.asks.filter((a) => a.done).length - later;
    r.answered.forEach((a, i) => {
      const reward = VENUS_LANDERS[before + i];
      out.push(
        el(
          'div',
          'vp-answer',
          el('div', 'what', el('span', 'vp-box', '✓'), T.asks[a]),
          el('div', '', T.answers[a]),
          ...(reward ? [el('div', 'gain', this.rewardPicture(before + i), el('span', '', reward.news))] : []),
        ),
      );
    });
    const halves = mine.asks.filter((a) => !r.answered.includes(a.ask) && VENUS_ASKS[a.ask].length > 1 && VENUS_ASKS[a.ask].some((t) => r.did.includes(t)));
    for (const a of halves)
      out.push(
        el(
          'div',
          'vp-answer half',
          el('div', 'what', el('span', 'vp-box', ''), T.asks[a.ask]),
          ...VENUS_ASKS[a.ask]
            .filter((t) => r.did.includes(t))
            .map((t) => el('div', 'good', T.panel.half((T.halves as Partial<Record<VenusTask, string>>)[t]!))),
        ),
      );
    if (!r.answered.length && !halves.length) out.push(el('div', 'vp-none', home.length || part.length ? T.record.noAnswer : T.record.nothing));
    const map2 = this.ground(),
      rough = map2 ? venusGroundAt(map2, r.x, r.y).rough : 2;
    for (const p of home)
      out.push(this.picture(paintFinding(p, p.finding!, rough, r.x + r.y * 1024), p.finding!.job === 'photo'), el('div', 'vp-cap', told(p, p.finding!)));
    for (const p of part) out.push(el('div', '', T.record.partly(T.jobs[p.job], clock(p.from), tenth(p.sent), p.size)));
    const idle = r.jobs.filter((j, k) => LANDER_JOBS[j.id].needs && !r.packets.some((p) => r.spans[k] && p.from === r.spans[k].from));
    if (idle.length) out.push(el('div', '', T.record.notDone(idle.map((j) => T.jobs[j.id].toLowerCase()).join(', '))));
    out.push(failures(r));
    const end = Math.max(0, r.temps.length - 1);
    out.push(
      this.runStrip(r),
      kv([
        [T.record.last, T.record.lastIs(clock(r.end), r.temps[end] ?? 0, r.power[end] ?? 0)],
        [T.panel.overhead, overhead(r.passes)],
        [
          T.record.aboard,
          LANDER_PARTS.filter((p) => r.pack[p.id])
            .map((p) => `${T.parts[p.id]}${p.max > 1 ? ` ${r.pack[p.id]}` : ''}`)
            .join(', ') || '–',
        ],
        [T.record.jobs, r.jobs.map((j) => `${T.jobs[j.id]}${j.min ? ` ${j.min}` : ''}`).join(', ')],
      ]),
    );
    const again = button('btn primary vp-go', T.record.again, () =>
      this.change(() => {
        const h = mine.ship!.hold;
        this.plan.pack = Object.fromEntries(LANDER_PARTS.map(({ id }) => [id, Math.min(r.pack[id], h[id])])) as LanderPack;
        this.plan.jobs = r.jobs.map((j) => ({ ...j }));
        this.sel = -1;
        if (this.plan.x < 0) this.place(r.x, r.y);
        this.step = 'spot';
        this.body.scrollTop = 0;
      }),
    );
    // (a lander that answered something isn't one to send again)
    return [out, this.canPlan && !r.answered.length ? [again] : []];
  }
  /** A picture as large as fits in whole pixels, a photo with the way each part of it looks. */
  private picture(c: HTMLCanvasElement, sides: boolean): HTMLElement {
    const d = window.devicePixelRatio || 1,
      s = Math.max(1, Math.floor(((this.body.clientWidth - 24) * d) / PHOTO_W));
    c.style.width = `${(PHOTO_W * s) / d}px`;
    c.style.height = `${(c.height * s) / d}px`;
    const box = el('div', 'vp-photo', c);
    box.style.width = c.style.width;
    if (sides) box.append(el('div', 'sides', ...['N', 'NE', 'E', 'SE', 'S', 'SW', 'W', 'NW', 'N'].map((z) => el('span', '', z))));
    return box;
  }
  /** What the city's nth answer brought, as it stands there: its fire station, or the helicopters' base. */
  private rewardPicture(i: number): HTMLElement {
    if (i >= 3) return Object.assign(new Image(), { src: versioned('/assets/buildings/helibase.png'), width: 64, className: 'vp-reward' });
    const c = document.createElement('canvas');
    c.className = 'vp-reward';
    c.width = c.height = 48;
    const g = c.getContext('2d')!;
    for (let k = 0; k < 9; k++) drawTile(g, this.sheet, fireStationKind(FIRESTBASE + k, i + 1), (k % 3) * 16, Math.floor(k / 3) * 16);
    return c;
  }
}

/** Whose landers came down in square `q`, in words: the last few, and how many more. */
export function landedRows(q: VenusSquare, most = 5): string[] {
  const some = q.landers.slice(0, most),
    more = q.landers.length + q.older - some.length;
  return [...some.map((l) => `${T.map.lander(l.cityName, l.n)} · ${l.end === undefined ? T.map.working : clock(l.end)}`), ...(more ? [T.map.more(more)] : [])];
}
const inWorldOrNone = (p: { x: number; y: number }): boolean => Number.isInteger(p.x) && Number.isInteger(p.y) && p.x < 1024 && p.y < 512;
const able = (id: LanderJobId, pack: LanderPack): boolean => {
  const need = LANDER_JOBS[id].needs;
  return !need || pack[need] > 0;
};
const overhead = (passes: readonly LanderSpan[]): string =>
  passes
    .filter((w) => w.from < 150)
    .map(span)
    .join('  ');
/** What failed, when, and how hot it was by then; and the eruptions it stood through. */
function failures(r: VenusRecord): HTMLElement {
  return el(
    'div',
    'vp-failed',
    ...r.eruptions.map((m) => el('div', 'erupt', T.record.eruption(clock(m)))),
    ...(r.tipped ? [el('div', '', T.record.side)] : []),
    ...r.broke.map((b: { part: VenusFragile; at: number; temp: number }) => el('div', '', T.record.failed(T.fragile[b.part], clock(b.at), b.temp))),
    ...(r.why === 'power' ? [el('div', '', T.record.flat(clock(r.end)))] : []),
  );
}
/** What a job brought, in words. */
function told(p: { from: number }, f: LanderFinding): string {
  const F = T.finding;
  if (f.job === 'photo') {
    const on = (w: string): boolean => f.sights.some((z) => z.what === w);
    const what = [...(on('smoke') ? [f.erupts ? F.erupting : F.smoking] : []), ...(['channel', 'frost', 'folds'] as const).filter(on).map((w) => F[w])];
    return F.photo(clock(p.from), what.join('; '));
  }
  if (f.job === 'air') return F.air(f.ppm, f.fresh);
  if (f.job === 'drill') {
    const rock = f.ground === 'frost' && f.through ? F.rock.frostThrough : f.ground === 'channel' && f.through ? F.rock.channelThrough : F.rock[f.ground];
    return F.drill([rock, ...(f.not ?? []).map((t) => F.not[t])].join(', '));
  }
  return F.listen(f.eruptions.map((m) => F.eruption(clock(m))).join('; '));
}
