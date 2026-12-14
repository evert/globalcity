// Moon bases (lunar.ts) in the game's own UI. On the Earth's page: the spaceport's Launch panel (pack the cargo, send
// the lander). On the Moon's page: a toolbar like the Earth's with what has landed, a "Go to base" button, and
// "Claim this plot" to pick the base's site before its first launch. The server (moonbases.ts) has the last word.
import {
  arrivesAt,
  awaitingSite,
  chunkKey,
  FLIGHT_MS,
  LAUNCH_COST,
  MISSION_SPEED,
  MODULES,
  moduleKw,
  MODULE_IDS,
  FC_KWH_PER_KG_H2,
  CHUNK,
  nextSunChange,
  tileToLonLat,
  RESOURCE_NAMES,
  LANDER_SEATS,
  BARE_CRASH_ODDS,
  HABITAT_ROOM,
  CREW_WATER_KG_DAY,
  CREW_O2_KG_DAY,
  CREW_FOOD_KG_DAY,
  CREW_KIT_DAYS,
  SOLAR_KW,
  ICE_KG_DAY,
  HE3_KG_DAY,
  fmtHe3,
  HYDRO_FEEDS,
  type SupplyId,
  type MyMoonBase,
  type LifeStocks,
  SUPPLIES,
  CHARGE_KWH_PER_TONNE,
  CABLE,
  SUPPLY_IDS,
  PAYLOAD_PER_LAUNCH,
  PHASE_NAMES,
  MISSIONS,
  FIRST_LANDING_SCIENCE,
  MISSION_KINDS,
  missionLock,
  hasTech,
  LAB_SCIENCE_PER_RESEARCHER,
  LAB_RESEARCHERS_MAX,
  flightStage,
  type FlightInfo,
  type MissionKind,
  checkManifest,
  checkFirstLander,
  manifestTonnes,
  missionFlight,
  moduleTool,
  moduleOfKind,
  TOOLS,
  type Manifest,
  type MissionInfo,
  type CargoId,
  type MoonLife,
  type MoonModuleInfo,
  type Resource,
  type ModuleId,
  type ToolId,
} from '@globalcity/shared';
import type { AppState } from './state.ts';
import type { Actions } from './actions.ts';
import type { Renderer } from './renderer.ts';
import type { Panels } from './panels.ts';
import type { ToolIcons } from './icons.ts';
import { worldLink } from './pageworld.ts';
import { sessionInterval, sessionSignal } from './session.ts';

/** "2 d 4 h", "3 h 12 min", "45 s" */
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    m = Math.floor((s % 3600) / 60);
  if (d > 0) return h ? `${d} d ${h} h` : `${d} d`;
  if (h > 0) return m ? `${h} h ${m} min` : `${h} h`;
  if (m > 0) return s % 60 ? `${m} min ${s % 60} s` : `${m} min`;
  return `${s} s`;
}

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v);
  }
  for (const c of children) e.append(c);
  return e;
}
const money = (n: number): string => `$${n.toLocaleString('en-US')}`;
const tonnes = (t: number): string => `${Number.isInteger(t) ? t : t.toFixed(1)} t`;
/** a module's picture, small */
const thumb = (id: ModuleId): HTMLImageElement => el('img', { class: 'mb-thumb', src: `/assets/buildings/moon_${id}.png`, alt: '' });

/** What a tonne of each supply is for: how long it keeps a lander's full crew. */
const SUPPLY_USE: Record<SupplyId, { icon: string; perDay: number }> = {
  water: { icon: '💧', perDay: CREW_WATER_KG_DAY },
  oxygen: { icon: '🫧', perDay: CREW_O2_KG_DAY },
  food: { icon: '🥫', perDay: CREW_FOOD_KG_DAY },
  charge: { icon: '🔋', perDay: 0 }, // (for the fuel cells, not the crew)
};
/** Power cable packs this many tiles at a time. */
const CABLE_STEP = 10;

/** The Earth's page: the spaceport's Launch panel. */
export class LaunchPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private readonly foot: HTMLElement;
  /** the cargo of the next lander */
  private pack: Manifest = {};
  private crew = 0;
  /** the mission picked (null: the next one to do) */
  private kind: MissionKind | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly panels: Panels,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.body = el('div', { class: 'mb-body' });
    this.foot = el('div', { class: 'mb-foot' });
    this.root = el('div', { id: 'launchPanel', class: 'panel card mb-panel hidden' }, close, el('h2', { text: '🚀 Spaceport' }), this.body, this.foot);
    this.panels.register(this.root);
    state.on('moon', () => this.render());
  }

  toggle(): void {
    if (this.panels.toggle(this.root)) {
      this.actions.askMoonBase();
      this.render();
      this.timer ??= sessionInterval(() => {
        if (this.root.classList.contains('hidden')) {
          clearInterval(this.timer!);
          this.timer = null;
        } else if (this.state.myMoonBase?.inFlight.length || this.state.myMoonBase?.homeward.length || this.myFlights().length) this.render();
      }, 1000);
    }
  }

  private now(): number {
    return Date.now() + this.state.serverOffset;
  }

  private render(): void {
    if (this.root.classList.contains('hidden')) return;
    const b = this.state.myMoonBase;
    const scroll = this.body.scrollTop;
    if (b === undefined) {
      this.body.replaceChildren(el('p', { class: 'muted', text: 'Asking mission control…' }));
      this.foot.replaceChildren();
      return;
    }
    const k = this.picked();
    this.body.replaceChildren(
      // (a satellite in orbit: its row below says so already)
      ...this.myFlights()
        .filter((f) => !(MISSIONS[f.kind].satellite && flightStage(f, this.now()) === 'there'))
        .map((f) => this.flightCard(f)),
      ...(b ? [...b.inFlight, ...b.homeward].map((m) => this.flight(m)) : []),
      this.missionList(k),
      ...(k !== 'lander' || !this.landerOpen()
        ? this.missionAbout(k)
        : [
            el('p', {
              class: 'mb-sub muted',
              text: `A lander carries ${tonnes(PAYLOAD_PER_LAUNCH)} of cargo and ${LANDER_SEATS} crew. It lands ${fmtDuration(FLIGHT_MS / MISSION_SPEED)} after liftoff. ${this.landerScience()}`,
            }),
            this.site(),
            ...this.cargo(),
          ]),
    );
    this.foot.replaceChildren(...(k === 'lander' && this.landerOpen() ? this.footer() : this.missionFooter(k)));
    this.body.scrollTop = scroll;
  }

  /** My flights under way, and my satellites at work. */
  private myFlights(): FlightInfo[] {
    const id = this.state.me?.id;
    return id ? this.state.flights.filter((f) => f.ownerId === id) : [];
  }
  /** My city can send landers to the Moon: the mission before them is done, and the world has the Moon base research
   *  (base or not). */
  private landerOpen(): boolean {
    const needs = MISSIONS.lander.needs;
    return (!needs || this.done(needs)) && !this.state.space?.research?.lander;
  }
  /** What a lander's touchdown adds to the world's research: more for my city's first (FIRST_LANDING_SCIENCE). */
  private landerScience(): string {
    const each = MISSIONS.lander.science;
    const n = (x: number): string => x.toLocaleString('en-US');
    return this.done('lander')
      ? `Each landing adds ${n(each)} science to the world’s research.`
      : `Your city’s first landing adds ${n(each + FIRST_LANDING_SCIENCE)} science to the world’s research, and each one after it ${n(each)}.`;
  }
  private done(k: MissionKind): boolean {
    return !!this.state.space?.done.includes(k);
  }
  /** The mission picked, or the next one to do: the first open one not done yet, else the landers. */
  private picked(): MissionKind {
    if (this.kind) return this.kind;
    const cant = this.state.space?.cant;
    return MISSION_KINDS.find((k) => k !== 'lander' && !this.done(k) && !MISSIONS[k].satellite && !(cant?.[k] ?? '').startsWith('First')) ?? 'lander';
  }

  /** What mission k's row says on its right: done, in orbit, under way, locked, or its price. */
  private status(k: MissionKind): { text: string; cls: string; why?: string } {
    const m = MISSIONS[k];
    const mine = this.myFlights().find((f) => f.kind === k);
    if (mine && flightStage(mine, this.now()) === 'there' && !m.crew) return { text: 'In orbit', cls: 'ok' };
    if (mine) return { text: 'Under way', cls: 'go' };
    if (k === 'lander') {
      const b = this.state.myMoonBase;
      if (b?.inFlight.length) return { text: 'Under way', cls: 'go' };
    } else if (this.done(k) && !m.satellite && !m.repeatable) return { text: '✓ Done', cls: 'ok' };
    const lock = missionLock(k, this.state.space ?? null);
    if (lock) return { text: lock.text, cls: 'locked', why: lock.why };
    return { text: money(m.price), cls: '' };
  }

  /** The missions, in the order they unlock. */
  private missionList(picked: MissionKind): HTMLElement {
    const list = el('div', { class: 'mb-missions', role: 'listbox', 'aria-label': 'Missions' });
    for (const k of MISSION_KINDS) {
      const m = MISSIONS[k];
      const st = this.status(k);
      const row = el(
        'button',
        {
          class: `mb-mission ${st.cls}${k === picked ? ' on' : ''}${m.needs && m.needs !== 'probe' ? ' later' : m.needs ? ' after' : ''}`,
          type: 'button',
          role: 'option',
          'aria-selected': String(k === picked),
        },
        el('span', { class: 'mb-emoji', text: m.emoji }),
        el('span', { class: 'mb-mname', text: m.name }),
        el('span', { class: 'mb-mstate', text: st.text }),
      );
      if (st.why) row.title = st.why;
      row.onclick = () => {
        this.kind = k;
        this.render();
      };
      list.append(row);
    }
    return list;
  }

  /** What mission k is: what it brings, where it goes, how long it takes, and the odds. */
  private missionAbout(k: MissionKind): HTMLElement[] {
    const m = MISSIONS[k];
    const fail = this.state.space?.failChance ?? 0;
    const facts = [m.where, `${fmtDuration(m.flightMs / MISSION_SPEED)} to get there`];
    if (m.stayMs !== null && m.homeMs) facts.push(`back ${fmtDuration((m.flightMs + m.stayMs + m.homeMs) / MISSION_SPEED)} after liftoff`);
    // its science for the world's research: the first time it makes it (a lander's, every time it lands; a repeatable
    // one's, every flight)
    const sci = m.science.toLocaleString('en-US');
    const science =
      m.science <= 0
        ? []
        : [
            el('p', {
              class: 'mb-science',
              text:
                k === 'lander'
                  ? `🔬 ${this.landerScience()}`
                  : m.repeatable
                    ? `🔬 +${sci} science for the world’s research, each flight`
                    : this.done(k)
                      ? `🔬 ${sci} science earned for the world’s research`
                      : `🔬 +${sci} science for the world’s research`,
            }),
          ];
    return [
      el('h3', { class: 'mb-mtitle', text: `${m.emoji} ${m.name}` }),
      el('p', { text: `${m.does}.` }),
      ...science,
      el('p', { class: 'muted small', text: facts.join(' · ') }),
      ...(k === 'lander'
        ? []
        : [
            el('p', {
              class: 'muted small',
              text: `About ${Math.round(fail * 100)}% of launches fail on the way up${m.crew ? ' (the crew gets away safely)' : ''}. Your crews get better with each launch that makes it.`,
            }),
          ]),
    ];
  }

  /** What stops mission k, and its Launch button. */
  private missionFooter(k: MissionKind): HTMLElement[] {
    const m = MISSIONS[k];
    const why = this.state.space ? this.state.space.cant[k] : 'Asking mission control…';
    const out: HTMLElement[] = [];
    const mine = this.myFlights().find((f) => f.kind === k);
    if (why && !(mine && m.satellite) && !(this.done(k) && !m.satellite && !m.repeatable)) out.push(el('p', { class: 'mb-why', text: `⚠ ${why}` }));
    const go = el('button', { class: 'btn primary mb-go', type: 'button' }, `🚀 Launch · ${money(m.price)}`);
    go.disabled = !!why;
    go.title = why ?? `${m.name}: ${fmtDuration(m.flightMs / MISSION_SPEED)} to get there`;
    // (launched: the panel gets out of the way, to watch it go)
    go.onclick = () => {
      if (k !== 'lander' && this.actions.launchMission(k)) this.panels.close(this.root);
    };
    out.push(el('div', { class: 'mb-row' }, go));
    return out;
  }

  /** One of my flights under way. */
  private flightCard(f: FlightInfo): HTMLElement {
    const now = this.now();
    const m = MISSIONS[f.kind];
    const stage = flightStage(f, now);
    let from = f.launchAt,
      to = f.arriveAt,
      head: string,
      line: string;
    if (stage === 'up') {
      head = f.kind === 'mars' ? 'on the way to Mars' : 'climbing to orbit';
      line = f.kind === 'mars' ? `reaches Mars in ${fmtDuration(f.arriveAt - now)}` : `in orbit in ${fmtDuration(f.arriveAt - now)}`;
    } else if (stage === 'there') {
      from = f.arriveAt;
      to = f.leaveAt ?? f.arriveAt;
      head = f.kind === 'probe' ? 'in orbit, beeping' : 'in orbit';
      line = f.kind === 'probe' ? `burns up in ${fmtDuration(to - now)}` : `leaves for home in ${fmtDuration(to - now)}`;
    } else {
      from = f.leaveAt ?? f.arriveAt;
      to = f.endAt ?? from;
      head = 'coming home';
      line = `splashdown in ${fmtDuration(to - now)}`;
    }
    const pct = Math.max(0, Math.min(100, ((now - from) / Math.max(1, to - from)) * 100));
    return el(
      'div',
      { class: `mb-flight${stage === 'home' ? ' home' : ''}` },
      el('div', { class: 'mb-flight-head' }, el('strong', { text: `${m.emoji} ${m.name}` }), el('span', { class: 'muted', text: line })),
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(2)}%` })),
      el('div', { class: 'muted small', text: `${head[0].toUpperCase()}${head.slice(1)}${m.crew ? ` · ${m.crew} crew aboard` : ''}` }),
    );
  }

  /** A lander on its way, there or home. */
  private flight(m: MissionInfo): HTMLElement {
    const now = this.now();
    const f = missionFlight(m, now);
    const pct = Math.max(0, Math.min(100, ((now - m.launchAt) / Math.max(1, m.landAt - m.launchAt)) * 100));
    const waiting = !m.home && awaitingSite(m, now);
    if (m.home)
      return el(
        'div',
        { class: 'mb-flight home' },
        el(
          'div',
          { class: 'mb-flight-head' },
          el('strong', { text: `${m.n ? `Lander ${m.n}` : 'Lander'} · ${PHASE_NAMES[f.phase]}` }),
          el('span', { class: 'muted', text: `splashdown in ${fmtDuration(m.landAt - now)}` }),
        ),
        el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(2)}%` })),
        el('div', {
          class: 'muted small',
          text: `${m.crew ? `${m.crew} crew aboard` : 'Empty'} · ${Math.round(f.km).toLocaleString('en-US')} km from the Earth · ${f.kmS.toFixed(2)} km/s`,
        }),
      );
    return el(
      'div',
      { class: 'mb-flight' },
      el(
        'div',
        { class: 'mb-flight-head' },
        el('strong', { text: `Lander ${m.n} · ${PHASE_NAMES[f.phase]}` }),
        el('span', {
          class: 'muted',
          text: waiting ? 'waiting' : m.cx === null ? `at the Moon in ${fmtDuration(arrivesAt(m) - now)}` : `lands in ${fmtDuration(m.landAt - now)}`,
        }),
      ),
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(2)}%` })),
      el('div', {
        class: 'muted small',
        text: waiting
          ? 'Orbiting the Moon. Pick a free plot on the Moon’s page to land on'
          : `${Math.round(f.km).toLocaleString('en-US')} km from the Earth · ${f.kmS.toFixed(2)} km/s${m.crew ? ` · ${m.crew} crew aboard` : ''}`,
      }),
    );
  }

  /** Where the lander goes. */
  private site(): HTMLElement {
    const b = this.state.myMoonBase;
    if (b && b.cx !== null && !(b.life?.padsFree ?? 0))
      return el('p', {
        class: 'mb-why',
        text: `⚠ No free landing pad at your base. This lander will land beside it, and ${Math.round(BARE_CRASH_ODDS * 4)} in 4 of those landings crash.`,
      });
    if (b && b.cx !== null)
      return el('p', {
        class: 'mb-site muted',
        text: `Lands on a free pad at your base (plot ${b.cx},${b.cy}): ${b.life?.padsFree ?? 0} free · ${b.crew} crew there`,
      });
    return el('p', {
      class: 'mb-site muted',
      text: 'Your first lander orbits the Moon until you pick a plot on the Moon’s page.',
    });
  }

  private hasControl(): boolean {
    const b = this.state.myMoonBase ?? null;
    return !!b && ((b.stock.control ?? 0) > 0 || !!b.life?.modules.some((x) => x.id === 'control'));
  }

  /** a − n + control */
  private stepper(n: number, what: string, can: { less: boolean; more: boolean }, set: (n: number) => void, step = 1): HTMLElement {
    const minus = el('button', { class: 'btn small', type: 'button', 'aria-label': `${what}: ${step} less` }, '−');
    const plus = el('button', { class: 'btn small', type: 'button', 'aria-label': `${what}: ${step} more` }, '+');
    minus.disabled = !can.less;
    plus.disabled = !can.more;
    minus.onclick = () => set(Math.max(0, n - step));
    plus.onclick = () => set(n + step);
    return el('span', { class: 'mb-step' }, minus, el('span', { class: `mb-n${n ? ' on' : ''}`, text: String(n) }), plus);
  }

  /** One row: a picture, a name with what it is under it, its weight, and its stepper. */
  private row(pic: HTMLElement, name: string, about: string, weight: string, ctl: HTMLElement, cls = ''): HTMLElement {
    return el(
      'div',
      { class: `mb-pack${cls}` },
      pic,
      el('span', { class: 'mb-what' }, el('span', { class: 'mb-name', text: name }), el('span', { class: 'mb-about', text: about })),
      el('span', { class: 'mb-t', text: weight }),
      ctl,
    );
  }

  /** The crew, supplies and modules to pack. */
  private cargo(): HTMLElement[] {
    const hasControl = this.hasControl();
    const left = PAYLOAD_PER_LAUNCH - manifestTonnes(this.pack);
    const fits = (t: number): boolean => t <= left + 1e-9;
    const out: HTMLElement[] = [];

    // (no ready-made loads: working out what a base needs is the game)
    const presets = el('div', { class: 'mb-presets' });
    if (this.crew || manifestTonnes(this.pack)) {
      const clear = el('button', { class: 'btn ghost', type: 'button' }, 'Clear');
      clear.onclick = () => ((this.pack = {}), (this.crew = 0), this.render());
      presets.append(clear);
    }

    // crew: seats, free of the payload
    const seats = el('span', { class: 'mb-seats' });
    for (let i = 0; i < LANDER_SEATS; i++) {
      const s = el('button', { class: `mb-seat${i < this.crew ? ' on' : ''}`, type: 'button', title: `${i + 1} crew`, 'aria-label': `${i + 1} crew` }, '🧑‍🚀');
      s.onclick = () => ((this.crew = this.crew === i + 1 ? i : i + 1), this.render());
      seats.append(s);
    }
    out.push(
      el('div', { class: 'mb-sect' }, el('h3', { text: 'Crew' }), el('span', { class: 'muted small', text: 'seats don’t count toward the payload' })),
      el(
        'div',
        { class: 'mb-crew' },
        seats,
        el('span', { class: 'muted', text: `${this.crew} of ${LANDER_SEATS}` }),
        this.stepper(this.crew, 'Crew', { less: this.crew > 0, more: this.crew < LANDER_SEATS }, (n) => ((this.crew = n), this.render())),
      ),
    );
    if (presets.childElementCount) out.splice(0, 0, presets);

    // supplies
    const crewFor = Math.max(1, this.crew || LANDER_SEATS);
    out.push(
      el(
        'div',
        { class: 'mb-sect' },
        el('h3', { text: 'Supplies' }),
        el('span', { class: 'muted small', text: `each crew member brings ${CREW_KIT_DAYS} days of supplies` }),
      ),
    );
    for (const id of SUPPLY_IDS) {
      const sup = SUPPLIES[id];
      const n = this.pack[id] ?? 0;
      const days = (sup.tonnes * 1000) / SUPPLY_USE[id].perDay / crewFor;
      out.push(
        this.row(
          el('span', { class: 'mb-icon', text: SUPPLY_USE[id].icon }),
          sup.name,
          id === 'charge'
            ? `${Math.round(CHARGE_KWH_PER_TONNE).toLocaleString('en-US')} kWh for the fuel cell plant`
            : `${crewFor} crew for ${Math.round(days)} days`,
          tonnes(sup.tonnes),
          this.stepper(n, sup.name, { less: n > 0, more: fits(sup.tonnes) }, (k) => this.setPack(id, k)),
        ),
      );
    }

    // power cable
    const cable = this.pack.cable ?? 0;
    out.push(
      this.row(
        (() => {
          const c = el('canvas', { class: 'mb-thumb mb-pl' });
          paintPowerLine(c, 32);
          return c;
        })(),
        CABLE.name,
        'Connects modules that don’t touch. Packed by the tile',
        `${Math.round(CABLE.tonnesPerTile * 1000)} kg`,
        this.stepper(
          cable,
          CABLE.name,
          { less: cable > 0, more: cable + CABLE_STEP <= CABLE.maxTiles && fits(CABLE.tonnesPerTile * CABLE_STEP) },
          (k) => this.setPack('cable', k),
          CABLE_STEP,
        ),
      ),
    );

    // modules
    out.push(el('div', { class: 'mb-sect' }, el('h3', { text: 'Modules' }), el('span', { class: 'muted small', text: 'you place them after landing' })));
    for (const id of MODULE_IDS) {
      const m = MODULES[id];
      // (one waiting on research is kept out of sight: the helium 3 mine)
      if (!m.packable || (m.tech && !hasTech(m.tech, this.state.science?.pool ?? 0))) continue;
      const n = this.pack[id] ?? 0;
      const about = [m.blurb, id === 'solar' ? `${SOLAR_KW} kW by day` : m.kw ? `${m.kw} kW${m.workers > 1 ? ' a worker' : ''}` : '', workersText(m.workers)]
        .filter(Boolean)
        .join(' · ');
      const ctl =
        m.unique && hasControl
          ? el('span', { class: 'mb-step muted', text: 'already there' })
          : this.stepper(n, m.name, { less: n > 0, more: !(m.unique && n >= 1) && fits(m.tonnes) }, (k) => this.setPack(id, k));
      const r = this.row(thumb(id), m.name, about, tonnes(m.tonnes), ctl, m.unique && hasControl ? ' sent' : '');
      r.title = `${m.name}: ${m.blurb}. ${m.w}×${m.h} tiles.`;
      out.push(r);
    }
    return out;
  }

  /** Why the crew can't come, if the client can tell (the server checks it all again). */
  private crewProblem(): string | null {
    const b = this.state.myMoonBase ?? null;
    if (!this.crew || b?.inFlight.length) return null;
    const habitats = (b?.life?.modules.filter((x) => x.id === 'habitat').length ?? 0) + (b?.stock.habitat ?? 0) + (this.pack.habitat ?? 0);
    const room = habitats * HABITAT_ROOM;
    if ((b?.crew ?? 0) + this.crew <= room) return null;
    return room === 0 ? 'The crew needs a habitat. Pack one' : `Your habitats have room for ${room}. Pack another for more crew`;
  }

  /** The payload, what stops the launch, and the Launch button. */
  private footer(): HTMLElement[] {
    const t = manifestTonnes(this.pack);
    const full = t >= PAYLOAD_PER_LAUNCH - 1e-9;
    const out: HTMLElement[] = [
      el(
        'div',
        { class: 'mb-load' },
        el('span', { text: 'Payload' }),
        el('span', { class: full ? 'warn' : '', text: `${tonnes(t)} / ${tonnes(PAYLOAD_PER_LAUNCH)}` }),
      ),
      el('div', { class: 'mb-bar big' }, el('div', { class: `mb-fill${full ? ' warn' : ''}`, style: `width:${((t / PAYLOAD_PER_LAUNCH) * 100).toFixed(1)}%` })),
    ];
    const why = this.state.cantLaunch;
    const bad =
      checkManifest(this.pack, this.crew, this.hasControl()) ?? (this.state.myMoonBase ? null : checkFirstLander(this.pack, this.crew)) ?? this.crewProblem();
    if (why) out.push(el('p', { class: 'mb-why', text: `⚠ ${why}` }));
    else if (bad) out.push(el('p', { class: 'mb-hint muted', text: bad }));
    const go = el('button', { class: 'btn primary mb-go', type: 'button' }, `🚀 Launch · ${money(LAUNCH_COST)}`);
    go.disabled = !!why || !!bad;
    go.title = why ?? bad ?? `The lander touches down ${fmtDuration(FLIGHT_MS / MISSION_SPEED)} after liftoff`;
    go.onclick = () => {
      if (this.actions.launch(this.pack, this.crew)) {
        this.pack = {};
        this.crew = 0;
        this.panels.close(this.root);
      }
    };
    out.push(el('div', { class: 'mb-row' }, go, worldLink(el('a', { class: 'btn', title: 'The Moon’s page' }, '🌙 Moon'), 'moon')));
    return out;
  }

  private setPack(id: CargoId, n: number): void {
    const next = { ...this.pack };
    if (n > 0) next[id] = n;
    else delete next[id];
    this.pack = next;
    this.render();
  }
}

/** The middle of my base: of its modules, or of its plot while it has none. */
export function baseCentre(b: MyMoonBase | null): { x: number; y: number } | null {
  if (!b || b.cx === null || b.cy === null) return null;
  const mods = b.life?.modules ?? [];
  if (!mods.length) return { x: (b.cx + 0.5) * CHUNK, y: (b.cy + 0.5) * CHUNK };
  let x0 = Infinity,
    y0 = Infinity,
    x1 = -Infinity,
    y1 = -Infinity;
  for (const m of mods) {
    x0 = Math.min(x0, m.x);
    y0 = Math.min(y0, m.y);
    x1 = Math.max(x1, m.x + MODULES[m.id].w);
    y1 = Math.max(y1, m.y + MODULES[m.id].h);
  }
  return { x: (x0 + x1) / 2, y: (y0 + y1) / 2 };
}

const kg = (n: number): string => (n >= 10_000 ? `${(n / 1000).toFixed(1)} t` : `${Math.round(n).toLocaleString('en-US')} kg`);
const kw = (n: number): string => `${Number.isInteger(n) ? n : n.toFixed(1)} kW`;
const STATE_TEXT: Record<MoonModuleInfo['state'], string> = {
  running: 'running',
  off: 'off',
  unstaffed: 'no workers',
  shed: 'off, not enough power',
  dark: 'no power, not connected',
};

/** "2 modules without power" */
const unpowered = (n: number): string => `${n} module${n === 1 ? '' : 's'} without power`;

/** How the base is doing, in a line: the panel's headline and the top bar button's badge. */
export function baseVerdict(
  life: MoonLife | null,
  stranded: { resource: Resource; until: number } | null,
  now: number,
): { text: string; level: 'ok' | 'warn' | 'bad' | 'idle' } {
  if (stranded)
    return {
      text: `🚨 Out of ${RESOURCE_NAMES[stranded.resource].toLowerCase()}. Stranded crew need a lander within ${fmtDuration(stranded.until - now)}`,
      level: 'bad',
    };
  if (!life) return { text: 'Not landed yet', level: 'idle' };
  if (life.crew === 0) return { text: 'On standby, no crew', level: 'idle' };
  const r = life.runsOut;
  if (!r) return { text: '✅ Nothing runs out in the next lunar day', level: 'ok' };
  const left = r.at - now;
  const seats = life.landers * LANDER_SEATS;
  const after = seats >= life.crew ? 'the crew will fly home' : `${life.crew - seats} crew won’t have a seat home`;
  return { text: `⚠ ${RESOURCE_NAMES[r.resource]} runs out in ${fmtDuration(left)}, and ${after}`, level: left < 48 * 3_600_000 ? 'bad' : 'warn' };
}

/** The Moon's page: my base's panel (its life: stocks, power, crew, the modules' switches). */
export class BasePanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly panels: Panels,
    private readonly goTo: (x: number, y: number) => void,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.body = el('div', { class: 'mb-body' });
    this.root = el('div', { id: 'basePanel', class: 'panel card mb-panel hidden' }, close, el('h2', { text: '🌙 Moon base' }), this.body);
    this.panels.register(this.root);
    state.on('moon', () => this.render());
  }

  private now(): number {
    return Date.now() + this.state.serverOffset;
  }

  toggle(): void {
    if (this.panels.toggle(this.root)) {
      this.actions.askMoonBase();
      this.render();
      // (the countdowns; the server sends the base again as its life goes on)
      this.timer ??= sessionInterval(() => {
        if (this.root.classList.contains('hidden')) {
          clearInterval(this.timer!);
          this.timer = null;
        } else this.render();
      }, 15_000);
    }
  }

  private render(): void {
    if (this.root.classList.contains('hidden')) return;
    const b = this.state.myMoonBase;
    const life = b?.life ?? null;
    if (!b || !life) {
      this.body.replaceChildren(el('p', { class: 'muted', text: b === undefined ? 'Asking mission control…' : 'Your base isn’t on the Moon yet.' }));
      return;
    }
    const now = this.now();
    const v = baseVerdict(life, b.stranded, now);
    const parts: HTMLElement[] = [el('p', { class: `mb-verdict ${v.level}`, text: v.text })];
    const sun = life.sunChange;
    parts.push(
      el('p', {
        class: 'muted',
        text: `${life.sunUp ? '☀ Lunar day' : '🌑 Lunar night'} · ${sun.sunUp ? 'sunrise' : 'sunset'} in ${fmtDuration(sun.at - now)}`,
      }),
    );
    if (b.lost > 0) parts.push(el('p', { class: 'muted', text: `🕯 In memory of the ${b.lost} crew lost here.` }));
    // (as the Earth's top bar says of buildings with no power: they don't work until a power line reaches them)
    const dark = life.modules.filter((m) => m.state === 'dark');
    if (dark.length) {
      const go = el('button', { class: 'btn small', type: 'button', title: 'Go to the first of them' }, 'Go there ›');
      go.onclick = () => this.goTo(dark[0].x, dark[0].y);
      parts.push(
        el(
          'div',
          { class: 'mb-dark' },
          el('p', {
            class: 'mb-why',
            text: `⚡ ${unpowered(dark.length)}. ${dark.length === 1 ? 'It doesn’t' : 'They don’t'} work until a power line links ${dark.length === 1 ? 'it' : 'them'} to a solar array or fuel cell plant.`,
          }),
          go,
        ),
      );
    }

    // the modules (their supplies and power: the corner box; a module's controls: click it on the map)
    parts.push(el('h3', { text: 'Modules' }));
    const mods = life.modules.filter((m) => m.id !== 'lander');
    if (mods.length === 0) parts.push(el('p', { class: 'muted', text: 'Nothing built yet. Place modules from the toolbar.' }));
    for (const m of mods) parts.push(this.moduleRow(m));
    parts.push(
      el('p', {
        class: 'muted small',
        text: 'When power runs short, modules shut down in this order: helium 3 mines, garage, dish, labs, ice mines, hydroponics, control centre, and the habitats last. A habitat without power houses no one.',
      }),
    );
    this.body.replaceChildren(...parts);
  }

  private moduleRow(m: MoonModuleInfo): HTMLElement {
    const def = MODULES[m.id];
    const name = el('button', { class: 'btn ghost mb-name', type: 'button', title: `${def.name}. ${def.blurb}. Click to go there.` }, def.name);
    name.onclick = () => this.goTo(m.x, m.y);
    const life = this.state.myMoonBase?.life;
    const draw = def.kw ? kw(moduleKw(m.id, Math.max(1, m.workers))) : '';
    // (solar arrays and pads need no power or crew: what they do instead)
    const what =
      m.id === 'solar'
        ? life?.sunUp
          ? 'making 10 kW'
          : 'lunar night'
        : def.kw || def.workers
          ? STATE_TEXT[m.state]
          : m.id === 'pad'
            ? 'holds one lander'
            : '';
    const switchable = def.kw > 0 && m.id !== 'habitat';
    const row = el(
      'div',
      { class: `mb-mod ${m.state}` },
      thumb(m.id),
      el(
        'div',
        {},
        name,
        el('div', {
          class: 'muted small',
          text: [
            what,
            draw,
            def.workers ? `${m.workers}/${def.workers} working` : '',
            m.id === 'lab' && m.workers && life ? labScience(m.workers, life.modules) : '',
          ]
            .filter(Boolean)
            .join(' · '),
        }),
      ),
    );
    if (switchable) {
      const on = el(
        'button',
        { class: `btn small${m.on ? ' primary' : ''}`, type: 'button', title: m.on ? 'Switch it off' : 'Switch it on' },
        m.on ? 'On' : 'Off',
      );
      on.onclick = () => this.actions.moonSwitch(m.x, m.y, { on: !m.on });
      const night = el('label', { class: 'mb-night', title: 'Keep it running at night' });
      const box = el('input', { type: 'checkbox' });
      box.checked = m.night;
      box.disabled = !m.on;
      box.onchange = () => this.actions.moonSwitch(m.x, m.y, { night: box.checked });
      night.append(box, ' at night');
      row.append(el('div', { class: 'mb-switch' }, on, night));
    } else row.append(el('div', { class: 'muted small', text: m.id === 'habitat' || m.id === 'fuelcell' ? 'always on' : '' }));
    return row;
  }
}

/** A lab's science with `w` researchers: "1,440 science an hour", and a word when the base's labs have more
 *  researchers than count (LAB_RESEARCHERS_MAX). */
function labScience(w: number, modules: readonly MoonModuleInfo[]): string {
  const all = modules.reduce((n, q) => n + (q.id === 'lab' ? q.workers : 0), 0);
  const text = `${(w * LAB_SCIENCE_PER_RESEARCHER).toLocaleString('en-US')} science an hour`;
  return all > LAB_RESEARCHERS_MAX ? `${text}, but only ${LAB_RESEARCHERS_MAX} researchers count at a base` : text;
}

const SUPPLY_ICON: Record<keyof LifeStocks, string> = { water: '💧', oxygen: '🫧', food: '🥫', hydrogen: '🔋', he3: '⚛' };

/** The Moon's page, for a base's mayor: the base at a glance, always showing. Crew, landers, pads and the sun in the
 *  top bar; the supplies, power and how it's going in a box in the corner (a click there opens the Base panel). */
export class MoonHud {
  readonly stats: HTMLElement[];
  readonly box: HTMLElement;
  private readonly crew = stat('🧑‍🚀', 'Crew, of the room in the habitats');
  private readonly landers = stat('🚀', 'Landers parked (seats home)');
  private readonly pads = stat('🛬', 'Landing pads free, of those built');
  private readonly sun = stat('☀', 'The lunar day');

  constructor(
    private readonly state: AppState,
    open: () => void,
  ) {
    this.stats = [this.crew.root, this.landers.root, this.pads.root, this.sun.root];
    this.box = el('div', { id: 'moonHud', class: 'panel mb-hud hidden', role: 'button', tabindex: '0', title: 'Your base: open its panel (H)' });
    this.box.onclick = open;
    state.on('moon', () => this.render());
    sessionInterval(() => this.render(), 15_000); // (the countdowns)
    this.render();
  }

  render(): void {
    const b = this.state.myMoonBase;
    const life = b?.life ?? null;
    for (const s of this.stats) s.classList.toggle('hidden', !life);
    this.box.classList.toggle('hidden', !life);
    if (!b || !life) return;
    const now = Date.now() + this.state.serverOffset;
    const seats = life.landers * LANDER_SEATS;
    const homeward = b.homeward.reduce((n, h) => n + h.crew, 0);
    const dark = life.modules.filter((m) => m.state === 'dark').length;
    this.crew.set(
      `${life.crew}/${life.room}${life.idle ? ` · ${life.idle} idle` : ''}`,
      `${life.crew} crew, room for ${life.room} in the habitats with power${life.idle ? `. ${life.idle} have no work, click a module to assign them` : ''}${homeward ? `. ${homeward} on the way home` : ''}`,
      life.crew === 0 || life.idle > 0 || life.crew > life.room ? 'warn' : '',
    );
    this.landers.set(
      String(life.landers),
      `${life.landers} lander${life.landers === 1 ? '' : 's'} parked, ${seats} seat${seats === 1 ? '' : 's'} home${seats < life.crew ? ` (${life.crew - seats} short)` : ''}. Click a lander to fly it home.`,
      seats < life.crew ? 'bad' : '',
    );
    this.pads.set(
      `${life.padsFree}/${life.pads}`,
      life.padsFree
        ? `${life.padsFree} free landing pad${life.padsFree === 1 ? '' : 's'} of ${life.pads}`
        : `No free landing pad. The next lander will land beside the base, and 1 in ${Math.round(1 / BARE_CRASH_ODDS)} of those crash`,
      life.padsFree ? '' : 'warn',
    );
    const left = fmtDuration(life.sunChange.at - now);
    this.sun.ico.textContent = life.sunUp ? '☀' : '🌑';
    this.sun.set(left, life.sunUp ? `Lunar day, sunset in ${left}` : `Lunar night, sunrise in ${left}`, '');

    const v = baseVerdict(life, b.stranded, now);
    const st = life.stocks,
      cap = life.caps,
      out = life.runsOut?.resource;
    const row = (k: keyof LifeStocks, name: string, text: string, warn: boolean): HTMLElement =>
      el(
        'div',
        { class: 'mb-hud-row', title: name },
        el('span', { class: 'mb-hud-ico', text: SUPPLY_ICON[k] }),
        el(
          'div',
          { class: 'mb-bar' },
          el('div', { class: `mb-fill${warn ? ' warn' : ''}`, style: `width:${cap[k] > 0 ? Math.min(100, (st[k] / cap[k]) * 100).toFixed(1) : 0}%` }),
        ),
        el('span', { class: 'mb-hud-val', text }),
      );
    const low = (k: keyof typeof cap): boolean => cap[k] > 0 && st[k] < cap[k] * 0.15;
    const p = life.power;
    const made = life.sunUp ? `☀ ${kw(p.solar)} made` : p.fuelCell > 0 ? `🔋 ${kw(p.fuelCell)} from fuel cells` : '🌑 no sun';
    this.box.replaceChildren(
      el('div', { class: `mb-hud-verdict ${v.level}`, text: v.text }),
      row('water', `Water: ${kg(st.water)} of ${kg(cap.water)}`, kg(st.water), out === 'water' || low('water')),
      row('oxygen', `Oxygen: ${kg(st.oxygen)} of ${kg(cap.oxygen)}`, kg(st.oxygen), out === 'oxygen' || low('oxygen')),
      row('food', `Food: ${kg(st.food)} of ${kg(cap.food)}`, kg(st.food), out === 'food' || low('food')),
      row('hydrogen', `Fuel cells: ${kwh(st.hydrogen)} of ${kwh(cap.hydrogen)}`, kwh(st.hydrogen), out === 'power' || (!life.sunUp && low('hydrogen'))),
      // (once the base mines it)
      ...(cap.he3 > 0 || st.he3 > 0
        ? [row('he3', `Helium 3: ${fmtHe3(st.he3)} of ${fmtHe3(cap.he3)}. The next lander home takes it all`, fmtHe3(st.he3), false)]
        : []),
      el('div', { class: 'mb-hud-power', text: `⚡ ${kw(p.load)} used · ${made}` }),
      ...(life.idle ? [el('div', { class: 'mb-hud-idle', text: `👷 ${life.idle} crew idle` })] : []),
      ...(dark ? [el('div', { class: 'mb-hud-idle', text: `⚡ ${unpowered(dark)}` })] : []),
      ...b.homeward.map((h) =>
        el('div', {
          class: 'mb-hud-home',
          title: `${PHASE_NAMES[missionFlight(h, now).phase]}: splashdown at sea in ${fmtDuration(h.landAt - now)}`,
          text: `🌊 ${h.crew ? `${h.crew} crew` : h.he3 ? 'Lander' : 'Empty lander'}${h.he3 ? ` with ${fmtHe3(h.he3)} of helium 3` : ''} home in ${fmtDuration(h.landAt - now)}`,
        }),
      ),
    );
  }
}

/** A top bar figure: an icon and a value, with a tooltip. */
function stat(ico: string, title: string): { root: HTMLElement; ico: HTMLElement; set: (v: string, title: string, cls: string) => void } {
  const i = el('span', { class: 'ico', text: ico });
  const val = el('span', { class: 'val' });
  const root = el('div', { class: 'stat mb-stat hidden', title }, i, val);
  return {
    root,
    ico: i,
    set: (v, t, cls) => {
      val.textContent = v;
      root.title = t;
      root.className = `stat mb-stat${cls ? ` ${cls}` : ''}`;
    },
  };
}
const kwh = (h2: number): string => `${Math.round(h2 * FC_KWH_PER_KG_H2).toLocaleString('en-US')} kWh`;

/** What a module of mine does, in its query on the Moon's page, kept up to date while it shows: its state and
 *  switches, and a lander's flight home. (A module of someone else's base: what it is.) */
export function moduleQuery(state: AppState, actions: Actions, kind: string, x: number, y: number): HTMLElement | null {
  const id = moduleOfKind(kind);
  if (!id) return null;
  const root = el('div', { class: 'mb-q' });
  let homeCrew = 0;
  const render = (): void => {
    const def = MODULES[id];
    const life = state.myMoonBase?.life;
    const m = life?.modules.find((q) => q.x === x && q.y === y);
    const rows: HTMLElement[] = [el('div', { class: 'qrow', text: def.blurb })];
    if (!life || !m) return root.replaceChildren(...rows);
    // what it's doing
    const uses = def.kw ? kw(moduleKw(id, Math.max(1, m.workers))) : '';
    if (id === 'solar')
      rows.push(el('div', { class: `qrow ${life.sunUp ? 'good' : 'bad'}`, text: life.sunUp ? `☀ Making ${kw(SOLAR_KW)}` : '🌑 Dark: lunar night' }));
    else if (def.kw || def.workers) {
      const good = m.state === 'running';
      rows.push(
        el('div', {
          class: `qrow ${good ? 'good' : m.state === 'off' ? '' : 'bad'}`,
          text: `${good ? '✅' : m.state === 'off' ? '⏸' : '⚠'} ${capital(STATE_TEXT[m.state])}${uses ? ` · ${uses}` : ''}`,
        }),
      );
    }
    if (id === 'habitat') rows.push(el('div', { class: 'qrow', text: `🧑‍🚀 ${life.crew} crew, room for ${life.room}` }));
    if (id === 'fuelcell') rows.push(el('div', { class: 'qrow', text: `🔋 ${kwh(life.stocks.hydrogen)} of ${kwh(life.caps.hydrogen)} stored` }));
    if (id === 'he3mine')
      rows.push(
        el('div', {
          class: 'qrow',
          text: `⚛ ${fmtHe3(life.stocks.he3)} of ${fmtHe3(life.caps.he3)} stored. The next lander home flies it to your city`,
        }),
      );
    // its workers: what they make, and a stepper (the crew with nothing to do can be put here)
    if (def.workers) {
      const w = m.workers;
      const make =
        id === 'icemine'
          ? `${ICE_KG_DAY * w} kg of water a day`
          : id === 'he3mine'
            ? `${fmtHe3(HE3_KG_DAY * w)} of helium 3 a day`
            : id === 'hydroponics'
              ? `food for ${HYDRO_FEEDS * w}`
              : id === 'lab'
                ? labScience(w, life.modules)
                : '';
      const minus = el('button', { class: 'btn small', type: 'button', 'aria-label': 'One worker fewer' }, '−');
      const plus = el('button', { class: 'btn small', type: 'button', 'aria-label': 'One worker more' }, '+');
      minus.disabled = w <= 0;
      plus.disabled = w >= def.workers || life.free <= 0;
      plus.title = life.free <= 0 ? 'Everyone already has work' : '';
      minus.onclick = () => actions.moonSwitch(m.x, m.y, { workers: w - 1 });
      plus.onclick = () => actions.moonSwitch(m.x, m.y, { workers: w + 1 });
      rows.push(
        el(
          'div',
          { class: 'qrow qactions mb-q-work' },
          el('span', { text: '👷' }),
          minus,
          el('span', { class: 'mb-n', text: String(w) }),
          plus,
          el('span', { class: 'muted', text: `of ${def.workers}${make && w ? ` · ${make}` : ''} · ${life.free} free` }),
        ),
      );
    }
    if (id === 'pad')
      rows.push(
        el('div', {
          class: 'qrow',
          text:
            m.lander === 'parked' ? '🚀 A lander stands on it' : m.lander === 'coming' ? '🚀 A lander is on its way to it' : 'Free. The next lander lands here',
        }),
      );
    // switches
    if (def.kw > 0 && id !== 'habitat' && id !== 'fuelcell') {
      const on = el(
        'button',
        { class: `btn small${m.on ? ' primary' : ''}`, type: 'button', title: m.on ? 'Switch it off' : 'Switch it on' },
        m.on ? '⏻ On' : '⏻ Off',
      );
      on.onclick = () => actions.moonSwitch(m.x, m.y, { on: !m.on });
      const night = el('label', { class: 'mb-night', title: 'Keep it running at night' });
      const box = el('input', { type: 'checkbox' });
      box.checked = m.night;
      box.disabled = !m.on;
      box.onchange = () => actions.moonSwitch(m.x, m.y, { night: box.checked });
      night.append(box, ' at night');
      rows.push(el('div', { class: 'qrow qactions mb-q-switch' }, on, night));
    }
    // a parked lander: its flight home
    if (m.lander === 'parked') {
      const most = Math.min(LANDER_SEATS, life.crew);
      homeCrew = Math.min(homeCrew, most);
      const minus = el('button', { class: 'btn small', type: 'button', 'aria-label': 'One crew member less' }, '−');
      const plus = el('button', { class: 'btn small', type: 'button', 'aria-label': 'One crew member more' }, '+');
      minus.disabled = homeCrew <= 0;
      plus.disabled = homeCrew >= most;
      minus.onclick = () => ((homeCrew -= 1), render());
      plus.onclick = () => ((homeCrew += 1), render());
      const go = el(
        'button',
        { class: 'btn primary', type: 'button', title: 'The lander flies to Earth and doesn’t come back. Its pad becomes free' },
        '🚀 Fly home',
      );
      go.onclick = () => actions.moonSendHome(homeCrew, { x: m.x, y: m.y });
      rows.push(
        el(
          'div',
          { class: 'qrow qactions mb-q-home' },
          go,
          el('span', { text: 'with' }),
          minus,
          el('span', { class: 'mb-n', text: String(homeCrew) }),
          plus,
          el('span', { text: 'crew' }),
        ),
      );
    }
    root.replaceChildren(...rows);
  };
  render();
  const off = state.on('moon', () => (root.isConnected ? render() : off()));
  return root;
}
/** The power line's icon (the Moon's toolbar, the launch panel): a pole with its crossarm, insulators and the wires
 *  sagging away either side, on the Moon's grey ground; 16 art pixels, drawn crisp at any size. */
const POWER_LINE_ART = [
  '................',
  '................',
  '..i....ii....i..',
  '.aaaaaaaaaaaaaa.',
  'w.....pPPp.....w',
  '.w....pPPp....w.',
  '..w...pPPp...w..',
  '...ww.pPPp.ww...',
  '.....wpPPpw.....',
  '......pPPp......',
  '......pPPp......',
  '......pPPp......',
  '......pPPp......',
  '......pPPp......',
  '.....ssssss.....',
  '................',
];
const POWER_LINE_INK: Record<string, string> = {
  i: '#e8ecf2', // insulators
  a: '#6b5236', // crossarm
  p: '#9a7a50', // pole, lit side
  P: '#5e4529', // pole, shade
  w: '#1d222c', // wires
  s: '#6f6f6f', // its shadow on the ground
};
export function paintPowerLine(c: HTMLCanvasElement, css: number): void {
  const px = Math.max(1, Math.floor((css * Math.min(4, Math.max(1, window.devicePixelRatio || 1))) / 16));
  c.width = c.height = 16 * px;
  const g = c.getContext('2d')!;
  g.fillStyle = '#8c8c8c'; // regolith
  g.fillRect(0, 0, c.width, c.height);
  POWER_LINE_ART.forEach((row, y) => {
    for (let x = 0; x < 16; x++) {
      const ink = POWER_LINE_INK[row[x]];
      if (!ink) continue;
      g.fillStyle = ink;
      g.fillRect(x * px, y * px, px, px);
    }
  });
}

/** How many can work in a module of a kind. */
const workersText = (n: number): string => (n === 0 ? '' : n === 1 ? '1 worker' : `1 to ${n} workers`);
const capital = (s: string): string => s.charAt(0).toUpperCase() + s.slice(1);

/** The Moon's page, for an Earth mayor: a toolbar with what has landed, and the top bar's base buttons. */
export class MoonToolbar {
  readonly root: HTMLElement;
  readonly goBtn: HTMLButtonElement;
  readonly landBtn: HTMLButtonElement;
  /** opens the base's panel; its colour says how the base is doing */
  readonly baseBtn: HTMLButtonElement;
  private readonly buttons = new Map<ToolId, HTMLButtonElement>();

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly renderer: Renderer,
    private readonly icons: ToolIcons,
  ) {
    this.root = el('div', { id: 'moonToolbar', class: 'hidden' });
    this.goBtn = el('button', { class: 'btn hidden', type: 'button', title: 'Fly to your Moon base (G)' }, 'Go to base');
    this.goBtn.onclick = () => this.goToBase();
    this.baseBtn = el('button', { class: 'btn hidden', type: 'button', title: 'Your base and its modules (H)' }, '🌙 Base');
    this.landBtn = el('button', { class: 'btn primary hidden', type: 'button', title: 'Land on the plot in the middle of the view' }, '🌙 Land here');
    this.landBtn.onclick = () => {
      const { cx, cy } = this.renderer.centerChunk();
      this.actions.landOnMoon(cx, cy);
    };
    for (const id of ['query', 'bulldozer', 'wire', ...MODULE_IDS.map(moduleTool)] as ToolId[]) {
      const icon = el('canvas', { class: 'icon' });
      if (id === 'wire') paintPowerLine(icon, 32);
      else this.icons.paint(icon, id, 32, { maxAspect: 1 });
      const mod = moduleOfKind(TOOLS[id].custom ?? '');
      const title = mod
        ? `${MODULES[mod].name}: ${MODULES[mod].blurb}`
        : id === 'wire'
          ? `${CABLE.name} (${TOOLS.wire.hotkey.toUpperCase()}). Connects modules that don’t touch. Drag to lay it`
          : TOOLS[id].name;
      const btn = el(
        'button',
        { class: 'tool', 'data-tool': id, 'aria-label': id === 'wire' ? CABLE.name : TOOLS[id].name, title },
        icon,
        el('span', { class: 'label', text: mod ? MODULES[mod].name : id === 'wire' ? CABLE.name : TOOLS[id].name }),
        el('span', { class: 'cost', text: id === 'bulldozer' ? 'returns to cargo' : '' }),
      );
      btn.onclick = () => this.state.setTool(id);
      this.buttons.set(id, btn);
      this.root.append(btn);
    }
    state.on('moon', () => this.refresh());
    state.on('tool', () => this.refresh());
    state.on('claims', () => this.refresh());
    renderer.on('camera', () => this.refreshLand());
    window.addEventListener(
      'keydown',
      (e) => {
        if (e.ctrlKey || e.metaKey || e.altKey || e.target instanceof HTMLInputElement) return;
        if (e.key.toLowerCase() === 'g') this.goToBase();
        else if (e.key.toLowerCase() === 'h' && !this.baseBtn.classList.contains('hidden')) this.baseBtn.click();
      },
      { signal: sessionSignal() },
    );
  }

  goToBase(): void {
    const at = baseCentre(this.state.myMoonBase ?? null);
    if (at) this.actions.flyToTile(at.x, at.y, Math.max(this.renderer.cam.zoom, 2));
  }

  refresh(): void {
    const b = this.state.myMoonBase;
    // the last of a module placed: back to looking (its tool would only show where it can't go)
    const sel = moduleOfKind(TOOLS[this.state.tool]?.custom ?? '');
    if ((sel && !(b?.stock[sel] ?? 0)) || (this.state.tool === 'wire' && !(b?.stock.cable ?? 0))) {
      this.state.setTool('query'); // (refreshes again)
      return;
    }
    const landed = !!b && b.cx !== null;
    this.root.classList.toggle('hidden', !landed);
    this.goBtn.classList.toggle('hidden', !landed);
    this.baseBtn.classList.toggle('hidden', !landed);
    const v = baseVerdict(b?.life ?? null, b?.stranded ?? null, Date.now() + this.state.serverOffset);
    this.baseBtn.className = `btn mb-base ${v.level}${landed ? '' : ' hidden'}`;
    this.baseBtn.title = `${v.text} (H)`;
    for (const [id, btn] of this.buttons) {
      btn.classList.toggle('selected', this.state.tool === id);
      const mod = moduleOfKind(TOOLS[id].custom ?? '');
      if (!mod && id !== 'wire') continue;
      const n = (mod ? b?.stock[mod] : b?.stock.cable) ?? 0;
      btn.classList.toggle('hidden', n <= 0);
      btn.querySelector('.cost')!.textContent = mod ? `${n} landed` : `${n} tiles left`;
    }
    this.refreshLand();
  }

  /** "Land here": while my first lander waits in lunar orbit, over a free plot; with the time of day there, since a
   *  base that lands in the dark, its tanks empty, has no power. */
  private refreshLand(): void {
    const { cx, cy } = this.renderer.centerChunk();
    const free = !this.state.claims.get(chunkKey(cx, cy));
    const show = this.state.moonLanderWaiting() && free && this.renderer.isTileMode();
    this.landBtn.classList.toggle('hidden', !show);
    if (!show || this.landAt === chunkKey(cx, cy)) return;
    this.landAt = chunkKey(cx, cy);
    const { lat, lon } = tileToLonLat((cx + 0.5) * CHUNK, (cy + 0.5) * CHUNK);
    const now = Date.now() + this.state.serverOffset;
    const next = nextSunChange(lat, lon, now);
    const left = fmtDuration(next.at - now);
    this.landBtn.textContent = next.sunUp ? `🌙 Land here · 🌑 night, sunrise in ${left}` : `🌙 Land here · ☀ day, sunset in ${left}`;
    this.landBtn.classList.toggle('mb-dark', next.sunUp);
    this.landBtn.title = next.sunUp ? 'Night on this plot. Solar arrays make nothing until sunrise.' : `Daylight here for another ${left}`;
  }
  /** the plot "Land here" was last worked out for */
  private landAt = '';
}
