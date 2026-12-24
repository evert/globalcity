// The Moon stats (the dock's on the Moon, where the Earth has the World stats): every base on the Moon
// and what they have done together, from the bases' public list (the 'moonBases' message; asked for afresh while it
// shows). Laid out as the World panel's stats (statsui.ts): figure tiles, then the bases as its list rows.
import { awaitingSite, CHUNK, fmtHe3, hasTech, LANDER_SEATS, MODULES, RESOURCE_NAMES, type MoonBaseInfo, copy, homeward } from '@globalcity/shared';
import type { AppState } from './state.ts';
import type { Panels } from './panels.ts';
import { fmtDuration } from './moonui.ts';
import { fmtCompact, lbSwatch, visitButton, wsTile } from './statsui.ts';
import { el } from './dom.ts';

const n = (v: number): string => v.toLocaleString('en-US');
/** Time since a base's last supplies, to the hour once it's an hour: 2 d 13 h, 8 h, 12 min. */
const since = (ms: number): string => {
  const min = Math.floor(Math.max(0, ms) / 60_000);
  return fmtDuration(min >= 60 ? Math.floor(min / 60) * 3_600_000 : min * 60_000);
};
const sum = (xs: readonly MoonBaseInfo[], f: (b: MoonBaseInfo) => number | undefined): number => xs.reduce((t, b) => t + (f(b) ?? 0), 0);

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
    /** pack a rescue to a stranded base */
    private readonly rescue: (b: MoonBaseInfo) => void,
  ) {
    const close = el('button', { class: 'btn ghost round close', title: copy.moonStats.moonStats.close }, '×');
    close.onclick = () => this.panels.close(this.root);
    this.title = el('h2', { text: copy.moonStats.moonStats.moon });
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
    const out = landers.filter((m) => !homeward(m)),
      home = landers.filter((m) => homeward(m));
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
        landed.length === 1 ? copy.moonStats.moonStats.base : copy.moonStats.moonStats.bases,
        copy.moonStats.moonStats.basesOnMoon(landed.length, coming),
      ),
      wsTile(n(crew), copy.moonStats.moonStats.population, copy.moonStats.moonStats.peopleLivingAtBases(crew, crewOut, crewHome)),
      ...(full
        ? [
            wsTile(
              n(parked),
              parked === 1 ? copy.moonStats.moonStats.landerParked : copy.moonStats.moonStats.landersParked,
              copy.moonStats.moonStats.landersStandingAtBases(LANDER_SEATS),
            ),
          ]
        : []),
      wsTile(
        n(out.length + home.length),
        out.length + home.length === 1 ? copy.moonStats.moonStats.landerInFlight : copy.moonStats.moonStats.landersInFlight,
        copy.moonStats.moonStats.landersOnWayMoon(out.length, home.length),
      ),
    );
    const parts: HTMLElement[] = [top];
    if (full) {
      const science = sum(all, (b) => b.science);
      const rover = sum(all, (b) => b.survey?.science);
      // (helium 3 stays out of sight till the world's research knows how to mine it)
      const he3 = hasTech(MODULES.he3mine.tech!, this.state.science?.pool ?? 0) || sum(all, (b) => b.he3Mined) > 0;
      parts.push(
        el('h3', { text: copy.moonStats.moonStats.allTold }),
        el(
          'div',
          { class: 'ws-grid small' },
          wsTile(n(sum(landed, (b) => b.modules)), copy.moonStats.moonStats.modulesBuilt, copy.moonStats.moonStats.modulesStandingAtBases),
          ...(he3
            ? [
                wsTile(fmtHe3(sum(all, (b) => b.he3Mined)), copy.moonStats.moonStats.helium3Mined, copy.moonStats.moonStats.helium3BasesMinesHave),
                wsTile(fmtHe3(sum(all, (b) => b.he3Home)), copy.moonStats.moonStats.helium3FlownHome, copy.moonStats.moonStats.helium3LandersHaveBrought),
              ]
            : []),
          wsTile(
            fmtCompact(Math.round(science)),
            copy.moonStats.moonStats.scienceFromLabs,
            copy.moonStats.moonStats.scienceBasesResearchLabsHave(Math.round(science)),
          ),
          // (the rovers' rock samples: rover.ts, once a base has one)
          ...(rover > 0
            ? [
                wsTile(
                  fmtCompact(Math.round(rover)),
                  copy.moonStats.moonStats.roverScience,
                  copy.moonStats.moonStats.scienceFromRockSamplesBases(Math.round(rover)),
                ),
              ]
            : []),
          ...(lost
            ? [
                wsTile(
                  n(lost),
                  lost === 1 ? copy.moonStats.moonStats.personLost : copy.moonStats.moonStats.peopleLost,
                  copy.moonStats.moonStats.peopleLostOnMoon,
                ),
              ]
            : []),
        ),
      );
    }
    parts.push(el('h3', { text: copy.moonStats.moonStats.basesTitle }), this.list(all, now));
    this.body.replaceChildren(...parts);
  }

  /** The bases, mine marked: those with crew first, the longest since supplies came on top; then the stranded, those
   *  on standby, the monuments and those still on the way, each the biggest first. */
  private list(all: readonly MoonBaseInfo[], now: number): HTMLElement {
    if (!all.length) return el('div', { class: 'lb-empty muted', text: copy.moonStats.list.noBasesOnMoonYet });
    const me = this.state.me?.id;
    const group = (b: MoonBaseInfo): number => (b.cx === null ? 4 : !b.ownerId ? 3 : b.stranded ? 1 : b.crew > 0 ? 0 : 2);
    const supplied = (b: MoonBaseInfo): number => (group(b) === 0 ? (b.suppliedAt ?? Number.MAX_SAFE_INTEGER) : 0);
    const sorted = [...all].sort(
      (a, b) =>
        group(a) - group(b) ||
        supplied(a) - supplied(b) ||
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
        el('span', { class: 'name', text: copy.moonStats.list.base }),
        el('span', { class: 'pop', text: copy.moonStats.list.population }),
        el('span', { class: 'supplied', text: copy.moonStats.list.supplied }),
        el('span', { class: 'chunks', text: copy.moonStats.list.modules }),
        el('span', { class: 'status', text: copy.moonStats.list.status }),
        el('span', { class: 'visit' }),
      ),
      el('div', { class: 'lb-rows' }, ...sorted.flatMap((b) => [this.row(b, !!me && b.ownerId === me, now), ...this.strandedRow(b, now)])),
    );
  }

  private row(b: MoonBaseInfo, mine: boolean, now: number): HTMLElement {
    const city = b.cityName || copy.moonStats.row.sCity(b.mayor);
    const name = el(
      'span',
      { class: 'name' },
      el('span', { class: 'city', text: city }),
      el('span', { class: 'mayor muted', text: b.ownerId ? (mine ? copy.moonStats.row.you(b.mayor) : b.mayor) : copy.moonStats.row.monument }),
    );
    name.style.color = b.color;
    const st = this.status(b, now);
    // (none till the Moon's map is open to me: my city's lander has reached it)
    const visit =
      b.cx !== null && this.state.canLookAt('moon')
        ? visitButton(copy.moonStats.row.flyYourBaseSBase(mine, city), () => {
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
      // (on a phone without the "ago")
      el(
        'span',
        { class: 'supplied' },
        ...(b.cx === null || b.suppliedAt === undefined ? [] : [`${since(now - b.suppliedAt)} `, el('span', { class: 'ago', text: copy.moonStats.row.ago })]),
      ),
      el('span', { class: 'chunks', text: b.cx === null || b.modules === undefined ? '' : n(b.modules) }),
      el('span', { class: `status ${st.level}`, text: st.text, title: st.title }),
      visit,
    );
  }

  /** Under another city's stranded base: what ran out, how long its crew has, the landers on their way, and Rescue. */
  private strandedRow(b: MoonBaseInfo, now: number): HTMLElement[] {
    if (!b.stranded || !b.ownerId || b.ownerId === this.state.me?.id) return [];
    const coming = this.state.landersTo(b);
    const go = el('button', { class: 'btn small primary', type: 'button' }, copy.rescue.rescue);
    go.onclick = () => {
      this.panels.close(this.root);
      this.rescue(b);
    };
    const facts = [
      copy.rescue.out(RESOURCE_NAMES[b.stranded.resource].toLowerCase(), fmtDuration(Math.max(0, b.stranded.until - now))),
      ...(coming ? [copy.rescue.onWay(coming)] : []),
    ];
    return [el('div', { class: 'lb-stranded' }, el('span', { text: facts.join(' · ') }), go)];
  }

  /** A base's state in a word or two, and more in its tooltip. */
  private status(b: MoonBaseInfo, now: number): { text: string; title: string; level: 'ok' | 'warn' | 'bad' | 'idle' } {
    const extra = [
      b.complete ? copy.moonStats.status.moonBaseMilestone : '',
      b.lost ? copy.moonStats.status.peopleLostHere(b.lost) : '',
      b.launches ? copy.moonStats.status.launchesAllTold(b.launches) : '',
    ].filter(Boolean);
    const title = (s: string) => [s, ...extra].join('. ');
    if (b.stranded)
      return {
        text: copy.moonStats.status.stranded,
        title: title(copy.moonStats.status.out(RESOURCE_NAMES[b.stranded.resource].toLowerCase(), b.crew, fmtDuration(b.stranded.until - now))),
        level: 'bad',
      };
    if (b.cx === null) {
      const m = this.state.flights.find((x) => x.kind === 'lander' && !homeward(x) && x.ownerId === b.ownerId && x.cx === null);
      return m && awaitingSite(m, now)
        ? { text: copy.moonStats.status.inLunarOrbit, title: title(copy.moonStats.status.itsFirstLanderOrbitingMoon), level: 'idle' }
        : { text: copy.moonStats.status.onWay, title: title(copy.moonStats.status.itsFirstLanderOnIts), level: 'idle' };
    }
    if (!b.ownerId) return { text: copy.moonStats.status.monument, title: title(copy.moonStats.status.itsCityGone), level: 'idle' };
    const done = b.complete ? ' 🏛' : '';
    if (b.crew > 0) return { text: copy.moonStats.status.inhabited(done), title: title(copy.moonStats.status.peopleLivingThere(b.crew)), level: 'ok' };
    return { text: copy.moonStats.status.standby(done), title: title(copy.moonStats.status.nobodyThereNow), level: 'idle' };
  }
}

/** Where a base's Visit flies: the middle of its plot. */
export const basePlotCentre = (b: MoonBaseInfo): { x: number; y: number } => ({ x: ((b.cx ?? 0) + 0.5) * CHUNK, y: ((b.cy ?? 0) + 0.5) * CHUNK });
