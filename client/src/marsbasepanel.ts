// Mars' part of the Base panel (moonui.ts BasePanel; marspanel.ts baseSection), once the city's survey is complete and
// its first cargo rocket is sent: what the base's stores hold, the crew's fuel home against what everyone needs, the
// crew. Its rockets are the Missions panel's and their landers' (marspanel.ts), its machines the dock's Rover's. The
// base's modules and crew are the Moon's (BasePanel, ModulePanel).
// Numbers only (docs/mars-colony.md; no hints).
import { MARS_BASE, copy, domeHomes, homeOxygen, oxygenParts, stockOf, type MyMarsBase } from '@globalcity/shared';
import { fmtDuration } from './moonui.ts';
import { inTanks } from './moonwork.ts';
import { bar, elc as el } from './dom.ts';

const B = copy.marsBase.panel;

const stat = (label: string, value: string, more?: HTMLElement): HTMLElement =>
  el('div', 'mr-stat', el('span', 'small muted', label), el('span', '', value), ...(more ? [more] : []));

/** What the base's stores hold, the crew's fuel home, the crew. */
export function baseBlock(base: MyMarsBase, now: number): HTMLElement {
  const life = base.life;
  const s = life?.stocks,
    c = life?.caps;
  const held = (k: 'water' | 'methane' | 'oxygen'): number => (s ? Math.floor(stockOf(s, k)) : 0);
  const H = copy.moonPanel.moonHud,
    flying = base.crew - domeHomes(base),
    back = homeOxygen(flying, MARS_BASE),
    { air, home: o2Home } = oxygenParts(s?.oxygen ?? 0, flying, MARS_BASE);
  const parts: HTMLElement[] = [
    el(
      'div',
      'mr-stats',
      stat(B.water, B.t(held('water'), c ? Math.round(stockOf(c, 'water')) : 0)),
      stat(B.methane, B.t(held('methane'), c ? Math.round(stockOf(c, 'methane')) : 0)),
      // (the crew's air, and what is held back for their flight home)
      ...(back
        ? [stat(H.air, B.t(Math.floor(air), c ? Math.max(0, Math.round(c.oxygen - back)) : 0)), stat(H.flightHome, B.t(Math.floor(o2Home), back))]
        : [stat(B.oxygen, B.t(held('oxygen'), c ? Math.round(stockOf(c, 'oxygen')) : 0))]),
      stat(B.cable, B.tiles(base.stock.cable ?? 0)),
      ...(life ? [stat(B.power, B.kw(Math.round(life.power.solar))), stat(B.used, B.kw(Math.round(life.power.load)))] : []),
      ...(s && c && stockOf(c, 'kwh') > 0
        ? [stat(copy.moonBuildings.modules.battery.name, B.stored(Math.round(stockOf(s, 'kwh')), Math.round(stockOf(c, 'kwh'))))]
        : []),
    ),
  ];
  // the crew's fuel home: everyone's but the domes' people (on Mars, on the way, a full lander more)
  const f = MARS_BASE.returnFuel!;
  const home = life ? Math.floor(inTanks(life, 'oxygen')) : 0;
  const fly = flying + base.crewComing + MARS_BASE.crewSeats;
  parts.push(
    el('h3', '', B.crewFuel),
    el(
      'div',
      'mr-stats',
      stat(B.methane, B.t(held('methane'), f.methane * fly), bar(held('methane') / (f.methane * fly))),
      stat(B.oxygen, B.t(home, f.oxygen * fly), bar(home / (f.oxygen * fly))),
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
        ...base.home.filter((q) => q.n > 0).map((q) => stat(C.homeIn, `${q.n} · ${fmtDuration(Math.max(0, q.at - now))}`)),
      ),
    );
  }
  return el('div', 'mb-base', ...parts);
}
