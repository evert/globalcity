// The farm, without a screen: a day at a time, tile by tile. A field is a set of tiles with a plan, a crop a year,
// that goes round by itself; what grows on a tile depends on its ground, its water, the food left in the soil, the
// pests of that crop living there, and the weather.
import LAND from './land.json';
import { BASE_TREES, BASE_WATER } from '../../../shared/src/terrain.ts';

export const W = 44,
  H = 28,
  N = W * H;
/** hectares a tile */
export const HA = 4;
export const YEAR = 360,
  MONTH = 30;
/** steps a day: the tractors move by the step, all else by the day */
export const TICKS = 10;
/** the land is sold in lots */
export const LOT_W = 11,
  LOT_H = 7,
  LOTS_X = W / LOT_W,
  LOTS = LOTS_X * (H / LOT_H);

export type CropId = 'wheat' | 'canola' | 'corn' | 'soy' | 'potato' | 'clover';
export type Step = CropId | 'rest';
export interface Crop {
  id: CropId;
  name: string;
  /** warmth it needs to ripen, degree-days above `base` */
  need: number;
  base: number;
  /** sown once the week is this warm, and not after this day of the year */
  sowTemp: number;
  sowBy: number;
  /** t/ha at best, $/t, $/ha to sow */
  best: number;
  price: number;
  cost: number;
  /** nitrogen it takes up, and leaves behind, kg/ha */
  takes: number;
  leaves: number;
  /** what a dry day costs it */
  thirst: number;
  /** frost it stands, degC */
  frost: number;
  /** ground it likes best, 0 clay to 1 sand */
  ground: number;
  /** how fast its pest grows, a day */
  pest: number;
  /** price swings; share lost in store a day */
  swing: number;
  rots: number;
  /** steps to harvest a tile */
  work: number;
}
export const CROPS: readonly Crop[] = [
  {
    id: 'wheat',
    name: 'Wheat',
    need: 1500,
    base: 0,
    sowTemp: 5,
    sowBy: 150,
    best: 5.6,
    price: 240,
    cost: 430,
    takes: 105,
    leaves: 0,
    thirst: 0.011,
    frost: -8,
    ground: 0.35,
    pest: 0.026,
    swing: 0.2,
    rots: 0,
    work: 2,
  },
  {
    id: 'canola',
    name: 'Canola',
    need: 1050,
    base: 5,
    sowTemp: 6,
    sowBy: 155,
    best: 3.3,
    price: 520,
    cost: 560,
    takes: 120,
    leaves: 0,
    thirst: 0.013,
    frost: -5,
    ground: 0.4,
    pest: 0.034,
    swing: 0.24,
    rots: 0,
    work: 2,
  },
  {
    id: 'corn',
    name: 'Corn',
    need: 1080,
    base: 10,
    sowTemp: 11,
    sowBy: 160,
    best: 11,
    price: 190,
    cost: 740,
    takes: 150,
    leaves: 0,
    thirst: 0.018,
    frost: -2.5,
    ground: 0.4,
    pest: 0.026,
    swing: 0.22,
    rots: 0,
    work: 2,
  },
  {
    id: 'soy',
    name: 'Soybeans',
    need: 930,
    base: 10,
    sowTemp: 12,
    sowBy: 172,
    best: 3.4,
    price: 470,
    cost: 420,
    takes: 25,
    leaves: 55,
    thirst: 0.013,
    frost: -2.5,
    ground: 0.45,
    pest: 0.027,
    swing: 0.22,
    rots: 0,
    work: 2,
  },
  {
    id: 'potato',
    name: 'Potatoes',
    need: 1200,
    base: 5,
    sowTemp: 8,
    sowBy: 160,
    best: 44,
    price: 195,
    cost: 3100,
    takes: 150,
    leaves: 0,
    thirst: 0.021,
    frost: -3,
    ground: 0.7,
    pest: 0.04,
    swing: 0.42,
    rots: 0.004,
    work: 5,
  },
  {
    id: 'clover',
    name: 'Clover',
    need: 950,
    base: 5,
    sowTemp: 5,
    sowBy: 180,
    best: 7.5,
    price: 95,
    cost: 130,
    takes: 0,
    leaves: 105,
    thirst: 0.007,
    frost: -12,
    ground: 0.3,
    pest: 0,
    swing: 0.15,
    rots: 0,
    work: 2,
  },
];
export const CROP = Object.fromEntries(CROPS.map((c) => [c.id, c])) as Record<CropId, Crop>;
const INDEX = Object.fromEntries(CROPS.map((c, i) => [c.id, i])) as Record<CropId, number>;

export interface Place {
  id: string;
  name: string;
  /** each month's temperature, degC, and rain, mm */
  temp: number[];
  rain: number[];
  /** share of days with rain */
  wet: number;
  /** the lot the farm starts with, and where its house stands */
  lot: number;
  home: [number, number];
}
export const PLACES: readonly Place[] = [
  {
    id: 'norfolk',
    name: 'Norfolk, Ontario',
    temp: [-5, -4.5, 0, 7, 13.5, 19, 21.5, 20.5, 16.5, 10, 4, -1.5],
    rain: [65, 55, 65, 80, 85, 85, 90, 85, 90, 85, 95, 80],
    wet: 0.34,
    lot: 6,
    home: [28, 8],
  },
  {
    id: 'flevoland',
    name: 'Flevoland',
    temp: [3.3, 3.6, 6.1, 9.3, 13, 15.8, 18, 17.7, 14.8, 10.9, 6.9, 4.1],
    rain: [70, 55, 52, 42, 56, 66, 82, 86, 78, 78, 78, 80],
    wet: 0.42,
    lot: 7,
    home: [37, 8],
  },
  {
    id: 'saskatoon',
    name: 'Saskatoon',
    temp: [-14, -11.5, -5, 5, 11.8, 16.2, 19, 18.2, 12.2, 4.5, -5, -12],
    rain: [14, 10, 15, 24, 44, 66, 62, 45, 34, 19, 13, 13],
    wet: 0.27,
    lot: 6,
    home: [28, 8],
  },
];

export const COST = { clear: 600, tractor: 120_000, silo: 60_000, pump: 45_000, keep: 38_000, tractorKeep: 9000, water: 4, lot: 150_000 };
export const DEBT = -150_000;
const INTEREST = 0.08;
export const BARN = 400,
  SILO = 1500;
export const PUMP_REACH = 7;
const FOOD_MAX = 220;

export type BuildingKind = 'home' | 'silo' | 'pump';
export const SIZE: Record<BuildingKind, [number, number]> = { home: [4, 3], silo: [1, 2], pump: [1, 1] };
export interface Building {
  kind: BuildingKind;
  x: number;
  y: number;
}
export interface Field {
  id: number;
  plan: Step[];
  /** the step this year is on */
  at: number;
  /** cut what stands, ripe or not */
  cut?: boolean;
  /** tonnes and tiles brought in so far this year */
  got: number;
  cutTiles: number;
  log: { year: number; crop: Step; perHa: number }[];
}
export interface Tractor {
  x: number;
  y: number;
  fx: number;
  fy: number;
  /** the tile it works, or -1 */
  tile: number;
  job: '' | 'sow' | 'cut';
  left: number;
  of: number;
}
export interface News {
  day: number;
  text: string;
}
export interface State {
  v: 1;
  place: string;
  seed: number;
  /** steps since January 1 of year 1 */
  t: number;
  money: number;
  lots: number[];
  fields: Field[];
  next: number;
  /** field on each tile, 0 none */
  field: number[];
  trees: number[];
  buildings: Building[];
  tractors: Tractor[];
  /** mm of water, kg/ha of nitrogen */
  water: number[];
  food: number[];
  /** crop on each tile (index + 1), how far along (1 ripe), how well (0-1), how well fed, killed by frost */
  crop: number[];
  grown: number[];
  health: number[];
  fed: number[];
  dead: number[];
  /** each crop's pest on each tile */
  pests: number[][];
  temp: number;
  drift: number;
  week: number;
  rain: number;
  snow: number;
  /** this year's weather: warmer, wetter */
  warm: number;
  damp: number;
  /** price as the log of its share of normal; the last year's, a point every six days */
  market: number[];
  prices: number[][];
  stock: number[];
  auto: boolean[];
  news: News[];
  /** money at each New Year, and what was spent on the farm itself since */
  years: { year: number; made: number }[];
  opened: number;
  invested: number;
  /** a hail strip to show: day, x at the top, slope, width */
  hail?: [number, number, number, number];
}

const bytes = (id: string): Uint8Array => Uint8Array.from(atob((LAND as Record<string, string>)[id]), (c) => c.charCodeAt(0));
const hash = (x: number, y: number, s: number): number => {
  let h = (Math.imul(x, 374761393) + Math.imul(y, 668265263) + Math.imul(s, 1442695041)) | 0;
  h = Math.imul(h ^ (h >>> 13), 1274126177);
  return ((h ^ (h >>> 16)) >>> 0) / 4294967296;
};
const noise = (x: number, y: number, cell: number, s: number): number => {
  const ix = Math.floor(x / cell),
    iy = Math.floor(y / cell);
  const e = (t: number): number => t * t * (3 - 2 * t);
  const fx = e(x / cell - ix),
    fy = e(y / cell - iy);
  return (hash(ix, iy, s) * (1 - fx) + hash(ix + 1, iy, s) * fx) * (1 - fy) + (hash(ix, iy + 1, s) * (1 - fx) + hash(ix + 1, iy + 1, s) * fx) * fy;
};
const clamp = (v: number, a = 0, b = 1): number => (v < a ? a : v > b ? b : v);
export const lotOf = (i: number): number => Math.floor((i % W) / LOT_W) + Math.floor(Math.floor(i / W) / LOT_H) * LOTS_X;
export const dayOf = (s: State): number => Math.floor(s.t / TICKS);
export const yearOf = (s: State): number => Math.floor(dayOf(s) / YEAR) + 1;

/** What never changes: the land itself. */
export class Ground {
  readonly place: Place;
  /** the map's bytes with a tile of margin */
  readonly base: Uint8Array;
  readonly wet = new Uint8Array(N);
  /** 0 clay to 1 sand; how much water it holds, mm; how far from open water */
  readonly sand = new Float32Array(N);
  readonly holds = new Float32Array(N);
  readonly shore = new Float32Array(N).fill(99);
  constructor(id: string) {
    this.place = PLACES.find((p) => p.id === id) ?? PLACES[0];
    this.base = bytes(this.place.id);
    const k = PLACES.indexOf(this.place) * 10;
    for (let i = 0; i < N; i++) this.wet[i] = this.base[this.at(i)] & BASE_WATER ? 1 : 0;
    for (let i = 0; i < N; i++) {
      const x = i % W,
        y = Math.floor(i / W);
      for (let j = 0; j < N; j++) if (this.wet[j]) this.shore[i] = Math.min(this.shore[i], Math.hypot((j % W) - x, Math.floor(j / W) - y));
      const n = noise(x, y, 9, k + 1) * 0.65 + noise(x, y, 4, k + 2) * 0.35;
      this.sand[i] = clamp((n - 0.5) * 2.1 + 0.5 - 0.25 * Math.max(0, 1 - this.shore[i] / 4));
      this.holds[i] = 200 - 110 * this.sand[i];
    }
  }
  at(i: number): number {
    return (Math.floor(i / W) + 1) * (W + 2) + (i % W) + 1;
  }
  trees(i: number): boolean {
    return !this.wet[i] && (this.base[this.at(i)] & BASE_TREES) !== 0;
  }
}

const array = (v: number): number[] => Array<number>(N).fill(v);
export function start(place: string, seed = (Math.random() * 2 ** 31) | 0): State {
  const g = new Ground(place),
    p = g.place;
  const s: State = {
    v: 1,
    place: p.id,
    seed,
    t: 75 * TICKS,
    money: 140_000,
    lots: [p.lot],
    fields: [],
    next: 1,
    field: array(0),
    trees: array(0).map((_, i) => (g.trees(i) ? 1 : 0)),
    buildings: [{ kind: 'home', x: p.home[0], y: p.home[1] }],
    tractors: [],
    water: Array.from(g.holds),
    food: array(0).map((_, i) => 120 + 40 * hash(i, 3, 7)),
    crop: array(0),
    grown: array(0),
    health: array(1),
    fed: array(0),
    dead: array(0),
    pests: CROPS.map(() => array(0.012)),
    temp: p.temp[2],
    drift: 0,
    week: p.temp[2],
    rain: 0,
    snow: 0,
    warm: 0,
    damp: 1,
    market: CROPS.map(() => 0),
    prices: CROPS.map(() => []),
    stock: CROPS.map(() => 0),
    auto: CROPS.map(() => true),
    news: [],
    years: [],
    opened: 140_000,
    invested: 0,
  };
  for (let dy = 0; dy < 3; dy++) for (let dx = 0; dx < 4; dx++) s.trees[(p.home[1] + dy) * W + p.home[0] + dx] = 0;
  s.tractors.push(parked(s, 0));
  return s;
}
function parked(s: State, n: number): Tractor {
  const h = s.buildings[0],
    x = h.x + (n % 4),
    y = h.y + 3 + Math.floor(n / 4);
  return { x, y, fx: x, fy: y, tile: -1, job: '', left: 0, of: 1 };
}

export class Farm {
  readonly ground: Ground;
  private readonly built = new Uint8Array(N);
  private readonly piped = new Uint8Array(N);
  constructor(readonly s: State) {
    this.ground = new Ground(s.place);
    this.lay();
  }

  // ---- chance ----
  private rnd(): number {
    this.s.seed = (this.s.seed + 0x6d2b79f5) | 0;
    let t = this.s.seed;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }
  private bell(): number {
    return Math.sqrt(-2 * Math.log(1 - this.rnd())) * Math.cos(2 * Math.PI * this.rnd());
  }

  // ---- the land ----
  private lay(): void {
    this.built.fill(0);
    this.piped.fill(0);
    for (const b of this.s.buildings) {
      const [w, h] = SIZE[b.kind];
      for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) this.built[(b.y + y) * W + b.x + x] = 1;
      if (b.kind === 'pump') for (let i = 0; i < N; i++) if (Math.hypot((i % W) - b.x, Math.floor(i / W) - b.y) <= PUMP_REACH) this.piped[i] = 1;
    }
  }
  owned(i: number): boolean {
    return this.s.lots.includes(lotOf(i));
  }
  free(i: number): boolean {
    return this.owned(i) && !this.ground.wet[i] && !this.built[i];
  }
  hasPipe(i: number): boolean {
    return this.piped[i] === 1;
  }
  fieldAt(i: number): Field | undefined {
    const id = this.s.field[i];
    return id ? this.s.fields.find((f) => f.id === id) : undefined;
  }
  tiles(f: Field): number[] {
    const out: number[] = [];
    for (let i = 0; i < N; i++) if (this.s.field[i] === f.id) out.push(i);
    return out;
  }
  /** The tiles a box would add to a field, and what clearing them costs. */
  boxed(x0: number, y0: number, x1: number, y1: number): { tiles: number[]; cost: number } {
    const tiles: number[] = [];
    let cost = 0;
    for (let y = Math.min(y0, y1); y <= Math.max(y0, y1); y++)
      for (let x = Math.min(x0, x1); x <= Math.max(x0, x1); x++) {
        const i = y * W + x;
        if (!this.free(i) || this.s.field[i]) continue;
        tiles.push(i);
        if (this.s.trees[i]) cost += COST.clear;
      }
    return { tiles, cost };
  }
  /** Lays a box out as a new field, or adds it to one. */
  layOut(tiles: number[], cost: number, into?: Field): Field | undefined {
    const s = this.s;
    if (!tiles.length || (cost && !this.pay(cost))) return;
    let f = into;
    if (!f) {
      f = { id: s.next++, plan: ['wheat'], at: 0, got: 0, cutTiles: 0, log: [] };
      s.fields.push(f);
    }
    for (const i of tiles) {
      s.field[i] = f.id;
      s.trees[i] = 0;
    }
    return f;
  }
  takeOut(tiles: number[]): void {
    for (const i of tiles) {
      this.s.field[i] = 0;
      this.s.crop[i] = 0;
    }
    this.s.fields = this.s.fields.filter((f) => this.s.field.includes(f.id));
  }
  private pay(n: number): boolean {
    if (this.s.money < n) return false;
    this.s.money -= n;
    this.s.invested += n;
    return true;
  }
  lotLand(l: number): number {
    let n = 0;
    for (let i = 0; i < N; i++) if (lotOf(i) === l && !this.ground.wet[i]) n++;
    return n;
  }
  /** Lots cost by their dry land, and more the more of them the farm has. */
  lotPrice(l: number): number {
    return Math.round((((COST.lot * this.lotLand(l)) / (LOT_W * LOT_H)) * (1 + 0.06 * (this.s.lots.length - 1))) / 1000) * 1000;
  }
  canBuyLot(l: number): boolean {
    const x = l % LOTS_X,
      y = Math.floor(l / LOTS_X);
    return !this.s.lots.includes(l) && this.lotLand(l) > 8 && this.s.lots.some((o) => Math.abs((o % LOTS_X) - x) + Math.abs(Math.floor(o / LOTS_X) - y) === 1);
  }
  buyLot(l: number): boolean {
    if (!this.canBuyLot(l) || !this.pay(this.lotPrice(l))) return false;
    this.s.lots.push(l);
    return true;
  }
  buyTractor(): boolean {
    if (!this.pay(COST.tractor)) return false;
    this.s.tractors.push(parked(this.s, this.s.tractors.length));
    return true;
  }
  canPlace(kind: 'silo' | 'pump', x: number, y: number): boolean {
    const [w, h] = SIZE[kind];
    if (x + w > W || y + h > H) return false;
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) if (!this.free((y + dy) * W + x + dx)) return false;
    return kind !== 'pump' || this.ground.shore[y * W + x] <= 2.3;
  }
  place(kind: 'silo' | 'pump', x: number, y: number): boolean {
    if (!this.canPlace(kind, x, y) || !this.pay(COST[kind])) return false;
    const [w, h] = SIZE[kind];
    const under: number[] = [];
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) under.push((y + dy) * W + x + dx);
    this.takeOut(under);
    for (const i of under) this.s.trees[i] = 0;
    this.s.buildings.push({ kind, x, y });
    this.lay();
    return true;
  }

  // ---- the market ----
  room(): number {
    return BARN + SILO * this.s.buildings.filter((b) => b.kind === 'silo').length;
  }
  stored(): number {
    return this.s.stock.reduce((a, b) => a + b, 0);
  }
  /** $/t now: dearer in spring, when little is left of last year's. */
  price(c: number): number {
    const d = dayOf(this.s) % YEAR;
    return CROPS[c].price * Math.exp(this.s.market[c]) * (1 + 0.09 * Math.cos(((d - 130) / YEAR) * 2 * Math.PI));
  }
  /** What a load brings: a big one pushes the price down as it sells. */
  worth(c: number, tonnes: number): number {
    const k = this.push(c, tonnes);
    return k < 1e-6 ? tonnes * this.price(c) : (tonnes * this.price(c) * (1 - Math.exp(-k))) / k;
  }
  private push(c: number, tonnes: number): number {
    return (0.3 * tonnes) / (100 * HA * CROPS[c].best);
  }
  sell(c: number, tonnes = this.s.stock[c]): void {
    const s = this.s;
    s.money += this.worth(c, tonnes);
    s.market[c] -= this.push(c, tonnes);
    s.stock[c] = Math.max(0, s.stock[c] - tonnes);
  }

  // ---- time ----
  step(): void {
    this.s.t++;
    if (this.s.t % TICKS === 0) this.day();
    for (const t of this.s.tractors) this.drive(t);
  }
  tell(text: string): void {
    this.s.news.unshift({ day: dayOf(this.s), text });
    this.s.news.length = Math.min(this.s.news.length, 12);
  }

  private day(): void {
    const s = this.s,
      p = this.ground.place,
      d = dayOf(s) % YEAR;
    if (d === 0) this.newYear();
    // the weather
    const m = (d - 15 + YEAR) % YEAR,
      a = Math.floor(m / MONTH),
      b = (a + 1) % 12,
      f = (m % MONTH) / MONTH;
    const mid = (v: number[]): number => v[a] * (1 - f) + v[b] * f;
    s.drift = s.drift * 0.82 + this.bell() * 1.9;
    s.temp = mid(p.temp) + s.warm + s.drift;
    s.week += (s.temp - s.week) / 7;
    if (d % 45 === 0) s.damp = Math.exp(0.45 * Math.log(s.damp) + 0.38 * this.bell());
    const wet = clamp(p.wet * s.damp ** 0.5, 0.05, 0.8);
    const falls = this.rnd() < (s.rain > 0 ? wet + (1 - wet) * 0.35 : wet * 0.65);
    s.rain = falls ? -Math.log(1 - this.rnd()) * (mid(p.rain) / (MONTH * p.wet)) * s.damp ** 0.5 : 0;
    const snows = s.rain > 0 && s.temp < 0.5;
    if (snows) s.snow += s.rain;
    const melt = s.temp > 0 ? Math.min(s.snow, s.temp * 4) : 0;
    s.snow -= melt;
    const water = (snows ? 0 : s.rain) + melt;
    const night = s.temp - 6;
    if (d > 150 && d < 255 && this.rnd() < 0.0045) this.hail();
    // the tiles
    const dries = Math.max(0, 0.21 * s.temp + 0.25);
    let killed = 0;
    for (let i = 0; i < N; i++) {
      if (this.ground.wet[i]) continue;
      const holds = this.ground.holds[i],
        c = s.crop[i];
      let full = s.water[i] / holds;
      s.water[i] = clamp(s.water[i] + water - dries * (c ? 0.45 + 0.65 * Math.min(1, s.grown[i] * 2.2) : 0.35) * Math.min(1, full * 2.2), 0, holds);
      if (s.temp > 5) s.food[i] = Math.min(FOOD_MAX, s.food[i] + (s.field[i] ? 0.26 : 0.4));
      if (!c) {
        for (const pest of s.pests) pest[i] = Math.max(0.006, pest[i] * 0.992);
        continue;
      }
      const crop = CROPS[c - 1];
      if (this.piped[i] && s.grown[i] < 1 && s.water[i] < holds * 0.42 && s.money > DEBT) {
        s.water[i] += 12;
        s.money -= 12 * COST.water;
      }
      full = s.water[i] / holds;
      for (let k = 0; k < CROPS.length; k++) {
        const pest = s.pests[k];
        if (k !== c - 1) pest[i] = Math.max(0.006, pest[i] * 0.992);
        else if (crop.pest && s.temp > 8 && s.grown[i] < 1) {
          let near = 0;
          if (i % W) near = s.crop[i - 1] === c ? pest[i - 1] : 0;
          if (i % W < W - 1 && s.crop[i + 1] === c) near = Math.max(near, pest[i + 1]);
          if (i >= W && s.crop[i - W] === c) near = Math.max(near, pest[i - W]);
          if (i < N - W && s.crop[i + W] === c) near = Math.max(near, pest[i + W]);
          const damp = s.rain > 2 ? 1.6 : full < 0.3 ? 0.5 : 0.85;
          pest[i] = clamp(pest[i] + crop.pest * damp * pest[i] * (1 - pest[i]) + 0.03 * Math.max(0, near - pest[i]) + (this.rnd() < 0.0006 ? 0.25 : 0));
        }
      }
      if (s.dead[i]) {
        s.health[i] *= 0.99;
        continue;
      }
      if (night < crop.frost && s.grown[i] > 0.1) {
        s.dead[i] = 1;
        killed++;
        if (s.grown[i] < 0.6) s.health[i] = 0;
        continue;
      }
      if (s.grown[i] >= 1) {
        // ripe and still out: some is lost every day, more in the rain
        s.health[i] *= 1 - 0.0025 - 0.0009 * Math.min(20, s.rain);
        continue;
      }
      const g = Math.max(0, Math.min(s.temp, 30) - crop.base) / crop.need;
      s.grown[i] = Math.min(1, s.grown[i] + g);
      const eats = Math.min(s.food[i], crop.takes * g);
      // thin soil gives it up slowly
      const got = eats * Math.min(1, 0.25 + s.food[i] / 60);
      s.food[i] -= got;
      s.fed[i] += crop.takes ? got / crop.takes : g;
      const dry = Math.max(0, 1 - full / 0.36);
      const soaked = full > 0.97 && s.rain > 6 ? 0.012 * (1.3 - this.ground.sand[i]) * (crop.id === 'potato' ? 2 : 1) : 0;
      s.health[i] = clamp(s.health[i] - dry * crop.thirst - soaked - s.pests[c - 1][i] * 0.005);
    }
    if (killed > 6) this.tell('Frost');
    // the market
    CROPS.forEach((c, k) => {
      s.market[k] += -s.market[k] * 0.011 + this.bell() * c.swing * 0.145;
      if (d % 6 === 0) {
        s.prices[k].push(Math.round(this.price(k)));
        if (s.prices[k].length > 60) s.prices[k].shift();
      }
      s.stock[k] *= 1 - c.rots;
    });
    s.money -= (COST.keep + COST.tractorKeep * (s.tractors.length - 1)) / YEAR;
    if (s.money < 0) s.money += (s.money * INTEREST) / YEAR;
  }

  private hail(): void {
    const s = this.s,
      x = this.rnd() * W * 1.4 - W * 0.2,
      slope = this.rnd() * 1.6 - 0.8,
      wide = 2 + this.rnd() * 3;
    let hit = 0;
    for (let i = 0; i < N; i++) {
      const far = Math.abs((i % W) - x - slope * Math.floor(i / W));
      if (far > wide || !s.crop[i]) continue;
      s.health[i] *= 0.25 + 0.5 * (far / wide) + 0.2 * this.rnd();
      hit++;
    }
    s.hail = [dayOf(s), x, slope, wide];
    if (hit) this.tell('Hail');
  }

  private newYear(): void {
    const s = this.s,
      year = yearOf(s) - 1;
    s.years.push({ year, made: Math.round(s.money - s.opened + s.invested) });
    if (s.years.length > 40) s.years.shift();
    s.opened = s.money;
    s.invested = 0;
    s.warm = this.bell() * 0.8;
    for (const f of s.fields) {
      const tiles = this.tiles(f);
      f.log.unshift({ year, crop: f.plan[f.at], perHa: f.got / (tiles.length * HA || 1) });
      f.log.length = Math.min(f.log.length, 6);
      f.at = (f.at + 1) % f.plan.length;
      f.got = 0;
      f.cutTiles = 0;
      f.cut = false;
      for (const i of tiles) s.crop[i] = 0;
    }
  }

  // ---- the work ----
  private wants(f: Field, i: number): '' | 'sow' | 'cut' {
    const s = this.s,
      c = s.crop[i];
    if (c) return s.grown[i] >= 1 || s.dead[i] || f.cut ? 'cut' : '';
    const step = f.plan[f.at];
    if (step === 'rest' || f.cutTiles) return '';
    const crop = CROP[step],
      d = dayOf(s) % YEAR;
    return d > 60 && d <= crop.sowBy && s.week >= crop.sowTemp && s.money - crop.cost * HA > DEBT ? 'sow' : '';
  }
  private drive(t: Tractor): void {
    const s = this.s;
    if (t.tile >= 0) {
      if (s.rain > 5 && t.job === 'cut') return;
      if (s.rain > 9) return;
      if (--t.left > 0) return;
      this.finish(t);
    }
    const taken = new Set(s.tractors.map((o) => o.tile));
    const here = this.fieldAt(Math.round(t.fy) * W + Math.round(t.fx));
    let best = -1,
      score = 1e9,
      job: Tractor['job'] = '';
    if (s.snow > 5) return;
    for (let i = 0; i < N; i++) {
      if (!s.field[i] || taken.has(i)) continue;
      // most tiles have nothing to do: a cheap look first
      const c = s.crop[i];
      if (c && s.grown[i] < 1 && !s.dead[i] && !this.cutting.has(s.field[i])) continue;
      const f = this.fieldAt(i)!;
      const w = this.wants(f, i);
      if (!w) continue;
      const dx = Math.abs((i % W) - t.fx),
        dy = Math.abs(Math.floor(i / W) - t.fy);
      let v = dx + dy * 1.6 + (f === here ? 0 : 60);
      if (w === 'sow') v += t.job === 'sow' && f === here ? 100 : 160 + CROP[f.plan[f.at] as CropId].sowBy * 0.3;
      if (v < score) [best, score, job] = [i, v, w];
    }
    t.x = t.fx;
    t.y = t.fy;
    t.job = job;
    t.tile = best;
    if (best < 0) return;
    t.fx = best % W;
    t.fy = Math.floor(best / W);
    const away = Math.abs(t.fx - t.x) + Math.abs(t.fy - t.y);
    t.left = t.of = Math.max(1, Math.round((job === 'sow' ? 2 : CROPS[s.crop[best] - 1].work) + Math.max(0, away - 1) * 0.15));
  }
  /** fields being cut early */
  private get cutting(): Set<number> {
    return new Set(this.s.fields.filter((f) => f.cut).map((f) => f.id));
  }
  /** What a tile's crop would bring in now, tonnes. */
  yieldOf(i: number): number {
    const s = this.s,
      c = CROPS[s.crop[i] - 1];
    if (!c) return 0;
    const ripe = s.grown[i] >= 1 ? 1 : clamp((s.grown[i] - 0.5) * 2) ** 1.4;
    const fed = s.fed[i] / Math.max(0.2, s.grown[i]);
    return c.best * HA * ripe * s.health[i] * (0.3 + 0.7 * clamp(fed)) * (1 - 0.55 * Math.abs(this.ground.sand[i] - c.ground));
  }
  private finish(t: Tractor): void {
    const s = this.s,
      i = t.tile,
      f = this.fieldAt(i);
    t.tile = -1;
    if (!f || this.wants(f, i) !== t.job) return;
    if (t.job === 'sow') {
      const id = f.plan[f.at] as CropId;
      s.money -= CROP[id].cost * HA;
      s.food[i] = Math.min(FOOD_MAX, s.food[i] + 45);
      s.crop[i] = INDEX[id] + 1;
      s.grown[i] = 0;
      s.health[i] = 1;
      s.fed[i] = 0;
      s.dead[i] = 0;
      return;
    }
    const c = s.crop[i] - 1,
      tonnes = this.yieldOf(i);
    s.food[i] = Math.min(FOOD_MAX, s.food[i] + CROPS[c].leaves * Math.min(1, s.grown[i]));
    s.crop[i] = 0;
    f.got += tonnes;
    f.cutTiles++;
    const room = Math.max(0, this.room() - this.stored());
    const kept = s.auto[c] ? 0 : Math.min(room, tonnes);
    s.stock[c] += tonnes;
    if (tonnes > kept) this.sell(c, tonnes - kept);
  }
}
