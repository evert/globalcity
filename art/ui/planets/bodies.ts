// The bodies: each a map baked at the size asked for (from the game's own maps where it has them, else from noise),
// and the short dark-to-light colour lists its pixels are picked from.
import { C, fbm, rnd, sph } from './noise';
import type { Baked, Body, Layer, Src } from './render';

const PI = Math.PI;

/** Runs f for each texel of a W x H map with its longitude and latitude (rad). */
function each(W: number, H: number, f: (i: number, lon: number, lat: number) => void): void {
  for (let y = 0; y < H; y++) {
    const lat = (0.5 - (y + 0.5) / H) * PI;
    for (let x = 0; x < W; x++) f(y * W + x, ((x + 0.5) / W - 0.5) * 2 * PI, lat);
  }
}
function layer(W: number, H: number): Layer {
  return { mat: new Uint8Array(W * H), alb: new Float32Array(W * H).fill(1) };
}
/** East and north slopes of a height map (radius units), times k. */
function slopes(h: Float32Array, W: number, H: number, k: number): { gx: Float32Array; gy: Float32Array } {
  const gx = new Float32Array(W * H),
    gy = new Float32Array(W * H);
  const d = (2 * PI) / W;
  for (let y = 0; y < H; y++) {
    const cl = Math.max(0.08, Math.cos((0.5 - (y + 0.5) / H) * PI));
    const yu = Math.max(0, y - 1),
      yd = Math.min(H - 1, y + 1);
    for (let x = 0; x < W; x++) {
      const xl = (x + W - 1) % W,
        xr = (x + 1) % W;
      gx[y * W + x] = (k * (h[y * W + xr] - h[y * W + xl])) / (2 * d * cl);
      gy[y * W + x] = (k * (h[yu * W + x] - h[yd * W + x])) / ((yd - yu) * d);
    }
  }
  return { gx, gy };
}
const ch = (img: ImageData, i: number, c: number): number => img.data[i * 4 + c] / 255;
const lum = (img: ImageData, i: number): number => (0.3 * img.data[i * 4] + 0.59 * img.data[i * 4 + 1] + 0.11 * img.data[i * 4 + 2]) / 255;
/** The lightness at fraction p of the way up (p 0..1) over a map: for stretching a dull map. */
function pct(img: ImageData, ps: number[]): number[] {
  const hist = new Uint32Array(256);
  const n = img.width * img.height;
  for (let i = 0; i < n; i++) hist[Math.round(lum(img, i) * 255)]++;
  return ps.map((p) => {
    let s = 0;
    for (let v = 0; v < 256; v++) if ((s += hist[v]) >= p * n) return v / 255;
    return 1;
  });
}
const clamp01 = (v: number): number => (v < 0 ? 0 : v > 1 ? 1 : v);
/** The map's lightness, stretched so its darkest 2% are 0 and its lightest 2% are 1. */
function stretched(img: ImageData): (i: number) => number {
  const [lo, hi] = pct(img, [0.02, 0.98]);
  return (i) => clamp01((lum(img, i) - lo) / Math.max(0.02, hi - lo));
}
/** A box blur of a map's lightness (r texels), wrapping round in longitude. */
function blurLum(img: ImageData, r: number): Float32Array {
  const W = img.width,
    H = img.height;
  const a = new Float32Array(W * H),
    b = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) a[i] = lum(img, i);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += a[y * W + ((x + k + W) % W)];
      b[y * W + x] = s / (2 * r + 1);
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let k = -r; k <= r; k++) s += b[Math.min(H - 1, Math.max(0, y + k)) * W + x];
      a[y * W + x] = s / (2 * r + 1);
    }
  return a;
}

// ---- craters (made once on a 512 x 256 map, then stretched to the size asked for) -----------------------------------

const CW = 512,
  CH = 256;
const craterCache = new Map<string, Float32Array>();
/** Heights of a cratered ball (radius units): bowls with raised rims from hashed 3D cells, each tier its own grid. */
function craterField(seed: number, tiers: [grid: number, chance: number, rmin: number, rmax: number][]): Float32Array {
  const key = seed + JSON.stringify(tiers);
  const hit = craterCache.get(key);
  if (hit) return hit;
  const h = new Float32Array(CW * CH);
  each(CW, CH, (i, lon, lat) => {
    const [a, b, c] = sph(lon, lat);
    let v = 0;
    for (let t = 0; t < tiers.length; t++) {
      const [g, chance, r0, r1] = tiers[t];
      const gx = Math.floor(a * g),
        gy = Math.floor(b * g),
        gz = Math.floor(c * g);
      for (let dx = -1; dx <= 1; dx++)
        for (let dy = -1; dy <= 1; dy++)
          for (let dz = -1; dz <= 1; dz++) {
            const cx = gx + dx,
              cy = gy + dy,
              cz = gz + dz;
            const s = seed + t * 101;
            if (rnd(cx, cy, cz, s) > chance) continue;
            let px = (cx + rnd(cx, cy, cz, s + 1)) / g,
              py = (cy + rnd(cx, cy, cz, s + 2)) / g,
              pz = (cz + rnd(cx, cy, cz, s + 3)) / g;
            const pn = Math.hypot(px, py, pz);
            if (pn < 0.3) continue;
            px /= pn;
            py /= pn;
            pz /= pn;
            const rad = (r0 + (r1 - r0) * rnd(cx, cy, cz, s + 4) ** 2) / g;
            const d = Math.hypot(a - px, b - py, c - pz) / rad;
            if (d > 1.6) continue;
            const depth = rad * 0.22;
            if (d < 1) v += depth * (d * d - 1) * 0.9;
            v += depth * 0.35 * Math.exp(-(((d - 1) / 0.2) ** 2));
          }
    }
    h[i] = v;
  });
  craterCache.set(key, h);
  return h;
}
/** A 512 x 256 height map stretched (bilinear) to W x H. */
function resample(h: Float32Array, W: number, H: number): Float32Array {
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const fy = Math.max(0, Math.min(CH - 1.001, ((y + 0.5) / H) * CH - 0.5));
    const y0 = Math.floor(fy),
      ty = fy - y0;
    for (let x = 0; x < W; x++) {
      let fx = ((x + 0.5) / W) * CW - 0.5;
      fx = (fx + CW) % CW;
      const x0 = Math.floor(fx),
        x1 = (x0 + 1) % CW,
        tx = fx - x0;
      const r0 = h[y0 * CW + x0] * (1 - tx) + h[y0 * CW + x1] * tx;
      const r1 = h[(y0 + 1) * CW + x0] * (1 - tx) + h[(y0 + 1) * CW + x1] * tx;
      out[y * W + x] = r0 * (1 - ty) + r1 * ty;
    }
  }
  return out;
}

// ---- colours a body needs beyond the palette ----------------------------------------------------------------------------

/** Mars' rust (the game's Mars ground). */
const M = ['#1e120b', '#693f29', '#8b5739', '#a8653f', '#cc7f66'];
const J = {
  cream: '#e0d4b8',
  creamDim: '#b8a888',
  belt: '#a8805a',
  beltDark: '#6b4a30',
  red: '#c0603c',
  redDark: '#7b3420',
  blue: '#8890a0',
  blueDark: '#4f5868',
};
const SAT = {
  pale: '#e8d8a8',
  gold: '#c8b07a',
  tan: '#9a8058',
  dim: '#5f4c34',
};
const ICE = {
  u0: '#16343a',
  u1: '#3f7a80',
  u2: '#6fb0b8',
  u3: '#a0d8dc',
  n0: '#0c1638',
  n3: '#8fb0f0',
};
const TITAN = ['#000000', '#3f2410', '#7b4b23', '#a8742e', '#c8963c', '#ddb050'];
const VENUS = ['#000000', '#4f3f22', '#8b7448', '#b8a070', '#d8c898', '#eee4c4'];
const BASALT = ['#000000', '#2a1408', '#5a2e14', '#8b4a20', '#b86a30', '#d8904a'];
const IO = {
  y: '#d8c050',
  ochre: '#a88a3a',
  white: '#ece8d0',
  red: '#c05030',
  dark: '#2a2014',
};

// ---- the bodies ---------------------------------------------------------------------------------------------------------

const sun: Body = {
  id: 'sun',
  name: 'Sun',
  ramps: [
    [C.red, C.orange, C.orange, '#ffbf3f', C.yellow, '#ffff9f', C.white],
    [C.black, '#3f1f00', C.tanDark, C.orange],
  ],
  emissive: true,
  gain: 1,
  amb: 0,
  period: 70,
  air: { ramp: [C.red, C.orange], w: 0.06, all: true },
  bake: (W, H) => {
    const g = layer(W, H);
    each(W, H, (i, lon, lat) => {
      const [a, b, c] = sph(lon, lat);
      const gr = fbm(a * 22, b * 22, c * 22, 3, 2);
      const spots = fbm(a * 4 + 1, b * 4, c * 4, 9, 3);
      const belt = Math.abs(lat) > 0.12 && Math.abs(lat) < 0.6;
      if (belt && spots > 0.7) {
        g.mat[i] = 1;
        g.alb[i] = spots > 0.73 ? 0.3 : 0.95;
      } else g.alb[i] = 0.85 + (gr - 0.5) * 0.5;
    });
    return { W, H, ground: g };
  },
};

const mercury: Body = {
  id: 'mercury',
  name: 'Mercury',
  ramps: [[C.black, '#1f1d1b', C.dark, '#5f5a55', C.mid, '#a39d95', C.light, C.white]],
  gain: 1.25,
  amb: 0.05,
  period: 80,
  tilt: 0.05,
  bake: (W, H, src) => {
    const img = src.img('mercury', W, H);
    const L = stretched(img);
    const g = layer(W, H);
    each(W, H, (i) => (g.alb[i] = 0.62 + L(i) * 0.55));
    const h = resample(
      craterField(11, [
        [6, 0.35, 0.3, 0.9],
        [16, 0.3, 0.25, 0.8],
        [36, 0.25, 0.25, 0.7],
      ]),
      W,
      H,
    );
    Object.assign(g, slopes(h, W, H, 1.3));
    return { W, H, ground: g };
  },
};

const venus: Body = {
  id: 'venus',
  name: 'Venus',
  ramps: [VENUS, BASALT],
  gain: 1.6,
  amb: 0.06,
  period: -150,
  cloudPeriod: -28,
  tilt: 0.1,
  cloudy: true,
  air: { ramp: ['#8b7448', '#eee4c4'], w: 0.035 },
  bake: (W, H, src) => {
    const img = src.img('venus', W, H);
    const g = layer(W, H);
    const hgt = new Float32Array(W * H);
    each(W, H, (i) => {
      g.mat[i] = 1;
      g.alb[i] = 0.6 + ch(img, i, 0) * 0.55;
      hgt[i] = (ch(img, i, 1) * 14) / 6052;
    });
    Object.assign(g, slopes(hgt, W, H, 14));
    const cl = layer(W, H);
    each(W, H, (i, lon, lat) => {
      const [a, b, c] = sph(lon, lat);
      // the dark Y: bands bent back toward the equator
      const chev = Math.sin(lon * 1 + Math.abs(lat) * 2.2) * 0.5 + 0.5;
      const n = fbm(a * 2, b * 7, c * 2, 51, 4);
      const pol = Math.abs(lat) > 1.1 ? 0.06 : 0;
      cl.alb[i] = 0.9 + (n - 0.5) * 0.35 - (chev > 0.72 && Math.abs(lat) < 0.9 ? 0.12 : 0) + pol;
    });
    return { W, H, ground: g, clouds: cl };
  },
};

const earth: Body = {
  id: 'earth',
  name: 'Earth',
  ramps: [
    [C.night, C.blue, C.water, C.water],
    [C.black, C.night, C.forest, C.forest, C.grass],
    [C.black, C.forest, C.forest, C.grass, C.grass],
    [C.black, C.tanDark, C.sand, C.tanLit],
    [C.black, C.tanDark, C.forest, C.sand],
    [C.black, C.dark, C.tanDark, C.mid],
    [C.black, C.dark, C.mid, C.light, C.white],
    [C.night, C.dark, C.mid, C.light, C.white],
  ],
  glow: [C.orange, C.yellow],
  glint: { mat: 0, ramp: [C.water, C.light, C.white] },
  gain: 2.2,
  amb: 0.06,
  period: 30,
  cloudPeriod: 26,
  tilt: 0.25,
  roll: -0.3,
  cloudy: true,
  air: { ramp: [C.panel, C.panelLit], w: 0.03 },
  bake: (W, H, src) => {
    const A = src.img('earth-a', W, H),
      B = src.img('earth-b', W, H);
    const g = layer(W, H);
    g.glow = new Uint8Array(W * H);
    const cl = layer(W, H);
    each(W, H, (i, lon, lat) => {
      const water = ch(A, i, 0),
        trees = ch(A, i, 1),
        snow = ch(A, i, 2);
      const dry = ch(B, i, 0),
        tundra = ch(B, i, 1),
        lights = ch(B, i, 2);
      let m: number;
      if (water > 0.5) m = snow > 0.3 ? 6 : 0;
      else if (snow > 0.4) m = 6;
      else if (dry > 0.6) m = 3;
      else if (dry > 0.38) m = 4;
      else if (tundra > 0.5) m = 5;
      else if (trees > 0.35) m = 1;
      else m = 2;
      g.mat[i] = m;
      g.alb[i] = m === 6 ? 0.9 : m === 0 ? 1 : 0.9;
      if (m !== 0 && m !== 6 && rnd(i, 7, 1) < Math.min(0.5, lights * 0.4)) g.glow![i] = rnd(i, 8, 1) < 0.6 ? 2 : 1;
      // the clouds: storm belts, the ITCZ, clear subtropics
      const [a, b, c] = sph(lon, lat);
      const n = fbm(a * 3, b * 9, c * 3, 21, 4) + fbm(a * 9, b * 9, c * 9, 23, 2) * 0.25;
      const al = Math.abs(lat);
      const band = Math.exp(-(((al - 1.0) / 0.25) ** 2)) * 0.07 + Math.exp(-((al / 0.12) ** 2)) * 0.05 - Math.exp(-(((al - 0.45) / 0.15) ** 2)) * 0.05;
      const k = n + band;
      if (k > 0.72) {
        cl.mat[i] = 7;
        cl.alb[i] = k > 0.78 ? 1 : 0.85;
      } else cl.mat[i] = 255;
    });
    return { W, H, ground: g, clouds: cl };
  },
};

const moon: Body = {
  id: 'moon',
  name: 'Moon',
  ramps: [[C.black, C.dark, C.mid, C.mid, C.light, C.light, C.white]],
  gain: 1.15,
  amb: 0.05,
  period: 60,
  tilt: 0.05,
  bake: (W, H, src) => {
    const img = src.img('moon', W, H);
    const g = layer(W, H);
    const hgt = new Float32Array(W * H);
    // the albedo stretched: maria about 0.6, highlands 1
    let lo = 1,
      hi = 0;
    for (let i = 0; i < W * H; i++) {
      const v = ch(img, i, 0);
      lo = Math.min(lo, v);
      hi = Math.max(hi, v);
    }
    const [p5, p95] = (() => {
      const vals = Array.from({ length: 2000 }, (_, k) => ch(img, Math.floor(rnd(k, 3) * W * H), 0)).sort((a, b) => a - b);
      return [vals[100], vals[1900]];
    })();
    each(W, H, (i) => {
      g.alb[i] = 0.42 + clamp01((ch(img, i, 0) - p5) / (p95 - p5)) * 0.7;
      hgt[i] = (ch(img, i, 1) * 20) / 1737;
    });
    Object.assign(g, slopes(hgt, W, H, 6));
    return { W, H, ground: g };
  },
};

const mars: Body = {
  id: 'mars',
  name: 'Mars',
  ramps: [
    [C.black, M[0], M[1], M[2], M[3], M[3]],
    [C.black, M[0], M[1], M[2]],
    [C.black, M[1], M[2], M[3], C.dirt],
    [M[1], C.mid, C.light, C.white],
  ],
  gain: 1.3,
  amb: 0.04,
  period: 31,
  tilt: 0.3,
  roll: -0.25,
  air: { ramp: ['#8b5739', '#cc7f66'], w: 0.02 },
  bake: (W, H, src) => {
    const img = src.img('mars', W, H),
      el = src.img('mars-elev', W, H);
    const L = stretched(img);
    const g = layer(W, H);
    const hgt = new Float32Array(W * H);
    each(W, H, (i, _lon, lat) => {
      const r = img.data[i * 4],
        b = img.data[i * 4 + 2];
      const red = (r - b) / Math.max(1, r + b);
      const v = L(i);
      const cap = (Math.abs(lat) > 1.1 && v > 0.62 && red < 0.42) || (Math.abs(lat) > 1.3 && v > 0.5);
      g.mat[i] = cap ? 3 : v < 0.33 ? 1 : v > 0.72 ? 2 : 0;
      g.alb[i] = cap ? 1 : 0.8 + v * 0.3;
      hgt[i] = (ch(el, i, 0) * 30) / 3390;
    });
    Object.assign(g, slopes(hgt, W, H, 5));
    return { W, H, ground: g };
  },
};

const phobos: Body = {
  id: 'phobos',
  name: 'Phobos',
  ramps: [[C.black, C.dark, C.tanDark, C.sand, C.mid, C.light]],
  gain: 1.25,
  amb: 0.05,
  period: 24,
  tilt: 0.25,
  shape: {
    abc: [0.83, 0.68, 1],
    lumps: [
      [0, 0, 1, -0.07, 0.9], // Stickney
      [0.6, -0.5, -0.62, 0.06, 0.7],
      [-0.7, 0.3, -0.64, -0.05, 0.85],
      [0.2, 0.9, 0.3, -0.06, 0.8],
      [-0.5, -0.6, 0.6, 0.05, 0.75],
    ],
  },
  bake: (W, H, src) => {
    const img = src.img('phobos', W, H);
    const L = stretched(img);
    const g = layer(W, H);
    each(W, H, (i) => (g.alb[i] = 0.55 + L(i) * 0.6));
    return { W, H, ground: g };
  },
};

const deimos: Body = {
  id: 'deimos',
  name: 'Deimos',
  ramps: [[C.black, C.dark, '#6b5f50', C.mid, C.light]],
  gain: 1.2,
  amb: 0.05,
  period: 30,
  tilt: 0.2,
  shape: {
    abc: [0.8, 0.7, 1],
    lumps: [
      [0.3, 0.8, 0.5, -0.1, 0.85],
      [-0.6, -0.3, 0.7, 0.07, 0.6],
      [0.5, -0.4, -0.75, 0.08, 0.7],
      [-0.4, 0.5, -0.75, -0.06, 0.8],
    ],
  },
  bake: (W, H, src) => {
    const img = src.img('deimos', W, H);
    const L = stretched(img);
    const g = layer(W, H);
    each(W, H, (i) => (g.alb[i] = 0.7 + L(i) * 0.45));
    return { W, H, ground: g };
  },
};

const ceres: Body = {
  id: 'ceres',
  name: 'Ceres',
  ramps: [
    [C.black, '#1a1a1a', C.dark, '#5a5a5a', C.mid, C.light],
    [C.dark, C.light, C.white],
  ],
  gain: 1.2,
  amb: 0.05,
  period: 22,
  tilt: 0.05,
  bake: (W, H) => {
    const g = layer(W, H);
    // Occator's bright spots
    const occ = sph((-121 * PI) / 180, (20 * PI) / 180);
    each(W, H, (i, lon, lat) => {
      const [a, b, c] = sph(lon, lat);
      const n = fbm(a * 3 + 2, b * 3, c * 3, 71, 4);
      g.alb[i] = 0.72 + (n - 0.5) * 0.5;
      const d = Math.hypot(a - occ[0], b - occ[1], c - occ[2]);
      if (d < 0.035) g.mat[i] = 1;
      else if (d < 0.05) g.alb[i] += 0.12;
    });
    const h = resample(
      craterField(31, [
        [5, 0.4, 0.35, 0.95],
        [12, 0.3, 0.3, 0.9],
        [28, 0.15, 0.25, 0.8],
      ]),
      W,
      H,
    );
    Object.assign(g, slopes(h, W, H, 1));
    return { W, H, ground: g };
  },
};

const jupiter: Body = {
  id: 'jupiter',
  name: 'Jupiter',
  ramps: [
    [C.black, C.dark, '#8b7b63', J.creamDim, J.cream],
    [C.black, '#3f2a1a', J.beltDark, J.belt, '#c8a07a'],
    [C.black, '#3f1a10', J.redDark, J.red, '#e09070'],
    [C.black, '#2a2f38', J.blueDark, J.blue, '#b0b8c0'],
  ],
  gain: 1.35,
  amb: 0.05,
  period: 16,
  tilt: 0.05,
  bake: (W, H, src) => {
    const img = src.img('jupiter', W, H);
    const L = stretched(img);
    const g = layer(W, H);
    each(W, H, (i) => {
      const r = img.data[i * 4],
        gr = img.data[i * 4 + 1],
        b = img.data[i * 4 + 2];
      const v = L(i);
      const warm = (r - b) / Math.max(1, r + b);
      const orange = (r - gr) / Math.max(1, r + gr);
      let m: number;
      if (orange > 0.1 && warm > 0.17) m = 2;
      else if (warm < -0.03) m = 3;
      else if (v > 0.5 && warm < 0.14) m = 0;
      else m = 1;
      g.mat[i] = m;
      g.alb[i] = 0.75 + v * 0.35;
    });
    return { W, H, ground: g };
  },
};

const io: Body = {
  id: 'io',
  name: 'Io',
  ramps: [
    [C.black, '#4f4218', IO.ochre, IO.y, '#ecdc80'],
    [C.black, '#3f3a2a', '#a8a088', IO.white],
    [C.black, '#4f1a10', '#8b3420', IO.red, '#e08050'],
    [C.black, IO.dark, '#4f3f24'],
    [C.black, '#3f3010', '#7b6428', IO.ochre, '#c8a850'],
  ],
  glow: [C.red, C.orange],
  gain: 1.3,
  amb: 0.05,
  period: 34,
  tilt: 0.05,
  bake: (W, H, src) => {
    const img = src.img('io', W, H);
    const L = stretched(img);
    const g = layer(W, H);
    g.glow = new Uint8Array(W * H);
    each(W, H, (i) => {
      const r = img.data[i * 4],
        gr = img.data[i * 4 + 1],
        b = img.data[i * 4 + 2];
      const v = L(i);
      const sat = (Math.max(r, gr, b) - Math.min(r, gr, b)) / Math.max(1, Math.max(r, gr, b));
      const red = (r - gr) / Math.max(1, r + gr);
      let m: number;
      if (v < 0.12) m = 3;
      else if (red > 0.12) m = 2;
      else if (sat < 0.2 && v > 0.6) m = 1;
      else if (v < 0.45) m = 4;
      else m = 0;
      g.mat[i] = m;
      g.alb[i] = m === 3 ? 0.8 : 0.78 + v * 0.3;
      // the volcanoes glow at night
      if (v < 0.08 && rnd(i, 4, 2) < 0.7) g.glow![i] = rnd(i, 5, 2) < 0.5 ? 1 : 2;
    });
    return { W, H, ground: g };
  },
};

const europa: Body = {
  id: 'europa',
  name: 'Europa',
  ramps: [
    [C.black, C.dark, C.mid, C.light, '#e8e4dc', C.white],
    [C.black, '#3f2a1a', C.tanDark, '#a8805a', '#c8b098'],
    [C.black, '#2a1408', '#5a2e14', C.tanDark, '#8b5739'],
  ],
  gain: 1.5,
  amb: 0.05,
  period: 40,
  tilt: 0.05,
  bake: (W, H, src) => {
    const img = src.img('europa', W, H);
    const L = stretched(img);
    const blur = blurLum(img, Math.max(1, Math.round(W / 128)));
    const g = layer(W, H);
    // the long cracks, a pixel wide at any size: arcs of small circles
    const arcs = Array.from({ length: W <= 128 ? 10 : 28 }, (_, k) => {
      const p = sph(rnd(k, 1, 5) * 2 * PI, Math.asin(rnd(k, 2, 5) * 2 - 1));
      const q = sph(rnd(k, 3, 5) * 2 * PI, Math.asin(rnd(k, 4, 5) * 2 - 1));
      return {
        p,
        q,
        th: 0.5 + rnd(k, 6, 5) * 1.0,
        keep: -0.1 + rnd(k, 7, 5) * 0.6,
      };
    });
    const wid = (0.55 * PI) / H;
    each(W, H, (i, lon, lat) => {
      const v = L(i);
      const hp = lum(img, i) - blur[i];
      const u = sph(lon, lat);
      let crack = false;
      for (const a of arcs) {
        const d = Math.acos(Math.max(-1, Math.min(1, u[0] * a.p[0] + u[1] * a.p[1] + u[2] * a.p[2])));
        if (Math.abs(d - a.th) < wid / Math.max(0.3, Math.cos(lat) ** 0.2) && u[0] * a.q[0] + u[1] * a.q[1] + u[2] * a.q[2] > a.keep) {
          crack = true;
          break;
        }
      }
      // the cracks: darker than round them
      if (crack || (W >= 512 && hp < -0.035)) {
        g.mat[i] = 2;
        g.alb[i] = 0.95;
      } else if (v < 0.35) {
        g.mat[i] = 1;
        g.alb[i] = 0.8 + v * 0.4;
      } else g.alb[i] = 0.7 + v * 0.35;
    });
    return { W, H, ground: g };
  },
};

const ganymede: Body = {
  id: 'ganymede',
  name: 'Ganymede',
  ramps: [
    [C.black, '#2a2520', '#4f453a', '#7a6b5a', '#968670'],
    [C.black, C.dark, C.mid, C.light, '#d8d8d0'],
  ],
  gain: 1.35,
  amb: 0.05,
  period: 46,
  tilt: 0.05,
  bake: (W, H, src) => {
    const img = src.img('ganymede', W, H);
    const L = stretched(img);
    const g = layer(W, H);
    each(W, H, (i) => {
      const v = L(i);
      g.mat[i] = v < 0.42 ? 0 : 1;
      g.alb[i] = v < 0.42 ? 0.75 + v * 0.6 : 0.6 + v * 0.45;
    });
    return { W, H, ground: g };
  },
};

const callisto: Body = {
  id: 'callisto',
  name: 'Callisto',
  ramps: [[C.black, '#1f1a16', '#3a322a', '#5f554a', C.mid, C.light, C.white]],
  gain: 1.25,
  amb: 0.05,
  period: 52,
  tilt: 0.05,
  bake: (W, H, src) => {
    const img = src.img('callisto', W, H);
    const L = stretched(img);
    const g = layer(W, H);
    each(W, H, (i) => (g.alb[i] = 0.42 + L(i) ** 1.4 * 0.8));
    return { W, H, ground: g };
  },
};

/** Saturn's rings (radii of Saturn): opacity and brightness. */
function saturnRings(rho: number): [number, number] {
  if (rho < 1.24) return [0, 0];
  if (rho < 1.53) return [0.3 + (rho - 1.24) * 0.4, 0.35]; // C
  if (rho < 1.95) return [0.92, 0.75 + (rho - 1.53) * 0.6]; // B
  if (rho < 2.03) return [0.08, 0.2]; // Cassini division
  if (rho > 2.21 && rho < 2.225) return [0.15, 0.4]; // Encke gap
  if (rho < 2.27) return [0.75, 0.66]; // A
  return [0, 0];
}

const saturn: Body = {
  id: 'saturn',
  name: 'Saturn',
  ramps: [
    [C.black, SAT.dim, SAT.tan, SAT.gold, SAT.pale],
    [C.black, '#3f3020', SAT.dim, SAT.tan, SAT.gold],
    [C.black, '#2f3438', '#5f6a6a', '#8a9490', '#b0b8b0'],
  ],
  gain: 1.35,
  amb: 0.05,
  period: 17,
  tilt: 0.42,
  roll: -0.12,
  ring: {
    inner: 1.24,
    outer: 2.27,
    at: saturnRings,
    ramp: [C.black, '#2a2218', SAT.dim, SAT.tan, SAT.gold, '#ddd0b0'],
  },
  bake: (W, H, src) => {
    const img = src.img('saturn', W, H);
    const L = stretched(img);
    const g = layer(W, H);
    each(W, H, (i, _lon, lat) => {
      const r = img.data[i * 4],
        b = img.data[i * 4 + 2];
      const v = L(i);
      const warm = (r - b) / Math.max(1, r + b);
      g.mat[i] = lat > 1.1 && warm < 0.18 ? 2 : v < 0.4 ? 1 : 0;
      g.alb[i] = 0.78 + v * 0.3;
    });
    return { W, H, ground: g };
  },
};

const titan: Body = {
  id: 'titan',
  name: 'Titan',
  ramps: [TITAN, [C.black, '#2a1a0c', '#5a3a1a', '#8b6a3a', '#b89a62'], [C.black, '#1f140a', '#3f2a14', '#5a3a1a']],
  gain: 1.5,
  amb: 0.07,
  period: 50,
  cloudPeriod: 48,
  tilt: 0.1,
  cloudy: true,
  air: { ramp: [C.panel, C.panelLit], w: 0.05 },
  bake: (W, H, src) => {
    const img = src.img('titan', W, H);
    const L = stretched(img);
    const g = layer(W, H);
    each(W, H, (i) => {
      const v = L(i);
      g.mat[i] = v < 0.35 ? 2 : 1;
      g.alb[i] = 0.7 + v * 0.4;
    });
    const cl = layer(W, H);
    each(W, H, (i, lon, lat) => {
      const [a, b, c] = sph(lon, lat);
      const n = fbm(a * 2, b * 6, c * 2, 81, 3);
      // the darker hood over the north
      cl.alb[i] = 0.92 + (n - 0.5) * 0.15 - (lat > 0.9 ? 0.15 : 0);
    });
    return { W, H, ground: g, clouds: cl };
  },
};

/** An icy moon: its map's lightness on one ramp, or two (dark ground under `cut`). */
const icy = (id: string, name: string, ramps: string[][], cut = 0, lo = 0.55, gain = 1.4): Body => ({
  id,
  name,
  ramps,
  gain,
  amb: 0.05,
  period: 40,
  tilt: 0.1,
  bake: (W, H, src) => {
    const L = stretched(src.img(id, W, H));
    const g = layer(W, H);
    each(W, H, (i) => {
      const v = L(i);
      g.mat[i] = v < cut ? 1 : 0;
      g.alb[i] = lo + v * (1.1 - lo);
    });
    return { W, H, ground: g };
  },
});
const enceladus = icy('enceladus', 'Enceladus', [[C.black, '#33424f', '#7f98a8', '#b8ccd6', '#dfeaf0', C.white]], 0, 0.6, 1.6);
const tethys = icy('tethys', 'Tethys', [[C.black, C.dark, C.mid, C.light, '#dcdcd4', C.white]]);
const dione = icy('dione', 'Dione', [
  [C.black, '#2e3138', '#666a72', '#9a9ea4', '#c8cace', C.white],
  [C.black, '#1f2126', '#44474e', '#6a6e76', '#8c9096'],
], 0.4);
const rhea = icy('rhea', 'Rhea', [[C.black, '#2c2824', '#5f5850', '#928a7e', '#bdb5a8', '#e4ddd0']]);
const iapetus = icy('iapetus', 'Iapetus', [
  [C.black, '#3a342c', '#80786a', '#bdb4a2', '#e8e2d4', C.white],
  [C.black, '#1a120c', '#332318', '#4c3524', '#644833'],
], 0.42, 0.7);
const titania = icy('titania', 'Titania', [[C.black, '#2b2523', '#5e524d', '#8f807a', '#b6a69e', '#dccfc6']]);
const oberon = icy('oberon', 'Oberon', [[C.black, '#241a18', '#4e3b37', '#7a5f58', '#9c7f76', '#c4aaa0']]);
const triton = icy('triton', 'Triton', [
  [C.black, '#3a2c2c', '#7e6460', '#b89790', '#dcc0b8', '#f4e4dc'],
  [C.black, '#26343a', '#50686e', '#7f9a9c', '#a8c0be'],
], 0.4);

/** Faint thin rings, for Uranus. */
function uranusRings(rho: number): [number, number] {
  if (Math.abs(rho - 2.0) < 0.03) return [0.7, 0.9]; // epsilon
  if (rho > 1.62 && rho < 1.9 && Math.abs(((rho - 1.62) / 0.07) % 1) < 0.25) return [0.3, 0.6];
  return [0, 0];
}

const uranus: Body = {
  id: 'uranus',
  name: 'Uranus',
  ramps: [[C.black, ICE.u0, ICE.u1, ICE.u2, ICE.u3]],
  gain: 1.5,
  amb: 0.06,
  period: -20,
  tilt: 0.3,
  roll: 1.71,
  ring: {
    inner: 1.6,
    outer: 2.05,
    at: uranusRings,
    ramp: [C.black, C.dark, C.mid, C.light],
  },
  bake: (W, H) => {
    const g = layer(W, H);
    each(W, H, (i, lon, lat) => {
      const [a, b, c] = sph(lon, lat);
      const band = Math.sin(lat * 9) * 0.02 + fbm(a * 1.5, b * 12, c * 1.5, 91, 3) * 0.06;
      g.alb[i] = 0.9 + band + (lat < -0.9 ? 0.07 : 0);
    });
    return { W, H, ground: g };
  },
};

const neptune: Body = {
  id: 'neptune',
  name: 'Neptune',
  ramps: [
    [C.black, ICE.n0, C.panel, C.panelLit, ICE.n3],
    [C.black, '#060a1e', ICE.n0, '#1f2f70'],
    [C.black, C.panel, C.light, C.white],
  ],
  gain: 1.45,
  amb: 0.06,
  period: 18,
  tilt: 0.3,
  roll: 0.2,
  bake: (W, H) => {
    const g = layer(W, H);
    // the Great Dark Spot and its bright companions; streaks of cirrus
    const spotLon = 0.8,
      spotLat = -0.35;
    each(W, H, (i, lon, lat) => {
      const [a, b, c] = sph(lon, lat);
      const n = fbm(a * 2, b * 10, c * 2, 101, 4);
      g.alb[i] = 0.82 + (n - 0.5) * 0.3 + (Math.abs(lat + 0.9) < 0.1 ? -0.1 : 0);
      let dl = lon - spotLon;
      dl -= Math.round(dl / (2 * PI)) * 2 * PI;
      const e = (dl / 0.3) ** 2 + ((lat - spotLat) / 0.13) ** 2;
      if (e < 1) g.mat[i] = 1;
      else if (e < 2.2 && lat < spotLat - 0.05 && fbm(a * 12, b * 12, c * 12, 103, 2) > 0.55) g.mat[i] = 2;
      const streak = fbm(a * 3, b * 30, c * 3, 107, 3);
      if (streak > 0.7 && Math.abs(lat) > 0.3 && Math.abs(lat) < 1.0) g.mat[i] = 2;
    });
    return { W, H, ground: g };
  },
};

export const BODIES: Body[] = [
  sun,
  mercury,
  venus,
  earth,
  moon,
  mars,
  phobos,
  deimos,
  ceres,
  jupiter,
  io,
  europa,
  ganymede,
  callisto,
  saturn,
  enceladus,
  tethys,
  dione,
  rhea,
  titan,
  iapetus,
  uranus,
  titania,
  oberon,
  neptune,
  triton,
];
export type { Src, Baked };
