// The cities' work on Venus (docs/venus.md): each city's requests, its ship in orbit with landers and parts, the drops,
// and the records of every lander it sent; and what goes on there: the volcano at work, and everyone's landers and wrecks
// (venuslandings.ts). A drop decides its
// whole run at once (venusrun.ts), so a restart loses nothing; what it found and answered counts when its last minute
// is over. A city's mayor hears of its run minute by minute and never of what comes; everyone else hears where a lander
// is and when it is done. Kept in venus.json, a city's gone with its city (launches.ts cityEnded).
import crypto from 'node:crypto';
import fs from 'node:fs';
import {
  LANDER_DROP,
  LANDER_FALL,
  landerSpot,
  VENUS_HEIGHT_STEP,
  MISSIONS,
  RECORDS_KEPT,
  RECORD_EVERY,
  SHIP_HOLD,
  SHIP_LANDERS,
  VENUS_ASKS,
  VENUS_LANDERS,
  VENUS_SQUARE,
  copy,
  holdLess,
  inSpan,
  isVenusAsk,
  jobsFrom,
  mendAsks,
  packFrom,
  pickAsks,
  type FlightInfo,
  type LanderFinding,
  type LanderPack,
  type LanderSpan,
  type MyVenus,
  type VenusAsk,
  type VenusCityInfo,
  type VenusLanderInfo,
  type VenusRecord,
  type VenusGroundTask,
  type VenusTask,
  type NewsAt,
} from '@globalcity/shared';
import { config } from './config.ts';
import { atomicWrite } from './persist.ts';
import type { Players, PlayerRecord } from './players.ts';
import type { MoonBaseHooks } from './moonbases.ts';
import { asksMet, flyLander, rollEruptions, spotAt, type LanderRun, type Spot, type VenusActivity } from './venusrun.ts';
import { milestoneNews } from './sim.ts';
import { VenusLandings, type LandingsChange, type LandingsSave } from './venuslandings.ts';
import { VenusSites, squareOf, type Tile } from './venussites.ts';
import { log, warn } from './util.ts';

/** A volcano is at work this long, then another. */
export const VOLCANO_MS = 14 * 86_400_000;

/** What a run adds to what its city knows, once it is over. */
interface Gain {
  /** the eruptions it recorded, and of which volcano's time (era) */
  era: number;
  eruptions: number[];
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
  eruptions: { era: number; at: number[] };
  /** how many requests it had answered that are no longer in the game: they count, and what they brought stays */
  past: number;
}
interface SaveFile extends LandingsSave {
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

/** News of a lander on Venus: a click goes to where it came down. */
const onVenus = (l: Parameters<typeof landerSpot>[0] | undefined): { at?: NewsAt } => (l ? { at: { world: 'venus', ...landerSpot(l) } } : {});

export class VenusMissions {
  /** where Venus' eruptions come from: the server's secret, rolled once */
  private seed = crypto.randomInt(2 ** 32);
  private readonly cities = new Map<string, City>();
  private readonly landings = new VenusLandings();
  /** the runs of the landers at work, by city */
  private readonly runs = new Map<string, LanderRun>();
  /** the last minute of each that was told */
  private readonly told = new Map<string, number>();
  /** those still on their way down, and their cities' names (everyone hears as they land) */
  private readonly falling = new Map<string, string>();
  private era: number | null = null;
  hooks: Pick<MoonBaseHooks, 'toast'> & {
    /** everyone's list changed: a lander down, or done (those, and whose it is); another volcano, or a city gone (none given) */
    changed(c?: LandingsChange, id?: string): void;
    /** mayor `id`'s own work on Venus changed */
    mine(id: string): void;
    /** a minute went by for mayor `id`'s lander */
    minute(id: string, record: VenusRecord): void;
    /** mayor `id`'s city has had so many requests answered */
    answered(id: string, n: number): void;
    /** mayor `id`'s ship has no landers left */
    shipDone(id: string): void;
    /** a lander is at work: tick often from now on, till it says it needn't */
    busy(): void;
  } = { toast: () => {}, changed: () => {}, mine: () => {}, minute: () => {}, answered: () => {}, shipDone: () => {}, busy: () => {} };

  /** file: where it is saved; sites: where things are there (null: no Venus here, nothing lands); dev: a test server's,
   *  its mayors may start over (devVenus). */
  constructor(
    private readonly file: string,
    private readonly players: Players,
    readonly sites: VenusSites | null,
    private readonly dev = false,
    private readonly rand: () => number = Math.random,
    /** how high a tile is (for a save from before the landing squares) */
    private readonly tileHeight: ((x: number, y: number) => number) | null = null,
  ) {
    try {
      if (fs.existsSync(file)) {
        const f = JSON.parse(fs.readFileSync(file, 'utf8')) as SaveFile;
        this.seed = f.seed;
        for (const [id, c] of Object.entries(f.cities)) this.cities.set(id, mended(c, this.rand));
        if (f.landings) this.landings.load(f);
        else this.land();
        if (JSON.stringify(this.saved()) !== JSON.stringify(f)) this.save(); // (the same requests after the next start)
      }
    } catch (e) {
      warn(`Could not load ${file}: ${(e as Error).message}`);
    }
  }

  private saved(): SaveFile {
    return { seed: this.seed, cities: Object.fromEntries(this.cities), ...this.landings.saved() };
  }
  /** A save from before the landing squares: every city's landers, each in the square its tile is in, and as high as that
   *  tile: its answers went by that. */
  private land(): void {
    const old = [...this.cities].flatMap(([id, c]) => c.records.map((r) => ({ id, r }))).sort((a, b) => a.r.at - b.r.at);
    for (const { id, r } of old) {
      if (this.tileHeight) r.metres ??= Math.round(this.tileHeight(r.x, r.y) / VENUS_HEIGHT_STEP) * VENUS_HEIGHT_STEP;
      const to = this.landings.add({ ownerId: id, cityName: this.cityName(id) ?? '', ...landed(r) }, r, this.rand, true)?.landers.at(-1);
      if (to) Object.assign(r, { x: to.x, y: to.y });
    }
  }
  private cityName(id: string): string | undefined {
    const p = this.players.players.get(id);
    return p && cityOf(p);
  }
  private save(): void {
    atomicWrite(this.file, JSON.stringify(this.saved()));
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
    return { volcano: this.volcanoIn(era), eruptions: rollEruptions(diceOf(this.seed, 2, era)) };
  }
  /** The volcano that smokes now. */
  smoke(now = Date.now()): Tile | null {
    return this.sites && this.sites.crater(this.volcanoIn(this.eraAt(now)));
  }

  // ---- a city's
  /** Mayor `id`'s, their requests picked the first time it is asked for. */
  private of(id: string): City {
    let c = this.cities.get(id);
    if (!c) {
      c = { asks: pickAsks(this.rand), have: [], ship: null, sent: 0, records: [], eruptions: { era: 0, at: [] }, past: 0 };
      this.cities.set(id, c);
      this.save();
    }
    return c;
  }
  private answeredOf(c: City): VenusAsk[] {
    return asksMet(c.asks, new Set(c.have));
  }
  private countOf(c: City): number {
    return this.answeredOf(c).length + c.past;
  }
  /** How many of its requests each city has had answered (a crash between two saves: launches.ts catches up). */
  *answers(): Generator<[string, number]> {
    for (const [id, c] of this.cities) yield [id, this.countOf(c)];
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

  /** Land one of p's landers in the square of tile (x, y) with what its page sent: its run starts as it touches down, once
   *  it has been seen to come down from space (`quick`: only on the map). Returns why not, or null. */
  drop(p: PlayerRecord, x: number, y: number, rawPack: unknown, rawJobs: unknown, now = Date.now(), quick = false): string | null {
    const c = this.cities.get(p.id),
      why = copy.venusMissions.cantDrop;
    if (!c?.ship || c.ship.landers < 1) return why.noLander;
    if (this.working(c)) return why.oneAtATime;
    const sites = this.sites;
    if (!sites || !this.isThere(x, y)) return why.notThere;
    const pack = packFrom(rawPack, c.ship.hold);
    if (!pack) return why.pack;
    const jobs = jobsFrom(rawJobs, pack);
    if (!jobs) return why.jobs;
    const era = this.eraAt(now),
      spot = spotAt(sites, this.activity(era), squareOf({ x, y })),
      run = flyLander(spot, pack, jobs);
    const at = now + (quick ? LANDER_FALL : LANDER_DROP) * config.landerMinuteMs,
      change = this.landings.add({ ownerId: p.id, cityName: cityOf(p), n: c.sent + 1, at, tipped: run.tipped }, { x, y }, this.rand);
    if (!change) return why.full;
    const to = change.landers.at(-1)!;
    const had = new Set(c.have),
      before = asksMet(c.asks, had);
    const asked = c.asks.flatMap((a) => VENUS_ASKS[a]).filter((t) => !had.has(t));
    const every = (a: readonly number[]): number[] => a.filter((_, i) => i % RECORD_EVERY === RECORD_EVERY - 1);
    c.ship = { landers: c.ship.landers - 1, hold: holdLess(c.ship.hold, pack) };
    c.records.push({
      n: ++c.sent,
      at,
      x: to.x,
      y: to.y,
      metres: spot.metres,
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
      packets: run.packets.map(({ finding, ...q }) => ({ ...q, sent: round(q.sent), ...(q.home ? { finding: missed(finding, run, asked) } : {}) })),
      did: [...run.did.keys()],
      answered: asksMet(c.asks, new Set([...had, ...run.did.keys()])).filter((a) => !before.includes(a)),
      gain: gainOf(spot, run, era),
    });
    if (c.records.length > RECORDS_KEPT) c.records.splice(0, c.records.length - RECORDS_KEPT);
    this.runs.set(p.id, run);
    this.save();
    log(`${p.name} (${p.cityName}) landed lander ${c.sent} at ${to.x},${to.y} on Venus`);
    this.falling.set(p.id, cityOf(p));
    this.hooks.changed(change, p.id);
    this.hooks.mine(p.id);
    this.hooks.busy();
    return null;
  }

  /** Mayor `id`'s ship as everyone sees it: the landers it has left, and where its last one goes. */
  ship(id: string): FlightInfo['venus'] {
    const c = this.cities.get(id),
      rec = c && this.working(c),
      l = rec && this.landings.of(id, rec.n);
    return c?.ship ? { left: c.ship.landers, ...(l ? { drop: { n: l.n, ...landerSpot(l), at: l.at } } : {}) } : undefined;
  }

  /** The landers' minutes as they go by, and another volcano when it's time. Whether any lander is at work. */
  tick(now = Date.now()): boolean {
    let busy = false;
    for (const [id, c] of this.cities) {
      const rec = this.working(c);
      if (!rec) continue;
      const m = Math.floor((now - rec.at) / config.landerMinuteMs),
        city = this.falling.get(id);
      if (city !== undefined && m >= 0) {
        this.falling.delete(id);
        const l = this.landings.of(id, rec.n);
        this.hooks.toast({ playerId: '*', except: id, kind: 'info', msg: copy.launchEvents.arrived.sLanderOnVenus(MISSIONS.venus.emoji, city), ...onVenus(l) });
      }
      if (m >= rec.end) {
        this.over(id, c, rec);
        continue;
      }
      busy = true;
      if (m < 1 || this.told.get(id) === m) continue;
      this.told.set(id, m);
      this.hooks.minute(id, this.soFar(id, rec, now));
    }
    const era = this.eraAt(now);
    if (this.sites && this.era !== null && era !== this.era) this.hooks.changed();
    this.era = era;
    return busy;
  }
  /** Lander `rec` is done: what it found is its city's. */
  private over(id: string, c: City, rec: Kept): void {
    const g = rec.gain!;
    delete rec.gain;
    this.runs.delete(id);
    this.told.delete(id);
    const n = this.countOf(c);
    c.have = [...new Set([...c.have, ...rec.did])];
    if (g.eruptions.length) c.eruptions = { era: g.era, at: merged(c.eruptions.era === g.era ? c.eruptions.at : [], g.eruptions) };
    const l = this.landings.of(id, rec.n);
    if (l) l.end = rec.end;
    const last = c.ship?.landers === 0;
    if (last) c.ship = null;
    this.save();
    if (last) this.hooks.shipDone(id);
    this.hooks.changed({ landers: l ? [l] : [], gone: [], older: [] }, id);
    this.hooks.minute(id, rec);
    const answered = this.countOf(c);
    if (answered > n) this.hooks.answered(id, answered);
    rec.answered.forEach((a, i) => {
      const news = VENUS_LANDERS[Math.min(n + i, VENUS_LANDERS.length - 1)].news;
      this.hooks.toast({
        playerId: id,
        kind: 'success',
        big: true,
        msg: copy.venusMissions.news.answered(MISSIONS.venus.emoji, copy.venusMissions.answers[a], news),
        ...onVenus(l),
      });
    });
    // (the last one: a milestone, and all that the others hear of it)
    const p = this.players.players.get(id);
    if (p && rec.answered.length && answered === c.asks.length + c.past) this.hooks.toast(milestoneNews(p, copy.venusMissions.milestone.did));
    if (!rec.answered.length) this.hooks.toast({ playerId: id, kind: 'info', msg: copy.venusMissions.news.done(MISSIONS.venus.emoji, rec.end), ...onVenus(l) });
    this.hooks.mine(id);
  }

  /** Lander `rec` as far as its mayor may know at `now`. */
  private soFar(id: string, rec: Kept, now: number): VenusRecord {
    const { gain, ...all } = rec;
    if (!gain) return all;
    let run = this.runs.get(id);
    // (a restart since it landed: the same run again)
    if (!run) this.runs.set(id, (run = flyLander(spotAt(this.sites!, this.activity(gain.era), squareOf(rec)), rec.pack, rec.jobs)));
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
  /** Every landing on Venus, at work or what is left of it, and how many more there were. */
  list(): { landers: VenusLanderInfo[]; older: [number, number][] } {
    this.landings.name((id) => this.cityName(id));
    return { landers: this.landings.list(), older: this.landings.saved().older };
  }
  /** The cities with landers on Venus (`only`: that one): how many each landed and had answered, never which. */
  tally(only?: string): VenusCityInfo[] {
    return [...this.cities].flatMap(([id, c]) => {
      if (only !== undefined && id !== only) return [];
      const p = this.players.players.get(id);
      return p && c.sent ? [{ ownerId: id, cityName: p.cityName, mayor: p.name, color: p.color, landed: c.sent, answered: this.countOf(c) }] : [];
    });
  }
  /** Mayor `id`'s own. */
  mine(id: string): MyVenus {
    const c = this.of(id),
      done = new Set(this.answeredOf(c));
    return {
      asks: c.asks.map((ask) => ({ ask, have: VENUS_ASKS[ask].filter((t) => c.have.includes(t)), done: done.has(ask) })),
      past: c.past,
      ship: c.ship && { landers: c.ship.landers, hold: c.ship.hold },
      records: c.records
        .filter((r) => !r.gain)
        .map(({ n, at, x, y, metres, end, why, answered, packets }) => ({
          n,
          at,
          x,
          y,
          metres,
          end,
          why,
          answered,
          sent: packets.filter((q) => q.home).length,
          made: packets.length,
        })),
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
  private isThere(x: number, y: number): boolean {
    const m = this.sites?.map;
    return !!m && x >= 0 && y >= 0 && x < m.w * VENUS_SQUARE && y < m.h * VENUS_SQUARE;
  }
  /** What mayor `id`'s planner may know of the square of tile (x, y): when their ship is overhead, and the eruptions that they have
   *  recorded, where they are heard. Null: there's no ship of theirs. */
  spot(id: string, x: number, y: number, now = Date.now()): { passes: LanderSpan[]; eruptions: number[] } | null {
    const c = this.cities.get(id),
      s = this.sites;
    if (!c?.ship || !s || !this.isThere(x, y)) return null;
    const era = this.eraAt(now),
      at = spotAt(s, this.activity(era), squareOf({ x, y }));
    return {
      passes: at.passes,
      eruptions: c.eruptions.era === era && at.earshot ? c.eruptions.at : [],
    };
  }

  /** p's city is gone; its landers stay where they are. */
  cityEnded(id: string, now = Date.now()): void {
    this.runs.delete(id);
    this.falling.delete(id);
    this.told.delete(id);
    if (!this.cities.delete(id)) return;
    this.landings.name((of) => this.cityName(of));
    this.landings.cityEnded(id, now);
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
      this.hooks.answered(id, this.countOf(c));
    }
    this.save();
    this.hooks.mine(id);
  }
  /** devReset: none. */
  reset(): void {
    this.cities.clear();
    this.runs.clear();
    this.told.clear();
    this.falling.clear();
    this.landings.clear();
    fs.rmSync(this.file, { force: true });
  }
}

/** A city as it was saved, without what is no longer in the game (the request for quakes, all that was kept of
 *  them, and the chasms where they were). */
function mended(c: City, r: () => number): City {
  const tasks = new Set<string>(Object.values(VENUS_ASKS).flat()),
    have = c.have.filter((t) => tasks.has(t)),
    // (what it had answered counts; what it hadn't makes place for another)
    asks = c.asks.filter((a) => isVenusAsk(a) || !(c.have as string[]).includes(a));
  return {
    asks: mendAsks(asks, have, r),
    have,
    ship: c.ship,
    sent: c.sent,
    records: c.records.map((rec) => ({
      ...rec,
      did: rec.did.filter((t) => tasks.has(t)),
      answered: rec.answered.filter(isVenusAsk),
      packets: rec.packets.map((p) => (p.finding ? { ...p, finding: shown(p.finding) } : p)),
      ...(rec.gain ? { gain: { era: rec.gain.era, eruptions: rec.gain.eruptions } } : {}),
    })),
    eruptions: c.eruptions,
    past: (c.past ?? 0) + c.asks.length - asks.length,
  };
}

const shown = (f: LanderFinding): LanderFinding =>
  f.job === 'listen'
    ? { job: 'listen', eruptions: f.eruptions }
    : f.job === 'photo'
      ? { ...f, sights: f.sights.filter((z) => (z.what as string) !== 'rift') }
      : f;

const round = (v: number): number => Math.round(v * 100) / 100;
const merged = (a: readonly number[], b: readonly number[]): number[] => [...new Set([...a, ...b])].sort((x, y) => x - y);
const cityOf = (p: PlayerRecord): string => p.cityName || copy.launchEvents.cityOf.mayorSCity(p.name);
/** What everyone sees of record `r`. */
const landed = (r: Kept): Pick<VenusLanderInfo, 'n' | 'at' | 'tipped' | 'end'> => ({ n: r.n, at: r.at, tipped: r.tipped, ...(r.gain ? {} : { end: r.end }) });

const GROUNDS: readonly VenusGroundTask[] = ['frost', 'channel', 'mountain', 'folds'];
/** A drill's finding with what of the things `asked` for isn't in that ground, if it brought none of them. */
function missed(f: LanderFinding, run: LanderRun, asked: readonly VenusTask[]): LanderFinding {
  if (f.job !== 'drill' || asked.some((t) => run.did.get(t)?.some((p) => p.finding.job === 'drill'))) return f;
  const not = GROUNDS.filter((t) => asked.includes(t) && f.ground !== t && !(t === 'mountain' && f.ground === 'frost'));
  return not.length ? { ...f, not } : f;
}

/** What `run` at `spot` adds to what its city knows: only of what it sent home. */
function gainOf(spot: Spot, run: LanderRun, era: number): Gain {
  const g: Gain = { era, eruptions: [] };
  for (const { home, from, to, finding: f } of run.packets) {
    if (!home) continue;
    if (f.job === 'photo') {
      if (f.erupts) g.eruptions.push(...spot.eruptions.filter((e) => e.from < to && e.to > from).map((e) => e.from));
    } else if (f.job === 'listen') g.eruptions.push(...f.eruptions);
    else if (f.job === 'air' && f.fresh) g.eruptions.push(...spot.eruptions.filter((e) => inSpan([{ from: from - 6, to }], e.from)).map((e) => e.from));
  }
  g.eruptions = merged(g.eruptions, []);
  return g;
}
