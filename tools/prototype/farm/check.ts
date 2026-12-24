// Farms played by simple rules, to see what pays: npx tsx tools/prototype/farm/check.ts [years] [farms] [place] [game] [layouts]
// They go by the game's own rules (shared/src/farm.ts) on open ground; the climates are the prototype's three places
// (PLACES in sim.ts), or with `game` the ones the game works out for them (farmclimate.ts).
// With `layouts`: strips side by side, the same with a gap between them, and with dirt track in the gaps.
import {
  CROPS,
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
  layouts = process.argv.includes('layouts');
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

function play(name: string, place: FarmPlace, setUp: (f: Farm) => void): void {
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
      if (d % FARM_YEAR === 230) worn += f.land.reduce((n, i) => n + t.worn[i], 0);
      // never short of money: this is about what the land gives
      if (d % FARM_YEAR === 0) s.money = s.opened = 400_000;
    }
    ms += performance.now() - t0;
    ways += f.searches;
    for (const y of s.years.slice(1)) made.push(y.made);
    for (const fl of s.fields) for (const l of fl.log) (per[l.crop] ??= []).push(l.perHa);
  }
  const sd = Math.sqrt(mean(made.map((m) => (m - mean(made)) ** 2)));
  console.log(
    name.padEnd(28),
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

for (const p of PLACES.filter((q) => !only || q.id === only)) {
  const place = process.argv.includes('game') ? GAME[p.id] : p;
  console.log(`\n${p.name}`);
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
