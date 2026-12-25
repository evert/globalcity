// Farms played by simple rules, to see what pays: npx tsx tools/prototype/farm/check.ts [years] [farms] [place] [game] [layouts]
// They go by the game's own rules (shared/src/farm.ts) on open ground; the climates are the prototype's three places
// (PLACES in sim.ts), or with `game` the ones the game works out for them (farmclimate.ts).
// With `sizes`: farms of 1, 3, 6 and 12 lots run sensibly (tracks, tractors, silos, sold in parts), and what the next lot costs.
// (LOTS=3: only that size)
// With `stages`: one lot from the first day with its own money, using what is open to it: the year each stage opens; and a
// farm $70k in debt after a silo, before its first harvest: when it is out of debt.
// With `layouts`: strips side by side, the same with a gap between them, and with dirt track in the gaps.
import {
  CROPS,
  CROP_INDEX,
  Cover,
  FARM_COST,
  FARM_N,
  FARM_W,
  FARM_YEAR,
  Farm,
  FarmGround,
  LOT_H,
  LOT_W,
  farmPlace,
  newFarm,
  type FarmPlace,
  type FarmStep,
} from '@globalcity/shared';
import { PLACES } from './sim.ts';

const YEARS = Number(process.argv[2] ?? 12),
  RUNS = Number(process.argv[3] ?? 6),
  only = process.argv[4],
  layouts = process.argv.includes('layouts'),
  sizes = process.argv.includes('sizes');
const PLANS: Record<string, FarmStep[]> = {
  wheat: ['wheat'],
  canola: ['canola'],
  corn: ['corn'],
  soy: ['soy'],
  potato: ['potato'],
  clover: ['clover'],
  'corn-soy': ['corn', 'soy'],
  'wheat-canola': ['wheat', 'canola'],
  'wheat-canola-clover': ['wheat', 'canola', 'clover'],
  'potato-wheat': ['potato', 'wheat'],
  'potato-wheat-clover': ['potato', 'wheat', 'clover'],
  'potato-corn-soy-wheat': ['potato', 'corn', 'soy', 'wheat'],
  'potato-wheat-soy': ['potato', 'wheat', 'soy'],
  'potato-canola-clover-wheat': ['potato', 'canola', 'clover', 'wheat'],
};
const GAME: Record<string, FarmPlace> = {
  norfolk: farmPlace(26, 42.8, -80.4),
  flevoland: farmPlace(15, 52.5, 5.6),
  saskatoon: farmPlace(26, 52.1, -106.7, 0.35),
};
const mean = (a: number[]): number => a.reduce((x, y) => x + y, 0) / (a.length || 1);
/** its lot, the second across of the second row of lots */
const X = LOT_W,
  Y = LOT_H,
  LOT = 5;

/** Sell what is stored a part at a time, while the price is near normal; what is left goes before the next harvest. */
function sellParts(f: Farm): void {
  const { s } = f,
    d = f.season();
  CROPS.forEach((c, k) => {
    if (s.stock[k] <= 0 || (c.id === 'clover' && s.herds[0].n)) return;
    if (d > 170 && d < 200) f.sell(k);
    else if (f.price(k) > c.price * 0.93) f.sell(k, Math.max(20, 60 * c.best));
  });
}
function play(name: string, place: FarmPlace, setUp: (f: Farm) => void, daily?: (f: Farm) => void): number {
  const made: number[] = [],
    per: Record<string, number[]> = {};
  let ms = 0,
    ways = 0,
    worn = 0;
  for (let r = 0; r < RUNS; r++) {
    // (each farm on ground of its own)
    const ground = new FarmGround(() => false, 1000 + r * 640, 3000);
    const { s, t } = newFarm(ground, place, LOT, { x: X + LOT_W - 5, y: Y }, 75, 1000 + r * 77, 400_000);
    const f = new Farm(s, t, ground, place, new Uint8Array(FARM_N));
    setUp(f);
    const t0 = performance.now();
    for (let d = 76; d < YEARS * FARM_YEAR + 76; d++) {
      f.step(d);
      daily?.(f);
      if (d % FARM_YEAR === 230) worn += f.land.reduce((n, i) => n + t.worn[i], 0);
      // never short of money: this is about what the land gives
      if (d % FARM_YEAR === 0) s.money = s.opened = 400_000 * s.lots.length;
    }
    ms += performance.now() - t0;
    ways += f.searches;
    for (const y of s.years.slice(1)) made.push(y.made);
    for (const fl of s.fields) for (const l of fl.log) (per[l.crop] ??= []).push(l.perHa);
  }
  const sd = Math.sqrt(mean(made.map((m) => (m - mean(made)) ** 2)));
  console.log(
    name.padEnd(34),
    `$${Math.round(mean(made) / 1000)}k/yr`.padStart(10),
    `±${Math.round(sd / 1000)}k`.padStart(7),
    `(mean ±${Math.round(sd / Math.sqrt(made.length) / 1000)}k)`.padStart(12),
    `worst ${Math.round(Math.min(...made) / 1000)}k`.padStart(12),
    ' ',
    Object.entries(per)
      .map(([c, v]) => `${c} ${mean(v).toFixed(1)}/${CROPS.find((k) => k.id === c)?.best}`)
      .join('  '),
    ` ${(ms / RUNS / YEARS).toFixed(1)}ms/yr`,
    layouts ? ` ${Math.round(ways / RUNS / YEARS)} ways/yr, driven over ${Math.round(worn / RUNS / YEARS)}` : '',
  );
  return mean(made);
}
const LOTS: Record<number, number[]> = { 1: [5], 3: [5, 6, 9], 6: [5, 6, 9, 10, 13, 14], 12: [5, 4, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15] };
/** Farm `f` after `setUp`, with its last `half` half lots fenced and `barns` barns of cows on them; clover is kept for them. */
const withCows =
  (setUp: (f: Farm) => void, half: number, barns: number) =>
  (f: Farm): void => {
    setUp(f);
    const last = f.s.fields.filter((_, k) => half * 2 > f.s.fields.length || k % 4 >= 2).slice(-half);
    f.s.money = 1e8;
    for (const q of last) {
      const tiles = f.tiles(q);
      f.takeOut(tiles);
      f.layOut(tiles, 0, undefined, true);
    }
    // (each in a corner of the first pasture with room)
    for (let k = 0; k < barns; k++) {
      for (const tiles of f.pastures.values())
        if (tiles.some((i) => f.fenced[i] && f.fenced[i + 2] && f.build('cowbarn', i % FARM_W, Math.floor(i / FARM_W)))) break;
    }
    f.buyAnimals(0, 100 * barns);
    f.s.auto[CROP_INDEX.clover] = false;
    f.s.money = f.s.opened = 400_000 * f.s.lots.length;
    f.s.invested = 0;
  };
/** `n` lots: two fields a lot, a track down each lot's west side, along the row below the house and into each lot. */
function farmOf(n: number, tractors: number, silos: number, plan: FarmStep[]) {
  return (f: Farm): void => {
    f.s.lots = [...LOTS[n]];
    f.lay();
    f.s.money = 1e8;
    while (f.s.tractors.length < tractors) f.buyTractor();
    f.s.auto = CROPS.map(() => !silos);
    LOTS[n].forEach((l, k) => {
      const x0 = (l % 4) * LOT_W,
        y0 = Math.floor(l / 4) * LOT_H,
        lane = n > 1 ? 1 : 0;
      if (lane) {
        track(f, x0, y0, x0, y0 + LOT_H - 1);
        if (y0 === Y) track(f, x0, y0 + 3, x0 + LOT_W - 1, y0 + 3);
      }
      const parts = lane ? 2 : 4,
        w = (LOT_W - lane) / parts;
      for (let h = 0; h < parts; h++) {
        const fl = f.layOut(f.boxed(x0 + lane + Math.round(w * h), y0, x0 + lane + Math.round(w * (h + 1)) - 1, y0 + LOT_H - 1).tiles, 0);
        if (!fl) continue;
        f.setPlan(fl, plan);
        fl.at = (parts * (l % 4) + h + (n > 3 ? 1 : 0) * Math.floor(l / 4)) % plan.length; // (neighbours grow different crops)
      }
    });
    // (silos among the fields, by a lane)
    for (let k = 0; k < silos; k++) {
      const l = LOTS[n][Math.floor(((k + 1) * n) / silos) - 1];
      f.build('silo', (l % 4) * LOT_W + 1, Math.floor(l / 4) * LOT_H + 3);
    }
    f.s.money = f.s.opened = 400_000 * f.s.lots.length;
    f.s.invested = 0;
  };
}
/** what the next lot costs a farm of `n` lots */
function nextLot(n: number): number {
  const ground = new FarmGround(() => false, 1000, 3000),
    { s, t } = newFarm(ground, GAME.norfolk, LOT, { x: X + LOT_W - 5, y: Y }, 75, 1);
  s.lots = [...LOTS[n]];
  const f = new Farm(s, t, ground, GAME.norfolk, new Uint8Array(FARM_N));
  return f.lotPrice(Array.from({ length: 32 }, (_, l) => l).find((l) => f.canBuyLot(l))!);
}
function strips(f: Farm, plan: FarmStep[]): void {
  plan.forEach((_, k) => {
    const a = X + Math.round((LOT_W * k) / plan.length),
      b = X + Math.round((LOT_W * (k + 1)) / plan.length) - 1;
    const fl = f.layOut(f.boxed(a, Y, b, Y + LOT_H - 1).tiles, 0);
    if (!fl) return;
    f.setPlan(fl, plan);
    fl.at = k;
  });
}
const track = (f: Farm, x0: number, y0: number, x1: number, y1: number): void => {
  for (let y = y0; y <= y1; y++)
    for (let x = x0; x <= x1; x++) {
      const i = y * FARM_W + x;
      if (f.free(i) && !f.t.field[i]) f.cover[i] = Cover.Track;
    }
};

/** Each year's plans on four strips, from what is open; `poor`: a wheat and canola farm in debt, with a silo. */
function life(place: FarmPlace, seed: number, poor: boolean, river: boolean): { at: number[]; even: number; money: number[] } {
  const ground = new FarmGround((_, y) => river && y === Y + LOT_H, 1000 + seed * 640, 3000);
  const { s, t } = newFarm(ground, place, LOT, { x: X + LOT_W - 5, y: Y }, 75 + (place.south ? 180 : 0), 1000 + seed * 77);
  const f = new Farm(s, t, ground, place, new Uint8Array(FARM_N));
  if (poor) {
    f.build('silo', X + LOT_W - 7, Y);
    s.money = -70_000;
    f.reckon();
  }
  if (river) f.build('pump', X + LOT_W / 2, Y + LOT_H - 1);
  const start = poor ? (['wheat', 'canola'] as FarmStep[]) : (['wheat', f.opens('corn') ? 'corn' : 'canola', 'clover'] as FarmStep[]);
  strips(f, [start[0], start[1 % start.length], start[2 % start.length], start[0]]);
  s.fields.forEach((q, k) => {
    f.setPlan(q, start);
    q.at = k % start.length;
  });
  const at: number[] = [s.level],
    money: number[] = [];
  let even = -1;
  const day0 = s.day;
  for (let d = day0 + 1; d < day0 + 15 * FARM_YEAR; d++) {
    f.step(d);
    const year = (d - day0) / FARM_YEAR;
    while (at.length <= s.level) at.push(year);
    if (even < 0 && s.money > 0) even = year;
    if (f.season() !== 10) continue;
    money.push(s.money);
    const plan: FarmStep[] =
      f.opens('potato') && s.money > 150_000 ? ['potato', 'canola', 'clover', 'wheat'] : f.opens('canola') ? ['wheat', 'canola', 'clover'] : start;
    if (plan.length !== s.fields[0].plan.length || plan.some((c, k) => c !== s.fields[0].plan[k]))
      s.fields.forEach((q, k) => {
        f.setPlan(q, plan);
        q.at = k % plan.length;
      });
  }
  return { at, even, money };
}
if (process.argv.includes('stages')) {
  const mid = (a: number[]): string => {
    const v = [...a].sort((x, y) => x - y);
    return [0.1, 0.5, 0.9].map((q) => (v[Math.floor(q * v.length)] < 99 ? v[Math.floor(q * v.length)].toFixed(1) : 'later')).join(' / ');
  };
  const N = 20;
  for (const [name, place, river] of [
    ['good (Norfolk)', GAME.norfolk, false],
    ['cool (Flevoland)', GAME.flevoland, false],
    ['cold and dry (Saskatoon)', GAME.saskatoon, false],
    ['desert by water (Luxor)', farmPlace(4, 25.7, 32.6), true],
  ] as const) {
    const all = Array.from({ length: N }, (_, r) => life(place, r, false, river));
    console.log(`${name}: years to each stage, early / usual / late`);
    for (let k = 1; k < 5; k++) console.log(`  ${k}  ${mid(all.map((a) => a.at[k] ?? 99))}`);
    console.log(
      `  money after 1, 3, 10 years: ${[0, 2, 9].map((y) => Math.round(mean(all.map((a) => a.money[y])) / 1000) + 'k').join(', ')}; below -100k after 10: ${all.filter((a) => a.money[9] < -100_000).length} of ${N}`,
    );
    if (river) continue;
    const poor = Array.from({ length: N }, (_, r) => life(place, r, true, false));
    console.log(
      `  $70k in debt: out of it after ${mid(poor.map((a) => (a.even < 0 ? 99 : a.even)))} years; still in after 10: ${poor.filter((a) => a.money[9] < 0).length} of ${N}`,
    );
  }
}
for (const p of process.argv.includes('stages') ? [] : PLACES.filter((q) => !only || q.id === only)) {
  const place = process.argv.includes('game') ? GAME[p.id] : p;
  console.log(`\n${p.name}`);
  if (sizes) {
    if (process.argv.includes('cows')) {
      const plan = PLANS['potato-canola-clover-wheat'];
      for (const [n, tractors, silos, half, ...barns] of [
        [1, 1, 0, 0, 0],
        [1, 1, 0, 1, 1],
        [1, 1, 0, 2, 1, 2],
        [1, 1, 0, 3, 2, 3],
        [3, 2, 1, 2, 2, 3],
        [6, 4, 2, 4, 4, 6],
        [12, 6, 3, 8, 8, 12],
      ])
        for (const b of barns)
          play(
            `${n} lots, ${half} pastures, ${100 * b} cows`,
            place,
            half ? withCows(farmOf(n, tractors, silos, plan), half, b) : farmOf(n, tractors, silos, plan),
            sellParts,
          );
      continue;
    }
    for (const [n, silos, ...tractors] of [
      [1, 0, 1, 2],
      [3, 1, 2, 3],
      [6, 3, 4, 7],
      [12, 5, 9, 12],
    ]) {
      if (process.env.LOTS && Number(process.env.LOTS) !== n) continue; // (one size: they can be run side by side)
      const mid = tractors[0],
        four = PLANS['potato-canola-clover-wheat'],
        // (potatoes take a tractor's time: fewer on a big farm)
        eight: FarmStep[] = ['potato', 'wheat', 'canola', 'clover', 'wheat', 'canola'];
      const best = Math.max(
        ...tractors.map((k) => play(`${n} lots, ${k} tractors`, place, farmOf(n, k, silos, four), sellParts)),
        ...(n > 1 ? tractors.map((k) => play(`${n} lots, ${k} tractors, less potato`, place, farmOf(n, k, silos, eight), sellParts)) : []),
        ...(n > 1 ? [0.5, 1] : [1]).map((c) =>
          play(
            `${n} lots, ${mid} tractors, ${100 * n * c} cows`,
            place,
            withCows(farmOf(n, mid, silos, n > 3 ? eight : four), n * 2 * c, Math.round(n * c)),
            sellParts,
          ),
        ),
      );
      console.log(`   next lot $${nextLot(n) / 1000}k: ${(nextLot(n) / best).toFixed(2)} years`);
    }
    continue;
  }
  if (!layouts) {
    for (const [name, plan] of Object.entries(PLANS)) play(name, place, (f) => strips(f, plan));
    continue;
  }
  const plan = PLANS['potato-canola-clover-wheat'];
  for (const tractors of [1, 2]) {
    // four lots, 32 x 16: the house in the north, its fields in four strips, one behind the other
    const lay =
      (gap: number, tracks: boolean) =>
      (f: Farm): void => {
        f.s.lots.push(6, 9, 10);
        f.lay();
        while (f.s.tractors.length < tractors) {
          f.s.money += FARM_COST.tractor;
          f.buyTractor();
        }
        plan.forEach((_, k) => {
          const y0 = Y + 4 + Math.round(((12 + gap) * k) / 4),
            y1 = Y + 4 + Math.round(((12 + gap) * (k + 1)) / 4) - 1 - gap;
          const fl = f.layOut(f.boxed(X + gap, y0, X + 31, y1).tiles, 0);
          if (!fl) return;
          f.setPlan(fl, plan);
          fl.at = k;
          if (tracks && k < 3) track(f, X, y1 + 1, X + 31, y1 + gap);
        });
        if (tracks) {
          track(f, X, Y + 3, X, Y + 15);
          track(f, X, Y + 3, X + 31, Y + 3);
        }
      };
    const n = `${tractors} tractor${tractors > 1 ? 's' : ''}`;
    play(`side by side, ${n}`, place, lay(0, false));
    play(`lanes, ${n}`, place, lay(1, false));
    play(`lanes, track, ${n}`, place, lay(1, true));
  }
}
