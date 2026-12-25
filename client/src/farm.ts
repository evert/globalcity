// My farm as this page knows it: the server's state of it on the shared rules (shared/src/farm.ts), to say what can be
// done where and what it costs. The server plays it; nothing here moves it on.
import {
  CHUNK,
  Cover,
  FARM_COST,
  FARM_LOTS,
  FARM_N,
  FARM_W,
  Farm,
  FarmTiles,
  LOTS_X,
  LOT_H,
  LOT_LAND_MIN,
  LOT_W,
  farmCover,
  farmGround,
  farmLotOf,
  from64,
  isFarmPlaced,
  isFarmTool,
  lotTiles,
  WORLD_H,
  WORLD_W,
  type FarmDay,
  type FarmField,
  type FarmOffer,
  type MyFarm,
  type ToolId,
} from '@globalcity/shared';
import type { TileMap } from './map.ts';

/** a field as it stands today, on average: tiles sown, share grown, health, water and food (shares) */
export interface FieldToday {
  sown: number;
  growth: number;
  health: number;
  water: number;
  food: number;
}

export class FarmModel {
  farm: Farm;
  readonly cx: number;
  readonly cy: number;
  readonly offers: FarmOffer[];
  readonly today = new Map<number, FieldToday>();
  /** the open view's value on each tile of the plot, 0-255 */
  view: Uint8Array | null = null;
  private seen = -1;

  constructor(
    msg: MyFarm,
    private readonly map: TileMap,
    was: FarmModel | null = null,
  ) {
    this.cx = msg.cx;
    this.cy = msg.cy;
    this.offers = msg.offers;
    const t = new FarmTiles(),
      field = from64(msg.field);
    lotTiles(msg.s.lots).forEach((i, k) => (t.field[i] = field[k]));
    // (its land: as the map has it, water and all; read again when more of the map is in)
    const ground = was?.cx === msg.cx && was.cy === msg.cy && was.whole ? was.farm.ground : this.ground();
    this.farm = new Farm(msg.s, t, ground, msg.place, new Uint8Array(FARM_N));
    if (was?.cx === msg.cx && was.cy === msg.cy) {
      for (const [k, v] of was.today) this.today.set(k, v);
      this.view = was.view;
    }
  }
  /** all of the plot's surroundings were in when its ground was read */
  whole = false;
  private ground(): Farm['ground'] {
    this.whole = true;
    const { map } = this;
    return farmGround(
      {
        W: WORLD_W,
        H: WORLD_H,
        get: (x, y) => {
          const v = map.get(x, y);
          if (v === undefined) this.whole = false;
          return v ?? 0;
        },
      },
      this.cx * CHUNK,
      this.cy * CHUNK,
    );
  }
  /** More of the map came in: read the land again. True: all of it is there now. */
  landIn(): boolean {
    const { s, t, place, cover } = this.farm;
    this.farm = new Farm(s, t, this.ground(), place, cover);
    return this.whole;
  }
  get x0(): number {
    return this.cx * CHUNK;
  }
  get y0(): number {
    return this.cy * CHUNK;
  }
  /** The middle of its land. */
  centre(): { x: number; y: number } {
    const home = this.farm.s.buildings.find((b) => b.kind === 'home');
    return home && this.farm.s.lots.length < 4
      ? this.lotCentre(farmLotOf(home.y * FARM_W + home.x))
      : { x: this.x0 + (home?.x ?? 32) + 2, y: this.y0 + (home?.y ?? 32) + 2 };
  }
  lotCentre(l: number): { x: number; y: number } {
    return { x: this.x0 + ((l % LOTS_X) + 0.5) * LOT_W, y: this.y0 + (Math.floor(l / LOTS_X) + 0.5) * LOT_H };
  }
  day(d: FarmDay): void {
    const { s } = this.farm;
    Object.assign(s, {
      day: d.day,
      money: d.money,
      temp: d.temp,
      week: d.week,
      rain: d.rain,
      snow: d.snow,
      stock: d.stock,
      market: d.market,
      level: d.level,
      sold: d.sold,
    });
    d.herds.forEach(([fed, market, at], k) => Object.assign(s.herds[k], { fed, market, at }));
    this.today.clear();
    for (const [id, sown, growth, health, water, food] of d.fields) this.today.set(id, { sown, growth, health, water, food });
    this.view = null;
    if (d.view) {
      const v = from64(d.view),
        out = new Uint8Array(FARM_N);
      lotTiles(s.lots).forEach((i, k) => (out[i] = v[k]));
      this.view = out;
    }
  }

  /** Is (x, y) on its plot? */
  has(x: number, y: number): boolean {
    return x >= this.x0 && y >= this.y0 && x < this.x0 + CHUNK && y < this.y0 + CHUNK;
  }
  index(x: number, y: number): number {
    return (y - this.y0) * FARM_W + (x - this.x0);
  }
  /** Read what the map has on its land (kept till the map changes). */
  private look(): void {
    if (this.seen === this.map.revision) return;
    this.seen = this.map.revision;
    const { cover } = this.farm;
    for (let i = 0; i < FARM_N; i++) cover[i] = farmCover(this.map.get(this.x0 + (i % FARM_W), this.y0 + Math.floor(i / FARM_W)) ?? 0);
  }
  fieldAt(x: number, y: number): FarmField | undefined {
    return this.has(x, y) ? this.farm.fieldAt(this.index(x, y)) : undefined;
  }
  /** What a box from tile a to tile b would add to a field (or pasture), and its price; `into`: the field it starts on. */
  box(a: { x: number; y: number }, b: { x: number; y: number }, pasture = false): { tiles: number; cost: number; into?: FarmField } {
    this.look();
    const { tiles, cost } = this.farm.boxed(a.x - this.x0, a.y - this.y0, b.x - this.x0, b.y - this.y0, pasture),
      on = this.fieldAt(a.x, a.y);
    return { tiles: tiles.length, cost, into: on && !!on.pasture === pasture ? on : undefined };
  }
  /** May road, track or the bulldozer go on (x, y)? */
  open(x: number, y: number): boolean {
    if (!this.has(x, y)) return false;
    const i = this.index(x, y);
    return this.farm.owns(i) && !this.farm.built[i] && !this.farm.t.field[i];
  }
  lotAt(x: number, y: number): number | null {
    return this.has(x, y) ? farmLotOf(this.index(x, y)) : null;
  }
  /** How many lots it could have in all: its own, and every one with land enough. */
  get lotsMax(): number {
    let n = 0;
    for (let l = 0; l < FARM_LOTS; l++) if (this.farm.s.lots.includes(l) || this.farm.lotLand(l) > LOT_LAND_MIN) n++;
    return n;
  }
  /** The lot at (x, y), if the farm can buy it. */
  lotForSale(x: number, y: number): number | null {
    const l = this.lotAt(Math.floor(x), Math.floor(y));
    return l !== null && this.farm.canBuyLot(l) ? l : null;
  }
  /** What `tool` costs on `tiles`, as the server charges it: trees are cleared first. */
  price(tool: ToolId, tiles: readonly { x: number; y: number }[]): number {
    const { farm } = this;
    if (!tiles.length) return 0;
    if (tool === 'unfield') return 0;
    if (isFarmPlaced(tool)) return farmToolCost(tool);
    this.look();
    return tiles.reduce((n, t) => n + farmToolCost(tool) + (this.has(t.x, t.y) && farm.cover[this.index(t.x, t.y)] === Cover.Trees ? FARM_COST.clear : 0), 0);
  }
  /** Can `tool` be used with its top left tile on (x, y)? null: not a farm's own tool. */
  can(tool: ToolId, x: number, y: number): boolean | null {
    const { farm } = this;
    if (!isFarmTool(tool)) return null;
    if (!this.has(x, y)) return false;
    this.look();
    const i = this.index(x, y);
    if (tool === 'field' || tool === 'pasture')
      return farm.free(i) && !farm.t.field[i] && farm.s.money >= farmToolCost(tool) + (farm.cover[i] === Cover.Trees ? FARM_COST.clear : 0);
    if (tool === 'unfield') return farm.t.field[i] > 0;
    return farm.canPlace(tool, x - this.x0, y - this.y0) && farm.s.money >= FARM_COST[tool];
  }
}
/** What `tool` costs a farm on open ground. */
export const farmToolCost = (tool: ToolId): number => (tool === 'track' || tool === 'road' || tool === 'pasture' || isFarmPlaced(tool) ? FARM_COST[tool] : 0);
