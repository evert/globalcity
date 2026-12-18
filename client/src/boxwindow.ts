// Box window (Alt+drag on the map, Option+drag on a Mac): drag a box over the map and a popup opens right over it, the size of
// the box, showing the map alone (?bare=...): the same tiles at the same zoom. The box grows outwards to whole tiles.
// A window can't place itself exactly when opened (the browser's own title and address bar), so the popup moves and
// sizes itself once it is up, from the screen rectangle in its address. (Wayland lets no page place a window: there it
// only gets the size.)
import { WORLD_W, WORLD_H } from '@globalcity/shared';
import type { Renderer } from './renderer.ts';

/** A box smaller than this (CSS px, either way) is a click: no window. */
const MIN_DRAG_PX = 4;
/** How long the popup keeps putting its view back after its size changes (the window manager may resize it late). */
const SETTLE_MS = 2_000;

/** A box on the map, whole tiles: [x0, x1) x [y0, y1). */
export interface TileBox {
  x0: number;
  y0: number;
  x1: number;
  y1: number;
}

/** The tiles a box drawn from screen point a to b (CSS px) covers, outwards to whole tiles, within the world. */
export function tileBox(toTile: (x: number, y: number) => { x: number; y: number }, a: { x: number; y: number }, b: { x: number; y: number }): TileBox {
  const p = toTile(Math.min(a.x, b.x), Math.min(a.y, b.y)),
    q = toTile(Math.max(a.x, b.x), Math.max(a.y, b.y));
  const clampX = (v: number): number => Math.max(0, Math.min(WORLD_W, v)),
    clampY = (v: number): number => Math.max(0, Math.min(WORLD_H, v));
  // (a tiny epsilon: a box edge on a tile's edge doesn't take in the tile beyond it)
  const x0 = clampX(Math.floor(p.x + 1e-9)),
    y0 = clampY(Math.floor(p.y + 1e-9)),
    x1 = clampX(Math.ceil(q.x - 1e-9)),
    y1 = clampY(Math.ceil(q.y - 1e-9));
  return { x0, y0, x1: Math.max(x1, x0 + 1), y1: Math.max(y1, y0 + 1) };
}

/** Where the popup is to be and what it shows: its page's top-left corner on the screen and its size (screen px), and
 *  the map's middle (tiles) and zoom. */
export interface BareView {
  left: number;
  top: number;
  width: number;
  height: number;
  x: number;
  y: number;
  zoom: number;
}

/** The ?bare=... value for a view, and back. */
export const bareParam = (v: BareView): string => [v.left, v.top, v.width, v.height].map((n) => Math.round(n)).join(',');
export function readBare(search: string): { left: number; top: number; width: number; height: number } | null {
  const s = new URLSearchParams(search).get('bare');
  if (s === null) return null;
  const n = s.split(',').map(Number);
  if (n.length !== 4 || !n.every(Number.isFinite) || n[2] <= 0 || n[3] <= 0) return { left: NaN, top: NaN, width: 0, height: 0 };
  return { left: n[0], top: n[1], width: n[2], height: n[3] };
}

/** Where this window's page starts on the screen: past the browser's frame and bars (on top, as they nearly always are). */
function pageOrigin(): { x: number; y: number } {
  return { x: window.screenX + (window.outerWidth - window.innerWidth) / 2, y: window.screenY + (window.outerHeight - window.innerHeight) };
}

/** The address of the popup for a view: this page's, with ?bare=... and the camera in the hash, unrounded. */
export function bareAddress(v: BareView, at: { pathname: string; search: string } = location): string {
  const q = new URLSearchParams(at.search);
  q.set('bare', bareParam(v));
  return `${at.pathname}?${q.toString().replace(/%2C/g, ',')}#x=${v.x}&y=${v.y}&z=${v.zoom}`;
}

/** The box drawing, on the map page: an Alt+drag on the map draws one box, then the popup. (Not Ctrl: Firefox opens a
 *  tab for a window opened on a Ctrl+click; nor Shift: a whole browser window.) */
export class BoxWindow {
  private overlay: HTMLDivElement | null = null;
  private box: HTMLDivElement | null = null;
  private from: { x: number; y: number } | null = null;

  private constructor(
    private readonly renderer: Renderer,
    /** false: not now (no map to look at) */
    private readonly canStart: () => boolean,
  ) {
    // (before the map's own handlers: an Alt+drag neither pans nor builds)
    window.addEventListener('pointerdown', this.onMapDown, true);
  }

  /** Alt+drag on the map from now on. */
  static attach(renderer: Renderer, canStart: () => boolean): BoxWindow {
    return new BoxWindow(renderer, canStart);
  }

  get active(): boolean {
    return this.overlay !== null;
  }

  private onMapDown = (e: PointerEvent): void => {
    if (e.target !== this.renderer.canvas || e.button !== 0 || e.pointerType === 'touch' || !e.altKey) return;
    if (this.active || !this.canStart()) return;
    e.preventDefault();
    e.stopImmediatePropagation();
    this.start();
    this.onDown(e);
  };

  private start(): void {
    const o = document.createElement('div');
    o.id = 'boxWindow';
    const b = document.createElement('div');
    b.className = 'bw-box';
    b.hidden = true;
    o.append(b);
    o.addEventListener('contextmenu', (e) => e.preventDefault());
    o.addEventListener('pointermove', this.onMove);
    o.addEventListener('pointerup', this.onUp);
    o.addEventListener('pointercancel', () => this.stop());
    window.addEventListener('keydown', this.onKey, true);
    document.body.append(o);
    this.overlay = o;
    this.box = b;
  }

  stop(): void {
    this.overlay?.remove();
    this.overlay = this.box = this.from = null;
    window.removeEventListener('keydown', this.onKey, true);
  }

  private onKey = (e: KeyboardEvent): void => {
    if (e.key !== 'Escape') return;
    e.preventDefault();
    e.stopPropagation();
    this.stop();
  };

  private onDown = (e: PointerEvent): void => {
    if (e.button !== 0) return this.stop();
    try {
      this.overlay?.setPointerCapture(e.pointerId);
    } catch {
      // (the pointer is up already)
    }
    this.from = { x: e.clientX, y: e.clientY };
    this.show({ x: e.clientX, y: e.clientY });
  };

  private onMove = (e: PointerEvent): void => {
    if (this.from) this.show({ x: e.clientX, y: e.clientY });
  };

  private onUp = (e: PointerEvent): void => {
    const a = this.from;
    if (!a) return;
    const b = { x: e.clientX, y: e.clientY };
    this.stop();
    if (Math.abs(b.x - a.x) < MIN_DRAG_PX && Math.abs(b.y - a.y) < MIN_DRAG_PX) return;
    const v = this.viewOf(a, b);
    const at = pageOrigin();
    v.left += at.x;
    v.top += at.y;
    // (left and top place the window's frame, not its page: the popup moves itself the rest of the way)
    window.open(
      bareAddress(v),
      '_blank',
      `popup,width=${Math.round(v.width)},height=${Math.round(v.height)},left=${Math.round(v.left)},top=${Math.round(v.top)}`,
    );
  };

  /** The box from a to b on the page, whole tiles: where it is on the page (CSS px) and the camera that shows it. */
  private viewOf(a: { x: number; y: number }, b: { x: number; y: number }): BareView {
    const r = this.renderer;
    const t = tileBox((x, y) => r.screenToTile(x, y), a, b);
    const p = r.tileToScreen(t.x0, t.y0),
      q = r.tileToScreen(t.x1, t.y1);
    return { left: p.x, top: p.y, width: q.x - p.x, height: q.y - p.y, x: (t.x0 + t.x1) / 2, y: (t.y0 + t.y1) / 2, zoom: r.cam.zoom };
  }

  private show(to: { x: number; y: number }): void {
    if (!this.from || !this.box) return;
    const v = this.viewOf(this.from, to);
    Object.assign(this.box.style, { left: `${v.left}px`, top: `${v.top}px`, width: `${v.width}px`, height: `${v.height}px` });
    this.box.hidden = false;
  }
}

/** In the popup (?bare=...): the map alone, the window moved and sized to the box, the view kept on it meanwhile. */
export function startBare(
  renderer: Renderer,
  want: { left: number; top: number; width: number; height: number },
  view: { x: number; y: number; z: number } | null,
): void {
  document.body.classList.add('bare');
  const placed = Number.isFinite(want.left);
  const fit = (): void => {
    if (!placed) return;
    try {
      window.resizeBy(Math.round(want.width - window.innerWidth), Math.round(want.height - window.innerHeight));
      const at = pageOrigin();
      window.moveBy(Math.round(want.left - at.x), Math.round(want.top - at.y));
    } catch {
      // (a window the page didn't open, or a browser that won't: it stays where it is)
    }
  };
  fit();
  setTimeout(fit, 300);
  if (!view) return;
  const until = performance.now() + SETTLE_MS;
  const keep = (): void => {
    if (performance.now() > until) return window.removeEventListener('resize', keep);
    renderer.resizeToWindow();
    renderer.setCamera(view.x, view.y, view.z);
  };
  window.addEventListener('resize', keep);
}
