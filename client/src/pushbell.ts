// A 🔔: signs this device up for push notifications of one thing (push.ts), says whether it is signed up, and signs it
// off again. In Research (breakthroughs) and in Missions' Active tab (my missions).
import { fetchVapidKey, pushState, enablePush, disablePush, type PushPlayer, type PushState, type PushTopic } from './push.ts';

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

export interface BellText {
  /** the button that signs up */
  ask: string;
  /** what it tells of, beside the button */
  about?: string;
  /** said once signed up */
  on: string;
  /** what one would hear of ("hear of breakthroughs"), when it can't be turned on here */
  of: string;
}

export class PushBell {
  readonly root = el('div', { class: 'push-bell hidden' });
  private vapidKey: string | null = null;
  /** the latest look at the state (one slower to come back is dropped) */
  private asked = 0;

  constructor(
    private readonly topic: PushTopic,
    private readonly text: BellText,
    private readonly player: () => PushPlayer,
    private readonly toast: (msg: string, kind: 'error') => void,
  ) {}

  /** Show how it stands now (`state`: known already). Asks the browser for nothing. */
  async refresh(state?: PushState): Promise<void> {
    const mine = ++this.asked;
    try {
      this.vapidKey ??= await fetchVapidKey();
      if (this.vapidKey) state ??= await pushState(this.vapidKey, this.topic, this.player());
    } catch {
      state = undefined; // (no answer from the server: nothing to say or offer)
    }
    if (mine !== this.asked) return;
    this.draw(state ?? 'unsupported');
  }

  private draw(state: PushState): void {
    const box = this.root,
      t = this.text;
    box.classList.toggle('hidden', state === 'unsupported');
    box.classList.toggle('on', state === 'on');
    const note = (text: string): HTMLElement => el('span', { class: 'muted', text });
    if (state === 'ios-install') box.replaceChildren(note(`🔔 To hear of ${t.of} on an iPhone or iPad, add GlobalCity to your home screen first.`));
    else if (state === 'denied')
      box.replaceChildren(note(`🔕 Notifications are blocked for this site: allow them in your browser's settings to hear of ${t.of}.`));
    else if (state === 'on') {
      const off = el('button', { class: 'btn ghost small', type: 'button', text: 'Turn off' });
      off.onclick = () => this.change(off, () => disablePush(this.topic));
      box.replaceChildren(el('span', { text: `🔔 ${t.on}` }), off);
    } else if (state === 'off') {
      const on = el('button', { class: 'btn small', type: 'button', text: `🔔 ${t.ask}` });
      on.onclick = () => this.change(on, () => enablePush(this.vapidKey!, this.topic, this.player()));
      box.replaceChildren(on, ...(t.about ? [el('span', { class: 'push-about muted', text: t.about })] : []));
    }
  }

  private async change(btn: HTMLButtonElement, to: () => Promise<PushState>): Promise<void> {
    btn.disabled = true;
    try {
      await this.refresh(await to());
    } catch (e) {
      this.toast((e as Error).message || 'Notifications could not be changed.', 'error');
      await this.refresh();
    }
  }
}
