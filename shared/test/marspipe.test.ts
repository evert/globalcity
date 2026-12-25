// Mars' pipes (marspipe.ts): how they are laid (build.ts), what they join, and what they carry.
import { describe, expect, it } from 'vitest';
import {
  CHUNK,
  CONDBIT,
  CUSTOM_BUILDINGS,
  DIRT,
  LHPOWER,
  LOMASK,
  PIPEBASE,
  PIPEHPOWERV,
  PIPEHRAILV,
  PIPEVRAILH,
  applyBuildRules,
  domeHolds,
  fillDomes,
  isDirt,
  isPipe,
  isRail,
  isWire,
  kept,
  landOf,
  moduleTool,
  newDomeLife,
  pipePieces,
  pipedTo,
  pipePorts,
  portTiles,
  type BuildPlayer,
  type BuildWorld,
  type ModuleId,
  type ToolId,
} from '../src/index.ts';

type B = { kind: string; x: number; y: number };
function base(track = true) {
  const tiles = new Map<string, number>(),
    list: B[] = [];
  const size = (b: B): { w: number; h: number } => CUSTOM_BUILDINGS[b.kind];
  const at = (x: number, y: number) => list.find((b) => x >= b.x && y >= b.y && x < b.x + size(b).w && y < b.y + size(b).h);
  const world = {
    W: 1024,
    H: 1024,
    get: (x: number, y: number) => tiles.get(`${x},${y}`) ?? DIRT,
    set: (x: number, y: number, v: number) => void tiles.set(`${x},${y}`, v),
    frozen: () => false,
    buildings: {
      at: (x: number, y: number) => {
        const b = at(x, y);
        return b && { ...b, ...size(b) };
      },
      add: (kind: string, x: number, y: number) => void list.push({ kind, x, y }),
      remove: (b: B) =>
        void list.splice(
          list.findIndex((q) => q.x === b.x && q.y === b.y),
          1,
        ),
    },
  } as unknown as BuildWorld;
  const p = { funds: 1e9, ownsChunk: () => true, unlocked: () => [], countCustom: () => 0 } as unknown as BuildPlayer;
  const click = (tool: ToolId, x: number, y: number) => applyBuildRules(world, p, tool, x, y, { moonBase: true, ...(track ? { track: true } : {}) });
  const put = (id: ModuleId, x: number, y: number) => expect(click(moduleTool(id), x + 1, y + 1)).toMatchObject({ ok: true });
  const line = (tool: ToolId, x0: number, y0: number, x1: number, y1: number) => {
    for (let y = y0; y <= y1; y++) for (let x = x0; x <= x1; x++) expect(click(tool, x, y), `${tool} ${x},${y}`).toMatchObject({ ok: true });
  };
  const kind = (x: number, y: number) => world.get(x, y) & LOMASK;
  return { world, click, put, line, kind, pieces: () => pipePieces(world as never, landOf([[0, 0]])) };
}

describe('laying pipe', () => {
  it('joins the pipe beside it, on Mars only', () => {
    const b = base();
    b.line('pipe', 5, 5, 7, 5);
    b.line('pipe', 6, 6, 6, 7);
    expect([b.kind(5, 5), b.kind(6, 5), b.kind(7, 5), b.kind(6, 7)]).toEqual([2, 14, 8, 1].map((m) => PIPEBASE + m));
    expect(b.click('pipe', 5, 5)).toMatchObject({ ok: false, already: true });
    expect(base(false).click('pipe', 5, 5).ok).toBe(false);
  });
  it('crosses a power line and track straight on, whichever came first, and takes both up', () => {
    for (const [other, crossing, is] of [
      ['wire', PIPEHPOWERV, isWire],
      ['rail', PIPEHRAILV, isRail],
    ] as const)
      for (const first of ['pipe', other] as const) {
        const b = base();
        const lay = { pipe: () => b.line('pipe', 4, 6, 8, 6), [other]: () => b.line(other, 6, 4, 6, 8) } as Record<string, () => void>;
        lay[first]();
        lay[first === 'pipe' ? other : 'pipe']();
        expect(b.kind(6, 6)).toBe(crossing);
        expect(is(b.world.get(6, 6)) && isPipe(b.world.get(6, 6))).toBe(true);
        expect((b.world.get(6, 6) & CONDBIT) !== 0).toBe(other === 'wire');
        // (the pipe goes on both sides of it, the crossed line isn't joined)
        expect([b.kind(5, 6), b.kind(7, 6)]).toEqual([PIPEBASE + 10, PIPEBASE + 10]);
        expect(b.click('bulldozer', 6, 6).ok).toBe(true);
        expect(isDirt(b.world.get(6, 6))).toBe(true);
        expect(b.kind(5, 6)).toBe(PIPEBASE + 8);
      }
  });
  it('crosses neither where they turn', () => {
    const b = base();
    b.line('wire', 4, 4, 6, 4);
    b.line('wire', 5, 5, 5, 6);
    expect(b.click('pipe', 5, 4).ok).toBe(false);
    b.line('pipe', 20, 20, 22, 20);
    b.line('pipe', 21, 21, 21, 22);
    expect(b.click('wire', 21, 20).ok).toBe(false);
    expect(b.click('rail', 21, 20).ok).toBe(false);
    expect(b.click('rail', 21, 22).ok, 'its end').toBe(true);
    expect(b.kind(21, 22)).toBe(PIPEVRAILH);
  });
  it('ends at a building it serves, as long as that stands; at a dome only at its gates', () => {
    const b = base();
    b.line('pipe', 13, 11, 14, 11);
    expect(b.kind(13, 11)).toBe(PIPEBASE + 2);
    b.put('airplant', 10, 10);
    expect(b.kind(13, 11)).toBe(PIPEBASE + 10);
    b.line('pipe', 12, 13, 12, 14);
    expect(pipePorts(b.world, { x: 10, y: 10, w: 3, h: 3 }), 'east, south').toEqual([
      { side: 1, tile: 1 },
      { side: 2, tile: 2 },
    ]);
    expect(b.click('bulldozer', 11, 11).ok).toBe(true);
    expect(b.kind(13, 11)).toBe(PIPEBASE + 2);
    b.put('dome7', 20, 20);
    const [n, e] = portTiles('dome7', 20, 20);
    b.line('pipe', n.x, n.y, n.x, n.y);
    b.line('pipe', e.x, e.y - 1, e.x, e.y - 1);
    expect([b.kind(n.x, n.y), b.kind(e.x, e.y - 1)]).toEqual([PIPEBASE + 4, PIPEBASE]);
  });
});

describe('what a pipe carries', () => {
  it('is what the buildings it touches have, to the domes at whose gates it ends', () => {
    const b = base();
    b.put('airplant', 2, 10);
    b.put('dome7', 20, 8);
    const [, , , west] = portTiles('dome7', 20, 8);
    b.line('pipe', 5, west.y, west.x, west.y);
    expect(west.y).toBe(11);
    const to = () => pipedTo(b.pieces(), (k) => k === '8,12').get('20,8');
    expect(to()).toEqual({ pipe: true, air: true, water: false });
    // (a tank of something else, then one for water)
    b.put('tank', 14, 12);
    expect(to()!.water).toBe(false);
    b.put('tank', 8, 12);
    expect(to()).toEqual({ pipe: true, air: true, water: true });
    // (cut)
    expect(b.click('bulldozer', 6, west.y).ok).toBe(true);
    expect(to()).toEqual({ pipe: true, air: false, water: true });
  });
  it('goes on over the seam of a base’s plots, and stops where its land does', () => {
    const b = base();
    b.put('airplant', CHUNK - 6, 10);
    b.put('dome7', CHUNK + 4, 8);
    b.line('pipe', CHUNK - 3, 11, CHUNK + 3, 11);
    const on = (...plots: [number, number][]) => pipePieces(b.world as never, landOf(plots));
    const whole = [{ plants: [`${CHUNK - 6},10`], domes: [`${CHUNK + 4},8`] }];
    expect(on([0, 0], [1, 0])).toMatchObject(whole);
    expect(on([1, 0], [0, 0]), 'whichever was first').toMatchObject(whole);
    // (in an L: the box's fourth corner isn't its land)
    expect(on([0, 0], [1, 0], [0, 1])).toMatchObject(whole);
    expect(on([0, 0], [0, 1])).toMatchObject([{ plants: [`${CHUNK - 6},10`], domes: [] }]);
    expect(
      landOf([
        [0, 0],
        [1, 0],
        [0, 1],
      ]).at(CHUNK, CHUNK),
    ).toBe(-1);
  });
  it('doesn’t join pipe it crosses nothing with: a crossing leads only straight on', () => {
    const b = base();
    b.put('airplant', 2, 10);
    b.click('wire', 6, 11);
    b.world.set(6, 11, LHPOWER | CONDBIT);
    expect(b.click('pipe', 6, 11).ok, 'north-south over it').toBe(true);
    b.line('pipe', 5, 11, 5, 11);
    expect(b.pieces().map((p) => p.plants)).toEqual([['2,10']]);
    expect(b.kind(5, 11)).toBe(PIPEBASE + 8);
  });
  it('is shared by the room each dome has, no more than there is, and Earth’s stays counted', () => {
    const dome = (air: number) => ({ id: 'dome7' as const, life: { ...newDomeLife(), stock: { air: kept(air), water: kept(), food: kept() } } });
    const holds = domeHolds('dome7', 'air');
    const two = [dome(holds - 1_000), dome(holds - 3_000)];
    const left = fillDomes(kept(2_000, 500), 'air', two);
    expect(left).toEqual(kept());
    expect(two.map((d) => d.life.stock.air.kg)).toEqual([holds - 500, holds - 1_500]);
    expect(two[0].life.stock.air.earth + two[1].life.stock.air.earth).toBeCloseTo(500, 6);
    const rest = fillDomes(kept(9_000), 'air', two);
    expect(rest.kg).toBeCloseTo(7_000, 6);
    expect(two.map((d) => d.life.stock.air.kg)).toEqual([holds, holds]);
  });
});
