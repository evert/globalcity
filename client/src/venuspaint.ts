// Pictures of what the Venus landers bring back (venuspanel.ts), in art pixels and the game's colours (Venus' six basalts,
// shared/src/biomeart.ts, and the Micropolis palette): a photo all round, a core, a recording, a sample of air; and the
// ship with the landers it has left.
import { SHIP_LANDERS, type LanderFinding, type LanderPacket, type LanderSight } from '@globalcity/shared';
import { VENUS_CAPSULE, VENUS_LANDER, drawPixels } from './capsule.ts';

const GROUND = ['#523619', '#6e4a1e', '#8b6126', '#a77a30', '#c3943f', '#dcb057'],
  SPECK = ['#3a2510', '#513512', '#694718', '#7f5b20', '#98702c', '#b08a3d'];
const WHITE = '#ffffff',
  LIGHT = '#bfbfbf',
  MID = '#7f7f7f',
  DARK = '#404040',
  BLACK = '#000000',
  ORANGE = '#ff7f00',
  RED = '#ff0000',
  YELLOW = '#ffff00';

/** A lander on Venus' ground: the milestones' icon, `size` CSS px. */
export function paintLanderIcon(c: HTMLCanvasElement, size: number): void {
  c.width = c.height = 24;
  c.style.width = c.style.height = `${size}px`;
  const g = c.getContext('2d')!;
  for (let y = 0; y < 24; y++) for (let x = 0; x < 24; x++) dot(g, x, y, (hash(x, y, 3) < 0.12 ? SPECK : GROUND)[hash(x >> 2, y >> 2, 9) < 0.5 ? 2 : 3]);
  drawPixels(g, VENUS_LANDER, 12, 12, 1);
}

const hash = (a: number, b: number, c = 0): number => {
  let h = (a * 374_761_393 + b * 668_265_263 + c * 2_147_483_647) | 0;
  h = Math.imul(h ^ (h >>> 13), 1_274_126_177);
  h = Math.imul(h ^ (h >>> 15), 1_103_515_245);
  return ((h ^ (h >>> 16)) >>> 0) / 4_294_967_296;
};
const canvas = (w: number, h: number): [HTMLCanvasElement, CanvasRenderingContext2D] => {
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  return [c, c.getContext('2d', { willReadFrequently: true })!];
};
const dot = (g: CanvasRenderingContext2D, x: number, y: number, c: string, w = 1, h = 1): void => {
  g.fillStyle = c;
  g.fillRect(Math.round(x), Math.round(y), w, h);
};

// --- a photo: all round, from north by east to north -----------------------------------------------------------------------
export const PHOTO_W = 176,
  PHOTO_H = 46;
function paintPhoto(sights: readonly LanderSight[], rough: number, seed: number, tipped: boolean, erupts = false): HTMLCanvasElement {
  const [c, q] = canvas(PHOTO_W, PHOTO_H);
  const HZ = 25;
  for (let y = 0; y < HZ; y++) for (let x = 0; x < PHOTO_W; x++) dot(q, x, y, y / HZ + (hash(x, y, 4) - 0.5) * 0.12 < 0.42 ? GROUND[4] : GROUND[5]);
  for (let y = HZ; y < PHOTO_H; y++)
    for (let x = 0; x < PHOTO_W; x++) dot(q, x, y, GROUND[Math.max(0, Math.min(5, Math.floor(3.4 - (y - HZ) / 11 + (hash(x, y, 6) - 0.5) * 0.5)))]);
  const X = (angle: number): number => (((angle + Math.PI / 2) / (2 * Math.PI)) * PHOTO_W + 2 * PHOTO_W) % PHOTO_W;
  // (what runs off one side comes in at the other)
  const put = (x: number, y: number, col: string, w = 1): void => {
    for (let k = 0; k < w; k++) dot(q, (((Math.round(x) + k) % PHOTO_W) + PHOTO_W) % PHOTO_W, y, col);
  };
  const tall = (h: number, far: number): number => Math.max(1, (h / 1000) * (2.7 / (0.8 + far * 0.45)));
  for (const s of sights.filter((z) => z.what === 'peak')) {
    if (s.far < 0.1) continue;
    const top = Math.min(22, tall(s.h!, s.far)),
      wide = Math.min(70, top * 2.1 + 4);
    for (let u = -wide; u <= wide; u++) {
      const y = top * Math.max(0, 1 - Math.abs(u) / wide) ** 1.3 + (hash(Math.round(u), 2, seed) - 0.5);
      for (let k = 0; k < Math.round(y); k++) put(X(s.angle) + u, HZ - 1 - k, u + (hash(Math.round(u), k) - 0.5) * 5 < 0 ? GROUND[2] : GROUND[1]);
    }
  }
  for (const s of sights.filter((z) => z.what === 'frost' && z.far >= 0.1)) {
    // (on the mountain that stands there)
    const up = Math.min(19, tall(s.h!, s.far) * 0.75),
      r = Math.max(2, Math.round(9 / (1 + s.far)));
    for (let u = -r * 2; u <= r * 2; u++)
      for (let k = -r; k <= r; k++)
        if ((u / 2) ** 2 + k * k <= r * r && hash(u, k, 9) > 0.3) {
          const x = ((Math.round(X(s.angle) + u) % PHOTO_W) + PHOTO_W) % PHOTO_W,
            y = Math.round(HZ - up + k);
          if (y >= HZ || y < 0) continue;
          const d = q.getImageData(x, y, 1, 1).data;
          if (d[0] < 0x9c) dot(q, x, y, hash(u, k) < 0.3 ? LIGHT : WHITE);
        }
  }
  for (const s of sights.filter((z) => z.what === 'smoke')) {
    const here = s.far < 0.1,
      x0 = here ? PHOTO_W * 0.4 : X(s.angle),
      from = here ? HZ + 3 : HZ - Math.min(22, tall(8000, s.far)) + 1,
      near = here ? 5 : Math.max(1, 3.4 / (0.6 + s.far * 0.4));
    // at rest a thread of grey smoke; at work a black cloud that spreads over the sky
    const r0 = erupts ? near * 1.7 : near * 0.6;
    for (let y = from; y >= 0; y--) {
      const k = (from - y) / 24,
        r = r0 * (1 + k * (erupts ? 3.4 : 1.4));
      for (let u = -r; u <= r; u++) {
        if (hash(Math.round(u), y, 5) <= 0.15) continue;
        const n = hash(Math.round(u / 2), y >> 1, 6);
        put(x0 + u + k * (erupts ? 4 : 9), y, erupts ? (n < 0.7 ? BLACK : DARK) : n < 0.5 ? MID : LIGHT);
      }
    }
    if (!erupts) continue;
    // fire out of its top, what it throws up coming down round it, and lava down its side
    const size = here ? 2.2 : Math.max(0.8, near / 2);
    for (let k = 0; k < 170; k++) {
      const up = hash(k, 1, seed) * Math.min(from, 18 * size),
        out = (hash(k, 2, seed) - 0.5) * (4 + up * 1.7 * Math.max(1, size));
      put(x0 + out, Math.round(from - up + Math.abs(out) * 0.4), up < 7 * size ? YELLOW : k % 3 ? ORANGE : RED, up < 8 * size ? 3 : 2);
    }
    for (let y = from; y < (here ? PHOTO_H : HZ); y++) put(x0 + Math.round(Math.sin(y / 2)) - 1, y, y % 2 ? ORANGE : RED, here ? 5 : 3);
  }
  for (const s of sights) {
    const x = X(s.angle),
      y = s.far < 0.1 ? PHOTO_H - 9 : Math.round(HZ + 1 + 12 / (0.4 + s.far * 1.3)),
      r = s.far < 0.1 ? PHOTO_W / 2 : Math.round(26 / (0.6 + s.far));
    if (s.what === 'channel')
      for (let u = -r; u <= r; u++) {
        const yy = y + Math.round(1.2 * Math.sin(u / 5)),
          th = s.far < 0.1 ? 5 : s.far < 1.6 ? 3 : 2;
        put(x + u, yy - 1, GROUND[5]);
        for (let k = 0; k < th; k++) put(x + u, Math.min(PHOTO_H - 1, yy + k), k === th - 1 ? SPECK[0] : GROUND[0]);
      }
    if (s.what === 'rift')
      for (let u = -r; u <= r; u++) {
        const yy = y + Math.round(2 * hash(Math.round(u / 3), 1, seed) + 1.5 * hash(u, 2));
        put(x + u, yy, BLACK);
        if (s.far < 1.6) put(x + u, Math.min(PHOTO_H - 1, yy + 1), BLACK);
        if (u % 7 === 0) for (let k = 1; k < 4; k++) put(x + u + k, Math.min(PHOTO_H - 1, yy + k), BLACK);
      }
    if (s.what === 'folds')
      for (let u = -r; u <= r; u++) {
        const k = Math.round(2 + 2 * Math.abs(Math.sin(u / 3)));
        for (let v = 0; v < k; v++) put(x + u, HZ - 1 - v, v === k - 1 ? GROUND[5] : SPECK[1]);
      }
    if (s.what === 'frost' && s.far < 0.1)
      for (let k = 0; k < 1500; k++) dot(q, hash(k, 1) * PHOTO_W, HZ + 1 + hash(k, 2) * (PHOTO_H - HZ), k % 4 ? WHITE : LIGHT);
  }
  // slabs close by, as many as the ground is rough
  for (let n = 0; n < 5 + rough * 6; n++) {
    const y = HZ + 3 + Math.floor(hash(n, 4, seed) * (PHOTO_H - HZ - 4)),
      w = 2 + Math.floor(hash(n, 1, seed) * (y - HZ) * 0.7),
      x = Math.floor(hash(n, 3, seed) * PHOTO_W);
    put(x, y, GROUND[5], w);
    put(x + 1, Math.min(PHOTO_H - 1, y + 1), SPECK[0], w);
  }
  // (on its side: the other half of it is the ground against the glass)
  if (tipped)
    for (let y = 0; y < PHOTO_H; y++)
      for (let x = PHOTO_W / 2; x < PHOTO_W; x++)
        dot(q, x, y, GROUND[Math.max(0, Math.min(2, Math.floor(1 + (hash(x >> 2, y >> 2, seed) - 0.4) * 2 + (hash(x, y) - 0.5) * 0.7)))]);
  return c;
}

// --- the ship -------------------------------------------------------------------------------------------------------------------
export const SHIP_H = 44;
/** The ship over Venus with the landers it has left, at `w` art px wide, `s` device px to each; `t`: ms. */
export function drawShip(q: CanvasRenderingContext2D, craft: HTMLImageElement, landers: number, w: number, s: number, t: number): void {
  const of = SHIP_LANDERS;
  const P = (x: number, y: number, c: string, wide = 1, h = 1): void => {
    q.fillStyle = c;
    q.fillRect(Math.round(x) * s, Math.round(y) * s, wide * s, h * s);
  };
  q.imageSmoothingEnabled = false;
  P(0, 0, '#05070c', w, SHIP_H);
  for (let k = 0; k < 40; k++) P(hash(k, 1) * w, hash(k, 2) * 26, k % 5 ? MID : WHITE);
  // the top of its clouds, going by below
  const go = Math.floor(t / 400);
  for (let x = 0; x < w; x++) {
    const top = 33 + Math.round(((x - w / 2) / 40) ** 2 * 1.1);
    for (let y = top; y < SHIP_H; y++) {
      const band = Math.sin((y - top) * 0.9 + Math.sin((x + go) / 19) * 1.6) + (hash(x + go, y, 2) - 0.5) * 1.5;
      P(x, y, y === top ? WHITE : band > 0.6 ? '#f0d58f' : band > -0.4 ? GROUND[5] : GROUND[4]);
    }
  }
  // its engine and panels, and a frame the landers hang from
  const X = Math.round(w / 2) - 44,
    Y = 5;
  P(X + 12, Y + 8, BLACK, 12 * of + 7, 5);
  for (let x = -3; x < 12 * of + 2; x++) P(X + 16 + x, Y + 9, x % 4 ? LIGHT : MID);
  for (let x = -3; x < 12 * of + 2; x++) P(X + 16 + x, Y + 11, x % 4 ? MID : DARK);
  for (let x = 0; x < 12 * of + 2; x += 2) P(X + 16 + x, Y + 10, x % 4 ? DARK : '#d9a520');
  if (craft.width) q.drawImage(craft, X * s, Y * s, 19 * s, 19 * s);
  for (let k = 0; k < of; k++) {
    const x = X + 24 + k * 12;
    P(x - 1, Y + 12, BLACK, 3, 3);
    P(x, Y + 12, '#d9a520', 1, 3);
    if (k < landers) drawPixels(q, VENUS_CAPSULE, (x + 0.5) * s, (Y + 17.5) * s, s);
  }
}

// --- what else comes back: a core, a recording, a sample of air --------------------------------------------------------------------
const SLIP_H = 30;
/** A core out of the drill, lying on its side: what was on top to the left, `holes` drills long. */
function paintCore(ground: string, holes: number, seed: number): HTMLCanvasElement {
  const [c, q] = canvas(PHOTO_W, SLIP_H);
  dot(q, 0, 0, '#141a26', PHOTO_W, SLIP_H);
  const L = 48 + holes * 56;
  dot(q, 7, 5, BLACK, L + 2, 20);
  for (let x = 0; x < L; x++)
    for (let y = 0; y < 18; y++) {
      const n = hash(x >> 1, y >> 1, seed) + (hash(x, y, seed) - 0.5) * 0.5,
        edge = x + (hash(y >> 1, 3, seed) - 0.5) * 8;
      let col = ['#5a5148', '#6b6055', '#7f7367'][Math.max(0, Math.min(2, Math.floor(n * 3)))];
      if (ground === 'folds') col = Math.sin((x + 5 * Math.sin(y / 4)) / 3) > 0.2 ? GROUND[3] : n > 0.5 ? GROUND[1] : GROUND[2];
      if (ground === 'mountain' || (ground === 'frost' && edge >= 62)) col = n > 0.75 ? '#a0522a' : n > 0.4 ? DARK : '#57504a';
      if (ground === 'frost' && edge < 62) col = n > 0.8 ? MID : n > 0.35 ? WHITE : LIGHT;
      if (ground === 'channel')
        col =
          edge < 88
            ? n > 0.7
              ? GROUND[1]
              : SPECK[0]
            : Math.sin((x - y * 0.6) / 5 + 2 * n) > 0.3
              ? ORANGE
              : Math.sin((x - y * 0.6) / 5 + 2 * n) > -0.4
                ? YELLOW
                : '#b03a00';
      dot(q, 8 + x, 6 + y, col);
    }
  for (let x = 0; x < L; x++) {
    if (hash(x, 1, seed) > 0.25) dot(q, 8 + x, 6, WHITE);
    dot(q, 8 + x, 23, BLACK);
  }
  // (a mark where one drill ended and the next went on)
  for (let k = 1; k < holes; k++) dot(q, 8 + Math.round((L * k) / holes), 2, YELLOW, 1, 26);
  return c;
}
/** What the microphone heard from `from` to `to`: wind, beats (`near` ones shake the lot) and eruptions. */
function paintTrace(f: { from: number; to: number; beats: readonly number[]; near: boolean; tremors: readonly number[] }, seed: number): HTMLCanvasElement {
  const [c, q] = canvas(PHOTO_W, SLIP_H);
  dot(q, 0, 0, '#141a26', PHOTO_W, SLIP_H);
  for (let x = 0; x < PHOTO_W; x += 8) dot(q, x, SLIP_H / 2, '#2c3446', 4, 1);
  for (let x = 0; x < PHOTO_W; x++) {
    const t = f.from + (x / PHOTO_W) * (f.to - f.from),
      w = ((f.to - f.from) / 20) * 0.9;
    let a = 1 + hash(x, 1, seed) * 1.6,
      col = LIGHT;
    for (const b of f.beats) {
      const d = t - b;
      if (d >= 0 && d < 5 * w) [a, col] = [a + (f.near ? 13 : 5) * Math.exp(-d / w) * (0.4 + 0.6 * hash(x, 2, seed)), '#7ddc5c'];
    }
    for (const b of f.tremors) {
      const d = t - b;
      if (d >= 0 && d < 7 * w) [a, col] = [a + 6 * Math.sin((Math.PI * d) / (7 * w)) * hash(x, 3, seed), ORANGE];
    }
    const h = Math.min(14, Math.round(a));
    dot(q, x, SLIP_H / 2 - h, col, 1, 2 * h);
  }
  return c;
}
/** The gas in the air sensor, as peaks: carbon dioxide, nitrogen, and sulphur dioxide as much as there is. */
function paintAir(ppm: number, seed: number): HTMLCanvasElement {
  const [c, q] = canvas(PHOTO_W, SLIP_H);
  dot(q, 0, 0, '#141a26', PHOTO_W, SLIP_H);
  for (const [at2, high, wide, col] of [
    [30, 24, 4, LIGHT],
    [70, 9, 3, LIGHT],
    [122, Math.min(25, 2 + ppm / 95), 5, YELLOW],
  ] as const)
    for (let x = -wide * 3; x <= wide * 3; x++) {
      const h = Math.round(high * Math.exp(-((x / wide) ** 2)));
      if (h > 0) dot(q, at2 + x, SLIP_H - 3 - h, col, 1, h);
    }
  for (let x = 0; x < PHOTO_W; x++) dot(q, x, SLIP_H - 3 - (hash(x, 4, seed) > 0.6 ? 1 : 0), MID);
  return c;
}

/** What a lander's packet looks like; `rough`: the ground it stood on, `seed`: the same for the same one. */
export function paintFinding(p: LanderPacket, f: LanderFinding, rough: number, seed: number): HTMLCanvasElement {
  if (f.job === 'photo') return paintPhoto(f.sights, rough, seed, f.tipped, f.erupts);
  if (f.job === 'air') return paintAir(f.ppm, seed + p.to);
  if (f.job === 'drill') return paintCore(f.ground, f.through ? 2 : 1, seed + p.to);
  return paintTrace({ from: p.from, to: p.to, beats: f.quakes, near: f.here, tremors: f.eruptions }, seed + p.to);
}
