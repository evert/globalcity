// The cities' landers on Venus' map (shared/src/venus.ts): each comes down out of the clouds on its spot in its city's
// field, works there as the heat browns it, and gives way; its wreck stays. The sprites (art/prototype/venus) are the
// Moon lander's kind, and it comes in as that does (landings.ts), from up-right with its shadow closing in: but the
// air is as thick as water, so it sinks under its brake disc, with no flame, at the same pace all the way, and what it
// throws up hangs about in clouds.
import { venusDown, type FlightInfo } from '@globalcity/shared';
import { partsOf } from './landings.ts';

export interface VenusLanderNow {
  id: string;
  ownerId: string | null;
  city: string;
  n: number;
  /** its top-left tile */
  x: number;
  y: number;
  /** its share of the way down (1: on the ground), and ms since its touchdown and since the heat got it (below 0: to come) */
  down: number;
  age: number;
  dead: number;
  /** how long it lasts, ms */
  lasts: number;
}

/** It comes into view this high (art px). */
const HIGH_PX = 150;
export const VENUS_REACH_TILES = HIGH_PX / 16 + 3;
/** The middle of its ring on the ground (art px), and how long the dust of a landing and of its end hangs (ms). */
const FOOT = { x: 12, y: 23 },
  DUST_MS = 5_000,
  FALL_MS = 1_200,
  SMOKE_MS = 20 * 60_000;
const DUST = ['#dcb057', '#c3943f', '#a77a30'],
  SMOKE = ['#404040', '#7f7f7f', '#bfbfbf'];
const SPRITE = 32;

export class VenusLanders {
  private flights: readonly FlightInfo[] = [];
  private offset = 0;
  set(flights: readonly FlightInfo[], serverOffset: number): void {
    this.flights = flights.filter((f) => f.kind === 'venus');
    this.offset = serverOffset;
  }
  /** Those in sight at `at` (ms, this page's clock), the furthest up the map first. */
  now(at = Date.now()): VenusLanderNow[] {
    const t = at + this.offset;
    return this.flights
      .flatMap((f) => {
        const d = venusDown(f)!;
        if (t < d.from || f.leaveAt === null) return [];
        const down = Math.min(1, (t - d.from) / Math.max(1, d.at - d.from));
        return [
          {
            id: f.id,
            ownerId: f.ownerId,
            city: f.cityName,
            n: f.n ?? 1,
            x: d.x,
            y: d.y,
            down,
            age: t - d.at,
            dead: t - f.leaveAt,
            lasts: f.leaveAt - d.at,
          },
        ];
      })
      .sort((a, b) => a.y - b.y);
  }
  /** The one standing on tile (x, y), or its wreck. */
  at(x: number, y: number): VenusLanderNow | undefined {
    return this.now().find((l) => l.down === 1 && x >= l.x && x < l.x + 2 && y >= l.y && y < l.y + 2);
  }
  /** ms till the next one comes into view, looks another way or gives way, or null. */
  nextIn(): number | null {
    const t = Date.now() + this.offset;
    const at = this.flights
      .flatMap((f) => {
        const d = venusDown(f)!;
        return f.leaveAt === null ? [] : [d.from, ...BROWNS.map((k) => d.at + (f.leaveAt! - d.at) * k), f.leaveAt];
      })
      .filter((x) => x > t);
    return at.length ? Math.min(...at) - t : null;
  }
}
/** The shares of its time at which it looks browner. */
const BROWNS = [0.4, 0.8];

const heightOf = (l: { down: number }): number => Math.round(HIGH_PX * (1 - l.down));
/** How far it is drawn from its spot (tiles): up and to the right. */
export const venusOffset = (l: { down: number }): { x: number; y: number } => ({ x: heightOf(l) / 16, y: -heightOf(l) / 16 });

/** A small hash in 0..1. */
const hash = (a: number, b: number): number => {
  let h = (a * 374_761_393 + b * 668_265_263) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};

/**
 * Lander `l` with its spot's top-left corner at (x, y) (device px), `s` device px to an art pixel; `t`: ms, for the
 * smoke. Returns whether it moves (the next frame as soon as may be).
 */
export function drawVenusLander(
  g: CanvasRenderingContext2D,
  img: HTMLImageElement,
  wreck: HTMLImageElement,
  l: VenusLanderNow,
  x: number,
  y: number,
  s: number,
  t: number,
  followed = false,
): boolean {
  const size = SPRITE * s;
  g.imageSmoothingEnabled = false;
  // clouds of what it throws up: puffs rolling out low over the ground, thinning as they settle
  const cloud = (age: number, much: number): boolean => {
    if (age < 0 || age > DUST_MS) return false;
    const k = age / DUST_MS,
      px = Math.max(1, Math.round(s));
    for (let i = 0; i < 46 * much; i++) {
      const a = 2 * Math.PI * hash(i, l.n),
        far = 6 + (4 + 13 * hash(i, 3)) * (1 - (1 - k) ** 3),
        r = 1 + Math.round(2 * hash(i, 5) * Math.min(1, k * 4 + 0.3)),
        cx = Math.round(FOOT.x + Math.cos(a) * far),
        cy = Math.round(FOOT.y + Math.sin(a) * far * 0.6 - 3 * hash(i, 9) * Math.sin(Math.PI * k));
      g.fillStyle = DUST[Math.floor(hash(i, 7) * 3)];
      for (let j = -r; j <= r; j++)
        for (let q = -r; q <= r; q++)
          if (j * j + q * q <= r * r + 0.5 && hash(i * 31 + j, q) > k * (0.75 + 0.5 * hash(i, 11)))
            g.fillRect(Math.round(x + (cx + q) * s), Math.round(y + (cy + j) * s), px, px);
    }
    return true;
  };
  // ...and smoke: puffs going up-right, wider, paler and thinner as they go
  const smoke = (much: number): void => {
    const px = Math.max(1, Math.round(s)),
      n = Math.ceil(9 * much);
    for (let i = 0; i < n; i++) {
      const p = t / 4200 + i / n,
        k = p % 1,
        turn = Math.floor(p),
        r = 1 + k * 2.6,
        up = 3 + k * 21,
        cx = Math.round(15 + up * 0.75 + (hash(i, turn) - 0.5) * 3 * k),
        cy = Math.round(15 - up);
      g.fillStyle = SMOKE[Math.min(2, Math.floor(k * 3))];
      for (let j = -3; j <= 3; j++)
        for (let q = -3; q <= 3; q++)
          if (j * j + q * q <= r * r && hash(i * 37 + j, q * 5 + turn) > k * 0.95)
            g.fillRect(Math.round(x + (cx + q) * s), Math.round(y + (cy + j) * s), px, px);
    }
  };

  if (l.dead >= 0) {
    g.drawImage(wreck, ((l.n - 1) % 4) * SPRITE, 0, SPRITE, SPRITE, x, y, size, size);
    const moving = cloud(l.dead, 0.8);
    if (l.dead < SMOKE_MS) smoke(1 - 0.7 * (l.dead / SMOKE_MS));
    return moving || l.dead < SMOKE_MS;
  }
  const { craft, shadow } = partsOf(img);
  const look = l.down < 1 ? 0 : BROWNS.filter((k) => l.age >= k * l.lasts).length;
  const up = heightOf(l);
  g.globalAlpha = (followed ? 1 : Math.min(1, l.down / 0.06)) * (0.3 + 0.7 * (1 - up / HIGH_PX) ** 2);
  g.drawImage(shadow, look * SPRITE, 0, SPRITE, SPRITE, x + Math.round(up * 0.6) * s, y, size, size);
  g.globalAlpha = followed ? 1 : Math.min(1, l.down / 0.06);
  // (about to give way: it shakes)
  const shake = l.dead > -FALL_MS ? Math.round(Math.sin(t / 30)) * s : 0;
  const sway = up > 4 ? Math.round(Math.sin(t / 700)) * s : 0;
  g.drawImage(craft, look * SPRITE, 0, SPRITE, SPRITE, x + up * s + shake + sway, y - up * s, size, size);
  g.globalAlpha = 1;
  const moving = cloud(l.age, 1);
  if (look === 2) smoke(0.4);
  return l.down < 1 || moving || look === 2;
}
