// A farm (docs/farms.md): one plot of the map, played apart from the cities. A day of it goes by with each step of the
// game, tile by tile. A field is a set of tiles with a plan, a crop a year, that goes round by itself; what grows on a
// tile depends on its ground, its water, the food left in the soil, the pests of that crop living there, and the
// weather. Pure rules: the server runs the farms (server/src/farms.ts) and puts them on the map's tiles; the client
// asks the same rules what a click would do. Tiles are numbered within the plot, row by row.
import { CHUNK } from './constants.ts';
import {
  ANIMALS,
  BARN_T,
  CROP,
  CROP_INDEX,
  CROPS,
  DUNG_REACH,
  FARM_BUILDINGS,
  FARM_COST,
  FARM_DEBT,
  FARM_FIELDS_MAX,
  FARM_HA,
  FARM_INTEREST,
  FARM_START_MONEY,
  FARM_TRACTORS_MAX,
  FEED_PRICE,
  GRASS_GROWS,
  GRASS_T,
  PUMP_REACH,
  PUMP_SHORE,
  SILO_T,
  type CropId,
  type FarmBuildingKind,
  type FarmPlaced,
  type FarmStep,
} from './farmcrops.ts';
import { farmStages, stageOf, type FarmStage, type FarmThing } from './farmsteps.ts';

export const FARM_W = CHUNK,
  FARM_N = CHUNK * CHUNK;
export const FARM_YEAR = 360,
  FARM_MONTH = 30;
/** steps of a day the tractors move by; all else goes by the day */
export const FARM_TICKS = 16;
/** the land is bought in lots */
export const LOT_W = 16,
  LOT_H = 8,
  LOTS_X = FARM_W / LOT_W,
  FARM_LOTS = LOTS_X * (FARM_W / LOT_H);
/** a lot with no more dry land than this can't be bought */
export const LOT_LAND_MIN = 12;
const FOOD_MAX = 220;
/** soil this rich gets no more manure */
const DUNG_FULL = 150;
/** what a tractor crossing a growing crop leaves of it on that tile */
const CRUSHED = 0.94;
/** share grown from which a crop can be crushed: seed in the ground can't */
const SPROUTS = 0.04;
/** a tractor's steps to cross a tile, and what its way over one counts for when it picks its way */
const PACE = { road: 0.5, track: 0.75, bare: 1.25, crop: 1.5 };
const WAY = { road: 0.7, track: 0.75, bare: 1, trees: 6, crop: 14, fence: 40, water: 120, built: 60 };

/** tiles' harvest a tractor holds before it takes it to the barn or a silo, whichever is nearer */
const LOAD = 24;
/** how near another at work a tractor may work, tiles along the rows and across: each is over two tiles long with what it pulls */
const APART = { x: 3, y: 2 };
/** grass on newly fenced land; what cows can't bite off; how full a pasture is when they leave it for a fuller one */
const GRASS_NEW = 0.4,
  GRASS_LEFT = 0.04,
  GRASS_MOVE = 0.3;
/** cows are out while the week is this warm */
const OUT_TEMP = 4;

/** What lies on a tile, as far as a farm cares (from the map: farmCover in farmtiles.ts). */
export enum Cover {
  Open = 0,
  Trees = 1,
  Track = 2,
  Road = 3,
  /** something nothing can be done with: rubble burning, a flood */
  Other = 4,
}

/** A place's climate: each month's temperature (degC) and rain (mm), January first, and the share of days with rain.
 *  `south`: its year is half a year off (a farm's own year starts there on July 1). */
export interface FarmPlace {
  temp: number[];
  rain: number[];
  wet: number;
  south?: boolean;
}
export interface FarmBuilding {
  kind: FarmBuildingKind;
  /** its top left tile, in the plot */
  x: number;
  y: number;
}
export interface FarmField {
  id: number;
  plan: FarmStep[];
  /** the step this year is on */
  at: number;
  /** fenced for the herds: grass, and no crops (its plan is one year of rest) */
  pasture?: boolean;
  /** cut what stands, ripe or not */
  cut?: boolean;
  /** tonnes and tiles brought in so far this year */
  got: number;
  cutTiles: number;
  log: { year: number; crop: FarmStep; perHa: number }[];
}
export interface FarmTractor {
  /** where it is: a tile */
  at: number;
  /** the tile it goes to and works, or -1; 'haul': takes its load there, 'home': only going there */
  tile: number;
  job: '' | 'sow' | 'cut' | 'haul' | 'home';
  /** tiles' harvest aboard, and the field it works on */
  load: number;
  on: number;
  /** steps till it is done there */
  left: number;
  /** the tiles on its way it has still to cross, with the step of today it crosses each at */
  way: { i: number; t: number }[];
  /** where it goes today, for the screen: x, y, step (some of it may be tomorrow's) */
  trail: [number, number, number][];
}
/** The farm's animals of one kind. */
export interface FarmHerd {
  n: number;
  /** how well fed they are, 0-1 */
  fed: number;
  /** the pasture (a field's id) they are on, 0 indoors */
  at: number;
  /** the price of what they give, as the crops' are kept */
  market: number;
  prices: number[];
}
const noHerd = (): FarmHerd => ({ n: 0, fed: 1, at: 0, market: 0, prices: [] });
export interface FarmState {
  seed: number;
  /** the game's day (days since year 0) */
  day: number;
  money: number;
  lots: number[];
  fields: FarmField[];
  buildings: FarmBuilding[];
  tractors: FarmTractor[];
  temp: number;
  drift: number;
  week: number;
  rain: number;
  snow: number;
  /** this year's weather: warmer, wetter */
  warm: number;
  damp: number;
  /** price as the log of its share of normal; the last year's prices, one every six days */
  market: number[];
  prices: number[][];
  stock: number[];
  auto: boolean[];
  /** by ANIMALS (farms saved before there were any have none: Farm fills it in) */
  herds: FarmHerd[];
  /** the last stage it has reached (farmsteps.ts), and $ sold in all (farms saved before there were any: reckon) */
  level: number;
  sold: number;
  news: { day: number; what: 'frost' | 'hail' }[];
  /** what each year made, and since the last New Year: the money then, and what was spent on the farm itself */
  years: { year: number; made: number }[];
  opened: number;
  invested: number;
  /** no upkeep before this day: its first spring (a farm begun when there is little left to sow) */
  free?: number;
  /** steps it stood still while its farmer was away: its date is this far behind the game's */
  behind?: number;
}
/** What is kept for each tile. Only an owned lot's means anything. */
export class FarmTiles {
  /** field on each tile, 0 none */
  readonly field = new Uint8Array(FARM_N);
  /** crop on each tile (index + 1), and the one cut there this year */
  readonly crop = new Uint8Array(FARM_N);
  readonly stubble = new Uint8Array(FARM_N);
  readonly dead = new Uint8Array(FARM_N);
  /** times a tractor drove over what grows there */
  readonly worn = new Uint8Array(FARM_N);
  /** mm of water, kg/ha of nitrogen */
  readonly water = new Float32Array(FARM_N);
  readonly food = new Float32Array(FARM_N);
  /** how far along (1 ripe; on pasture how much grass there is), how well (0-1), how well fed */
  readonly grown = new Float32Array(FARM_N);
  readonly health = new Float32Array(FARM_N).fill(1);
  readonly fed = new Float32Array(FARM_N);
  /** each crop's pest */
  readonly pests = CROPS.map(() => new Float32Array(FARM_N).fill(0.012));
}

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
export const farmLotOf = (i: number): number => Math.floor((i % FARM_W) / LOT_W) + Math.floor(Math.floor(i / FARM_W) / LOT_H) * LOTS_X;

/** What never changes: the ground of a plot. */
export class FarmGround {
  readonly wet = new Uint8Array(FARM_N);
  /** 0 clay to 1 sand; how much water it holds, mm; how far from open water (99: far) */
  readonly sand = new Float32Array(FARM_N);
  readonly holds = new Float32Array(FARM_N);
  readonly shore = new Float32Array(FARM_N).fill(99);
  /** `wet`: is there water at a tile of the plot, or a few tiles beyond it? (x0, y0): its corner on the map */
  constructor(wet: (dx: number, dy: number) => boolean, x0: number, y0: number) {
    const R = 5,
      w = FARM_W + 2 * R,
      all = new Uint8Array(w * w);
    for (let y = 0; y < w; y++) for (let x = 0; x < w; x++) all[y * w + x] = wet(x - R, y - R) ? 1 : 0;
    for (let i = 0; i < FARM_N; i++) {
      const x = i % FARM_W,
        y = Math.floor(i / FARM_W);
      this.wet[i] = all[(y + R) * w + x + R];
      for (let dy = -R; dy <= R; dy++)
        for (let dx = -R; dx <= R; dx++) if (all[(y + R + dy) * w + x + R + dx]) this.shore[i] = Math.min(this.shore[i], Math.hypot(dx, dy));
      const n = noise(x0 + x, y0 + y, 12, 1) * 0.65 + noise(x0 + x, y0 + y, 5, 2) * 0.35;
      this.sand[i] = clamp((n - 0.5) * 1.7 + 0.47 - 0.25 * Math.max(0, 1 - this.shore[i] / 5));
      this.holds[i] = 200 - 110 * this.sand[i];
    }
  }
}

/** From this day of the farm's year on its fields are sown, and until this one a new farmer has time for every crop. */
const SPRING = 61,
  SPRING_LATE = 120;
/** Days from day `d` of the farm's year until a new farmer can sow whatever they like. */
export const springIn = (d: number): number => (d >= SPRING && d < SPRING_LATE ? 0 : (SPRING - d + FARM_YEAR) % FARM_YEAR);

/** A new farm's state: its first lot and its house, on the game's day `day`. */
export function newFarm(
  ground: FarmGround,
  place: FarmPlace,
  lot: number,
  home: { x: number; y: number },
  day: number,
  seed: number,
  money = FARM_START_MONEY,
): { s: FarmState; t: FarmTiles } {
  const t = new FarmTiles();
  t.water.set(ground.holds);
  for (let i = 0; i < FARM_N; i++) t.food[i] = 120 + 40 * hash(i, 3, seed);
  const month = Math.floor((day % FARM_YEAR) / FARM_MONTH);
  const s: FarmState = {
    seed,
    day,
    money,
    lots: [lot],
    fields: [],
    buildings: [{ kind: 'home', ...home }],
    tractors: [],
    temp: place.temp[month],
    drift: 0,
    week: place.temp[month],
    rain: 0,
    snow: 0,
    warm: 0,
    damp: 1,
    market: CROPS.map(() => 0),
    prices: CROPS.map(() => []),
    stock: CROPS.map(() => 0),
    auto: CROPS.map(() => true),
    herds: ANIMALS.map(noHerd),
    level: 0,
    sold: 0,
    news: [],
    years: [],
    opened: money,
    invested: 0,
  };
  const wait = springIn((day + (place.south ? FARM_YEAR / 2 : 0)) % FARM_YEAR);
  if (wait) s.free = day + wait;
  return { s, t };
}

export class Farm {
  /** the tiles of its lots that are land */
  land: number[] = [];
  readonly built = new Uint8Array(FARM_N);
  readonly piped = new Uint8Array(FARM_N);
  /** tiles whose look may have changed since the caller last took them (drawn on the map: farmtiles.ts) */
  readonly changed = new Set<number>();
  /** a tractor went somewhere today */
  moved = false;
  /** a strip of hail today: x at the top, slope, width */
  hailed: [number, number, number] | null = null;
  /** what a new stage opened today */
  opened: FarmThing[] = [];
  readonly stages: readonly FarmStage[];
  /** ways looked for since the start (what they cost: the 50-farm measure) */
  searches = 0;
  /** 1: pasture; its tiles, by field */
  readonly fenced = new Uint8Array(FARM_N);
  readonly pastures = new Map<number, number[]>();
  /** tiles of fields each kind of barn's manure reaches */
  private dunged: number[][] = [];
  private readonly has = new Uint8Array(FARM_N);
  /** tiles with work today */
  private todo: number[] = [];
  /** the step of the day */
  private now = 0;

  /** `cover`: what the map has on each tile (Cover), kept up to date by the caller */
  constructor(
    readonly s: FarmState,
    readonly t: FarmTiles,
    readonly ground: FarmGround,
    readonly place: FarmPlace,
    readonly cover: Uint8Array,
  ) {
    this.stages = farmStages(place);
    s.level ??= 0;
    s.sold ??= 0;
    s.herds = ANIMALS.map((_, k) => s.herds?.[k] ?? noHerd());
    this.lay();
    if (!s.tractors.length) s.tractors.push(this.parked(0));
  }

  // ---- what is open to it ----
  opens(t: FarmThing): boolean {
    return stageOf(this.stages, t) <= this.s.level;
  }
  /** The stage after this one, if any. */
  get ahead(): FarmStage | undefined {
    return this.stages[this.s.level + 1];
  }
  private climb(): void {
    const { s } = this;
    for (let next = this.ahead; next; next = this.ahead) {
      if (next.needs === 'harvest' ? !s.fields.some((f) => f.cutTiles) && s.sold <= 0 : s.sold < next.needs) return;
      s.level++;
      this.opened.push(...next.opens);
    }
  }
  /** A farm from before there were stages: about what it has sold, and open to it all that it has. */
  reckon(): void {
    const { s, t } = this;
    // (a year's profit, with what its land cost to keep and to sow on top: rather too much than too little)
    const costs = FARM_COST.keep + this.land.length * FARM_HA * 900,
      made = s.years.reduce((n, y) => n + Math.max(0, y.made + costs), 0) + Math.max(0, s.money - s.opened + s.invested);
    const harvest = s.years.length > 0 || s.fields.some((f) => f.cutTiles || f.log.length) || this.stored() > 0;
    s.sold = harvest ? Math.round(made + s.stock.reduce((n, v, k) => n + this.worth(k, v), 0)) : 0;
    this.climb();
    const has: FarmThing[] = [
      ...s.buildings.flatMap((b) => (b.kind === 'home' ? [] : [b.kind])),
      ...s.fields.flatMap((f) => f.plan.filter((q) => q !== 'rest')),
      ...CROPS.filter((_, k) => this.land.some((i) => t.crop[i] === k + 1)).map((c) => c.id),
    ];
    if (s.tractors.length > 1) has.push('tractor');
    if (this.land.some((i) => this.cover[i] === Cover.Road)) has.push('road');
    s.level = Math.max(s.level, ...has.map((q) => stageOf(this.stages, q)));
    this.opened = [];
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

  // ---- the calendar ----
  private get shift(): number {
    return this.place.south ? FARM_YEAR / 2 : 0;
  }
  /** The day of the farm's own year: from January 1, from July 1 south of the equator. */
  season(): number {
    return (this.s.day + this.shift) % FARM_YEAR;
  }
  private year(): number {
    return Math.floor((this.s.day + this.shift) / FARM_YEAR);
  }

  // ---- the land ----
  /** Work out the land again (lots or buildings changed). */
  lay(): void {
    this.has.fill(0);
    for (const l of this.s.lots) for (let y = 0; y < LOT_H; y++) this.has.fill(1, this.lotAt(l) + y * FARM_W, this.lotAt(l) + y * FARM_W + LOT_W);
    this.land = [];
    for (let i = 0; i < FARM_N; i++) if (this.has[i] && !this.ground.wet[i]) this.land.push(i);
    this.built.fill(0);
    this.piped.fill(0);
    for (const b of this.s.buildings) {
      for (const i of this.under(b.kind, b.x, b.y)) this.built[i] = 1;
      if (b.kind === 'pump') for (const i of this.land) if (Math.hypot((i % FARM_W) - b.x, Math.floor(i / FARM_W) - b.y) <= PUMP_REACH) this.piped[i] = 1;
    }
    this.fence();
  }
  /** Work out the pastures and what the barns' manure reaches again (fields or buildings changed). */
  private fence(): void {
    const { s, t } = this;
    this.fenced.fill(0);
    this.pastures.clear();
    for (const f of s.fields) if (f.pasture) this.pastures.set(f.id, []);
    if (this.pastures.size)
      for (const i of this.land) {
        const p = this.pastures.get(t.field[i]);
        if (!p) continue;
        p.push(i);
        this.fenced[i] = 1;
      }
    this.dunged = ANIMALS.map((a) => {
      const { w, h } = FARM_BUILDINGS[a.barn],
        at = s.buildings.filter((b) => b.kind === a.barn).map((b) => [b.x + (w - 1) / 2, b.y + (h - 1) / 2]);
      return at.length
        ? this.land.filter((i) => t.field[i] && at.some(([x, y]) => Math.hypot((i % FARM_W) - x, Math.floor(i / FARM_W) - y) <= DUNG_REACH))
        : [];
    });
  }
  private under(kind: FarmBuildingKind, x: number, y: number): number[] {
    const { w, h } = FARM_BUILDINGS[kind],
      out: number[] = [];
    for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) out.push((y + dy) * FARM_W + x + dx);
    return out;
  }
  /** A lot's top left tile. */
  private lotAt(l: number): number {
    return Math.floor(l / LOTS_X) * LOT_H * FARM_W + (l % LOTS_X) * LOT_W;
  }
  owns(i: number): boolean {
    return this.has[i] === 1;
  }
  /** Can something new go on tile i (a field may be there)? */
  free(i: number): boolean {
    return this.owns(i) && !this.ground.wet[i] && !this.built[i] && this.cover[i] <= Cover.Trees;
  }
  fieldAt(i: number): FarmField | undefined {
    const id = this.t.field[i];
    return id ? this.s.fields.find((f) => f.id === id) : undefined;
  }
  tiles(f: FarmField): number[] {
    return this.land.filter((i) => this.t.field[i] === f.id);
  }
  /** The tiles a box would add to a field, and what clearing them (and fencing them as pasture) costs. */
  boxed(x0: number, y0: number, x1: number, y1: number, pasture = false): { tiles: number[]; cost: number } {
    const tiles: number[] = [];
    let cost = 0;
    for (let y = Math.max(0, Math.min(y0, y1)); y <= Math.min(FARM_W - 1, Math.max(y0, y1)); y++)
      for (let x = Math.max(0, Math.min(x0, x1)); x <= Math.min(FARM_W - 1, Math.max(x0, x1)); x++) {
        const i = y * FARM_W + x;
        if (!this.free(i) || this.t.field[i]) continue;
        tiles.push(i);
        if (this.cover[i] === Cover.Trees) cost += FARM_COST.clear;
        if (pasture) cost += FARM_COST.pasture;
      }
    return { tiles, cost };
  }
  /** Lays a box out as a new field (or pasture), or adds it to one. The caller clears the trees of `tiles` from the map. */
  layOut(tiles: number[], cost: number, into?: FarmField, pasture = false): FarmField | undefined {
    const s = this.s;
    if (!tiles.length || (!into && s.fields.length >= FARM_FIELDS_MAX) || (cost && !this.pay(cost))) return;
    let f = into;
    if (!f) {
      let id = 1;
      while (s.fields.some((o) => o.id === id)) id++;
      f = { id, plan: [pasture ? 'rest' : 'wheat'], at: 0, got: 0, cutTiles: 0, log: [] };
      if (pasture) f.pasture = true;
      s.fields.push(f);
    }
    for (const i of tiles) {
      this.t.field[i] = f.id;
      this.cover[i] = Cover.Open;
      this.changed.add(i);
      if (f.pasture) this.t.grown[i] = GRASS_NEW;
    }
    this.fence();
    return f;
  }
  /** Takes tiles out of their fields, with what grows there. */
  takeOut(tiles: number[]): void {
    for (const i of tiles) {
      if (!this.t.field[i]) continue;
      this.t.field[i] = this.t.crop[i] = this.t.stubble[i] = this.t.worn[i] = this.t.dead[i] = 0;
      this.changed.add(i);
    }
    const left = new Set(this.t.field);
    this.s.fields = this.s.fields.filter((f) => left.has(f.id));
    this.fence();
  }
  setPlan(f: FarmField, plan: FarmStep[]): void {
    f.plan = [...plan];
    f.at = Math.min(f.at, plan.length - 1);
  }
  /** Spend on the farm itself; false when there isn't enough. */
  pay(n: number): boolean {
    if (this.s.money < n) return false;
    this.s.money -= n;
    this.s.invested += n;
    return true;
  }
  lotLand(l: number): number {
    const at = this.lotAt(l);
    let n = 0;
    for (let y = 0; y < LOT_H; y++) for (let x = 0; x < LOT_W; x++) if (!this.ground.wet[at + y * FARM_W + x]) n++;
    return n;
  }
  /** Lots cost by their dry land, and more the more of them the farm has. */
  lotPrice(l: number): number {
    return Math.round((((FARM_COST.lot * this.lotLand(l)) / (LOT_W * LOT_H)) * (1 + FARM_COST.lotMore * (this.s.lots.length - 1))) / 1000) * 1000;
  }
  canBuyLot(l: number): boolean {
    if (!Number.isInteger(l) || l < 0 || l >= FARM_LOTS || this.s.lots.includes(l) || this.lotLand(l) <= LOT_LAND_MIN) return false;
    const x = l % LOTS_X,
      y = Math.floor(l / LOTS_X);
    return this.s.lots.some((o) => Math.abs((o % LOTS_X) - x) + Math.abs(Math.floor(o / LOTS_X) - y) === 1);
  }
  buyLot(l: number): boolean {
    if (!this.canBuyLot(l) || !this.pay(this.lotPrice(l))) return false;
    this.s.lots.push(l);
    this.lay();
    return true;
  }
  buyTractor(): boolean {
    if (this.s.tractors.length >= FARM_TRACTORS_MAX || !this.pay(FARM_COST.tractor)) return false;
    this.s.tractors.push(this.parked(this.s.tractors.length));
    this.moved = true;
    return true;
  }
  canPlace(kind: FarmBuildingKind, x: number, y: number): boolean {
    const { w, h } = FARM_BUILDINGS[kind];
    if (kind === 'home' || x < 0 || y < 0 || x + w > FARM_W || y + h > FARM_W) return false;
    return this.under(kind, x, y).every((i) => this.free(i)) && (kind !== 'pump' || this.ground.shore[y * FARM_W + x] <= PUMP_SHORE);
  }
  /** The caller puts it on the map (its trees go). */
  build(kind: FarmPlaced, x: number, y: number): boolean {
    if (!this.canPlace(kind, x, y) || !this.pay(FARM_COST[kind])) return false;
    this.takeOut(this.under(kind, x, y));
    for (const i of this.under(kind, x, y)) this.cover[i] = Cover.Open;
    this.s.buildings.push({ kind, x, y });
    this.lay();
    return true;
  }
  /** Take a building down (nothing back for it; animals left without room are sold). */
  raze(b: FarmBuilding): boolean {
    if (b.kind === 'home' || !this.s.buildings.includes(b)) return false;
    this.s.buildings = this.s.buildings.filter((o) => o !== b);
    this.lay();
    ANIMALS.forEach((_, k) => this.sellAnimals(k, this.s.herds[k].n - this.stalls(k)));
    return true;
  }
  buildingAt(i: number): FarmBuilding | undefined {
    return this.built[i] ? this.s.buildings.find((b) => this.under(b.kind, b.x, b.y).includes(i)) : undefined;
  }

  // ---- the animals ----
  /** How many animals of kind k there is room for. */
  stalls(k: number): number {
    return ANIMALS[k].holds * this.s.buildings.filter((b) => b.kind === ANIMALS[k].barn).length;
  }
  buyAnimals(k: number, n: number): boolean {
    const h = this.s.herds[k];
    if (n <= 0 || h.n + n > this.stalls(k) || !this.pay(n * ANIMALS[k].price)) return false;
    h.n += n;
    return true;
  }
  sellAnimals(k: number, n: number): void {
    const h = this.s.herds[k],
      gone = clamp(n, 0, h.n),
      back = gone * ANIMALS[k].back;
    h.n -= gone;
    this.s.money += back;
    this.s.invested -= back;
    if (!h.n) h.at = 0;
  }
  /** What herd k gives a day as it is fed now, tonnes: less the hungrier it is, then none. */
  gives(k: number): number {
    const h = this.s.herds[k];
    return ((h.n * ANIMALS[k].makes) / FARM_YEAR) * clamp((h.fed - 0.35) / 0.6);
  }
  /** $/t now of what herd k gives. */
  herdPrice(k: number): number {
    return ANIMALS[k].worth * Math.exp(this.s.herds[k].market);
  }
  /** A day of the herds: grass while it grows, else clover from the store, else feed bought in; what they give is sold. */
  private tend(): void {
    const { s, t } = this,
      d = this.season();
    ANIMALS.forEach((a, k) => {
      const h = s.herds[k];
      if (h.n) {
        const need = (h.n * a.eats) / FARM_YEAR;
        h.at = s.week >= OUT_TEMP && s.snow <= 3 ? this.pastureFor(h.at) : 0;
        let got = h.at ? this.graze(this.pastures.get(h.at)!, need) : 0;
        const hay = Math.min(s.stock[CROP_INDEX.clover], need - got);
        s.stock[CROP_INDEX.clover] -= hay;
        got += hay;
        if (got < need && s.money > FARM_DEBT) {
          s.money -= (need - got) * FEED_PRICE;
          got = need;
        }
        h.fed += (got / need - h.fed) * 0.1;
        const made = this.gives(k),
          push = made * a.push;
        this.earn(made * this.herdPrice(k));
        s.money -= (h.n * a.keep) / FARM_YEAR;
        h.market -= push;
        // their dung: to the pasture they are on, or with the barn's to the hungriest fields it reaches
        const dung = (h.n * a.dung) / FARM_YEAR,
          out = h.at ? this.pastures.get(h.at)! : [];
        this.spread(out, dung * 0.4);
        this.spread(this.dunged[k], h.at ? dung * 0.6 : dung);
      } else h.fed = 1;
      h.market = this.drift(h.market, a.swing);
      this.note(h.prices, this.herdPrice(k), d);
    });
  }
  /** The pasture for a herd now on `at`: that one till it is short, then the one with the most grass. */
  private pastureFor(at: number): number {
    const mean = (id: number): number => {
      const p = this.pastures.get(id);
      return p?.length ? p.reduce((n, i) => n + this.t.grown[i], 0) / p.length : 0;
    };
    const now = mean(at);
    if (now > GRASS_MOVE) return at;
    let best = this.pastures.get(at)?.length ? at : 0,
      most = now + 0.15;
    for (const id of this.pastures.keys()) {
      const v = mean(id);
      if (v > most || (!best && this.pastures.get(id)!.length)) [best, most] = [id, v];
    }
    return best;
  }
  /** Take up to `need` tonnes of grass off `tiles`, here and there the more. */
  private graze(tiles: number[], need: number): number {
    const { t } = this,
      top = GRASS_T * FARM_HA,
      days = Math.floor(this.s.day / 5);
    const share = tiles.map((i) => Math.max(0, t.grown[i] - GRASS_LEFT) * (0.3 + 1.4 * hash(i, days, 7)));
    const all = share.reduce((a, b) => a + b, 0) * top;
    if (all <= 0) return 0;
    const k = Math.min(0.5, need / all);
    let got = 0;
    tiles.forEach((i, j) => {
      const eaten = Math.min(share[j] * k, Math.max(0, t.grown[i] - GRASS_LEFT));
      t.grown[i] -= eaten;
      got += eaten * top;
    });
    return Math.min(need, got);
  }
  /** Spread `kg` of nitrogen over those of `tiles` that are short of it. */
  private spread(tiles: number[], kg: number): void {
    const { food } = this.t;
    let n = 0;
    for (const i of tiles) if (food[i] < DUNG_FULL) n++;
    if (n) for (const i of tiles) if (food[i] < DUNG_FULL) food[i] += Math.min(3, kg / (n * FARM_HA));
  }

  // ---- the market ----
  room(): number {
    return BARN_T + SILO_T * this.s.buildings.filter((b) => b.kind === 'silo').length;
  }
  stored(): number {
    return this.s.stock.reduce((a, b) => a + b, 0);
  }
  /** $/t now: dearer in spring, when little is left of last year's. */
  price(c: number): number {
    return CROPS[c].price * Math.exp(this.s.market[c]) * (1 + 0.09 * Math.cos(((this.season() - 130) / FARM_YEAR) * 2 * Math.PI));
  }
  /** What a load brings: a big one pushes the price down as it sells. */
  worth(c: number, tonnes: number): number {
    const k = this.push(c, tonnes);
    return k < 1e-6 ? tonnes * this.price(c) : (tonnes * this.price(c) * (1 - Math.exp(-k))) / k;
  }
  private earn(n: number): void {
    this.s.money += n;
    this.s.sold += n;
  }
  private push(c: number, tonnes: number): number {
    return (0.3 * tonnes) / (CROPS[c].deep * CROPS[c].best);
  }
  /** Sell from the barn (all of it, or `tonnes`). */
  sell(c: number, tonnes = this.s.stock[c]): void {
    this.sold(c, Math.min(tonnes, this.s.stock[c]));
    this.s.stock[c] = Math.max(0, this.s.stock[c] - tonnes);
  }
  private sold(c: number, tonnes: number): void {
    this.earn(this.worth(c, tonnes));
    this.s.market[c] -= this.push(c, tonnes);
  }

  // ---- time ----
  /** The next day of the game goes by: the weather, the fields, the market, the tractors' work. */
  step(day: number): void {
    const s = this.s;
    s.day = day;
    this.hailed = null;
    this.moved = false;
    this.opened = [];
    this.now = 0;
    for (const t of s.tractors) this.newTrail(t);
    this.weather();
    const killed = this.grow();
    if (killed > 10) this.tell('frost');
    this.tend();
    this.trade();
    if (this.todo.length || s.tractors.some((t) => t.job)) for (; this.now < FARM_TICKS; this.now++) for (const t of s.tractors) this.drive(t);
    this.climb();
  }
  private tell(what: 'frost' | 'hail'): void {
    this.s.news.unshift({ day: this.s.day, what });
    this.s.news.length = Math.min(this.s.news.length, 12);
  }

  private water = 0;
  private weather(): void {
    const s = this.s,
      p = this.place,
      d = this.season();
    if (d === 0) this.newYear();
    const m = ((s.day % FARM_YEAR) - 15 + FARM_YEAR) % FARM_YEAR,
      a = Math.floor(m / FARM_MONTH),
      b = (a + 1) % 12,
      f = (m % FARM_MONTH) / FARM_MONTH;
    const mid = (v: number[]): number => v[a] * (1 - f) + v[b] * f;
    s.drift = s.drift * 0.82 + this.bell() * 1.9;
    s.temp = mid(p.temp) + s.warm + s.drift;
    s.week += (s.temp - s.week) / 7;
    if (d % 45 === 0) s.damp = Math.exp(0.45 * Math.log(s.damp) + 0.38 * this.bell());
    const wet = clamp(p.wet * s.damp ** 0.5, 0.01, 0.8);
    const falls = this.rnd() < (s.rain > 0 ? wet + (1 - wet) * 0.35 : wet * 0.65);
    s.rain = falls ? -Math.log(1 - this.rnd()) * (mid(p.rain) / (FARM_MONTH * p.wet)) * s.damp ** 0.5 : 0;
    const snows = s.rain > 0 && s.temp < 0.5;
    if (snows) s.snow = Math.min(400, s.snow + s.rain);
    const melt = s.temp > 0 ? Math.min(s.snow, s.temp * 4) : 0;
    s.snow -= melt;
    this.water = (snows ? 0 : s.rain) + melt;
    if (d > 150 && d < 255 && this.rnd() < 0.0045) this.hail();
  }

  /** A day of every tile of its land; how many the frost killed. Notes the tiles with work. */
  private grow(): number {
    const { s, t, ground, water } = this,
      night = s.temp - 6,
      dries = Math.max(0, 0.21 * s.temp + 0.25);
    // (how well grass grows)
    const warm = clamp((Math.min(s.temp, 25) - 4) / 14);
    let killed = 0;
    this.todo = [];
    const step = new Map(s.fields.map((f) => [f.id, { f, sows: this.sows(f) }]));
    for (const i of this.land) {
      const holds = ground.holds[i],
        c = t.crop[i];
      let full = t.water[i] / holds;
      t.water[i] = clamp(
        t.water[i] +
          water -
          dries * (c ? 0.45 + 0.65 * Math.min(1, t.grown[i] * 2.2) : this.fenced[i] ? 0.35 + 0.5 * t.grown[i] : 0.35) * Math.min(1, full * 2.2),
        0,
        holds,
      );
      if (s.temp > 5) t.food[i] = Math.min(FOOD_MAX, t.food[i] + (t.field[i] ? 0.26 : 0.4));
      if (!c) {
        for (const pest of t.pests) pest[i] = Math.max(0.006, pest[i] * 0.992);
        if (this.fenced[i]) {
          full = t.water[i] / holds;
          t.grown[i] = Math.min(1, t.grown[i] + GRASS_GROWS * warm * clamp(full / 0.4) * (0.1 + t.grown[i]) * (1 - t.grown[i]));
          this.changed.add(i);
          continue;
        }
        if (t.field[i] && step.get(t.field[i])?.sows) this.todo.push(i);
        continue;
      }
      const crop = CROPS[c - 1];
      if (this.piped[i] && t.grown[i] < 1 && t.water[i] < holds * 0.42 && s.money > FARM_DEBT) {
        t.water[i] += 12;
        s.money -= 12 * FARM_COST.water;
      }
      full = t.water[i] / holds;
      for (let k = 0; k < CROPS.length; k++) {
        const pest = t.pests[k];
        if (k !== c - 1) pest[i] = Math.max(0.006, pest[i] * 0.992);
        else if (crop.pest && s.temp > 8 && t.grown[i] < 1) {
          let near = 0;
          if (i % FARM_W) near = t.crop[i - 1] === c ? pest[i - 1] : 0;
          if (i % FARM_W < FARM_W - 1 && t.crop[i + 1] === c) near = Math.max(near, pest[i + 1]);
          if (i >= FARM_W && t.crop[i - FARM_W] === c) near = Math.max(near, pest[i - FARM_W]);
          if (i < FARM_N - FARM_W && t.crop[i + FARM_W] === c) near = Math.max(near, pest[i + FARM_W]);
          const damp = s.rain > 2 ? 1.6 : full < 0.3 ? 0.5 : 0.85;
          pest[i] = clamp(pest[i] + crop.pest * damp * pest[i] * (1 - pest[i]) + 0.03 * Math.max(0, near - pest[i]) + (this.rnd() < 0.0006 ? 0.25 : 0));
        }
      }
      if (t.dead[i]) t.health[i] *= 0.99;
      else if (night < crop.frost && t.grown[i] > 0.1) {
        t.dead[i] = 1;
        killed++;
        if (t.grown[i] < 0.6) t.health[i] = 0;
      } else if (t.grown[i] >= 1) {
        // ripe and still out: some is lost every day, more in the rain
        t.health[i] *= 1 - 0.0025 - 0.0009 * Math.min(20, s.rain);
      } else {
        const g = Math.max(0, Math.min(s.temp, 30) - crop.base) / crop.need;
        t.grown[i] = Math.min(1, t.grown[i] + g);
        const eats = Math.min(t.food[i], crop.takes * g);
        // thin soil gives it up slowly
        const got = eats * Math.min(1, 0.25 + t.food[i] / 60);
        t.food[i] -= got;
        t.fed[i] += crop.takes ? got / crop.takes : g;
        const dry = Math.max(0, 1 - full / 0.36);
        const soaked = full > 0.97 && s.rain > 6 ? 0.012 * (1.3 - ground.sand[i]) * (crop.id === 'potato' ? 2 : 1) : 0;
        t.health[i] = clamp(t.health[i] - dry * crop.thirst - soaked - t.pests[c - 1][i] * 0.005);
      }
      this.changed.add(i);
      if (t.grown[i] >= 1 || t.dead[i] || step.get(t.field[i])?.f.cut) this.todo.push(i);
    }
    return killed;
  }

  private trade(): void {
    const s = this.s,
      d = this.season();
    CROPS.forEach((c, k) => {
      s.market[k] = this.drift(s.market[k], c.swing);
      this.note(s.prices[k], this.price(k), d);
      s.stock[k] *= 1 - c.rots;
    });
    if (!s.free || s.day >= s.free) s.money -= (FARM_COST.keep + FARM_COST.tractorKeep * (s.tractors.length - 1)) / FARM_YEAR;
    if (s.money < 0) s.money += (s.money * FARM_INTEREST) / FARM_YEAR;
  }

  /** A day of a price: back towards normal, and a little by chance. */
  private drift(market: number, swing: number): number {
    return market - market * 0.011 + this.bell() * swing * 0.145;
  }
  private note(prices: number[], price: number, d: number): void {
    if (d % 6) return;
    prices.push(Math.round(price));
    if (prices.length > 60) prices.shift();
  }

  private hail(): void {
    const { t } = this,
      x = this.rnd() * FARM_W * 1.4 - FARM_W * 0.2,
      slope = this.rnd() * 1.6 - 0.8,
      wide = 2.7 + this.rnd() * 4;
    let hit = 0;
    for (const i of this.land) {
      const far = Math.abs((i % FARM_W) - x - slope * Math.floor(i / FARM_W));
      if (far > wide || !t.crop[i]) continue;
      t.health[i] *= 0.25 + 0.5 * (far / wide) + 0.2 * this.rnd();
      hit++;
    }
    this.hailed = [x, slope, wide];
    if (hit) this.tell('hail');
  }

  private newYear(): void {
    const { s, t } = this,
      year = this.year() - 1;
    s.years.push({ year, made: Math.round(s.money - s.opened + s.invested) });
    if (s.years.length > 40) s.years.shift();
    s.opened = s.money;
    s.invested = 0;
    s.warm = this.bell() * 0.8;
    for (const f of s.fields) {
      const tiles = this.tiles(f);
      // (a field laid out too late to be sown has no year to show)
      if (!f.pasture && (f.plan[f.at] === 'rest' || f.cutTiles || tiles.some((i) => t.crop[i])))
        f.log.unshift({ year, crop: f.plan[f.at], perHa: f.got / (tiles.length * FARM_HA || 1) });
      f.log.length = Math.min(f.log.length, 6);
      f.at = (f.at + 1) % f.plan.length;
      f.got = 0;
      f.cutTiles = 0;
      f.cut = false;
      for (const i of tiles) {
        t.crop[i] = t.stubble[i] = t.worn[i] = t.dead[i] = 0;
        this.changed.add(i);
      }
    }
  }

  // ---- the work ----
  /** Is field f's crop to be sown now? */
  private sows(f: FarmField): boolean {
    const s = this.s,
      step = f.plan[f.at];
    if (step === 'rest' || f.cutTiles) return false;
    const crop = CROP[step],
      d = this.season();
    return d >= SPRING && d <= crop.sowBy && s.week >= crop.sowTemp && s.money - crop.cost * FARM_HA > FARM_DEBT;
  }
  /** The month (0 January) field f is next sown in, going by the place's normal weather; null: nothing in its plan. */
  nextSown(f: FarmField): number | null {
    let at = f.at,
      done = f.cutTiles > 0;
    for (let k = 1; k <= (f.plan.length + 1) * FARM_YEAR; k++) {
      const d = (this.season() + k) % FARM_YEAR,
        month = Math.floor(((this.s.day + k) % FARM_YEAR) / FARM_MONTH);
      if (d === 0) {
        at = (at + 1) % f.plan.length;
        done = false;
      }
      const step = f.plan[at];
      if (done || step === 'rest') continue;
      if (d >= SPRING && d <= CROP[step].sowBy && this.place.temp[month] >= CROP[step].sowTemp) return month;
    }
    return null;
  }
  private wants(f: FarmField, i: number): '' | 'sow' | 'cut' {
    const t = this.t;
    if (t.crop[i]) return t.grown[i] >= 1 || t.dead[i] || f.cut ? 'cut' : '';
    return this.sows(f) ? 'sow' : '';
  }
  /** Where tractor n stands when there is nothing to do: by the house. */
  private parked(n: number): FarmTractor {
    const at = this.yard(n);
    return { at, tile: -1, job: '', load: 0, on: 0, left: 0, way: [], trail: [[at % FARM_W, Math.floor(at / FARM_W), 0]] };
  }
  private yard(n: number): number {
    const h = this.s.buildings[0],
      { w, h: tall } = FARM_BUILDINGS.home,
      below = h.y + tall + Math.floor(n / w) < FARM_W;
    return (below ? h.y + tall + Math.floor(n / w) : h.y - 1 - Math.floor(n / w)) * FARM_W + h.x + (n % w);
  }
  /** Where tractor n takes its load: the house or a silo, whichever is nearer (the harvest itself is counted as it is cut). */
  private barn(t: FarmTractor): number {
    const x = t.at % FARM_W,
      y = Math.floor(t.at / FARM_W);
    let best = this.yard(this.s.tractors.indexOf(t)),
      d = Math.abs((best % FARM_W) - x) + Math.abs(Math.floor(best / FARM_W) - y);
    for (const b of this.s.buildings) {
      if (b.kind !== 'silo') continue;
      const below = (b.y + 2) * FARM_W + b.x,
        i = b.y + 2 < FARM_W && this.has[below] && !this.ground.wet[below] && !this.built[below] ? below : b.y * FARM_W + b.x,
        v = Math.abs(b.x - x) + Math.abs(Math.floor(i / FARM_W) - y);
      if (v < d) [best, d] = [i, v];
    }
    return best;
  }
  private newTrail(t: FarmTractor): void {
    const k = t.trail.findIndex((p) => p[2] > FARM_TICKS),
      rest = k < 0 ? [] : t.trail.slice(k),
      [x, y, at] = t.trail[k < 0 ? t.trail.length - 1 : Math.max(0, k - 1)];
    // (from where it is by now, on its way between two corners)
    const f = rest.length ? clamp((FARM_TICKS - at) / (rest[0][2] - at)) : 0;
    const now: FarmTractor['trail'][number] = rest.length ? [x + (rest[0][0] - x) * f, y + (rest[0][1] - y) * f, 0] : [x, y, 0];
    t.trail = [now, ...rest.map((p): [number, number, number] => [p[0], p[1], p[2] - FARM_TICKS])];
    for (const w of t.way) w.t -= FARM_TICKS;
  }
  /** Does something grow on tile i that a tractor would crush? */
  private grows(i: number): boolean {
    return this.t.crop[i] > 0 && this.t.grown[i] >= SPROUTS && !this.t.dead[i];
  }
  private drive(t: FarmTractor): void {
    const s = this.s;
    while (t.way.length && t.way[0].t <= this.now) {
      const { i } = t.way.shift()!;
      if (!this.grows(i)) continue;
      this.t.health[i] *= CRUSHED;
      this.t.worn[i] = Math.min(255, this.t.worn[i] + 1);
      this.changed.add(i);
    }
    if (t.tile >= 0) {
      if (t.job === 'home' && this.todo.length) {
        if (t.left > 1) return void t.left--;
      } else {
        if (s.rain > 5 && t.job === 'cut') return this.wait(t);
        if (s.rain > 9) return this.wait(t);
        if (--t.left > 0) return;
      }
      this.finish(t);
    }
    if (t.load >= LOAD) return this.go(t, this.barn(t), 'haul');
    if (s.snow > 5) return;
    const here = this.t.field[t.at] || t.on,
      busy = s.tractors.filter((o) => o !== t && o.tile >= 0 && (o.job === 'sow' || o.job === 'cut'));
    let best = -1,
      kept = false,
      score = 1e9,
      job: FarmTractor['job'] = '';
    for (const i of this.todo) {
      const f = this.fieldAt(i),
        w = f && this.wants(f, i);
      if (!f || !w) continue;
      let near = 99,
        others = 0;
      for (const o of busy) {
        const ox = Math.abs((o.tile % FARM_W) - (i % FARM_W)),
          oy = Math.abs(Math.floor(o.tile / FARM_W) - Math.floor(i / FARM_W));
        if (ox <= APART.x && oy <= APART.y) near = 0;
        if (this.t.field[o.tile] !== f.id) continue;
        others++;
        near = Math.min(near, ox + oy);
      }
      if (!near) {
        kept = true;
        continue;
      }
      const dx = Math.abs((i % FARM_W) - (t.at % FARM_W)),
        dy = Math.abs(Math.floor(i / FARM_W) - Math.floor(t.at / FARM_W));
      let v = dx + dy * 1.6 + (f.id === here ? 0 : 60);
      if (w === 'sow') v += t.job === 'sow' && f.id === here ? 100 : 160 + CROP[f.plan[f.at] as CropId].sowBy * 0.3;
      // (a field to itself, or else the end of it furthest from who is there)
      if (others && f.id !== here) v += 80 * others - Math.min(near, 30);
      if (v < score) [best, score, job] = [i, v, w];
    }
    // (all there is to do is where another works: it waits)
    if (best < 0 && kept) return;
    if (best < 0) {
      const home = this.yard(s.tractors.indexOf(t));
      if (t.at === home || !t.job || t.job === 'home') return void (t.job = '');
      [best, job] = [home, 'home'];
    }
    this.go(t, best, job);
  }
  /** Rained off: what is left of its day's way moves on with it. */
  private wait(t: FarmTractor): void {
    for (const w of t.way) w.t++;
    for (const p of t.trail) if (p[2] > this.now) p[2]++;
  }
  /** Set off for tile `to`, to do `job` there. */
  private go(t: FarmTractor, to: number, job: FarmTractor['job']): void {
    const x = t.at % FARM_W,
      y = Math.floor(t.at / FARM_W),
      tx = to % FARM_W,
      ty = Math.floor(to / FARM_W);
    const work = job === 'sow' ? 3 : job === 'cut' ? CROPS[this.t.crop[to] - 1].work + 1 : 0;
    let at = this.now;
    t.trail.push([x, y, at]);
    if (Math.max(Math.abs(tx - x), Math.abs(ty - y)) > 1) {
      const way = this.way(t.at, to);
      for (const i of way) {
        at += this.pace(i);
        if (i !== to) t.way.push({ i, t: at });
        t.trail.push([i % FARM_W, Math.floor(i / FARM_W), at]);
      }
    } else t.trail.push([tx, ty, at + Math.max(1, work)]);
    // (only the corners: the screen draws straight lines between them)
    t.trail = t.trail.filter((p, k, a) => {
      const q = a[k - 1],
        r = a[k + 1];
      return (
        !q ||
        !r ||
        !((q[0] === p[0] && p[0] === r[0]) || (q[1] === p[1] && p[1] === r[1])) ||
        Math.abs((p[2] - q[2]) / (dist(p, q) || 1) - (r[2] - p[2]) / (dist(p, r) || 1)) > 0.01
      );
    });
    t.at = to;
    t.tile = to;
    t.job = job;
    t.left = Math.max(1, Math.round(at - this.now + work));
    this.moved = true;
  }
  private pace(i: number): number {
    const c = this.cover[i];
    return c === Cover.Road ? PACE.road : c === Cover.Track ? PACE.track : this.grows(i) ? PACE.crop : PACE.bare;
  }
  private wayCost(i: number): number {
    if (this.ground.wet[i] && this.cover[i] !== Cover.Road) return WAY.water;
    if (this.built[i]) return WAY.built;
    const c = this.cover[i];
    if (c === Cover.Road) return WAY.road;
    if (c === Cover.Track) return WAY.track;
    if (c !== Cover.Open) return WAY.trees;
    if (this.fenced[i]) return WAY.fence;
    return this.grows(i) ? WAY.crop : WAY.bare;
  }
  /** The tiles from `from` (left out) to `to`, the cheapest way over its own land: tracks and bare ground, growing crops
   *  only when the way round is far. Once each jump between fields (A*). */
  private way(from: number, to: number): number[] {
    this.searches++;
    const { best, prev, heap } = scratch;
    best.fill(Infinity);
    const tx = to % FARM_W,
      ty = Math.floor(to / FARM_W);
    const guess = (i: number): number => (Math.abs((i % FARM_W) - tx) + Math.abs(Math.floor(i / FARM_W) - ty)) * WAY.road;
    best[from] = 0;
    heap.clear();
    heap.push(from, guess(from));
    for (let i = heap.pop(); i >= 0 && i !== to; i = heap.pop()) {
      const x = i % FARM_W;
      for (let k = 0; k < 4; k++) {
        if ((k === 0 && x === 0) || (k === 1 && x === FARM_W - 1)) continue;
        const j = i + NEXT[k];
        if (j < 0 || j >= FARM_N || (!this.has[j] && j !== to)) continue;
        const v = best[i] + (j === to ? 0.7 : this.wayCost(j));
        if (v >= best[j]) continue;
        best[j] = v;
        prev[j] = i;
        heap.push(j, v + guess(j));
      }
    }
    if (best[to] === Infinity) return [to];
    const out: number[] = [];
    for (let i = to; i !== from; i = prev[i]) out.push(i);
    return out.reverse();
  }
  /** What a tile's crop would bring in now, tonnes. */
  yieldOf(i: number): number {
    const t = this.t,
      c = CROPS[t.crop[i] - 1];
    if (!c) return 0;
    const ripe = t.grown[i] >= 1 ? 1 : clamp((t.grown[i] - 0.5) * 2) ** 1.4;
    const fed = t.fed[i] / Math.max(0.2, t.grown[i]);
    return c.best * FARM_HA * ripe * t.health[i] * (0.3 + 0.7 * clamp(fed)) * (1 - 0.5 * Math.abs(this.ground.sand[i] - c.ground));
  }
  private finish(tr: FarmTractor): void {
    const i = tr.tile,
      f = this.fieldAt(i);
    tr.tile = -1;
    if (tr.job === 'home' || tr.job === 'haul') tr.load = 0;
    if (!f || (tr.job !== 'sow' && tr.job !== 'cut')) return;
    this.work(tr, f, i);
    // (what it pulls is two rows wide)
    for (const j of [i + FARM_W, i - FARM_W]) if (j >= 0 && j < FARM_N && this.t.field[j] === f.id && this.wants(f, j) === tr.job) return this.work(tr, f, j);
  }
  /** Tile i of field f sown or cut, whichever the tractor is at. */
  private work(tr: FarmTractor, f: FarmField, i: number): void {
    const { s, t } = this;
    if (this.wants(f, i) !== tr.job) return;
    const k = this.todo.indexOf(i);
    if (k >= 0) this.todo.splice(k, 1);
    this.changed.add(i);
    if (tr.job === 'sow') {
      const id = f.plan[f.at] as CropId;
      s.money -= CROP[id].cost * FARM_HA;
      t.food[i] = Math.min(FOOD_MAX, t.food[i] + 45);
      t.crop[i] = CROP_INDEX[id] + 1;
      t.grown[i] = t.fed[i] = t.dead[i] = t.worn[i] = t.stubble[i] = 0;
      t.health[i] = 1;
      return;
    }
    tr.load++;
    tr.on = f.id;
    const c = t.crop[i] - 1,
      tonnes = this.yieldOf(i);
    t.food[i] = Math.min(FOOD_MAX, t.food[i] + CROPS[c].leaves * Math.min(1, t.grown[i]));
    t.stubble[i] = t.crop[i];
    t.crop[i] = t.dead[i] = t.worn[i] = 0;
    f.got += tonnes;
    f.cutTiles++;
    const kept = s.auto[c] ? 0 : Math.min(Math.max(0, this.room() - this.stored()), tonnes);
    s.stock[c] += kept;
    if (tonnes > kept) this.sold(c, tonnes - kept);
  }
}

const dist = (a: readonly number[], b: readonly number[]): number => Math.abs(a[0] - b[0]) + Math.abs(a[1] - b[1]);
const NEXT = [-1, 1, -FARM_W, FARM_W];
/** A binary heap of tiles by cost. */
class Heap {
  private readonly at: number[] = [];
  private readonly cost: number[] = [];
  clear(): void {
    this.at.length = this.cost.length = 0;
  }
  push(i: number, v: number): void {
    const { at, cost } = this;
    let k = at.length;
    while (k > 0) {
      const up = (k - 1) >> 1;
      if (cost[up] <= v) break;
      at[k] = at[up];
      cost[k] = cost[up];
      k = up;
    }
    at[k] = i;
    cost[k] = v;
  }
  /** The cheapest, or -1. */
  pop(): number {
    const { at, cost } = this;
    if (!at.length) return -1;
    const top = at[0],
      i = at.pop()!,
      v = cost.pop()!,
      n = at.length;
    if (n) {
      let k = 0;
      for (;;) {
        let c = 2 * k + 1;
        if (c >= n) break;
        if (c + 1 < n && cost[c + 1] < cost[c]) c++;
        if (cost[c] >= v) break;
        at[k] = at[c];
        cost[k] = cost[c];
        k = c;
      }
      at[k] = i;
      cost[k] = v;
    }
    return top;
  }
}
/** (shared by all farms: they are stepped one after another) */
const scratch = { best: new Float64Array(FARM_N), prev: new Int32Array(FARM_N), heap: new Heap() };
