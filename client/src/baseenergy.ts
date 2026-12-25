// The Energy panel on the Moon and Mars: a base's power as the Earth's Energy panel shows a city's (ui.ts
// energyDetails): what's in use of what there is, what makes it, what it's stored as, what draws it, and its separate
// power grids when it has more than one. Opened from the ⚡ line in the base's box (moonui.ts MoonHud), or Shift+E.
// A row of modules, or a grid's, clicked: the map flies there (a kind's modules one after another), the panel open.
// Everything from the base as its mayor hears it (MyMoonBase.life).
import {
  copy,
  defOf,
  FC_KWH_PER_KG_H2,
  FC_OUT_KW,
  MARS_BASE,
  moduleKw,
  SOLAR_KW,
  stockOf,
  type BaseWorld,
  type GridKw,
  type ModuleId,
  type MoonLife,
  type MoonModuleInfo,
} from '@globalcity/shared';
import type { AppState } from './state.ts';
import type { Panels } from './panels.ts';
import { fmtDuration } from './moonui.ts';
import { arraysMake } from './moonwork.ts';

const T = copy.baseEnergy;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, attrs: Record<string, string> = {}, ...children: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (k === 'class') e.className = v;
    else if (k === 'text') e.textContent = v;
    else e.setAttribute(k, v);
  }
  e.append(...children);
  return e;
}
const kw = (n: number): string => `${+n.toFixed(1)} kW`;
const whole = (n: number): string => Math.round(n).toLocaleString('en-US');
const pct = (part: number, all: number): string => (all > 0 ? `${Math.round((part / all) * 100)}%` : '–');
const num = (text: string, title = ''): HTMLElement => el('td', { class: 'num', text, ...(title ? { title } : {}) });
const tag = (text: string, cls = ''): HTMLElement => el('span', { class: `en-tag${cls ? ` ${cls}` : ''}`, text });

/** What a base has to use now, kW, as Earth's capacity (its box's ⚡ line, moonui.ts MoonHud, and this panel): the
 *  sun's now, and the fuel cells' and the batteries' full output while they have hydrogen or a charge. */
export function baseSupply(life: Pick<MoonLife, 'power' | 'modules' | 'stocks'>, world: BaseWorld | null): number {
  const p = life.power;
  const bats =
    world?.battery.kw && stockOf(life.stocks, 'kwh') > 0 ? life.modules.filter((m) => m.id === 'battery' && m.state !== 'dark').length * world.battery.kw : 0;
  const cells =
    life.stocks.hydrogen > 0 ? life.modules.filter((m) => m.id === 'fuelcell' && m.state === 'running' && m.mode !== 'hydrogen').length * FC_OUT_KW : 0;
  return p.solar + Math.max(cells, p.fuelCell) + Math.max(bats, p.battery ?? 0);
}

/** A module's middle, tiles. */
const middle = (m: MoonModuleInfo, world: BaseWorld | null): { x: number; y: number } => {
  const d = defOf(m.id, world ?? undefined);
  return { x: m.x + d.w / 2, y: m.y + d.h / 2 };
};
/** Where a click on a row of `list` flies to: its `turn`th module's middle, or (`all`) the middle of them all. */
export function rowSpot(list: readonly MoonModuleInfo[], world: BaseWorld | null, turn: number, all: boolean): { x: number; y: number } | null {
  if (!list.length) return null;
  if (!all) return middle(list[turn % list.length], world);
  const at = list.map((m) => middle(m, world));
  const xs = at.map((p) => p.x),
    ys = at.map((p) => p.y);
  return { x: (Math.min(...xs) + Math.max(...xs)) / 2, y: (Math.min(...ys) + Math.max(...ys)) / 2 };
}
/** A row clicked: fly to its modules (`key`: the row, its clicks counted; `all`: their middle, not one by one). */
type Go = (key: string, list: readonly MoonModuleInfo[], all?: boolean) => void;

export class BaseEnergy {
  readonly root: HTMLElement;
  private readonly title = el('h2', { text: copy.common.ui.energy });
  private readonly close = el('button', { class: 'btn ghost round close', title: T.close }, '×');
  /** each row's clicks so far (its modules flown to in turn) */
  private readonly turns = new Map<string, number>();

  constructor(
    private readonly state: AppState,
    private readonly panels: Panels,
    /** fly the map to tile (x, y), to `aside` screen px right of the middle */
    private readonly fly: (x: number, y: number, aside: number) => void = () => {},
  ) {
    this.close.onclick = () => this.panels.close(this.root);
    this.root = el('div', { id: 'baseEnergyPanel', class: 'panel card hidden' }, this.close, this.title);
    this.panels.register(this.root);
    for (const ev of ['moon', 'mars', 'world'] as const) state.on(ev, () => this.render());
    setInterval(() => this.render(), 15_000); // (the countdowns)
  }

  /** Open it (on a world with my base, once it has life), or close it. */
  toggle(): void {
    if (this.panels.isOpen(this.root)) return void this.panels.close(this.root);
    if (!this.state.baseHere?.life) return;
    this.panels.open(this.root);
    this.render();
  }

  private render(): void {
    if (!this.panels.isOpen(this.root)) return;
    const life = this.state.baseHere?.life;
    // (left the world, or the base is gone)
    if (!life) return void this.panels.close(this.root);
    const world = this.state.here.world === 'mars' ? MARS_BASE : null;
    const now = Date.now() + this.state.serverOffset;
    const go: Go = (key, list, all = false) => {
      const n = this.turns.get(key) ?? 0;
      this.turns.set(key, n + 1);
      const at = rowSpot(list, world, n, all);
      if (at) this.fly(at.x, at.y, this.aside());
    };
    this.root.replaceChildren(this.close, this.title, ...details(life, world, now, go));
  }
  /** Where beside the panel what a row flies to is seen (screen px right of the middle): the middle of the wider side
   *  of the screen it leaves free; 0 with no room beside it. */
  private aside(): number {
    const r = this.root.getBoundingClientRect(),
      w = window.innerWidth;
    const left = r.left,
      right = w - r.right;
    if (Math.max(left, right) < 160) return 0;
    return (left > right ? left / 2 : r.right + right / 2) - w / 2;
  }
}
/** Row `tr` flies to `list` when clicked (none: left as it is). */
function goes(tr: HTMLElement, go: Go, key: string, list: readonly MoonModuleInfo[], all = false): HTMLElement {
  if (!list.length) return tr;
  tr.classList.add('en-go');
  tr.onclick = () => go(key, list, all);
  return tr;
}

/** The panel's content for a base's life. */
function details(life: MoonLife, world: BaseWorld | null, now: number, go: Go): HTMLElement[] {
  const p = life.power;
  const W = world ?? undefined;
  const mods = life.modules;
  const of = (id: ModuleId) => mods.filter((m) => m.id === id);
  const standby = life.crew <= 0 && !world;

  // ---- in use, of what there is
  const all = baseSupply(life, world);
  const use = all > 0 ? Math.min(1, p.load / all) : 0;
  const short = p.load > all + 0.05 || mods.some((m) => m.state === 'shed');
  const shortKw = mods.filter((m) => m.state === 'shed').reduce((t, m) => t + moduleKw(m.id, Math.max(1, m.workers), W), 0);
  const makers = of('solar').length + of('fuelcell').length + of('battery').length;
  const meter = el(
    'div',
    { class: 'en-use' },
    el('div', { class: 'en-use-text' }, el('strong', { text: kw(p.load) }), T.inUse(kw(all))),
    el(
      'div',
      { class: 'meter en-meter', role: 'img', 'aria-label': T.percentInUse(Math.round(use * 100)) },
      el('span', { class: `fill ${short ? 'bad' : ''}`, style: `width:${Math.round(use * 100)}%` }),
    ),
    el('p', {
      class: short ? 'bad' : 'muted',
      text: standby ? T.standby : short ? T.short(kw(Math.max(shortKw, p.load - all))) : makers ? T.spare(kw(Math.max(0, all - p.load))) : T.nothingMakesPower,
    }),
  );

  // ---- what makes it
  const made = p.solar + p.fuelCell + (p.battery ?? 0);
  const sources: HTMLElement[] = [];
  const arrays = of('solar');
  if (arrays.length) {
    const dust = arraysMake(arrays).lost;
    const sun = p.sun ?? (life.sunUp ? 1 : 0);
    sources.push(
      goes(
        el(
          'tr',
          {},
          el('td', {}, `${T.solar} `, ...(dust ? [tag(T.dust(dust), 'bad')] : [])),
          num(String(arrays.length)),
          num(kw(p.solar), T.sunNow(Math.round(sun * 100))),
          num(kw(arrays.length * SOLAR_KW)),
          num(pct(p.solar, made)),
        ),
        go,
        'solar',
        arrays,
      ),
    );
  }
  const cells = of('fuelcell');
  if (cells.length)
    sources.push(
      goes(
        el(
          'tr',
          {},
          el('td', { text: T.fuelCells }),
          num(String(cells.length)),
          num(kw(p.fuelCell)),
          num(kw(cells.length * FC_OUT_KW)),
          num(pct(p.fuelCell, made)),
        ),
        go,
        'fuelcell',
        cells,
      ),
    );
  const bats = of('battery');
  if (bats.length && world)
    sources.push(
      goes(
        el(
          'tr',
          {},
          el('td', { text: T.batteries }),
          num(String(bats.length)),
          num(kw(p.battery ?? 0)),
          num(kw(bats.length * world.battery.kw)),
          num(pct(p.battery ?? 0, made)),
        ),
        go,
        'battery',
        bats,
      ),
    );
  const sourceTable = sources.length ? table([T.source, T.count, T.output, T.max, T.share], sources) : null;

  // ---- what it's stored as: the batteries' charge (Mars), the hydrogen (the Moon)
  const stores: HTMLElement[] = [];
  const toSun = life.sunChange.at - now;
  const lasts = (hours: number): HTMLElement =>
    el('span', { class: !life.sunUp && hours * 3_600_000 < toSun ? 'bad' : '', text: T.lasts(fmtDuration(hours * 3_600_000)) });
  if (bats.length && world) {
    const kwh = stockOf(life.stocks, 'kwh'),
      cap = stockOf(life.caps, 'kwh');
    const out = p.battery ?? 0,
      into = p.charge ?? 0;
    const rate: (HTMLElement | string)[] =
      out > 0.05
        ? [T.giving(kw(out)), ' · ', lasts(kwh / out)]
        : into > 0.05
          ? [T.charging(kw(into)), ' · ', T.fullIn(fmtDuration(((cap - kwh) / into) * 3_600_000))]
          : [];
    stores.push(store(T.batteries, kwh / Math.max(1, cap), T.batteryCharge(whole(kwh), whole(cap)), rate, kwh < cap * 0.15));
  }
  if (cells.length) {
    const h2 = life.stocks.hydrogen,
      cap = life.caps.hydrogen;
    const rate: (HTMLElement | string)[] =
      p.fuelCell > 0.05
        ? [T.giving(kw(p.fuelCell)), ' · ', lasts((h2 * FC_KWH_PER_KG_H2) / p.fuelCell)]
        : p.split > 0.05
          ? [T.charging(kw(p.split)), ...(life.rates.hydrogen > 1e-3 ? [' · ', T.fullIn(fmtDuration(((cap - h2) / life.rates.hydrogen) * 3_600_000))] : [])]
          : [];
    stores.push(
      store(copy.moonModules.tankNames.hydrogen.name, h2 / Math.max(1, cap), T.hydrogen(whole(h2), whole(h2 * FC_KWH_PER_KG_H2)), rate, h2 < cap * 0.15),
    );
  }

  // ---- what uses it: the modules that draw power, by kind (those shut down or with no power tagged), and the rest
  const kinds = new Map<ModuleId, MoonModuleInfo[]>();
  for (const m of mods) if (defOf(m.id, W).kw > 0) kinds.set(m.id, [...(kinds.get(m.id) ?? []), m]);
  const users: HTMLElement[] = [];
  for (const [id, list] of kinds) {
    const running = list.filter((m) => m.state === 'running');
    if (running.length) {
      const draw = running.reduce((t, m) => t + moduleKw(id, Math.max(1, m.workers), W), 0);
      users.push(
        goes(el('tr', {}, el('td', { text: defOf(id, W).name }), num(String(running.length)), num(kw(draw)), num(pct(draw, made))), go, `use:${id}`, running),
      );
    }
    for (const state of ['shed', 'dark'] as const) {
      const these = list.filter((m) => m.state === state),
        n = these.length;
      if (n)
        users.push(
          goes(
            el(
              'tr',
              {},
              el('td', {}, `${defOf(id, W).name} `, tag(state === 'shed' ? copy.moonModules.troubleWords.shed : copy.moonModules.troubleWords.dark, 'bad')),
              num(String(n)),
              num('–'),
              num('–'),
            ),
            go,
            `${state}:${id}`,
            these,
          ),
        );
    }
  }
  const extra = (name: string, v: number, cls = ''): void => {
    if (v > 0.05) users.push(el('tr', cls ? { class: cls } : {}, el('td', { text: name }), num('–'), num(kw(v)), num(pct(v, made))));
  };
  extra(T.splitting, p.split);
  extra(T.chargingBatteries, p.charge ?? 0);
  extra(T.unused, p.waste, 'muted');
  if (users.length) users.push(el('tr', { class: 'total' }, el('td', { text: T.total }), num(''), num(kw(made)), num('')));
  const userTable = users.length ? table([T.module, T.count, T.draw, T.share], users) : null;

  // ---- separate power grids: each one's made and used, when there are more than one
  const grids = p.grids ?? [];
  const gridTable = grids.length > 1 ? gridsTable(grids, mods, W, go) : null;

  // ---- facts
  const facts: [string, string][] = [
    [T.sun, life.sunUp ? T.sunUp(world ? Math.round((p.sun ?? 1) * 100) : null, fmtDuration(toSun)) : T.sunDown(fmtDuration(toSun))],
  ];
  const list = el('dl', { class: 'en-facts' }, ...facts.flatMap(([k, v]) => [el('dt', { text: k }), el('dd', { text: v })]));

  return [
    meter,
    ...(sourceTable ? [sourceTable] : []),
    ...(stores.length ? [el('h3', { text: T.stored }), ...stores] : []),
    ...(userTable ? [el('h3', { text: T.use }), userTable] : []),
    ...(gridTable ? [el('h3', { text: T.grids }), gridTable] : []),
    list,
  ];
}

function table(head: string[], rows: HTMLElement[]): HTMLElement {
  return el('table', { class: 'budget-table en-table' }, el('tr', {}, ...head.map((h) => el('th', { text: h }))), ...rows);
}

/** A store of power: its name, how full (a bar), what's in it, and how it's going. */
function store(name: string, full: number, text: string, rate: (HTMLElement | string)[], low: boolean): HTMLElement {
  return el(
    'div',
    { class: 'be-store' },
    el('div', { class: 'be-store-head' }, el('span', { text: name }), el('span', { class: 'be-store-val', text })),
    el('div', { class: 'meter en-meter' }, el('span', { class: `fill${low ? ' bad' : ''}`, style: `width:${Math.round(Math.min(1, full) * 100)}%` })),
    ...(rate.length ? [el('div', { class: 'muted be-store-rate' }, ...rate)] : []),
  );
}

/** The grids, numbered as the server sends them (the first, the one with most on it, is usually the base's own). */
function gridsTable(grids: readonly GridKw[], mods: readonly MoonModuleInfo[], W: BaseWorld | undefined, go: Go): HTMLElement {
  const rows = grids.map((g, k) => {
    const on = mods.filter((m) => m.grid === k);
    const makes = g.solar + g.fuelCell + g.battery;
    const names = [...new Set(on.map((m) => defOf(m.id, W).name))];
    const row = el(
      'tr',
      {},
      el('td', {}, `${k + 1} `, ...(g.lit ? [] : [tag(T.noPower, 'bad')])),
      num(String(on.length), names.join(', ')),
      num(kw(makes)),
      num(kw(g.load + g.split + g.charge)),
    );
    return goes(row, go, `grid:${k}`, on, true);
  });
  return table([T.grid, T.modules, T.made, T.used], rows);
}
