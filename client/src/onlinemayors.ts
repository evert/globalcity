// The mayors playing now (the top bar's green count): each with the world they are looking at. Asked for as it opens, and
// again with every 'time' message while it is open.
import { copy, WORLD_NAMES, type OnlineMayor } from '@globalcity/shared';
import { el } from './dom.ts';
import type { AppState } from './state.ts';
import type { Panels } from './panels.ts';
import { lbSwatch, worldIcon } from './statsui.ts';

const T = copy.worldPanel.onlineMayors;

export class OnlineMayors {
  readonly root: HTMLElement;
  private readonly rows = el('div', { class: 'lb-rows' });

  constructor(
    private readonly state: AppState,
    private readonly panels: Panels,
    private readonly ask: () => void,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: copy.worldPanel.leaderboard.close }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.root = el(
      'div',
      { id: 'onlineMayors', class: 'panel card hidden' },
      close,
      el('div', { class: 'lb-title' }, el('h2', { text: T.title })),
      el(
        'div',
        { class: 'lb-head' },
        el('span', { class: 'sw' }),
        el('span', { class: 'name', text: T.mayor }),
        el('span', { class: 'where', text: T.location }),
      ),
      this.rows,
    );
    this.panels.register(this.root);
    state.on('time', () => {
      if (this.panels.isOpen(this.root)) this.ask();
    });
  }

  toggle(): void {
    if (!this.panels.toggle(this.root)) return;
    if (!this.rows.childElementCount) this.rows.append(el('div', { class: 'lb-empty muted', text: copy.worldPanel.leaderboard.loading }));
    this.ask();
  }

  /** The list came ('onlineMayors'). */
  show(mayors: readonly OnlineMayor[]): void {
    const me = this.state.me?.id;
    const sorted = [...mayors].sort((a, b) => a.name.localeCompare(b.name) || a.id.localeCompare(b.id));
    this.rows.replaceChildren(...sorted.map((m) => this.row(m, m.id === me)));
  }

  private row(m: OnlineMayor, mine: boolean): HTMLElement {
    const name = el(
      'span',
      { class: 'name' },
      el('span', { class: 'city', text: mine ? copy.worldPanel.leaderboardRow.you(m.name) : m.name }),
      ...(m.cityName ? [el('span', { class: 'mayor muted', text: m.cityName })] : []),
    );
    name.style.color = m.color;
    return el(
      'div',
      { class: `lb-row${mine ? ' me' : ''}`, 'data-id': m.id },
      lbSwatch(m.color),
      name,
      el('span', { class: 'where', 'data-world': m.world }, worldIcon(m.world), WORLD_NAMES[m.world]),
    );
  }
}
