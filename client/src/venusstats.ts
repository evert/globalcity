// The Venus stats (the dock's on Venus, where the Earth has the World stats): every city with landers there, how many it
// landed and how many of its requests are answered, which is all that everyone may know (ServerMsg 'venus'). Laid out as
// the Moon stats' bases (moonstats.ts).
import { copy, type VenusCityInfo, VENUS_LANDERS } from '@globalcity/shared';
import type { AppState } from './state.ts';
import type { Panels } from './panels.ts';
import { lbSwatch } from './statsui.ts';

const T = copy.venusMissions.stats;

function el(tag: string, cls: string, ...kids: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  e.append(...kids);
  return e;
}
const n = (v: number): string => v.toLocaleString('en-US');

/** The most answered first, then the most landed, then by name. */
export const venusRanking = (cities: readonly VenusCityInfo[]): VenusCityInfo[] =>
  [...cities].sort((a, b) => b.answered - a.answered || b.landed - a.landed || a.cityName.localeCompare(b.cityName));

export class VenusStats {
  readonly root: HTMLElement;
  private readonly body = el('div', 'ws-body');

  constructor(
    private readonly state: AppState,
    private readonly panels: Panels,
  ) {
    const close = el('button', 'btn ghost round close', '×');
    close.title = copy.moonStats.moonStats.close;
    close.onclick = () => this.panels.close(this.root);
    this.root = el('div', 'panel card hidden', close, el('div', 'lb-title', el('h2', '', copy.topbar.topBar.venusStats)), el('div', 'ws-view', this.body));
    this.root.id = 'venusStats';
    this.panels.register(this.root);
    state.on('venus', () => this.render());
  }

  toggle(): void {
    if (this.panels.toggle(this.root)) this.render();
  }

  private render(): void {
    if (!this.panels.isOpen(this.root)) return;
    const { venusCities: all, me } = this.state;
    this.body.replaceChildren(
      all.length
        ? el(
            'div',
            'lb-view venus-cities',
            el('div', 'lb-head', el('span', 'sw'), el('span', 'name', T.city), el('span', 'landed', T.landers), el('span', 'answered', T.requests)),
            el('div', 'lb-rows', ...venusRanking(all).map((c) => this.row(c, c.ownerId === me?.id))),
          )
        : el('div', 'lb-empty muted', T.none),
    );
  }
  private row(c: VenusCityInfo, mine: boolean): HTMLElement {
    const name = el(
      'span',
      'name',
      el('span', 'city', c.cityName || copy.moonStats.row.sCity(c.mayor)),
      el('span', 'mayor muted', mine ? copy.moonStats.row.you(c.mayor) : c.mayor),
    );
    name.style.color = c.color;
    const of = VENUS_LANDERS.length;
    return el(
      'div',
      `lb-row${mine ? ' me' : ''}`,
      lbSwatch(c.color),
      name,
      el('span', 'landed', n(c.landed)),
      el('span', `answered${c.answered >= of ? ' all' : ''}`, `${c.answered}/${of}`),
    );
  }
}
