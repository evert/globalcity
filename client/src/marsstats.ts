// The Mars stats (the dock's on Mars, as the Venus stats on Venus): every city with a rover on Mars or on its way, its
// newest rover's stage, the Mars goals the city has done and the base sites it drilled (ServerMsg 'marsStats', asked
// for afresh while it shows; the server sorts them). Laid out as the Venus stats (venusstats.ts).
import { copy, type MarsBaseInfo, type MarsCityInfo } from '@globalcity/shared';
import type { AppState } from './state.ts';
import type { Panels } from './panels.ts';
import { lbSwatch, visitButton } from './statsui.ts';

const T = copy.marsRover.stats;
/** Asked for again this often while it shows (the server answers a socket at most every 2 s). */
const ASK_MS = 15_000;

function el(tag: string, cls: string, ...kids: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls;
  e.append(...kids);
  return e;
}
const n = (v: number): string => v.toLocaleString('en-US');

export class MarsStats {
  readonly root: HTMLElement;
  private readonly body = el('div', 'ws-body');
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly state: AppState,
    private readonly panels: Panels,
    /** ask the server for every city's rover as it is now */
    private readonly ask: () => void,
    /** fly Mars' map to a base */
    private readonly visit: (b: MarsBaseInfo) => void,
  ) {
    const close = el('button', 'btn ghost round close', '×');
    close.title = copy.moonStats.moonStats.close;
    close.onclick = () => this.panels.close(this.root);
    this.root = el('div', 'panel card hidden', close, el('div', 'lb-title', el('h2', '', copy.topbar.topBar.marsStats)), el('div', 'ws-view', this.body));
    this.root.id = 'marsStats';
    this.panels.register(this.root, {
      onClose: () => {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
      },
    });
    state.on('marsStats', () => this.render());
  }

  toggle(): void {
    if (!this.panels.toggle(this.root)) return;
    this.ask();
    this.render();
    this.timer ??= setInterval(() => this.ask(), ASK_MS);
  }

  private render(): void {
    if (!this.panels.isOpen(this.root)) return;
    const { marsCities: all, me } = this.state;
    this.body.replaceChildren(
      all.length
        ? el(
            'div',
            'lb-view mars-cities',
            el(
              'div',
              'lb-head',
              el('span', 'sw'),
              el('span', 'name', T.city),
              el('span', 'rover', T.rover),
              el('span', 'goals', T.goals),
              el('span', 'sites', T.sites),
              el('span', 'base', T.base),
              el('span', 'visit'),
            ),
            el('div', 'lb-rows', ...all.map((c) => this.row(c, c.ownerId === me?.id))),
          )
        : el('div', 'lb-empty muted', T.none),
    );
  }
  private row(c: MarsCityInfo, mine: boolean): HTMLElement {
    const name = el(
      'span',
      'name',
      el('span', 'city', c.cityName || copy.moonStats.row.sCity(c.mayor)),
      el('span', 'mayor muted', mine ? copy.moonStats.row.you(c.mayor) : c.mayor),
    );
    name.style.color = c.color;
    const base = this.state.marsBases.find((b) => b.ownerId === c.ownerId && b.cx !== null);
    const visit = base
      ? visitButton(copy.moonStats.row.flyYourBaseSBase(mine, c.cityName || copy.moonStats.row.sCity(c.mayor)), () => {
          this.visit(base);
          this.panels.close(this.root);
        })
      : el('span', 'visit');
    return el(
      'div',
      `lb-row${mine ? ' me' : ''}`,
      lbSwatch(c.color),
      name,
      el('span', `rover ${c.rover}`, T.stage[c.rover]),
      el('span', 'goals', n(c.goals)),
      el('span', 'sites', n(c.sites)),
      el('span', 'base', c.base ? (c.base.crew ? T.crew(c.base.crew) : T.machines(c.base.machines)) : ''),
      visit,
    );
  }
}
