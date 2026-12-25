// A farm's rules (shared/src/farm.ts): what a year brings, what the tractors do to the crops they cross, the land, the
// market; and its tiles on the map (farmtiles.ts).
import { describe, it, expect } from 'vitest';
import {
  CROPS,
  CROP_INDEX,
  Cover,
  DIRT,
  FARM_COST,
  FARM_FIELDS_MAX,
  FARM_N,
  FARM_W,
  FARM_YEAR,
  Farm,
  FarmGround,
  FarmTiles,
  LASTFIELD,
  LOMASK,
  LOT_H,
  LOT_W,
  TRACKBASE,
  bytes64,
  describeField,
  farmFails,
  farmPlace,
  farmStart,
  fieldTile,
  from64,
  isFieldId,
  isRoad,
  isTrack,
  lotTiles,
  newFarm,
  type FarmStep,
} from '@globalcity/shared';

const place = farmPlace(26, 42.8, -80.4);
/** A farm on dry ground: lot 5, its house in the lot's top right corner. */
function make(money = 400_000, seed = 7, p = place): Farm {
  const ground = new FarmGround(() => false, 1000, 3000);
  const { s, t } = newFarm(ground, p, 5, { x: 2 * LOT_W - 5, y: LOT_H }, 75, seed, money);
  return new Farm(s, t, ground, p, new Uint8Array(FARM_N));
}
const box = (f: Farm, plan: FarmStep[], x0: number, y0: number, x1: number, y1: number) => {
  const { tiles, cost } = f.boxed(x0, y0, x1, y1);
  const fl = f.layOut(tiles, cost)!;
  f.setPlan(fl, plan);
  return fl;
};
const run = (f: Farm, days: number, each?: () => void): void => {
  for (let d = 0; d < days; d++) {
    f.step(f.s.day + 1);
    each?.();
  }
};

describe('a year on a farm', () => {
  it('sows a field, brings the crop in and sells it, and goes on to the next year of its plan', () => {
    const f = make();
    const fl = box(f, ['wheat', 'clover'], LOT_W, LOT_H + 4, LOT_W + 9, LOT_H + 7);
    let sown = 0;
    run(f, FARM_YEAR - 75 + 1, () => (sown = Math.max(sown, f.land.filter((i) => f.t.crop[i]).length)));
    expect(sown).toBe(40);
    expect(fl.log).toHaveLength(1);
    expect(fl.log[0].crop).toBe('wheat');
    expect(fl.log[0].perHa).toBeGreaterThan(1);
    expect(fl.at).toBe(1);
    expect(f.s.years).toHaveLength(1);
  });

  it('is the same farm for the same seed', () => {
    const [a, b] = [make(), make()];
    for (const f of [a, b]) {
      box(f, ['potato', 'wheat'], LOT_W, LOT_H, LOT_W + 9, LOT_H + 7);
      run(f, 500);
    }
    expect(a.s).toEqual(b.s);
    expect(a.t.water).toEqual(b.t.water);
  });

  it('keeps what it keeps bounded, however long it runs', () => {
    const f = make();
    box(f, ['wheat', 'canola', 'clover'], LOT_W, LOT_H, LOT_W + 9, LOT_H + 7);
    run(f, FARM_YEAR * 50, () => (f.s.money = 400_000));
    expect(f.s.years.length).toBeLessThanOrEqual(40);
    expect(f.s.news.length).toBeLessThanOrEqual(12);
    expect(Math.max(...f.s.prices.map((p) => p.length))).toBeLessThanOrEqual(60);
    expect(f.s.fields[0].log.length).toBeLessThanOrEqual(6);
    expect(f.s.tractors[0].trail.length).toBeLessThan(200);
    expect(f.s.tractors[0].way.length).toBeLessThan(200);
  });

  it('can last anywhere but in the cold, and in a desert only by water', () => {
    expect(farmFails(place, false)).toBe(null);
    expect(farmFails(farmPlace(26, 60, 25), false)).toBe(null); // Helsinki
    for (const pump of [false, true]) expect(farmFails(farmPlace(27, 65, 130), pump)).toBe('cold');
    const sahara = farmPlace(4, 25, 10);
    expect(farmFails(sahara, false)).toBe('dry');
    expect(farmFails(sahara, true)).toBe(null);
  });

  it('pays no upkeep before its first spring', () => {
    const made = (day: number, days: number, p = place): number => {
      const ground = new FarmGround(() => false, 1000, 3000);
      const { s, t } = newFarm(ground, p, 5, { x: 2 * LOT_W - 5, y: LOT_H }, day, 7, 100_000);
      const f = new Farm(s, t, ground, p, new Uint8Array(FARM_N));
      run(f, days);
      return Math.round(s.money - 100_000);
    };
    const year = FARM_YEAR * 3;
    expect(made(year + 142, FARM_YEAR + 60 - 142), 'from May to the end of February').toBe(0);
    expect(made(year + 142, FARM_YEAR + 60 - 142 + 90), 'and from March on').toBe(-FARM_COST.keep / 4);
    expect(made(year + 75, 90), 'begun in time to sow').toBe(-FARM_COST.keep / 4);
    expect(made(year + 200, 41, farmPlace(15, -34.6, -58.4)), 'in the south until September').toBeGreaterThan(-200);
  });

  it('knows the month a field is sown next', () => {
    const f = make();
    const wheat = box(f, ['wheat', 'rest', 'corn'], LOT_W, LOT_H + 4, LOT_W + 9, LOT_H + 7);
    expect(f.nextSown(wheat)).toBe(3); // (March is still under 5 degC there)
    run(f, 100);
    expect(f.nextSown(wheat), 'corn, two years on').toBe(4);
    f.setPlan(wheat, ['rest']);
    expect(f.nextSown(wheat)).toBeNull();
  });

  it('has its summer half a year later south of the equator', () => {
    const south = farmPlace(15, -34.6, -58.4);
    expect(south.south).toBe(true);
    expect(south.temp[0]).toBeGreaterThan(south.temp[6]);
    const f = make(400_000, 7, south);
    box(f, ['wheat'], LOT_W, LOT_H, LOT_W + 5, LOT_H + 7);
    const months = new Set<number>();
    let had = 0;
    run(f, FARM_YEAR * 2, () => {
      const n = f.land.filter((i) => f.t.crop[i]).length;
      if (n > had) months.add(Math.floor((f.s.day % FARM_YEAR) / 30));
      had = n;
    });
    // (sown from September to December)
    expect(
      [...months].every((m) => m >= 7),
      [...months].join(),
    ).toBe(true);
    expect(months.size).toBeGreaterThan(0);
  });
});

describe('tractors', () => {
  /** Two fields one behind the other, the far one reached only through the near one, or round it by `lane`. */
  const layout = (lane: Cover | null): { f: Farm; crushed: number } => {
    const f = make();
    const near = box(f, ['wheat'], LOT_W + (lane === null ? 0 : 1), LOT_H + 4, 2 * LOT_W - 1, LOT_H + 5);
    box(f, ['potato'], LOT_W, LOT_H + 6, 2 * LOT_W - 1, LOT_H + 7);
    if (lane === Cover.Track) for (let y = LOT_H + 3; y < LOT_H + 6; y++) f.cover[y * FARM_W + LOT_W] = Cover.Track;
    let crushed = 0;
    run(
      f,
      FARM_YEAR - 80,
      () =>
        (crushed = Math.max(
          crushed,
          f.tiles(near).reduce((n, i) => n + f.t.worn[i], 0),
        )),
    );
    return { f, crushed };
  };
  it('crush a growing crop they have to cross, and go round it when they can', () => {
    expect(layout(null).crushed).toBeGreaterThan(0);
    expect(layout(Cover.Open).crushed).toBe(0);
    expect(layout(Cover.Track).crushed).toBe(0);
  });

  it('work apart, and drive at a pace one can follow', () => {
    const f = make();
    box(f, ['wheat'], LOT_W, LOT_H + 4, 2 * LOT_W - 1, 2 * LOT_H - 1);
    f.s.money = 1e7;
    for (let k = 0; k < 2; k++) expect(f.buyTractor()).toBe(true);
    let together = 0,
      fastest = 0;
    run(f, FARM_YEAR, () => {
      const at = f.s.tractors.filter((t) => t.tile >= 0 && (t.job === 'sow' || t.job === 'cut')).map((t) => [t.tile % FARM_W, Math.floor(t.tile / FARM_W)]);
      if (at.length > 1) together++;
      at.forEach(([x, y], k) => at.slice(k + 1).forEach(([a, b]) => expect(Math.abs(a - x) > 3 || Math.abs(b - y) > 2).toBe(true)));
      for (const t of f.s.tractors)
        t.trail.slice(1).forEach(([x, y, z], k) => {
          const [a, b, c] = t.trail[k];
          fastest = Math.max(fastest, (Math.abs(x - a) + Math.abs(y - b)) / Math.max(0.01, z - c));
        });
    });
    expect(together).toBeGreaterThan(2);
    expect(fastest).toBeLessThan(3);
  });

  it('do no harm on the tile they work', () => {
    const f = make();
    box(f, ['wheat'], LOT_W, LOT_H + 3, LOT_W + 3, LOT_H + 4);
    run(f, 120);
    expect(f.land.every((i) => f.t.worn[i] === 0)).toBe(true);
  });
});

describe('the land and its money', () => {
  it('has fields only on its own free land', () => {
    const f = make();
    const all = f.boxed(0, 0, FARM_W - 1, FARM_W - 1).tiles;
    // (its lot but for the house)
    expect(all).toHaveLength(LOT_W * LOT_H - 12);
    expect(all.every((i) => f.owns(i) && !f.built[i])).toBe(true);
    f.layOut(all, 0);
    expect(f.boxed(0, 0, FARM_W - 1, FARM_W - 1).tiles).toHaveLength(0);
  });

  it('buys only lots beside its own, and nothing it can’t pay', () => {
    const f = make();
    expect(f.canBuyLot(5)).toBe(false);
    expect(f.canBuyLot(7)).toBe(false);
    expect(f.canBuyLot(-1)).toBe(false);
    expect(f.canBuyLot(4)).toBe(true);
    expect(f.buyLot(4)).toBe(true);
    expect(f.s.money).toBe(400_000 - FARM_COST.lot);
    f.s.money = 10;
    expect(f.buyLot(6)).toBe(false);
    expect(f.buyTractor()).toBe(false);
    expect(f.build('silo', LOT_W, LOT_H)).toBe(false);
    expect(f.s.money).toBe(10);
  });

  it('never has more fields than it can number', () => {
    const f = make();
    for (let k = 0; k < FARM_FIELDS_MAX + 5; k++) f.layOut([(LOT_H + Math.floor(k / LOT_W)) * FARM_W + LOT_W + (k % LOT_W)], 0);
    expect(f.s.fields).toHaveLength(FARM_FIELDS_MAX);
  });

  it('stores what isn’t sold at once, and gets less for each tonne of a big load', () => {
    const f = make();
    const k = CROP_INDEX.wheat;
    f.s.auto[k] = false;
    box(f, ['wheat'], LOT_W, LOT_H, LOT_W + 7, LOT_H + 7);
    run(f, FARM_YEAR - 90);
    expect(f.s.stock[k]).toBeGreaterThan(20);
    expect(f.stored()).toBeLessThanOrEqual(f.room() + 1e-6);
    expect(f.worth(k, 200)).toBeLessThan(200 * f.price(k));
    const [had, was] = [f.s.stock[k], f.s.money];
    f.sell(k, 1e9);
    expect(f.s.stock[k]).toBe(0);
    expect(f.s.money - was).toBeLessThan(had * CROPS[k].price * 3);
  });

  it('starts where there is room for a house and a lot of land', () => {
    const dry = new FarmGround(() => false, 0, 0),
      sea = new FarmGround((x) => x < 40, 0, 0);
    expect(farmStart(dry, new Uint8Array(FARM_N), 20, 12)!.lot).toBe(5);
    expect(farmStart(new FarmGround(() => true, 0, 0), new Uint8Array(FARM_N), 20, 12)).toBeNull();
    const s = farmStart(sea, new Uint8Array(FARM_N), 2, 2)!;
    expect(s.home.x).toBeGreaterThanOrEqual(40);
  });
});

describe('a farm on the map', () => {
  it('has tile kinds of its own, no city’s', () => {
    const t = new FarmTiles();
    t.field[0] = 13;
    const seen = new Set<number>();
    for (let crop = 0; crop <= CROPS.length; crop++)
      for (const grown of [0, 0.1, 0.3, 0.5, 0.8, 1])
        for (const worn of [0, 1, 9]) {
          t.crop[0] = crop;
          t.grown[0] = grown;
          t.worn[0] = worn;
          const kind = fieldTile(t, 0, 200, DIRT);
          seen.add(kind);
          expect(isFieldId(kind)).toBe(true);
          expect(kind & LOMASK).toBe(kind);
          expect(isRoad(kind) || isTrack(kind)).toBe(false);
          expect(describeField(kind).field).toBe(13 & 7);
        }
    expect(seen.size).toBe(3 + CROPS.length * 18);
    expect(LASTFIELD).toBeLessThan(65536);
    for (let m = 0; m < 16; m++) expect(isTrack(TRACKBASE + m) && !isRoad(TRACKBASE + m)).toBe(true);
  });

  it('sends its bytes lot by lot', () => {
    const tiles = lotTiles([5, 0]);
    expect(tiles).toHaveLength(2 * LOT_W * LOT_H);
    expect(tiles[0]).toBe(LOT_H * FARM_W + LOT_W);
    const b = Uint8Array.from([0, 1, 128, 255]);
    expect(from64(bytes64(b))).toEqual(b);
  });
});
