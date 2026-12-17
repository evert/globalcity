// Where things are on Venus, for the landers (docs/venus.md): the old folded hills (the tesserae), the mountains, the
// metal frost high on them, the lava channels (Baltis Vallis and others), and the volcanoes that can be at work. From
// the real map (the world's heights and roughness) and the real names' places, sizes and extents (USGS Gazetteer of
// Planetary Nomenclature), landing square by landing square (VENUS_SQUARE): x and y are squares here, unless it says tiles.
// Worked out once, as the server starts. What lies where is on the map for all to see (VENUS_ON:
// the ground file and the map's images, worldmap.ts); when it erupts is the city's that recorded it (venusmissions.ts).
import fs from 'node:fs';
import { VENUS_H, VENUS_ON, VENUS_SQUARE, VENUS_W, venusGround, venusSurface, type LanderSpan, type VenusGroundMap } from '@globalcity/shared';

const W = VENUS_W / VENUS_SQUARE,
  H = VENUS_H / VENUS_SQUARE,
  /** km across a square at the equator */
  SQUARE_KM = 148.5;
/** [name, latitude, east longitude, length or size (km), its extents when they are known: latitudes and longitudes] */
type Named = readonly [string, number, number, number, (readonly [number, number, number, number])?];

const TESSERAE: readonly Named[] = [
  ['Sudenitsa', 33, 270, 4200],
  ['Manatum', -4, 64, 3800],
  ['Fortuna', 69.9, 45.1, 2801, [65, 70.3, 14.7, 82.1]],
  ['Haasttse baad', 6, 127, 2600],
  ['Tellus', 42.6, 76.8, 2329, [36.1, 49.1, 72.7, 81]],
  ['Athena', 35, 175, 1800],
  ['Gegute', 17, 121, 1600],
  ['Cocomama', -62, 23, 1600],
  ['Chimon mana', -3, 270, 1500],
  ['Bathkol', 61, 200, 1485],
  ['Tushita', -42, 54, 1400, [-40, -39, 47, 60]],
  ['Senectus', 50, 292, 1400],
  ['Dekla', 57.4, 71.8, 1363, [53.3, 56.2, 62.4, 82.7]],
  ['Manzan Gurme', 39, 359.5, 1354, [33, 45.6, -3, 0.7]],
  ['Xi Wang mu', -30, 62, 1300],
  ['Minu Anni', -20, 30, 1300],
  ['Lahevhev', 29, 189, 1300],
  ['Shimti', 31.9, 97.7, 1275, [27.3, 36.4, 93.7, 102.6]],
  ['Jyestha', 65, 343.4, 1252, [63.2, 67.3, 329.1, 357.6]],
  ['Yuki Onne', 39, 261, 1200],
  ['Vako nana', 27, 40, 1200],
  ['Pasom mana', -33, 49, 1200],
  ['Nedolya', 5, 294, 1200],
  ['Likho', 40, 134, 1200],
  ['Husbishag', -28, 101, 1100],
  ['Dolya', -8, 296, 1100],
  ['Ananke', 53.3, 137, 1060, [50.2, 57.1, 128.5, 137.4]],
  ['Meskhent', 65.8, 103.1, 1056, [64.3, 66.2, 91.1, 113.2]],
  ['Snotra', 24, 134, 1000],
  ['Nuahine', -9, 157, 1000],
  ['Kruchina', 36, 27, 1000],
  ['Laima', 55, 48.5, 971, [53.5, 56.4, 39.2, 53.8]],
  ['Oddibjord', 82, 85, 900],
  ['Mamitu', 22, 44, 900],
  ['Salus', -1.5, 48.5, 850],
  ['Lhamo', -51, 15, 800],
  ['Virilis', 56.1, 239.7, 782, [52.6, 59.6, 238.9, 240.1]],
  ['Adrasthea', 30, 55, 750],
  ['Norna', -50, 263, 700],
  ['Gbadu', -1, 38, 700],
  ['Lachesis', 44.4, 300.1, 664, [42.2, 47, 297.7, 303.1]],
  ['Kutue', 39.5, 108.8, 653, [36.4, 42.5, 108.4, 109.2]],
  ['Nortia', -49, 160, 650],
  ['Verpeja', -58, 160, 600],
  ['Tyche', -44, 14.5, 575],
  ['Istustaya', -8.8, 42.2, 505, [-10.8, -6.7, 39.8, 44.6]],
  ['Sudice', -37, 112, 500],
  ['Sopdet', -45, 243, 500],
  ['Clidna', -42, 29, 500],
  ['Atropos', 71.5, 304, 469, [71.1, 72, 297.2, 310.9]],
  ['Meni', 48.1, 77.9, 454, [47.9, 48.4, 75.6, 80.3]],
  ['Zirka', 33, 300, 450],
  ['Ustrecha', -43, 265, 450],
  ['Mago Halmi', 70, 157, 400],
  ['Dou Mu', -60, 244, 400],
  ['Itzpapalotl', 75.7, 317.6, 380, [75.5, 75.9, 310.3, 324.9]],
  ['Mafdet', 9.2, 38.5, 370, [7.5, 11, 38, 39]],
  ['Moira', 58.7, 310.5, 361, [58.5, 59, 307.5, 313.4]],
  ['Nemesis', 40, 181, 355],
  ['Humai', -53, 250, 350],
  ['Magu', -52, 305, 300],
  ['Giltine', -39, 250, 300],
  ['Clotho', 56.4, 334.9, 289, [56.2, 56.5, 332.6, 337.2]],
  ['Urd', -40, 174.5, 250],
  ['Shait', -54, 173.5, 220],
  // (regions that are one great tessera)
  ['Ovda', -2.8, 85.6, 5280, [-9.5, 3.9, 62, 109]],
  ['Thetis', -11.4, 129.9, 2801, [-20, -2.7, 118.9, 141]],
  ['Alpha', -25.5, 0.3, 1897, [-34.8, -17.2, 354, 368]],
];
const CHANNELS: readonly Named[] = [
  ['Citlalpul', -51.8, 187, 3160, [-59, -51.5, 168, 205.5]],
  ['Laidamlulum', -73, 151, 2700, [-83.5, -62, 142.5, 160]],
  ['Ikhwezi', 16, 147.8, 1700],
  ['Uottakh sulus', 12.5, 239, 1100],
  ['Jutrzenka', 27, 155.8, 970],
  ['Kallistos', -51.1, 21.5, 900],
  ['Gendenwitha', -63, 259, 900],
  ['Xulab', -57.5, 186, 820, [-58.5, -57.5, 181, 192]],
  ['Tan yondozo', -41.5, 87, 800],
  ['Bennu', 1.3, 341.2, 710],
  ['Utrenitsa', 55, 280, 700],
  ['Kumsong', -59, 152.5, 700],
  ['Koidutaht', -76.5, 130, 700],
  ['Ahsabkab', -24, 79, 700],
  ['Morongo', -20, 111.4, 660, [-22.3, -17.8, 110.5, 112.4]],
  ['Vakarine', 5, 336.4, 625],
  ['Vesper', -59.3, 180, 610, [-60, -59, 176, 184]],
  ['Kumanyefie', -80.5, 335, 600],
  ['Austrina', -49.5, 177, 600],
  ['Sholpan', -63.9, 150, 590, [-64.2, -62, 145, 155.5]],
  ['Poranica', -21, 178.5, 550],
  ['Kimtinh', -46.5, 67, 550],
  ['Apisuahts', -66.5, 17, 550],
  ['Ta urua', -80.2, 247.5, 525],
  ['Tawera', -11.6, 67.5, 500],
  ['Ngyandu', -62, 12, 500],
  ['Nahid', -55.1, 171, 500],
  ['Lusaber', -47.5, 164, 500],
  ['Bayara', 45.6, 16.5, 500],
  ['Saga', 76.1, 340.6, 450],
  ['Hoku ao', 28, 166.5, 450],
  ['Sinann', -49, 270, 425],
  ['Dilbat', -55, 184, 420, [-57.2, -53.5, 183.5, 185]],
  ['Umaga', -49, 152, 400],
  ['Tai pe', 11, 156.5, 400],
  ['Fetu ao', -61, 254.7, 400],
  ['Chasca', -52.8, 359, 400],
  ['Banumbirr', -7, 4, 400],
  ['Ymoja', -71.6, 204.8, 390],
  ['Kinsei', 13.8, 140.2, 375, [13.5, 14, 138.2, 141.8]],
  ['Nepra', 1.4, 24.2, 350],
  ['Anuket', 66.7, 8, 350],
  ['Nantosuelta', -61.9, 193, 320],
  ['Khalanasy', -51, 168.5, 320],
  ['Vishera', -33.1, 161.6, 300, [-33.8, -32.1, 160.7, 162.6]],
  ['Veden Ema', -15, 141, 300],
  ['Sezibwa', -44, 37, 300],
  ['Matlalcue', -33, 167.5, 300],
  ['Helmud', -33.9, 171.3, 280],
  ['Fara', -1.2, 345.5, 260, [-1.8, -0.6, 344.4, 346]],
  ['Tingoi', 6, 318.6, 250],
  ['Martuv', 23, 156, 250],
  ['Lunang', 68.2, 310, 250],
  ['Dzyzlan', -16, 182, 250],
  ['Albys', -39.5, 30.5, 240],
  ['Sati', 3.2, 334.4, 225],
  ['Lo Shen', -12.8, 89.6, 225],
  ['Belisama', 50, 22.5, 220],
  ['Yuvkha', 10.5, 239.5, 200],
  ['Nommo', -40.7, 87.3, 200],
  ['Merak', -63.5, 162, 200],
  ['Ganga', 4.8, 53, 200, [3.9, 5.8, 52.4, 53.5]],
  ['Alajen', -3.3, 337.1, 200, [-3.7, -2.7, 335.6, 337.2]],
  ['Bastryk', -7.5, 347.5, 190, [-8.5, -7, 347.5, 347.6]],
  ['Fufei', 46, 341, 170],
  ['Tapati', 27, 304, 150],
  ['Omutnitsa', 33, 292, 150],
  ['Olokun', 81.5, 269, 150],
  ['Nyakaio', 47.5, 339, 150],
  ['Samundra', -24.1, 347.1, 110],
  ['Avfruvva', 2, 70, 70],
];
/** Baltis Vallis, 6,800 km, the longest there is: by its course (latitude, longitude), about. */
const BALTIS: readonly (readonly [number, number])[] = [
  [44.5, 185],
  [47, 177],
  [45.5, 170],
  [41.5, 164.5],
  [37.3, 161.4],
  [31, 160.5],
  [25, 162],
  [18, 165],
  [11.5, 167],
];
/** Volcanoes, one of which is at work at a time. */
const VOLCANOES: readonly (readonly [string, number, number])[] = [
  ['Maat Mons', 0.5, 194.6],
  ['Ozza Mons', 4.5, 201],
  ['Sapas Mons', 8.5, 188.3],
  ['Theia Mons', 22.7, 281],
  ['Rhea Mons', 32.4, 282.2],
  ['Tepev Mons', 29.5, 44.4],
  ['Gula Mons', 21.9, 359.1],
  ['Sif Mons', 22, 352.4],
  ['Idunn Mons', -46.5, 214.5],
  ['Nokomis Montes', 20, 189],
  ['Polik-mana Mons', 24.5, 264],
  ['Yunya-mana Mons', -18, 285],
  ['Innini Mons', -34.6, 328.7],
  ['Hathor Mons', -38.7, 324.7],
];

export interface Tile {
  x: number;
  y: number;
}
export type Square = Tile;
/** The square that tile p is in. */
export const squareOf = (p: Tile): Square => ({ x: Math.floor(p.x / VENUS_SQUARE), y: Math.floor(p.y / VENUS_SQUARE) });
export const squareAt = (lat: number, lon: number): Square => ({
  x: wrap(Math.floor(((lon + 180) / 360) * W)),
  y: Math.max(0, Math.min(H - 1, Math.floor(((90 - lat) / 180) * H))),
});
const wrap = (x: number): number => ((x % W) + W) % W;
export const squareIndex = (p: Square): number => Math.max(0, Math.min(H - 1, p.y)) * W + wrap(p.x);
const idx = (x: number, y: number): number => squareIndex({ x, y });
/** b as seen from a, in squares (the shorter way round). */
export const toward = (a: Square, b: Square): { dx: number; dy: number; d: number } => {
  const dx = wrap(b.x - a.x + W / 2) - W / 2,
    dy = b.y - a.y;
  return { dx, dy, d: Math.hypot(dx, dy) };
};
export interface Beside extends Square {
  dx: number;
  dy: number;
  d: number;
}

/** What a square is made of. */
export type Rock = 'plain' | 'folds' | 'mountain';
const { mountain: MOUNTAIN, folds: FOLDS, frost: FROST, channel: CHANNEL } = VENUS_ON;
/** Frost lies from this height (m) up to this one, here and there. */
const FROST_FROM = 4400,
  FROST_TO = 8600;
/** The ship goes round once in this long (minutes). */
const ROUND = 40;

export class VenusSites {
  /** what lies on each square (VENUS_ON) */
  readonly bits = new Uint8Array(W * H);
  /** the volcanoes: the top left of the four squares of their summits */
  readonly volcanoes: readonly (Square & { name: string })[];
  /** tops of mountains (a photo shows them from afar) */
  readonly tops: readonly Square[];

  /** map: by square (squaresOf); named: the tiles of what is called a mountain on the map (Mons, Tholus): it is one,
   *  however low */
  constructor(
    readonly map: VenusGroundMap,
    named: readonly Tile[] = [],
  ) {
    const m = map.metres,
      mean = blurred(m, 2),
      local = blurred(m, 1);
    this.volcanoes = VOLCANOES.map(([name, lat, lon]) => ({
      name,
      ...summit(
        best(squareAt(lat, lon), 1, (i) => m[i]),
        m,
      ),
    }));
    for (let i = 0; i < m.length; i++) if (m[i] >= 2000 && (m[i] >= 5000 || m[i] - mean[i] >= 900)) this.bits[i] |= MOUNTAIN;
    const are = (i: number, what: number): void => void (this.bits[i] = (this.bits[i] & ~(MOUNTAIN | FOLDS)) | what);
    // the old folds: the rough ground of the tesserae, and their very middles
    for (const [, lat, lon, km, ext] of TESSERAE) {
      const wide = ext && ext[3] > ext[2],
        c = squareAt(lat, lon),
        mid = wide ? squareAt((ext[0] + ext[1]) / 2, (ext[2] + ext[3]) / 2) : c,
        ry = wide ? ((ext[1] - ext[0]) / 360) * H + 0.3 : Math.min(5, (0.35 * km) / SQUARE_KM),
        rx = wide ? ((ext[3] - ext[2]) / 720) * W + 0.3 : Math.min(5, (0.35 * km) / SQUARE_KM) / Math.max(0.15, Math.cos((lat * Math.PI) / 180));
      for (let dy = -Math.ceil(ry); dy <= ry; dy++)
        for (let dx = -Math.ceil(rx); dx <= rx; dx++) {
          if ((dx / rx) ** 2 + (dy / ry) ** 2 > 1 || mid.y + dy < 0 || mid.y + dy >= H) continue;
          const i = idx(mid.x + dx, mid.y + dy);
          if (map.rough[i] >= 4) are(i, FOLDS);
        }
      are(squareIndex(c), FOLDS);
    }
    for (const v of named) if (!(this.bits[squareIndex(squareOf(v))] & FOLDS)) are(squareIndex(squareOf(v)), MOUNTAIN);
    for (const k of this.volcanoes.keys()) for (const v of this.vents(k)) are(squareIndex(v), MOUNTAIN);
    for (let i = 0; i < m.length; i++)
      if (this.bits[i] & MOUNTAIN && m[i] >= FROST_FROM && m[i] < FROST_TO && patch(1.7 * (i % W), 1.7 * Math.floor(i / W)) > 0.42) this.bits[i] |= FROST;
    const channels = [
      ...CHANNELS.flatMap((c) => course(c, m, local)),
      ...BALTIS.slice(1).flatMap((p, k) => lowRoute(m, local, squareAt(...BALTIS[k]), squareAt(...p), true)),
    ];
    for (const i of channels) if (!(this.bits[i] & (MOUNTAIN | FOLDS))) this.bits[i] |= CHANNEL;
    const tops: Square[] = [];
    for (let y = 1; y < H - 1; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!(this.bits[i] & MOUNTAIN)) continue;
        let top = true;
        around({ x, y }, 1, (j) => (top &&= m[j] < m[i] || (m[j] === m[i] && j >= i)));
        if (top) tops.push({ x, y });
      }
    this.tops = tops;
  }

  rock(p: Square): Rock {
    const b = this.bits[squareIndex(p)];
    return b & FOLDS ? 'folds' : b & MOUNTAIN ? 'mountain' : 'plain';
  }
  frost(p: Square): boolean {
    return !!(this.bits[squareIndex(p)] & FROST);
  }
  channel(p: Square): boolean {
    return !!(this.bits[squareIndex(p)] & CHANNEL);
  }
  ground(p: Square): { metres: number; rough: number; tempC: number; bar: number } {
    const g = venusGround(this.map, p.x, p.y);
    return { ...g, bar: venusSurface(g.metres).bar };
  }
  /** A volcano's summit, four squares: where its gas comes out. */
  vents(v: number): Square[] {
    const { x, y } = this.volcanoes[v];
    return [0, 1, 2, 3].map((k) => ({ x: wrap(x + (k & 1)), y: y + (k >> 1) }));
  }
  /** The tile in the middle of it, for its smoke. */
  crater(v: number): Tile {
    const { x, y } = this.volcanoes[v];
    return { x: wrap(x + 1) * VENUS_SQUARE, y: (y + 1) * VENUS_SQUARE };
  }
  /** The squares within `r` of p for which `is` holds, and how they lie from it. */
  near(p: Square, r: number, is: (q: Square) => boolean): Beside[] {
    const out: Beside[] = [];
    for (let dy = -Math.floor(r); dy <= r; dy++)
      for (let dx = -Math.floor(r); dx <= r; dx++) {
        const d = Math.hypot(dx, dy),
          q = { x: wrap(p.x + dx), y: p.y + dy };
        if (d <= r && q.y >= 0 && q.y < H && is(q)) out.push({ ...q, dx, dy, d });
      }
    return out;
  }
  /** When the ship is overhead (minutes after touchdown): the same for every ship. It goes round over the poles, so there
   *  it is up longer; and on a mountainside, well below the top, the mountain hides it for the first half of each pass. */
  passes(p: Square): LanderSpan[] {
    const h = this.map.metres[squareIndex(p)],
      first = Math.round(31 + 11 * Math.sin((p.x / W) * 2 * Math.PI * 7 + p.y / 10)),
      long = Math.round(9 + (3 * Math.abs(p.y - H / 2)) / (H / 2)),
      hidden = this.rock(p) === 'mountain' && this.near(p, 1, (q) => this.map.metres[squareIndex(q)] >= h + 1500).length > 0;
    const out: LanderSpan[] = [];
    for (let t = first; t < 180; t += ROUND) out.push({ from: hidden ? t + Math.ceil(long / 2) : t, to: t + long });
    return out;
  }
}

function around(p: Square, r: number, f: (i: number) => void): void {
  for (let dy = -Math.floor(r); dy <= r; dy++)
    for (let dx = -Math.floor(r); dx <= r; dx++) if (Math.hypot(dx, dy) <= r && p.y + dy >= 0 && p.y + dy < H) f(idx(p.x + dx, p.y + dy));
}
/** The four squares with top square p among them that are highest together: the first of them. */
function summit(p: Square, m: Int16Array): Square {
  const high = (q: Square): number => [0, 1, 2, 3].reduce((s, k) => s + m[idx(q.x + (k & 1), q.y + (k >> 1))], 0);
  return [0, 1, 2, 3].map((k) => ({ x: wrap(p.x - (k & 1)), y: p.y - (k >> 1) })).reduce((a, b) => (high(b) > high(a) ? b : a));
}
/** The square within `r` of p with the most `of`. */
function best(p: Square, r: number, of: (i: number) => number): Square {
  let at = squareIndex(p);
  around(p, r, (i) => (at = of(i) > of(at) ? i : at));
  return { x: at % W, y: Math.floor(at / W) };
}
/** Smooth blotches, 0 to 1. */
function patch(x: number, y: number): number {
  const n = (a: number, b: number): number => {
    let k = Math.imul(a, 374761393) ^ Math.imul(b, 668265263);
    k = Math.imul(k ^ (k >>> 13), 1274126177);
    return ((k ^ (k >>> 16)) >>> 0) / 4294967296;
  };
  const ix = Math.floor(x / 2.5),
    iy = Math.floor(y / 2.5),
    u = x / 2.5 - ix,
    v = y / 2.5 - iy;
  return (n(ix, iy) * (1 - u) + n(ix + 1, iy) * u) * (1 - v) + (n(ix, iy + 1) * (1 - u) + n(ix + 1, iy + 1) * u) * v;
}
/** Each one's mean over those within r, both ways. */
const blurred = (a: ArrayLike<number>, r: number): Float32Array => blurredBy(a, r, W, H);
function blurredBy(a: ArrayLike<number>, r: number, w: number, h: number): Float32Array {
  const row = new Float32Array(w * h),
    out = new Float32Array(w * h),
    at = (x: number, y: number): number => Math.max(0, Math.min(h - 1, y)) * w + (((x % w) + w) % w);
  for (let y = 0; y < h; y++) {
    let s = 0;
    for (let d = -r; d <= r; d++) s += a[at(d, y)];
    for (let x = 0; x < w; x++) {
      row[y * w + x] = s / (2 * r + 1);
      s += a[at(x + r + 1, y)] - a[at(x - r, y)];
    }
  }
  for (let x = 0; x < w; x++) {
    let s = 0;
    for (let d = -r; d <= r; d++) s += row[at(x, d)];
    for (let y = 0; y < h; y++) {
      out[y * w + x] = s / (2 * r + 1);
      s += row[at(x, y + r + 1)] - row[at(x, y - r)];
    }
  }
  return out;
}
/** The squares a channel runs over: from end to end through its middle, where the ground is lowest. Its ends are those of its extents, or as far apart as it is long, whichever way round lies lower. */
function course([, lat, lon, km, ext]: Named, m: Int16Array, local: Float32Array): number[] {
  const c = best(squareAt(lat, lon), 1, (i) => local[i] - m[i]);
  const ends: [Square, Square][] = [];
  if (ext) {
    const [a, b, p, q] = ext;
    ends.push([squareAt(a, p), squareAt(b, q)], [squareAt(b, p), squareAt(a, q)]);
  } else
    for (let k = 0; k < 8; k++) {
      const half = km / 2 / SQUARE_KM,
        dx = Math.round((half * Math.cos((k / 8) * Math.PI)) / Math.max(0.2, Math.cos((lat * Math.PI) / 180))),
        dy = Math.round(half * Math.sin((k / 8) * Math.PI)),
        inside = (y: number): number => Math.max(1, Math.min(H - 2, y));
      ends.push([
        { x: wrap(c.x - dx), y: inside(c.y - dy) },
        { x: wrap(c.x + dx), y: inside(c.y + dy) },
      ]);
    }
  const height = (p: Square): number => {
    const t = toward(c, p),
      k = Math.max(1, Math.ceil(t.d));
    let sum = 0;
    for (let i = 0; i <= k; i++) {
      const j = idx(Math.round(c.x + (t.dx * i) / k), Math.round(c.y + (t.dy * i) / k));
      sum += m[j] - local[j];
    }
    return sum / (k + 1);
  };
  const [a, b] = ends.map((e) => ({ e, h: height(e[0]) + height(e[1]) })).sort((p, q) => p.h - q.h)[0].e;
  // (where its name stands on the map it is too)
  const label = squareAt(lat, lon);
  return [...lowRoute(m, local, a, c, true), ...lowRoute(m, local, c, label), ...lowRoute(m, local, c, b, true)];
}
/** The way from a to b that keeps to low ground (Dijkstra in a box round them); `winds`: as lava ran, in bends. */
function lowRoute(m: Int16Array, local: Float32Array, a: Square, b: Square, winds = false): number[] {
  const PAD = 3,
    t = toward(a, b),
    x0 = Math.min(0, t.dx) - PAD,
    y0 = Math.max(0, Math.min(a.y, b.y) - PAD),
    w = Math.abs(t.dx) + 2 * PAD + 1,
    h = Math.min(H - 1, Math.max(a.y, b.y) + PAD) - y0 + 1;
  const tile = (k: number): number => idx(a.x + x0 + (k % w), y0 + Math.floor(k / w));
  const start = (a.y - y0) * w - x0,
    goal = (b.y - y0) * w + t.dx - x0;
  const far = new Float64Array(w * h).fill(Infinity),
    from = new Int32Array(w * h).fill(-1);
  const heap: [number, number][] = [[0, start]]; // [cost, cell]
  far[start] = 0;
  const swap = (i: number, k: number): void => void ([heap[i], heap[k]] = [heap[k], heap[i]]);
  while (heap.length) {
    const [d, k] = heap[0],
      last = heap.pop()!;
    if (heap.length) {
      heap[0] = last;
      for (let i = 0; ;) {
        const l = 2 * i + 1,
          c = l + 1 < heap.length && heap[l + 1][0] < heap[l]?.[0] ? l + 1 : l;
        if (c >= heap.length || heap[c][0] >= heap[i][0]) break;
        swap(i, c);
        i = c;
      }
    }
    if (k === goal) break;
    if (d > far[k]) continue;
    for (let dy = -1; dy <= 1; dy++)
      for (let dx = -1; dx <= 1; dx++) {
        const x = (k % w) + dx,
          y = Math.floor(k / w) + dy;
        if ((!dx && !dy) || x < 0 || x >= w || y < 0 || y >= h) continue;
        const q = y * w + x,
          i = tile(q),
          // (low ground first; and some wandering, where it is all as low)
          e =
            d +
            (1 +
              Math.max(0, m[i] - local[i] + 900) / 180 +
              5 * patch(5 * (i % W), 5 * Math.floor(i / W)) +
              (winds ? 60 * patch(1.9 * (i % W), 1.9 * Math.floor(i / W)) ** 2 : 0)) *
              Math.hypot(dx, dy);
        if (e >= far[q]) continue;
        far[q] = e;
        from[q] = k;
        heap.push([e, q]);
        for (let c = heap.length - 1; c > 0;) {
          const p = (c - 1) >> 1;
          if (heap[p][0] <= heap[c][0]) break;
          swap(c, p);
          c = p;
        }
      }
  }
  const out: number[] = [];
  for (let k = goal; k >= 0; k = from[k]) out.push(tile(k));
  return out;
}
/** The map by landing square, from the one by tile: as high as the tile that stands out most from the land around (a peak
 *  stays a peak and a pit a pit), and as rough as its tiles are on average. */
export function squaresOf(tiles: VenusGroundMap): VenusGroundMap {
  const n = VENUS_SQUARE,
    w = Math.floor(tiles.w / n),
    h = Math.floor(tiles.h / n),
    mean = blurredBy(tiles.metres, 9, tiles.w, tiles.h),
    out: VenusGroundMap = { w, h, metres: new Int16Array(w * h), rough: new Uint8Array(w * h), on: new Uint8Array(w * h) };
  for (let i = 0; i < w * h; i++) {
    let at = -1,
      rough = 0;
    for (let k = 0; k < n * n; k++) {
      const j = (Math.floor(i / w) * n + Math.floor(k / n)) * tiles.w + (i % w) * n + (k % n);
      rough += tiles.rough[j];
      if (at < 0 || Math.abs(tiles.metres[j] - mean[j]) > Math.abs(tiles.metres[at] - mean[at])) at = j;
    }
    out.metres[i] = tiles.metres[at];
    out.rough[i] = Math.round(rough / (n * n));
  }
  return out;
}
/** What is called a mountain on the world's map (its places.json; none without it). */
export function namedMountains(file: string): Tile[] {
  if (!fs.existsSync(file)) return [];
  const { places } = JSON.parse(fs.readFileSync(file, 'utf8')) as { places: [string, number, number, number, string][] };
  return places.filter((p) => p[4] === 'Mons' || p[4] === 'Tholus').map(([, x, y]) => ({ x, y }));
}
