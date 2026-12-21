// The survey reports (server/src/marsrovers.ts): a column a landing site, side by side; the site, its latitude, the ice
// found, the sun, the ground, the photo and the air, facts only. The dock's Survey shows them in a card of their own
// (as the Mars stats); the rover panel shows them under the rover, folded, till the survey is complete.
import { AIR_SAMPLES, claimClash, copy, type AirSample, type MyMarsRover, type SurveyReport } from '@globalcity/shared';
import type { Actions } from './actions.ts';
import { goToWorld } from './address.ts';
import { hhmm } from './linkstatus.ts';
import type { Panels } from './panels.ts';
import type { Renderer } from './renderer.ts';
import type { AppState } from './state.ts';

const T = copy.marsRover.panel,
  R = T.report;

function el(tag: string, cls = '', ...kids: (Node | string)[]): HTMLElement {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}
function button(cls: string, text: string, on: () => void): HTMLButtonElement {
  const b = el('button', cls, text) as HTMLButtonElement;
  b.type = 'button';
  b.onclick = on;
  return b;
}
/** A day and time, for the report. */
const when = (ms: number): string => `${new Date(ms).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} ${hhmm(ms)}`;

/** Is mayor's survey complete: its claimed site's survey done (the base stage opens then)? */
export const surveyDone = (m: MyMarsRover | null | undefined): boolean => !!m?.claim && m.reports.some((s) => s.id === m.claim && s.done);

/** Rover m's survey reports as a table, a column a site (its head flies the map there; Claim on the others drilled). */
export function reportTable(m: MyMarsRover, state: AppState, actions: Actions, renderer: Renderer): HTMLElement {
  const dash = R.none;
  const air = (a: AirSample | undefined): (string | Node)[] => (a ? [R.pa(a.pa), el('br'), R.c(a.c), el('br'), R.dust(a.dust)] : [dash]);
  const had = (k: 'rim' | 'river' | 'shield'): boolean => m.reports.some((s) => s[k] !== undefined) || m.goals.some((g) => g.kind === k);
  const drive: [string, (s: SurveyReport) => (string | Node)[], boolean][] = [
    [R.crater, (s) => [s.rim ? (s.rim.name ?? R.unnamed) : dash], had('rim')],
    [R.rimHeight, (s) => [s.rim ? R.m(s.rim.depthM) : dash], had('rim')],
    [R.riverbed, (s) => [s.river ? (s.river.name ?? R.unnamed) : dash], had('river')],
    [R.riverIce, (s) => [s.river ? R.cm(s.river.iceCm) : dash], had('river')],
    [R.shield, (s) => [s.shield ? R.km(s.shield.km) : dash], had('shield')],
  ];
  const me = state.me?.id ?? '';
  // (the city's claimed site; a button on each other site drilled, or why it can't be)
  const base = (s: SurveyReport): (string | Node)[] => {
    if (!s.site) return [dash];
    if (m.claim === s.id) return [el('span', 'mr-claimed', R.claimed)];
    if (claimClash(state.marsSites, me, s.site)) return [el('span', 'muted', R.tooClose)];
    return [button('btn small mr-claim', R.claim, () => actions.net.send({ t: 'marsClaim', id: s.id }))];
  };
  const rows: [string, (s: SurveyReport) => (string | Node)[]][] = [
    [R.base, base],
    [R.latitude, (s) => [R.lat(s.lat)]],
    [R.state, (s) => [s.lost ? R.lost : s.done ? R.done : R.working]],
    [R.ice, (s) => [s.ice ? R.cm(s.ice.cm) : dash]],
    [R.siteIce, (s) => [s.site ? R.cm(s.site.iceCm) : dash]],
    [R.daylight, (s) => [s.dayH !== undefined ? R.h(s.dayH) : dash]],
    [R.night, (s) => [s.nightH !== undefined ? R.h(s.nightH) : dash]],
    [R.rock, (s) => [R.pct(s.rock)]],
    [R.sand, (s) => [R.pct(s.sand)]],
    [R.photo, (s) => [s.photo ? when(s.photo.at) : dash]],
    [R.hill, (s) => [s.photo ? R.m(s.photo.hillM) : dash]],
    // (the drive's goals, those any of these sites had)
    ...drive.filter(([, , any]) => any).map(([label, cell]): [string, (s: SurveyReport) => (string | Node)[]] => [label, cell]),
    ...Array.from({ length: AIR_SAMPLES }, (_, i): [string, (s: SurveyReport) => (string | Node)[]] => [R.air(i + 1), (s) => air(s.air[i])]),
  ];
  const table = el('table', 'mr-rtable');
  const top = el('tr', '', el('th', '', R.site));
  for (const s of m.reports) {
    const go = button('mr-rsite', T.tile(s.x, s.y), () =>
      state.here.world === 'mars'
        ? actions.flyToTile(s.x + 0.5, s.y + 0.5, Math.max(renderer.cam.zoom, 2))
        : goToWorld('mars', false, { x: s.x + 0.5, y: s.y + 0.5, zoom: 2 }),
    );
    top.append(el('th', m.claim === s.id ? 'mr-rclaim' : '', go));
  }
  table.append(top, ...rows.map(([label, cell]) => el('tr', '', el('th', 'muted', label), ...m.reports.map((s) => el('td', '', ...cell(s))))));
  return el('div', 'mr-rwrap', table);
}

/** The dock's Survey: my city's survey reports in a card. */
export class SurveyPanel {
  readonly root: HTMLElement;
  private readonly body = el('div', 'ws-view');

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly renderer: Renderer,
    private readonly panels: Panels,
  ) {
    const close = el('button', 'btn ghost round close', '×') as HTMLButtonElement;
    close.type = 'button';
    close.title = copy.moonStats.moonStats.close;
    close.onclick = () => this.panels.close(this.root);
    this.root = el('div', 'panel card hidden', close, el('div', 'lb-title', el('h2', '', T.survey)), this.body);
    this.root.id = 'marsSurvey';
    this.panels.register(this.root);
    state.on('mars', () => this.render());
  }

  /** Are there reports to show (the dock's Survey)? */
  get available(): boolean {
    return !!this.state.myMars?.reports.length;
  }
  get isOpen(): boolean {
    return this.panels.isOpen(this.root);
  }
  toggle(): void {
    if (!this.panels.toggle(this.root)) return;
    this.render();
  }
  /** Open (its news, a click on my site). */
  show(): void {
    if (!this.available) return;
    if (!this.isOpen) this.panels.toggle(this.root);
    this.render();
  }

  private render(): void {
    if (!this.isOpen) return;
    const m = this.state.myMars;
    if (!m?.reports.length) return this.panels.close(this.root);
    const scroll = this.body.scrollTop;
    this.body.replaceChildren(reportTable(m, this.state, this.actions, this.renderer));
    this.body.scrollTop = scroll;
  }
}
