// Mouse / touch / keyboard handling for the map canvas.
import type { ToolId } from '@globalcity/shared';
import {
  BUILD_BURST,
  BUILD_RATE_PER_SEC,
  BIG_PARKS,
  CHUNK,
  LOMASK,
  LHPOWER,
  LVPOWER10,
  TOOLS,
  TOOL_ORDER,
  toolHidden,
  WORLD_W,
  inWorld,
  isFarmTool,
  isDirt,
  isRubble,
  isSinkhole,
  isTree,
} from '@globalcity/shared';
import type { Actions } from './actions.ts';
import type { Hit } from './hits.ts';
import { addShortcuts, onControl, type Shortcut } from './keys.ts';
import type { Renderer } from './renderer.ts';
import type { AppState } from './state.ts';

export const PAINT_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>([
  'road',
  'bikelane',
  'rail',
  'wire',
  'pipe',
  'buried',
  'bulldozer',
  'park',
  'track',
  'field',
  'pasture',
  'unfield',
]);
/** Line tools whose drags lock to one axis (hold Shift for freeform). */
export const LINE_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>(['road', 'bikelane', 'rail', 'wire', 'pipe', 'buried', 'track']);
/** Zone tools: a drag draws a box of 3x3 cells (the grid anchored at the drag start) and lays its outline (AREA_TOOLS). */
export const ZONE_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>(['residential', 'commercial', 'industrial']);
const ZONE = 3;
/** Area tools: a drag draws a box from where it started, and the whole box is filled when it is dropped. Zones
 *  draw their box in 3x3 cells and only lay its outline: the ring of zones round the edge, the middle left empty. */
export const AREA_TOOLS: ReadonlySet<ToolId> = new Set<ToolId>(['bulldozer', 'park', 'field', 'pasture', 'unfield', ...ZONE_TOOLS]);
/** An area box is at most this many tiles on a side (a 32x32 fill takes about 25 s at the build pace)... */
const AREA_MAX = 32;
/** ...and a zone box this many zones. */
const ZONE_AREA_MAX = 10;
/** Tiles moved from the drag start before the axis locks. */
const AXIS_LOCK_TILES = 2;

export interface InputHooks {
  /** called when the user clicks with the query tool; (cssX, cssY) is where to show the popover */
  onQueryClick(cssX: number, cssY: number): void;
  /** something drawn over the tiles was clicked (query tool, or anywhere on the world map): its card (hits.ts; a `tile`
   *  hit is a click on its tile, and doesn't come here) */
  onHit(hit: Exclude<Hit, { kind: 'tile' }>, cssX: number, cssY: number): void;
  /** a mission's craft was double-clicked: the camera follows it */
  onFollow(flightId: string): void;
  /** ...or a trade train or ship: the camera follows it (followship.ts) */
  onFollowShipment(id: string): void;
  /** tile (x, y) was clicked: does a panel take it (a Venus landing spot)? Else the tile's card shows */
  onPickTile(x: number, y: number): boolean;
  /** right-click in query mode: turn off the map view (overlay); false when none was on */
  onClearOverlay(): boolean;
  /** G: to what is mine */
  onHome(): void;
  /** called on any gesture that should dismiss popovers */
  onInteract(): void;
  /** touch: a build tool was aimed at a tile (null = cleared); the UI shows a confirm bar */
  onTouchTarget(tile: { x: number; y: number } | null): void;
  /** touch: a drawn line or area waits for confirmation (null = cleared); the UI shows a confirm bar */
  onTouchPlan(plan: TouchPlan | null): void;
}

/** A touch drawing waiting to be confirmed: what it would build and roughly what it costs. */
export interface TouchPlan {
  tool: ToolId;
  count: number;
  cost: number;
}

interface PointerInfo {
  x: number;
  y: number;
  sx: number;
  sy: number;
  button: number;
  type: string;
}
type Mode = 'none' | 'maybe-click' | 'maybe-draw' | 'draw' | 'pan' | 'paint' | 'pinch';

const DRAG_THRESHOLD = 4;
/** css px a finger must move (with a paint or zone tool) before a touch becomes a drawing */
const TOUCH_DRAW_THRESHOLD = 8;
/** The client's own build budget, a little under the server's (BUILD_BURST, BUILD_RATE_PER_SEC), so builds sent as
 *  fast as it allows still arrive within the server's: a drag goes out (and shows) at once, a big fill at the rate. */
const CLIENT_BURST = BUILD_BURST - 10;
const CLIENT_RATE_PER_SEC = BUILD_RATE_PER_SEC - 6;
/** How long the touch cursor (what other players see of a phone player) stays after the finger lifts. */
export const TOUCH_CURSOR_LINGER_MS = 10_000;

export class Input {
  private pointers = new Map<number, PointerInfo>();
  private mode: Mode = 'none';
  private spaceHeld = false;
  private lastPaint: { x: number; y: number } | null = null;
  /** drag start tile and the locked axis for line tools ('h' / 'v' / null = not decided yet) */
  private paintStart: { x: number; y: number } | null = null;
  private axis: 'h' | 'v' | null = null;
  private pinch: { dist: number; zoom: number } | null = null;
  private wheelAcc = 0;
  private lastWheelStep = 0;
  /** builds waiting to be sent; `fill`: part of an area fill, skipped quietly if the rules say no when its turn
   *  comes (nothing to bulldoze, a park on water) */
  private buildQueue: { tool: ToolId; x: number; y: number; fill?: boolean; variant?: number; max?: number }[] = [];
  /** mouse drag with an area tool: the box being drawn (shown through the renderer's plan) */
  private area: { tool: ToolId; tiles: { x: number; y: number; ok: boolean }[] } | null = null;
  /** touch drawing: the tiles drawn so far (or waiting for confirmation), each with whether it can be built; `prices`: a
   *  bulldozer's with a sinkhole in it, which waits on a desktop too, with what each tile costs as the bar shows it */
  private plan: { tool: ToolId; tiles: { x: number; y: number; ok: boolean }[]; prices?: { x: number; y: number; max: number }[] } | null = null;
  /** the mouse went down with a drawing waiting: a click only drops that, as a tap does */
  private dropsPlan = false;
  private planKeys = new Set<number>();
  /** the tile a touch drawing began on */
  private planStart: { x: number; y: number } | null = null;
  /** a finger is drawing right now (a second finger turns it into a pinch and drops the drawing) */
  private drafting = false;
  private buildTimer: ReturnType<typeof setTimeout> | null = null;
  private touchCursorTimer: ReturnType<typeof setTimeout> | null = null;

  constructor(
    readonly renderer: Renderer,
    readonly state: AppState,
    readonly actions: Actions,
    readonly hooks: InputHooks,
  ) {
    this.attach();
    this.addShortcuts();
    state.on('world', () => this.newWorld());
  }

  /** Another world is on the screen: what was being drawn, aimed at or still to be built was for the last one. */
  private newWorld(): void {
    this.buildQueue = [];
    this.cancelDrag();
    this.clearTouchTarget();
    this.state.setTool('query');
  }

  private attach(): void {
    const c = this.renderer.canvas;
    c.style.touchAction = 'none';
    c.addEventListener('pointerdown', this.onPointerDown);
    c.addEventListener('pointermove', this.onPointerMove);
    c.addEventListener('pointerup', this.onPointerUp);
    c.addEventListener('pointercancel', this.onPointerUp);
    // Mouse leaving the canvas clears the hover cursor; a finger lifting also fires pointerleave,
    // but on touch the cursor is the aimed footprint and must stay until confirmed or cancelled.
    c.addEventListener('pointerleave', (e) => {
      if (e.pointerType !== 'touch' && this.pointers.size === 0) this.renderer.setHover(null);
    });
    c.addEventListener('wheel', this.onWheel, { passive: false });
    c.addEventListener('dblclick', this.onDblClick);
    c.addEventListener('contextmenu', (e) => e.preventDefault());
    window.addEventListener('keyup', this.onKeyUp);
    window.addEventListener('blur', () => {
      this.spaceHeld = false;
    });
  }

  /** A click on tile (x, y), or on something whose card is that tile's (hits.ts): a panel's (a Venus landing spot), else
   *  the tile's card (zoomed in). */
  private clickTile(x: number, y: number, cssX: number, cssY: number): void {
    if (this.hooks.onPickTile(x, y) || !this.renderer.isTileMode()) return;
    if (this.actions.query(x, y)) this.hooks.onQueryClick(cssX, cssY);
  }

  private tileAt(cssX: number, cssY: number): { x: number; y: number } {
    const p = this.renderer.screenToTile(cssX, cssY);
    return { x: Math.floor(p.x), y: Math.floor(p.y) };
  }

  private updateHover(cssX: number, cssY: number): void {
    // (Venus' landing squares, and a plot to claim on Mars, are big enough to point at from further out)
    if (!this.renderer.isTileMode() && this.state.here.def.arrivals !== 'venus' && !this.renderer.plotPick) {
      this.renderer.setHover(null);
      return;
    }
    const t = this.tileAt(cssX, cssY);
    this.renderer.setHover(inWorld(t.x, t.y) ? t : null);
  }

  private onPointerDown = (e: PointerEvent): void => {
    const c = this.renderer.canvas;
    try {
      c.setPointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    this.renderer.syncSize(); // a stale canvas size would put this tap on the wrong tile
    this.hooks.onInteract();
    this.pointers.set(e.pointerId, { x: e.clientX, y: e.clientY, sx: e.clientX, sy: e.clientY, button: e.button, type: e.pointerType });
    if (e.pointerType === 'touch' && this.pointers.size === 1) this.touchAt(this.tileAt(e.clientX, e.clientY));
    if (this.pointers.size === 2) {
      const [a, b] = [...this.pointers.values()];
      this.pinch = { dist: Math.hypot(a.x - b.x, a.y - b.y) || 1, zoom: this.renderer.cam.zoom };
      this.mode = 'pinch';
      if (this.drafting) this.clearPlan(); // two fingers move the map: the drawing just started is dropped
      this.flushPaint();
      return;
    }
    if (this.pointers.size > 2) return;
    const tool = this.state.tool;
    const panButton = e.button === 1 || e.button === 2;
    if (e.pointerType === 'touch' && this.renderer.isTileMode() && (PAINT_TOOLS.has(tool) || ZONE_TOOLS.has(tool))) {
      // touch with a paint or zone tool: one finger draws (a tap aims one tile), two fingers move the map
      this.mode = 'maybe-draw';
      this.paintStart = this.tileAt(e.clientX, e.clientY);
      return;
    }
    if (panButton || this.spaceHeld || !this.renderer.isTileMode() || e.pointerType === 'touch' || tool === 'query') {
      // middle button / space: pan at once; right button: pan once dragged, a plain right-click picks the query tool
      this.mode = e.button === 1 || this.spaceHeld ? 'pan' : 'maybe-click';
      return;
    }
    // left button, tile mode, build tool
    this.updateHover(e.clientX, e.clientY);
    const t = this.tileAt(e.clientX, e.clientY);
    if (!inWorld(t.x, t.y)) {
      this.mode = 'none';
      return;
    }
    this.dropsPlan = !!this.plan;
    this.clearPlan();
    if (AREA_TOOLS.has(tool)) {
      this.mode = 'paint';
      this.lastPaint = t;
      this.paintStart = t;
      this.area = { tool, tiles: this.areaTiles(tool, t, t) };
      this.renderer.setPlan(this.areaPlan(tool, this.area.tiles, t, t));
    } else if (PAINT_TOOLS.has(tool)) {
      // road, rail and power lines: laid tile by tile as the pointer moves
      this.mode = 'paint';
      this.lastPaint = t;
      this.paintStart = t;
      this.axis = null;
      this.enqueueBuild(t.x, t.y, true);
    } else {
      this.mode = 'none';
      this.actions.build(tool, t.x, t.y);
    }
  };

  private onPointerMove = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId);
    if (!p) {
      this.updateHover(e.clientX, e.clientY);
      return;
    }
    const dx = e.clientX - p.x,
      dy = e.clientY - p.y;
    p.x = e.clientX;
    p.y = e.clientY;
    if (this.mode === 'pinch' && this.pointers.size >= 2 && this.pinch) {
      const [a, b] = [...this.pointers.values()];
      const dist = Math.hypot(a.x - b.x, a.y - b.y) || 1;
      const mx = (a.x + b.x) / 2,
        my = (a.y + b.y) / 2;
      this.renderer.zoomAround(mx, my, this.pinch.zoom * (dist / this.pinch.dist));
      // pan by half the moved pointer's delta (midpoint movement)
      if (!this.renderer.tracking) this.renderer.panBy(dx / 2, dy / 2); // (pinched round a craft followed: it stays there)
      return;
    }
    if (this.mode === 'maybe-click') {
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) > DRAG_THRESHOLD) this.mode = 'pan';
    }
    if (this.mode === 'maybe-draw') {
      if (Math.hypot(e.clientX - p.sx, e.clientY - p.sy) <= TOUCH_DRAW_THRESHOLD) return;
      // a new drawing replaces an aimed tile or an unconfirmed drawing
      this.renderer.setHover(null);
      this.hooks.onTouchTarget(null);
      this.clearPlan();
      this.mode = 'draw';
      this.drafting = true;
      this.plan = { tool: this.state.tool, tiles: [] };
      this.planStart = this.paintStart;
      this.lastPaint = this.paintStart;
      this.addToPlan(this.paintStart!.x, this.paintStart!.y);
    }
    if (this.mode === 'draw') {
      this.extendPlan(this.tileAt(e.clientX, e.clientY));
      return;
    }
    if (this.mode === 'pan') {
      this.renderer.panBy(dx, dy);
      if (p.type === 'touch') this.touchAt(this.tileAt(e.clientX, e.clientY));
      this.updateHover(e.clientX, e.clientY);
      return;
    }
    this.updateHover(e.clientX, e.clientY);
    if (this.mode === 'paint' && this.area && this.paintStart) {
      const t = this.areaEnd(this.paintStart, this.tileAt(e.clientX, e.clientY));
      if (!this.lastPaint || t.x !== this.lastPaint.x || t.y !== this.lastPaint.y) {
        this.lastPaint = t;
        this.area.tiles = this.areaTiles(this.area.tool, this.paintStart, t);
        this.renderer.setPlan(this.areaPlan(this.area.tool, this.area.tiles, this.paintStart, t));
      }
      return;
    }
    if (this.mode === 'paint' && this.lastPaint) {
      const t = this.lockToAxis(this.tileAt(e.clientX, e.clientY), e.shiftKey);
      if (this.paintStart && LINE_TOOLS.has(this.state.tool) && !e.shiftKey) this.renderer.setHover(t);
      if (t.x !== this.lastPaint.x || t.y !== this.lastPaint.y) {
        this.paintLine(this.lastPaint, t, 1, (x, y) => this.enqueueBuild(x, y, false));
        this.lastPaint = t;
      }
    }
  };

  private onPointerUp = (e: PointerEvent): void => {
    const p = this.pointers.get(e.pointerId);
    let hit: Hit | null;
    this.pointers.delete(e.pointerId);
    try {
      this.renderer.canvas.releasePointerCapture(e.pointerId);
    } catch {
      /* ignore */
    }
    if (e.pointerType === 'touch' && this.pointers.size === 0) this.lingerTouchCursor();
    if (this.mode === 'pinch') {
      if (this.pointers.size < 2) {
        this.pinch = null;
        this.mode = this.pointers.size === 1 ? 'pan' : 'none';
      }
      return;
    }
    if (this.mode === 'maybe-draw') {
      // no drag: a tap. With a drawing waiting it only cancels that; otherwise it aims (or builds) one tile.
      if (this.plan) {
        // (the one tile aimed at, tapped again: that commits, as with any other)
        const [only, more] = this.plan.tiles,
          t = this.tileAt(e.clientX, e.clientY);
        if (this.plan.prices && only && !more && only.x === t.x && only.y === t.y) this.confirmTouch();
        else this.clearPlan();
        this.mode = 'none';
        this.paintStart = null;
        return;
      }
      this.mode = 'maybe-click';
    }
    if (this.mode === 'draw') {
      // the drawing stays on the map until the player confirms or cancels it
      this.drafting = false;
      const plan = this.plan!,
        ok = plan.tiles.filter((t) => t.ok),
        farm = this.state.farming ? this.state.farm : null;
      if (!this.askPrice(plan.tool, plan.tiles))
        this.hooks.onTouchPlan({ tool: plan.tool, count: ok.length, cost: farm ? farm.price(plan.tool, ok) : ok.length * TOOLS[plan.tool].cost });
    }
    if (this.mode === 'maybe-click' && p && p.button === 2 && this.state.tool !== 'query') {
      // right-click drops the build tool and returns to query mode (a right-drag still pans)
      this.state.setTool('query');
      this.renderer.setHover(null);
    } else if (this.mode === 'maybe-click' && p && p.button === 2 && this.hooks.onClearOverlay()) {
      // right-click in query mode with a map view on: back to the normal map
    } else if (
      this.mode === 'maybe-click' &&
      p &&
      (this.state.tool === 'query' || !this.renderer.isTileMode()) &&
      (hit = this.renderer.pickAt(e.clientX, e.clientY))
    ) {
      // a plane, a ship, a rover, a craft...: its own card, not the tile's under it
      if (hit.kind === 'tile') this.clickTile(hit.tx, hit.ty, e.clientX, e.clientY);
      else this.hooks.onHit(hit, e.clientX, e.clientY);
    } else if (this.mode === 'maybe-click' && p && this.renderer.isTileMode()) {
      const t = this.tileAt(e.clientX, e.clientY);
      if (inWorld(t.x, t.y)) {
        if (this.state.tool === 'query' || p.button !== 0) this.clickTile(t.x, t.y, e.clientX, e.clientY);
        else if (p.type === 'touch') {
          // Two-tap placement: the finger hides the tile, so the first tap only aims the footprint
          // cursor; tapping the same tile again (or the Build button) commits.
          const h = this.renderer.hover;
          if (h && h.x === t.x && h.y === t.y) {
            this.actions.build(this.state.tool, t.x, t.y);
            this.renderer.setHover(null);
            this.hooks.onTouchTarget(null);
          } else if (this.state.tool === 'bulldozer' && this.askPrice('bulldozer', this.areaTiles('bulldozer', t, t))) {
            // (a sinkhole's tile: with its price)
            this.renderer.setHover(null);
            this.hooks.onTouchTarget(null);
            this.renderer.setPlan(this.areaPlan('bulldozer', this.plan!.tiles, t, t));
          } else {
            this.renderer.setHover(t);
            this.hooks.onTouchTarget(t);
          }
        }
      }
    } else if (this.mode === 'maybe-click' && p && p.button === 0 && (this.state.here.def.arrivals === 'venus' || this.state.here.world === 'mars')) {
      // (Venus zoomed out, where its mountains are looked for: a landing spot there too)
      const t = this.tileAt(e.clientX, e.clientY);
      this.hooks.onPickTile(t.x, t.y);
    }
    if (this.mode === 'paint' && this.area) {
      // the box is dropped: fill it (a click without a drag builds its one tile and lets the server explain a no)
      const { tool, tiles } = this.area;
      this.area = null;
      // (with a sinkhole in it the box stays, for its price to be confirmed)
      const dropped = this.dropsPlan && tiles.length === 1;
      if (dropped || !this.askPrice(tool, tiles)) {
        if (!dropped) this.queueArea(tool, tiles);
        this.renderer.setPlan(null);
        this.drainBuilds();
      }
    }
    if (this.mode === 'paint') this.flushPaint();
    // (a pinch always ends through 'pan' or returns above); after a touch paint the marker goes too
    const wasGesture = this.mode === 'pan' || this.mode === 'paint' || this.mode === 'draw';
    this.mode = 'none';
    this.lastPaint = null;
    this.paintStart = null;
    this.axis = null;
    if (e.pointerType === 'touch' && wasGesture) {
      this.renderer.setHover(null);
      this.hooks.onTouchTarget(null);
    }
  };

  /**
   * Line tools: keep the drag on one axis. Until the pointer is AXIS_LOCK_TILES from the start it follows
   * the dominant direction; then that axis locks until release. Shift (or other tools) = freeform.
   */
  private lockToAxis(t: { x: number; y: number }, free: boolean): { x: number; y: number } {
    const s = this.paintStart;
    if (!s || free || !LINE_TOOLS.has(this.state.tool)) return t;
    const dx = t.x - s.x,
      dy = t.y - s.y;
    let axis = this.axis;
    if (!axis) {
      axis = Math.abs(dx) >= Math.abs(dy) ? 'h' : 'v';
      if (Math.max(Math.abs(dx), Math.abs(dy)) >= AXIS_LOCK_TILES) this.axis = axis;
    }
    return axis === 'h' ? { x: t.x, y: s.y } : { x: s.x, y: t.y };
  }

  /** A zone centred at (x, y) would fit: every tile where I may build (canBuildOn), and clear (as the server checks it). */
  private zoneFits(x: number, y: number): boolean {
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const tx = x + dx,
          ty = y + dy;
        if (!inWorld(tx, ty) || !this.state.here.canBuildOn(Math.floor(tx / CHUNK), Math.floor(ty / CHUNK))) return false;
        const v = this.renderer.map.get(tx, ty);
        if (v === undefined) return false;
        const id = v & LOMASK;
        if (!isDirt(v) && !isTree(v) && !isRubble(v) && !(id >= LHPOWER && id <= LVPOWER10)) return false;
      }
    return true;
  }

  /** Commit the touch drawing, or else the touch-aimed footprint (the UI's Build button). */
  confirmTouch(): void {
    if (this.plan) {
      const { tool, prices } = this.plan;
      if (prices) for (const t of prices) this.buildQueue.push({ tool, ...t, ...(prices.length > 1 ? { fill: true } : {}) });
      else if (AREA_TOOLS.has(this.plan.tool))
        this.queueArea(this.plan.tool, this.plan.tiles.length === 1 ? this.plan.tiles.filter((t) => t.ok) : this.plan.tiles);
      else for (const t of this.plan.tiles) if (t.ok) this.buildQueue.push({ tool: this.plan.tool, x: t.x, y: t.y });
      this.clearPlan();
      this.drainBuilds();
      return;
    }
    const h = this.renderer.hover;
    if (!h || !this.renderer.isTileMode()) return;
    this.actions.build(this.state.tool, h.x, h.y);
    this.renderer.setHover(null);
    this.hooks.onTouchTarget(null);
  }
  /** Bulldozing `tiles` fills in a sinkhole: the drawing waits, by mouse too, with the price of all of it in the confirm bar.
   *  Each tile is then charged at most what it was in that price. False: no sinkhole of mine in it. */
  private askPrice(tool: ToolId, tiles: { x: number; y: number; ok: boolean }[]): boolean {
    if (tool !== 'bulldozer' || !tiles.some((t) => t.ok && isSinkhole(this.renderer.map.get(t.x, t.y) ?? 0))) return false;
    const prices = this.actions.predictor.prices(tiles.filter((t) => t.ok));
    this.plan = { tool, tiles, prices };
    this.hooks.onTouchPlan({ tool, count: prices.length, cost: prices.reduce((s, t) => s + t.max, 0) });
    return true;
  }
  clearTouchTarget(): void {
    this.clearPlan();
    this.renderer.setHover(null);
    this.hooks.onTouchTarget(null);
  }

  // ---------- touch cursor (what other players see of a phone player) ----------
  private touchAt(t: { x: number; y: number }): void {
    if (this.touchCursorTimer) {
      clearTimeout(this.touchCursorTimer);
      this.touchCursorTimer = null;
    }
    this.renderer.setTouchCursor(inWorld(t.x, t.y) ? { x: t.x, y: t.y } : null);
  }
  /** After the finger lifts the cursor stays a while, and as long as a drawing waits for confirmation. */
  private lingerTouchCursor(): void {
    if (this.touchCursorTimer) clearTimeout(this.touchCursorTimer);
    this.touchCursorTimer = setTimeout(() => {
      this.touchCursorTimer = null;
      if (this.plan) return; // clearPlan restarts the countdown
      this.renderer.setTouchCursor(null);
    }, TOUCH_CURSOR_LINGER_MS);
  }

  // ---------- touch drawing ----------
  private clearPlan(): void {
    this.drafting = false;
    if (!this.plan) return;
    this.plan = null;
    this.planKeys.clear();
    if (!this.pointers.size) this.lingerTouchCursor();
    this.renderer.setPlan(null);
    this.hooks.onTouchPlan(null);
  }

  /** Grow the drawing to the finger at t: road, rail and power lines go straight from the start along the
   *  finger's main direction (redrawn as it moves); zones, parks and the bulldozer draw a box (AREA_TOOLS). */
  private extendPlan(t: { x: number; y: number }): void {
    const plan = this.plan,
      s = this.paintStart;
    if (!plan || !s || !this.lastPaint) return;
    if (AREA_TOOLS.has(plan.tool)) {
      const end = this.areaEnd(s, t);
      plan.tiles = this.areaTiles(plan.tool, s, end);
      this.planKeys = new Set(plan.tiles.map((p) => p.y * WORLD_W + p.x));
      this.touchAt(end);
      this.renderer.setPlan(this.areaPlan(plan.tool, plan.tiles, s, end));
      return;
    }
    // road, rail and power lines: straight from the start along the finger's main direction
    const end = Math.abs(t.x - s.x) >= Math.abs(t.y - s.y) ? { x: t.x, y: s.y } : { x: s.x, y: t.y };
    plan.tiles = [];
    this.planKeys.clear();
    this.addToPlan(s.x, s.y);
    this.paintLine(s, end, 1, (x, y) => this.addToPlan(x, y));
    this.touchAt(end);
    this.renderer.setPlan(plan);
  }

  /**
   * Queue an area box's builds. A lone tile (a click) is built as it is and the server explains a no; otherwise
   * every tile that can be is built as part of a fill (skipped quietly if it can't be by its turn). A park box of
   * exactly 2x2 becomes one 2x2 park, and a big one gets a 2x2 park for about every 40 tiles (apart from each other)
   * among its 1x1 parks.
   */
  private queueArea(tool: ToolId, tiles: readonly { x: number; y: number; ok: boolean }[]): void {
    // (a farm's field: one order, from the tile the drag began on)
    if (isFarmTool(tool)) {
      const a = this.paintStart ?? this.planStart ?? tiles[0],
        far = tiles.reduce((m, t) => (Math.abs(t.x - a.x) + Math.abs(t.y - a.y) > Math.abs(m.x - a.x) + Math.abs(m.y - a.y) ? t : m), tiles[0]);
      if (tiles.length) this.actions.farmTool(tool, a, far);
      return;
    }
    if (tiles.length === 1) {
      this.buildQueue.push({ tool, x: tiles[0].x, y: tiles[0].y });
      return;
    }
    const covered = new Set<number>();
    if (tool === 'park') {
      for (const b of this.bigParks(tiles)) {
        // a 2x2 footprint is anchored at its south-east tile
        this.buildQueue.push({ tool: 'bigpark', x: b.x + 1, y: b.y + 1, fill: true, variant: b.variant });
        for (const [dx, dy] of [
          [0, 0],
          [1, 0],
          [0, 1],
          [1, 1],
        ])
          covered.add((b.y + dy) * WORLD_W + b.x + dx);
      }
    }
    for (const t of tiles) if (t.ok && !covered.has(t.y * WORLD_W + t.x)) this.buildQueue.push({ tool, x: t.x, y: t.y, fill: true });
  }

  /** Where a park box gets its 2x2 parks (north-west corners, and which design): the whole box if it is 2x2, else
   *  about one per 40 tiles at random spots where all four tiles can take a park, a tile apart from each other. */
  private bigParks(tiles: readonly { x: number; y: number; ok: boolean }[]): { x: number; y: number; variant: number }[] {
    const ok = new Set(tiles.filter((t) => t.ok).map((t) => t.y * WORLD_W + t.x));
    const fits = (x: number, y: number): boolean => [0, 1].every((dy) => [0, 1].every((dx) => ok.has((y + dy) * WORLD_W + x + dx)));
    const xs = tiles.map((t) => t.x),
      ys = tiles.map((t) => t.y);
    const x0 = Math.min(...xs),
      x1 = Math.max(...xs),
      y0 = Math.min(...ys),
      y1 = Math.max(...ys);
    const w = x1 - x0 + 1,
      h = y1 - y0 + 1;
    const design = (): number => Math.floor(Math.random() * BIG_PARKS.length);
    if (w === 2 && h === 2) return fits(x0, y0) ? [{ x: x0, y: y0, variant: design() }] : [];
    if (w < 4 || h < 4) return [];
    const want = Math.floor((w * h) / 40),
      out: { x: number; y: number; variant: number }[] = [];
    for (let tries = 0; out.length < want && tries < want * 20; tries++) {
      const x = x0 + Math.floor(Math.random() * (w - 1)),
        y = y0 + Math.floor(Math.random() * (h - 1));
      if (!fits(x, y) || out.some((b) => Math.abs(b.x - x) < 3 && Math.abs(b.y - y) < 3)) continue;
      // no two the same side by side in one box, where there are designs enough
      let v = design();
      if (out.length && out[out.length - 1].variant === v) v = (v + 1) % BIG_PARKS.length;
      out.push({ x, y, variant: v });
    }
    return out;
  }

  /** The far corner of an area box dragged from s to t, at most AREA_MAX tiles (or ZONE_AREA_MAX zones) on a side; for
   *  zones the centre of the zone cell, on the 3x3 grid anchored at the drag start. */
  private areaEnd(s: { x: number; y: number }, t: { x: number; y: number }): { x: number; y: number } {
    if (ZONE_TOOLS.has(this.state.tool) || (this.plan && ZONE_TOOLS.has(this.plan.tool))) {
      const lim = (a: number, b: number): number => a + ZONE * Math.max(-(ZONE_AREA_MAX - 1), Math.min(ZONE_AREA_MAX - 1, Math.round((b - a) / ZONE)));
      return { x: lim(s.x, t.x), y: lim(s.y, t.y) };
    }
    const lim = (a: number, b: number): number => a + Math.max(-(AREA_MAX - 1), Math.min(AREA_MAX - 1, b - a));
    return { x: lim(s.x, t.x), y: lim(s.y, t.y) };
  }
  /** The box's outline in tiles; `pad` 1 for zones, whose corners are zone centres. */
  private areaBox(a: { x: number; y: number }, b: { x: number; y: number }, pad = 0): { x0: number; y0: number; x1: number; y1: number } {
    return { x0: Math.min(a.x, b.x) - pad, y0: Math.min(a.y, b.y) - pad, x1: Math.max(a.x, b.x) + 1 + pad, y1: Math.max(a.y, b.y) + 1 + pad };
  }
  /** The renderer's drawing of an area box. */
  private areaPlan(tool: ToolId, tiles: { x: number; y: number; ok: boolean }[], a: { x: number; y: number }, b: { x: number; y: number }): Renderer['plan'] {
    return { tool, tiles, area: this.areaBox(a, b, ZONE_TOOLS.has(tool) ? 1 : 0) };
  }
  /** Zones: the centres of the ring of zone cells round the box from a to b (both zone centres), walked clockwise
   *  from the top-left corner, so the ring is laid in order. */
  private zoneRing(a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number }[] {
    const x0 = Math.min(a.x, b.x),
      y0 = Math.min(a.y, b.y),
      nx = Math.abs(b.x - a.x) / ZONE,
      ny = Math.abs(b.y - a.y) / ZONE;
    const cells: [number, number][] = [];
    for (let i = 0; i <= nx; i++) cells.push([i, 0]);
    for (let j = 1; j <= ny; j++) cells.push([nx, j]);
    if (ny > 0) for (let i = nx - 1; i >= 0; i--) cells.push([i, ny]);
    if (nx > 0) for (let j = ny - 1; j >= 1; j--) cells.push([0, j]);
    return cells.map(([i, j]) => ({ x: x0 + ZONE * i, y: y0 + ZONE * j }));
  }
  /** Every tile of the box from a to b. A park tile is red where a park can't go; the bulldozer clears whatever is
   *  on my plots (empty ground is skipped as the fill goes). */
  private areaTiles(tool: ToolId, a: { x: number; y: number }, b: { x: number; y: number }): { x: number; y: number; ok: boolean }[] {
    if (ZONE_TOOLS.has(tool))
      return this.zoneRing(a, b).map(({ x, y }) => ({ x, y, ok: this.zoneFits(x, y) && this.actions.predictor.canPlace(tool, x, y) !== false }));
    const { x0, y0, x1, y1 } = this.areaBox(a, b),
      out: { x: number; y: number; ok: boolean }[] = [];
    for (let y = y0; y < y1; y++)
      for (let x = x0; x < x1; x++) {
        if (!inWorld(x, y)) continue;
        const owned = this.state.here.canBuildOn(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
        out.push({ x, y, ok: owned && (tool === 'bulldozer' || this.actions.predictor.canPlace(tool, x, y) !== false) });
      }
    return out;
  }

  private addToPlan(x: number, y: number): void {
    const plan = this.plan;
    if (!plan || !inWorld(x, y) || this.planKeys.has(y * WORLD_W + x)) return;
    this.planKeys.add(y * WORLD_W + x);
    const owned = this.state.here.canBuildOn(Math.floor(x / CHUNK), Math.floor(y / CHUNK));
    plan.tiles.push({ x, y, ok: owned && (!ZONE_TOOLS.has(plan.tool) || this.zoneFits(x, y)) });
    this.renderer.setPlan(plan);
  }

  private onWheel = (e: WheelEvent): void => {
    e.preventDefault();
    this.hooks.onInteract();
    const unit = e.deltaMode === 1 ? 16 : e.deltaMode === 2 ? 100 : 1;
    this.wheelAcc += e.deltaY * unit;
    const now = performance.now();
    if (Math.abs(this.wheelAcc) >= 40 && now - this.lastWheelStep > 60) {
      this.renderer.zoomStep(this.wheelAcc < 0 ? 1 : -1, e.clientX, e.clientY);
      this.wheelAcc = 0;
      this.lastWheelStep = now;
      this.updateHover(e.clientX, e.clientY);
    } else if (Math.abs(this.wheelAcc) >= 40) {
      this.wheelAcc = 0;
    }
  };

  private onDblClick = (e: MouseEvent): void => {
    e.preventDefault();
    // a rocket, a lander or a capsule on its way, or goods: the camera stays with it
    const hit = this.state.tool === 'query' || !this.renderer.isTileMode() ? this.renderer.pickAt(e.clientX, e.clientY) : null;
    if (hit?.kind === 'flight' || hit?.kind === 'trade') {
      if (hit.kind === 'flight') this.hooks.onFollow(hit.ref);
      else this.hooks.onFollowShipment(hit.ref.id);
      return this.hooks.onInteract();
    }
    if (this.renderer.isTileMode()) return;
    const t = this.renderer.screenToTile(e.clientX, e.clientY);
    if (!inWorld(Math.floor(t.x), Math.floor(t.y))) return;
    this.actions.flyToChunk(Math.floor(t.x / CHUNK), Math.floor(t.y / CHUNK), 1, 600);
  };

  /** Drop the drag in progress: its box and plan go, and letting go of the button then does nothing. */
  private cancelDrag(): void {
    this.area = null;
    this.renderer.setPlan(null);
    this.mode = 'none';
    this.lastPaint = null;
    this.paintStart = null;
    this.axis = null;
  }

  /** The map's keys (keys.ts: the one table, with the dialogs' keys from ui.ts). */
  private addShortcuts(): void {
    const step = 64;
    const pan = (keys: string[], dx: number, dy: number): Shortcut[] => keys.map((key) => ({ key, run: () => this.renderer.panBy(dx, dy) }));
    addShortcuts(
      {
        key: ' ',
        // (a focused button takes its Space itself)
        run: (e) => {
          if (onControl(e)) return false;
          this.spaceHeld = true;
        },
      },
      {
        key: 'escape',
        run: () => {
          // in the middle of a drag: a zone (or park, bulldozer) box builds nothing, a road stops there
          if (this.mode === 'paint') this.cancelDrag();
          this.state.setTool('query');
          this.hooks.onInteract();
        },
      },
      // the tools' own letters and digits (Shift+E and Shift+C are dialogs: ui.ts, tried first)
      ...TOOL_ORDER.filter((id) => TOOLS[id].hotkey).map((id): Shortcut => ({
        key: TOOLS[id].hotkey.toLowerCase(),
        run: () => {
          if (toolHidden(id, this.state.stats?.unlocked ?? [])) return false; // (the fusion plant: not this city's yet)
          if (id === 'query' && this.mode === 'paint') this.cancelDrag(); // (Q drops a drag, like Esc)
          this.state.setTool(id);
        },
      })),
      ...pan(['arrowleft', 'a'], step, 0),
      ...pan(['arrowright', 'd'], -step, 0),
      ...pan(['arrowup', 'w'], 0, step),
      ...pan(['arrowdown', 's'], 0, -step),
      ...['+', '='].map((key): Shortcut => ({ key, run: () => this.renderer.zoomStep(1) })),
      ...['-', '_'].map((key): Shortcut => ({ key, run: () => this.renderer.zoomStep(-1) })),
      { key: 'h', run: () => (this.renderer.fenced ? false : void this.renderer.showWorld()) },
      { key: 'g', run: () => this.hooks.onHome() },
    );
  }

  private onKeyUp = (e: KeyboardEvent): void => {
    if (e.key === ' ') this.spaceHeld = false;
  };

  // ---------- painting ----------
  /** Paint from a to b. `step` > 1 walks a grid of that spacing anchored at the drag start (zone cells). */
  private paintLine(a: { x: number; y: number }, b: { x: number; y: number }, step: number, visit: (x: number, y: number) => void): void {
    // Bresenham (in grid cells) so fast drags do not skip tiles
    const o = this.paintStart ?? a;
    const ax = (a.x - o.x) / step,
      ay = (a.y - o.y) / step;
    let x0 = ax,
      y0 = ay;
    const x1 = (b.x - o.x) / step,
      y1 = (b.y - o.y) / step;
    const dx = Math.abs(x1 - x0),
      dy = -Math.abs(y1 - y0);
    const sx = x0 < x1 ? 1 : -1,
      sy = y0 < y1 ? 1 : -1;
    let err = dx + dy;
    let guard = 0;
    while (guard++ < 4096) {
      if (x0 !== ax || y0 !== ay) visit(o.x + x0 * step, o.y + y0 * step);
      if (x0 === x1 && y0 === y1) break;
      const e2 = 2 * err;
      if (e2 >= dy) {
        err += dy;
        x0 += sx;
      }
      if (e2 <= dx) {
        err += dx;
        y0 += sy;
      }
    }
  }

  private enqueueBuild(x: number, y: number, first: boolean): void {
    if (!inWorld(x, y)) return;
    // while dragging only paint where I may build (my plots; anywhere for a builder): the first click goes through so
    // the server can explain
    if (!first && !this.state.here.canBuildOn(Math.floor(x / CHUNK), Math.floor(y / CHUNK))) return;
    this.buildQueue.push({ tool: this.state.tool, x, y });
    this.drainBuilds();
  }

  /** Send queued builds while the budget lasts (each shows at once, predicted), then wait for it to refill. */
  private drainBuilds(): void {
    if (this.buildTimer) return;
    const now = performance.now();
    this.buildTokens = Math.min(CLIENT_BURST, this.buildTokens + ((now - this.tokensAt) / 1000) * CLIENT_RATE_PER_SEC);
    this.tokensAt = now;
    while (this.buildQueue.length && this.buildTokens >= 1) {
      const next = this.buildQueue.shift()!;
      // an area fill's tile the rules refuse now (nothing left to bulldoze, a park on water) is skipped quietly
      if (next.fill && this.actions.predictor.canPlace(next.tool, next.x, next.y, { fill: true, variant: next.variant, max: next.max }) === false) continue;
      if (!PAINT_TOOLS.has(next.tool) && !ZONE_TOOLS.has(next.tool) && next.tool !== 'bigpark') continue;
      if (this.actions.build(next.tool, next.x, next.y, { fill: next.fill, variant: next.variant, max: next.max })) this.buildTokens--;
    }
    if (!this.buildQueue.length) return;
    this.buildTimer = setTimeout(
      () => {
        this.buildTimer = null;
        this.drainBuilds();
      },
      Math.ceil(((1 - this.buildTokens) / CLIENT_RATE_PER_SEC) * 1000),
    );
  }
  private buildTokens = CLIENT_BURST;
  private tokensAt = performance.now();

  private flushPaint(): void {
    /* queued builds keep draining; nothing else to do */
  }
}
