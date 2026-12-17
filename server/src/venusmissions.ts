// The cities' work on Venus (docs/venus.md): each city's requests, its ship in orbit with landers and parts, the drops,
// and the records of every lander it sent; and what goes on there: the volcano at work, the quakes. A drop decides its
// whole run at once (venusrun.ts), so a restart loses nothing; what it found and answered counts when its last minute
// is over. A city's mayor hears of its run minute by minute and never of what comes; everyone else hears where a lander
// is, what it does and when it is done. Kept in venus.json, a city's gone with its city (launches.ts cityEnded).
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  LANDER_DROP,
  LANDER_FALL,
  MISSIONS,
  RECORDS_KEPT,
  RECORD_EVERY,
  SHIP_HOLD,
  SHIP_LANDERS,
  VENUS_ASKS,
  VENUS_LANDERS,
  copy,
  holdLess,
  inSpan,
  jobsFrom,
  mendAsks,
  packFrom,
  pickAsks,
  type FlightInfo,
  type LanderJobId,
  type LanderPack,
  type LanderSpan,
  type MyVenus,
  type VenusAsk,
  type VenusGroundMap,
  type VenusLanderInfo,
  type VenusMark,
  type VenusRecord,
  type VenusTask,
} from '@globalcity/shared';
import { config } from './config.ts';
import { atomicWrite } from './persist.ts';
import type { Players, PlayerRecord } from './players.ts';
import type { MoonBaseHooks } from './moonbases.ts';
import { asksMet, flyLander, rollEruptions, rollQuakes, spotAt, type LanderRun, type Spot, type VenusActivity } from './venusrun.ts';
import { milestoneNews } from './sim.ts';
import { VenusSites, type Tile } from './venussites.ts';
import { log, warn } from './util.ts';

/** A volcano is at work this long, then another. */
export const VOLCANO_MS = 14 * 86_400_000;
/** What a city knows of the ground: at most so many tiles, the latest. */
const MARKS_KEPT = 400;

interface Mark extends Tile {
  what: VenusMark;
}
/** What a run adds to what its city knows, once it is over. */
interface Gain {
  marks: Mark[];
  /** the eruptions it recorded, and of which volcano's time (era) */
  era: number;
  eruptions: number[];
  chasma: number | null;
  quakes: number[];
}
/** A lander's record as kept; with `gain` its run isn't over yet. */
type Kept = Omit<VenusRecord, 'now'> & { gain?: Gain };
interface City {
  asks: VenusAsk[];
  /** what its landers have brought of all that can be asked for */
  have: VenusTask[];
  ship: { landers: number; hold: LanderPack } | null;
  /** landers it ever sent */
  sent: number;
  records: Kept[];
  marks: Mark[];
  eruptions: { era: number; at: number[] };
  quakes: Record<number, number[]>;
}
interface SaveFile {
  seed: number;
  cities: Record<string, City>;
}

/** Dice that fall the same for the same numbers. */
function diceOf(...of: number[]): () => number {
  let a = 2166136261;
  for (const n of of) a = Math.imul(a ^ (n >>> 0), 16777619) ^ (a >>> 13);
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), a | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export class VenusMissions {
  /** where Venus' quakes and eruptions come from: the server's secret, rolled once */
  private seed = crypto.randomInt(2 ** 32);
  private readonly cities = new Map<string, City>();
  /** the runs of the landers at work, by city */
  private readonly runs = new Map<string, LanderRun>();
  /** the last minute of each that was told */
  private readonly told = new Map<string, number>();
  private era: number | null = null;
  private made: VenusSites | null = null;
  hooks: Pick<MoonBaseHooks, 'toast'> & {
    /** everyone's list changed: a lander down, or done; another volcano */
    changed(): void;
    /** mayor `id`'s own work on Venus changed */
    mine(id: string): void;
    /** a minute went by for mayor `id`'s lander */
    minute(id: string, record: VenusRecord, job: LanderJobId | null): void;
    /** mayor `id`'s city has had so many requests answered */
    answered(id: string, n: number): void;
    /** mayor `id`'s ship has no landers left */
    shipDone(id: string): void;
    /** a lander is at work: tick often from now on, till it says it needn't */
    busy(): void;
  } = { toast: () => {}, changed: () => {}, mine: () => {}, minute: () => {}, answered: () => {}, shipDone: () => {}, busy: () => {} };

  /** file: where it is saved; ground: the world's (null: no Venus here, nothing lands); named: venussites.ts
   *  namedMountains; dev: a test server's, its mayors may start over (devVenus). */
  constructor(
    private readonly file: string,
    private readonly players: Players,
    private readonly ground: VenusGroundMap | null,
    private readonly named: readonly Tile[] = [],
    private readonly dev = false,
    private readonly rand: () => number = Math.random,
  ) {
    try {
      if (fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as SaveFile;
        this.seed = f.seed;
        for (const [id, c] of Object.entries(f.cities)) this.cities.set(id, { ...c, asks: mendAsks(c.asks, this.rand) });
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
  }

  private save(): void {
    atomicWrite(this.file, JSON.stringify({ seed: this.seed, cities: Object.fromEntries(this.cities) } satisfies SaveFile));
  }
  /** Where things are (worked out when first needed: about a second). */
  get sites(): VenusSites | null {
    if (!this.made && this.ground) {
      const t = performance.now();
      this.made = new VenusSites(this.ground, this.named);
      log(`Venus: its places found in ${(performance.now() - t).toFixed(0)} ms`);
    }
    return this.made;
  }

  // ---- what goes on there
  private eraAt(now: number): number {
    return Math.floor(now / VOLCANO_MS);
  }
  private volcanoIn(era: number): number {
    const n = this.sites!.volcanoes.length,
      of = (k: number): number => Math.floor(diceOf(this.seed, 1, k)() * n);
    // (never the same one twice running)
    return of(era) === of(era - 1) ? (of(era) + 1) % n : of(era);
  }
  private activity(era: number): VenusActivity {
    return {
      volcano: this.volcanoIn(era),
      eruptions: rollEruptions(diceOf(this.seed, 2, era)),
      quakes: (c) => rollQuakes(diceOf(this.seed, 3, c)),
    };
  }
  /** The volcano that smokes now. */
  smoke(now = Date.now()): Tile | null {
    const v = this.sites?.volcanoes[this.volcanoIn(this.eraAt(now))];
    return v ? { x: v.x, y: v.y } : null;
  }

  // ---- a city's
  /** Mayor `id`'s, their requests picked the first time it is asked for. */
  private of(id: string): City {
    let c = this.cities.get(id);
    if (!c) {
      c = { asks: pickAsks(this.rand), have: [], ship: null, sent: 0, records: [], marks: [], eruptions: { era: 0, at: [] }, quakes: {} };
      this.cities.set(id, c);
      this.save();
    }
    return c;
  }
  private answeredOf(c: City): VenusAsk[] {
    return asksMet(c.asks, new Set(c.have));
  }
  /** How many of its requests each city has had answered (a crash between two saves: launches.ts catches up). */
  *answers(): Generator<[string, number]> {
    for (const [id, c] of this.cities) yield [id, this.answeredOf(c).length];
  }
  allAnswered(id: string): boolean {
    const c = this.cities.get(id);
    return !!c && this.answeredOf(c).length === c.asks.length;
  }
  /** Mayor `id`'s ship got there: in orbit, with all it brings. */
  shipThere(id: string): void {
    this.of(id).ship = { landers: SHIP_LANDERS, hold: { ...SHIP_HOLD } };
    this.save();
    this.hooks.mine(id);
  }
  private working(c: City): Kept | undefined {
    return c.records.at(-1)?.gain ? c.records.at(-1) : undefined;
  }

  /** Land one of p's landers at (x, y) with what its page sent: its run starts as it touches down, once it has been
   *  seen to come down from space (`quick`: only on the map). Returns why not, or null. */
  drop(p: PlayerRecord, x: number, y: number, rawPack: unknown, rawJobs: unknown, now = Date.now(), quick = false): string | null {
    const c = this.cities.get(p.id),
      why = copy.venusMissions.cantDrop;
    if (!c?.ship || c.ship.landers < 1) return why.noLander;
    if (this.working(c)) return why.oneAtATime;
    const sites = this.sites;
    if (!sites || x < 0 || y < 0 || x >= sites.map.w || y >= sites.map.h) return why.notThere;
    const pack = packFrom(rawPack, c.ship.hold);
    if (!pack) return why.pack;
    const jobs = jobsFrom(rawJobs, pack);
    if (!jobs) return why.jobs;
    const era = this.eraAt(now),
      spot = spotAt(sites, this.activity(era), { x, y }),
      run = flyLander(spot, pack, jobs);
    const had = new Set(c.have),
      before = asksMet(c.asks, had);
    const every = (a: readonly number[]): number[] => a.filter((_, i) => i % RECORD_EVERY === RECORD_EVERY - 1);
    c.ship = { landers: c.ship.landers - 1, hold: holdLess(c.ship.hold, pack) };
    c.records.push({
      n: ++c.sent,
      at: now + (quick ? LANDER_FALL : LANDER_DROP) * config.landerMinuteMs,
      x,
      y,
      pack,
      jobs,
      passes: spot.passes,
      end: run.end.at,
      why: run.end.why,
      tipped: run.tipped,
      spans: run.spans,
      skipped: run.skipped,
      temps: every(run.temps.map((t) => Math.round(t.inside))),
      power: every(run.minutes.map((m) => Math.round(m.power))),
      broke: run.broke.map((b) => ({ ...b, temp: Math.round(b.temp) })),
      eruptions: spot.vent ? spot.eruptions.map((e) => e.from).filter((t) => t < run.end.at) : [],
      packets: run.packets.map(({ finding, ...q }) => ({ ...q, sent: round(q.sent), ...(q.home ? { finding } : {}) })),
      did: [...run.did.keys()],
      answered: asksMet(c.asks, new Set([...had, ...run.did.keys()])).filter((a) => !before.includes(a)),
      gain: gainOf(spot, run, era),
    });
    if (c.records.length > RECORDS_KEPT) c.records.splice(0, c.records.length - RECORDS_KEPT);
    this.runs.set(p.id, run);
    this.save();
    log(`${p.name} (${p.cityName}) landed lander ${c.sent} at ${x},${y} on Venus`);
    this.hooks.toast({ playerId: '*', except: p.id, kind: 'info', msg: copy.launchEvents.arrived.sLanderOnVenus(MISSIONS.venus.emoji, cityOf(p)) });
    this.hooks.changed();
    this.hooks.mine(p.id);
    this.hooks.busy();
    return null;
  }

  /** Mayor `id` has seen enough of their lander's way down: it's on the ground as soon as the map can show it. */
  hurry(id: string, now = Date.now()): void {
    const c = this.cities.get(id),
      rec = c && this.working(c),
      at = now + LANDER_FALL * config.landerMinuteMs;
    if (!rec || rec.at <= at) return;
    rec.at = at;
    this.save();
    this.hooks.changed();
    // (its record, for the panel)
    this.hooks.minute(id, this.soFar(id, rec, now), null);
  }
  /** Mayor `id`'s ship as everyone sees it: the landers it has left, and where its last one goes. */
  ship(id: string): FlightInfo['venus'] {
    const c = this.cities.get(id),
      rec = c && this.working(c);
    return c?.ship ? { left: c.ship.landers, ...(rec ? { drop: { x: rec.x, y: rec.y, at: rec.at } } : {}) } : undefined;
  }

  /** The landers' minutes as they go by, and another volcano when it's time. Whether any lander is at work. */
  tick(now = Date.now()): boolean {
    let busy = false;
    for (const [id, c] of this.cities) {
      const rec = this.working(c);
      if (!rec) continue;
      const m = Math.floor((now - rec.at) / config.landerMinuteMs);
      if (m >= rec.end) {
        this.over(id, c, rec);
        continue;
      }
      busy = true;
      if (m < 1 || this.told.get(id) === m) continue;
      this.told.set(id, m);
      const so = this.soFar(id, rec, now);
      this.hooks.minute(id, so, jobNow(so));
    }
    const era = this.eraAt(now);
    if (this.made && this.era !== null && era !== this.era) this.hooks.changed();
    this.era = era;
    return busy;
  }
  /** Lander `rec` is done: what it found is its city's. */
  private over(id: string, c: City, rec: Kept): void {
    const g = rec.gain!;
    delete rec.gain;
    this.runs.delete(id);
    this.told.delete(id);
    const n = this.answeredOf(c).length;
    c.have = [...new Set([...c.have, ...rec.did])];
    const key = (m: Mark): string => `${m.x},${m.y},${m.what}`,
      fresh = new Set(g.marks.map(key));
    c.marks = [...c.marks.filter((m) => !fresh.has(key(m))), ...g.marks].slice(-MARKS_KEPT);
    if (g.eruptions.length) c.eruptions = { era: g.era, at: merged(c.eruptions.era === g.era ? c.eruptions.at : [], g.eruptions) };
    if (g.chasma !== null && g.quakes.length) c.quakes[g.chasma] = merged(c.quakes[g.chasma] ?? [], g.quakes);
    const last = c.ship?.landers === 0;
    if (last) c.ship = null;
    this.save();
    if (last) this.hooks.shipDone(id);
    this.hooks.changed();
    this.hooks.minute(id, rec, null);
    const answered = this.answeredOf(c).length;
    if (answered > n) this.hooks.answered(id, answered);
    rec.answered.forEach((a, i) => {
      const news = VENUS_LANDERS[Math.min(n + i, VENUS_LANDERS.length - 1)].news;
      this.hooks.toast({
        playerId: id,
        kind: 'success',
        big: true,
        msg: copy.venusMissions.news.answered(MISSIONS.venus.emoji, copy.venusMissions.asks[a], news),
      });
    });
    // (the last one: a milestone, and all that the others hear of it)
    const p = this.players.players.get(id);
    if (p && rec.answered.length && answered === c.asks.length) this.hooks.toast(milestoneNews(p, copy.venusMissions.milestone.did));
    if (!rec.answered.length) this.hooks.toast({ playerId: id, kind: 'info', msg: copy.venusMissions.news.done(MISSIONS.venus.emoji, rec.end) });
    this.hooks.mine(id);
  }

  /** Lander `rec` as far as its mayor may know at `now`. */
  private soFar(id: string, rec: Kept, now: number): VenusRecord {
    const { gain, ...all } = rec;
    if (!gain) return all;
    let run = this.runs.get(id);
    // (a restart since it landed: the same run again)
    if (!run) this.runs.set(id, (run = flyLander(spotAt(this.sites!, this.activity(gain.era), rec), rec.pack, rec.jobs)));
    const m = Math.max(0, Math.min(rec.end, run.minutes.length, Math.floor((now - rec.at) / config.landerMinuteMs))),
      at = run.minutes[m - 1],
      temps = run.temps[m - 1];
    const { why: _why, ...known } = all;
    // (what has been sent goes to what it made in turn)
    let sent = at?.sent ?? 0;
    const packets = rec.packets
      .filter((q) => q.to <= m)
      .map(({ finding, home, ...q }) => {
        const s = Math.min(q.size, sent);
        sent -= s;
        return { ...q, sent: round(s), ...(home && home <= m ? { home, finding } : {}) };
      });
    return {
      ...known,
      end: m,
      // (it's seen to come down on its side)
      spans: rec.spans.map((s) => (s && s.from < m ? { from: s.from, to: Math.min(s.to, m) } : null)),
      skipped: rec.skipped.map((s) => (s !== null && s < m ? s : null)),
      temps: rec.temps.slice(0, Math.floor(m / RECORD_EVERY)),
      power: rec.power.slice(0, Math.floor(m / RECORD_EVERY)),
      broke: rec.broke.filter((b) => b.at <= m),
      eruptions: rec.eruptions.filter((t) => t < m),
      packets,
      did: [],
      answered: [],
      ...(at && temps
        ? {
            now: {
              job: at.job,
              waits: at.waits,
              overhead: at.overhead,
              inside: Math.round(temps.inside),
              outside: Math.round(temps.outside),
              coolant: round(temps.coolant),
              power: Math.round(at.power),
              held: round(at.held),
            },
          }
        : {}),
    };
  }

  // ---- what is told
  /** Every lander on Venus, at work or a wreck. */
  list(now = Date.now()): VenusLanderInfo[] {
    const out: VenusLanderInfo[] = [];
    for (const [id, c] of this.cities) {
      const p = this.players.players.get(id);
      if (!p) continue;
      for (const r of c.records)
        out.push({
          ...{ ownerId: id, cityName: p.cityName, mayor: p.name, color: p.color, n: r.n, x: r.x, y: r.y, at: r.at, tipped: r.tipped },
          ...(r.gain ? { job: jobNow(this.soFar(id, r, now)) } : { end: r.end }),
        });
    }
    return out;
  }
  /** Mayor `id`'s own. */
  mine(id: string): MyVenus {
    const c = this.of(id),
      done = new Set(this.answeredOf(c));
    return {
      asks: c.asks.map((ask) => ({ ask, have: VENUS_ASKS[ask].filter((t) => c.have.includes(t)), done: done.has(ask) })),
      ship: c.ship && { landers: c.ship.landers, hold: c.ship.hold },
      records: c.records
        .filter((r) => !r.gain)
        .map(({ n, at, x, y, end, why, answered, packets }) => ({
          n,
          at,
          x,
          y,
          end,
          why,
          answered,
          sent: packets.filter((q) => q.home).length,
          made: packets.length,
        })),
      marks: c.marks,
      working: !!this.working(c),
      open: !!c.ship || c.sent > 0,
      ...(this.dev ? { dev: true } : {}),
    };
  }
  /** Mayor `id`'s lander number `n`, as far as they may know; null: none of theirs. */
  record(id: string, n: number, now = Date.now()): VenusRecord | null {
    const r = this.cities.get(id)?.records.find((x) => x.n === n);
    return r ? this.soFar(id, r, now) : null;
  }
  /** What mayor `id`'s planner may know of a tile: when their ship is overhead, and the eruptions and quakes that they
   *  have recorded and that matter there. Null: there's no ship of theirs. */
  spot(id: string, x: number, y: number, now = Date.now()): { passes: LanderSpan[]; eruptions: number[]; quakes: number[] } | null {
    const c = this.cities.get(id),
      s = this.sites;
    if (!c?.ship || !s || x < 0 || y < 0 || x >= s.map.w || y >= s.map.h) return null;
    const era = this.eraAt(now),
      at = spotAt(s, this.activity(era), { x, y });
    return {
      passes: at.passes,
      eruptions: c.eruptions.era === era && at.volcanoSide ? c.eruptions.at : [],
      quakes: at.chasma === null ? [] : (c.quakes[at.chasma] ?? []),
    };
  }

  /** p's city is gone. */
  cityEnded(id: string): void {
    this.runs.delete(id);
    this.told.delete(id);
    if (!this.cities.delete(id)) return;
    this.save();
    this.hooks.changed();
    this.hooks.mine(id);
  }
  /** devVenus (a test server's): `fresh`: start over, with these requests if any; `answer`: so many of them answered. */
  devSet(id: string, o: { fresh?: boolean; asks?: VenusAsk[]; answer?: number }): void {
    if (o.fresh) this.cityEnded(id);
    const c = this.of(id);
    if (o.asks) c.asks = o.asks;
    if (o.answer) {
      c.have = [...new Set([...c.have, ...c.asks.slice(0, o.answer).flatMap((a) => VENUS_ASKS[a])])];
      this.hooks.answered(id, this.answeredOf(c).length);
    }
    this.save();
    this.hooks.mine(id);
  }
  /** devReset: none. */
  reset(): void {
    this.cities.clear();
    this.runs.clear();
    this.told.clear();
    fs.rmSync(this.file, { force: true });
  }
}

const round = (v: number): number => Math.round(v * 100) / 100;
const merged = (a: readonly number[], b: readonly number[]): number[] => [...new Set([...a, ...b])].sort((x, y) => x - y);
const cityOf = (p: PlayerRecord): string => p.cityName || copy.launchEvents.cityOf.mayorSCity(p.name);
/** What a lander is seen to do (null: it waits, or is done). */
const jobNow = (r: VenusRecord): LanderJobId | null => {
  const id = r.now && !r.now.waits ? r.jobs[r.now.job]?.id : undefined;
  return id && id !== 'wait' ? id : null;
};

/** What `run` at `spot` adds to what its city knows: only of what it sent home. */
function gainOf(spot: Spot, run: LanderRun, era: number): Gain {
  const g: Gain = { marks: [], era, eruptions: [], chasma: spot.chasma, quakes: [] };
  const here = (what: VenusMark): void => void g.marks.push({ x: spot.x, y: spot.y, what });
  for (const { home, from, to, finding: f } of run.packets) {
    if (!home) continue;
    if (f.job === 'photo') {
      // (on its side it sees what is to its east)
      for (const { x, y, what, east } of spot.close) if (east || !f.tipped || (x === spot.x && y === spot.y)) g.marks.push({ x, y, what });
      if (f.erupts) g.eruptions.push(...spot.eruptions.filter((e) => e.from < to && e.to > from).map((e) => e.from));
    } else if (f.job === 'drill') {
      if (f.ground !== 'plain' && f.ground !== 'mountain') here(f.ground);
    } else if (f.job === 'listen') {
      if (f.here) here('rift');
      g.eruptions.push(...f.eruptions);
      g.quakes.push(...f.quakes);
    } else if (f.fresh) g.eruptions.push(...spot.eruptions.filter((e) => inSpan([{ from: from - 6, to }], e.from)).map((e) => e.from));
  }
  g.marks = [...new Map(g.marks.map((m) => [`${m.x},${m.y},${m.what}`, m])).values()];
  g.eruptions = merged(g.eruptions, []);
  g.quakes = merged(g.quakes, []);
  return g;
}
