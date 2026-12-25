// A farm's cows (shared/src/farm.ts tend): what they eat, what they give, and what they do to the land.
import { describe, it, expect } from 'vitest';
import {
  ANIMALS,
  CROP_INDEX,
  FARM_COST,
  FARM_N,
  Farm,
  FarmGround,
  LOT_H,
  LOT_W,
  farmCover,
  farmPlace,
  fieldTile,
  Cover,
  newFarm,
  pastureOf,
} from '@globalcity/shared';

const [cow] = ANIMALS,
  CLOVER = CROP_INDEX.clover;
/** A farm in July with a barn in its lot's corner, and a pasture `wide` tiles wide. */
function make(wide: number, cows: number): Farm {
  const place = farmPlace(26, 42.8, -80.4),
    ground = new FarmGround(() => false, 1000, 3000);
  const { s, t } = newFarm(ground, place, 5, { x: 2 * LOT_W - 5, y: LOT_H }, 180, 7, 1e6);
  const f = new Farm(s, t, ground, place, new Uint8Array(FARM_N));
  expect(f.build('cowbarn', LOT_W, LOT_H)).toBe(true);
  if (wide) {
    const { tiles, cost } = f.boxed(LOT_W, LOT_H + 3, LOT_W + wide - 1, LOT_H + 7, true);
    expect(cost).toBe(tiles.length * FARM_COST.pasture);
    expect(f.layOut(tiles, cost, undefined, true)!.pasture).toBe(true);
  }
  if (cows) expect(f.buyAnimals(0, cows)).toBe(true);
  s.temp = s.week = 20;
  return f;
}
const run = (f: Farm, days: number, each?: () => void): void => {
  for (let d = 0; d < days; d++) {
    f.step(f.s.day + 1);
    each?.();
  }
};
const grass = (f: Farm): number => f.land.reduce((n, i) => n + (f.fenced[i] ? f.t.grown[i] : 0), 0);

describe('cows', () => {
  it('live in a barn, no more than it holds, and sell for less than they cost', () => {
    const f = make(0, cow.holds - 5);
    expect(f.buyAnimals(0, 10)).toBe(false);
    expect(f.buyAnimals(0, 5)).toBe(true);
    const was = f.s.money;
    f.sellAnimals(0, 10);
    expect(f.s.money - was).toBe(10 * cow.back);
    expect(cow.back).toBeLessThan(cow.price);
    f.raze(f.s.buildings[1]);
    expect(f.s.herds[0].n).toBe(0);
    expect(f.s.money - was).toBe(cow.holds * cow.back);
  });

  it('live on grass in summer, and leave a small pasture bare till it is rested', () => {
    const f = make(12, 20);
    f.s.stock[CLOVER] = 10;
    run(f, 30);
    expect(f.s.stock[CLOVER]).toBe(10);
    expect(f.s.herds[0].at).toBe(1);
    const small = make(3, 100);
    run(small, 60);
    const kind = (i: number): number => pastureOf(fieldTile(small.t, i, small.ground.holds[i], 0, true));
    const meadow = small.land.filter((i) => small.fenced[i]);
    expect(meadow.some((i) => kind(i) === 2)).toBe(true);
    const bare = grass(small);
    small.sellAnimals(0, 100);
    run(small, 60);
    expect(grass(small)).toBeGreaterThan(2 * bare);
    expect(small.s.herds[0].at).toBe(0);
  });

  it('move to the next pasture while one is short', () => {
    const f = make(2, 100);
    const { tiles } = f.boxed(LOT_W + 2, LOT_H + 3, LOT_W + 3, LOT_H + 7, true);
    f.layOut(tiles, 0, undefined, true);
    const on = new Set<number>();
    run(f, 80, () => on.add(f.s.herds[0].at));
    expect(on).toContain(1);
    expect(on).toContain(2);
  });

  it('eat the clover from the store first when there is no grass, then feed that is bought', () => {
    const f = make(0, 100);
    f.s.stock[CLOVER] = 20;
    const need = (100 * cow.eats) / 360;
    run(f, 1);
    expect(f.s.stock[CLOVER]).toBeCloseTo(20 - need);
    let last = f.s.money;
    const spent: number[] = [];
    run(f, 20, () => {
      spent.push(last - f.s.money);
      last = f.s.money;
    });
    expect(f.s.stock[CLOVER]).toBe(0);
    expect(spent[19], 'dearer once it is gone').toBeGreaterThan(spent[0] + need * 100);
  });

  it('give less milk when hungry, then none, and never die', () => {
    const f = make(0, 100),
      full = f.gives(0);
    expect(full).toBeCloseTo((100 * cow.makes) / 360);
    f.s.money = -200_000;
    const milk: number[] = [];
    run(f, 60, () => milk.push(f.gives(0)));
    expect(milk[4]).toBeLessThan(full);
    expect(milk[4]).toBeGreaterThan(0);
    expect(milk[59]).toBe(0);
    expect(f.s.herds[0].n).toBe(100);
    f.s.money = 1e6;
    run(f, 60);
    expect(f.gives(0)).toBeCloseTo(full, 1);
  });

  it('push the price of milk down the more of it there is', () => {
    const f = make(0, 100);
    for (let k = 1; k < 4; k++) f.build('cowbarn', LOT_W + 3 * k, LOT_H + 3);
    const mean = (n: number): number => {
      f.s.money = 1e7;
      f.buyAnimals(0, n);
      let sum = 0;
      run(f, 720, () => (sum += f.herdPrice(0) / 720));
      return sum;
    };
    const few = mean(0);
    expect(mean(300)).toBeLessThan(few * 0.95);
  });

  it('dung the fields round their barn', () => {
    const food = (cows: number): number => {
      const f = make(0, cows);
      const fl = f.layOut(f.boxed(LOT_W + 4, LOT_H + 3, LOT_W + 9, LOT_H + 7).tiles, 0)!;
      f.setPlan(fl, ['rest']);
      for (const i of f.land) f.t.food[i] = 40;
      run(f, 60);
      return f.tiles(fl).reduce((n, i) => n + f.t.food[i], 0) / 30;
    };
    expect(food(100)).toBeGreaterThan(food(0) + 10);
  });

  it('have a pasture that is no field: nothing is sown or harvested there, and a farm sees it as open land', () => {
    const f = make(12, 10);
    run(f, 700);
    expect(f.land.every((i) => !f.fenced[i] || !f.t.crop[i])).toBe(true);
    expect(f.s.fields[0].log).toHaveLength(0);
    expect(
      farmCover(
        fieldTile(
          f.t,
          f.land.find((i) => f.fenced[i])!,
          100,
          0,
          true,
        ),
      ),
    ).toBe(Cover.Open);
  });
});
