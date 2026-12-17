// What is left on Venus of the landers that fell apart (shared wreckStage), square by square: big pieces where one stood,
// then scrap all over its square, then a stain; and where many came down, ground worn dark with bits of them. A
// square's is drawn once and kept until it changes. Nothing of it lies outside its square, and it changes nothing: the
// ground and the rules are the same. The parts are art/prototype/venus/scrap.py's, in this order.
import { VENUS_SQUARE, placeOf, type WreckStage } from '@globalcity/shared';

const N = VENUS_SQUARE * 16,
  SIZE = 16;
/** Of the parts: the big ones, then the small ones. */
const BIG = 9,
  SMALL = 8;
const CRUMBS = ['#404040', '#7f7f7f', '#7f5b20', '#404040', '#bfbfbf', '#ff7f00'];

/** A landing that fell apart, and how far. */
export interface Broken {
  id: number;
  x: number;
  y: number;
  stage: WreckStage;
}

/** Dice that fall the same for the same numbers. */
function dice(a: number, b: number): () => number {
  let s = (Math.imul(a + 1, 374_761_393) ^ Math.imul(b + 1, 668_265_263)) >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), s | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class VenusScrapLayer {
  private readonly kept = new Map<number, { key: string; canvas: HTMLCanvasElement }>();

  /** Square number `no`'s, N x N art pixels; null: there's nothing. `older`: how many more came down there once. */
  square(no: number, broken: readonly Broken[], older: number, img: HTMLImageElement): HTMLCanvasElement | null {
    if (!broken.length && !older) return null;
    const key = `${older}|${broken.map((b) => `${b.id}${b.stage}`).join()}`;
    let k = this.kept.get(no);
    if (k?.key !== key) {
      const canvas = k?.canvas ?? document.createElement('canvas');
      canvas.width = canvas.height = N;
      draw(canvas.getContext('2d')!, no, broken, older, img);
      k = { key, canvas };
      if (this.kept.size > 300) this.kept.clear();
      this.kept.set(no, k);
    }
    return k.canvas;
  }
}

function draw(g: CanvasRenderingContext2D, no: number, broken: readonly Broken[], older: number, img: HTMLImageElement): void {
  const dot = (x: number, y: number, c: string): void => {
    if (x < 1 || y < 1 || x >= N - 1 || y >= N - 1) return;
    g.fillStyle = c;
    g.fillRect(x, y, 1, 1);
  };
  const part = (n: number, x: number, y: number): void =>
    void g.drawImage(
      img,
      n * SIZE,
      0,
      SIZE,
      SIZE,
      Math.max(0, Math.min(N - SIZE, Math.round(x - 8))),
      Math.max(0, Math.min(N - SIZE, Math.round(y - 8))),
      SIZE,
      SIZE,
    );
  // scorched and stained ground first, under all of it: a dither, thin towards its edge
  const dark = new Uint8Array(N * N);
  const stain = (r: () => number, cx: number, cy: number, far: number, much: number): void => {
    // (in blots, with loose grains at their edges)
    const W = 18,
      of = Float32Array.from({ length: W * W }, r);
    for (let y = 1; y < N - 1; y++)
      for (let x = 1; x < N - 1; x++) {
        const d = Math.hypot(x - cx, (y - cy) * 1.25) / far;
        if (d >= 1) continue;
        const [u, v] = [x / 4, y / 4],
          [i, j] = [Math.floor(u), Math.floor(v)],
          [a, b] = [u - i, v - j],
          blot = (of[j * W + i] * (1 - a) + of[j * W + i + 1] * a) * (1 - b) + (of[(j + 1) * W + i] * (1 - a) + of[(j + 1) * W + i + 1] * a) * b;
        if (blot + 0.16 * (r() - 0.5) < (1 - d * d) * much) dark[y * N + x]++;
      }
  };
  if (older) stain(dice(no, 1), N / 2, N / 2 + 2, 37, 0.36 + 0.02 * Math.min(12, older));
  const at = (b: Broken): [number, number] => [(placeOf(b) & 1) * 32 + 16, (placeOf(b) >> 1) * 32 + 20];
  for (const b of broken) stain(dice(b.id, 2), ...at(b), 17, b.stage === 'stain' ? 0.5 : 0.66);
  for (let i = 0; i < dark.length; i++) if (dark[i]) dot(i % N, Math.floor(i / N), dark[i] > 1 ? 'rgba(0,0,0,0.5)' : 'rgba(0,0,0,0.31)');
  // the bits, then the parts from the back to the front
  const parts: [number, number, number][] = [];
  const strew = (r: () => number, cx: number, cy: number, far: number, big: number, small: number, crumbs: number): void => {
    for (let i = 0; i < crumbs; i++)
      dot(Math.round(cx + (r() + r() - 1) * far * 1.4), Math.round(cy + (r() + r() - 1) * far * 1.1), CRUMBS[Math.floor(r() * CRUMBS.length)]);
    const from = Math.floor(r() * BIG);
    for (let i = 0; i < big + small; i++) {
      const a = 6.283 * (i / (big + small) + 0.12 * r()),
        d = far * (0.35 + 0.6 * r());
      // (a lander has one of each: no two alike side by side)
      parts.push([i < big ? (from + i * 2) % BIG : BIG + Math.floor(r() * SMALL), cx + Math.cos(a) * d, cy + Math.sin(a) * d * 0.75]);
    }
  };
  if (older) strew(dice(no, 3), N / 2, N / 2, 26, 0, Math.min(6, older), Math.min(30, 4 * older));
  for (const b of broken) {
    const r = dice(b.id, 4),
      [x, y] = at(b);
    if (b.stage === 'pieces') strew(r, x, y, 14, 4, 3, 14);
    else if (b.stage === 'scrap') strew(r, x, y, 20, 1, 4, 10);
    else strew(r, x, y, 16, 0, 1, 5);
  }
  for (const [n, x, y] of parts.sort((a, b) => a[2] - b[2])) part(n, x, y);
}
