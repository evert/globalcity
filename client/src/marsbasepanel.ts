// The Mars panel's base block (marspanel.ts), once the city's survey is complete and its first cargo rocket is sent:
// which machine the panel programs (the survey rover, or one of the base's robots and rovers), what the base holds and
// makes, the crew rocket's fuel against what a crew needs to fly home, and the cargo rockets: on their way, in orbit
// (where to land: picked on the map), landing. Numbers only (docs/mars-colony.md; no hints).
import {
  MARS_SUPPLY_IDS,
  RETURN_KG,
  copy,
  landWhy,
  groundAt,
  tileKey,
  type BaseGround,
  type Heights,
  type MarsBaseInfo,
  type MyMarsBase,
} from '@globalcity/shared';
import { fmtDuration } from './moonui.ts';

const B = copy.marsBase.panel;

function el(tag: string, cls = '', ...kids: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}
function button(cls: string, text: string, on: () => void, off = false): HTMLButtonElement {
  const b = el('button', cls, text) as HTMLButtonElement;
  b.type = 'button';
  b.disabled = off;
  b.onclick = on;
  return b;
}
const bar = (share: number): HTMLElement => {
  const i = el('i', '');
  i.style.width = `${Math.max(0, Math.min(100, share * 100))}%`;
  return el('div', 'vp-bar', i);
};
const stat = (label: string, value: string, more?: HTMLElement): HTMLElement =>
  el('div', 'mr-stat', el('span', 'small muted', label), el('span', '', value), ...(more ? [more] : []));
const kgOf = (v: number): number => Math.floor(v);

export interface BaseBlockHooks {
  /** the machine the panel programs ('': the survey rover) */
  subject: string;
  /** the first chip's name: the survey rover's, or the base's once it joined it (null: none) */
  survey: string | null;
  select(id: string): void;
  /** the cargo rocket being landed (its spot picked on the map), and the spot and whether it can land there */
  picking: string | null;
  spot: { x: number; y: number; why: string | null } | null;
  pick(id: string | null): void;
  land(id: string): void;
  now: number;
  /** what the crew's clicks on the map do (with crew there): set crate `crate` down, pack modules up, lay cable */
  tool: CrewTool;
  setTool(t: CrewTool): void;
  sendHome(): void;
}
export type CrewTool = { kind: 'place'; crate: number } | { kind: 'pack' } | { kind: 'cable' } | null;

/** The machines to pick from: the survey rover, then the base's, each with its battery. */
export function machineChips(base: MyMarsBase | null, h: BaseBlockHooks): HTMLElement | null {
  const machines = base?.machines.filter((m) => !m.lost) ?? [];
  if (!machines.length) return null;
  const chip = (id: string, name: string, more: string): HTMLButtonElement => {
    const b = button(`btn small mb-chip${h.subject === id ? ' on' : ''}`, '', () => h.select(id));
    b.append(el('span', '', name), ...(more ? [el('span', 'small muted', more)] : []));
    b.setAttribute('aria-pressed', String(h.subject === id));
    return b;
  };
  return el(
    'div',
    'mr-chips',
    ...(h.survey !== null ? [chip('', h.survey, '')] : []),
    ...machines.map((m) => chip(m.id, copy.marsBase.machine[m.kind](m.n), `${Math.round((m.P / m.cap) * 100)}%`)),
  );
}

/** What the base holds and makes, the crew rocket's fuel, the cargo rockets. */
export function baseBlock(base: MyMarsBase, h: BaseBlockHooks): HTMLElement {
  const s = base.stock,
    c = base.caps,
    r = base.rate;
  const kg = (v: number, cap: number, rate: number): HTMLElement => {
    const e = stat('', B.t(kgOf(v), cap));
    if (rate) e.append(el('span', 'small muted', B.perSol(rate)));
    return e;
  };
  const labelled = (label: string, e: HTMLElement): HTMLElement => {
    (e.firstChild as HTMLElement).textContent = label;
    return e;
  };
  const parts: HTMLElement[] = [
    el('h3', '', B.base),
    el(
      'div',
      'mr-stats',
      labelled(B.water, kg(s.h2o, c.h2o, r.h2o)),
      labelled(B.methane, kg(s.ch4, c.ch4, r.ch4)),
      labelled(B.oxygen, kg(s.o2, c.o2, r.o2)),
      stat(B.cable, B.tiles(s.cable)),
      stat(B.power, B.kw(Math.round(base.power.gen))),
      stat(B.used, B.kw(Math.round(base.power.use))),
      stat(copy.marsBase.items.battery, B.stored(Math.round(base.power.kwh), base.power.cap)),
    ),
  ];
  // the crew rocket's fuel: everyone's way home (on Mars, on the way, a full rocket more)
  const cr = base.crew;
  const fly = cr.here + cr.coming + 4;
  parts.push(
    el('h3', '', B.crewFuel),
    el(
      'div',
      'mr-stats',
      stat(B.methane, B.t(kgOf(s.ch4), RETURN_KG.ch4 * fly), bar(s.ch4 / (RETURN_KG.ch4 * fly))),
      stat(B.oxygen, B.t(kgOf(s.o2), RETURN_KG.o2 * fly), bar(s.o2 / (RETURN_KG.o2 * fly))),
    ),
  );
  if (cr.here || cr.coming || cr.home.length || cr.room) parts.push(...crewPart(base, h));
  if (base.cargo.length) {
    parts.push(el('h3', '', B.cargo));
    for (const k of base.cargo) {
      const head = el('div', 'mb-cargo-head', el('strong', '', k.crew ? copy.marsBase.crew.title : B.cargo));
      const row = el('div', 'mb-cargo', head);
      if (k.stage === 'flying') head.append(el('span', 'muted', B.flying(fmtDuration(Math.max(0, k.arriveAt - h.now)))));
      else if (k.stage === 'landing') head.append(el('span', 'muted', B.landing));
      else {
        head.append(el('span', 'muted', B.orbit));
        const picking = h.picking === k.id;
        if (!picking) row.append(button('btn small', B.pickLanding, () => h.pick(k.id)));
        else {
          const spot = h.spot;
          row.append(
            el('div', 'mr-spot muted', spot ? copy.marsRover.panel.tile(spot.x, spot.y) : B.pickLanding),
            ...(spot?.why ? [el('div', 'mr-spot bad', spot.why)] : []),
            el(
              'div',
              'mr-btns',
              button('btn small', copy.marsBase.panel.cancel, () => h.pick(null)),
              el('span', 'ry-spacer'),
              button('btn primary small', copy.marsRover.panel.send, () => h.land(k.id), !spot || !!spot.why),
            ),
          );
        }
      }
      const items = k.crew
        ? `${k.crew}`
        : Object.entries(k.manifest)
            .filter(([, n]) => n)
            .map(([id, n]) => `${n}× ${copy.marsBase.items[id as keyof typeof copy.marsBase.items]}`)
            .join(' · ');
      row.append(el('div', 'small muted', items));
      parts.push(row);
    }
  }
  return el('div', 'mb-base', ...parts);
}

const fmtDays = (d: number): string => (d >= 999 ? '999+' : d >= 10 ? String(Math.floor(d)) : d.toFixed(1));
/** The crew: how many, where, their room and supplies; their tools on the map; Send home. */
function crewPart(base: MyMarsBase, h: BaseBlockHooks): HTMLElement[] {
  const cr = base.crew,
    C = copy.marsBase.crew;
  const out: HTMLElement[] = [
    el('h3', '', C.title),
    el(
      'div',
      'mr-stats',
      stat(C.here, String(cr.here)),
      stat(C.room, String(cr.room)),
      ...(cr.coming ? [stat(C.coming, String(cr.coming))] : []),
      ...cr.home.map((q) => stat(C.homeIn, `${q.n} · ${fmtDuration(Math.max(0, q.at - h.now))}`)),
      stat(C.workers, String(cr.workers)),
      ...(cr.days !== null ? [stat(C.days, fmtDays(cr.days))] : []),
      ...MARS_SUPPLY_IDS.map((k) => {
        const e = stat(copy.marsBase.items[k], `${kgOf(cr.life[k])} kg`);
        if (cr.use[k]) e.append(el('span', 'small muted', B.perDay(-Math.round(cr.use[k] * 10) / 10)));
        return e;
      }),
    ),
  ];
  if (!cr.here) return out;
  const t = h.tool;
  const toolBtn = (label: string, on: boolean, next: CrewTool): HTMLButtonElement => {
    const b = button(`btn small mb-chip${on ? ' on' : ''}`, label, () => h.setTool(on ? null : next));
    b.setAttribute('aria-pressed', String(on));
    return b;
  };
  out.push(
    el(
      'div',
      'mr-chips',
      toolBtn(C.pack, t?.kind === 'pack', { kind: 'pack' }),
      toolBtn(C.cable, t?.kind === 'cable', { kind: 'cable' }),
      ...(t?.kind === 'place' ? [toolBtn(C.place, true, null)] : []),
    ),
    el(
      'div',
      'mr-btns',
      el('span', 'ry-spacer'),
      button('btn small', C.sendHome, () => h.sendHome(), !cr.landers),
    ),
  );
  return out;
}

/** My base's ground as this page knows it (its map news and the heights round it): where a cargo lander may land. */
export function baseGround(base: MyMarsBase, info: MarsBaseInfo | undefined, h: Heights, machines: readonly { x: number; y: number }[]): BaseGround {
  const pairs = (a: readonly number[]): Set<number> => {
    const s = new Set<number>();
    for (let i = 0; i < a.length; i += 2) s.add(tileKey(a[i], a[i + 1]));
    return s;
  };
  return {
    site: base.site,
    mods: info?.mods ?? [],
    crates: info?.crates ?? [],
    landers: info?.landers ?? [],
    cables: pairs(info?.cables ?? []),
    cleared: h.cleared ?? new Set(),
    machineAt: (x, y) => machines.some((m) => m.x === x && m.y === y),
    natural: (x, y) => groundAt(h, x, y),
  };
}
/** Why a cargo lander can't land with its top-left on (x, y), in the panel's words; null: it can. */
export function landText(g: BaseGround, x: number, y: number): string | null {
  const why = landWhy(g, x, y);
  return why ? copy.marsBase.cant.land[why] : null;
}
