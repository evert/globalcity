// Mars' part of the Base panel (moonui.ts BasePanel; marspanel.ts baseSection), once the city's survey is complete and
// its first cargo rocket is sent: what the base's stores hold, the crew's fuel home against what everyone needs, the
// crew. Its rockets are the Missions panel's and their landers' (marspanel.ts), its machines the dock's Rover's. The
// base's modules and crew are the Moon's (BasePanel, ModulePanel).
// Numbers only (docs/mars-colony.md; no hints).
import { MARS_BASE, copy, stockOf, type MyMarsBase } from '@globalcity/shared';
import { fmtDuration } from './moonui.ts';

const B = copy.marsBase.panel;

function el(tag: string, cls = '', ...kids: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}
const bar = (share: number): HTMLElement => {
  const i = el('i', '');
  i.style.width = `${Math.max(0, Math.min(100, share * 100))}%`;
  return el('div', 'vp-bar', i);
};
const stat = (label: string, value: string, more?: HTMLElement): HTMLElement =>
  el('div', 'mr-stat', el('span', 'small muted', label), el('span', '', value), ...(more ? [more] : []));

/** What the base's stores hold, the crew's fuel home, the crew. */
export function baseBlock(base: MyMarsBase, now: number): HTMLElement {
  const life = base.life;
  const s = life?.stocks,
    c = life?.caps;
  const held = (k: 'water' | 'methane' | 'oxygen'): number => (s ? Math.floor(stockOf(s, k)) : 0);
  const parts: HTMLElement[] = [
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
  const fly = base.crew + base.crewComing + MARS_BASE.crewSeats;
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
        ...base.home.map((q) => stat(C.homeIn, `${q.n} · ${fmtDuration(Math.max(0, q.at - now))}`)),
      ),
    );
  }
  return el('div', 'mb-base', ...parts);
}
