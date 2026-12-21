// The inbox (the 🔔 in the top bar): the mayor's own news the server kept (server inbox.ts), newest first, so a toast
// that faded, or news that came while they were away, can still be read. The badge counts what came after the mayor
// last opened it; opening it marks everything read (on the server, so their other devices hear too).
import { INBOX_REPEAT_MS, newsPlace, type ClientMsg, type InboxItem, type Place, type ToastOpen, copy } from '@globalcity/shared';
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

/** How long ago, in words: "just now", "5 min ago", "3 h ago", "2 days ago". */
export function ago(ms: number): string {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  if (min < 1) return copy.inbox.ago.justNow;
  if (min < 60) return copy.inbox.ago.minAgo(min);
  const h = Math.floor(min / 60);
  if (h < 24) return copy.inbox.ago.hAgo(h);
  const d = Math.floor(h / 24);
  return d === 1 ? copy.inbox.ago.n1DayAgo : copy.inbox.ago.daysAgo(d);
}

export class Inbox {
  /** the 🔔 for the top bar (hidden until the server sends an inbox: old servers, other worlds' pages) */
  readonly button: HTMLButtonElement;
  readonly panel: HTMLElement;
  private readonly badge: HTMLSpanElement;
  private readonly list: HTMLUListElement;
  private items: InboxItem[] = [];
  /** read up to (server clock ms) */
  private seen = 0;
  /** ... and as it was when the inbox opened: what came after shows as new while it is open */
  private newSince = 0;
  /** the server's clock minus ours, for "3 h ago" */
  private skew = 0;

  constructor(
    private readonly panels: Panels,
    private readonly send: (m: ClientMsg) => void,
    /** a click on an item: what it opens, else where it happened */
    private readonly go: (msg: string, what: ToastOpen | undefined, at: Place | undefined) => void,
  ) {
    this.badge = el('span', { class: 'inbox-badge hidden', 'aria-hidden': 'true' });
    this.button = el(
      'button',
      { class: 'btn ghost round hidden', id: 'inboxBtn', type: 'button', title: copy.inbox.inbox.notifications, 'aria-label': copy.inbox.inbox.notifications },
      '🔔',
      this.badge,
    );
    this.button.onclick = () => this.toggle();
    const close = el('button', { class: 'btn ghost round close', type: 'button', title: copy.inbox.inbox.close }, '×');
    close.onclick = () => this.panels.close(this.panel);
    this.list = el('ul', { class: 'inbox-list' });
    this.panel = el(
      'div',
      { id: 'inbox', class: 'panel hidden' },
      el('div', { class: 'inbox-head' }, el('h2', { text: copy.inbox.inbox.notifications }), close),
      this.list,
    );
    this.panels.register(this.panel);
    // a drop-down: a press anywhere else closes it
    document.addEventListener('pointerdown', (e) => {
      if (this.isOpen() && !this.panel.contains(e.target as Node) && !this.button.contains(e.target as Node)) this.panels.close(this.panel);
    });
    setInterval(() => {
      if (this.isOpen()) this.render(); // (the times move on)
    }, 30_000);
  }

  /** The whole inbox, as the mayor connects (oldest first). */
  set(items: InboxItem[], seen: number, now: number): void {
    this.items = items.slice();
    this.seen = seen;
    this.skew = now - Date.now();
    this.button.classList.remove('hidden');
    if (this.isOpen()) this.markRead();
    this.render();
  }

  /** A new item (its toast shows too). */
  add(item: InboxItem): void {
    const last = this.items[this.items.length - 1];
    if (last && last.msg === item.msg && item.time - last.time < INBOX_REPEAT_MS) this.items.pop(); // the same news again: moved up
    this.items.push(item);
    if (this.isOpen()) this.markRead();
    this.render();
  }

  /** Read up to `seen`, here or on another of the mayor's devices. */
  setSeen(seen: number): void {
    if (seen <= this.seen) return;
    this.seen = seen;
    this.render();
  }

  isOpen(): boolean {
    return this.panels.isOpen(this.panel);
  }

  toggle(): void {
    if (this.isOpen()) return this.panels.close(this.panel);
    this.newSince = this.seen;
    this.markRead();
    this.render();
    // just under the top bar, however many rows it wraps to on a phone
    const bar = this.button.closest('#topbar');
    if (bar) this.panel.style.top = `${Math.round(bar.getBoundingClientRect().bottom) + 6}px`;
    this.panels.open(this.panel);
  }

  private unread(): number {
    return this.items.filter((i) => i.time > this.seen).length;
  }

  private markRead(): void {
    const newest = this.items[this.items.length - 1]?.time ?? 0;
    if (newest <= this.seen) return;
    this.seen = newest;
    this.send({ t: 'inboxSeen', time: newest });
  }

  private render(): void {
    const n = this.unread();
    this.badge.textContent = n > 9 ? '9+' : String(n);
    this.badge.classList.toggle('hidden', n === 0);
    this.button.title = n ? copy.inbox.inbox.notificationsNew(n) : copy.inbox.inbox.notifications;
    this.button.setAttribute('aria-label', this.button.title);
    const now = Date.now() + this.skew;
    const rows = this.items
      .slice()
      .reverse()
      .map((i) => {
        const li = el(
          'li',
          { class: `inbox-item ${i.kind}${i.big ? ' big' : ''}${i.time > this.newSince ? ' new' : ''}` },
          el('div', { class: 'inbox-msg', text: i.msg }),
          el(
            'div',
            { class: 'inbox-time' },
            el('span', { text: ago(now - i.time) }),
            i.open
              ? el('span', { class: 'inbox-go', text: i.open === 'marsReport' ? copy.inbox.inbox.open : copy.inbox.inbox.follow })
              : i.at
                ? el('span', { class: 'inbox-go', text: copy.inbox.inbox.goThere })
                : '',
          ),
        );
        const at = i.at && newsPlace(i.at),
          what = i.open;
        if (at || what) {
          li.classList.add('clickable');
          li.tabIndex = 0;
          li.setAttribute('role', 'button');
          if (at && !what) li.title = copy.inbox.inbox.goTile(at.x, at.y);
          const go = (): void => {
            this.panels.close(this.panel, false);
            this.go(i.msg, what, at);
          };
          li.onclick = go;
          li.onkeydown = (e) => {
            if (e.key === 'Enter' || e.key === ' ') {
              e.preventDefault();
              go();
            }
          };
        }
        return li;
      });
    this.list.replaceChildren(...(rows.length ? rows : [el('li', { class: 'inbox-empty', text: copy.inbox.inbox.nothingYet })]));
  }
}
