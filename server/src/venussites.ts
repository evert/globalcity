// Where things are on Venus, for the landers (docs/venus.md): the old folded hills (the tesserae), the mountains, the
// metal frost high on them, the lava channels (Baltis Vallis and others), the chasmata where the ground quakes, and the
// volcanoes that can be at work. From the real map (the world's heights and roughness) and the real names' places, sizes
// and extents (USGS Gazetteer of Planetary Nomenclature). Worked out once, as the server
// starts. What lies where is on the map for all to see (VENUS_ON: the ground file and the map's images, worldmap.ts); when it
// quakes or erupts is the city's that recorded it (venusmissions.ts).
import fs from 'node:fs';
import { VENUS_H, VENUS_ON, VENUS_W, venusGround, venusSurface, type LanderSpan, type VenusGroundMap } from '@globalcity/shared';

const W = VENUS_W,
  H = VENUS_H,
  /** km across a tile at the equator */
  TILE_KM = 37.1;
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
const CHASMATA: readonly Named[] = [
  ['Parga', -20, 255, 11000, [-39, -1, 207, 294]],
  ['Ganis', 18, 189, 3700, [7, 31, 178, 200]],
  ['Hecate', 18.2, 254.3, 3145, [14.2, 25.9, 241.2, 269.3]],
  ['Artemis', -41.2, 138.5, 3087, [-33.4, -28.9, 121.7, 143.3]],
  ['Dali', -17.6, 167, 2077, [-18.5, -14.6, 157.3, 176.2]],
  ['Devana', 22, 283.5, 2000, [9, 35, 281, 286]],
  ['Hanwi', 10.5, 247, 1800, [10, 16, 240, 254]],
  ['Vir ava', -16.5, 124, 1700, [-16, -13.5, 115.5, 132]],
  ['Rona', 2.5, 288, 1520, [-4, 9, 285, 291]],
  ['Kicheda', -2.5, 213, 1500, [-6.5, -1.5, 207, 220]],
  ['Zverine', 18.5, 271, 1300],
  ['Xaratanga', -54, 70, 1300],
  ['Dziwica', -16.5, 235, 1300, [-18, -14, 228, 239]],
  ['Tkashi mapa', 13, 206, 1100],
  ['Hanghepiwi', -48.5, 18, 1100],
  ['Kokomikeis', 0, 85, 1000],
  ['Dewi Ratih', -6.5, 359.7, 1000, [-10.5, -2.6, -1.5, 3]],
  ['Chondi', -18.5, 230, 1000, [-19.5, -17, 226, 235]],
  ['Britomartis', -33, 130, 1000],
  ['Quilla', -23.7, 127.3, 973, [-24.7, -22.6, 122.5, 132.2]],
  ['Rabie', -10.5, 267, 950],
  ['Diana', -14.8, 154.8, 938, [-18.2, -12.6, 150.3, 158.4]],
  ['Juno', -30.5, 111.1, 915, [-33.1, -27.8, 107.1, 115]],
  ['Zewana', 9, 212, 900],
  ['Kuanja', -12, 99.5, 890, [-12.9, -11.1, 95.3, 103.6]],
  ['Ralk umgu', -15, 106, 840, [-15, -15, 102, 110]],
  ['Lesavka', -0.8, 215, 800, [-2, -1, 212, 219]],
  ['Geyaguga', -56.5, 70, 800],
  ['Kottravey', 30.5, 77.9, 744, [27.1, 32.8, 75.9, 77.7]],
  ['Vires Akka', 75.6, 341.6, 742, [74.5, 76.8, 334, 349.1]],
  ['Heng o', 6.6, 355.5, 734, [5.6, 6.8, 352, 358.9]],
  ['Daura', 73.8, 53.8, 729, [73, 74.6, 44.4, 63.3]],
  ['Aranyani', 69.3, 74.4, 718, [67.3, 72, 72.9, 74.8]],
  ['Lasdona', 69.3, 36.8, 697, [66.3, 72.5, 33.1, 35.7]],
  ['Olapa', -42, 208.5, 650],
  ['Jana', -12.2, 117.9, 650, [-13, -10.5, 114.5, 121]],
  ['Misne', 78.3, 316.5, 610, [76.5, 77.6, 305.4, 329.2]],
  ['Medeina', 46.2, 89.3, 606, [43.5, 48.9, 87.4, 91.1]],
  ['Tsects', -61.6, 35, 600],
  ['Tellervo', -60, 125, 600],
  ['Gamsilg', -46, 64, 600],
  ['Kozhla Ava', 56.2, 50.6, 581, [55, 57.2, 45.5, 54.8]],
  ['Baba Jaga', 53.2, 49.5, 580, [52.3, 54.3, 44.5, 53.5]],
  ['Latona', 26, 267.5, 530],
  ['Mezas Mate', 51, 50.7, 506, [50.5, 51.5, 46.8, 54.5]],
  ['Kaygus', 49.6, 52.1, 503, [48.9, 50.2, 49, 55.3]],
  ['Ix Chel', -10, 73.4, 503, [-10.6, -9.4, 71.1, 75.7]],
  ['Pinga', -20, 287, 500],
  ['Ardwinna', 21, 197, 500],
  ['Kov Ava', -58.8, 21.8, 470],
  ['Mots', 51.9, 56.1, 464, [50.2, 54.1, 54.5, 58.4]],
  ['Nang byon', 4, 316.5, 450],
  ['Artio', -35.5, 39, 450],
  ['Seo Ne', -63.5, 26, 430],
  ['Hina', 63.7, 20, 415, [61.9, 65.6, 18.9, 21.8]],
  ['Reitia', -51.5, 100, 400],
  ['Sutkatyn', -64, 11, 350],
  ['Varz', 71.3, 27, 346, [70.3, 72.4, 23.5, 29.8]],
  ['Morana', 68.9, 24.6, 317, [67.3, 70.6, 24, 24]],
  ['Aikhylu', 32, 292, 300],
  ['Mist', 39.5, 247.3, 244],
  ['Chang Xi', -59, 17, 220],
  ['Gui Ye', -9, 337.1, 210],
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
export const tileOf = (lat: number, lon: number): Tile => ({
  x: wrap(Math.floor(((lon + 180) / 360) * W)),
  y: Math.max(0, Math.min(H - 1, Math.floor(((90 - lat) / 180) * H))),
});
const wrap = (x: number): number => ((x % W) + W) % W;
export const tileIndex = (p: Tile): number => Math.max(0, Math.min(H - 1, p.y)) * W + wrap(p.x);
const idx = (x: number, y: number): number => tileIndex({ x, y });
/** b as seen from a, in tiles (the shorter way round). */
export const toward = (a: Tile, b: Tile): { dx: number; dy: number; d: number } => {
  const dx = wrap(b.x - a.x + W / 2) - W / 2,
    dy = b.y - a.y;
  return { dx, dy, d: Math.hypot(dx, dy) };
};
export interface Beside extends Tile {
  dx: number;
  dy: number;
  d: number;
}

/** What a tile is made of. */
export type Rock = 'plain' | 'folds' | 'mountain';
const { mountain: MOUNTAIN, folds: FOLDS, frost: FROST, channel: CHANNEL, rift: RIFT } = VENUS_ON;
/** Frost lies from this height (m) up to this one, here and there. */
const FROST_FROM = 4400,
  FROST_TO = 8600;
/** The ship goes round once in this long (minutes). */
const ROUND = 40;

export class VenusSites {
  /** what lies on each tile (VENUS_ON) */
  readonly bits = new Uint8Array(W * H);
  /** which chasma a tile is in (its number and one) */
  private readonly rifts = new Uint8Array(W * H);
  /** the volcanoes' highest tiles */
  readonly volcanoes: readonly (Tile & { name: string })[];
  /** tops of mountains (a photo shows them from afar) */
  readonly tops: readonly Tile[];

  /** named: the tiles of what is called a mountain on the map (Mons, Tholus): it is one, however low */
  constructor(
    readonly map: VenusGroundMap,
    named: readonly Tile[] = [],
  ) {
    const m = map.metres,
      mean = blurred(m, 9),
      local = blurred(m, 4);
    this.volcanoes = VOLCANOES.map(([name, lat, lon]) => ({ name, ...best(tileOf(lat, lon), 3, (i) => m[i]) }));
    for (let i = 0; i < m.length; i++) if (m[i] >= 2000 && (m[i] >= 5000 || m[i] - mean[i] >= 900)) this.bits[i] |= MOUNTAIN;
    const are = (i: number, what: number): void => void (this.bits[i] = (this.bits[i] & ~(MOUNTAIN | FOLDS)) | what);
    // the old folds: the rough ground of the tesserae, and their very middles
    for (const [, lat, lon, km, ext] of TESSERAE) {
      const wide = ext && ext[3] > ext[2],
        c = tileOf(lat, lon),
        mid = wide ? tileOf((ext[0] + ext[1]) / 2, (ext[2] + ext[3]) / 2) : c,
        ry = wide ? ((ext[1] - ext[0]) / 360) * H + 1 : Math.min(20, (0.35 * km) / TILE_KM),
        rx = wide ? ((ext[3] - ext[2]) / 720) * W + 1 : Math.min(20, (0.35 * km) / TILE_KM) / Math.max(0.15, Math.cos((lat * Math.PI) / 180));
      for (let dy = -Math.ceil(ry); dy <= ry; dy++)
        for (let dx = -Math.ceil(rx); dx <= rx; dx++) {
          if ((dx / rx) ** 2 + (dy / ry) ** 2 > 1 || mid.y + dy < 0 || mid.y + dy >= H) continue;
          const i = idx(mid.x + dx, mid.y + dy);
          if (map.rough[i] >= 4) are(i, FOLDS);
        }
      around(c, 2, (i) => are(i, FOLDS));
    }
    for (const v of named) around(v, 2, (i) => (this.bits[i] & FOLDS ? undefined : are(i, MOUNTAIN)));
    for (const v of this.volcanoes) around(v, 1.5, (i) => are(i, MOUNTAIN));
    for (let i = 0; i < m.length; i++)
      if (this.bits[i] & MOUNTAIN && m[i] >= FROST_FROM && m[i] < FROST_TO && patch(i % W, Math.floor(i / W)) > 0.42) this.bits[i] |= FROST;
    CHASMATA.forEach((c, n) => {
      // (as wide as its floor: what lies beside its course below the land around)
      for (const on of course(c, m, local))
        around({ x: on % W, y: Math.floor(on / W) }, 1.5, (i) => {
          if (i !== on && m[i] > local[i] - 100) return;
          this.rifts[i] = n + 1;
          this.bits[i] = (this.bits[i] & ~(MOUNTAIN | FROST)) | RIFT;
        });
    });
    const channels = [
      ...CHANNELS.flatMap((c) => course(c, m, local, true)),
      ...BALTIS.slice(1).flatMap((p, k) => lowRoute(m, local, tileOf(...BALTIS[k]), tileOf(...p), true)),
    ];
    for (const i of channels) if (!this.rifts[i] && !(this.bits[i] & (MOUNTAIN | FOLDS))) this.bits[i] |= CHANNEL;
    const tops: Tile[] = [];
    for (let y = 3; y < H - 3; y++)
      for (let x = 0; x < W; x++) {
        const i = y * W + x;
        if (!(this.bits[i] & MOUNTAIN)) continue;
        let top = true;
        around({ x, y }, 3, (j) => (top &&= m[j] < m[i] || (m[j] === m[i] && j >= i)));
        if (top) tops.push({ x, y });
      }
    this.tops = tops;
  }

  rock(p: Tile): Rock {
    const b = this.bits[tileIndex(p)];
    return b & FOLDS ? 'folds' : b & MOUNTAIN ? 'mountain' : 'plain';
  }
  frost(p: Tile): boolean {
    return !!(this.bits[tileIndex(p)] & FROST);
  }
  channel(p: Tile): boolean {
    return !!(this.bits[tileIndex(p)] & CHANNEL);
  }
  /** The chasma at a tile (its number), or null. */
  rift(p: Tile): number | null {
    return this.rifts[tileIndex(p)] ? this.rifts[tileIndex(p)] - 1 : null;
  }
  readonly chasmata = CHASMATA.length;
  ground(p: Tile): { metres: number; rough: number; tempC: number; bar: number } {
    const g = venusGround(this.map, p.x, p.y);
    return { ...g, bar: venusSurface(g.metres).bar };
  }
  /** A volcano's top and the two highest tiles beside it: where its gas comes out. */
  vents(v: number): Tile[] {
    const t = this.volcanoes[v],
      h = (p: Tile): number => this.map.metres[tileIndex(p)];
    const beside = this.near(t, 1, (q) => q.x !== t.x || q.y !== t.y).sort((a, b) => h(b) - h(a));
    return [{ x: t.x, y: t.y }, ...beside.slice(0, 2).map(({ x, y }) => ({ x, y }))];
  }
  /** The tiles within `r` of p for which `is` holds, and how they lie from it. */
  near(p: Tile, r: number, is: (q: Tile) => boolean): Beside[] {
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
  passes(p: Tile): LanderSpan[] {
    const h = this.map.metres[tileIndex(p)],
      first = Math.round(31 + 11 * Math.sin((p.x / W) * 2 * Math.PI * 7 + p.y / 40)),
      long = Math.round(9 + (3 * Math.abs(p.y - H / 2)) / (H / 2)),
      hidden = this.rock(p) === 'mountain' && this.near(p, 2, (q) => this.map.metres[tileIndex(q)] >= h + 1000).length > 0;
    const out: LanderSpan[] = [];
    for (let t = first; t < 180; t += ROUND) out.push({ from: hidden ? t + Math.ceil(long / 2) : t, to: t + long });
    return out;
  }
}

function around(p: Tile, r: number, f: (i: number) => void): void {
  for (let dy = -Math.floor(r); dy <= r; dy++)
    for (let dx = -Math.floor(r); dx <= r; dx++) if (Math.hypot(dx, dy) <= r && p.y + dy >= 0 && p.y + dy < H) f(idx(p.x + dx, p.y + dy));
}
/** The tile within `r` of p with the most `of`. */
function best(p: Tile, r: number, of: (i: number) => number): Tile {
  let at = tileIndex(p);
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
/** Each tile's mean over a square of 2r+1. */
function blurred(a: ArrayLike<number>, r: number): Float32Array {
  const row = new Float32Array(W * H),
    out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    let s = 0;
    for (let d = -r; d <= r; d++) s += a[idx(d, y)];
    for (let x = 0; x < W; x++) {
      row[y * W + x] = s / (2 * r + 1);
      s += a[idx(x + r + 1, y)] - a[idx(x - r, y)];
    }
  }
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let d = -r; d <= r; d++) s += row[idx(x, d)];
    for (let y = 0; y < H; y++) {
      out[y * W + x] = s / (2 * r + 1);
      s += row[idx(x, y + r + 1)] - row[idx(x, y - r)];
    }
  }
  return out;
}
/** The tiles a channel or chasma runs over: from end to end through its middle, where the ground is lowest. Its ends
 *  are those of its extents, or as far apart as it is long, whichever way round lies lower. */
function course([, lat, lon, km, ext]: Named, m: Int16Array, local: Float32Array, winds = false): number[] {
  const c = best(tileOf(lat, lon), 2, (i) => local[i] - m[i]);
  const ends: [Tile, Tile][] = [];
  if (ext) {
    const [a, b, p, q] = ext;
    ends.push([tileOf(a, p), tileOf(b, q)], [tileOf(b, p), tileOf(a, q)]);
  } else
    for (let k = 0; k < 8; k++) {
      const half = km / 2 / TILE_KM,
        dx = Math.round((half * Math.cos((k / 8) * Math.PI)) / Math.max(0.2, Math.cos((lat * Math.PI) / 180))),
        dy = Math.round(half * Math.sin((k / 8) * Math.PI)),
        inside = (y: number): number => Math.max(1, Math.min(H - 2, y));
      ends.push([
        { x: wrap(c.x - dx), y: inside(c.y - dy) },
        { x: wrap(c.x + dx), y: inside(c.y + dy) },
      ]);
    }
  const height = (p: Tile): number => {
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
  const label = tileOf(lat, lon);
  return [...lowRoute(m, local, a, c, winds), ...lowRoute(m, local, c, label), ...lowRoute(m, local, c, b, winds)];
}
/** The way from a to b that keeps to low ground (Dijkstra in a box round them); `winds`: as lava ran, in bends. */
function lowRoute(m: Int16Array, local: Float32Array, a: Tile, b: Tile, winds = false): number[] {
  const PAD = 6,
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
              5 * patch(2 * (i % W), 2 * Math.floor(i / W)) +
              (winds ? 60 * patch(0.9 * (i % W), 0.9 * Math.floor(i / W)) ** 2 : 0)) *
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
/** What is called a mountain on the world's map (its places.json; none without it). */
export function namedMountains(file: string): Tile[] {
  if (!fs.existsSync(file)) return [];
  const { places } = JSON.parse(fs.readFileSync(file, 'utf8')) as { places: [string, number, number, number, string][] };
  return places.filter((p) => p[4] === 'Mons' || p[4] === 'Tholus').map(([, x, y]) => ({ x, y }));
}
