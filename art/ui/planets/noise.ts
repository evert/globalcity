// Value noise and hashes (as in the shipyard prototype's art.ts), and the palette.

export const C = {
  // Micropolis
  black: '#000000',
  dark: '#3f3f3f',
  mid: '#7f7f7f',
  light: '#bfbfbf',
  white: '#ffffff',
  dirt: '#cc7f66',
  sand: '#997f4c',
  grass: '#00e600',
  forest: '#007f00',
  water: '#6666e6',
  blue: '#0000e6',
  red: '#ff0000',
  yellow: '#ffff00',
  orange: '#ff7f00',
  // the space craft (shipyard)
  sw: '#ececec',
  sg: '#a8a8a8',
  sd: '#6b6b6b',
  panel: '#2f4fa8',
  panelLit: '#5a7fdc',
  gold: '#d8a838',
  tanLit: '#b89a62',
  tan: '#997f4c',
  tanDark: '#7b4b23',
  // space
  space: '#05070d',
  night: '#0b0f1e',
};

/** 4x4 Bayer threshold, 0..1. */
const BAYER = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => (v + 0.5) / 16);
export const bayer = (x: number, y: number): number => BAYER[(y & 3) * 4 + (x & 3)];

export function hash3(x: number, y: number, z: number, seed: number): number {
  let h = Math.imul(x, 374761393) ^ Math.imul(y, 668265263) ^ Math.imul(z, 2147483647) ^ Math.imul(seed, 1274126177);
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
}
export function vnoise(x: number, y: number, z: number, seed: number): number {
  const xi = Math.floor(x),
    yi = Math.floor(y),
    zi = Math.floor(z);
  const xf = x - xi,
    yf = y - yi,
    zf = z - zi;
  const u = xf * xf * (3 - 2 * xf),
    v = yf * yf * (3 - 2 * yf),
    w = zf * zf * (3 - 2 * zf);
  let r = 0;
  for (let k = 0; k < 8; k++) {
    const dx = k & 1,
      dy = (k >> 1) & 1,
      dz = (k >> 2) & 1;
    r += hash3(xi + dx, yi + dy, zi + dz, seed) * (dx ? u : 1 - u) * (dy ? v : 1 - v) * (dz ? w : 1 - w);
  }
  return r;
}
export function fbm(x: number, y: number, z: number, seed: number, oct = 4): number {
  let a = 0.5,
    f = 1,
    r = 0,
    n = 0;
  for (let i = 0; i < oct; i++) {
    r += a * vnoise(x * f, y * f, z * f, seed + i);
    n += a;
    a *= 0.5;
    f *= 2.03;
  }
  return r / n;
}
export const rnd = (a: number, b = 0, c = 0, s = 99): number => hash3(a | 0, b | 0, c | 0, s);

/** A point on the unit sphere: x toward lon 90°E... (any fixed frame will do for noise). */
export const sph = (lon: number, lat: number): [number, number, number] => [Math.cos(lat) * Math.cos(lon), Math.sin(lat), Math.cos(lat) * Math.sin(lon)];

/** '#rrggbb' as a little-endian RGBA word for a Uint32Array view of ImageData. */
export function word(h: string): number {
  const r = parseInt(h.slice(1, 3), 16),
    g = parseInt(h.slice(3, 5), 16),
    b = parseInt(h.slice(5, 7), 16);
  return ((255 << 24) | (b << 16) | (g << 8) | r) >>> 0;
}
export const rgbOf = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16), parseInt(h.slice(3, 5), 16), parseInt(h.slice(5, 7), 16)];
