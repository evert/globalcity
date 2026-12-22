// The goods market's dialog, opened from my seaport or Grand Central: what the cities I'm linked with sell and what I
// do, the network we trade over, and what is on its way (shared/src/trade.ts, server/src/market.ts).
import {
  GOODS,
  MARKET_GOOD_IDS,
  configuredSize,
  copy,
  shipmentArrives,
  shipmentAt,
  type ClientMsg,
  type GoodId,
  type MarketInfo,
  type MarketOffer,
  type Shipment,
} from '@globalcity/shared';
import type { MapTileLayer } from './maptiles.ts';
import { fmtDuration } from './moonui.ts';
import type { Panels } from './panels.ts';
import type { AppState } from './state.ts';
import { lbSwatch } from './statsui.ts';
import { TRADE_COLOR } from './tradecraft.ts';

const T = copy.market;
type Tab = 'market' | 'network' | 'transit';
const TABS: readonly Tab[] = ['market', 'network', 'transit'];
/** While it is open it asks for the market this often. */
const ASK_MS = 5000;
const money = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
/** About how long, to the minute. */
const about = (ms: number): string => fmtDuration(ms < 60_000 ? ms : Math.round(ms / 60_000) * 60_000);
/** `kg` in whole steps, never more than there is. */
const inSteps = (kg: number, id: GoodId): number => Math.floor(kg / GOODS[id].step + 1e-6) / Math.round(1 / GOODS[id].step);

function el<K extends keyof HTMLElementTagNameMap>(tag: K, cls = '', ...kids: (Node | string)[]): HTMLElementTagNameMap[K] {
  const e = document.createElement(tag);
  if (cls) e.className = cls;
  e.append(...kids);
  return e;
}
function button(cls: string, label: string, run: () => void): HTMLButtonElement {
  const b = el('button', cls, label);
  b.type = 'button';
  b.onclick = run;
  return b;
}
function numberField(label: string, step: string): { row: HTMLElement; label: HTMLElement; input: HTMLInputElement } {
  const input = el('input', 'mk-num');
  input.type = 'number';
  input.min = step;
  input.step = step;
  input.inputMode = 'decimal';
  const name = el('span', 'muted small', label);
  return { row: el('label', 'mk-field', name, input), label: name, input };
}

/** The trade map zooms in to this many CSS px a tile. */
const MAP_MOST = 6;

export interface MarketHost {
  state: AppState;
  panels: Panels;
  send(m: ClientMsg): void;
  /** what is on its way, and the server's clock */
  shipments(): { list: readonly Shipment[]; now: number };
  /** follow a shipment's train or ship on the map; false: it can't be */
  follow(id: string): boolean;
  mapTiles(): MapTileLayer;
}

export class MarketPanel {
  readonly root: HTMLElement;
  private tab: Tab = 'market';
  private info: MarketInfo | null = null;
  private readonly tabBtns = new Map<Tab, HTMLButtonElement>();
  private readonly views: Record<Tab, HTMLElement>;
  private readonly offers = el('div', 'mk-offers');
  private readonly stock = el('div', 'mk-stock');
  private readonly canvas = el('canvas', 'mk-map');
  /** the map as moved or zoomed by hand: its middle (tiles), and how many times the scale all of it fits at; null: all of it */
  private look: { x: number; y: number; zoom: number } | null = null;
  /** ...as last drawn: its middle, and device px a tile, now and with all of it in sight */
  private shown = { x: 0, y: 0, k: 1, fit: 1 };
  private readonly cityList = el('div', 'mk-cities');
  private readonly why = el('div', 'mk-why');
  private readonly sellGood = el('select', 'mk-good');
  private readonly sellKg = numberField(T.amountIn(GOODS.he3.unit), String(GOODS.he3.step));
  private readonly sellPrice = numberField(T.pricePer(GOODS.he3.unit), '1');
  private readonly sellTotal = el('span', 'muted small mk-total');
  /** the offer being bought from, and its form (kept as the list is drawn again, so typing isn't lost) */
  private buying: { id: string; form: HTMLElement; input: HTMLInputElement; refresh: () => void } | null = null;
  private timer: ReturnType<typeof setInterval> | null = null;
  private ticks = 0;

  constructor(private readonly host: MarketHost) {
    const close = button('btn ghost round close', '×', () => host.panels.close(this.root));
    const tabs = el('div', 'world-tabs');
    tabs.setAttribute('role', 'tablist');
    for (const t of TABS) {
      const b = button('btn world-tab', T.tabs[t], () => this.show(t));
      b.setAttribute('role', 'tab');
      this.tabBtns.set(t, b);
      tabs.append(b);
    }
    this.sellGood.append(...MARKET_GOOD_IDS.map((id) => new Option(GOODS[id].name, id)));
    this.sellGood.classList.toggle('hidden', MARKET_GOOD_IDS.length < 2);
    this.sellGood.onchange = () => this.refreshSell();
    for (const f of [this.sellKg.input, this.sellPrice.input]) f.oninput = () => this.refreshSell();
    const sell = el('form', 'mk-form', this.sellGood, this.sellKg.row, this.sellPrice.row, el('button', 'btn primary', T.offer), this.sellTotal);
    sell.onsubmit = (e) => {
      e.preventDefault();
      host.send({
        t: 'marketOffer',
        good: this.sellGood.value as GoodId,
        kg: Number(this.sellKg.input.value),
        price: Math.round(Number(this.sellPrice.input.value)),
      });
      this.sellKg.input.value = '';
      this.refreshSell();
    };
    this.views = {
      market: el('div', 'mk-view', this.stock, this.offers, el('h3', '', T.sell), sell),
      network: el('div', 'mk-view', this.why, this.canvas, this.cityList),
      transit: el('div', 'mk-view'),
    };
    this.root = el('div', 'panel card hidden', close, el('div', 'lb-title', el('h2', '', T.title)), tabs, ...TABS.map((t) => this.views[t]));
    this.root.id = 'marketPanel';
    host.panels.register(this.root, { onClose: () => this.stop() });
    this.steerMap();
    this.show('market');
  }

  /** The dock's Market. */
  toggle(): void {
    if (this.host.panels.isOpen(this.root)) this.host.panels.close(this.root);
    else this.open();
  }
  open(): void {
    this.host.panels.open(this.root);
    if (!this.host.panels.isOpen(this.root)) return;
    this.host.send({ t: 'market' });
    this.look = null;
    this.stop();
    this.timer = setInterval(() => {
      if (++this.ticks % (ASK_MS / 1000) === 0) this.host.send({ t: 'market' });
      if (this.tab === 'transit') this.renderTransit();
      if (this.tab === 'network') this.drawMap();
    }, 1000);
    this.render();
  }
  private stop(): void {
    if (this.timer) clearInterval(this.timer);
    this.timer = null;
    this.buying = null;
  }
  set(info: MarketInfo): void {
    this.info = info;
    if (this.host.panels.isOpen(this.root)) this.render();
  }

  private show(t: Tab): void {
    this.tab = t;
    for (const [k, b] of this.tabBtns) {
      b.classList.toggle('selected', k === t);
      b.setAttribute('aria-selected', String(k === t));
      this.views[k].classList.toggle('hidden', k !== t);
    }
    this.render();
  }

  private render(): void {
    if (!this.info) return;
    if (this.tab === 'market') this.renderMarket(this.info);
    else if (this.tab === 'network') this.renderNetwork(this.info);
    else this.renderTransit();
  }

  // ---- buying and selling ----
  private renderMarket(m: MarketInfo): void {
    const made = this.host.state.stats?.made;
    this.stock.replaceChildren(
      ...MARKET_GOOD_IDS.map((id) =>
        el(
          'div',
          '',
          el('b', '', `${GOODS[id].icon} ${GOODS[id].name}`),
          ' ',
          el(
            'span',
            'muted',
            [T.inStock(GOODS[id].fmt(m.stock[id] ?? 0)), ...(made?.[id]?.day ? [T.makes(GOODS[id].fmt(made[id]!.day))] : [])].join(' · '),
          ),
        ),
      ),
    );
    if (this.buying && !m.offers.some((o) => o.id === this.buying!.id)) this.buying = null;
    // (the form stays in the page while the rows round it are made again: a field keeps its focus)
    const keep = this.buying?.form,
      rows = m.offers.flatMap((o) => (this.buying?.id === o.id ? [this.offerRow(o), keep!] : [this.offerRow(o)]));
    const next = rows.length ? rows : [el('p', 'muted', m.why.length ? this.whyText(m) : T.noOffers)];
    const focus = keep?.contains(document.activeElement) ? (document.activeElement as HTMLElement) : null;
    this.offers.replaceChildren(...next);
    focus?.focus();
    this.buying?.refresh();
    this.refreshSell();
  }
  private offerRow(o: MarketOffer): HTMLElement {
    const mine = o.sellerId === this.host.state.me?.id,
      good = GOODS[o.good];
    const name = el(
      'span',
      'name',
      el('span', 'city', mine ? T.yourOffer : o.cityName),
      el('span', 'mayor muted', mine ? '' : `${o.mayor} · ${T.travel(about(o.ms ?? 0))}`),
    );
    name.style.color = o.color;
    const go = mine
      ? button('btn small', T.cancel, () => this.host.send({ t: 'marketCancel', id: o.id }))
      : button(`btn small${this.buying?.id === o.id ? ' active' : ' primary'}`, T.buy, () => this.pick(o));
    return el(
      'div',
      `lb-row mk-row${mine ? ' me' : ''}`,
      lbSwatch(o.color),
      name,
      el('span', 'mk-amt', `${MARKET_GOOD_IDS.length > 1 ? `${good.icon} ` : ''}${good.fmt(o.kg)}`),
      el('span', 'mk-price', T.per(money(o.price), good.unit)),
      go,
    );
  }
  private pick(o: MarketOffer): void {
    if (this.buying?.id === o.id) this.buying = null;
    else {
      const f = numberField(T.amountIn(GOODS[o.good].unit), String(GOODS[o.good].step));
      const most = (): number => {
        const now = this.info?.offers.find((x) => x.id === o.id) ?? o;
        return Math.max(0, inSteps(Math.min(now.kg, this.info?.room[o.good] ?? 0, this.host.state.funds / o.price), o.good));
      };
      const total = el('span', 'muted small mk-total'),
        go = el('button', 'btn primary', T.buy);
      const refresh = (): void => {
        const kg = Number(f.input.value);
        total.textContent = kg > 0 ? T.total(money(kg * o.price)) : '';
        go.disabled = !(kg > 0) || kg > most() + 1e-9;
      };
      f.input.value = String(most() || '');
      f.input.oninput = refresh;
      const form = el('form', 'mk-form mk-buy', f.row, go, total);
      form.onsubmit = (e) => {
        e.preventDefault();
        this.host.send({ t: 'marketBuy', id: o.id, kg: Number(f.input.value) });
        this.buying = null;
      };
      this.buying = { id: o.id, form, input: f.input, refresh };
    }
    this.render();
    this.buying?.input.focus();
  }
  private refreshSell(): void {
    const id = this.sellGood.value as GoodId,
      have = inSteps(this.info?.stock[id] ?? 0, id),
      kg = Number(this.sellKg.input.value),
      price = Number(this.sellPrice.input.value);
    const { unit, step } = GOODS[id];
    this.sellKg.label.textContent = T.amountIn(unit);
    this.sellPrice.label.textContent = T.pricePer(unit);
    this.sellKg.input.step = this.sellKg.input.min = String(step);
    this.sellKg.input.max = String(have);
    this.sellTotal.textContent = kg > 0 && price > 0 ? T.total(money(kg * price)) : '';
    (this.views.market.querySelector('.mk-form:not(.mk-buy) button') as HTMLButtonElement).disabled = !(kg > 0 && kg <= have + 1e-9 && price >= 1);
  }

  // ---- the network ----
  private whyText(m: MarketInfo): string {
    return m.why.map((w) => T.why[w]).join(' ');
  }
  private renderNetwork(m: MarketInfo): void {
    const none = m.cities.length < 2;
    this.why.replaceChildren(...m.why.map((w) => el('p', '', T.why[w])));
    this.canvas.classList.toggle('hidden', none);
    this.cityList.replaceChildren(
      ...(none ? [] : m.cities.slice(1)).map((c) => {
        const name = el('span', 'name', el('span', 'city', c.cityName), el('span', 'mayor muted', c.mayor));
        name.style.color = c.color;
        return el('div', 'lb-row mk-city', lbSwatch(c.color), name, el('span', 'muted small', T.travel(about(c.ms))));
      }),
    );
    if (!none) this.drawMap();
  }
  /** The map is dragged about, zoomed by wheel or pinch, and shows all of it again on a double click. */
  private steerMap(): void {
    const c = this.canvas,
      fingers = new Map<number, { x: number; y: number }>();
    /** a place on the canvas, device px from its middle */
    const at = (e: MouseEvent): { x: number; y: number } => {
      const r = c.getBoundingClientRect(),
        d = c.width / (r.width || 1);
      return { x: (e.clientX - r.left) * d - c.width / 2, y: (e.clientY - r.top) * d - c.height / 2 };
    };
    /** What was at `from` goes to `to`, `by` times as large. */
    const move = (from: { x: number; y: number }, to: { x: number; y: number }, by = 1): void => {
      const { x, y, k, fit } = this.shown,
        most = Math.max(1, (MAP_MOST * (window.devicePixelRatio || 1)) / fit),
        zoom = Math.min(most, Math.max(1, (k / fit) * by)),
        next = fit * zoom,
        { w, h } = configuredSize();
      this.look = {
        x: Math.min(1.5 * w, Math.max(-0.5 * w, x + from.x / k - to.x / next)),
        y: Math.min(h, Math.max(0, y + from.y / k - to.y / next)),
        zoom,
      };
      this.drawMap();
    };
    const middle = (): { x: number; y: number; far: number } => {
      const [a, b = a] = [...fingers.values()];
      return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2, far: Math.hypot(a.x - b.x, a.y - b.y) };
    };
    c.addEventListener(
      'wheel',
      (e) => {
        e.preventDefault();
        const px = e.deltaY * (e.deltaMode === 1 ? 33 : e.deltaMode === 2 ? 400 : 1);
        move(at(e), at(e), Math.exp(-Math.max(-300, Math.min(300, px)) * 0.002));
      },
      { passive: false },
    );
    c.addEventListener('pointerdown', (e) => {
      if (e.button !== 0 || fingers.size === 2) return;
      c.setPointerCapture(e.pointerId);
      fingers.set(e.pointerId, at(e));
      c.classList.add('drag');
    });
    c.addEventListener('pointermove', (e) => {
      if (!fingers.has(e.pointerId)) return;
      const was = middle();
      fingers.set(e.pointerId, at(e));
      const now = middle();
      move(was, now, was.far && now.far ? now.far / was.far : 1);
    });
    const up = (e: PointerEvent): void => {
      fingers.delete(e.pointerId);
      c.classList.toggle('drag', fingers.size > 0);
    };
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('dblclick', () => {
      this.look = null;
      this.drawMap();
    });
  }
  /** The map with the ways there on it, and the cities. */
  private drawMap(): void {
    const m = this.info,
      c = this.canvas;
    if (!m || m.cities.length < 2 || !c.clientWidth) return;
    const dpr = window.devicePixelRatio || 1,
      W = Math.round(c.clientWidth * dpr),
      H = Math.round(c.clientHeight * dpr);
    if (c.width !== W || c.height !== H) Object.assign(c, { width: W, height: H });
    const g = c.getContext('2d')!;
    // all of it in sight, with room for the names (a ship's line runs on past the world's edge: the map repeats there)
    const world = configuredSize().w;
    const xs = [...m.links.flatMap((l) => l.pts.filter((_, i) => i % 2 === 0)), ...m.cities.map((q) => q.x)],
      ys = [...m.links.flatMap((l) => l.pts.filter((_, i) => i % 2 === 1)), ...m.cities.map((q) => q.y)];
    const span = (v: readonly number[]): [number, number] =>
      v.reduce<[number, number]>(([lo, hi], n) => [Math.min(lo, n), Math.max(hi, n)], [Infinity, -Infinity]);
    const [x0, x1] = span(xs),
      [y0, y1] = span(ys);
    const pad = 44 * dpr;
    const fit = Math.min((W - 2 * pad) / Math.max(1, x1 - x0), (H - 2 * pad) / Math.max(1, y1 - y0), 1.5 * dpr); // device px a tile
    const { x: mx, y: my, zoom } = this.look ?? { x: (x0 + x1) / 2, y: (y0 + y1) / 2, zoom: 1 },
      k = fit * zoom;
    this.shown = { x: mx, y: my, k, fit };
    const ox = W / 2 - mx * k,
      oy = H / 2 - my * k;
    g.fillStyle = '#0c1a33';
    g.fillRect(0, 0, W, H);
    g.imageSmoothingEnabled = k < 1;
    const level = Math.max(0, Math.min(5, Math.round(Math.log2(1 / k))));
    const tiles = this.host.mapTiles();
    for (const off of [-world, 0, world]) {
      const left = ox + off * k;
      if (left >= W || left + world * k <= 0) continue;
      tiles.draw(g, 'day', level, { x: (tx) => left + tx * k, y: (ty) => oy + ty * k }, 0, 0, W, H);
    }
    g.fillStyle = 'rgba(6,10,20,0.45)';
    g.fillRect(0, 0, W, H);
    g.lineJoin = 'round';
    for (const l of m.links) {
      const path = new Path2D();
      for (let i = 0; i < l.pts.length; i += 2) path.lineTo(ox + l.pts[i] * k, oy + l.pts[i + 1] * k);
      g.setLineDash([]);
      g.strokeStyle = 'rgba(0,0,0,0.6)';
      g.lineWidth = 4 * dpr;
      g.stroke(path);
      g.strokeStyle = l.mode === 'rail' ? TRADE_COLOR : '#8fd0ff';
      g.lineWidth = 2 * dpr;
      if (l.mode === 'sea') g.setLineDash([6 * dpr, 4 * dpr]);
      g.stroke(path);
    }
    g.setLineDash([]);
    g.font = `600 ${Math.round(12 * dpr)}px system-ui, sans-serif`;
    g.textBaseline = 'middle';
    // (a name that would lie over another is left out: the list below has them all)
    const taken: [number, number, number, number][] = [];
    for (const q of m.cities) {
      const x = ox + q.x * k,
        y = oy + q.y * k,
        r = (q.ms === 0 ? 6 : 5) * dpr;
      g.beginPath();
      g.arc(x, y, r, 0, Math.PI * 2);
      g.fillStyle = q.color;
      g.fill();
      g.lineWidth = 2 * dpr;
      g.strokeStyle = q.ms === 0 ? '#fff' : '#000';
      g.stroke();
      const label = q.ms === 0 ? T.you : q.cityName,
        w = g.measureText(label).width,
        right = x + r + 5 * dpr + w < W,
        lx = right ? x + r + 5 * dpr : x - r - 5 * dpr - w,
        box: [number, number, number, number] = [lx - 2 * dpr, y - 8 * dpr, lx + w + 2 * dpr, y + 8 * dpr];
      if (taken.some((t) => t[0] < box[2] && box[0] < t[2] && t[1] < box[3] && box[1] < t[3])) continue;
      taken.push(box);
      g.lineWidth = 3 * dpr;
      g.strokeStyle = 'rgba(0,0,0,0.8)';
      g.strokeText(label, lx, y);
      g.fillStyle = '#fff';
      g.fillText(label, lx, y);
    }
    // what each kind of line is
    let lx = 10 * dpr;
    const ly = H - 12 * dpr;
    for (const mode of ['rail', 'sea'] as const) {
      if (!m.links.some((l) => l.mode === mode)) continue;
      g.strokeStyle = mode === 'rail' ? TRADE_COLOR : '#8fd0ff';
      g.lineWidth = 2 * dpr;
      g.setLineDash(mode === 'sea' ? [6 * dpr, 4 * dpr] : []);
      g.beginPath();
      g.moveTo(lx, ly);
      g.lineTo(lx + 22 * dpr, ly);
      g.stroke();
      const label = mode === 'rail' ? T.byRail : T.bySea;
      g.fillStyle = '#fff';
      g.fillText(label, lx + 28 * dpr, ly);
      lx += 28 * dpr + g.measureText(label).width + 16 * dpr;
    }
    g.setLineDash([]);
  }

  // ---- on the way ----
  private renderTransit(): void {
    const me = this.host.state.me?.id,
      { list, now } = this.host.shipments();
    const mine = list.filter((s) => (s.toId === me || s.fromId === me) && shipmentArrives(s) > now).sort((a, b) => shipmentArrives(a) - shipmentArrives(b));
    // (drawn again every second: the row with the focus keeps it)
    const focused = (document.activeElement as HTMLElement | null)?.closest<HTMLElement>('.mk-ship')?.dataset.id;
    this.views.transit.replaceChildren(
      ...(mine.length
        ? mine.map((s) => {
            const good = GOODS[s.good],
              at = shipmentAt(s, now),
              start = s.legs[0].depart,
              bar = el('div', 'mk-bar', el('i'));
            (bar.firstElementChild as HTMLElement).style.width = `${(((now - start) / (shipmentArrives(s) - start)) * 100).toFixed(1)}%`;
            return this.shipRow(
              s,
              el('div', 'mk-ship-top', el('b', '', `${good.icon} ${good.fmt(s.kg)}`), ` ${s.toId === me ? T.from(s.fromCity) : T.to(s.toCity)}`),
              bar,
              el(
                'div',
                'muted small',
                [at ? (at.leg.mode === 'rail' ? T.train : T.ship) : '', T.arrivesIn(about(shipmentArrives(s) - now))].filter(Boolean).join(' · '),
              ),
            );
          })
        : [el('p', 'muted', T.nothingInTransit)]),
    );
    if (focused) this.views.transit.querySelector<HTMLElement>(`.mk-ship[data-id="${CSS.escape(focused)}"]`)?.focus();
  }
  /** A shipment's row: a click follows its train or ship on the map. */
  private shipRow(s: Shipment, ...kids: HTMLElement[]): HTMLElement {
    const row = el('div', 'mk-ship clickable', ...kids);
    row.dataset.id = s.id;
    row.tabIndex = 0;
    row.setAttribute('role', 'button');
    row.title = T.follow;
    const go = (): void => {
      if (this.host.follow(s.id)) this.host.panels.close(this.root);
    };
    row.onclick = go;
    row.onkeydown = (e) => {
      if (e.key !== 'Enter' && e.key !== ' ') return;
      e.preventDefault();
      go();
    };
    return row;
  }
}
