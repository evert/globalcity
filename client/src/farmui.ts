// Playing my farm (docs/farms.md): the same map, kept to its land and a little round it (fence.ts), with the farm's
// tools, panels and views in the place of a city's. What is asked of the server goes through Actions.farm.
import {
  ANIMALS,
  CROPS,
  CROP_INDEX,
  FARM_COST,
  FARM_FIELDS_MAX,
  FARM_HA,
  FARM_N,
  FARM_PLAN_MAX,
  FARM_TRACTORS_MAX,
  FARM_VIEWS,
  FARM_W,
  FARM_YEAR,
  LOTS_X,
  LOT_H,
  LOT_W,
  TOOLS,
  copy,
  farmThingName,
  isFarmThing,
  stageNeeds,
  type FarmField,
  type FarmHerd,
  type FarmStep,
  type FarmThing,
  type FarmView,
  type ToolId,
} from '@globalcity/shared';
import type { Actions } from './actions.ts';
import { versioned } from './assets.ts';
import { bar, button, elc } from './dom.ts';
import { inGreen } from './farmart.ts';
import { farmToolCost, type FarmModel } from './farm.ts';
import { farmFence } from './fence.ts';
import type { ToolIcons } from './icons.ts';
import { addShortcuts } from './keys.ts';
import type { Panels } from './panels.ts';
import type { Renderer } from './renderer.ts';
import type { AppState } from './state.ts';
import { toolGrip } from './toolgrip.ts';
import { uiIcon } from './uiicons.ts';

const C = copy.farm;
const TOOL_IDS: readonly ToolId[] = ['query', 'bulldozer', 'field', 'pasture', 'unfield', 'track', 'road', 'silo', 'cowbarn', 'pump'];
const NAMES: Partial<Record<ToolId, string>> = {
  field: C.tools.field,
  pasture: C.tools.pasture,
  unfield: C.tools.unfield,
  track: C.tools.track,
  road: C.tools.road,
  bulldozer: C.tools.bulldozer,
  silo: C.tools.silo,
  cowbarn: C.tools.cowbarn,
  pump: C.tools.pump,
};
const KEYS = 'qbfextrscp';
const nameOf = (id: ToolId): string => NAMES[id] ?? TOOLS[id].name;
/** the map views' icons, as a city's have (overlays.ts OVERLAY_INFO) */
const VIEW_ICONS: Record<FarmView, string> = { farm: '🗺', ground: '⛰', water: '💧', food: '🌱', pests: '🐛' };
const viewName = (v: FarmView): string => (v === 'farm' ? copy.toolbar.overlayBar.normal : C.views[v]);
const MONTH = new Intl.DateTimeFormat('en', { month: 'long', timeZone: 'UTC' });
const money = (n: number): string => `${n < 0 ? '-' : ''}$${Math.abs(Math.round(n)).toLocaleString('en-US')}`;
const tonnes = (n: number): string => (n > 0 && n < 10 ? n.toFixed(1) : Math.round(n).toLocaleString('en-US'));
/** Field `id` as A, B ... Z, AA. */
export const fieldLetter = (id: number): string =>
  (id > 26 ? String.fromCharCode(64 + Math.floor((id - 1) / 26)) : '') + String.fromCharCode(65 + ((id - 1) % 26));
const cropName = (s: FarmStep): string => C.crops[s];

/** a panel of the farm: a field's beside the map, the rest dialogs, opened from the dock (ui.ts) */
export type FarmPanel = 'field' | 'market' | 'cows' | 'tractors' | 'budget';
const CLOVER = CROP_INDEX.clover;
/** a view's colours, for the least and the most of it */
const RAMP: Record<Exclude<FarmView, 'farm'>, readonly [number, number, number][]> = {
  ground: [
    [92, 58, 40],
    [236, 208, 140],
  ],
  water: [
    [222, 190, 130],
    [40, 90, 220],
  ],
  food: [
    [214, 180, 120],
    [30, 130, 40],
  ],
  pests: [
    [60, 120, 60],
    [230, 40, 40],
  ],
};

export interface FarmUiHost {
  state: AppState;
  renderer: Renderer;
  actions: Actions;
  panels: Panels;
  root: HTMLElement;
  icons: ToolIcons;
  measure(): void;
  toast(msg: string): void;
  /** the dock, ☰, and the top bar's plots and Claim: the farm began or stopped, or changed */
  refresh(): void;
  /** the map views' menu open or shut, one choice for cities and farms */
  viewsOpen(): boolean;
  keepViewsOpen(open: boolean): void;
  /** to and from the farm: the globe and what follows the camera let go */
  leaveSky(): void;
  /** to my city's map */
  goCity(): void;
  /** my farm is gone, and there's no city: the first view again */
  goWorld(): void;
}

export class FarmUi {
  private readonly tools = new Map<ToolId, HTMLButtonElement>();
  private readonly toolbar = elc('div');
  private readonly views = elc('div', 'panel');
  private readonly viewToggle = elc('button', 'btn ov-toggle');
  private readonly viewBody = elc('div', 'ov-body');
  private readonly viewBtns = new Map<FarmView, HTMLButtonElement>();
  private readonly cash = elc('span', 'val');
  private readonly sky = elc('span', 'val');
  private readonly side = elc('div', 'panel card hidden');
  private readonly offers = elc('div');
  private view: FarmView = 'farm';
  private shown: FarmPanel = 'field';
  /** a lot for sale that was clicked, till the map moves */
  private picked: number | null = null;
  private field = 0;
  /** the last field asked for, to open when it comes */
  private known = new Set<number>();
  private built = '';
  private live: () => void = () => {};
  private asking = '';
  private readonly heat = document.createElement('canvas');
  private heatOf: unknown = null;
  private askedOn = -1;
  /** the lots owned when the fence was put up */
  private lots = '';

  constructor(private readonly h: FarmUiHost) {
    const { state, renderer, root } = h;
    this.toolbar.id = 'farmToolbar';
    TOOL_IDS.forEach((id) => {
      const icon = elc('canvas', 'icon');
      this.paintIcon(icon, id);
      const b = elc(
        'button',
        'tool',
        icon,
        elc('span', 'key', KEYS[TOOL_IDS.indexOf(id)].toUpperCase()),
        elc('span', 'label', nameOf(id)),
        elc('span', 'cost'),
      );
      b.type = 'button';
      b.dataset.tool = id;
      b.setAttribute('aria-label', nameOf(id));
      b.onclick = () => this.take(id);
      this.tools.set(id, b);
      this.toolbar.append(b);
    });
    toolGrip(this.toolbar, () => h.measure());
    this.views.id = 'farmViews';
    this.viewToggle.type = 'button';
    this.viewToggle.title = copy.toolbar.overlayBar.mapViews;
    this.viewToggle.setAttribute('aria-controls', 'farmViewBody');
    this.viewToggle.onclick = () => {
      const open = !this.views.classList.contains('open');
      h.keepViewsOpen(open);
      this.setViewsOpen(open);
    };
    this.viewBody.id = 'farmViewBody';
    const viewList = elc('div', 'ov-buttons');
    for (const v of FARM_VIEWS) {
      const b = button('btn ov-btn', viewName(v), () => this.setView(v));
      this.viewBtns.set(v, b);
      viewList.append(b);
    }
    this.viewBody.append(viewList);
    this.views.append(this.viewToggle, this.viewBody);
    this.side.id = 'farmSide';
    this.side.append(elc('h2'));
    this.offers.id = 'farmOffers';
    h.panels.register(this.side, { onClose: () => this.closed() });
    root.append(this.toolbar, this.views, this.side, this.offers);
    // (in the top bar, where a city's money and people are)
    const stat = (id: string, ico: string, v: HTMLElement): HTMLElement => {
      const s = elc('div', 'stat', ...(ico ? [elc('span', 'ico', ico)] : []), v);
      s.id = id;
      return s;
    };
    const cash = stat('farmMoney', '💵', this.cash);
    cash.classList.add('clickable');
    cash.onclick = () => this.toggle('budget');
    root.querySelector('#fundsStat')!.before(cash, stat('farmSky', '', this.sky));

    state.on('farm', () => this.changed());
    state.on('tool', () => this.refreshTools());
    renderer.on('camera', () => (this.picked = null));
    renderer.map.on('chunk', () => {
      const f = state.farm;
      if (f && !f.whole && f.landIn()) {
        this.heatOf = null;
        renderer.invalidate();
      }
    });
    addShortcuts(
      ...TOOL_IDS.map((id, k) => ({
        key: KEYS[k],
        priority: 2,
        run: () => {
          if (!state.farming) return false;
          this.take(id);
        },
      })),
      ...['g', 'v', 'h'].map((key) => ({
        key,
        priority: 2,
        run: () => {
          if (!state.farming) return false;
          if (key === 'g') this.look();
          if (key === 'v') {
            const open = FARM_VIEWS.filter((v) => this.opens(v));
            this.setView(open[(open.indexOf(this.view) + 1) % open.length]);
          }
        },
      })),
    );
    if (state.farm !== undefined) this.changed();
  }

  // ---------- to the farm and away ----------
  enter(): void {
    const { state, renderer, root } = this.h,
      f = state.farm;
    if (!f) return;
    if (state.farming) return this.look();
    this.h.leaveSky();
    this.h.panels.closeAll();
    state.farming = true;
    state.setTool('query');
    root.classList.add('farming');
    document.body.classList.add('farming');
    this.setViewsOpen(this.h.viewsOpen());
    this.known = new Set(f.farm.s.fields.map((q) => q.id));
    this.level = -1;
    this.fence();
    renderer.farmOverlay = (g, dx, dy, tile) => this.draw(g, dx, dy, tile);
    this.look(0);
    this.changed();
    state.emit('time', undefined);
    this.h.refresh();
    this.h.measure();
  }
  /** ... and to my city. */
  toCity(): void {
    this.leave();
    this.h.goCity();
  }
  leave(): void {
    const { state, renderer, root } = this.h;
    this.setView('farm');
    this.h.panels.close(this.side);
    state.farming = false;
    state.setTool('query');
    root.classList.remove('farming');
    document.body.classList.remove('farming');
    renderer.farmOverlay = null;
    renderer.setFence(null);
    this.lots = '';
    this.offers.replaceChildren();
    this.built = '';
    state.emit('time', undefined);
    this.h.refresh();
    this.h.measure();
  }
  private fence(): void {
    const f = this.h.state.farm!,
      lots = `${f.cx},${f.cy}:${f.farm.s.lots.join()}`;
    if (lots === this.lots) return;
    this.lots = lots;
    this.h.renderer.setFence(farmFence(f.cx, f.cy, f.farm.s.lots));
  }
  /** To the middle of its land. */
  look(ms = 500): void {
    const { renderer, state } = this.h,
      f = state.farm;
    if (!f) return;
    const { x, y } = f.centre(),
      z = Math.max(renderer.minZoom(), 2);
    if (ms) renderer.flyTo(x, y, z, ms);
    else renderer.setCamera(x, y, z);
  }

  private changed(): void {
    const { state } = this.h,
      f = state.farm;
    this.h.root.classList.toggle('has-farm', !!f);
    if (!f) {
      if (this.h.root.classList.contains('farming')) {
        this.leave();
        this.h.goWorld();
      }
      return;
    }
    // (no city to look after: the farm is all there is)
    if (!state.farming && !state.hasCity) return this.enter();
    if (!state.farming) return;
    this.fence();
    const { s } = f.farm;
    this.cash.textContent = money(s.money);
    this.cash.classList.toggle('bad', s.money < 0);
    const news = s.news[0]?.day > s.day - 10 ? elc('span', 'bad', ` ${C.news[s.news[0].what]}`) : '';
    this.sky.replaceChildren(`${Math.round(s.temp)} °C`, news);
    const added = s.fields.find((q) => !this.known.has(q.id));
    if (this.known.size + 1 === s.fields.length && added) this.pick(added.id);
    this.known = new Set(s.fields.map((q) => q.id));
    // (a connection made anew has forgotten the view)
    if (this.view !== 'farm' && this.view !== 'ground' && !f.view && s.day !== this.askedOn) {
      this.askedOn = s.day;
      this.h.actions.farm({ op: 'view', view: this.view });
    }
    this.refreshTools();
    this.refreshOffers(f);
    this.refreshSide(f);
    this.h.refresh();
    this.h.renderer.invalidate();
  }

  // ---------- land ----------
  /** The lot the top bar offers: the one clicked, else the one in the middle of the screen, as a city's plots. */
  forSale(): number | null {
    const f = this.h.state.farm;
    if (!f) return null;
    if (this.picked !== null && f.farm.canBuyLot(this.picked)) return this.picked;
    const { x, y } = this.h.renderer.cam;
    return f.lotForSale(x, y);
  }
  buyLot(): void {
    const lot = this.forSale();
    if (lot !== null) this.h.actions.farm({ op: 'lot', lot });
  }

  // ---------- tools, views ----------
  private paintIcon(c: HTMLCanvasElement, id: ToolId): void {
    if (id === 'query' || id === 'bulldozer' || id === 'road') return this.h.icons.paint(c, id, 32, {});
    c.width = c.height = 32;
    const img = new Image();
    const [src, x, y, w] =
      id === 'silo'
        ? ['silo', 0, 0, 32]
        : id === 'cowbarn'
          ? ['cowbarn', 0, 0, 48]
          : id === 'pump'
            ? ['pump', 0, 0, 16]
            : id === 'track'
              ? ['track', 5 * 16, 0, 16]
              : id === 'pasture'
                ? ['pasture', 0, 0, 32]
                : id === 'field'
                  ? ['fields', 5 * 64, 0, 16]
                  : ['soil', 0, 0, 16];
    img.onload = () => {
      const g = c.getContext('2d')!;
      g.imageSmoothingEnabled = false;
      g.fillStyle = '#cc7f66';
      g.fillRect(0, 0, 32, 32);
      g.drawImage(img, x as number, y as number, w as number, w as number, 0, 0, 32, 32);
      inGreen(c);
      if (id === 'pasture') {
        const f = new Image();
        // (a corner of its fence)
        f.onload = () => {
          for (const [open, fx, fy] of [
            [9, 0, 0],
            [3, 16, 0],
            [12, 0, 16],
            [6, 16, 16],
          ])
            g.drawImage(f, open * 16, 0, 16, 16, fx, fy, 16, 16);
        };
        f.src = versioned('/assets/farm/fence.png');
      }
      if (id === 'unfield') {
        g.strokeStyle = '#e04030';
        g.lineWidth = 3;
        g.beginPath();
        g.moveTo(8, 8);
        g.lineTo(24, 24);
        g.moveTo(24, 8);
        g.lineTo(8, 24);
        g.stroke();
      }
    };
    img.src = versioned(`/assets/farm/${src}.png`);
  }
  /** Is it open to my farm (farmsteps.ts)? 'next': with the next stage, shown with a lock; else not shown at all. */
  private opens(t: ToolId | FarmStep | FarmView | 'tractor'): boolean {
    return t === 'rest' || (isFarmThing(t) && !!this.h.state.farm?.farm.opens(t));
  }
  private next(t: FarmThing): boolean {
    return !!this.h.state.farm?.farm.ahead?.opens.includes(t);
  }
  private get lock(): string {
    const s = this.h.state.farm?.farm.ahead;
    return s ? C.steps.lock(stageNeeds(s)) : '';
  }
  /** (a phone has no room for it on the button) */
  private sayLock(t: FarmThing): void {
    const s = this.h.state.farm?.farm.ahead;
    if (s) this.h.toast(C.steps.needs(farmThingName(t), stageNeeds(s)));
  }
  private take(id: ToolId): void {
    if (this.opens(id)) this.h.state.setTool(id);
    else if (this.next(id as FarmThing)) this.sayLock(id as FarmThing);
  }
  /** the stage the tools and views were last put out for */
  private level = -1;
  /** Tools and views as they are open: the next stage's greyed with what they need, later ones left out. */
  private refreshStage(level: number): void {
    if (level === this.level) return;
    this.level = level;
    for (const [id, b] of this.tools) {
      const open = this.opens(id),
        cost = farmToolCost(id);
      b.classList.toggle('hidden', !open && !this.next(id as FarmThing));
      b.classList.toggle('locked', !open);
      b.setAttribute('aria-disabled', String(!open));
      b.title = open ? `${nameOf(id)} (${KEYS[TOOL_IDS.indexOf(id)].toUpperCase()})` : `${nameOf(id)}: ${this.lock}`;
      b.querySelector('.cost')!.textContent = !open ? this.lock : cost ? money(cost) : '';
    }
    for (const [v, b] of this.viewBtns) {
      const open = this.opens(v);
      b.classList.toggle('hidden', !open && !this.next(v));
      b.classList.toggle('locked', !open);
      b.setAttribute('aria-disabled', String(!open));
      b.textContent = open ? `${VIEW_ICONS[v]} ${viewName(v)}` : C.steps.lock(viewName(v));
      b.title = open ? '' : this.lock;
    }
    this.h.measure();
  }
  private refreshTools(): void {
    const { state } = this.h,
      f = state.farm;
    if (!state.farming || !f) return;
    this.refreshStage(f.farm.s.level);
    for (const [id, b] of this.tools) {
      b.classList.toggle('selected', state.tool === id);
      b.classList.toggle('poor', this.opens(id) && f.farm.s.money < farmToolCost(id));
    }
    this.tools.get('field')!.disabled = f.farm.s.fields.length >= FARM_FIELDS_MAX;
    this.h.renderer.invalidate();
  }
  setView(v: FarmView): void {
    if (!this.opens(v) && v !== 'farm') return this.next(v) ? this.sayLock(v) : undefined;
    if (v !== this.view) this.h.actions.farm({ op: 'view', view: v });
    this.view = v;
    this.heatOf = null;
    for (const [k, b] of this.viewBtns) b.classList.toggle('active', k === v && v !== 'farm');
    this.nameViews();
    this.h.renderer.invalidate();
  }
  private setViewsOpen(open: boolean): void {
    this.viewBody.classList.toggle('hidden', !open);
    this.views.classList.toggle('open', open);
    this.viewToggle.setAttribute('aria-expanded', String(open));
    this.nameViews();
    this.h.measure();
  }
  /** The menu's button: the view that is on (as ui.ts refreshOverlayToggle). */
  private nameViews(): void {
    const on = this.view !== 'farm';
    this.viewToggle.textContent = `${on ? `${VIEW_ICONS[this.view]} ${viewName(this.view)}` : copy.toolbar.overlayBar.mapViewTitle} ${this.views.classList.contains('open') ? '▴' : '▾'}`;
    this.viewToggle.classList.toggle('active', on);
  }

  // ---------- on the map ----------
  /** Tile (x, y) clicked with Select: a field of mine opens. */
  click(x: number, y: number): boolean {
    const f = this.h.state.farm;
    if (!this.h.state.farming || !f?.has(x, y)) return false;
    const lot = f.lotForSale(x, y);
    if (lot !== null) {
      this.picked = lot;
      this.h.refresh();
      this.h.renderer.invalidate();
    }
    const q = f.fieldAt(x, y);
    if (q) this.pick(q.id);
    else {
      const b = f.farm.buildingAt(f.index(x, y));
      if (!b) {
        this.h.panels.close(this.side);
        return false;
      }
      this.open(b.kind === 'home' ? 'tractors' : b.kind === 'cowbarn' ? 'cows' : 'market');
    }
    return true;
  }
  private draw(g: CanvasRenderingContext2D, dx: (x: number) => number, dy: (y: number) => number, tile: number): void {
    const f = this.h.state.farm;
    if (!f) return;
    const { farm } = f,
      d = this.h.renderer.dpr;
    if (this.view !== 'farm') this.drawView(g, f, dx, dy);
    const edges = (has: (i: number) => boolean): Path2D => {
      const p = new Path2D(),
        inside = (x: number, y: number): boolean => x >= 0 && y >= 0 && x < FARM_W && y < FARM_W && has(y * FARM_W + x);
      // (whole runs of tiles, along each line of the grid)
      for (let y = 0; y <= FARM_W; y++)
        for (let x = 0; x < FARM_W; x++) {
          if (inside(x, y) === inside(x, y - 1)) continue;
          const from = x;
          while (x + 1 < FARM_W && inside(x + 1, y) !== inside(x + 1, y - 1)) x++;
          p.moveTo(dx(f.x0 + from), dy(f.y0 + y));
          p.lineTo(dx(f.x0 + x + 1), dy(f.y0 + y));
        }
      for (let x = 0; x <= FARM_W; x++)
        for (let y = 0; y < FARM_W; y++) {
          if (inside(x, y) === inside(x - 1, y)) continue;
          const from = y;
          while (y + 1 < FARM_W && inside(x, y + 1) !== inside(x - 1, y + 1)) y++;
          p.moveTo(dx(f.x0 + x), dy(f.y0 + from));
          p.lineTo(dx(f.x0 + x), dy(f.y0 + y + 1));
        }
      return p;
    };
    const stroke = (p: Path2D, colour: string, w: number): void => {
      g.lineCap = 'square';
      g.strokeStyle = 'rgba(0,0,0,0.45)';
      g.lineWidth = (w + 2) * d;
      g.stroke(p);
      g.strokeStyle = colour;
      g.lineWidth = w * d;
      g.stroke(p);
    };
    stroke(
      edges((i) => farm.owns(i)),
      this.h.state.me?.color ?? '#ffffff',
      3,
    );
    if (this.field && this.h.panels.isOpen(this.side) && this.shown === 'field')
      stroke(
        edges((i) => farm.t.field[i] === this.field),
        '#ffffff',
        2,
      );
    const label = (text: string, x: number, y: number, colour = '#fff'): void => {
      g.font = `${Math.round(12 * d)}px ui-monospace, Menlo, Consolas, monospace`;
      g.textAlign = 'center';
      g.textBaseline = 'middle';
      const w = g.measureText(text).width + 10 * d;
      g.fillStyle = 'rgba(8,10,16,0.78)';
      g.fillRect(Math.round(x - w / 2), Math.round(y - 9 * d), Math.round(w), Math.round(18 * d));
      g.fillStyle = colour;
      g.fillText(text, x, y);
    };
    const { tool } = this.h.state,
      { plan } = this.h.renderer,
      lot = this.forSale();
    if (lot !== null) {
      const x = f.x0 + (lot % LOTS_X) * LOT_W,
        y = f.y0 + Math.floor(lot / LOTS_X) * LOT_H;
      g.strokeStyle = 'rgba(255,255,255,0.9)';
      g.lineWidth = Math.max(1, 1.5 * d);
      g.setLineDash([6 * d, 4 * d]);
      g.strokeRect(dx(x) + 0.5, dy(y) + 0.5, dx(x + LOT_W) - dx(x) - 1, dy(y + LOT_H) - dy(y) - 1);
      g.setLineDash([]);
    }
    if ((tool === 'field' || tool === 'pasture') && plan?.area) {
      const { x0, y0, x1, y1 } = plan.area,
        { tiles, cost } = f.box({ x: x0, y: y0 }, { x: x1 - 1, y: y1 - 1 }, tool === 'pasture');
      label(
        `${C.field.tiles(tiles, ha(tiles))}${cost ? `, ${money(cost)}` : ''}`,
        dx((x0 + x1) / 2),
        dy(y1) + tile * 0.7 + 4 * d,
        cost > farm.s.money ? '#ff8a8a' : '#fff',
      );
    }
  }
  private drawView(g: CanvasRenderingContext2D, f: FarmModel, dx: (x: number) => number, dy: (y: number) => number): void {
    const { farm } = f,
      of = this.view === 'ground' ? farm : f.view;
    if (!of) return;
    if (this.heatOf !== of) {
      this.heatOf = of;
      const c = this.heat;
      c.width = c.height = FARM_W;
      const hg = c.getContext('2d')!,
        d = hg.createImageData(FARM_W, FARM_W),
        [a, b] = RAMP[this.view as Exclude<FarmView, 'farm'>];
      for (let i = 0; i < FARM_N; i++) {
        if (!farm.owns(i) || farm.ground.wet[i]) continue;
        const v = this.view === 'ground' ? farm.ground.sand[i] : f.view![i] / 255;
        for (let k = 0; k < 3; k++) d.data[i * 4 + k] = a[k] + (b[k] - a[k]) * v;
        d.data[i * 4 + 3] = 190;
      }
      hg.putImageData(d, 0, 0);
    }
    g.imageSmoothingEnabled = false;
    g.drawImage(this.heat, dx(f.x0), dy(f.y0), dx(f.x0 + FARM_W) - dx(f.x0), dy(f.y0 + FARM_W) - dy(f.y0));
  }

  // ---------- the panel at the side ----------
  private pick(id: number): void {
    this.field = id;
    this.open('field');
  }
  toggle(s: FarmPanel): void {
    if (this.h.panels.isOpen(this.side) && this.shown === s) this.h.panels.close(this.side);
    else this.open(s);
  }
  private open(s: FarmPanel): void {
    this.shown = s;
    const beside = s === 'field';
    if (this.side.classList.contains('beside') !== beside) {
      this.side.classList.toggle('beside', beside);
      // (dragged where the other kind was: draggable.ts)
      for (const k of ['left', 'top', 'transform', '--top']) this.side.style.removeProperty(k);
    }
    this.built = '';
    this.asking = '';
    const f = this.h.state.farm;
    if (!f) return;
    this.h.panels.open(this.side);
    this.refreshSide(f);
    this.h.refresh();
    this.h.renderer.invalidate();
  }
  /** The panel that is open (its button in the dock is lit). */
  get panel(): FarmPanel | null {
    return this.h.panels.isOpen(this.side) ? this.shown : null;
  }
  private closed(): void {
    this.field = 0;
    this.h.refresh();
    this.h.renderer.invalidate();
  }
  /** What is open, brought up to date: built again only when it holds something else, so that a menu being picked from
   *  stays. */
  private refreshSide(f: FarmModel): void {
    if (!this.h.panels.isOpen(this.side)) return;
    const { s } = f.farm;
    const q = s.fields.find((o) => o.id === this.field);
    if (this.shown === 'field' && !q) return this.h.panels.close(this.side);
    const key = `${s.level}${
      this.shown === 'field'
        ? JSON.stringify([q!.id, q!.plan, q!.at, q!.log, f.farm.tiles(q!).length, q!.cut])
        : this.shown === 'tractors'
          ? `t${s.tractors.length}`
          : this.shown === 'budget'
            ? `y${s.years.length}${this.asking}`
            : this.shown === 'cows'
              ? `c${s.herds[0].n},${f.farm.stalls(0)}`
              : `m${s.auto.join()}${s.herds[0].n > 0}${this.sellable().join('')}`
    }`;
    if (key !== this.built) {
      this.built = key;
      const close = button('btn ghost round close', '×', () => this.h.panels.close(this.side), false, copy.panels.register.close);
      const [title, ...body] =
        this.shown === 'field'
          ? q!.pasture
            ? this.pastureView(q!)
            : this.fieldView(q!)
          : this.shown === 'market'
            ? this.marketView()
            : this.shown === 'tractors'
              ? this.tractorView()
              : this.shown === 'cows'
                ? this.cowView()
                : this.budgetView();
      this.side.replaceChildren(close, elc('h2', '', title as string), ...(body as Node[]));
    }
    this.live();
  }
  private now = (): FarmModel => this.h.state.farm!;

  private fieldView(q: FarmField): (string | Node)[] {
    const F = C.field,
      { actions, renderer } = this.h,
      id = q.id;
    const send = (plan: FarmStep[], at: number): void => void actions.farm({ op: 'plan', id, plan, at });
    const n = this.now().farm.tiles(q).length;
    const plan = elc('div', 'fm-plan');
    q.plan.forEach((step, k) => {
      const sel = elc('select');
      for (const c of [...CROPS.map((o) => o.id), 'rest'] as FarmStep[]) {
        const open = this.opens(c) || q.plan.includes(c);
        if (!open && !this.next(c as FarmThing)) continue;
        const o = new Option(open ? cropName(c) : C.steps.lock(cropName(c)), c, false, c === step);
        o.disabled = !open;
        sel.append(o);
      }
      sel.onchange = () =>
        send(
          q.plan.map((o, i) => (i === k ? (sel.value as FarmStep) : o)),
          q.at,
        );
      sel.setAttribute('aria-label', `${F.plan} ${k + 1}`);
      const now = button(`fm-year${k === q.at ? ' on' : ''}`, String(k + 1), () => send(q.plan, k));
      now.setAttribute('aria-pressed', String(k === q.at));
      const crop = CROPS[CROP_INDEX[step as keyof typeof CROP_INDEX]];
      plan.append(
        elc(
          'div',
          'fm-step',
          now,
          renderer.farmLayer.icon(step, 24),
          sel,
          elc('span', 'muted small', crop ? F.seed(money(crop.cost)) : ''),
          ...(q.plan.length > 1
            ? [
                button(
                  'btn ghost round',
                  '×',
                  () =>
                    send(
                      q.plan.filter((_, o) => o !== k),
                      q.at > k ? q.at - 1 : q.at,
                    ),
                  false,
                  F.drop,
                ),
              ]
            : []),
        ),
      );
    });
    const add = button('btn', F.add, () => send([...q.plan, 'rest'], q.at), q.plan.length >= FARM_PLAN_MAX);
    const meters = elc('div', 'fm-meters');
    const cut = button('btn', F.cut, () => actions.farm({ op: 'cut', id }));
    const sown = elc('p', 'small');
    this.live = () => {
      const t = this.now().today.get(id),
        f = this.now().farm.s.fields.find((o) => o.id === id),
        month = f && !t?.sown ? this.now().farm.nextSown(f) : null;
      sown.textContent = month === null ? '' : F.sownIn(MONTH.format(Date.UTC(2000, month, 15)));
      sown.hidden = month === null;
      meters.replaceChildren(
        ...(t
          ? [
              ...(t.sown ? [meter(F.growth, t.growth, false), meter(F.health, t.health, t.health < 0.6)] : []),
              meter(F.water, t.water, t.water < 0.25),
              meter(F.food, t.food, t.food < 0.2),
            ]
          : []),
      );
      cut.disabled = !t?.sown || !!q.cut;
    };
    const log = q.log
      .slice(0, 8)
      .map((l) => elc('tr', '', elc('td', 'muted', String(l.year)), elc('td', '', cropName(l.crop)), elc('td', 'num', F.perHa(l.perHa.toFixed(1)))));
    return [
      F.name(fieldLetter(id)),
      elc('p', 'muted small', F.tiles(n, ha(n))),
      sown,
      meters,
      elc('h3', '', F.plan),
      plan,
      elc('div', 'row', add, cut),
      ...(log.length ? [elc('h3', '', F.log), elc('table', 'fm-table', ...log)] : []),
    ];
  }

  private pastureView(q: FarmField): (string | Node)[] {
    const F = C.field,
      n = this.now().farm.tiles(q).length,
      meters = elc('div', 'fm-meters');
    this.live = () => {
      const t = this.now().today.get(q.id);
      if (!t) return;
      meters.replaceChildren(meter(C.pasture.grass, t.growth, t.growth < 0.2), meter(F.water, t.water, t.water < 0.25), meter(F.food, t.food, t.food < 0.2));
    };
    return [C.pasture.name(fieldLetter(q.id)), elc('p', 'muted small', F.tiles(n, ha(n))), meters];
  }

  private cowView(): (string | Node)[] {
    const W = C.cows,
      { actions } = this.h,
      [a] = ANIMALS,
      herd = (): FarmHerd => this.now().farm.s.herds[0],
      room = this.now().farm.stalls(0);
    const meters = elc('div', 'fm-meters'),
      made = elc('span', 'num'),
      stored = elc('span', 'num'),
      row = (name: string, v: HTMLElement): HTMLElement => elc('div', 'fm-meter', elc('span', '', name), v);
    const n = herd().n,
      order = (k: number) => () => actions.farm({ op: 'herd', animal: a.id, n: k });
    const buys = [a.lot, a.lot * 5].map((k) => button('btn', W.buy(k, money(k * a.price)), order(k))),
      sells = n ? [button('btn', W.sell(Math.min(a.lot, n), money(Math.min(a.lot, n) * a.back)), order(-a.lot))] : [];
    this.live = () => {
      const { farm } = this.now(),
        h = herd();
      if (h.n) meters.replaceChildren(meter(W.fed, h.fed, h.fed < 0.6));
      else meters.replaceChildren();
      made.textContent = W.day(tonnes(farm.gives(0)));
      stored.textContent = W.tonnes(tonnes(farm.s.stock[CLOVER]));
      buys.forEach((b, i) => {
        const k = a.lot * (i ? 5 : 1);
        b.disabled = h.n + k > room || farm.s.money < k * a.price;
      });
    };
    return [
      C.bar.cows,
      elc('div', 'fm-herd', uiIcon('cow', 2), elc('span', '', W.count(String(n), String(room)))),
      meters,
      row(W.milk, made),
      row(W.clover, stored),
      elc('div', 'row', ...buys, ...sells),
    ];
  }

  /** The crops the market shows: open ones, and what is grown or stored in any case (by CROPS). */
  private sellable(): number[] {
    const { s } = this.now().farm;
    return CROPS.flatMap((c, k) => (this.opens(c.id) || s.stock[k] >= 0.05 || s.fields.some((q) => q.plan.includes(c.id)) ? [k] : []));
  }

  private marketView(): (string | Node)[] {
    const M = C.market,
      { actions, renderer } = this.h;
    const stored = elc('p', 'muted small');
    const rows = this.sellable().map((k) => {
      const c = CROPS[k];
      const price = elc('span', 'fm-price'),
        line = elc('canvas', 'fm-line'),
        sells = elc('div', 'fm-sells'),
        auto = elc('input');
      auto.type = 'checkbox';
      auto.checked = this.now().farm.s.auto[k];
      auto.onchange = () => actions.farm({ op: 'auto', crop: c.id, on: auto.checked });
      let had = '';
      const live = (): void => {
        const { farm } = this.now(),
          stock = farm.s.stock[k];
        price.textContent = M.perTonne(money(farm.price(k)));
        sparkline(line, [...farm.s.prices[k], farm.price(k)]);
        const loads = stock < 0.05 ? [] : stock > 150 ? [100, stock] : [stock],
          want = loads.map(tonnes).join();
        if (want === had) return;
        had = want;
        sells.replaceChildren(...loads.map((t) => button('btn', M.sell(tonnes(t)), () => actions.farm({ op: 'sell', crop: c.id, tonnes: t }))));
      };
      return {
        live,
        el: elc(
          'div',
          'fm-crop',
          renderer.farmLayer.icon(c.id, 32),
          elc('div', 'fm-name', elc('b', '', cropName(c.id)), price),
          line,
          elc('label', 'small', auto, M.auto),
          sells,
        ),
      };
    });
    // (milk is sold as it comes: a price, and nothing to store)
    const milk = (): (typeof rows)[number] => {
      const price = elc('span', 'fm-price'),
        line = elc('canvas', 'fm-line');
      return {
        live: () => {
          const { farm } = this.now(),
            p = farm.herdPrice(0);
          price.textContent = M.perTonne(money(p));
          sparkline(line, [...farm.s.herds[0].prices, p]);
        },
        el: elc('div', 'fm-crop', uiIcon('cow', 2), elc('div', 'fm-name', elc('b', '', C.cows.milk), price), line),
      };
    };
    if (this.now().farm.s.herds[0].n) rows.unshift(milk());
    this.live = () => {
      const { farm } = this.now();
      stored.textContent = M.stored(tonnes(farm.stored()), tonnes(farm.room()));
      for (const r of rows) r.live();
    };
    return [copy.market.title, stored, ...rows.map((r) => r.el)];
  }

  private tractorView(): (string | Node)[] {
    const T = C.tractors,
      n = this.now().farm.s.tractors.length;
    const open = this.opens('tractor'),
      buy = button('btn primary', open ? T.buy(money(FARM_COST.tractor)) : this.lock, () => this.h.actions.farm({ op: 'tractor' }));
    this.live = () => (buy.disabled = !open || n >= FARM_TRACTORS_MAX || this.now().farm.s.money < FARM_COST.tractor);
    return [C.bar.tractors, elc('p', '', T.count(n)), elc('div', 'row', buy)];
  }

  private budgetView(): (string | Node)[] {
    const G = C.giveUp,
      { s } = this.now().farm;
    const rows = [...s.years]
      .sort((a, b) => b.year - a.year)
      .slice(0, 20)
      .map((y) => elc('tr', '', elc('td', 'muted', String(y.year)), elc('td', `num ${y.made < 0 ? 'bad' : ''}`, money(y.made))));
    const ask = (v: string): void => {
      this.asking = v;
      this.refreshSide(this.now());
    };
    const now = elc('td', 'num');
    this.live = () => {
      const q = this.now().farm.s,
        made = q.money - q.opened + q.invested;
      now.textContent = money(made);
      now.classList.toggle('bad', made < 0);
    };
    const year = Math.floor((s.day + (this.now().farm.place.south ? FARM_YEAR / 2 : 0)) / FARM_YEAR);
    return [
      copy.topbar.topBar.budget,
      elc('table', 'fm-table', elc('tr', '', elc('td', 'muted', String(year)), now), ...rows),
      ...(this.asking
        ? [
            elc('p', '', G.ask),
            elc(
              'div',
              'row',
              button('btn danger', G.yes, () => this.h.actions.farm({ op: 'leave' })),
              button('btn', G.no, () => ask('')),
            ),
          ]
        : [
            elc(
              'div',
              'row',
              button('btn', C.bar.leave, () => ask('leave')),
            ),
          ]),
    ];
  }

  // ---------- cities' offers ----------
  private saleOf = '';
  private refreshOffers(f: FarmModel): void {
    const O = C.offer,
      { actions } = this.h;
    this.offers.replaceChildren(
      ...f.offers.map((o) => {
        const key = `${o.from}:${o.price}`,
          sure = this.saleOf === key;
        const say = (yes: boolean): void => void actions.farm({ op: 'answer', from: o.from, price: o.price, yes });
        const ask = (v: string): void => {
          this.saleOf = v;
          this.refreshOffers(this.now());
        };
        return elc(
          'div',
          'panel fm-offer',
          elc('span', '', sure ? O.sure : O.from(o.city, money(o.price))),
          button('btn primary', O.accept, () => (sure ? say(true) : ask(key))),
          button('btn', sure ? C.giveUp.no : O.refuse, () => (sure ? ask('') : say(false))),
        );
      }),
    );
  }
}
const meter = (name: string, v: number, warn: boolean): HTMLElement => elc('div', 'fm-meter', elc('span', '', name), bar(v, warn));
const ha = (tiles: number): string => Math.round(tiles * FARM_HA).toLocaleString('en-US');

/** A year's prices as a line. */
function sparkline(c: HTMLCanvasElement, v: readonly number[]): void {
  const W = 90,
    H = 28,
    d = Math.min(2, window.devicePixelRatio || 1);
  c.width = W * d;
  c.height = H * d;
  if (v.length < 2) return;
  const g = c.getContext('2d')!,
    lo = Math.min(...v) * 0.97,
    hi = Math.max(...v) * 1.03;
  g.strokeStyle = '#58c4ff';
  g.lineWidth = 1.5 * d;
  g.beginPath();
  v.forEach((p, i) => g.lineTo((i / (v.length - 1)) * W * d, (1 - (p - lo) / (hi - lo)) * H * d));
  g.stroke();
}
/** (its names are the farm's, not a city's) */
export const farmToolName = nameOf;
