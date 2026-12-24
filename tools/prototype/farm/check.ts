// Farms played by simple rules, to see what pays: npx tsx tools/prototype/farm/check.ts [years] [farms] [place]
import { CROPS, Farm, PLACES, TICKS, YEAR, start, type Step } from './sim.ts';

const YEARS = Number(process.argv[2] ?? 12),
  RUNS = Number(process.argv[3] ?? 6);
const PLANS: Record<string, Step[]> = {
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
for (const p of PLACES.filter((q) => !process.argv[4] || q.id === process.argv[4])) {
  console.log(`\n${p.name}`);
  for (const [name, plan] of Object.entries(PLANS)) {
    const made: number[] = [],
      per: Record<string, number[]> = {};
    let ms = 0;
    for (let r = 0; r < RUNS; r++) {
      const f = new Farm(start(p.id, 1000 + r * 77)),
        s = f.s;
      s.money = 400_000;
      // the first lot in vertical strips, one for each step of the plan
      const x0 = (p.lot % 4) * 11,
        y0 = Math.floor(p.lot / 4) * 7;
      plan.forEach((_, k) => {
        const a = x0 + Math.round((11 * k) / plan.length),
          b = x0 + Math.round((11 * (k + 1)) / plan.length) - 1;
        const { tiles } = f.boxed(a, y0, b, y0 + 6);
        const fl = f.layOut(tiles, 0);
        if (fl) {
          fl.plan = [...plan];
          fl.at = k;
        }
      });
      const t0 = Date.now();
      for (let t = 0; t < YEARS * YEAR * TICKS; t++) {
        f.step();
        // never short of money: this is about what the land gives
        if (s.t % (YEAR * TICKS) === 1) s.money = s.opened = 400_000;
      }
      ms += Date.now() - t0;
      for (const y of s.years.slice(1)) made.push(y.made);
      for (const fl of s.fields) for (const l of fl.log) (per[l.crop] ??= []).push(l.perHa);
    }
    const mean = (a: number[]) => a.reduce((x, y) => x + y, 0) / a.length;
    const sd = Math.sqrt(mean(made.map((m) => (m - mean(made)) ** 2)));
    console.log(
      name.padEnd(28),
      `$${Math.round(mean(made) / 1000)}k/yr`.padStart(10),
      `±${Math.round(sd / 1000)}k`.padStart(7),
      `worst ${Math.round(Math.min(...made) / 1000)}k`.padStart(12),
      ' ',
      Object.entries(per)
        .map(([c, v]) => `${c} ${mean(v).toFixed(1)}/${CROPS.find((k) => k.id === c)?.best}`)
        .join('  '),
      ` ${Math.round(ms / RUNS / YEARS)}ms/yr`,
    );
  }
}
