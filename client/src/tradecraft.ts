// Goods on their way (shared/src/trade.ts): the freight trains and container ships on the map. The server says where
// each goes and when; everyone sees the same. The art: art/prototype/vehicles/trade.py.
import {
  CAR_GAP,
  TERMINAL_H,
  TERMINAL_W,
  alongLine,
  shipmentArrives,
  shipmentAt,
  shipmentCraft,
  terminalBerth,
  terminalSide,
  type Dock,
  type Shipment,
  type GoodId,
  type TerminalKind,
} from '@globalcity/shared';
import { versioned } from './assets.ts';
import { ServerClock } from './serverclock.ts';
import { CONTAINER_SHIP, drawShipMark } from './shipmark.ts';
import { dirFrame } from './sprites.ts';
import { carsOf } from './traincars.ts';

/** The sheet: rows of eight headings, an engine, two kinds of wagon, and the ship. */
const CAR = 32,
  SHIP = 88,
  SHIP_Y = 3 * CAR;
/** A train: the engine and its wagons (the sheet's rows; TRAIN_CARS of them). */
const CARS = [0, 1, 2, 1, 2] as const;
/** ...and the wagons under steel (coils) and glass (racks of panes), their rows below the ship's. */
const LOAD_Y: Partial<Record<GoodId, number>> = { steel: SHIP_Y + SHIP, glass: SHIP_Y + SHIP + CAR };
/** The container terminals' cranes (art/prototype/vehicles/terminal.py): a row for the quay to each side, the trolley at
 *  eight places from over the ship to over the yard, empty and then with a container; and the truck by the track, empty
 *  and loaded. A frame is the terminal with this much room round it (art px). */
const CRANE_ROWS = { n: 0, s: 1, e: 2, w: 3 } as const,
  TRUCK_ROW = 4,
  CRANE_STEPS = 8,
  CRANE_ROOM = 32;
const CRANE_W = TERMINAL_W * 16 + 2 * CRANE_ROOM,
  CRANE_H = TERMINAL_H * 16 + 2 * CRANE_ROOM;
/** Containers a crane moves as a ship loads or unloads, and how far apart a long quay's two stand (art px). */
const CRANE_LIFTS = 2,
  CRANE_APART = 24;
/** ...and the truck, back and forth beside the train. */
const TRUCK_TRIPS = 2,
  TRUCK_WAY = 84;
/** With nothing to load, a terminal with power tidies its yard: the truck goes there and back once in this long, and the
 *  cranes' trolleys run out and back, standing still in between. Slow, so that a few frames a second will do. */
const IDLE_MS = 24_000,
  IDLE_FRAME_MS = 200;
const FADE_MS = 600;
const image = (src: string, ready: () => void): HTMLImageElement => {
  const i = new Image();
  i.onload = ready;
  i.src = versioned(src);
  return i;
};
const drawable = (i: HTMLImageElement): boolean => i.complete && i.naturalWidth > 0;

export interface Terminal {
  kind: TerminalKind;
  x: number;
  y: number;
}
/** What a terminal is at: how far through (0..1) loading or unloading a ship, or a train. */
interface Work {
  sea?: { t: number; load: boolean };
  rail?: { t: number; load: boolean };
}
/** The colour of trade on the zoomed-out map. */
export const TRADE_COLOR = '#ffc857';

type ToPx = (tx: number, ty: number, margin?: number) => { x: number; y: number } | null;

export class TradeLayer {
  list: Shipment[] = [];
  private readonly clock = new ServerClock();
  private readonly img = image('/assets/vehicles/trade.png', () => this.onReady());
  /** (only once a terminal is in sight) */
  private cranes: HTMLImageElement | null = null;
  onReady: () => void = () => {};
  /** the list heard of anew (followship.ts) */
  onSet: () => void = () => {};

  set(list: Shipment[], serverNow: number): void {
    this.list = list;
    this.clock.heard(serverNow);
    this.onSet();
  }
  clear(): void {
    this.list = [];
  }
  now(): number {
    return Date.now() + this.clock.offset();
  }
  /** Those still on their way. */
  active(): Shipment[] {
    const now = this.now();
    return this.list.filter((s) => shipmentArrives(s) > now);
  }

  /** What the terminal at (x, y) is at now; null: nothing. */
  workAt(b: Terminal): Work | null {
    const now = this.now();
    let out: Work | null = null;
    for (const s of this.list)
      for (const c of shipmentCraft(s, now)) {
        const { leg, dock } = c;
        if (!dock) continue;
        const load = now < leg.depart,
          i = load ? 0 : leg.pts.length - 2,
          x = leg.pts[i] - b.x,
          y = leg.pts[i + 1] - b.y;
        if (x < -2 || y < -2 || x > TERMINAL_W + 1 || y > TERMINAL_H + 1) continue;
        const t = load ? 1 - (leg.depart - now) / dock.ms : (now - leg.arrive) / dock.ms;
        (out ??= {})[leg.mode] = { t, load };
      }
    return out;
  }
  /** A terminal's cranes and its truck, `px` device px to an art px, its corner at (x0, y0); `open` says where the water is;
   *  `moving`: about its yard with nothing to load. Returns when to draw it again (ms). */
  drawCranes(
    g: CanvasRenderingContext2D,
    b: Terminal,
    x0: number,
    y0: number,
    px: number,
    open: (x: number, y: number) => boolean,
    work: Work | null,
    moving = false,
  ): number {
    const img = (this.cranes ??= image('/assets/vehicles/cranes.png', () => this.onReady()));
    if (!drawable(img)) return Infinity;
    g.imageSmoothingEnabled = false;
    const put = (row: number, frame: number, dx: number, dy: number): void =>
      void g.drawImage(
        img,
        frame * CRANE_W,
        row * CRANE_H,
        CRANE_W,
        CRANE_H,
        x0 + Math.round((dx - CRANE_ROOM) * px),
        y0 + Math.round((dy - CRANE_ROOM) * px),
        Math.round(CRANE_W * px),
        Math.round(CRANE_H * px),
      );
    const side = terminalSide(b.kind);
    // back and forth: loaded one way, empty the other
    const swing = (t: number, times: number): { at: number; full: boolean } => {
      const p = ((t * times) % 1) * 2;
      return p < 1 ? { at: p, full: true } : { at: 2 - p, full: false };
    };
    // (every terminal at its own moment; all players see the same)
    const idle = moving ? ((this.now() + b.x * 977 + b.y * 1583) % IDLE_MS) / IDLE_MS : 0;
    let next = moving ? 1000 : Infinity;
    const slow = (from: number): number => {
      // out in an eighth of the time, a stop, and back in an eighth
      const p = ((idle - from + 1) % 1) * 8;
      if (moving && (p < 1 || (p >= 2 && p < 3))) next = IDLE_FRAME_MS;
      return p < 1 ? p : p < 2 ? 1 : p < 3 ? 3 - p : 0;
    };
    const track = work?.rail && swing(work.rail.t, TRUCK_TRIPS);
    const truck = track ? (work.rail!.load ? track.at : 1 - track.at) : slow(0.05);
    const carries = track ? track.full : idle > 0.05 && idle < 0.05 + 0.1875;
    put(TRUCK_ROW, carries ? 1 : 0, Math.round(truck * TRUCK_WAY), side === 's' ? -40 : 0);
    if (!side) return next;
    // the cranes stand by where the ship lies
    const across = side === 'n' || side === 's',
      at = terminalBerth(side, b.x, b.y, open);
    const off = !at ? 0 : Math.round((across ? at.x - b.x - TERMINAL_W / 2 : at.y - b.y - (TERMINAL_H - 1) / 2) * 16);
    for (const [k, d] of (across ? [-CRANE_APART, CRANE_APART] : [0]).entries()) {
      const m = work?.sea && swing((work.sea.t + k * 0.17) % 1, CRANE_LIFTS);
      const over = m ? (work.sea!.load ? 1 - m.at : m.at) : 1 - slow(0.45 + k * 0.12); // 0 over the ship, 1 over the yard
      const step = Math.round(over * (CRANE_STEPS - 1));
      put(CRANE_ROWS[side], step + (m?.full ? CRANE_STEPS : 0), across ? off + d : 0, across ? 0 : Math.max(-16, Math.min(16, off)));
    }
    return next;
  }

  /** Draw them on the zoomed-in map, `tile` device px to a tile; `hit` gets the middle of each part drawn. Returns how
   *  many are in sight. */
  drawNear(g: CanvasRenderingContext2D, toPx: ToPx, tile: number, tileAt: (x: number, y: number) => number | undefined, hit: Hit): number {
    if (!drawable(this.img)) return 0;
    const now = this.now(),
      k = tile / 16;
    let seen = 0;
    g.imageSmoothingEnabled = false;
    const put = (row: number, size: number, sy: number, x: number, y: number, vx: number, vy: number): void => {
      const w = Math.round(size * k);
      g.drawImage(this.img, dirFrame(vx, vy) * size, sy + row * size, size, size, Math.round(x - w / 2), Math.round(y - w / 2), w, w);
    };
    const all = this.list.flatMap((s) => shipmentCraft(s, now).map((at) => ({ s, at })));
    for (const { s, at } of all) {
      const { leg, dock } = at;
      // (it comes and goes as a ghost: at a terminal, as it starts to load and is unloaded)
      const fade = (away: number, d: Dock | undefined): number => Math.min(1, (away + (d?.ms ?? 0)) / (d ? FADE_MS : 1500));
      const alpha = Math.max(0, Math.min(fade(now - leg.depart, leg.load), fade(leg.arrive - now, leg.unload)));
      if (leg.mode === 'sea') {
        const p = alongLine(leg.pts, at.d),
          px = p && toPx(p.x, p.y, SHIP * k);
        if (!p || !px) continue;
        seen++;
        // (alongside until it has cleared the quay)
        const lies = dock ?? (at.d < (leg.load?.close ?? 0) ? leg.load : at.len - at.d < (leg.unload?.close ?? 0) ? leg.unload : undefined) ?? p;
        g.globalAlpha = alpha;
        put(0, SHIP, SHIP_Y, px.x, px.y, lies.vx, lies.vy);
        g.globalAlpha = 1;
        // (all of it, stem to stern: four tiles long)
        const n = Math.hypot(lies.vx, lies.vy) || 1;
        hit(s, px.x, px.y, (0.9 + (1.3 * Math.abs(lies.vx)) / n) * tile, (0.9 + (1.3 * Math.abs(lies.vy)) / n) * tile);
        continue;
      }
      g.globalAlpha = leg.load || leg.unload ? alpha : 1;
      // the wagons follow the engine out of the station
      const cars = carsOf(leg.pts, at.d, CARS.length, CAR_GAP, toPx, tileAt);
      for (const c of cars) {
        const loadY = LOAD_Y[s.good];
        if (loadY !== undefined && c.i > 0) put(0, CAR, loadY, c.x, c.y + 3 * k, c.vx, c.vy);
        else put(CARS[c.i], CAR, 0, c.x, c.y + 3 * k, c.vx, c.vy); // (its wheels on the rails)
        hit(s, c.x, c.y, 0.8 * tile);
      }
      g.globalAlpha = 1;
      if (cars.length) seen++;
    }
    return seen;
  }

  /** Where the container ships are now, as drawFar has them (tiles, and their heading). */
  shipsAt(): { x: number; y: number; vx: number; vy: number }[] {
    const now = this.now(),
      out = [];
    for (const s of this.list) {
      const at = shipmentAt(s, now),
        p = at?.leg.mode === 'sea' && alongLine(at.leg.pts, at.d);
      if (p) out.push(p);
    }
    return out;
  }

  /** ...and on the zoomed-out map: the way gone so far, and a small ship (as the others there, in its own colours) or a train's container where it is, `d` device px to a CSS px. */
  drawFar(g: CanvasRenderingContext2D, line: (pts: readonly number[]) => void, toPx: ToPx, d: number, hit: Hit): number {
    const now = this.now();
    let seen = 0;
    for (const s of this.list) {
      const at = shipmentAt(s, now),
        p = at && alongLine(at.leg.pts, at.d);
      if (!at || !p) continue;
      g.save();
      g.setLineDash([Math.round(3 * d), Math.round(3 * d)]);
      g.lineWidth = Math.max(1, Math.round(d));
      g.strokeStyle = TRADE_COLOR;
      g.globalAlpha = 0.6;
      line(gone(at.leg.pts, at.d));
      g.restore();
      const px = toPx(p.x, p.y);
      if (!px) continue;
      seen++;
      if (at.leg.mode === 'sea') {
        drawShipMark(g, CONTAINER_SHIP, px.x, px.y, p.vx, p.vy, Math.max(1, Math.round(d)));
        hit(s, px.x, px.y, 7 * d);
        continue;
      }
      const w = Math.round(9 * d),
        h = Math.round(6 * d),
        x = Math.round(px.x - w / 2),
        y = Math.round(px.y - h / 2),
        b = Math.max(1, Math.round(d));
      g.fillStyle = 'rgba(0,0,0,0.8)';
      g.fillRect(x - b, y - b, w + 2 * b, h + 2 * b);
      g.fillStyle = TRADE_COLOR;
      g.fillRect(x, y, w, h);
      g.fillStyle = 'rgba(0,0,0,0.35)';
      for (let i = 1; i < 3; i++) g.fillRect(x + Math.round((i * w) / 3), y, b, h);
      hit(s, px.x, px.y, 7 * d);
    }
    return seen;
  }
}
/** A box round (x, y), `rx` either way across and `ry` (the same, when left out) up and down. */
type Hit = (s: Shipment, x: number, y: number, rx: number, ry?: number) => void;

/** The first `d` tiles of a line. */
function gone(pts: readonly number[], d: number): number[] {
  const out = [pts[0], pts[1]];
  for (let i = 2; i < pts.length; i += 2) {
    const len = Math.hypot(pts[i] - pts[i - 2], pts[i + 1] - pts[i - 1]);
    if (d <= len) {
      const t = len ? d / len : 0;
      out.push(pts[i - 2] + (pts[i] - pts[i - 2]) * t, pts[i - 1] + (pts[i + 1] - pts[i - 1]) * t);
      break;
    }
    d -= len;
    out.push(pts[i], pts[i + 1]);
  }
  return out;
}
