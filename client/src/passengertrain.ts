// The passenger trains between Grand Centrals (shared/src/passenger.ts): where each is follows from its line and the
// server's clock. The art: art/prototype/vehicles/passenger.py.
import { PASSENGER_CARS, PASSENGER_GAP, alongLine, passengerAt, type PassengerLine } from '@globalcity/shared';
import { versioned } from './assets.ts';
import { ServerClock } from './serverclock.ts';
import { dirFrame } from './sprites.ts';
import { carsOf } from './traincars.ts';

/** The sheet's frames (px): rows of eight headings, the driving car, a coach, the driving car at the back. */
const CAR = 32;
/** Its colours on the zoomed-out map. */
export const PASSENGER_COLOR = '#5b8fc7';
const ROOF = '#2a548c',
  SIDE = '#e8dcb8';

type ToPx = (tx: number, ty: number, margin?: number) => { x: number; y: number } | null;
type Hit = (l: PassengerLine, x: number, y: number, r: number) => void;

export class PassengerLayer {
  lines: PassengerLine[] = [];
  private readonly clock = new ServerClock();
  /** (loaded once there is a line) */
  private img: HTMLImageElement | null = null;
  onReady: () => void = () => {};

  set(lines: PassengerLine[], serverNow: number): void {
    this.lines = lines;
    this.clock.heard(serverNow);
  }
  clear(): void {
    this.lines = [];
  }
  now(): number {
    return Date.now() + this.clock.offset();
  }

  /** Draw them on the zoomed-in map, `tile` device px to a tile. Returns how many are in sight. */
  drawNear(g: CanvasRenderingContext2D, toPx: ToPx, tile: number, tileAt: (x: number, y: number) => number | undefined, hit: Hit): number {
    if (!this.lines.length) return 0;
    if (!this.img) {
      this.img = new Image();
      this.img.onload = () => this.onReady();
      this.img.src = versioned('/assets/vehicles/passenger.png');
    }
    if (!this.img.complete || !this.img.naturalWidth) return 0;
    const now = this.now(),
      k = tile / 16,
      w = Math.round(CAR * k);
    let seen = 0;
    g.imageSmoothingEnabled = false;
    for (const l of this.lines) {
      const at = passengerAt(l, now);
      if (!at) continue;
      const cars = carsOf(at.pts, at.d, PASSENGER_CARS, PASSENGER_GAP, toPx, tileAt);
      for (const c of cars) {
        const row = c.i === 0 ? 0 : c.i === PASSENGER_CARS - 1 ? 2 : 1;
        // (its wheels on the rails)
        g.drawImage(this.img, dirFrame(c.vx, c.vy) * CAR, row * CAR, CAR, CAR, Math.round(c.x - w / 2), Math.round(c.y + 3 * k - w / 2), w, w);
        hit(l, c.x, c.y, 0.8 * tile);
      }
      if (cars.length) seen++;
    }
    return seen;
  }

  /** ...and on the zoomed-out map, a small mark, `d` device px to a CSS px. */
  drawFar(g: CanvasRenderingContext2D, toPx: ToPx, d: number, hit: Hit): number {
    const now = this.now();
    let seen = 0;
    for (const l of this.lines) {
      const at = passengerAt(l, now),
        p = at && alongLine(at.pts, at.d),
        px = p && toPx(p.x, p.y);
      if (!px) continue;
      seen++;
      const b = Math.max(1, Math.round(d)),
        w = Math.round(9 * d),
        h = Math.round(4 * d),
        x = Math.round(px.x - w / 2),
        y = Math.round(px.y - h / 2);
      g.fillStyle = 'rgba(0,0,0,0.6)';
      g.fillRect(x - b, y - b, w + 2 * b, h + 2 * b);
      g.fillStyle = ROOF;
      g.fillRect(x, y, w, h);
      g.fillStyle = SIDE;
      g.fillRect(x, y + h - b, w, b);
      hit(l, px.x, px.y, 7 * d);
    }
    return seen;
  }
}
