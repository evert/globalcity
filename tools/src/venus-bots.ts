// Is Venus a fair puzzle? Bots that play it on the real map (docs/venus.md): npx tsx tools/src/venus-bots.ts [cities]
//   - whether every request can be done, and how many places and plans do it
//   - a learner, who knows what a mayor can see (heights, roughness, names, the smoke) and finds out the rest: how many
//     ships and landers it takes, what parts run out
import { readFileSync } from 'node:fs';
import { resolve } from 'node:path';
import {
  LANDER_LAST,
  ASK_APART,
  ASK_FLOOR,
  ASK_HIGH,
  ASK_LATE,
  ASK_LOW,
  ASK_PEAK,
  LANDER_LIMIT,
  LANDER_PARTS,
  SHIP_HOLD,
  SHIP_LANDERS,
  VENUS_ASKS,
  VENUS_H,
  VENUS_W,
  emptyPack,
  holdLess,
  landerTimetable,
  packWeight,
  packetHome,
  pickAsks,
  venusGroundMap,
  type LanderJob,
  type LanderPack,
  type LanderPart,
  type VenusAsk,
  type VenusTask,
} from '@globalcity/shared';
import { VenusSites, namedMountains, type Tile } from '../../server/src/venussites.ts';
import {
  CRUST,
  TIPS_AT,
  asksMet,
  flyLander,
  spotAt,
  rollEruptions,
  rollQuakes,
  eruption,
  type LanderRun,
  type Spot,
  type VenusActivity,
} from '../../server/src/venusrun.ts';

const DIR = resolve(import.meta.dirname, '../../data/world-venus');
const bytes = readFileSync(resolve(DIR, 'elevation.bin'));
export const sites = new VenusSites(
  venusGroundMap(
    new Int16Array(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.length)),
    new Uint8Array(readFileSync(resolve(DIR, 'roughness.bin'))),
    VENUS_W,
    VENUS_H,
  ),
  namedMountains(resolve(DIR, 'places.json')),
);

function dice(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const pick = <T>(a: readonly T[], r: () => number): T => a[Math.min(a.length - 1, Math.floor(r() * a.length))];
const some = <T>(a: readonly T[], n: number, r: () => number): T[] => (a.length <= n ? [...a] : Array.from({ length: n }, () => pick(a, r)));

// --- what the server rolls (venusmissions.ts) ---
export function activity(r: () => number): VenusActivity {
  const quake = Array.from({ length: sites.chasmata }, () => rollQuakes(r));
  return { volcano: Math.floor(r() * sites.volcanoes.length), eruptions: rollEruptions(r), quakes: (c) => quake[c] };
}

const times = (first: number, round: number): number[] => Array.from({ length: 6 }, (_, i) => Math.round(first + i * round)).filter((t) => t < LANDER_LAST);

// --- plans ---
const NEED: Record<VenusTask, LanderPart | null> = {
  frost: 'drill',
  twice: 'camera',
  late: null,
  gas: 'air',
  smoke: 'camera',
  peak: 'camera',
  channel: 'drill',
  floor: 'drill',
  mountain: 'drill',
  folds: 'drill',
  quakes: 'mic',
  hour: 'mic',
  high: 'air',
  low: 'air',
};
const SEND: LanderJob = { id: 'send' };
const many = (n: number, id: LanderJob['id']): LanderJob[] => Array.from({ length: n }, () => ({ id }));
/** The ways to go about `ts` in one run. */
function orders(spot: Spot, ts: readonly VenusTask[], antenna: number): LanderJob[][] {
  const pack = { ...emptyPack(), antenna, camera: 1, drill: 1, air: 1, mic: 1, ring: 1 };
  const out: LanderJob[][] = [];
  const step = (jobs: LanderJob[], left: readonly (VenusTask | 'again')[], first: number): void => {
    if (!left.length) return void out.push([...jobs, SEND, SEND]);
    for (const q of left) {
      if (q === 'late' && left.length > 1) continue; // (the late signal is the last thing it does)
      const rest = left.filter((z) => z !== q);
      for (const sent of jobs.length && jobs.at(-1)!.id !== 'send' ? [false, true] : [false]) {
        const so = sent ? [...jobs, SEND] : jobs,
          t = landerTimetable(spot.passes, pack, so).minutes.length;
        const till = (m: number): LanderJob[] => (m > t ? [{ id: 'wait', min: 5 * Math.ceil((m - t) / 5) }] : []);
        if (q === 'gas' || q === 'smoke') {
          for (const p of spot.eruptions)
            if (p.from >= t - 2 && p.from < 110) step([...so, ...till(q === 'gas' ? p.from - 2 : p.from), { id: q === 'gas' ? 'air' : 'photo' }], rest, first);
        } else if (q === 'quakes') {
          step([...so, ...many(2, 'listen')], rest, first);
          step([...so, ...many(3, 'listen')], rest, first);
          step([...so, ...many(1, 'listen'), SEND, ...many(1, 'listen')], rest, first);
          for (const b of spot.quakes) if (b > t + 2 && b < 70) step([...so, ...till(b - 5), ...many(2, 'listen')], rest, first);
        } else if (q === 'hour') step([...so, ...many(3, 'listen')], rest, first);
        else if (q === 'twice') step([...so, { id: 'photo' }], [...rest, 'again'], t);
        else if (q === 'again') step([...so, ...till(first + ASK_APART), { id: 'photo' }], rest, first);
        else if (q === 'late') {
          const any: LanderJob[] = sent || !jobs.length ? [{ id: 'air' }] : [];
          step([...so, ...any, ...till(ASK_LATE - (any.length ? 8 : 0))], rest, first);
        } else
          step(
            [
              ...so,
              ...many(
                q === 'channel' || q === 'frost' || (q === 'mountain' && spot.frost) ? CRUST : 1,
                NEED[q] === 'drill' ? 'drill' : NEED[q] === 'air' ? 'air' : 'photo',
              ),
            ],
            rest,
            first,
          );
      }
    }
  };
  step([], ts, 0);
  return out;
}
/** Every pack for some instruments, coolant as much as will go. */
function packs(need: readonly LanderPart[], rough: number, left: LanderPack): LanderPack[] {
  const out: LanderPack[] = [];
  for (const antenna of [0, 1])
    for (let battery = 0; battery <= 4; battery++)
      for (let insulation = 0; insulation <= 5; insulation++) {
        const p = { ...emptyPack(), antenna, battery, insulation, ring: rough >= TIPS_AT ? 1 : 0 };
        for (const n of need) p[n] = 1;
        const room = LANDER_LIMIT - packWeight(p);
        if (room < 0 || LANDER_PARTS.some((q) => p[q.id] > left[q.id])) continue;
        p.coolant = Math.min(6, left.coolant, Math.floor(room / 6));
        out.push(p);
      }
  return out;
}
interface Plan {
  pack: LanderPack;
  jobs: LanderJob[];
}
const needs = (ts: readonly VenusTask[]): LanderPart[] => [...new Set(ts.flatMap((q) => NEED[q] ?? (ts.length > 1 ? [] : ['air' as const])))];
export function solve(spot: Spot, ts: readonly VenusTask[], left: LanderPack, leak: number, enough = Infinity): Plan[] {
  const out: Plan[] = [];
  for (const antenna of [0, 1]) {
    const os = orders(spot, ts, antenna);
    for (const pack of packs(needs(ts), spot.rough, left).filter((p) => p.antenna === antenna))
      for (const jobs of os) {
        const r = flyLander(spot, pack, jobs, leak);
        if (!ts.every((q) => r.did.has(q))) continue;
        out.push({ pack, jobs });
        if (out.length >= enough) return out;
      }
  }
  return out;
}

// --- where to go ---
const tiles: Tile[] = Array.from({ length: VENUS_W * VENUS_H }, (_, i) => ({ x: i % VENUS_W, y: Math.floor(i / VENUS_W) })).filter(
  (p) => p.y >= 20 && p.y < 440,
);
const high = (p: Tile): number => sites.ground(p).metres,
  rough = (p: Tile): number => sites.ground(p).rough;
export const LIST = {
  peak: sites.tops.filter((p) => high(p) >= ASK_PEAK),
  highTop: sites.tops.filter((p) => high(p) >= ASK_HIGH),
  highFlat: tiles.filter((p) => high(p) >= ASK_HIGH && rough(p) < TIPS_AT),
  low: tiles.filter((p) => high(p) <= ASK_LOW && rough(p) < TIPS_AT),
  floor: tiles.filter((p) => high(p) <= ASK_FLOOR),
  mountain: sites.tops.filter((p) => high(p) >= 3000),
  folds: tiles.filter((p) => sites.rock(p) === 'folds'),
  frostBelt: tiles.filter((p) => sites.rock(p) === 'mountain' && high(p) >= 3800 && high(p) < 9000),
  frost: tiles.filter((p) => sites.frost(p)),
  channel: tiles.filter((p) => sites.channel(p)),
  rift: tiles.filter((p) => sites.rift(p) !== null),
};
const off = (p: Tile, n: number, r: () => number): Tile => ({
  x: (p.x + Math.round(n * (2 * r() - 1)) + VENUS_W) % VENUS_W,
  y: p.y + Math.round(n * (2 * r() - 1)),
});

interface Guess {
  p: Tile;
  sure: number;
}
interface Known {
  frost: Tile[];
  channel: Guess[];
  rift: Guess[];
  eruptions: Set<number>;
  quakes: Map<number, Set<number>>;
}
const guesses = (q: VenusTask, k: Known, a: VenusActivity, r: () => number): Guess[] => {
  const all = (l: readonly Tile[], sure = 1): Guess[] => l.map((p) => ({ p, sure }));
  const vents = sites.vents(a.volcano);
  switch (q) {
    case 'peak':
      return all(some(LIST.peak, 4, r));
    case 'high':
      return all([...some(LIST.highTop, 2, r), ...some(LIST.highFlat, 3, r)]);
    case 'low':
    case 'late':
      return all(some(LIST.low, 4, r));
    case 'floor':
      return all(some(LIST.floor, 5, r));
    case 'mountain':
      return all(some(LIST.mountain, 4, r), 0.95);
    case 'folds':
      return all(some(LIST.folds, 4, r), 0.8);
    case 'twice':
    case 'hour':
      return all([...some(LIST.peak, 2, r), ...some(LIST.highTop, 2, r), ...some(LIST.highFlat, 2, r)]);
    case 'gas':
      return all(vents.slice(0, 2));
    case 'smoke':
      return all([
        vents[0],
        ...some(
          sites.near(vents[0], 3, (t) => rough(t) < TIPS_AT),
          2,
          r,
        ),
        off(vents[0], 2, r),
      ]);
    case 'frost':
      return k.frost.length ? all(some(k.frost, 3, r)) : all(some(LIST.frostBelt, 3, r), 0.35);
    case 'channel':
      return [...k.channel.slice(-4), ...some(LIST.channel, 3, r).map((p) => ({ p: off(p, 1, r), sure: 0.35 }))];
    case 'quakes':
      return [...k.rift.slice(-4), ...some(LIST.rift, 3, r).map((p) => ({ p: off(p, 1, r), sure: 0.35 }))];
  }
};

interface Played {
  runs: LanderRun[];
  packs: LanderPack[];
  done: boolean;
  met: number[];
  asks: VenusAsk[];
}
export function learn(seed: number, ships = 4): Played {
  const r = dice(seed * 7919 + 13),
    a = activity(r),
    asks = pickAsks(r),
    all = asks.flatMap((q) => VENUS_ASKS[q]),
    gauss = (): number => (r() + r() + r() - 1.5) * 1.6;
  const k: Known = { frost: [], channel: [], rift: [], eruptions: new Set(), quakes: new Map() };
  const runs: LanderRun[] = [],
    flown: LanderPack[] = [],
    done = new Set<VenusTask>(),
    met: number[] = [];
  let left = SHIP_HOLD;
  const tried = new Map<string, number>();
  while (runs.length < ships * SHIP_LANDERS && asksMet(asks, done).length < asks.length) {
    const n = runs.length;
    if (n % SHIP_LANDERS === 0) left = SHIP_HOLD;
    const open = all.filter((q) => !done.has(q)),
      leak = Math.max(0.6, 1 + (gauss() * 0.3) / (n + 1));
    // the volcano's and the ground's times: those it has seen (two give the rest), or a guess
    const guess = (known: Iterable<number>, real: readonly number[], first: number, round: number): number[] => {
      const t = [...known].sort((x, y) => x - y);
      return t.length > 1 ? [...real] : t.length ? [t[0], t[0] + round, t[0] + 2 * round] : times(first * (0.5 + r()), round);
    };
    const eruptions = guess(
      k.eruptions,
      a.eruptions.map((e) => e.from),
      36,
      45,
    ).map(eruption);
    const options: { ts: VenusTask[]; g: Guess; worth: number }[] = [];
    for (const q of open)
      for (const g of guesses(q, k, a, r)) {
        const sure = (q === 'gas' || q === 'smoke') && !k.eruptions.size ? 0.5 : q === 'quakes' && !k.quakes.size ? 0.7 : 1;
        options.push({ ts: [q], g, worth: g.sure * sure + 0.12 * r() - (rough(g.p) >= TIPS_AT ? 0.05 : 0) });
        // what else could be done there
        for (const o of open) {
          if (o === q) continue;
          const h = high(g.p),
            there =
              (o === 'peak' && h >= ASK_PEAK) ||
              (o === 'high' && h >= ASK_HIGH) ||
              ((o === 'low' || o === 'late') && h <= ASK_LOW) ||
              (o === 'floor' && h <= ASK_FLOOR) ||
              o === 'twice' ||
              o === 'hour' ||
              (o === 'mountain' && (q === 'frost' || q === 'peak' || (h >= 4000 && q !== 'folds' && r() < 0.5)));
          if (there) options.push({ ts: [q, o], g, worth: g.sure * sure + 0.85 + 0.12 * r() });
        }
      }
    // (not again where it came to nothing; and a few places for each thing are enough)
    for (const o of options) o.worth *= 0.6 ** (tried.get(`${o.g.p.x},${o.g.p.y}`) ?? 0);
    options.sort((x, y) => y.worth - x.worth);
    const of = new Map<string, number>(),
      short = options.filter((o) => {
        const key = o.ts.join();
        of.set(key, (of.get(key) ?? 0) + 1);
        return of.get(key)! <= 4;
      });
    let plan: (Plan & { p: Tile }) | null = null;
    const blind =
      (open.includes('frost') && !k.frost.length) ||
      (open.includes('channel') && !k.channel.some((g) => g.sure > 0.9)) ||
      (open.includes('quakes') && !k.rift.some((g) => g.sure > 0.9));
    const deaf = (open.includes('quakes') && !k.rift.length) || (open.some((q) => q === 'gas' || q === 'smoke') && !k.eruptions.size);
    const price = (p: LanderPack): number => LANDER_PARTS.reduce((s, w) => s + p[w.id] / Math.max(1, left[w.id]), 0);
    for (const spare of n < 2 ? [1.15, 1.02] : [1.1, 1]) {
      for (const o of short.slice(0, spare > 1.05 ? 24 : 60)) {
        const real = spotAt(sites, a, o.g.p),
          believed: Spot = {
            ...real,
            eruptions,
            frost: o.ts.includes('frost'),
            channel: o.ts.includes('channel'),
            rock: o.ts.includes('folds') ? 'folds' : o.ts.includes('mountain') ? 'mountain' : real.rock,
            quakesHere: o.ts.includes('quakes'),
            quakes: o.ts.includes('quakes') ? guess(k.quakes.values().next().value ?? [], real.quakes, 13, 24) : [],
          };
        const ok = solve(believed, o.ts, left, leak * spare);
        if (!ok.length) continue;
        let best = ok.sort((x, y) => price(x.pack) - price(y.pack))[0];
        const works = (p: Plan): LanderRun | null => {
          const v = flyLander(believed, p.pack, p.jobs, leak * spare);
          return o.ts.every((q) => v.did.has(q)) ? v : null;
        };
        const trim = (p: Plan, good: (p: Plan) => boolean): Plan => {
          for (const w of ['coolant', 'battery', 'insulation'] as const)
            while (p.pack[w] > 0) {
              const less = { ...p, pack: { ...p.pack, [w]: p.pack[w] - 1 } };
              if (!good(less)) break;
              p = less;
            }
          return p;
        };
        best = trim(best, (p) => !!works(p));
        // a look or a listen along the way, while there is something left to find
        for (const [part, job, want] of [
          ['camera', 'photo', blind],
          ['mic', 'listen', deaf],
        ] as const) {
          if (!want || best.pack[part] || !left[part]) continue;
          const tools = (['camera', 'drill', 'air', 'mic'] as const).filter((q) => best.pack[q] || q === part);
          const more: Plan[] = [];
          const good = (p: Plan): boolean => !!works(p)?.packets.some((w) => w.job === job && packetHome(w));
          for (const pack of packs(tools, real.rough, left))
            for (let at = 0; at < best.jobs.length; at++) {
              const p = { pack, jobs: [...best.jobs.slice(0, at), { id: job } as LanderJob, ...best.jobs.slice(at), SEND] };
              if (good(p)) more.push(p);
            }
          const b = more.sort((x, y) => price(x.pack) - price(y.pack))[0];
          if (b) best = trim(b, good);
        }
        plan = { ...best, p: o.g.p };
        break;
      }
      if (plan) break;
    }
    if (!plan) {
      // nothing it can do with what is left: a look round with what there is
      const pack = emptyPack();
      for (const w of ['camera', 'insulation', 'coolant', 'coolant', 'battery'] as const)
        if (pack[w] < left[w] && packWeight(pack) + 12 <= LANDER_LIMIT) pack[w]++;
      plan = { p: options[0].g.p, pack, jobs: [{ id: pack.camera ? 'photo' : 'wait' }, SEND] };
    }
    const spot = spotAt(sites, a, plan.p),
      run = flyLander(spot, plan.pack, plan.jobs);
    left = holdLess(left, plan.pack);
    runs.push(run);
    flown.push(plan.pack);
    if (![...run.did.keys()].some((q) => open.includes(q))) tried.set(`${plan.p.x},${plan.p.y}`, (tried.get(`${plan.p.x},${plan.p.y}`) ?? 0) + 1);
    for (const q of run.did.keys()) done.add(q);
    while (met.length < asksMet(asks, done).length) met.push(runs.length);
    // what it knows now
    if (spot.vent) for (const e of a.eruptions) if (e.from < run.end.at) k.eruptions.add(e.from);
    for (const p of run.packets.filter(packetHome)) {
      const f = p.finding;
      if (f.job === 'photo') {
        for (const c of spot.close) {
          if (c.what === 'frost') k.frost.push(c);
          if (c.what === 'channel') k.channel.push({ p: c, sure: 1 });
          if (c.what === 'rift') k.rift.push({ p: c, sure: 1 });
        }
        for (const z of f.sights) {
          const at = { x: (Math.round(plan.p.x + Math.cos(z.angle) * z.far) + VENUS_W) % VENUS_W, y: Math.round(plan.p.y + Math.sin(z.angle) * z.far) };
          const q = r() < 0.5 ? at : off(at, 1, r);
          if (z.what === 'frost' && q === at) k.frost.push(at);
          if (z.what === 'channel') k.channel.push({ p: q, sure: 0.6 });
          if (z.what === 'rift') k.rift.push({ p: q, sure: 0.6 });
        }
        if (f.erupts) for (const e of a.eruptions) if (e.from < p.to && e.to > p.from) k.eruptions.add(e.from);
      }
      if (f.job === 'drill') {
        if (f.ground === 'channel') k.channel.push({ p: plan.p, sure: 1 });
        else if (f.beads) {
          const near = sites.near(plan.p, 6, (t) => sites.channel(t)).sort((x, y) => x.d - y.d)[0];
          if (near) k.channel.push({ p: off(near, 1, r), sure: 0.5 });
        }
        if (f.ground === 'frost') k.frost.push(plan.p);
      }
      if (f.job === 'listen') {
        for (const t of f.eruptions) k.eruptions.add(t);
        if (f.side) {
          const near = sites.near(plan.p, 10, (t) => sites.rift(t) !== null).sort((x, y) => x.d - y.d)[0];
          if (near) k.rift.push(f.here ? { p: plan.p, sure: 1 } : { p: off(near, 1, r), sure: 0.5 });
          if (f.here && f.quakes.length) k.quakes.set(sites.rift(plan.p)!, new Set([...(k.quakes.get(sites.rift(plan.p)!) ?? []), ...f.quakes]));
        }
      }
    }
  }
  return { runs, packs: flown, done: asksMet(asks, done).length === asks.length, met, asks };
}

// --- the report ---
if (import.meta.filename === process.argv[1]) {
  const N = Number(process.argv[2]) || 200;
  const pct = (n: number, of: number): string => `${Math.round((100 * n) / Math.max(1, of))}%`;
  const r = dice(5);
  console.log('what can be done, at places that are right for it (with a fresh hold), and the plans that do it:');
  const WHERE: Record<VenusTask, () => Tile> = {
    frost: () => pick(LIST.frost, r),
    twice: () => pick(LIST.highTop, r),
    late: () => pick(LIST.low, r),
    gas: () => ({ x: 0, y: 0 }),
    smoke: () => ({ x: 0, y: 0 }),
    peak: () => pick(LIST.peak, r),
    channel: () => pick(LIST.channel, r),
    floor: () => pick(LIST.floor, r),
    mountain: () => pick(LIST.mountain, r),
    folds: () => pick(LIST.folds, r),
    quakes: () => pick(LIST.rift, r),
    hour: () => pick(LIST.highTop, r),
    high: () => pick(LIST.highTop, r),
    low: () => pick(LIST.low, r),
  };
  for (const q of Object.keys(WHERE) as VenusTask[]) {
    const counts: number[] = [];
    for (let i = 0; i < 24; i++) {
      const a = activity(r),
        p = q === 'gas' || q === 'smoke' ? pick(sites.vents(a.volcano), r) : WHERE[q]();
      counts.push(solve(spotAt(sites, a, p), [q], SHIP_HOLD, 1).length);
    }
    counts.sort((x, y) => x - y);
    console.log(
      `  ${q.padEnd(9)} at ${pct(counts.filter((c) => c).length, counts.length).padStart(4)} of places; plans: median ${counts[12]}, least ${counts[0]}`,
    );
  }
  const ls = Array.from({ length: N }, (_, i) => learn(i + 1));
  const within = (s: number): string => pct(ls.filter((l) => l.done && l.runs.length <= s * SHIP_LANDERS).length, N);
  console.log(`the learner: one ship ${within(1)}, two ${within(2)}, three ${within(3)}, four ${within(4)}`);
  const n = ls.map((l) => (l.done ? l.runs.length : 99)).sort((x, y) => x - y);
  console.log(`  landers: median ${n[N >> 1]}, middle 80% ${n[Math.floor(N * 0.1)]} to ${n[Math.floor(N * 0.9)]}`);
  console.log(`  a request met by the first lander: ${pct(ls.filter((l) => l.met[0] === 1).length, N)}`);
  for (const q of Object.keys(VENUS_ASKS) as VenusAsk[]) {
    const w = ls.filter((l) => l.asks.includes(q));
    console.log(
      `  ${q.padEnd(8)} in ${String(w.length).padStart(3)} cities: one ship ${pct(w.filter((l) => l.done && l.runs.length <= SHIP_LANDERS).length, w.length)}, two ${pct(w.filter((l) => l.done && l.runs.length <= 2 * SHIP_LANDERS).length, w.length)}`,
    );
  }
  const five = ls.filter((l) => l.runs.length >= SHIP_LANDERS);
  console.log(
    `none left for a fifth lander that was needed: ${LANDER_PARTS.map((w) => `${w.id} ${pct(five.filter((l) => l.packs.slice(0, SHIP_LANDERS - 1).reduce((s, p) => s + p[w.id], 0) >= SHIP_HOLD[w.id]).length, five.length)}`).join(', ')}`,
  );
}
