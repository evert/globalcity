// The Mars panel's base block (marspanel.ts), once the city's survey is complete and its first cargo rocket is sent:
// which machine the panel programs (the survey rover, or one of the base's robots and rovers), what the base's stores
// hold, the crew's fuel home against what everyone needs, and the rockets: on their way, in orbit (where to land:
// picked on the map), landing. The base's modules and crew have the Moon's panels (moonui.ts BasePanel, ModulePanel).
// Numbers only (docs/mars-colony.md; no hints).
import { MARS_BASE, copy, stockOf, type MyMarsBase } from '@globalcity/shared';
import { cargoLabel, fmtDuration } from './moonui.ts';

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

export interface BaseBlockHooks {
  /** the machine the panel programs ('': the survey rover) */
  subject: string;
  /** the first chip's name: the survey rover's, or the base's once it joined it (null: none) */
  survey: string | null;
  select(id: string): void;
  /** the rocket being landed (its spot picked on the map), and the spot */
  picking: string | null;
  spot: { x: number; y: number } | null;
  pick(id: string | null): void;
  land(id: string): void;
  now: number;
}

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

/** What the base's stores hold, the crew's fuel home, the rockets. */
export function baseBlock(base: MyMarsBase, h: BaseBlockHooks): HTMLElement {
  const life = base.life;
  const s = life?.stocks,
    c = life?.caps;
  const held = (k: 'water' | 'methane' | 'oxygen'): number => (s ? Math.floor(stockOf(s, k)) : 0);
  const parts: HTMLElement[] = [
    el('h3', '', B.base),
    el(
      'div',
      'mr-stats',
      stat(B.water, B.t(held('water'), c ? Math.round(stockOf(c, 'water')) : 0)),
      stat(B.methane, B.t(held('methane'), c ? Math.round(stockOf(c, 'methane')) : 0)),
      stat(B.oxygen, B.t(held('oxygen'), c ? Math.round(stockOf(c, 'oxygen')) : 0)),
      stat(B.cable, B.tiles(base.stock.cable ?? 0)),
      ...(life ? [stat(B.power, B.kw(Math.round(life.power.solar))), stat(B.used, B.kw(Math.round(life.power.load)))] : []),
      ...(s && c && stockOf(c, 'kwh') > 0
        ? [stat(copy.moonBuildings.modules.battery.name, B.stored(Math.round(stockOf(s, 'kwh')), Math.round(stockOf(c, 'kwh'))))]
        : []),
    ),
  ];
  // the crew's fuel home: everyone's (on Mars, on the way, a full lander more)
  const f = MARS_BASE.returnFuel!;
  const fly = base.crew + base.crewComing + 4;
  parts.push(
    el('h3', '', B.crewFuel),
    el(
      'div',
      'mr-stats',
      stat(B.methane, B.t(held('methane'), f.methane * fly), bar(held('methane') / (f.methane * fly))),
      stat(B.oxygen, B.t(held('oxygen'), f.oxygen * fly), bar(held('oxygen') / (f.oxygen * fly))),
    ),
  );
  if (base.crew || base.crewComing || base.home.length) {
    const C = copy.marsBase.crew;
    parts.push(
      el('h3', '', C.title),
      el(
        'div',
        'mr-stats',
        stat(C.here, String(base.crew)),
        ...(base.crewComing ? [stat(C.coming, String(base.crewComing))] : []),
        ...base.home.map((q) => stat(C.homeIn, `${q.n} · ${fmtDuration(Math.max(0, q.at - h.now))}`)),
      ),
    );
  }
  if (base.cargo.length) {
    parts.push(el('h3', '', B.cargo));
    for (const k of base.cargo) {
      const head = el('div', 'mb-cargo-head', el('strong', '', k.crew ? copy.marsBase.crew.title : B.cargo));
      const row = el('div', 'mb-cargo', head);
      if (k.stage === 'flying') head.append(el('span', 'muted', B.flying(fmtDuration(Math.max(0, k.arriveAt - h.now)))));
      else if (k.stage === 'landing') head.append(el('span', 'muted', B.landing));
      else {
        head.append(el('span', 'muted', B.orbit));
        if (h.picking !== k.id) row.append(button('btn small', B.pickLanding, () => h.pick(k.id)));
        else {
          const spot = h.spot;
          row.append(
            el('div', 'mr-spot muted', spot ? copy.marsRover.panel.tile(spot.x, spot.y) : B.pickLanding),
            el(
              'div',
              'mr-btns',
              button('btn small', copy.marsBase.panel.cancel, () => h.pick(null)),
              el('span', 'ry-spacer'),
              button('btn primary small', copy.marsRover.panel.send, () => h.land(k.id), !spot),
            ),
          );
        }
      }
      const items = k.crew
        ? `${k.crew}`
        : Object.entries(k.manifest)
            .filter(([, n]) => n)
            .map(([id, n]) => `${n}× ${cargoLabel(id)}`)
            .join(' · ');
      row.append(el('div', 'small muted', items));
      parts.push(row);
    }
  }
  return el('div', 'mb-base', ...parts);
}
