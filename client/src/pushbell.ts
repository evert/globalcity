// A 🔔: signs this device up for push notifications of one thing (push.ts), says whether it is signed up, and signs it
// off again. In Research (breakthroughs) and in Missions' Active tab (my missions).
import { copy } from '@globalcity/shared';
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

export class PushBell {
  readonly root = el('div', { class: 'push-bell hidden' });
  private vapidKey: string | null = null;
  /** the latest look at the state (one slower to come back is dropped) */
  private asked = 0;

  constructor(
    private readonly topic: PushTopic,
    /** what it is called ("Mission notifications") */
    private readonly name: string,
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
    const box = this.root;
    box.classList.toggle('hidden', state === 'unsupported');
    const note = (text: string): HTMLElement => el('span', { class: 'muted', text });
    if (state === 'ios-install') box.replaceChildren(note(copy.pushSettings.pushBell.addGlobalcityYourHomeScreen));
    else if (state === 'denied') box.replaceChildren(note(copy.pushSettings.pushBell.notificationsBlockedInYourBrowser));
    else if (state !== 'unsupported') {
      const on = state === 'on';
      const btn = el('button', { class: 'btn small', type: 'button', text: on ? copy.pushSettings.pushBell.turnOff : copy.pushSettings.pushBell.turnOn });
      btn.onclick = () => this.change(btn, () => (on ? disablePush(this.topic) : enablePush(this.vapidKey!, this.topic, this.player())));
      box.replaceChildren(el('span', { text: `🔔 ${this.name}` }), btn);
    }
  }

  private async change(btn: HTMLButtonElement, to: () => Promise<PushState>): Promise<void> {
    btn.disabled = true;
    try {
      await this.refresh(await to());
    } catch (e) {
      this.toast((e as Error).message || copy.pushSettings.change.notificationsCouldNotBeChanged, 'error');
      await this.refresh();
    }
  }
}
