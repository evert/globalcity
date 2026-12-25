// Build prediction: run the shared build rules (shared/src/build.ts) on the client's copy of the map the moment
// the player builds, so the change shows at once. The server stays the authority: every build carries a seq,
// the server answers 'built' (after the tiles that carry the real change), and the prediction is dropped then.
import {
  WORLD_W,
  BURIEDBIT,
  WORLD_H,
  CUSTOM_BUILDINGS,
  MILESTONE_BUILDINGS,
  isMilestoneTool,
  applyBuildRules,
  parkLanderRules,
  countCustomIn,
  countMilestoneIn,
  chunkKey,
  baseIsFrozen,
  mathRandInt,
  isFarmTool,
  footprintOrigin,
  TOOLS,
  type BuildBuilding,
  type BuildPlayer,
  type RoadSet,
  type BuildRng,
  type BuildWorld,
  type BuildOpts,
  type BuildResult,
  type MyMoonBase,
  type CustomBuilding,
  type PlayerStats,
  type ToolId,
} from '@globalcity/shared';
import type { TileMap } from './map.ts';

/** A prediction nobody answered for this long is dropped (a lost ack, a server that doesn't send them). */
export const PREDICTION_TIMEOUT_MS = 5000;

/** What the predictor needs of the custom-building layer (custom.ts). */
export interface PredictCustoms {
  at(x: number, y: number): BuildBuilding | undefined;
  predict(seq: number, op: 'add' | 'remove', b: CustomBuilding): void;
  settle(seq?: number): void;
}
/** What it needs of my farm (farm.ts). */
export interface PredictFarm {
  has(x: number, y: number): boolean;
  open(x: number, y: number): boolean;
  can(tool: ToolId, x: number, y: number): boolean | null;
  readonly farm: { readonly s: { readonly money: number } };
}
/** What the predictor needs to know about me (state.ts). */
export interface PredictState {
  readonly funds: number;
  readonly stats: PlayerStats | null;
  /** the world's research (absent: not known yet) */
  readonly science?: { pool: number } | null;
  /** my base on the world on the screen: its pads' landers */
  readonly baseHere?: Pick<MyMoonBase, 'life'> | null;
  /** my farm (farm.ts): its land is built on by its rules, with its money */
  readonly farm?: PredictFarm | null;
  /** the plots on the world built on (worldview.ts) */
  readonly here: {
    ownsChunk(cx: number, cy: number): boolean;
    myChunks(): readonly { cx: number; cy: number }[];
  };
}

/** The map as the build rules see it: writes go to a scratch layer, kept only if the whole build works out. */
class ScratchWorld implements BuildWorld {
  /** the world on the screen (configureWorld) */
  get W(): number {
    return WORLD_W;
  }
  get H(): number {
    return WORLD_H;
  }
  readonly writes = new Map<number, number>();
  readonly added: BuildBuilding[] = [];
  readonly removed: BuildBuilding[] = [];
  /** the rules read a tile the client doesn't have: no prediction */
  missing = false;
  constructor(
    private readonly map: TileMap,
    private readonly customs: PredictCustoms,
  ) {}
  get(x: number, y: number): number {
    const w = this.writes.get(y * WORLD_W + x);
    if (w !== undefined) return w;
    const v = this.map.get(x, y);
    if (v === undefined) {
      this.missing = true;
      return 0;
    }
    return v;
  }
  set(x: number, y: number, v: number): void {
    this.writes.set(y * WORLD_W + x, v);
  }
  /** (the server's tiles carry it: BURIEDBIT) */
  buriedAt(x: number, y: number): boolean {
    return (this.get(x, y) & BURIEDBIT) !== 0;
  }
  frozen(x: number, y: number): boolean {
    const t = this.map.terrainAt(x, y);
    if (t === undefined) this.missing = true;
    return t !== undefined && baseIsFrozen(t);
  }
  readonly buildings = {
    at: (x: number, y: number): BuildBuilding | undefined => {
      for (const b of this.added) if (x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h) return b;
      const b = this.customs.at(x, y);
      return b && !this.removed.some((r) => r.x === b.x && r.y === b.y) ? b : undefined;
    },
    add: (kind: string, x: number, y: number): void => {
      const d = CUSTOM_BUILDINGS[kind];
      this.added.push({ kind, x, y, w: d.w, h: d.h });
    },
    remove: (b: BuildBuilding): void => {
      this.removed.push(b);
    },
  };
}

export class Predictor {
  private seq = 0;
  /** builds sent and not yet answered (or timed out), oldest first; cost is 0 when nothing was predicted */
  private readonly pending: { seq: number; at: number; cost: number }[] = [];
  private timer: ReturnType<typeof setInterval> | null = null;
  /** predictions the server refused (for tests and the console) */
  refused = 0;

  constructor(
    private readonly map: TileMap,
    private readonly customs: PredictCustoms,
    private readonly state: PredictState,
    private readonly now: () => number = () => performance.now(),
    private readonly rng: BuildRng = mathRandInt,
  ) {}

  /** The seq for the next build. */
  next(): number {
    return ++this.seq;
  }

  /**
   * Predict build `seq` (tool at x,y) on the client's map. Returns the predicted cost, or null when the rules
   * say no or the client can't tell (then nothing changes on screen: the server explains).
   */
  predict(seq: number, tool: ToolId, x: number, y: number, opts: BuildOpts = {}): number | null {
    const world = new ScratchWorld(this.map, this.customs);
    const r = this.rules(world, tool, x, y, opts, this.rng);
    const ok = r.ok && !world.missing;
    this.pending.push({ seq, at: this.now(), cost: ok ? r.cost : 0 });
    this.startTimer();
    if (!ok) return null;
    for (const b of world.removed) this.customs.predict(seq, 'remove', b);
    for (const b of world.added) this.customs.predict(seq, 'add', b);
    this.map.predict(seq, world.writes);
    return r.cost;
  }

  /**
   * Could `tool` be built at x,y right now? The build rules on the client's map, changing nothing: true, false, or
   * null when the client can't tell (tiles it doesn't have). Kept until the map, the funds or the pending builds
   * change, as the hover box asks on every frame.
   */
  /** a Moon base is built here (lunar.ts): only its modules */
  moonBase = false;
  /** ...and track (Mars) */
  track = false;
  /** ground no base module goes on (Mars' rocks and sand) */
  blocked: ((x: number, y: number) => boolean) | undefined = undefined;
  /** what a click of a tool places, and by what click (a Mars freight station's turns to a dome's gate: Actions) */
  placeAs: (tool: ToolId, x: number, y: number) => { tool: ToolId; x: number; y: number } = (tool, x, y) => ({ tool, x, y });
  private rules(world: ScratchWorld, tool: ToolId, x: number, y: number, opts: BuildOpts, rng: BuildRng, funds?: number): BuildResult {
    ({ tool, x, y } = this.placeAs(tool, x, y));
    const p = funds === undefined ? this.player(world) : { ...this.player(world), funds };
    const { farm } = this.state;
    if (farm?.has(x, y))
      return applyBuildRules(
        world,
        { ...p, funds: farm.farm.s.money, ownsChunk: () => true },
        tool,
        x,
        y,
        { ...opts, farm: true, blocked: (bx, by) => !farm.open(bx, by) },
        rng,
      );
    // (an extra lander goes on a free pad)
    if (this.moonBase && (tool === 'moon_lander' || tool === 'mars_lander')) {
      const mods = this.state.baseHere?.life?.modules;
      return parkLanderRules(world, p, x, y, (pad) => mods?.find((m) => m.x === pad.x && m.y === pad.y)?.lander);
    }
    return applyBuildRules(
      world,
      p,
      tool,
      x,
      y,
      this.moonBase ? { ...opts, moonBase: true, ...(this.track ? { track: true } : {}), ...(this.blocked ? { blocked: this.blocked } : {}) } : opts,
      rng,
    );
  }
  /** What bulldozing `tiles` one after another costs, each by the build rules on the client's map as the ones before leave
   *  it, however much I have; without those there is nothing to do on. */
  prices(tiles: readonly { x: number; y: number }[]): { x: number; y: number; max: number }[] {
    const world = new ScratchWorld(this.map, this.customs),
      out: { x: number; y: number; max: number }[] = [];
    for (const { x, y } of tiles) {
      const r = this.rules(world, 'bulldozer', x, y, { max: Infinity }, () => 0, Infinity);
      if (r.ok) out.push({ x, y, max: r.cost });
    }
    return out;
  }
  canPlace(tool: ToolId, x: number, y: number, opts: BuildOpts = {}): boolean | null {
    if (isFarmTool(tool)) {
      const { x0, y0 } = footprintOrigin(TOOLS[tool], x, y);
      return this.state.farm?.can(tool, x0, y0) ?? false;
    }
    ({ tool, x, y } = this.placeAs(tool, x, y));
    const key = `${tool}|${x}|${y}|${opts.variant ?? ''}|${opts.max ?? ''}|${this.map.revision}|${this.state.funds}|${this.pending.length}|${this.state.stats?.unlocked?.length ?? 0}|${this.state.baseHere?.life?.padsFree ?? 0}`;
    if (key === this.placeKey) return this.placeOk;
    const world = new ScratchWorld(this.map, this.customs);
    const r = this.rules(world, tool, x, y, opts, () => 0);
    this.placeKey = key;
    this.placeOk = world.missing ? null : r.ok;
    return this.placeOk;
  }
  /** What `tool` lays is at x,y already (a road tool on a road): nothing to build. False when the client can't tell. */
  already(tool: ToolId, x: number, y: number): boolean {
    const world = new ScratchWorld(this.map, this.customs);
    const r = this.rules(world, tool, x, y, {}, () => 0);
    return !world.missing && !r.ok && !!r.already;
  }
  private placeKey = '';
  private placeOk: boolean | null = null;

  /** The server's answer for build `seq` (answers come in order): drop every prediction up to it. */
  ack(seq: number, ok: boolean): void {
    const p = this.pending.find((e) => e.seq === seq);
    if (!ok && p && p.cost > 0) {
      this.refused++;
      console.info(`[predict] build ${seq} was refused; showing the server's tiles`);
    }
    this.settle(seq);
  }

  /** Drop all predictions (reconnect: no answers are coming). */
  clear(): void {
    this.settle(Infinity);
  }

  /** Predicted builds still waiting for an answer (tests). */
  get waiting(): number {
    return this.pending.length;
  }

  /** Drop predictions older than PREDICTION_TIMEOUT_MS. */
  expire(): void {
    const cutoff = this.now() - PREDICTION_TIMEOUT_MS;
    let upTo = -1;
    for (const e of this.pending) {
      if (e.at > cutoff) break;
      upTo = e.seq;
    }
    if (upTo >= 0) this.settle(upTo);
  }

  private settle(seq: number): void {
    while (this.pending.length && this.pending[0].seq <= seq) this.pending.shift();
    this.map.settle(seq);
    this.customs.settle(seq);
    if (!this.pending.length && this.timer) {
      clearInterval(this.timer);
      this.timer = null;
    }
  }

  private startTimer(): void {
    if (!this.timer) this.timer = setInterval(() => this.expire(), 1000);
  }

  /** Me as the build rules see me. Funds leave out what the builds still in flight will cost. */
  private player(world: ScratchWorld): BuildPlayer {
    const { state } = this;
    const inFlight = this.pending.reduce((s, e) => s + e.cost, 0);
    const unlocked = state.stats?.unlocked ?? [];
    const mine = (): string[] => state.here.myChunks().map((c) => chunkKey(c.cx, c.cy));
    return {
      funds: state.funds - inFlight,
      ownsChunk: (cx, cy) => state.here.ownsChunk(cx, cy),
      unlocked: () => unlocked,
      // seasonal tools: the server lists those in season (old servers don't: then no prediction)
      inSeason: (tool) => !(isMilestoneTool(tool) && MILESTONE_BUILDINGS[tool].months) || (state.stats?.inSeason ?? []).includes(tool),
      // the server lists Grand Central as unlocked once the rail is linked
      railLinked: unlocked.includes('grandcentral'),
      countMilestone: (b) => countMilestoneIn(world, mine(), b),
      countCustom: (kind) => countCustomIn(world, mine(), kind),
      // research is the world's; before the server has said, don't predict a refusal it may not make
      sciencePool: state.science?.pool ?? Infinity,
      peakPop: state.stats?.peakPop ?? Infinity,
      // the colour of my bike lanes (old servers: green)
      bikeSet: (state.stats?.bikeSet ?? 1) as RoadSet,
    };
  }
}
