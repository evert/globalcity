// The Moon stats (the dock's on the Moon, where the Earth has the World stats): every base on the Moon
// and what they have done together, from the bases' public list (the 'moonBases' message; asked for afresh while it
// shows). Laid out as the World panel's stats (statsui.ts): figure tiles, then the bases as its list rows.
import { awaitingSite, CHUNK, fmtHe3, hasTech, LANDER_SEATS, MODULES, RESOURCE_NAMES, type MoonBaseInfo } from '@globalcity/shared';
import type { AppState } from './state.ts';
import type { Panels } from './panels.ts';
import { fmtDuration } from './moonui.ts';
import { fmtCompact, lbSwatch, visitButton, wsTile } from './statsui.ts';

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

const n = (v: number): string => v.toLocaleString('en-US');
const sum = (xs: readonly MoonBaseInfo[], f: (b: MoonBaseInfo) => number | undefined): number => xs.reduce((t, b) => t + (f(b) ?? 0), 0);
const plural = (k: number, one: string, many: string): string => `${n(k)} ${k === 1 ? one : many}`;

export class MoonStats {
  readonly root: HTMLElement;
  private readonly title: HTMLElement;
  private readonly body: HTMLElement;
  private timer: ReturnType<typeof setInterval> | null = null;

  constructor(
    private readonly state: AppState,
    private readonly panels: Panels,
    /** ask the server for the bases as they are now (they also come as they change) */
    private readonly ask: () => void,
    /** fly the Moon's map to a base */
    private readonly visit: (b: MoonBaseInfo) => void,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: 'Close' }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.title = el('h2', { text: '🌙 The Moon' });
    this.body = el('div', { class: 'ws-body' });
    this.root = el(
      'div',
      { id: 'moonStats', class: 'panel card hidden' },
      close,
      el('div', { class: 'lb-title' }, this.title),
      el('div', { class: 'ws-view' }, this.body),
    );
    this.panels.register(this.root, {
      onClose: () => {
        if (this.timer) clearInterval(this.timer);
        this.timer = null;
      },
    });
    state.on('moon', () => this.render());
  }

  isOpen(): boolean {
    return this.panels.isOpen(this.root);
  }

  toggle(): void {
    if (!this.panels.toggle(this.root)) return;
    this.ask();
    this.render();
    // (fresh numbers while it shows: the labs' science and the mines' helium 3 grow by the hour)
    this.timer ??= setInterval(() => this.ask(), 30_000);
  }

  private render(): void {
    if (!this.isOpen()) return;
    const now = Date.now() + this.state.serverOffset;
    const all = this.state.moonBases;
    const landed = all.filter((b) => b.cx !== null);
    const coming = all.length - landed.length;
    const landers = this.state.flights.filter((f) => f.kind === 'lander');
    const out = landers.filter((m) => !m.home),
      home = landers.filter((m) => m.home);
    const crewOut = out.reduce((t, m) => t + m.crew, 0),
      crewHome = home.reduce((t, m) => t + m.crew, 0);
    const crew = sum(landed, (b) => b.crew);
    // (an older server's list has no modules, landers, helium 3 or science: those figures wait for a newer one)
    const full = all.some((b) => b.modules !== undefined);
    const parked = sum(landed, (b) => b.landers);
    const lost = sum(all, (b) => b.lost);
    const top = el(
      'div',
      { class: 'ws-grid' },
      wsTile(
        n(landed.length),
        landed.length === 1 ? 'base' : 'bases',
        `${plural(landed.length, 'base', 'bases')} on the Moon${coming ? `, ${n(coming)} more on the way` : ''}`,
      ),
      wsTile(
        n(crew),
        'population',
        `${plural(crew, 'person', 'people')} living at the bases${crewOut ? `, ${n(crewOut)} on the way there` : ''}${crewHome ? `, ${n(crewHome)} flying home` : ''}`,
      ),
      ...(full
        ? [wsTile(n(parked), parked === 1 ? 'lander parked' : 'landers parked', `Landers standing at the bases, each a lifeboat of ${LANDER_SEATS} seats`)]
        : []),
      wsTile(
        n(out.length + home.length),
        out.length + home.length === 1 ? 'lander in flight' : 'landers in flight',
        `${plural(out.length, 'lander', 'landers')} on the way to the Moon, ${n(home.length)} flying home`,
      ),
    );
    const parts: HTMLElement[] = [top];
    if (full) {
      const science = sum(all, (b) => b.science);
      const rover = sum(all, (b) => b.survey?.science);
      // (helium 3 stays out of sight till the world's research knows how to mine it)
      const he3 = hasTech(MODULES.he3mine.tech!, this.state.science?.pool ?? 0) || sum(all, (b) => b.he3Mined) > 0;
      parts.push(
        el('h3', { text: 'All told' }),
        el(
          'div',
          { class: 'ws-grid small' },
          wsTile(n(sum(landed, (b) => b.modules)), 'modules built', 'Modules standing at the bases: habitats, labs, mines, solar arrays, pads and the rest'),
          ...(he3
            ? [
                wsTile(fmtHe3(sum(all, (b) => b.he3Mined)), 'helium 3 mined', 'Helium 3 the bases’ mines have dug'),
                wsTile(fmtHe3(sum(all, (b) => b.he3Home)), 'helium 3 flown home', 'Helium 3 landers have brought home to the Earth, for fusion power'),
              ]
            : []),
          wsTile(
            fmtCompact(Math.round(science)),
            'science from the labs',
            `${n(Math.round(science))} science the bases’ research labs have added to the world’s research`,
          ),
          // (the rovers' rock samples: rover.ts, once a base has one)
          ...(rover > 0
            ? [wsTile(fmtCompact(Math.round(rover)), 'rover science', `${n(Math.round(rover))} science from the rock samples the bases’ rovers found`)]
            : []),
          ...(lost ? [wsTile(n(lost), lost === 1 ? 'person lost' : 'people lost', 'People lost on the Moon. Memorials stand at their bases')] : []),
        ),
      );
    }
    parts.push(el('h3', { text: 'Bases' }), this.list(all, now));
    this.body.replaceChildren(...parts);
  }

  /** The bases, the biggest first (those still on the way last), mine marked. */
  private list(all: readonly MoonBaseInfo[], now: number): HTMLElement {
    if (!all.length) return el('div', { class: 'lb-empty muted', text: 'No bases on the Moon yet. Launch a lander from your spaceport to build the first.' });
    const me = this.state.me?.id;
    const sorted = [...all].sort(
      (a, b) =>
        (a.cx === null ? 1 : 0) - (b.cx === null ? 1 : 0) ||
        (b.modules ?? 0) - (a.modules ?? 0) ||
        b.crew - a.crew ||
        b.launches - a.launches ||
        a.cityName.localeCompare(b.cityName),
    );
    return el(
      'div',
      { class: 'lb-view moon-bases' },
      el(
        'div',
        { class: 'lb-head' },
        el('span', { class: 'sw' }),
        el('span', { class: 'name', text: 'Base' }),
        el('span', { class: 'pop', text: 'Population' }),
        el('span', { class: 'chunks', text: 'Modules' }),
        el('span', { class: 'status', text: 'Status' }),
        el('span', { class: 'visit' }),
      ),
      el('div', { class: 'lb-rows' }, ...sorted.map((b) => this.row(b, !!me && b.ownerId === me, now))),
    );
  }

  private row(b: MoonBaseInfo, mine: boolean, now: number): HTMLElement {
    const city = b.cityName || `${b.mayor}'s city`;
    const name = el(
      'span',
      { class: 'name' },
      el('span', { class: 'city', text: city }),
      el('span', { class: 'mayor muted', text: b.ownerId ? (mine ? `${b.mayor} (you)` : b.mayor) : 'a monument: its city is gone' }),
    );
    name.style.color = b.color;
    const st = this.status(b, now);
    // (none till the Moon's map is open to me: my city's lander has reached it)
    const visit =
      b.cx !== null && this.state.canLookAt('moon')
        ? visitButton(`Fly to ${mine ? 'your base' : `${city}’s base`}`, () => {
            this.visit(b);
            this.panels.close(this.root);
          })
        : el('span', { class: 'visit' });
    return el(
      'div',
      { class: `lb-row${mine ? ' me' : ''}`, 'data-id': b.id },
      lbSwatch(b.color),
      name,
      el('span', { class: 'pop', text: b.cx === null ? '' : n(b.crew) }),
      el('span', { class: 'chunks', text: b.cx === null || b.modules === undefined ? '' : n(b.modules) }),
      el('span', { class: `status ${st.level}`, text: st.text, title: st.title }),
      visit,
    );
  }

  /** A base's state in a word or two, and more in its tooltip. */
  private status(b: MoonBaseInfo, now: number): { text: string; title: string; level: 'ok' | 'warn' | 'bad' | 'idle' } {
    const extra = [
      b.complete ? 'The Moon base milestone: its core base stands' : '',
      b.lost ? `${plural(b.lost, 'person', 'people')} lost here` : '',
      b.launches ? `${plural(b.launches, 'launch', 'launches')} all told` : '',
    ].filter(Boolean);
    const title = (s: string) => [s, ...extra].join('. ');
    if (b.stranded)
      return {
        text: '🚨 Stranded',
        title: title(
          `Out of ${RESOURCE_NAMES[b.stranded.resource].toLowerCase()}: ${plural(b.crew, 'person waits', 'people wait')} for a lander, for ${fmtDuration(b.stranded.until - now)} more`,
        ),
        level: 'bad',
      };
    if (b.cx === null) {
      const m = this.state.flights.find((x) => x.kind === 'lander' && !x.home && x.ownerId === b.ownerId && x.cx === null);
      return m && awaitingSite(m, now)
        ? { text: 'In lunar orbit', title: title('Its first lander is orbiting the Moon, waiting for its mayor to pick a plot'), level: 'idle' }
        : { text: 'On the way', title: title('Its first lander is on its way to the Moon'), level: 'idle' };
    }
    if (!b.ownerId) return { text: 'Monument', title: title('Its city is gone: the base stands as it was left'), level: 'idle' };
    const done = b.complete ? ' 🏛' : '';
    if (b.crew > 0) return { text: `Inhabited${done}`, title: title(`${plural(b.crew, 'person', 'people')} living there`), level: 'ok' };
    return { text: `Standby${done}`, title: title('Nobody there now'), level: 'idle' };
  }
}

/** Where a base's Visit flies: the middle of its plot. */
export const basePlotCentre = (b: MoonBaseInfo): { x: number; y: number } => ({ x: ((b.cx ?? 0) + 0.5) * CHUNK, y: ((b.cy ?? 0) + 0.5) * CHUNK });
