// The asteroid's shape (docs/asteroid.md), for the space view, where it is a body like any other (spacegl.ts draws it by
// marching a ray to its surface): how far its surface is from its middle in every direction, wrapped round it as the
// other bodies' maps are. The same potato of a rock as the small picture that falls on the city map (asteroid.png,
// art/prototype/terrain/crater.py: PITS and LUMPS are its numbers), with more on it to see close by: small craters, ridges.
// Worked out here a few rows at a time, once an asteroid is first looked at: nothing to load.

/** Its dents and bulges: which way (unit) and how wide (radians) or high. */
const PITS: readonly (readonly [number, number, number, number])[] = [
  [-0.7547, -0.2328, 0.6134, 0.4277],
  [-0.6262, 0.6651, -0.4069, 0.4292],
  [-0.6366, 0.6769, 0.3696, 0.2817],
  [0.2946, -0.3498, -0.8893, 0.2647],
  [0.9509, 0.1068, -0.2904, 0.3051],
  [-0.6804, -0.7296, 0.06897, 0.2708],
  [0.206, -0.5224, 0.8275, 0.4042],
  [0.1708, -0.5406, -0.8238, 0.4741],
  [-0.8842, -0.00126, -0.4671, 0.5992],
  [0.111, -0.9935, -0.0269, 0.4977],
  [-0.3955, -0.9096, -0.1272, 0.5182],
];
const LUMPS: readonly (readonly [number, number, number, number])[] = [
  [0.1878, 0.7961, 0.5753, -0.01178],
  [0.9101, 0.2457, 0.3336, 0.1349],
  [0.0008379, 0.9823, 0.1875, -0.008721],
  [0.8921, -0.4408, 0.09977, -0.0956],
  [-0.2896, 0.4747, 0.8312, 0.09225],
  [0.6903, -0.632, 0.3521, 0.1032],
  [0.1607, -0.4332, 0.8868, 0.005279],
  [0.3119, -0.7979, 0.5159, -0.08738],
  [0.8358, 0.4824, 0.2622, -0.04446],
  [0.9178, 0.1695, -0.359, -0.061],
  [0.7066, 0.5572, 0.4363, 0.05971],
  [0.8064, -0.5885, 0.05864, 0.09635],
];
/** a crater's side: down to its floor within `c` 1, up over its rim there, and out */
function bowl(c: number, w: number): number {
  if (c >= 1) return 0.05 * w * Math.exp(-(c - 1) * 6);
  const up = Math.max(0, (c - 0.7) / 0.3);
  return w * (0.05 * up * up * (3 - 2 * up) - 0.26 * (1 - c * c));
}

/** the picture's own shape, before it is scaled to fit in a ball of 1 */
function plain(x: number, y: number, z: number): number {
  let r = 1;
  for (const [a, b, c, k] of LUMPS) {
    const d = a * x + b * y + c * z;
    if (d > 0) r += k * d ** 5;
  }
  for (const [a, b, c, w] of PITS) r += bowl(Math.acos(Math.max(-1, Math.min(1, a * x + b * y + c * z))) / w, w);
  return r / Math.sqrt(x * x + (y / 0.78) ** 2 + (z / 0.72) ** 2);
}
/** so that all of it, with what is added below, fits in a ball of 1 */
const SCALE = 1 / 1.1;

/** How far its surface is from its middle towards (x, y, z) (unit; its own axes), its furthest point 1: without the
 *  small craters. */
export const rockRadius = (x: number, y: number, z: number): number => plain(x, y, z) * SCALE;

/** Steady numbers from a seed, 0..1. */
function dice(seed: number): () => number {
  let s = seed;
  return () => {
    s = (s + 0x6d2b79f5) | 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
/** Smooth 3D noise, -1..1. */
function noise(seed: number): (x: number, y: number, z: number) => number {
  const N = 32,
    roll = dice(seed),
    g = Float32Array.from({ length: N ** 3 }, () => roll() * 2 - 1);
  return (x, y, z) => {
    const xi = Math.floor(x),
      yi = Math.floor(y),
      zi = Math.floor(z);
    let u = x - xi,
      v = y - yi,
      w = z - zi;
    u = u * u * (3 - 2 * u);
    v = v * v * (3 - 2 * v);
    w = w * w * (3 - 2 * w);
    const at = (i: number, j: number, k: number): number => g[(((zi + k) & 31) * N + ((yi + j) & 31)) * N + ((xi + i) & 31)];
    const row = (j: number, k: number): number => at(0, j, k) * (1 - u) + at(1, j, k) * u;
    return (row(0, 0) * (1 - v) + row(1, 0) * v) * (1 - w) + (row(0, 1) * (1 - v) + row(1, 1) * v) * w;
  };
}

/** One size of its map: a pixel's r, g, b which way the surface there faces (its own axes) times how light its stone is
 *  (TONE to 1), a how far it is from the middle. */
export interface RockLevel {
  w: number;
  h: number;
  px: Float32Array;
}
export const TONE = 0.3;

/** Its map `w` wide (half as high), its rows a few at a time: every yield is a moment to stop. Returns each size, from the
 *  full one down to a pixel high. */
export function* bakeRock(w: number): Generator<void, RockLevel[]> {
  const h = w / 2,
    height = new Float32Array(w * h),
    tone = new Float32Array(w * h);
  const n1 = noise(7),
    n2 = noise(19),
    n3 = noise(43);
  const cosLo = new Float32Array(w),
    sinLo = new Float32Array(w);
  for (let i = 0; i < w; i++) {
    const lo = ((i + 0.5) / w - 0.5) * 2 * Math.PI;
    cosLo[i] = Math.cos(lo);
    sinLo[i] = Math.sin(lo);
  }
  const lat = (j: number): number => (0.5 - (j + 0.5) / h) * Math.PI;
  for (let j = 0; j < h; j++) {
    const y = Math.sin(lat(j)),
      c = Math.cos(lat(j));
    for (let i = 0; i < w; i++) {
      const x = c * sinLo[i],
        z = c * cosLo[i];
      const big = n1(x * 2.3 + 9, y * 2.3 + 9, z * 2.3 + 9),
        mid = n2(x * 6 + 9, y * 6 + 9, z * 6 + 9),
        fine = n3(x * 15 + 40, y * 15 + 40, z * 15 + 40),
        grit = n1(x * 47 + 80, y * 47 + 80, z * 47 + 80);
      // (ridges: where the noise goes through nought)
      const ridge = (1 - Math.abs(mid)) ** 4;
      height[j * w + i] = (plain(x, y, z) + 0.026 * big + 0.026 * (ridge - 0.35) + 0.007 * fine + 0.0028 * grit) * SCALE;
      tone[j * w + i] = 0.63 + 0.1 * big + 0.06 * mid + 0.07 * fine + 0.09 * grit + 0.06 * ridge;
    }
    if (j % 4 === 3) yield;
  }
  // the small craters, many small and a few bigger, each on the pixels round it alone
  const roll = dice(5);
  for (let n = 0; n < 900; n++) {
    const size = Math.min(0.24, 0.016 * (0.012 + roll()) ** -0.68),
      cy = 2 * roll() - 1,
      lo = (roll() - 0.5) * 2 * Math.PI,
      cr = Math.sqrt(1 - cy * cy),
      cx = cr * Math.sin(lo),
      cz = cr * Math.cos(lo),
      fresh = roll(), // (a new one is deep and its rim light, an old one worn down)
      depth = (0.35 + 0.65 * fresh) * 1.15;
    const reach = size * 1.9,
      la = Math.asin(cy);
    const j0 = Math.max(0, Math.floor((0.5 - (la + reach) / Math.PI) * h)),
      j1 = Math.min(h - 1, Math.ceil((0.5 - (la - reach) / Math.PI) * h));
    for (let j = j0; j <= j1; j++) {
      const y = Math.sin(lat(j)),
        c = Math.cos(lat(j));
      const half = Math.abs(la) + reach > 1.5 ? w / 2 : Math.min(w / 2, Math.ceil((reach / Math.max(0.05, c) / (2 * Math.PI)) * w * 1.3)),
        mid = Math.floor((lo / (2 * Math.PI) + 0.5) * w);
      for (let i = mid - half; i < mid + half; i++) {
        const at = j * w + (((i % w) + w) % w),
          k = at - j * w;
        const d = Math.acos(Math.max(-1, Math.min(1, cx * c * sinLo[k] + cy * y + cz * c * cosLo[k]))) / size;
        if (d > 1.9) continue;
        const edge = 1 - Math.max(0, (d - 1.4) / 0.5); // (its rim runs out to nothing)
        height[at] += bowl(d, size) * depth * 1.5 * SCALE * (d < 1 ? 1 : edge);
        tone[at] += d < 0.8 ? -0.07 * (1 - d) * depth : 0.12 * fresh ** 2 * Math.exp(-(((d - 1.1) / 0.3) ** 2));
      }
    }
    if (n % 8 === 7) yield;
  }
  // which way each pixel's surface faces: across the pixels beside it
  let px = new Float32Array(w * h * 4);
  const p = (j: number, i: number, o: number[]): void => {
    // (past a pole: down its other side)
    if (j < 0 || j >= h) {
      j = j < 0 ? 0 : h - 1;
      i += w / 2;
    }
    const k = ((i % w) + w) % w,
      r = height[j * w + k],
      c = Math.cos(lat(j));
    o[0] = r * c * sinLo[k];
    o[1] = r * Math.sin(lat(j));
    o[2] = r * c * cosLo[k];
  };
  const e = [0, 0, 0],
    f = [0, 0, 0],
    n = [0, 0, 0],
    s = [0, 0, 0];
  for (let j = 0; j < h; j++) {
    // (by the poles the pixels are narrow: further along)
    const wide = Math.max(1, Math.min(w / 8, Math.round(1 / Math.cos(lat(j)))));
    for (let i = 0; i < w; i++) {
      p(j, i + wide, e);
      p(j, i - wide, f);
      p(j - 1, i, n);
      p(j + 1, i, s);
      const ax = e[0] - f[0],
        ay = e[1] - f[1],
        az = e[2] - f[2],
        bx = n[0] - s[0],
        by = n[1] - s[1],
        bz = n[2] - s[2];
      const nx = ay * bz - az * by,
        ny = az * bx - ax * bz,
        nz = ax * by - ay * bx;
      const o = j * w + i,
        l = Math.max(TONE, Math.min(1, tone[o])) / (Math.hypot(nx, ny, nz) || 1);
      px[o * 4] = nx * l;
      px[o * 4 + 1] = ny * l;
      px[o * 4 + 2] = nz * l;
      px[o * 4 + 3] = height[o];
    }
    if (j % 8 === 7) yield;
  }
  const out: RockLevel[] = [{ w, h, px }];
  for (let lw = w, lh = h; lw > 1;) {
    const nw = lw >> 1,
      nh = Math.max(1, lh >> 1),
      small = new Float32Array(nw * nh * 4),
      down = lh > 1 ? lw : 0;
    for (let j = 0; j < nh; j++)
      for (let i = 0; i < nw; i++)
        for (let c = 0; c < 4; c++) {
          const a = (j * 2 * lw + i * 2) * 4 + c;
          small[(j * nw + i) * 4 + c] = (px[a] + px[a + 4] + px[a + down * 4] + px[a + down * 4 + 4]) / 4;
        }
    out.push({ w: nw, h: nh, px: small });
    px = small;
    lw = nw;
    lh = nh;
    yield;
  }
  return out;
}
