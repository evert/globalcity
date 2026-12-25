// The farms (docs/farms.md): each on a plot of the Earth of its own, played by the rules in shared/src/farm.ts, a day with
// each step of the game, whether the farmer is there or not. What grows is on the map as tiles (shared farmtiles.ts);
// the rest is kept beside the Earth's save (farms.json). A farm isn't a city: its plot is reserved in players.farms, not
// claimed, so nothing of the cities' simulation knows of it. Bounded: one farm a player, OFFERS_MAX offers for each.
import fs from 'node:fs';
import zlib from 'node:zlib';
import {
  ABANDON_FREE_DAYS,
  ANIMALS,
  BULLBIT,
  CHUNK,
  CROPS,
  CROP_INDEX,
  DIRT,
  FARM_BUILDINGS,
  FARM_COST,
  FARM_FIELDS_MAX,
  FARM_N,
  FARM_PLAN_MAX,
  FARM_START_MONEY,
  FARM_TRACTORS_MAX,
  FARM_W,
  FARM_YEAR,
  FARM_MONTH,
  Cover,
  Farm,
  FarmTiles,
  MAX_CHUNKS_PER_PLAYER,
  PUMP_SHORE,
  applyBuildRules,
  bytes64,
  chunkKey,
  chunkOf,
  claimCost,
  colorForId,
  copy,
  dryAround,
  farmCover,
  farmFails,
  farmGround,
  farmPlace,
  farmStart,
  farmThingName,
  goodFarmClimate,
  isFarmThing,
  isFieldTile,
  isRoad,
  isTrack,
  isTree,
  lotTiles,
  newFarm,
  paintField,
  parseChunkKey,
  putFarmBuilding,
  springIn,
  takeFarmBuilding,
  type BuildPlayer,
  type BuildResult,
  type ClaimInfo,
  type FarmDay,
  type FarmOffer,
  type FarmOp,
  type FarmShow,
  type FarmState,
  type FarmView,
  type MyFarm,
  type ToolId,
} from '@globalcity/shared';
import { config } from './config.ts';
import { KOPPEN } from './koppen.ts';
import { atomicWrite } from './persist.ts';
import { spend, type PlayerRecord, type Players } from './players.ts';
import { settings } from './settings.ts';
import type { SimToast } from './sim.ts';
import { log, randInt, warn } from './util.ts';
import type { World } from './world.ts';

/** cities' offers a farm holds at once */
const OFFERS_MAX = 8;
/** the most a city can offer */
export const OFFER_TOP = 1e9;
/** farms' days are saved this often; what a farmer does, sooner */
const SAVE_DAYS_MS = 60_000,
  SAVE_SOON_MS = 5000;

interface FarmRec {
  /** the farmer: a player's id */
  id: string;
  cx: number;
  cy: number;
  farm: Farm;
  offers: { from: string; price: number }[];
  /** what others were last told of its looks, and that as JSON */
  show: FarmShow;
  shown: string;
}
interface SavedFarm {
  id: string;
  cx: number;
  cy: number;
  s: FarmState;
  /** its lots' tiles (tileBytes), deflated, base64 */
  tiles: string;
  offers: { from: string; price: number }[];
}

type Answer = { ok: true } | { ok: false; msg: string };
const no = (msg: string): Answer => ({ ok: false, msg });
const dollars = (n: number): string => `$${Math.round(n).toLocaleString('en-US')}`;
const cityOf = (p: PlayerRecord): string => p.cityName || p.name;

/** cows drawn on a pasture at most (one for ten) */
const COWS_SHOWN = 40;
/** plots looked at for a random one (findRandom) */
const FIND_TRIES = 300;
const ALL_TILES: readonly number[] = Array.from({ length: FARM_N }, (_, i) => i);

export interface FarmHooks {
  toast: (t: SimToast) => void;
  /** a plot became a farm's, or stopped being one */
  claimed: (c: ClaimInfo) => void;
  unclaimed: (cx: number, cy: number) => void;
  /** a city bought plot (cx, cy) */
  bought: (p: PlayerRecord, cx: number, cy: number) => void;
  /** more than a day changed for farmer `id` */
  mine: (id: string) => void;
  /** a day went by for farmer `id` */
  day: (id: string) => void;
  /** these farms look different */
  show: (list: FarmShow[]) => void;
  /** city `id`'s offers changed */
  offers: (id: string) => void;
}

export class Farms {
  readonly farms = new Map<string, FarmRec>();
  /** what former farmers begin their next farm with */
  private readonly purses = new Map<string, number>();
  hooks: FarmHooks = { toast() {}, claimed() {}, unclaimed() {}, bought() {}, mine() {}, day() {}, show() {}, offers() {} };
  private dirty = false;
  private soon = false;
  private savedAt = Date.now();
  private classes: Uint8Array | null = null;

  constructor(
    private readonly file: string,
    private readonly world: World,
    private readonly players: Players,
    private readonly rand: () => number = Math.random,
  ) {
    players.farms.clear();
    try {
      if (fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as { farms: SavedFarm[]; purses?: [string, number][] };
        for (const r of f.farms) this.load(r);
        for (const [id, money] of f.purses ?? []) this.purses.set(id, money);
        log(`${this.farms.size} farm(s)`);
      }
    } catch (e) {
      // (the server stops: going on, the next save would write over the farms)
      throw new Error(`Could not load ${file}: ${(e as Error).message}`, { cause: e });
    }
  }

  // ---- the save ----
  private load(r: SavedFarm): void {
    const t = new FarmTiles();
    readTiles(t, lotTiles(r.s.lots), zlib.inflateRawSync(Buffer.from(r.tiles, 'base64')));
    const old = r.s.level === undefined,
      rec = this.make(r.id, r.cx, r.cy, r.s, t);
    rec.offers = r.offers;
    // (the map was saved at another moment)
    for (const b of r.s.buildings) {
      const x = r.cx * CHUNK + b.x,
        y = r.cy * CHUNK + b.y;
      if (this.world.buildings.at(x, y)?.kind !== FARM_BUILDINGS[b.kind].custom) putFarmBuilding(this.world, b.kind, x, y);
    }
    this.readCover(rec);
    if (old) rec.farm.reckon();
    for (let i = 0; i < FARM_N; i++) this.paint(rec, i);
  }
  private make(id: string, cx: number, cy: number, s: FarmState, t: FarmTiles): FarmRec {
    const farm = new Farm(s, t, farmGround(this.world, cx * CHUNK, cy * CHUNK), this.placeOf(cx, cy), new Uint8Array(FARM_N));
    const rec: FarmRec = { id, cx, cy, farm, offers: [], shown: '', show: { cx, cy, snow: false, rain: 0, tractors: [] } };
    this.farms.set(id, rec);
    this.players.farms.set(chunkKey(cx, cy), id);
    this.players.claimsVersion++;
    rec.show = this.showOf(rec);
    rec.shown = JSON.stringify(rec.show);
    return rec;
  }
  private save(): void {
    const farms = [...this.farms.values()].map((r): SavedFarm => ({
      id: r.id,
      cx: r.cx,
      cy: r.cy,
      s: r.farm.s,
      tiles: zlib.deflateRawSync(tileBytes(r.farm.t, lotTiles(r.farm.s.lots)), { level: 1 }).toString('base64'),
      offers: r.offers,
    }));
    atomicWrite(this.file, JSON.stringify({ farms, purses: [...this.purses] }));
    this.dirty = this.soon = false;
    this.savedAt = Date.now();
  }
  flush(): void {
    if (this.dirty) this.save();
  }
  reset(): void {
    this.farms.clear();
    this.purses.clear();
    this.players.farms.clear();
    this.dirty = this.soon = false;
    fs.rmSync(this.file, { force: true });
  }
  private touch(): void {
    this.dirty = this.soon = true;
  }

  // ---- the plots ----
  at(cx: number, cy: number): FarmRec | undefined {
    const id = this.players.farms.get(chunkKey(cx, cy));
    return id === undefined ? undefined : this.farms.get(id);
  }
  /** The climate of a plot. */
  private placeOf(cx: number, cy: number) {
    this.classes ??= new Uint8Array(zlib.inflateRawSync(Buffer.from(KOPPEN, 'base64')));
    const { CX, CY } = this.world,
      W = 256,
      x = Math.floor((cx * W) / CX),
      y = Math.floor((cy * 128) / CY);
    return farmPlace(this.classes[y * W + x], 90 - ((cy + 0.5) / CY) * 180, ((cx + 0.5) / CX) * 360 - 180, dryAround(this.classes, x, y, W));
  }
  /** Plots with a climate good for crops, by half of the world; as the climate never changes, worked out once. */
  private goodPlots: Record<'north' | 'south', { cx: number; cy: number }[]> | null = null;
  /** A random free plot that is good farmland: its climate, and flat open ground. In the half of the world where sowing
   *  time is now or comes first, if there is one there. Null when there is none. */
  findRandom(): { cx: number; cy: number } | null {
    const { CX, CY } = this.world;
    if (!this.goodPlots) {
      this.goodPlots = { north: [], south: [] };
      for (let cy = 0; cy < CY; cy++)
        for (let cx = 0; cx < CX; cx++) {
          if (!this.world.hasEnoughLand(cx, cy, FARM_N * 0.8)) continue;
          const place = this.placeOf(cx, cy);
          if (goodFarmClimate(place)) this.goodPlots[place.south ? 'south' : 'north'].push({ cx, cy });
        }
    }
    // (sown from March on, from September in the south; by May a new farmer is late for some crops)
    const day = this.today(),
      north = springIn(day % FARM_YEAR) <= springIn((day + FARM_YEAR / 2) % FARM_YEAR);
    for (const plots of north ? [this.goodPlots.north, this.goodPlots.south] : [this.goodPlots.south, this.goodPlots.north])
      for (let k = 0; k < FIND_TRIES && plots.length; k++) {
        const at = plots[Math.floor(this.rand() * plots.length)];
        if (this.goodGround(at.cx, at.cy)) return at;
      }
    return null;
  }
  /** Free, mostly open, and so is the lot a farm begins on in its middle. */
  private goodGround(cx: number, cy: number): boolean {
    const { players } = this;
    if (!players.isClaimable(cx, cy)) return false;
    // (what is on it first: that turns most plots down, and the ground takes far longer to work out)
    const cover = this.coverOf(cx, cy),
      open = (tiles: readonly number[]): number => tiles.reduce((n, i) => n + (cover[i] === Cover.Open ? 1 : 0), 0) / tiles.length;
    if (open(ALL_TILES) < 0.7 || players.zoneCentres(cx, cy) > 0) return false;
    const start = farmStart(farmGround(this.world, cx * CHUNK, cy * CHUNK), cover, CHUNK / 2, CHUNK / 2);
    return !!start && open(lotTiles([start.lot])) >= 0.9;
  }
  /** What is on each tile of a plot. */
  private coverOf(cx: number, cy: number): Uint8Array {
    const cover = new Uint8Array(FARM_N);
    for (let i = 0; i < FARM_N; i++) cover[i] = farmCover(this.world.get(cx * CHUNK + (i % FARM_W), cy * CHUNK + Math.floor(i / FARM_W)));
    return cover;
  }
  private claimInfo(r: FarmRec): ClaimInfo {
    const p = this.players.players.get(r.id);
    return {
      cx: r.cx,
      cy: r.cy,
      ownerId: `farm:${r.id}`,
      ownerName: p?.name ?? '',
      cityName: '',
      color: p?.color ?? colorForId(r.id),
      pop: 0,
      idleDays: 0,
      farm: true,
    };
  }
  claims(): ClaimInfo[] {
    return [...this.farms.values()].map((r) => this.claimInfo(r));
  }
  /** Dev only: `money` for farmer `id`, all opened up to stage `level`, and their last `days` over again. */
  dev(id: string, money: number, days: number, level = 0): boolean {
    const r = this.farms.get(id);
    if (!r) return false;
    r.farm.s.money += money;
    r.farm.s.opened += money;
    r.farm.s.level = Math.max(r.farm.s.level, Math.min(level, r.farm.stages.length - 1));
    const today = r.farm.s.day;
    this.readCover(r);
    for (let d = today - days + 1; d <= today; d++) r.farm.step(d);
    this.paintChanged(r);
    this.touch();
    this.hooks.mine(id);
    return true;
  }
  /** Farmer `id`'s name changed. */
  renamed(id: string): void {
    const r = this.farms.get(id);
    if (!r) return;
    this.hooks.claimed(this.claimInfo(r));
    this.hooks.mine(id); // (it says the name too: never an older one last)
  }
  private today(): number {
    const { year, month, step } = this.players.time;
    return year * FARM_YEAR + month * FARM_MONTH + (step ?? 0);
  }

  // ---- the days ----
  /** A step of the game went by. */
  tick(now = Date.now()): void {
    const today = this.today(),
      shows: FarmShow[] = [];
    const show = (r: FarmRec, v: FarmShow): void => {
      const json = JSON.stringify(v);
      if (json === r.shown) return;
      r.show = v;
      r.shown = json;
      shows.push(v);
    };
    for (const r of this.farms.values()) {
      const p = this.players.players.get(r.id);
      if (!p || (settings.releaseIdleCities && this.players.idleDays(p, now) >= ABANDON_FREE_DAYS)) {
        this.end(r);
        if (p) this.hooks.toast({ playerId: p.id, kind: 'info', msg: copy.farm.told.released });
        continue;
      }
      const { s } = r.farm;
      // (like a city: nothing happens while its farmer is away, and it goes on from the day it was)
      if (now - p.lastSeen >= config.cityFreezeMs) {
        if (today - s.day === (s.behind ?? 0)) continue;
        s.behind = today - s.day;
        show(r, this.stillOf(r));
        this.dirty = true;
        continue;
      }
      const day = today - (s.behind ?? 0);
      if (s.day === day) continue;
      try {
        this.readCover(r);
        r.farm.step(day);
        this.paintChanged(r);
      } catch (e) {
        warn(`${p.name}'s farm:`, e);
        continue;
      }
      show(r, this.showOf(r));
      this.hooks.day(r.id);
      if (r.farm.opened.length) {
        this.hooks.toast({ playerId: r.id, kind: 'success', big: true, msg: copy.farm.told.opened(r.farm.opened.map(farmThingName)) });
        this.hooks.mine(r.id);
      }
      if (day % FARM_YEAR === (r.farm.place.south ? FARM_YEAR / 2 : 0) || s.news[0]?.day === day) this.hooks.mine(r.id);
      this.dirty = true;
    }
    if (shows.length) this.hooks.show(shows);
    // (the purses of players since forgotten)
    if (today % FARM_YEAR === 0) for (const id of this.purses.keys()) if (!this.players.players.has(id)) this.purses.delete(id);
    if (this.dirty && now - this.savedAt >= (this.soon ? SAVE_SOON_MS : SAVE_DAYS_MS)) this.save();
  }
  private readCover(r: FarmRec): void {
    const { cover, land } = r.farm,
      x0 = r.cx * CHUNK,
      y0 = r.cy * CHUNK;
    for (const i of land) cover[i] = farmCover(this.world.get(x0 + (i % FARM_W), y0 + Math.floor(i / FARM_W)));
  }
  private paint(r: FarmRec, i: number): void {
    paintField(this.world, r.farm.t, i, r.farm.ground.holds[i], r.cx * CHUNK + (i % FARM_W), r.cy * CHUNK + Math.floor(i / FARM_W), r.farm.fenced[i] === 1);
  }
  private paintChanged(r: FarmRec): void {
    const { changed } = r.farm;
    for (const i of changed) this.paint(r, i);
    changed.clear();
  }
  private showOf(r: FarmRec): FarmShow {
    const { s, hailed } = r.farm,
      x0 = r.cx * CHUNK,
      y0 = r.cy * CHUNK,
      [cows] = s.herds,
      meadow = cows.n ? r.farm.pastures.get(cows.at) : undefined;
    return {
      cx: r.cx,
      cy: r.cy,
      snow: s.snow > 3,
      // (in three strengths: the message only goes when something shows differently)
      rain: s.temp > 0.5 ? (s.rain > 12 ? 3 : s.rain > 4 ? 2 : s.rain > 0 ? 1 : 0) : 0,
      ...(hailed ? { hail: hailed } : {}),
      tractors: s.tractors.map((t) => ({
        job: t.job,
        trail: t.trail.map(([x, y, at]) => [Math.round((x0 + x) * 100) / 100, Math.round((y0 + y) * 100) / 100, Math.round(at * 100) / 100]),
      })),
      ...(meadow?.length
        ? { cows: [x0 + (meadow[0] % FARM_W), y0 + Math.floor(meadow[0] / FARM_W), Math.min(COWS_SHOWN, Math.ceil(cows.n / 10)), meadow.length] }
        : {}),
    };
  }
  /** The same while it stands still: dry, its tractors where they stopped. */
  private stillOf(r: FarmRec): FarmShow {
    const v = this.showOf(r);
    delete v.hail;
    return { ...v, rain: 0, tractors: v.tractors.map((t) => ({ ...t, trail: t.trail.slice(-1) })) };
  }
  shows(has: (cx: number, cy: number) => boolean): FarmShow[] {
    return [...this.farms.values()].filter((r) => has(r.cx, r.cy)).map((r) => r.show);
  }

  // ---- what a farmer is told ----
  mine(id: string): MyFarm | null {
    const r = this.farms.get(id);
    if (!r) return null;
    const { s, t, place } = r.farm;
    return {
      cx: r.cx,
      cy: r.cy,
      place,
      s: { ...s, seed: 0 },
      field: bytes64(Uint8Array.from(lotTiles(s.lots), (i) => t.field[i])),
      offers: r.offers.flatMap((o): FarmOffer[] => {
        const p = this.players.players.get(o.from);
        return p ? [{ from: o.from, city: cityOf(p), price: o.price }] : [];
      }),
    };
  }
  day(id: string, view: FarmView = 'farm'): FarmDay | null {
    const r = this.farms.get(id);
    if (!r) return null;
    if (!r.farm.opens(view)) view = 'farm';
    const { s, t, ground, land } = r.farm;
    const sums = new Map(s.fields.map((f) => [f.id, [0, 0, 0, 0, 0, 0]]));
    for (const i of land) {
      const m = t.field[i] && sums.get(t.field[i]);
      if (!m) continue;
      m[0]++;
      m[4] += t.water[i] / ground.holds[i];
      m[5] += t.food[i] / 220;
      if (r.farm.fenced[i]) m[2] += t.grown[i];
      if (!t.crop[i]) continue;
      m[1]++;
      m[2] += t.grown[i];
      m[3] += t.health[i];
    }
    const r2 = (v: number): number => Math.round(v * 100) / 100;
    const out: FarmDay = {
      day: s.day,
      money: Math.round(s.money),
      temp: r2(s.temp),
      week: r2(s.week),
      rain: r2(s.rain),
      snow: r2(s.snow),
      level: s.level,
      sold: Math.round(s.sold),
      stock: s.stock.map(r2),
      market: s.market.map((v) => Math.round(v * 1e4) / 1e4),
      herds: s.herds.map((h) => [r2(h.fed), Math.round(h.market * 1e4) / 1e4, h.at]),
      fields: [...sums].map(([f, m]) => [f, m[1], r2(m[2] / (m[1] || m[0] || 1)), r2(m[3] / (m[1] || 1)), r2(m[4] / (m[0] || 1)), r2(m[5] / (m[0] || 1))]),
    };
    if (view === 'water' || view === 'food' || view === 'pests') {
      const at = (i: number): number =>
        view === 'water'
          ? t.water[i] / ground.holds[i]
          : view === 'food'
            ? t.food[i] / 220
            : t.crop[i]
              ? t.pests[t.crop[i] - 1][i]
              : Math.max(...t.pests.map((p) => p[i]));
      out.view = bytes64(Uint8Array.from(lotTiles(s.lots), (i) => Math.max(0, Math.min(255, Math.round(at(i) * 255)))));
    }
    return out;
  }
  /** City `id`'s offers. */
  offersOf(id: string): { cx: number; cy: number; price: number }[] {
    return [...this.farms.values()].flatMap((r) => r.offers.filter((o) => o.from === id).map((o) => ({ cx: r.cx, cy: r.cy, price: o.price })));
  }

  // ---- what players do ----
  /** Player p asks for `op` (all but 'view', which is the page's own: net.ts). */
  act(p: PlayerRecord, op: FarmOp): Answer {
    if (op.op === 'found') return this.found(p, op.x, op.y);
    if (op.op === 'offer') return this.offer(p, op.cx, op.cy, op.price);
    if (op.op === 'withdraw') return this.withdraw(p, op.cx, op.cy);
    const r = this.farms.get(p.id);
    if (!r) return no(copy.farm.cant.noFarm);
    if (op.op === 'answer') return this.answer(p, r, op.from, op.price, op.yes);
    if (op.op === 'leave') {
      this.end(r);
      return { ok: true };
    }
    this.readCover(r);
    const a = this.work(r, op);
    if (!a.ok) return a;
    this.paintChanged(r);
    this.touch();
    this.hooks.mine(p.id);
    return a;
  }

  private work(r: FarmRec, op: Exclude<FarmOp, { op: 'found' | 'offer' | 'withdraw' | 'answer' | 'leave' }>): Answer {
    const { farm } = r,
      { s, t } = farm,
      C = copy.farm.cant,
      ok: Answer = { ok: true },
      locked = no(C.locked),
      x0 = r.cx * CHUNK,
      y0 = r.cy * CHUNK;
    switch (op.op) {
      case 'field': {
        if (op.pasture && !farm.opens('pasture')) return locked;
        const into = op.into === undefined ? undefined : s.fields.find((f) => f.id === op.into);
        if (op.into !== undefined && (!into || !!into.pasture !== !!op.pasture)) return no(C.notHere);
        if (!into && s.fields.length >= FARM_FIELDS_MAX) return no(C.full);
        const { tiles, cost } = farm.boxed(op.x0 - x0, op.y0 - y0, op.x1 - x0, op.y1 - y0, op.pasture);
        if (!tiles.length) return no(C.notHere);
        return farm.layOut(tiles, cost, into, op.pasture) ? ok : no(C.money);
      }
      case 'unfield': {
        const [xa, xb] = [Math.min(op.x0, op.x1) - x0, Math.max(op.x0, op.x1) - x0],
          [ya, yb] = [Math.min(op.y0, op.y1) - y0, Math.max(op.y0, op.y1) - y0];
        const tiles = farm.land.filter((i) => {
          const x = i % FARM_W,
            y = Math.floor(i / FARM_W);
          return t.field[i] && x >= xa && x <= xb && y >= ya && y <= yb;
        });
        if (!tiles.length) return no(C.notHere);
        farm.takeOut(tiles);
        return ok;
      }
      case 'plan': {
        const f = s.fields.find((q) => q.id === op.id);
        if (!f || f.pasture || !op.plan.length || op.plan.length > FARM_PLAN_MAX) return no(C.notHere);
        // (what its plan has already it may keep)
        if (op.plan.some((c) => c !== 'rest' && !farm.opens(c) && !f.plan.includes(c))) return locked;
        farm.setPlan(f, op.plan);
        f.at = Math.max(0, Math.min(op.plan.length - 1, op.at));
        return ok;
      }
      case 'cut': {
        const f = s.fields.find((q) => q.id === op.id);
        if (!f) return no(C.notHere);
        f.cut = true;
        return ok;
      }
      case 'lot':
        if (!farm.canBuyLot(op.lot)) return no(C.lot);
        return farm.buyLot(op.lot) ? ok : no(C.money);
      case 'place': {
        const x = op.x - x0,
          y = op.y - y0;
        if (!farm.opens(op.kind)) return locked;
        if (!farm.canPlace(op.kind, x, y)) return no(C.notHere);
        if (!farm.build(op.kind, x, y)) return no(C.money);
        putFarmBuilding(this.world, op.kind, op.x, op.y);
        return ok;
      }
      case 'tractor':
        if (!farm.opens('tractor')) return locked;
        if (s.tractors.length >= FARM_TRACTORS_MAX) return no(C.full);
        return farm.buyTractor() ? ok : no(C.money);
      case 'herd': {
        const k = ANIMALS.findIndex((a) => a.id === op.animal);
        if (op.n < 0) farm.sellAnimals(k, -op.n);
        else if (s.herds[k].n + op.n > farm.stalls(k)) return no(C.full);
        else if (!farm.buyAnimals(k, op.n)) return no(C.money);
        return ok;
      }
      case 'sell':
        farm.sell(CROP_INDEX[op.crop], op.tonnes);
        return ok;
      case 'auto':
        s.auto[CROP_INDEX[op.crop]] = op.on;
        if (op.on) farm.sell(CROP_INDEX[op.crop]);
        return ok;
      default:
        return ok;
    }
  }

  /** Farmer p uses a map tool on their own land: roads, dirt track, the bulldozer. */
  build(p: PlayerRecord, tool: ToolId, x: number, y: number): BuildResult {
    const r = this.farms.get(p.id),
      c = chunkOf(x, y),
      bad = (msg: string): BuildResult => ({ ok: false, msg, kind: 'info' });
    if (!r || r.cx !== c.cx || r.cy !== c.cy) return bad(copy.farm.cant.notHere);
    const { farm } = r,
      { world } = this,
      i = (y - r.cy * CHUNK) * FARM_W + (x - r.cx * CHUNK),
      v = world.get(x, y);
    if (!farm.owns(i)) return bad(copy.farm.cant.notHere);
    if (isFarmThing(tool) && !farm.opens(tool)) return bad(copy.farm.cant.locked);
    const b = farm.buildingAt(i);
    if (b && tool === 'bulldozer') {
      if (!farm.raze(b)) return bad(copy.farm.cant.notHere);
      takeFarmBuilding(world, b.kind, r.cx * CHUNK + b.x, r.cy * CHUNK + b.y);
      this.touch();
      this.hooks.mine(p.id);
      return { ok: true, cost: 0 };
    }
    // (roads and tracks cost a farm its own prices; so do trees in the way)
    const cost = (tool === 'road' ? FARM_COST.road : tool === 'track' ? FARM_COST.track : 0) + (isTree(v) && !isRoad(v) && !isTrack(v) ? FARM_COST.clear : 0);
    if (farm.s.money < cost) return bad(copy.farm.cant.money);
    const result = applyBuildRules(world, farmer(c.cx, c.cy), tool, x, y, { farm: true, blocked: () => farm.built[i] === 1 || farm.t.field[i] > 0 }, randInt);
    if (!result.ok) return result;
    if (cost > 0) farm.pay(cost);
    this.touch();
    this.hooks.mine(p.id);
    return { ...result, cost };
  }

  private found(p: PlayerRecord, x: number, y: number): Answer {
    const C = copy.farm.cant,
      { world, players } = this;
    if (this.farms.has(p.id)) return no(C.already);
    const { cx, cy } = chunkOf(x, y);
    if (!world.validChunk(cx, cy)) return no(C.notHere);
    // (nor on what an abandoned city left standing: that waits for a mayor)
    if (players.claims.has(chunkKey(cx, cy)) || players.farms.has(chunkKey(cx, cy)) || players.zoneCentres(cx, cy) > 0) return no(C.taken);
    const x0 = cx * CHUNK,
      y0 = cy * CHUNK,
      ground = farmGround(world, x0, y0),
      cover = this.coverOf(cx, cy);
    const start = farmStart(ground, cover, x - x0, y - y0);
    if (!start) return no(C.noLand);
    const place = this.placeOf(cx, cy),
      fails = farmFails(
        place,
        lotTiles([start.lot]).some((i) => !ground.wet[i] && ground.shore[i] <= PUMP_SHORE),
      );
    if (fails) return no(C[fails]);
    const money = Math.max(FARM_START_MONEY, Math.round(this.purses.get(p.id) ?? 0));
    this.purses.delete(p.id);
    const { s, t } = newFarm(ground, place, start.lot, start.home, this.today(), Math.floor(this.rand() * 2 ** 31), money);
    // (the name every new player gets calls them a mayor: not one with a city, or who chose a name)
    const code = p.name.slice(-4);
    if (!p.chunks.length && /^[0-9A-F]{4}$/i.test(code) && p.name === copy.mayors.create.mayor(code)) players.rename(p, copy.farm.farmer(code));
    const r = this.make(p.id, cx, cy, s, t);
    putFarmBuilding(world, 'home', x0 + start.home.x, y0 + start.home.y);
    this.touch();
    log(`${p.name} started a farm on ${cx},${cy}`);
    this.hooks.claimed(this.claimInfo(r));
    this.hooks.mine(p.id);
    this.hooks.show([r.show]);
    return { ok: true };
  }

  /** Farm `r` is over: its buildings, fields and tracks go from the map; its roads stay. Its plot is free again (`quiet`:
   *  a city has it already). */
  private end(r: FarmRec, quiet = false): void {
    const x0 = r.cx * CHUNK,
      y0 = r.cy * CHUNK;
    for (const b of r.farm.s.buildings) takeFarmBuilding(this.world, b.kind, x0 + b.x, y0 + b.y);
    for (let i = 0; i < FARM_N; i++) {
      const x = x0 + (i % FARM_W),
        y = y0 + Math.floor(i / FARM_W),
        v = this.world.get(x, y);
      if (isFieldTile(v) || isTrack(v)) this.world.set(x, y, DIRT | BULLBIT);
    }
    this.farms.delete(r.id);
    this.players.farms.delete(chunkKey(r.cx, r.cy));
    this.players.claimsVersion++;
    this.touch();
    for (const o of r.offers) this.hooks.offers(o.from);
    if (!quiet) this.hooks.unclaimed(r.cx, r.cy);
    this.hooks.mine(r.id);
  }

  // ---- a city buys a farm ----
  /** Why city p can't have the farm on `r`'s plot for `price` now, or null. */
  private cantBuy(p: PlayerRecord, r: FarmRec, price: number): string | null {
    const C = copy.farm.cant;
    if (p.monument || !p.chunks.length || r.id === p.id) return C.notHere;
    if (p.chunks.length >= MAX_CHUNKS_PER_PLAYER) return copy.mayors.claim.yourCityAtMaximumPlots(MAX_CHUNKS_PER_PLAYER);
    const beside = p.chunks.some((k) => {
      const c = parseChunkKey(k);
      return Math.abs(c.cx - r.cx) + Math.abs(c.cy - r.cy) === 1;
    });
    if (!beside) return C.adjacent;
    const least = claimCost(p.chunks.length);
    if (!(price >= least) || price > OFFER_TOP) return C.least(dollars(least));
    return p.funds < price ? C.money : null;
  }
  private offer(p: PlayerRecord, cx: number, cy: number, price: number): Answer {
    const r = this.at(cx, cy);
    if (!r) return no(copy.farm.cant.gone);
    price = Math.round(price);
    const why = this.cantBuy(p, r, price);
    if (why) return no(why);
    const had = r.offers.find((o) => o.from === p.id);
    if (!had && r.offers.length >= OFFERS_MAX) return no(copy.farm.cant.full);
    if (had?.price === price) return { ok: true };
    r.offers = [...r.offers.filter((o) => o !== had), { from: p.id, price }];
    this.touch();
    // (a new price for the same farm isn't news again: it shows in the farm's panel)
    if (!had) this.hooks.toast({ playerId: r.id, kind: 'info', big: true, msg: copy.farm.told.offered(cityOf(p), dollars(price)) });
    this.hooks.mine(r.id);
    this.hooks.offers(p.id);
    return { ok: true };
  }
  private withdraw(p: PlayerRecord, cx: number, cy: number): Answer {
    const r = this.at(cx, cy);
    if (!r?.offers.some((o) => o.from === p.id)) return no(copy.farm.cant.gone);
    r.offers = r.offers.filter((o) => o.from !== p.id);
    this.touch();
    this.hooks.mine(r.id);
    this.hooks.offers(p.id);
    return { ok: true };
  }
  /** The farmer's answer; `price`: the one they saw. */
  private answer(p: PlayerRecord, r: FarmRec, from: string, price: number, yes: boolean): Answer {
    const C = copy.farm.cant,
      o = r.offers.find((q) => q.from === from),
      city = this.players.players.get(from);
    if (!o || !city || o.price !== price) return no(C.gone);
    if (!yes) {
      r.offers = r.offers.filter((q) => q !== o);
      this.touch();
      this.hooks.toast({ playerId: from, kind: 'info', msg: copy.farm.told.refused(p.name) });
      this.hooks.mine(p.id);
      this.hooks.offers(from);
      return { ok: true };
    }
    if (this.cantBuy(city, r, price)) return no(C.funds);
    // the plot changes hands: the city claims it at the usual price, and pays the rest of the offer on top
    const { cx, cy, farm } = r,
      key = chunkKey(cx, cy);
    this.players.farms.delete(key);
    const claim = this.players.claim(city, cx, cy);
    if (!claim.ok) {
      this.players.farms.set(key, r.id);
      return no(C.funds);
    }
    if (price > claim.cost) spend(city, 'plots', price - claim.cost);
    CROPS.forEach((_, k) => farm.sell(k));
    ANIMALS.forEach((_, k) => farm.sellAnimals(k, Infinity));
    this.purses.set(p.id, Math.round(Math.max(0, farm.s.money)) + price);
    this.end(r, true);
    log(`${city.name} (${city.cityName}) bought ${p.name}'s farm on ${cx},${cy} for ${price}`);
    this.hooks.bought(city, cx, cy);
    this.hooks.toast({ playerId: city.id, kind: 'success', big: true, msg: copy.farm.told.bought(p.name, dollars(price)) });
    this.hooks.toast({ playerId: p.id, kind: 'success', big: true, msg: copy.farm.told.sold(cityOf(city), dollars(price)) });
    return { ok: true };
  }
  /** City p is gone, or starts over: its offers go. */
  cityEnded(p: PlayerRecord): void {
    for (const r of this.farms.values()) {
      if (!r.offers.some((o) => o.from === p.id)) continue;
      r.offers = r.offers.filter((o) => o.from !== p.id);
      this.touch();
      this.hooks.mine(r.id);
    }
  }
}

/** A farmer as the build rules see them: money is the farm's business (Farms.build), so there is always enough. */
const farmer = (cx: number, cy: number): BuildPlayer => ({
  funds: Infinity,
  ownsChunk: (x, y) => x === cx && y === cy,
  unlocked: () => [],
  inSeason: () => false,
  railLinked: false,
  countMilestone: () => 0,
  countCustom: () => 0,
  sciencePool: 0,
});

// ---- a farm's tiles in the save: a byte each of field, crop, stubble, dead, worn; two each of the rest ----
const FULL = 65535;
/** the floats kept, and what 65535 stands for */
const floats = (t: FarmTiles): [Float32Array, number][] => [
  [t.water, 256],
  [t.food, 256],
  [t.grown, 1],
  [t.health, 1],
  [t.fed, 2],
  ...t.pests.map((p): [Float32Array, number] => [p, 1]),
];
const small = (t: FarmTiles): Uint8Array[] => [t.field, t.crop, t.stubble, t.dead, t.worn];
export function tileBytes(t: FarmTiles, tiles: number[]): Buffer {
  const a = small(t),
    b = floats(t),
    out = Buffer.alloc(tiles.length * (a.length + 2 * b.length));
  let at = 0;
  for (const s of a) for (const i of tiles) out[at++] = s[i];
  for (const [f, top] of b) for (const i of tiles) at = out.writeUInt16LE(Math.max(0, Math.min(FULL, Math.round((f[i] / top) * FULL))), at);
  return out;
}
export function readTiles(t: FarmTiles, tiles: number[], from: Buffer): void {
  const a = small(t),
    b = floats(t);
  if (from.length !== tiles.length * (a.length + 2 * b.length)) throw new Error(`a farm's tiles are ${from.length} bytes for ${tiles.length} tiles`);
  let at = 0;
  for (const s of a) for (const i of tiles) s[i] = from[at++];
  for (const [f, top] of b)
    for (const i of tiles) {
      f[i] = (from.readUInt16LE(at) / FULL) * top;
      at += 2;
    }
}
