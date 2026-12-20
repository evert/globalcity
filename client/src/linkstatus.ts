// The status block of a command on its way to a rover, then running there: what was sent, its leg and big clock, a bar
// notched where it arrives, and (optionally) the times it was sent and arrives. The Mars rover's panel (marspanel.ts)
// and the rover test yard (roveryard.ts, its 5 s delay) both show it; what it says comes from a look function
// (marsprogram.ts linkView). Styled in style.css (.mr-links).
import type { Link } from './marsprogram.ts';

/** A link as drawn at a moment: its title, its leg's label and big clock (ms), the bar filled (%), the notch (%), and
 *  whether it runs with no end in sight. */
export interface LinkLook {
  title: string;
  label: string;
  clock: number;
  fill: number;
  mid: number;
  running: boolean;
}

function el(tag: string, cls = '', ...kids: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}
export const hhmm = (ms: number): string => new Date(ms).toTimeString().slice(0, 5);
/** a countdown: "4:07", "1:02:07" */
export const clock = (ms: number): string => {
  const s = Math.max(0, Math.ceil(ms / 1000)),
    h = Math.floor(s / 3600),
    mm = Math.floor((s % 3600) / 60),
    ss = String(s % 60).padStart(2, '0');
  return h ? `${h}:${String(mm).padStart(2, '0')}:${ss}` : `${mm}:${ss}`;
};

/** a link as drawn, the parts the clock changes */
interface View {
  link: Link;
  title: HTMLElement;
  label: HTMLElement;
  clock: HTMLElement;
  fill: HTMLElement;
  track: HTMLElement;
}

export class LinkStatus {
  readonly root = el('div', 'mr-links');
  private views: View[] = [];
  /** the phases drawn (show(): drawn anew when one begins or ends) */
  private key = '';

  constructor(
    private readonly look: (k: Link, now: number) => LinkLook,
    /** the times sent and arriving under the bar */
    private readonly times = true,
  ) {}

  /** Nothing shown. */
  clear(): void {
    this.views = [];
    this.key = '';
    this.root.replaceChildren();
  }
  /** Drawn anew; the words and clocks come with tick(). */
  draw(links: Link[], now: number): void {
    this.clear();
    this.key = keyOf(links, now);
    this.views = links.map((link) => {
      const title = el('div', 'mr-what', ''),
        label = el('span', 'mr-leg', ''),
        clk = el('b', 'mr-clock', ''),
        fill = el('i', 'fill'),
        mid = el('i', 'mid'),
        track = el('div', 'mr-track', fill);
      const v = this.look(link, now);
      if (v.mid < 100) {
        mid.style.left = `${v.mid}%`;
        track.append(mid);
      }
      const view = el('div', `mr-link ${link.kind}${now < link.arrives ? ' up' : ' run'}`, title, el('div', 'mr-linkrow', label, clk), track);
      if (this.times) {
        const at = (i: number, t: number): HTMLElement => {
          const e = el('span', i === 1 && v.mid < 100 ? 'mr-at' : '', hhmm(t));
          if (i === 1 && v.mid < 100) e.style.left = `${v.mid}%`;
          return e;
        };
        view.append(el('div', 'mr-times small muted', at(0, link.sent), at(1, link.arrives)));
      }
      view.setAttribute('role', 'timer');
      this.root.append(view);
      return { link, title, label, clock: clk, fill, track };
    });
  }
  /** The words, clocks and bars at `now`, changed in place. */
  tick(now: number): void {
    for (const v of this.views) {
      const k = this.look(v.link, now);
      v.title.textContent = k.title;
      v.label.textContent = k.label;
      v.clock.textContent = clock(k.clock);
      v.fill.style.width = `${Math.min(100, k.fill)}%`;
      v.track.classList.toggle('running', k.running);
    }
  }
  /** `links` at `now`: drawn anew only when a phase begins or ends (a running bar keeps marching), else ticked. */
  show(links: Link[], now: number): void {
    if (keyOf(links, now) !== this.key) this.draw(links, now);
    this.tick(now);
  }
}

const keyOf = (links: Link[], now: number): string => links.map((k) => `${k.kind}${+(now < k.arrives)}${k.arrives}${k.sent}`).join();
