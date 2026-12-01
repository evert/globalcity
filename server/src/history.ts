// History: what cities did over time, for graphs, in an SQLite database in the save directory (<save>/history.db):
// it only grows, and keeping it out of state.json keeps every save as small as the world is now.
//
//   city_month  a row per city per game month: population, funds and the month's income (frozen cities: 0)
import fs from 'node:fs';
import path from 'node:path';
import { DatabaseSync, type StatementSync } from 'node:sqlite';

/** A city's month: [game year (fractional), population, funds, the month's income]. */
export type CityMonth = [number, number, number, number];

export class History {
  private readonly db: DatabaseSync;
  private readonly insert: StatementSync;
  private readonly select: StatementSync;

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
    this.insert = this.db.prepare('INSERT OR REPLACE INTO city_month (mayor, t, population, funds, income) VALUES (?, ?, ?, ?, ?)');
    this.select = this.db.prepare('SELECT t, population, funds, income FROM city_month WHERE mayor = ? ORDER BY t');
  }

  /** Every city's month `t`, in one transaction. */
  recordMonth(t: number, rows: { mayor: string; population: number; funds: number; income: number }[]): void {
    this.db.exec('BEGIN');
    try {
      for (const r of rows) this.insert.run(r.mayor, t, Math.round(r.population), Math.round(r.funds), Math.round(r.income));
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

  /** Forget everything (devReset). */
  clear(): void {
    this.db.exec('DELETE FROM city_month');
  }
}
