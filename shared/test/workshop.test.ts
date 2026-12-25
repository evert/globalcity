// The workshop (workshop.ts): what a base's workshop makes out of steel and glass, and how fast.
import { describe, expect, it } from 'vitest';
import {
  CABLE,
  GOODS,
  MARS_BASE,
  MATERIAL_IDS,
  MODULE_IDS,
  MOON_BASE,
  ROOM_IDS,
  SHOP_TONNES_H,
  checkManifest,
  cleanManifest,
  defOf,
  isSteelWork,
  isShopId,
  madeDay,
  manifestTonnes,
  moduleKw,
  moduleMinWorkers,
  shopAhead,
  shopBack,
  shopBusy,
  shopMade,
  shopLeft,
  shopMakes,
  shopRows,
  shopTonnes,
  shopWork,
  type ShopItem,
} from '../src/index.ts';

const W = MARS_BASE;
const work = (queue: ShopItem[], goods: Record<string, number>, hours: number) => shopWork(queue, goods, hours, W);

describe('the workshop’s recipes', () => {
  it('weigh what they make: every module but the lander, the rooms of a dome, cable, track and pipe', () => {
    const modules = W.modules.filter((id) => id !== 'canister' && id !== 'lander');
    for (const id of modules) expect(shopTonnes(id, W), id).toBeCloseTo(defOf(id, W).tonnes, 9);
    expect(shopTonnes('cable', W)).toBeCloseTo(CABLE.tonnesPerTile, 9);
    expect(shopMakes(W)).toEqual([...modules, ...ROOM_IDS, 'cable', 'track', 'pipe']);
    expect(isShopId('rover', W)).toBe(false);
    expect(isShopId('canister', W)).toBe(false);
    for (const id of MATERIAL_IDS) expect(shopMakes(W).some((m) => W.recipes[m]![id] > 0)).toBe(true);
  });
  it('are Mars’s only: no workshop, and nothing made, on the Moon', () => {
    expect(shopMakes(MOON_BASE)).toEqual([]);
    expect(MODULE_IDS).not.toContain('workshop');
    expect(MOON_BASE.modules).not.toContain('workshop');
  });
});

describe('the workshop as a module', () => {
  it('is 4x4 and 12 t, runs with 2 workers on 30 kW, and is shut down first, after what makes steel', () => {
    const d = defOf('workshop', W);
    expect([d.w, d.h, d.tonnes, d.workers, moduleMinWorkers('workshop', W), moduleKw('workshop', 2, W)]).toEqual([4, 4, 12, 2, 2, 30]);
    expect(W.shedOrder.filter((id) => !isSteelWork(id))[0]).toBe('workshop');
  });
  it('and its materials fly by the whole tonne, within the rocket’s payload', () => {
    expect(manifestTonnes({ steel: 7, glass: 3, water: 1000 }, 0, W)).toBeCloseTo(11, 9);
    expect(checkManifest({ steel: 18, workshop: 1 }, 0, undefined, W)).toBeNull();
    expect(checkManifest({ steel: 19, workshop: 1 }, 0, undefined, W)).not.toBeNull();
    expect(checkManifest({ steel: W.payloadT + 1 }, 0, undefined, W)).not.toBeNull();
    // (a full crew leaves 10 t)
    expect(checkManifest({ glass: 10 }, W.crewSeats, undefined, W)).toBeNull();
    expect(checkManifest({ glass: 11 }, W.crewSeats, undefined, W)).not.toBeNull();
    expect(cleanManifest({ steel: 2.5, glass: 4 }, W)).toEqual({ glass: 4 });
    expect(cleanManifest({ steel: 2, glass: 4 }, MOON_BASE)).toBeNull();
  });
});

describe('glass', () => {
  it('is made by industry, a tenth as much as steel', () => {
    expect(madeDay('glass', 1000)).toBe(10);
    expect(madeDay('glass', 1000)).toBe(madeDay('steel', 1000) / 10);
    expect([GOODS.glass.cityMax, GOODS.glass.terminalMax, GOODS.glass.startWith]).toEqual([250, 750, undefined]);
  });
});

describe('the queue', () => {
  const made = (q: ShopItem[]) => q.filter((i) => shopMade(i, W)).map((i) => i.id);
  it('puts an item’s materials in as it goes, and makes SHOP_TONNES_H an hour', () => {
    const r = work([{ id: 'habitat' }, { id: 'solar' }], { steel: 10, glass: 1 }, 1);
    expect(r).toEqual({ queue: [{ id: 'habitat', done: SHOP_TONNES_H }, { id: 'solar' }], goods: { steel: 8, glass: 1 } });
    // twenty tiles of cable: half an hour, a tonne of steel
    const line: ShopItem[] = Array.from({ length: 20 }, () => ({ id: 'cable' }));
    const c = work(line, { steel: 1 }, 0.5);
    expect(made(c.queue)).toHaveLength(20);
    expect(c.goods).toEqual({});
    expect(made(work(line, { steel: 1 }, 0.4).queue)).toHaveLength(16);
  });
  it('makes what it can of each, its steel first, and goes past one that waits', () => {
    const r = work([{ id: 'solar' }, { id: 'solar' }, { id: 'store' }], { steel: 9, glass: 1.5 }, 100);
    expect(made(r.queue)).toEqual(['solar', 'store']);
    expect(r.queue[1]).toEqual({ id: 'solar', done: 1 });
    expect(r.goods).toEqual({ steel: 6 });
    expect(shopAhead([{ id: 'dome7', done: 15 }, { id: 'store' }], { steel: 6, glass: 4 }, W)).toEqual([
      { can: 9, waits: 'glass' },
      { can: 1, waits: 'steel' },
    ]);
    // (more glass comes: it goes on)
    expect(made(work(r.queue, { glass: 0.5 }, 1).queue)).toHaveLength(3);
    expect(shopBusy(r.queue, r.goods, W)).toBe(false);
    expect(shopBusy([{ id: 'solar', done: 0.5 }], { steel: 9 }, W), 'its steel is in it: only glass').toBe(false);
    expect(shopBack({ id: 'habitat', done: 9.5 }, { steel: 1 }, W)).toEqual({ steel: 10, glass: 0.5 });
    expect(shopBusy([], { steel: 9 }, W)).toBe(false);
  });
  it('goes past one made that can’t stand yet, without taking for it again', () => {
    const r = work([{ id: 'store', done: 2 }, { id: 'store' }], { steel: 2 }, 0.5);
    expect(r).toEqual({
      queue: [
        { id: 'store', done: 2 },
        { id: 'store', done: 1 },
      ],
      goods: { steel: 1 },
    });
    expect(shopBusy([{ id: 'store', done: 2 }], { steel: 9 }, W)).toBe(false);
  });
  it('loses nothing over many small steps', () => {
    let q: ShopItem[] = [{ id: 'tank' }, { id: 'solar' }, { id: 'lab' }],
      goods: Record<string, number> = { steel: 9, glass: 2 };
    for (let i = 0; i < 6 * 5.5; i++) {
      const r = work(q, goods, 1 / 6);
      q = r.queue;
      goods = r.goods;
    }
    expect(made(q)).toEqual(['tank', 'solar', 'lab']);
    expect(Object.values(goods).reduce((a, b) => a + b, 0)).toBeCloseTo(0, 9);
  });
  it('is short of what it still takes; a line of cable is one row', () => {
    expect(shopLeft([{ id: 'habitat', done: 1 }, { id: 'lab' }], { steel: 5, glass: 2 }, W)).toEqual({ steel: -10, glass: 0 });
    const c = (x: number, y: number) => ({ id: 'cable' as const, x, y, shop: true as const });
    const rows = shopRows([c(1, 1), c(2, 1), c(2, 2), { id: 'solar', x: 5, y: 5 }, { id: 'tank', x: 8, y: 8, shop: true }, c(9, 1), c(12, 1)]);
    expect(rows.map((r) => r.length)).toEqual([3, 1, 1, 1]);
  });
});
