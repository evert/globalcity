// Goods on their way (shared/src/trade.ts): the freight trains and container ships on the map. The server says where
// each goes and when; everyone sees the same. The art: art/prototype/vehicles/trade.py.
import { HRAIL, LOMASK, VRAIL, alongLine, shipmentArrives, shipmentAt, type Shipment } from '@globalcity/shared';
import { versioned } from './assets.ts';
import { ServerClock } from './serverclock.ts';
import { CONTAINER_SHIP, drawShipMark } from './shipmark.ts';
import { dirFrame } from './sprites.ts';

/** The sheet: rows of eight headings, an engine, two kinds of wagon, and the ship. */
const CAR = 32,
  SHIP = 88,
  SHIP_Y = 3 * CAR;
/** A train: the engine and its wagons (the sheet's rows), this far apart (tiles, middle to middle). */
const CARS = [0, 1, 2, 1, 2] as const;
const CAR_GAP = 1.38;
/** The colour of trade on the zoomed-out map. */
export const TRADE_COLOR = '#ffc857';

type ToPx = (tx: number, ty: number, margin?: number) => { x: number; y: number } | null;

export class TradeLayer {
  list: Shipment[] = [];
  private readonly clock = new ServerClock();
  private readonly img: HTMLImageElement = (() => {
    const i = new Image();
    i.onload = () => this.onReady();
    i.src = versioned('/assets/vehicles/trade.png');
    return i;
  })();
  onReady: () => void = () => {};

  set(list: Shipment[], serverNow: number): void {
    this.list = list;
    this.clock.heard(serverNow);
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

  /** Draw them on the zoomed-in map, `tile` device px to a tile; `hit` gets the middle of each part drawn. Returns how
   *  many are in sight. */
  drawNear(g: CanvasRenderingContext2D, toPx: ToPx, tile: number, tileAt: (x: number, y: number) => number | undefined, hit: Hit): number {
    if (!this.img.complete || !this.img.naturalWidth) return 0;
    const now = this.now(),
      k = tile / 16;
    let seen = 0;
    g.imageSmoothingEnabled = false;
    const put = (row: number, size: number, sy: number, x: number, y: number, vx: number, vy: number): void => {
      const w = Math.round(size * k);
      g.drawImage(this.img, dirFrame(vx, vy) * size, sy + row * size, size, size, Math.round(x - w / 2), Math.round(y - w / 2), w, w);
    };
    for (const s of this.list) {
      const at = shipmentAt(s, now);
      if (!at) continue;
      if (at.leg.mode === 'sea') {
        const p = alongLine(at.leg.pts, at.d),
          px = p && toPx(p.x, p.y, SHIP * k);
        if (!p || !px) continue;
        seen++;
        g.globalAlpha = Math.min(1, Math.min(now - at.leg.depart, at.leg.arrive - now) / 1500);
        put(0, SHIP, SHIP_Y, px.x, px.y, p.vx, p.vy);
        g.globalAlpha = 1;
        hit(s, px.x, px.y, 1.6 * tile);
        continue;
      }
      // the wagons follow the engine out of the station; the northernmost first, so that those in front cover them
      const cars = CARS.flatMap((row, i) => {
        const p = alongLine(at.leg.pts, at.d - i * CAR_GAP);
        if (!p) return [];
        // (in a tunnel under the water: out of sight)
        const v = (tileAt(Math.floor(p.x), Math.floor(p.y)) ?? 0) & LOMASK;
        if (v === HRAIL || v === VRAIL) return [];
        const px = toPx(p.x, p.y);
        return px ? [{ row, p, px }] : [];
      }).sort((a, b) => a.px.y - b.px.y || b.px.x - a.px.x);
      for (const { row, p, px } of cars) {
        put(row, CAR, 0, px.x, px.y + 3 * k, p.vx, p.vy); // (its wheels on the rails)
        hit(s, px.x, px.y, 0.8 * tile);
      }
      if (cars.length) seen++;
    }
    return seen;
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
type Hit = (s: Shipment, x: number, y: number, r: number) => void;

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
