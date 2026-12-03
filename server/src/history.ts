// History: what cities did over time, for graphs, in an SQLite database in the save directory (<save>/history.db):
// it only grows, and keeping it out of state.json keeps every save as small as the world is now.
//
//   city_month  a row per city per game month: population, funds, the month's income (frozen cities: 0), and the power
//               its plants made and its zones used, what each kind of plant made (MW), and its CO2 a year by source
//               (megatonnes: coal, industry, car trips) (null in rows from before they were kept)
//   city_year   a row per city per completed game year: every budget line (INCOME_LINES, EXPENSE_LINES, a column
//               each, added as lines are) and the funds at the year's end. The years a save's state.json still
//               holds (budgetHistory, from before this) are carried over at boot (importBudgets).
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';
import {
  INCOME_LINES,
  EXPENSE_LINES,
  POWER_KINDS,
  type BudgetYear,
  type MoneyLine,
  type PowerSourceKind,
  type PowerMonth,
  type Co2Month,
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

/** A city's month: [game year (fractional), population, funds, the month's income]. */
export type CityMonth = [number, number, number, number];

/** city_month's CO2 columns, by source (megatonnes a year). */
const CO2_COLS = ['co2_coal', 'co2_industry', 'co2_traffic'];

export class History {
  private readonly db: DatabaseSync;
  private readonly insert: StatementSync;
  private readonly select: StatementSync;
  private readonly selectPower: StatementSync;
  private readonly selectCo2: StatementSync;
  private readonly worldCo2Stmt: StatementSync;
  private readonly topStmt: StatementSync;
  private readonly insertYear: StatementSync;
  private readonly selectYears: StatementSync;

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
    for (const k of CO2_COLS) if (!monthCols.has(k)) this.db.exec(`ALTER TABLE city_month ADD COLUMN ${k} REAL`);
    this.insert = this.db.prepare(
      `INSERT OR REPLACE INTO city_month (mayor, t, population, funds, income, supply, demand, ${[...POWER_KINDS, ...CO2_COLS].join(', ')}) VALUES (?, ?, ?, ?, ?, ?, ?, ${[...POWER_KINDS, ...CO2_COLS].map(() => '?').join(', ')})`,
    );
    this.select = this.db.prepare('SELECT t, population, funds, income FROM city_month WHERE mayor = ? ORDER BY t');
    this.worldCo2Stmt = this.db.prepare(
      'SELECT t, SUM(co2_coal) AS coal, SUM(co2_industry) AS industry, SUM(co2_traffic) AS traffic FROM city_month WHERE co2_coal IS NOT NULL GROUP BY t ORDER BY t',
    );
    this.topStmt = this.db.prepare(
      'SELECT mayor, SUM(co2_coal + co2_industry + co2_traffic) / 12 AS mt FROM city_month WHERE co2_coal IS NOT NULL AND t >= ? GROUP BY mayor ORDER BY mt DESC',
    );
    this.selectCo2 = this.db.prepare(`SELECT t, ${CO2_COLS.join(', ')} FROM city_month WHERE mayor = ? AND co2_coal IS NOT NULL ORDER BY t`);
    this.selectPower = this.db.prepare(
      `SELECT t, demand, ${POWER_KINDS.join(', ')} FROM city_month WHERE mayor = ? AND ${POWER_KINDS[0]} IS NOT NULL ORDER BY t`,
    );
    this.db.exec(
      'CREATE TABLE IF NOT EXISTS city_year (mayor TEXT NOT NULL, year INTEGER NOT NULL, funds INTEGER NOT NULL, PRIMARY KEY (mayor, year)) WITHOUT ROWID',
    );
    const cols = new Set((this.db.prepare('PRAGMA table_info(city_year)').all() as { name: string }[]).map((c) => c.name));
    for (const k of LINES) if (!cols.has(k)) this.db.exec(`ALTER TABLE city_year ADD COLUMN "${k}" INTEGER NOT NULL DEFAULT 0`);
    const names = LINES.map((k) => `"${k}"`).join(', ');
    this.insertYear = this.db.prepare(`INSERT OR IGNORE INTO city_year (mayor, year, funds, ${names}) VALUES (?, ?, ?, ${LINES.map(() => '?').join(', ')})`);
    this.selectYears = this.db.prepare(`SELECT year, funds, ${names} FROM city_year WHERE mayor = ? ORDER BY year`);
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
    }[],
  ): void {
    this.db.exec('BEGIN');
    try {
      for (const r of rows) {
        const made = POWER_KINDS.map((k) => Math.round(r.sources.find((x) => x.kind === k)?.mw ?? 0));
        const co2 = r.co2 ? [r.co2.coal, r.co2.industry, r.co2.traffic] : [null, null, null];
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
        );
      }
      this.db.exec('COMMIT');
    } catch (e) {
      this.db.exec('ROLLBACK');
      throw e;
    }
  }

  /** A city's months, oldest first. */
  city(mayor: string): CityMonth[] {
    return (this.select.all(mayor) as { t: number; population: number; funds: number; income: number }[]).map((r) => [r.t, r.population, r.funds, r.income]);
  }

  /** A city's power over the months it was kept, oldest first: what its zones used and what each kind of plant made. */
  power(mayor: string): PowerMonth[] {
    return (this.selectPower.all(mayor) as Record<string, number>[]).map((r) => ({
      t: r.t,
      used: r.demand,
      made: Object.fromEntries(POWER_KINDS.filter((k) => r[k] > 0).map((k) => [k, r[k]])),
    }));
  }

  /** Every city's CO2 a year added up, by month and source, oldest first (megatonnes). */
  worldCo2(): Co2Month[] {
    return (this.worldCo2Stmt.all() as unknown as Co2Month[]).map((r) => ({ t: r.t, coal: r.coal, industry: r.industry, traffic: r.traffic }));
  }

  /** What each city emitted since game year `since`, most first: megatonnes (a month at a yearly rate is a twelfth). */
  emittedSince(since: number): { mayor: string; mt: number }[] {
    return this.topStmt.all(since) as { mayor: string; mt: number }[];
  }

  /** A city's CO2 a year by source over the months it was kept, oldest first (megatonnes). */
  co2(mayor: string): Co2Month[] {
    return (this.selectCo2.all(mayor) as Record<string, number>[]).map((r) => ({ t: r.t, coal: r.co2_coal, industry: r.co2_industry, traffic: r.co2_traffic }));
  }

  /** Forget everything (devReset). */
  clear(): void {
    this.db.exec('DELETE FROM city_month; DELETE FROM city_year');
  }
}
