// Bulldozing a sinkhole waits in the confirm bar, by mouse as by touch, with the price of the whole box; what is then sent
// carries what each tile may cost, so that a hole that grew meanwhile is never charged more than was shown. Other
// bulldozing by mouse goes ahead at once.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import {
  BLBNBIT,
  BNCNBIT,
  BULLBIT,
  CHUNK,
  CZB,
  DIRT,
  ROADS,
  SINKHOLEBASE,
  SINKHOLE_FILL_COST,
  WORLD_H,
  WORLD_W,
  ZONEBIT,
  applyBuildRules,
  type BuildOpts,
  type BuildPlayer,
  type BuildWorld,
  type PlayerStats,
  type ToolId,
} from '@globalcity/shared';
import { TileMap } from '../src/map.ts';
import { CustomLayer } from '../src/custom.ts';
import { Predictor } from '../src/predict.ts';
import type { TouchPlan } from '../src/input.ts';

const C = 10,
  X0 = C * CHUNK,
  Y0 = C * CHUNK,
  FILL = SINKHOLE_FILL_COST!;
type Sent = { tool: ToolId; x: number; y: number; opts: BuildOpts };
type At = [x: number, y: number];

/** A plot with a 2x2 hole at (10, 10), a road along y = 12 and shops with their middle at (21, 21); one css pixel a tile. */
async function game(funds = 1e6) {
  vi.stubGlobal('window', { addEventListener: () => {} });
  const { Input } = await import('../src/input.ts');
  const tiles = new Uint32Array(CHUNK * CHUNK).fill(DIRT);
  for (let x = 0; x < CHUNK; x++) tiles[12 * CHUNK + x] = ROADS | BLBNBIT;
  for (const [x, y] of [
    [10, 10],
    [11, 10],
    [10, 11],
    [11, 11],
  ])
    tiles[y * CHUNK + x] = SINKHOLEBASE;
  for (let k = 0; k < 9; k++) tiles[(20 + Math.floor(k / 3)) * CHUNK + 20 + (k % 3)] = (CZB - 4 + k) | BNCNBIT | (k === 4 ? ZONEBIT | BULLBIT : 0);
  const map = new TileMap();
  map.setChunk(C, C, tiles.slice(), new Uint8Array((CHUNK + 2) * (CHUNK + 2)));
  const own = (cx: number, cy: number): boolean => cx === C && cy === C;
  const here = { ownsChunk: own, canBuildOn: own, myChunks: () => [{ cx: C, cy: C }], def: {}, world: 'earth' };
  const predictor = new Predictor(map, new CustomLayer(), { funds, stats: { funds, unlocked: [], inSeason: [] } as unknown as PlayerStats, here });
  const sent: Sent[] = [];
  let bar: TouchPlan | null = null;
  const on: Record<string, (e: unknown) => void> = {};
  const state = { tool: 'bulldozer' as ToolId, here, stats: null, on: () => {}, setTool: () => {} };
  const nothing = (): void => {};
  const renderer = {
    canvas: {
      style: {},
      addEventListener: (t: string, f: (e: unknown) => void) => void (on[t] = f),
      setPointerCapture: nothing,
      releasePointerCapture: nothing,
    },
    map,
    hover: null as { x: number; y: number } | null,
    setHover(t: { x: number; y: number } | null) {
      this.hover = t;
    },
    setPlan: nothing,
    setTouchCursor: nothing,
    syncSize: nothing,
    isTileMode: () => true,
    screenToTile: (x: number, y: number) => ({ x: X0 + x, y: Y0 + y }),
  };
  const actions = {
    predictor,
    build: (tool: ToolId, x: number, y: number, opts: BuildOpts = {}) => {
      predictor.predict(predictor.next(), tool, x, y, opts); // (as actions.ts does)
      return !!sent.push({ tool, x: x - X0, y: y - Y0, opts });
    },
  };
  const hooks = { onInteract: nothing, onTouchTarget: nothing, onTouchPlan: (p: TouchPlan | null) => void (bar = p), onClearOverlay: () => false };
  const input = new Input(renderer as never, state as never, actions as never, hooks as never);
  const drag = (a: At, b: At, pointerType: 'mouse' | 'touch' = 'mouse'): void => {
    const e = ([x, y]: At) => ({ pointerId: 1, pointerType, button: 0, clientX: x, clientY: y });
    on.pointerdown(e(a));
    if (a !== b) on.pointermove(e(b));
    on.pointerup(e(b));
  };
  const click = (a: At, type?: 'mouse' | 'touch'): void => drag(a, a, type);
  return { input, sent, map, tiles, drag, click, bar: () => bar };
}

/** The server's side: what is sent, on the tiles as they are by then. The total charged. */
function charge(tiles: Uint32Array, sent: Sent[]): number {
  const world = {
    W: WORLD_W,
    H: WORLD_H,
    get: (x: number, y: number) => tiles[(y - Y0) * CHUNK + x - X0] ?? 0,
    set: (x: number, y: number, v: number) => void (tiles[(y - Y0) * CHUNK + x - X0] = v),
    frozen: () => false,
    buildings: { at: () => undefined, add: () => {}, remove: () => {} },
  } as unknown as BuildWorld;
  const me = {
    funds: 1e6,
    ownsChunk: () => true,
    unlocked: () => [],
    inSeason: () => true,
    railLinked: false,
    countMilestone: () => 0,
    countCustom: () => 0,
    sciencePool: 0,
  } as BuildPlayer;
  let total = 0;
  for (const s of sent) {
    const r = applyBuildRules(world, me, s.tool, s.x + X0, s.y + Y0, s.opts, () => 0);
    if (r.ok) total += r.cost;
  }
  return total;
}

beforeEach(() => void vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout', 'setInterval', 'clearInterval'] }));

describe('bulldozing a sinkhole', () => {
  it('waits with the price of the whole box, and fills it once confirmed', async () => {
    const g = await game();
    g.drag([9, 9], [12, 12]); // the hole, four road tiles, bare ground
    expect(g.sent).toHaveLength(0);
    expect(g.bar()).toEqual({ tool: 'bulldozer', count: 8, cost: 4 * FILL + 4 });
    g.input.confirmTouch();
    expect(g.bar()).toBeNull();
    expect(g.sent).toHaveLength(8);
    expect(charge(g.tiles, g.sent)).toBe(4 * FILL + 4);
  });

  it('counts a building in the box as it is charged: all of it, then its rubble', async () => {
    const g = await game();
    g.drag([10, 10], [22, 22]);
    const { cost } = g.bar()!;
    g.input.confirmTouch();
    vi.advanceTimersByTime(60_000);
    expect(charge(g.tiles, g.sent)).toBe(cost);
  });

  it('does nothing when cancelled, or clicked away', async () => {
    const g = await game();
    g.drag([9, 9], [12, 12]);
    g.input.clearTouchTarget();
    expect(g.bar()).toBeNull();
    g.input.confirmTouch();
    g.drag([9, 9], [12, 12]);
    g.click([30, 12]);
    expect(g.bar()).toBeNull();
    expect(g.sent).toHaveLength(0);
    g.click([30, 12]);
    expect(g.sent, 'the next click bulldozes again').toHaveLength(1);
  });

  it('never charges more than was shown when the hole grew', async () => {
    const g = await game();
    g.drag([9, 9], [12, 12]);
    const { cost } = g.bar()!;
    for (const i of [12 * CHUNK + 10, 12 * CHUNK + 11, 9 * CHUNK + 10]) g.tiles[i] = SINKHOLEBASE;
    g.input.confirmTouch();
    expect(charge(g.tiles, g.sent)).toBe(cost - 2);
    expect(g.tiles[12 * CHUNK + 10], 'what fell in meanwhile stays a hole').toBeGreaterThanOrEqual(SINKHOLEBASE);
  });

  it('asks for one tile too: by mouse, and by touch, where a second tap confirms', async () => {
    const g = await game();
    g.click([10, 10]);
    expect(g.bar()).toEqual({ tool: 'bulldozer', count: 1, cost: FILL });
    g.input.clearTouchTarget();
    g.click([10, 10], 'touch');
    expect(g.bar()).toEqual({ tool: 'bulldozer', count: 1, cost: FILL });
    expect(g.sent).toHaveLength(0);
    g.click([10, 10], 'touch');
    expect(g.bar()).toBeNull();
    expect(charge(g.tiles, g.sent)).toBe(FILL);
  });

  it('shows the same price for a box drawn by touch', async () => {
    const g = await game();
    g.drag([8, 8], [20, 12], 'touch');
    expect(g.bar()).toEqual({ tool: 'bulldozer', count: 4 + 13, cost: 4 * FILL + 13 });
  });

  it('leaves other bulldozing by mouse as it was', async () => {
    const g = await game();
    g.drag([14, 11], [16, 13]);
    expect(g.bar()).toBeNull();
    expect(g.sent.length).toBeGreaterThan(0);
    expect(g.sent.every((s) => s.opts.max === undefined)).toBe(true);
  });
});
