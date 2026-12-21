// The Mars base (docs/mars-colony.md, stage 3): what a city builds on its claimed base site before crew can come. Its
// cargo rockets (missions.ts `marscargo`) land robots, more rovers and packed modules round the site; the robots pick the
// crates up and set the modules down (GRAB, DROP) and lay cable (CABLE), programmed as the rover is and with the same
// light delay; once its first cargo is down, robots and rovers can break rocks and fill sand (SMASH, FILL). Solar
// arrays and batteries power what they touch or are cabled to; an ice mine digs water, a fuel plant makes methane and
// oxygen of it, tanks hold them. Once they hold the fuel to fly a crew home, the crew rocket (`marscrew`) unlocks.
// The rules here are pure: the server runs them (server/src/marsbase.ts), pages show them. Every number is a default
// to confirm (docs/mars-colony.md).
import { AHEAD, DX, DY, type Ahead, type Dir, type Kit, type Op } from './rovervm.ts';
import { MARS_W, marsPlotKey, offMap, wrapX } from './marsground.ts';
import { CHUNK } from './constants.ts';
import { roverKit } from './marsrover.ts';
import { MISSIONS } from './missions.ts';

/** What a module is. */
export type BaseModId = 'solar' | 'battery' | 'icemine' | 'fuelplant' | 'tankch4' | 'tanko2' | 'tankh2o' | 'habitat' | 'lab' | 'greenhouse';
/** The crew's supplies, a tonne a unit (kept apart from the fuel tanks: marscrew.ts). */
export type MarsSupplyId = 'water' | 'oxygen' | 'food';
/** What a cargo rocket carries: machines, packed modules, cable drums, the crew's supplies. */
export type MarsCargoId = BaseModId | 'robot' | 'rover' | 'cable' | MarsSupplyId;
/** A machine of the base: a builder robot (an arm, no sensors) or a rover (drill, camera, air). */
import type { MachineKind } from './lunar.ts';
export type { MachineKind };
export interface MarsCargoDef {
  tonnes: number;
  price: number;
  /** a module's footprint (tiles) */
  w?: number;
  h?: number;
  /** the power it takes at full work (kW) */
  kw?: number;
}
export const MARS_CARGO: Readonly<Record<MarsCargoId, MarsCargoDef>> = {
  robot: { tonnes: 1, price: 500_000 },
  rover: { tonnes: 1, price: 1_500_000 },
  solar: { tonnes: 1.5, price: 200_000, w: 2, h: 2 },
  battery: { tonnes: 3, price: 400_000, w: 3, h: 2 },
  icemine: { tonnes: 8, price: 1_000_000, w: 5, h: 5, kw: 10 },
  fuelplant: { tonnes: 6, price: 1_500_000, w: 3, h: 3, kw: 20 },
  tankch4: { tonnes: 1.5, price: 150_000, w: 2, h: 2 },
  tanko2: { tonnes: 1.5, price: 150_000, w: 2, h: 2 },
  tankh2o: { tonnes: 1.5, price: 150_000, w: 2, h: 2 },
  cable: { tonnes: 1, price: 50_000 },
  // the crew stage (Dec 20): a habitat holds HABITAT_CREW, the lab and greenhouse take a worker each (marscrew.ts)
  habitat: { tonnes: 10, price: 2_000_000, w: 3, h: 3, kw: 5 },
  lab: { tonnes: 8, price: 2_000_000, w: 3, h: 3, kw: 3 },
  greenhouse: { tonnes: 6, price: 1_500_000, w: 4, h: 2, kw: 6 },
  water: { tonnes: 1, price: 100_000 },
  oxygen: { tonnes: 1, price: 100_000 },
  food: { tonnes: 1, price: 100_000 },
};
export const MARS_SUPPLY_IDS: readonly MarsSupplyId[] = ['water', 'oxygen', 'food'];
export const MARS_CARGO_IDS = Object.keys(MARS_CARGO) as MarsCargoId[];
export const BASE_MOD_IDS = MARS_CARGO_IDS.filter((k): k is BaseModId => MARS_CARGO[k].w !== undefined);
export const isBaseMod = (k: unknown): k is BaseModId => typeof k === 'string' && (BASE_MOD_IDS as string[]).includes(k);
export const isMarsCargoId = (k: unknown): k is MarsCargoId => typeof k === 'string' && Object.hasOwn(MARS_CARGO, k);
/** A cargo rocket's payload (t); the rocket's price is its mission's (missions.ts), what it carries comes on top. */
export const CARGO_T = 20;
/** Cable tiles a drum lays. */
export const CABLE_PER_DRUM = 50;
/** A cargo manifest: how many of each. */
export type MarsManifest = Partial<Record<MarsCargoId, number>>;
export const marsManifestT = (m: MarsManifest): number => MARS_CARGO_IDS.reduce((a, k) => a + (m[k] ?? 0) * MARS_CARGO[k].tonnes, 0);
export const marsManifestPrice = (m: MarsManifest): number =>
  MISSIONS.marscargo.price + MARS_CARGO_IDS.reduce((a, k) => a + (m[k] ?? 0) * MARS_CARGO[k].price, 0);
export const marsManifestCount = (m: MarsManifest, ks: readonly MarsCargoId[] = MARS_CARGO_IDS): number => ks.reduce((a, k) => a + (m[k] ?? 0), 0);
/** A manifest read from a page: whole counts of known things, none past what fits. Null when it doesn't fit or is empty. */
export function cleanMarsManifest(v: unknown): MarsManifest | null {
  if (typeof v !== 'object' || v === null || Array.isArray(v)) return null;
  const m: MarsManifest = {};
  for (const [k, n] of Object.entries(v as Record<string, unknown>))
    if (isMarsCargoId(k) && Number.isInteger(n) && (n as number) > 0 && (n as number) <= 100) m[k] = n as number;
  return Object.keys(m).length ? m : null;
}

// --- bounds (the server runs for months; a dozen cities) ---------------------------------------------------------------

/** Machines a base may have working (robots and rovers, on the ground or on their way). */
export const MACHINES_MAX = 8;
/** Modules and crates (set down, packed, carried, on their way). */
export const MODS_MAX = 40;
/** Cable tiles laid, and in the stock. */
export const CABLES_MAX = 400;
/** Cargo landers on the ground (the oldest is taken apart past this). */
export const LANDERS_MAX = 8;
/** Cargo rockets on their way or in orbit at once. */
export const CARGO_FLYING_MAX = 3;
/** Tiles a city may clear (rocks broken, sand filled), and all cities' kept at most (shared: everyone's ground, Dec 20). */
export const CLEARED_MAX = 600;
export const CLEARED_ALL_MAX = 6_000;
/** Lost machines kept where they stopped. */
export const BASE_WRECKS_MAX = 8;

// --- the base's ground -----------------------------------------------------------------------------------------------------

export interface SiteBox {
  x: number;
  y: number;
  w: number;
  h: number;
  /** its plot when not the one its middle is in (a claim from before plots that shared one: marsrovers.ts) */
  plot?: [number, number];
}
/** The middle tile of a site. */
export const siteMid = (s: SiteBox): { x: number; y: number } => ({ x: s.x + Math.floor(s.w / 2), y: s.y + Math.floor(s.h / 2) });
/** How far tile (x, y) is from a site's middle (tiles, the larger way; x wrapping). */
export function fromSite(s: SiteBox, x: number, y: number): number {
  const m = siteMid(s);
  let dx = Math.abs(wrapX(x) - wrapX(m.x));
  dx = Math.min(dx, MARS_W - dx);
  return Math.max(dx, Math.abs(y - m.y));
}
/** A city's first Mars plot: the CHUNK x CHUNK plot (Earth's and the Moon's grid) its claimed site's middle is in
 *  (Dec 20). Landers land, modules are set down and cable laid in it; rocks are broken and sand filled anywhere. */
export function plotOf(s: SiteBox): { cx: number; cy: number; x: number; y: number; w: number; h: number } {
  const [cx, cy] = marsPlotKey(s).split(',').map(Number);
  return { cx, cy, x: cx * CHUNK, y: cy * CHUNK, w: CHUNK, h: CHUNK };
}
export const inBase = (s: SiteBox, x: number, y: number): boolean => {
  if (offMap(y)) return false;
  const p = plotOf(s);
  return Math.floor(wrapX(x) / CHUNK) === p.cx && Math.floor(y / CHUNK) === p.cy;
};
/** A tile's key (x wrapped). */
export const tileKey = (x: number, y: number): number => y * MARS_W + wrapX(x);
export const keyX = (k: number): number => k % MARS_W;
export const keyY = (k: number): number => Math.floor(k / MARS_W);

/** A module set down: its footprint (top-left), a battery's charge (kWh). */
export interface BaseMod {
  id: number;
  kind: BaseModId;
  x: number;
  y: number;
  w: number;
  h: number;
  kwh?: number;
}
/** A packed module, on one tile. */
export interface BaseCrate {
  id: number;
  kind: BaseModId;
  x: number;
  y: number;
}
/** A lander on the ground: its 2x2's top-left, its touchdown; a crew lander's seats home (fuelled from the tanks). */
export interface BaseLander {
  x: number;
  y: number;
  at: number;
  crew?: true;
}
/** Is tile (x, y) under footprint r? (x wrapping) */
export const under = (r: { x: number; y: number; w: number; h: number }, x: number, y: number): boolean => {
  const dx = (((wrapX(x) - wrapX(r.x)) % MARS_W) + MARS_W) % MARS_W;
  return dx < r.w && y >= r.y && y < r.y + r.h;
};
export const LANDER_W = 2;

/** What stands on the base's ground, for the rules: modules, crates, landers, cable, cleared tiles, and where the
 *  machines are. */
export interface BaseGround {
  site: SiteBox;
  mods: readonly BaseMod[];
  crates: readonly BaseCrate[];
  landers: readonly BaseLander[];
  cables: ReadonlySet<number>;
  cleared: ReadonlySet<number>;
  /** a machine (or a wreck) on tile (x, y), but `not` */
  machineAt(x: number, y: number, not?: string): boolean;
  /** the ground of the map: clear, rock, sand, edge (marsground groundAt) */
  natural(x: number, y: number): Ahead;
}
export const modAt = (g: Pick<BaseGround, 'mods'>, x: number, y: number): BaseMod | undefined => g.mods.find((m) => under(m, x, y));
export const crateAt = (g: Pick<BaseGround, 'crates'>, x: number, y: number): BaseCrate | undefined =>
  g.crates.find((c) => wrapX(c.x) === wrapX(x) && c.y === y);
export const landerAt = (g: Pick<BaseGround, 'landers'>, x: number, y: number): BaseLander | undefined =>
  g.landers.find((l) => under({ ...l, w: LANDER_W, h: LANDER_W }, x, y));
/** The ground of a tile, its rock broken or its sand filled where cleared. */
export function groundOf(g: BaseGround, x: number, y: number): Ahead {
  const a = g.natural(x, y);
  return a !== AHEAD.edge && g.cleared.has(tileKey(x, y)) ? AHEAD.clear : a;
}
/** Something built, packed, landed or driving on a tile. */
export const objectAt = (g: BaseGround, x: number, y: number, not?: string): boolean =>
  !!modAt(g, x, y) || !!crateAt(g, x, y) || !!landerAt(g, x, y) || g.machineAt(x, y, not);
/** What a machine sees on a tile: anything standing there is a rock to it. */
export const aheadOf = (g: BaseGround, x: number, y: number, not?: string): Ahead => (objectAt(g, x, y, not) ? AHEAD.rock : groundOf(g, x, y));
/** A tile a module can be set on, or a lander land on: in the base, no rock, nothing on it, no cable. */
export const freeTile = (g: BaseGround, x: number, y: number, not?: string): boolean =>
  inBase(g.site, x, y) && groundOf(g, x, y) !== AHEAD.rock && groundOf(g, x, y) !== AHEAD.edge && !objectAt(g, x, y, not) && !g.cables.has(tileKey(x, y));

/** Can a w x h module be set down on r? Every tile free (sand is fine). */
export function canDrop(g: BaseGround, r: { x: number; y: number; w: number; h: number }, not?: string): boolean {
  for (let j = 0; j < r.h; j++) for (let i = 0; i < r.w; i++) if (!freeTile(g, r.x + i, r.y + j, not)) return false;
  return true;
}
/** Why a cargo lander can't land with its 2x2's top-left on (x, y): out of the base, or not free and clear; null: it can. */
export type LandWhy = 'far' | 'blocked';
export function landWhy(g: BaseGround, x: number, y: number): LandWhy | null {
  for (let j = 0; j < LANDER_W; j++)
    for (let i = 0; i < LANDER_W; i++) {
      if (!inBase(g.site, x + i, y + j)) return 'far';
      if (!freeTile(g, x + i, y + j) || groundOf(g, x + i, y + j) !== AHEAD.clear) return 'blocked';
    }
  return null;
}
/** The free tiles round a lander at (x, y), nearest first, each with the way out from it: where what it brought goes. */
export function aroundLander(g: BaseGround, x: number, y: number, r = 6): { x: number; y: number; dir: Dir }[] {
  const out: { x: number; y: number; dir: Dir; d: number }[] = [];
  for (let k = 1; k <= r; k++)
    for (let j = -k; j <= 1 + k; j++)
      for (let i = -k; i <= 1 + k; i++) {
        if (Math.max(i < 0 ? -i : i - 1, j < 0 ? -j : j - 1) !== k) continue;
        const tx = x + i,
          ty = y + j;
        if (!freeTile(g, tx, ty) || groundOf(g, tx, ty) !== AHEAD.clear) continue;
        const dir: Dir = j < 0 ? 0 : j > 1 ? 2 : i < 0 ? 3 : 1;
        out.push({ x: wrapX(tx), y: ty, dir, d: Math.hypot(tx - x - 0.5, ty - y - 0.5) });
      }
  return out.sort((a, b) => a.d - b.d).map(({ x: tx, y: ty, dir }) => ({ x: tx, y: ty, dir }));
}
/** The nearest spot a lander can land, at most `r` tiles from (x, y), (x, y) itself first; null: none. */
export function nearestLanding(g: BaseGround, x: number, y: number, r = 4): { x: number; y: number } | null {
  let best: { x: number; y: number; d: number } | null = null;
  for (let j = -r; j <= r; j++)
    for (let i = -r; i <= r; i++) {
      const d = Math.hypot(i, j);
      if (best && d >= best.d) continue;
      if (!landWhy(g, x + i, y + j)) best = { x: wrapX(x + i), y: y + j, d };
    }
  return best && { x: best.x, y: best.y };
}

// --- the machines' kits -----------------------------------------------------------------------------------------------------

/** A robot's arm, every robot's: what it adds to the rover's kit, in place of the drill, camera and air sampler. */
export const ARM_OPS: readonly Op[] = ['GRAB', 'DROP', 'CABLE'];
export const SENSOR_OPS: readonly Op[] = ['DRL', 'PIC', 'AIR'];
/** What every machine can run once its city's first cargo is down: break a rock, fill sand. */
export const CLEAN_OPS: readonly Op[] = ['SMASH', 'FILL'];
/** What a base machine of `kind` can run: the rover's kit from the yard levels solved (roverKit), a robot's with its arm
 *  for the rover's sensors, and the clean-up once the city's first cargo is down (`clean`). */
export function machineKit(kind: MachineKind, solved: Iterable<number>, clean: boolean): Kit {
  const k = roverKit(solved);
  const ops = new Set(k.ops);
  if (kind === 'robot') {
    for (const o of SENSOR_OPS) ops.delete(o);
    for (const o of ARM_OPS) ops.add(o);
  }
  if (clean) for (const o of CLEAN_OPS) ops.add(o);
  return { ops, regs: k.regs };
}
/** A robot's battery, full (Wh); a rover's is the survey rover's (marsrover.ts ROVER_CAP). */
export const ROBOT_CAP = 400;
/** A machine on or by a powered grid charges this much every ten minutes. */
export const GRID_CHARGE_WH = 60;

// --- power and fuel ------------------------------------------------------------------------------------------------------

/** A solar array's power with the sun straight overhead (kW); less as the sun is lower, none at night. */
export const MARS_SOLAR_KW = 10;
/** A battery holds this much (kWh), and takes or gives this much at most (kW). */
export const BATTERY_KWH = 200,
  BATTERY_KW = 50;
/** What tanks hold (kg); an ice mine holds some water itself. */
export const BASE_TANK_KG = { ch4: 2_000, o2: 8_000, h2o: 5_000 } as const;
export const MINE_HOLDS_KG = 500;
/** What a fuel plant at full power takes and makes a sol (kg): a modest first base fills a crew's fuel home in about
 *  a day (Dec 20, the user: every site the same, the ice's depth shown but not changing it). */
export const PLANT_SOL = { h2o: 9_000, ch4: 4_000, o2: 16_000 } as const;
/** An ice mine's water a sol at full power (kg), however deep the ice. */
export const MINE_SOL = 10_000;
/** The fuel to fly one crew member home (kg), and the crew rocket's seats: its lock lifts once the tanks hold a full
 *  crew's (CREW_FUEL). */
export const RETURN_KG = { ch4: 500, o2: 1_750 } as const;
export const CREW_SEATS = 4;
export const CREW_FUEL = { ch4: RETURN_KG.ch4 * CREW_SEATS, o2: RETURN_KG.o2 * CREW_SEATS } as const;
/** What the base has in store (kg; cable in tiles). */
export interface BaseStock {
  h2o: number;
  ch4: number;
  o2: number;
  cable: number;
}
export const crewFuelled = (s: Pick<BaseStock, 'ch4' | 'o2'>): boolean => s.ch4 >= CREW_FUEL.ch4 - 1e-6 && s.o2 >= CREW_FUEL.o2 - 1e-6;
/** What the tanks hold, all told (kg). */
export function tankCaps(mods: readonly Pick<BaseMod, 'kind'>[]): { h2o: number; ch4: number; o2: number } {
  const n = (k: BaseModId): number => mods.filter((m) => m.kind === k).length;
  return { h2o: n('tankh2o') * BASE_TANK_KG.h2o + n('icemine') * MINE_HOLDS_KG, ch4: n('tankch4') * BASE_TANK_KG.ch4, o2: n('tanko2') * BASE_TANK_KG.o2 };
}

/** The power grids: which grid each module (by id) and each cable tile (by key) is in. Modules join when they touch,
 *  cable tiles when they touch each other or a module. */
export function powerGrids(mods: readonly BaseMod[], cables: ReadonlySet<number>): { mod: Map<number, number>; cable: Map<number, number> } {
  const parent = new Map<string, string>();
  const find = (a: string): string => {
    let r = a;
    while (parent.get(r) !== r) r = parent.get(r)!;
    let c = a;
    while (parent.get(c) !== r) {
      const n = parent.get(c)!;
      parent.set(c, r);
      c = n;
    }
    return r;
  };
  const join = (a: string, b: string): void => {
    const ra = find(a),
      rb = find(b);
    if (ra !== rb) parent.set(ra, rb);
  };
  const owner = new Map<number, string>();
  for (const m of mods) {
    parent.set(`m${m.id}`, `m${m.id}`);
    for (let j = 0; j < m.h; j++) for (let i = 0; i < m.w; i++) owner.set(tileKey(m.x + i, m.y + j), `m${m.id}`);
  }
  for (const k of cables) parent.set(`c${k}`, `c${k}`);
  const node = (k: number): string | undefined => owner.get(k) ?? (cables.has(k) ? `c${k}` : undefined);
  for (const k of [...owner.keys(), ...cables]) {
    const a = node(k)!,
      x = keyX(k),
      y = keyY(k);
    for (const b of [node(tileKey(x + 1, y)), node(tileKey(x, y + 1))]) if (b !== undefined) join(a, b);
  }
  const ids = new Map<string, number>();
  const id = (r: string): number => {
    let n = ids.get(r);
    if (n === undefined) ids.set(r, (n = ids.size));
    return n;
  };
  const mod = new Map<number, number>(),
    cable = new Map<number, number>();
  for (const m of mods) mod.set(m.id, id(find(`m${m.id}`)));
  for (const k of cables) cable.set(k, id(find(`c${k}`)));
  return { mod, cable };
}

/** What the base's power did over a step: made and used (kW), stored and room for it (kWh); which grids have power. */
export interface BasePower {
  gen: number;
  use: number;
  kwh: number;
  cap: number;
}
/** A step of the base (`hours` long, the sun `sun` high: 0 night .. 1 overhead): its grids' power, the ice mines' water
 *  and the fuel plants' methane and oxygen, into `stock` (changed in place, as the batteries' charge). Each grid runs its ice mines first, then its fuel plants, on what its arrays make and its batteries
 *  give; one short of power works as much as it gets. Returns the power, how hard each module worked (0..1), and the
 *  grids with power. */
export function baseStep(
  mods: readonly BaseMod[],
  cables: ReadonlySet<number>,
  stock: BaseStock,
  sun: number,
  hours: number,
  staffed: ReadonlySet<number> = new Set(),
): { power: BasePower; work: Map<number, number>; live: Set<number>; grids: ReturnType<typeof powerGrids> } {
  const grids = powerGrids(mods, cables);
  const byGrid = new Map<number, BaseMod[]>();
  for (const m of mods) {
    const c = grids.mod.get(m.id)!;
    let l = byGrid.get(c);
    if (!l) byGrid.set(c, (l = []));
    l.push(m);
  }
  const caps = tankCaps(mods);
  const work = new Map<number, number>(),
    live = new Set<number>();
  const power: BasePower = { gen: 0, use: 0, kwh: 0, cap: 0 };
  const sol = hours / 24.66;
  const s = Math.max(0, Math.min(1, sun));
  for (const [c, list] of byGrid) {
    const gen = list.filter((m) => m.kind === 'solar').length * MARS_SOLAR_KW * s;
    const bats = list.filter((m) => m.kind === 'battery');
    const stored = bats.reduce((a, m) => a + (m.kwh ?? 0), 0),
      room = bats.length * BATTERY_KWH - stored;
    // (what the grid can give a load over the step: its arrays, and its batteries as far as they hold and can give)
    let left = gen + Math.min(bats.length * BATTERY_KW, stored / hours);
    let use = 0;
    // (life first: the habitats, then the greenhouses and labs with a worker each; then the ice mines, the fuel plants)
    for (const kind of ['habitat', 'greenhouse', 'lab', 'icemine', 'fuelplant'] as const)
      for (const m of list.filter((q) => q.kind === kind)) {
        const kw = MARS_CARGO[kind].kw!;
        let k = Math.max(0, Math.min(1, left / kw));
        if ((kind === 'greenhouse' || kind === 'lab') && !staffed.has(m.id)) k = 0;
        if (kind === 'habitat') k = k >= 1 - 1e-9 ? 1 : 0; // (a habitat is powered or it isn't)
        if (kind === 'habitat' || kind === 'greenhouse' || kind === 'lab') {
          // (what these make is the crew's: marscrew.ts)
        } else if (kind === 'icemine') {
          const want = MINE_SOL * sol;
          k = Math.min(k, want > 0 ? Math.max(0, caps.h2o - stock.h2o) / want : 0);
          stock.h2o += want * k;
        } else {
          k = Math.min(
            k,
            stock.h2o / (PLANT_SOL.h2o * sol),
            Math.max(0, caps.ch4 - stock.ch4) / (PLANT_SOL.ch4 * sol),
            Math.max(0, caps.o2 - stock.o2) / (PLANT_SOL.o2 * sol),
          );
          k = Math.max(0, k);
          stock.h2o -= PLANT_SOL.h2o * sol * k;
          stock.ch4 += PLANT_SOL.ch4 * sol * k;
          stock.o2 += PLANT_SOL.o2 * sol * k;
        }
        work.set(m.id, k);
        left -= kw * k;
        use += kw * k;
      }
    // (the batteries take what is over, or give what was short, shared out)
    const net = (gen - use) * hours;
    const moved = net >= 0 ? Math.min(net, room, bats.length * BATTERY_KW * hours) : -Math.min(-net, stored);
    for (const m of bats) m.kwh = Math.max(0, Math.min(BATTERY_KWH, (m.kwh ?? 0) + moved / bats.length));
    const now = bats.reduce((a, m) => a + (m.kwh ?? 0), 0);
    if (gen > 0.01 || now > 0.5) live.add(c);
    power.gen += gen;
    power.use += use;
    power.kwh += now;
    power.cap += bats.length * BATTERY_KWH;
  }
  for (const k of ['h2o', 'ch4', 'o2'] as const) stock[k] = Math.max(0, Math.min(caps[k], stock[k]));
  return { power, work, live, grids };
}
/** The grid a machine at (x, y) charges from: the one of a cable on its tile, or of a module or cable next to it. */
export function gridNear(g: Pick<BaseGround, 'mods' | 'cables'>, grids: ReturnType<typeof powerGrids>, x: number, y: number): number | undefined {
  const here = grids.cable.get(tileKey(x, y));
  if (here !== undefined) return here;
  for (let d = 0; d < 4; d++) {
    const tx = x + DX[d],
      ty = y + DY[d];
    const m = modAt(g, tx, ty);
    if (m) return grids.mod.get(m.id);
    const c = grids.cable.get(tileKey(tx, ty));
    if (c !== undefined) return c;
  }
  return undefined;
}

// --- what the pages are told -----------------------------------------------------------------------------------------------

/** A city's base on everyone's Mars map (ServerMsg 'marsBases'): what stands on its ground. */
export interface MarsBaseInfo {
  ownerId: string;
  cityName: string;
  color: string;
  site: SiteBox;
  /** on: working; off: on a grid with no power (none made, none stored) */
  mods: { id: number; kind: BaseModId; x: number; y: number; w: number; h: number; on?: boolean; off?: boolean }[];
  crates: BaseCrate[];
  landers: BaseLander[];
  /** cable tiles: x, y pairs */
  cables: number[];
  /** cargo landers on their way down: where (their 2x2's top-left), and touchdown (ms; seen coming down for
   *  CARGO_LANDING_MS before) */
  coming?: { x: number; y: number; down: number; crew?: true }[];
}
/** A cargo lander's way down, from Land reaching Mars to touchdown. */
export const CARGO_LANDING_MS = 30_000;
/** A cargo rocket of mine (MyMarsBase): on its way, in orbit waiting for a landing spot, coming down (Land sent: it
 *  reaches Mars `arrives`, is down `down`), and what it carries. */
export interface MyCargo {
  id: string;
  /** a crew rocket's: the crew aboard */
  crew?: number;
  stage: 'flying' | 'orbit' | 'landing';
  arriveAt: number;
  manifest: MarsManifest;
  landing: { at: number; arrives: number; down: number; x: number; y: number } | null;
}
/** My base, as the Earth sees it (ServerMsg 'marsBase'): its stock, power and machines, my cargo rockets, its crew. */
export interface MyMarsBase {
  crew: MyMarsCrew;
  site: SiteBox;
  stock: BaseStock;
  caps: { h2o: number; ch4: number; o2: number };
  power: BasePower;
  /** what the stock makes or uses a sol at the last step's rate (kg) */
  rate: { h2o: number; ch4: number; o2: number };
  /** the clean-up (SMASH, FILL) open: the first cargo is down */
  clean: boolean;
  cargo: MyCargo[];
  /** its machines (ids), each as a rover's panel shows it: 'marsMachine' messages carry each */
  machines: MachineSummary[];
}
/** A machine in my base's list: what to pick it by. */
export interface MachineSummary {
  id: string;
  kind: MachineKind;
  n: number;
  x: number;
  y: number;
  P: number;
  cap: number;
  wear: number;
  lost: boolean;
  running: boolean;
  carry?: BaseModId;
}

/** My base's crew (marscrew.ts): on Mars, on the way there, on their way home; room in powered habitats; their
 *  supplies (kg) and what they use a day; days till the first runs out (null: none run out); crew landers on the ground. */
export interface MyMarsCrew {
  here: number;
  coming: number;
  home: { n: number; at: number }[];
  room: number;
  life: Record<MarsSupplyId, number>;
  use: Record<MarsSupplyId, number>;
  days: number | null;
  landers: number;
  /** the crew at work: greenhouse and lab workers */
  workers: number;
}
