// The dust of a sinkhole (Disaster.Sinkhole): a cloud goes up as the building falls in, which hides it going, and small
// puffs follow at the edge while the hole still widens. In the map's pixels.
import { SINKHOLE_MS } from '@globalcity/shared';

const CLOUD_MS = 9000,
  PUFFS = 46;
const COLOURS = ['#b8a58c', '#a08b70', '#cdbda6', '#8a765e'];
/** A number in 0..1 of its own for each n. */
const h = (n: number): number => {
  const s = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return s - Math.floor(s);
};

/** Draw it round (x, y), the middle of the building that fell in; `tp`: canvas pixels a tile. False once it has settled. */
export function drawSinkDust(g: CanvasRenderingContext2D, x: number, y: number, tp: number, until: number, now = Date.now()): boolean {
  const t = SINKHOLE_MS - (until - now);
  if (t < 0 || t >= SINKHOLE_MS) return false;
  const px = tp / 16;
  /** a round puff in the map's pixels: its middle (map pixels from (x, y)) and radius */
  const puff = (ux: number, uy: number, r: number): void => {
    const n = Math.round(r);
    for (let v = -n; v <= n; v++) {
      const half = Math.round(Math.sqrt(r * r - v * v) || 0);
      if (!half) continue;
      const x0 = Math.round(x + (Math.round(ux) - half) * px),
        x1 = Math.round(x + (Math.round(ux) + half) * px),
        y0 = Math.round(y + (Math.round(uy) + v) * px),
        y1 = Math.round(y + (Math.round(uy) + v + 1) * px);
      g.fillRect(x0, y0, x1 - x0, y1 - y0);
    }
  };
  g.save();
  if (t < CLOUD_MS) {
    const k = t / CLOUD_MS;
    for (let i = 0; i < PUFFS; i++) {
      const a = h(i) * Math.PI * 2,
        far = Math.sqrt(h(i + 100)) * (20 + 20 * Math.sqrt(k)),
        from = h(i + 200) * 0.03; // (not all at once)
      const age = (k - from) / (1 - from);
      if (age <= 0) continue;
      g.globalAlpha = 0.85 * Math.min(1, 0.35 + age * 20) * Math.min(1, (1 - age) * 1.8);
      g.fillStyle = COLOURS[i % COLOURS.length];
      puff(Math.cos(a) * far + 6 * k, Math.sin(a) * far * 0.8 - 16 * k * h(i + 300), 5 + 6 * h(i + 400) * (0.5 + k));
    }
  } else {
    for (let i = 0; i < 8; i++) {
      const cycle = t / 1800 + h(i + 500),
        turn = Math.floor(cycle),
        age = cycle - turn,
        a = h(i * 31 + turn) * Math.PI * 2;
      g.globalAlpha = 0.55 * (1 - age) * Math.min(1, (SINKHOLE_MS - t) / 3000);
      g.fillStyle = COLOURS[i % COLOURS.length];
      puff(Math.cos(a) * 32, Math.sin(a) * 32 - 8 * age, 2 + 3 * age);
    }
  }
  g.restore();
  return true;
}
