// The Moon base panel (lunar.ts), on the Moon's page for an Earth mayor: mission control (pack a lander, pick the
// plot for the base, launch), the lander on its way, and what has landed, to place on the base's plot. The server
// (moonbases.ts) has the last word on all of it.
import {
  chunkKey,
  LAUNCH_COST,
  MAX_LAUNCHES,
  MODULES,
  MODULE_IDS,
  PAYLOAD_PER_LAUNCH,
  BASE_PAYLOAD_MAX,
  PHASE_NAMES,
  checkManifest,
  manifestTonnes,
  missionFlight,
  moduleTool,
  moduleOfKind,
  TOOLS,
  type Manifest,
  type ModuleId,
  type ToolId,
} from '@globalcity/shared';
import type { AppState } from './state.ts';
import type { Actions } from './actions.ts';
import type { Renderer } from './renderer.ts';

/** "2 d 4 h", "3 h 12 min", "45 s" */
export function fmtDuration(ms: number): string {
  const s = Math.max(0, Math.round(ms / 1000));
  const d = Math.floor(s / 86400),
    h = Math.floor((s % 86400) / 3600),
    m = Math.floor((s % 3600) / 60);
  if (d > 0) return `${d} d ${h} h`;
  if (h > 0) return `${h} h ${m} min`;
  if (m > 0) return `${m} min ${s % 60} s`;
  return `${s} s`;
}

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
const money = (n: number): string => `$${n.toLocaleString('en-US')}`;
const tonnes = (t: number): string => `${Number.isInteger(t) ? t : t.toFixed(1)} t`;
/** a module's picture, small */
const thumb = (id: ModuleId): HTMLImageElement => el('img', { class: 'mb-thumb', src: `/assets/buildings/moon_${id}.png`, alt: '' });

export class MoonPanel {
  readonly root: HTMLElement;
  private readonly body: HTMLElement;
  /** what's packed on the next lander */
  private pack: Manifest = {};
  private timer: ReturnType<typeof setInterval> | null = null;
  /** the last plot the view was centred on (the landing site), so moving the map only redraws when it changes */
  private site = '';

  constructor(
    private readonly state: AppState,
    private readonly actions: Actions,
    private readonly renderer: Renderer,
  ) {
    this.body = el('div', { class: 'mb-body' });
    const close = el('button', { class: 'mb-fold btn ghost', type: 'button', title: 'Fold the panel', 'aria-expanded': 'true' }, '–');
    close.onclick = () => {
      const folded = this.root.classList.toggle('folded');
      close.textContent = folded ? '+' : '–';
      close.setAttribute('aria-expanded', String(!folded));
    };
    this.root = el(
      'section',
      { id: 'moonPanel', class: 'hidden', 'aria-label': 'Moon base' },
      el('div', { class: 'mb-head' }, el('h2', { text: '🌙 Moon base' }), close),
      this.body,
    );
    state.on('moon', () => this.render());
    state.on('tool', () => this.render());
    state.on('me', () => this.render());
  }

  /** Show it (an Earth mayor on the Moon's page) and keep its clocks running. */
  start(): void {
    this.timer ??= setInterval(() => {
      const b = this.state.myMoonBase;
      const site = this.siteKey();
      if (b?.inFlight || site !== this.site) this.render();
    }, 1000);
    this.render();
  }

  private siteKey(): string {
    const { cx, cy } = this.renderer.centerChunk();
    return `${cx},${cy}`;
  }

  private now(): number {
    return Date.now() + this.state.serverOffset;
  }

  private render(): void {
    const me = this.state.me;
    const show = !!me && me.id !== 'visitor';
    this.root.classList.toggle('hidden', !show);
    if (!show) return;
    const b = this.state.myMoonBase;
    // the last of a module placed: back to looking (its tool would only show where it can't go)
    const sel = moduleOfKind(TOOLS[this.state.tool]?.custom ?? '');
    if (sel && !(b?.stock[sel] ?? 0)) {
      this.state.setTool('query'); // (renders again)
      return;
    }
    this.site = this.siteKey();
    const parts: HTMLElement[] = [];
    if (b === undefined) parts.push(el('p', { class: 'muted', text: 'Asking mission control…' }));
    else {
      if (b) parts.push(el('p', { class: 'mb-sub', text: `${b.cityName} Moon Base · plot ${b.cx},${b.cy}${b.complete ? ' · 🏛 milestone reached' : ''}` }));
      if (b?.inFlight) parts.push(this.flight());
      if (b) parts.push(this.stock());
      if (!b || b.launches < MAX_LAUNCHES) parts.push(this.mission());
    }
    this.body.replaceChildren(...parts);
  }

  /** The lander on its way. */
  private flight(): HTMLElement {
    const m = this.state.myMoonBase!.inFlight!;
    const f = missionFlight(m, this.now());
    const left = m.landAt - this.now();
    const pct = Math.max(0, Math.min(100, ((this.now() - m.launchAt) / Math.max(1, m.landAt - m.launchAt)) * 100));
    return el(
      'div',
      { class: 'mb-flight' },
      el('strong', { text: `🚀 Lander ${m.n}: ${PHASE_NAMES[f.phase]}` }),
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${pct.toFixed(2)}%` })),
      el('div', {
        class: 'muted',
        text: `${Math.round(f.km).toLocaleString('en-US')} km from the Earth · ${f.kmS.toFixed(2)} km/s · touchdown in ${fmtDuration(left)}`,
      }),
    );
  }

  /** What has landed, to place; the tools to place and take up. */
  private stock(): HTMLElement {
    const b = this.state.myMoonBase!;
    const ids = MODULE_IDS.filter((id) => (b.stock[id] ?? 0) > 0);
    const box = el('div', { class: 'mb-stock' }, el('h3', { text: 'Landed, to place' }));
    const tool = this.state.tool;
    if (!ids.length) box.append(el('p', { class: 'muted', text: b.launches && !b.inFlight ? 'Everything that landed is placed.' : 'Nothing has landed yet.' }));
    for (const id of ids) {
      const t = moduleTool(id);
      const btn = el(
        'button',
        {
          class: `btn mb-mod${tool === t ? ' selected' : ''}`,
          type: 'button',
          title: `${MODULES[id].name}: ${MODULES[id].blurb}. ${MODULES[id].w}×${MODULES[id].h} tiles.`,
        },
        thumb(id),
        el('span', { text: MODULES[id].name }),
        el('span', { class: 'chip', text: `×${b.stock[id]}` }),
      );
      btn.onclick = () => {
        this.state.setTool(tool === t ? 'query' : t);
        this.actions.flyToChunk(b.cx, b.cy, Math.max(this.renderer.cam.zoom, 2));
      };
      box.append(btn);
    }
    const take = el(
      'button',
      { class: `btn${tool === 'bulldozer' ? ' selected' : ''}`, type: 'button', title: 'Take a module back up (it goes back to what is waiting)' },
      '↩ Take up',
    );
    take.onclick = () => this.state.setTool(tool === 'bulldozer' ? 'query' : 'bulldozer');
    const look = el('button', { class: 'btn', type: 'button' }, '📍 Go to the base');
    look.onclick = () => this.actions.flyToChunk(b.cx, b.cy, Math.max(this.renderer.cam.zoom, 2));
    box.append(el('div', { class: 'mb-row' }, take, look));
    const sel = moduleOfKind(TOOLS[tool as ToolId]?.custom ?? '');
    if (sel) box.append(el('p', { class: 'muted', text: `Click on your plot to place the ${MODULES[sel].name.toLowerCase()}.` }));
    return box;
  }

  /** Mission control: pack the next lander, and (the first time) pick the plot. */
  private mission(): HTMLElement {
    const b = this.state.myMoonBase ?? null;
    const sent = b?.sent ?? [];
    const sentT = sent.reduce((t, m) => t + manifestTonnes(m), 0);
    const box = el(
      'div',
      { class: 'mb-mission' },
      el('h3', { text: b ? `Resupply launch ${b.launches + 1} of ${MAX_LAUNCHES}` : 'Mission control: found a base' }),
    );
    const why = this.state.cantLaunch;
    if (why && !b?.inFlight) box.append(el('p', { class: 'mb-why', text: why }));
    if (b?.inFlight) {
      box.append(el('p', { class: 'muted', text: 'The next launch can go once this lander is down.' }));
      return box;
    }
    const room = Math.min(PAYLOAD_PER_LAUNCH, BASE_PAYLOAD_MAX - sentT);
    for (const id of MODULE_IDS) {
      const m = MODULES[id];
      if (!m.packable) continue;
      const already = m.unique && sent.some((s) => (s[id] ?? 0) > 0);
      const n = this.pack[id] ?? 0;
      const minus = el('button', { class: 'btn small', type: 'button', 'aria-label': `One ${m.name.toLowerCase()} less` }, '−');
      const plus = el('button', { class: 'btn small', type: 'button', 'aria-label': `One ${m.name.toLowerCase()} more` }, '+');
      minus.disabled = n <= 0;
      plus.disabled = already || (m.unique && n >= 1) || manifestTonnes(this.pack) + m.tonnes > room + 1e-9;
      minus.onclick = () => this.setPack(id, n - 1);
      plus.onclick = () => this.setPack(id, n + 1);
      box.append(
        el(
          'div',
          { class: `mb-pack${already ? ' sent' : ''}` },
          thumb(id),
          el('span', { class: 'mb-name', text: m.name }),
          el('span', { class: 'muted', text: already ? 'sent' : tonnes(m.tonnes) }),
          minus,
          el('span', { class: 'mb-n', text: String(n) }),
          plus,
        ),
      );
    }
    const t = manifestTonnes(this.pack);
    box.append(
      el('div', { class: 'mb-bar' }, el('div', { class: 'mb-fill', style: `width:${((t / PAYLOAD_PER_LAUNCH) * 100).toFixed(1)}%` })),
      el('div', {
        class: 'muted',
        text: `${tonnes(t)} of ${tonnes(PAYLOAD_PER_LAUNCH)} on this lander · the base can still get ${tonnes(BASE_PAYLOAD_MAX - sentT)}`,
      }),
    );
    // the landing site: the plot in the middle of the view (the first launch)
    let cx: number | undefined, cy: number | undefined;
    let siteOk = true;
    if (!b) {
      ({ cx, cy } = this.renderer.centerChunk());
      const taken = this.state.claims.get(chunkKey(cx!, cy!));
      siteOk = !taken;
      box.append(
        el('p', {
          class: siteOk ? 'muted' : 'mb-why',
          text: siteOk
            ? `Landing site: plot ${cx},${cy}, the middle of your view. Move the map to choose another.`
            : `Plot ${cx},${cy} is taken (${taken!.cityName}): move the map to a free one.`,
        }),
      );
    }
    const bad = checkManifest(this.pack, sent);
    const go = el('button', { class: 'btn primary', type: 'button' }, `🚀 Launch (${money(LAUNCH_COST)})`);
    go.disabled = !!why || !!bad || !siteOk;
    go.title = why ?? bad ?? (siteOk ? 'Launch: the lander touches down 4 days 6 hours 45 minutes from now, like Apollo 11' : 'Pick a free plot');
    go.onclick = () => {
      if (this.actions.launch(this.pack, cx, cy)) {
        this.pack = {};
        if (cx !== undefined && cy !== undefined) this.actions.flyToChunk(cx, cy, Math.max(this.renderer.cam.zoom, 1));
      }
    };
    box.append(el('div', { class: 'mb-row' }, go));
    return box;
  }

  private setPack(id: ModuleId, n: number): void {
    const next = { ...this.pack };
    if (n > 0) next[id] = n;
    else delete next[id];
    this.pack = next;
    this.render();
  }
}
