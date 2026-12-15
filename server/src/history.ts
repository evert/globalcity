// History: what cities did over time, for graphs, in an SQLite database in the save directory (<save>/history.db):
// it only grows, and keeping it out of state.json keeps every save as small as the world is now.
//
//   city_month  a row per city per game month: population, funds, the month's income (a frozen city's: the power it
//               sold; a monument's 0), and the power its plants made and its zones used (a frozen city's as when it
//               froze), what each kind of plant made (MW), and its CO2 a year by source
//               (megatonnes: coal, industry, car trips), its crime and traffic, and the share of homes with a school and
//               with a park (null in rows from before they were kept; school and park also before they were judged)
//   city_year   a row per city per completed game year: every budget line (INCOME_LINES, EXPENSE_LINES, a column
//               each, added as lines are) and the funds at the year's end. The years a save's state.json still
//               holds (budgetHistory, from before this) are carried over at boot (importBudgets).
//   disaster    a row per disaster as it starts (real time, ms epoch, and its kind), for the world stats' last day;
//               rows older than DISASTER_KEEP_MS are dropped
//
// A city's series and the world's CO2 are read bucketed (bucketQuery): at most n points however long the history, each
// the average of an equal stretch of time, so an answer stays small as the server runs for months.
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type SQLInputValue, type StatementSync } from 'node:sqlite';
import {
  INCOME_LINES,
  EXPENSE_LINES,
  POWER_KINDS,
  type BudgetYear,
  type MoneyLine,
  type PowerSourceKind,
  type PowerMonth,
  type Co2Month,
  type RatesMonth,
  type PlayerStats,
} from '@globalcity/shared';
import type { PlayerRecord } from './players.ts';

const LINES: readonly MoneyLine[] = [...INCOME_LINES, ...EXPENSE_LINES];
/** A year's net: income lines less expense lines. */
const net = (y: Partial<Record<MoneyLine, number>>): number =>
  INCOME_LINES.reduce((s, k) => s + (y[k] ?? 0), 0) - EXPENSE_LINES.reduce((s, k) => s + (y[k] ?? 0), 0);

/** A city's funds at the end of each year in `years` (oldest first), worked back from `fundsNow` and the books since
 *  (`current`: the year so far): every dollar moves through a budget line. About right: funds never go below $0 (a
 *  city that hit $0 earned less than its books say) and admin grants aren't booked. */
export function fundsAtYearEnds(years: readonly BudgetYear[], fundsNow: number, current?: Partial<Record<MoneyLine, number>>): number[] {
  const out = new Array<number>(years.length);
  let funds = fundsNow - (current ? net(current) : 0);
  for (let i = years.length - 1; i >= 0; i--) {
    out[i] = Math.max(0, Math.round(funds));
    funds -= net(years[i]);
  }
  return out;
}

/** A city's rates now (history's RATE_COLS), from its stats: school and park once they are judged (facilities). */
export const cityRates = (s: PlayerStats): Omit<RatesMonth, 't'> => ({
  crime: s.crime ?? 0,
  traffic: s.trafficBusy ?? 0,
  ...(s.facilities ? { school: s.facilities.school, park: s.facilities.park } : {}),
});

/** A city's month: [game year (fractional), population, funds, the month's income]. */
export type CityMonth = [number, number, number, number];

/** city_month's CO2 columns, by source (megatonnes a year). */
const CO2_COLS = ['co2_coal', 'co2_industry', 'co2_traffic'];
/** city_month's rates (0..1): crime level, roads with traffic, homes with a school, with a park. */
const RATE_COLS = ['crime', 'traffic', 'school', 'park'];

/** The most points a series is read in, asked for or not (a month each up to there: ~800 game years). */
const MAX_POINTS = 10_000;

/** A bucketed query: the rows its arguments pick from game year `since` on, averaged over at most `n` equal stretches of
 *  time (t: the last month of each). */
type Bucketed = (args: SQLInputValue[], n: number, since?: number) => Record<string, number>[];
/** (since: every month) */
const ALWAYS = -1e9;
/** How long disasters are kept in history.db (real time). */
const DISASTER_KEEP_MS = 30 * 86_400_000;

export class History {
  private readonly db: DatabaseSync;
  private readonly insert: StatementSync;
  private readonly select: Bucketed;
  private readonly selectPower: Bucketed;
  private readonly selectCo2: Bucketed;
  private readonly selectRates: Bucketed;
  private readonly worldCo2Query: Bucketed;
  /** worldCo2's last answer, until a month is recorded */
  private worldCo2Cache: { n: number; since: number; rows: Co2Month[] } | null = null;
  private readonly topStmt: StatementSync;
  private readonly insertYear: StatementSync;
  private readonly selectYears: StatementSync;
  private readonly insertDisaster: StatementSync;
  private readonly pruneDisasters: StatementSync;
  private readonly selectDisasters: StatementSync;

  constructor(file: string) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      PRAGMA journal_mode = WAL;
      PRAGMA synchronous = NORMAL;
      CREATE TABLE IF NOT EXISTS city_month (
        mayor      TEXT NOT NULL,
        t          REAL NOT NULL,
        population INTEGER NOT NULL,
        funds      INTEGER NOT NULL,
        income     INTEGER NOT NULL,
        PRIMARY KEY (mayor, t)
      ) WITHOUT ROWID;
    `);
    const monthCols = new Set((this.db.prepare('PRAGMA table_info(city_month)').all() as { name: string }[]).map((c) => c.name));
    for (const k of ['supply', 'demand', ...POWER_KINDS]) if (!monthCols.has(k)) this.db.exec(`ALTER TABLE city_month ADD COLUMN ${k} INTEGER`);
    for (const k of [...CO2_COLS, ...RATE_COLS]) if (!monthCols.has(k)) this.db.exec(`ALTER TABLE city_month ADD COLUMN ${k} REAL`);
    // the world's CO2 and who emitted most lately go by month across every city
    this.db.exec('CREATE INDEX IF NOT EXISTS city_month_t ON city_month (t)');
    this.insert = this.db.prepare(
      `INSERT OR REPLACE INTO city_month (mayor, t, population, funds, income, supply, demand, ${[...POWER_KINDS, ...CO2_COLS, ...RATE_COLS].join(', ')}) VALUES (?, ?, ?, ?, ?, ?, ?, ${[...POWER_KINDS, ...CO2_COLS, ...RATE_COLS].map(() => '?').join(', ')})`,
    );
    this.select = this.bucketQuery('mayor = ?', 'AVG(population) AS population, AVG(funds) AS funds, AVG(income) AS income');
    // a stretch's average of the months' world totals
    this.worldCo2Query = this.bucketQuery(
      'co2_coal IS NOT NULL',
      'SUM(co2_coal) / COUNT(DISTINCT t) AS coal, SUM(co2_industry) / COUNT(DISTINCT t) AS industry, SUM(co2_traffic) / COUNT(DISTINCT t) AS traffic',
    );
    this.topStmt = this.db.prepare(
      'SELECT mayor, SUM(co2_coal + co2_industry + co2_traffic) / 12 AS mt FROM city_month WHERE co2_coal IS NOT NULL AND t >= ? GROUP BY mayor ORDER BY mt DESC',
    );
    this.selectCo2 = this.bucketQuery('mayor = ? AND co2_coal IS NOT NULL', CO2_COLS.map((k) => `AVG(${k}) AS ${k}`).join(', '));
    this.selectRates = this.bucketQuery('mayor = ? AND crime IS NOT NULL', RATE_COLS.map((k) => `AVG(${k}) AS ${k}`).join(', '));
    this.selectPower = this.bucketQuery(`mayor = ? AND ${POWER_KINDS[0]} IS NOT NULL`, ['demand', ...POWER_KINDS].map((k) => `AVG(${k}) AS ${k}`).join(', '));
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS city_year (mayor TEXT NOT NULL, year INTEGER NOT NULL, funds INTEGER NOT NULL, PRIMARY KEY (mayor, year)) WITHOUT ROWID',
    );
    const cols = new Set((this.db.prepare('PRAGMA table_info(city_year)').all() as { name: string }[]).map((c) => c.name));
    for (const k of LINES) if (!cols.has(k)) this.db.exec(`ALTER TABLE city_year ADD COLUMN "${k}" INTEGER NOT NULL DEFAULT 0`);
    const names = LINES.map((k) => `"${k}"`).join(', ');
    this.insertYear = this.db.prepare(`INSERT OR IGNORE INTO city_year (mayor, year, funds, ${names}) VALUES (?, ?, ?, ${LINES.map(() => '?').join(', ')})`);
    this.selectYears = this.db.prepare(`SELECT year, funds, ${names} FROM city_year WHERE mayor = ? ORDER BY year`);
    this.db.exec('CREATE TABLE IF NOT EXISTS disaster (at INTEGER NOT NULL, kind INTEGER NOT NULL); CREATE INDEX IF NOT EXISTS disaster_at ON disaster (at)');
    this.insertDisaster = this.db.prepare('INSERT INTO disaster (at, kind) VALUES (?, ?)');
    this.pruneDisasters = this.db.prepare('DELETE FROM disaster WHERE at < ?');
    this.selectDisasters = this.db.prepare('SELECT at, kind FROM disaster WHERE at >= ? ORDER BY at');
  }

  /** A disaster started (`at`: ms epoch); disasters older than DISASTER_KEEP_MS go. */
  recordDisaster(kind: number, at: number): void {
    this.insertDisaster.run(at, kind);
    this.pruneDisasters.run(at - DISASTER_KEEP_MS);
  }

  /** The disasters started since `since` (ms epoch), oldest first. */
  disastersSince(since: number): { kind: number; at: number }[] {
    return (this.selectDisasters.all(since) as { at: number; kind: number }[]).map((r) => ({ kind: r.kind, at: r.at }));
  }

  /** city_month's rows `where` picks, `select` (aggregates) over at most n equal stretches of time between the first
   *  and last of them; a stretch with one month in it is that month as it is. */
  private bucketQuery(where: string, select: string): Bucketed {
    where = `${where} AND t >= ?`;
    const bounds = this.db.prepare(`SELECT MIN(t) AS lo, MAX(t) AS hi FROM city_month WHERE ${where}`);
    const rows = this.db.prepare(`SELECT MAX(t) AS t, ${select} FROM city_month WHERE ${where} GROUP BY MIN(CAST((t - ?) / ? AS INTEGER), ?) ORDER BY t`);
    return (args, n, since = ALWAYS) => {
      const b = bounds.get(...args, since) as { lo: number | null; hi: number | null } | undefined;
      if (!b || b.lo === null || b.hi === null) return [];
      n = Math.max(1, Math.floor(n));
      const width = b.hi > b.lo ? (b.hi - b.lo) / n : 1;
      return rows.all(...args, since, b.lo, width, n - 1) as Record<string, number>[];
    };
  }

  /** A completed year of a city's books, with its funds at the year's end (kept if that year is there already). */
  recordYear(mayor: string, y: BudgetYear, funds: number): void {
    this.insertYear.run(mayor, y.year, Math.round(funds), ...LINES.map((k) => Math.round(y[k] ?? 0)));
  }

  /** A city's completed years, oldest first: the books and the funds at each year's end. */
  years(mayor: string): (BudgetYear & { funds: number })[] {
    return this.selectYears.all(mayor) as unknown as (BudgetYear & { funds: number })[];
  }

  /** Boot: carry every city's books still in the save (budgetHistory) over, their funds worked back from today's
   *  (fundsAtYearEnds), and keep only the last `keep` years in the save. Returns how many years were carried. */
  importBudgets(players: Iterable<PlayerRecord>, keep: number): number {
    let n = 0;
    this.db.exec('BEGIN');
    try {
      for (const p of players) {
        const years = p.budgetHistory;
        if (!years?.length) continue;
        const funds = fundsAtYearEnds(years, p.funds, p.yearBook);
        years.forEach((y, i) => this.recordYear(p.id, y, funds[i]));
        n += years.length;
        if (years.length > keep) p.budgetHistory = years.slice(-keep);
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
    return n;
  }

  /** Every city's month `t`, in one transaction. */
  recordMonth(
    t: number,
    rows: {
      mayor: string;
      population: number;
      funds: number;
      income: number;
      supply: number;
      demand: number;
      sources: readonly { kind: PowerSourceKind; mw: number }[];
      co2?: { coal: number; industry: number; traffic: number };
      rates?: { crime: number; traffic: number; school?: number; park?: number };
    }[],
  ): void {
    this.worldCo2Cache = null;
    this.db.exec('BEGIN');
    try {
      for (const r of rows) {
        const made = POWER_KINDS.map((k) => Math.round(r.sources.find((x) => x.kind === k)?.mw ?? 0));
        const co2 = r.co2 ? [r.co2.coal, r.co2.industry, r.co2.traffic] : [null, null, null];
        const rates = r.rates ? [r.rates.crime, r.rates.traffic, r.rates.school ?? null, r.rates.park ?? null] : [null, null, null, null];
        this.insert.run(
          r.mayor,
          t,
          Math.round(r.population),
          Math.round(r.funds),
          Math.round(r.income),
          Math.round(r.supply),
          Math.round(r.demand),
          ...made,
          ...co2,
          ...rates,
        );
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** A city's months from game year `since` on, oldest first, in at most `n` points (stretches of time averaged). */
  city(mayor: string, n = MAX_POINTS, since = ALWAYS): CityMonth[] {
    return this.select([mayor], Math.min(n, MAX_POINTS), since).map((r) => [r.t, Math.round(r.population), Math.round(r.funds), Math.round(r.income)]);
  }

  /** A city's power over the months it was kept, oldest first, in at most `n` points: what its zones used and what
   *  each kind of plant made. */
  power(mayor: string, n = MAX_POINTS, since = ALWAYS): PowerMonth[] {
    return this.selectPower([mayor], Math.min(n, MAX_POINTS), since).map((r) => ({
      t: r.t,
      used: Math.round(r.demand),
      made: Object.fromEntries(POWER_KINDS.filter((k) => r[k] > 0).map((k) => [k, Math.round(r[k])])),
    }));
  }

  /** Every city's CO2 a year added up, by month and source, from game year `since`, oldest first, in at most `n` points
   *  (megatonnes). */
  worldCo2(n = MAX_POINTS, since = ALWAYS): Co2Month[] {
    n = Math.min(n, MAX_POINTS);
    const c = this.worldCo2Cache;
    if (c?.n !== n || c.since !== since)
      this.worldCo2Cache = {
        n,
        since,
        rows: this.worldCo2Query([], n, since).map((r) => ({ t: r.t, coal: r.coal, industry: r.industry, traffic: r.traffic })),
      };
    return this.worldCo2Cache!.rows;
  }

  /** What each city emitted since game year `since`, most first: megatonnes (a month at a yearly rate is a twelfth). */
  emittedSince(since: number): { mayor: string; mt: number }[] {
    return this.topStmt.all(since) as { mayor: string; mt: number }[];
  }

  /** A city's CO2 a year by source over the months it was kept, oldest first, in at most `n` points (megatonnes). */
  co2(mayor: string, n = MAX_POINTS, since = ALWAYS): Co2Month[] {
    return this.selectCo2([mayor], Math.min(n, MAX_POINTS), since).map((r) => ({ t: r.t, coal: r.co2_coal, industry: r.co2_industry, traffic: r.co2_traffic }));
  }

  /** A city's crime, traffic, schools and parks over the months they were kept, oldest first, in at most `n` points. */
  rates(mayor: string, n = MAX_POINTS, since = ALWAYS): RatesMonth[] {
    return this.selectRates([mayor], Math.min(n, MAX_POINTS), since).map((r) => {
      const m: RatesMonth = { t: r.t, crime: r.crime, traffic: r.traffic };
      if (r.school !== null) m.school = r.school;
      if (r.park !== null) m.park = r.park;
      return m;
    });
  }

  /** Forget everything (devReset). */
  clear(): void {
    this.worldCo2Cache = null;
    this.db.exec('DELETE FROM city_month; DELETE FROM city_year');
  }
}
