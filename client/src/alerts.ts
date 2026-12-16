// The alert tray (the pill beside the 🔔 in the top bar): what needs the mayor now (fires, buildings without power, the lifeline,
// a Moon base running short...), one short mark each on the pill, the whole list under it, each with what to do about
// it. Nothing to see while all is well: the pill hides. (What has happened is the inbox's, inbox.ts.)
import { copy } from '@globalcity/shared';
import type { Panels } from './panels.ts';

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

export interface Alert {
  /** stable: the pill and the list keep their order by it */
  id: string;
  icon: string;
  /** beside the icon on the pill: a count, or nothing */
  short?: string;
  /** the list's line */
  text: string;
  level: 'bad' | 'warn';
  /** what to do about it: the button on its line (the line stays open, so a "next fire" can be pressed again) */
  act?: { label: string; run: () => void };
}

export class AlertTray {
  readonly button: HTMLButtonElement;
  readonly panel: HTMLElement;
  private readonly list: HTMLUListElement;
  private alerts: Alert[] = [];
  private key = '';

  constructor(private readonly panels: Panels) {
    this.button = el('button', { class: 'btn alert-pill hidden', id: 'alertBtn', type: 'button', 'aria-controls': 'alerts', 'aria-expanded': 'false' });
    this.button.onclick = () => (this.isOpen() ? this.panels.close(this.panel) : this.open());
    const close = el('button', { class: 'btn ghost round close', type: 'button', title: copy.alerts.alertTray.close }, '×');
    close.onclick = () => this.panels.close(this.panel);
    this.list = el('ul', { class: 'alert-list' });
    this.panel = el(
      'div',
      { id: 'alerts', class: 'panel hidden' },
      el('div', { class: 'inbox-head' }, el('h2', { text: copy.alerts.alertTray.needsYou }), close),
      this.list,
    );
    this.panels.register(this.panel, { onClose: () => this.button.setAttribute('aria-expanded', 'false') });
    document.addEventListener('pointerdown', (e) => {
      if (this.isOpen() && !this.panel.contains(e.target as Node) && !this.button.contains(e.target as Node)) this.panels.close(this.panel);
    });
  }

  private isOpen(): boolean {
    return !this.panel.classList.contains('hidden');
  }
  private open(): void {
    this.render();
    // just under the top bar, however many rows it wraps to on a phone
    const bar = this.button.closest('#topbar');
    if (bar) this.panel.style.top = `${Math.round(bar.getBoundingClientRect().bottom) + 6}px`;
    this.panels.open(this.panel);
    this.button.setAttribute('aria-expanded', 'true');
  }

  /** What needs the mayor now (in the order to show). */
  set(alerts: Alert[]): void {
    const key = JSON.stringify(alerts.map((a) => [a.id, a.icon, a.short, a.text, a.level, a.act?.label]));
    this.alerts = alerts;
    if (key === this.key) return;
    this.key = key;
    const bad = alerts.some((a) => a.level === 'bad');
    this.button.classList.toggle('hidden', !alerts.length);
    this.button.classList.toggle('alarm', bad);
    this.button.replaceChildren(
      ...alerts.map((a) => el('span', { class: `alert-mark lv-${a.level}` }, el('span', { class: 'alert-ico', text: a.icon }), ...(a.short ? [a.short] : []))),
    );
    const words = alerts.map((a) => a.text).join('. ');
    this.button.title = words;
    this.button.setAttribute('aria-label', copy.alerts.set.needsYou(words));
    if (!alerts.length) this.panels.close(this.panel);
    else if (this.isOpen()) this.render();
  }

  private render(): void {
    this.list.replaceChildren(
      ...this.alerts.map((a) => {
        const li = el(
          'li',
          { class: `alert-item lv-${a.level}` },
          el('span', { class: 'alert-ico', text: a.icon }),
          el('span', { class: 'alert-text', text: a.text }),
        );
        if (a.act) {
          const go = el('button', { class: 'btn small', type: 'button' }, a.act.label);
          go.onclick = () => a.act!.run();
          li.append(go);
        }
        return li;
      }),
    );
  }
}
