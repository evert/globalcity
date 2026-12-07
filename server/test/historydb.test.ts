// history.db: a save's budget books (budgetHistory in state.json) are carried over at boot with every line, their
// funds worked back from today's; the save keeps the last few years.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { DatabaseSync } from 'node:sqlite';
import { describe, it, expect } from 'vitest';
import { emptyBudgetYear, type BudgetYear } from '@globalcity/shared';
import { History, fundsAtYearEnds } from '../src/history.ts';
import type { PlayerRecord } from '../src/players.ts';

const year = (y: number, taxes: number, roads: number): BudgetYear => ({ ...emptyBudgetYear(y), taxes, roads });

describe('history.db', () => {
  it('works funds back through the books', () => {
    const years = [year(1900, 500, 100), year(1901, 300, 400)];
    // now $1,000 with +$50 so far this year: $950 at the end of 1901, $1,050 at the end of 1900
    expect(fundsAtYearEnds(years, 1000, { taxes: 50 })).toEqual([1050, 950]);
  });

  it('carries a save’s books over, every line, and keeps the last few in the save', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-history-'));
    const h = new History(path.join(dir, 'history.db'));
    const books = Array.from({ length: 8 }, (_, i) => ({ ...year(1900 + i, 1000 + i, 200), powerSold: 7, plots: 3 }));
    const p = { id: 'm1', funds: 5000, budgetHistory: books } as unknown as PlayerRecord;
    expect(h.importBudgets([p], 5)).toBe(8);
    expect(p.budgetHistory!.map((y) => y.year)).toEqual([1903, 1904, 1905, 1906, 1907]);
    const rows = h.years('m1');
    expect(rows.map((r) => r.year)).toEqual(books.map((y) => y.year));
    expect(rows[2]).toMatchObject({ taxes: 1002, roads: 200, powerSold: 7, plots: 3 });
    expect(rows[7].funds).toBe(5000);
    // carried again (a crash before the save was written): nothing doubles
    h.importBudgets([{ id: 'm1', funds: 5000, budgetHistory: books } as unknown as PlayerRecord], 5);
    expect(h.years('m1')).toHaveLength(8);
    // a year closed later goes in with the real funds
    h.recordYear('m1', year(1908, 10, 1), 1234);
    expect(h.years('m1').at(-1)).toMatchObject({ year: 1908, funds: 1234, taxes: 10 });
    fs.rmSync(dir, { recursive: true });
  });

  it('keeps CO2 a month per city, adds the world up, and ranks who emitted most', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-history-'));
    const h = new History(path.join(dir, 'history.db'));
    const row = (mayor: string, coal: number, industry: number, traffic: number) => ({
      mayor,
      population: 1,
      funds: 1,
      income: 0,
      supply: 0,
      demand: 0,
      sources: [],
      co2: { coal, industry, traffic },
    });
    h.recordMonth(1900, [row('a', 1.2, 0.3, 0.1), row('b', 0, 0.2, 0.2)]);
    h.recordMonth(1900 + 1 / 12, [row('a', 0.6, 0.3, 0.1), row('b', 0, 2.2, 0.2)]);
    h.recordMonth(1900 + 2 / 12, [{ ...row('c', 0, 0, 0), co2: undefined }]); // (an old row: no CO2)
    expect(h.co2('a').map((m) => m.coal)).toEqual([1.2, 0.6]);
    const w = h.worldCo2();
    expect(w).toHaveLength(2);
    expect(w[1].coal).toBe(0.6);
    expect(w[1].traffic).toBeCloseTo(0.3);
    const top = h.emittedSince(1900);
    expect(top.map((r) => r.mayor)).toEqual(['b', 'a']);
    expect(top[0].mt).toBeCloseTo(2.8 / 12);
    expect(
      h.emittedSince(1900.05).map((r) => r.mayor),
      'only the months since',
    ).toEqual(['b', 'a']);
    expect(h.emittedSince(1900.05)[1].mt).toBeCloseTo(1 / 12);
    fs.rmSync(dir, { recursive: true });
  });

  it('keeps crime, traffic, schools and parks a month per city (schools and parks once they are judged)', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-history-'));
    const h = new History(path.join(dir, 'history.db'));
    const row = (rates?: { crime: number; traffic: number; school?: number; park?: number }) => ({
      mayor: 'a',
      population: 1,
      funds: 1,
      income: 0,
      supply: 0,
      demand: 0,
      sources: [],
      rates,
    });
    h.recordMonth(1900, [row()]); // (an old row: no rates)
    h.recordMonth(1900 + 1 / 12, [row({ crime: 0.2, traffic: 0.1 })]);
    h.recordMonth(1900 + 2 / 12, [row({ crime: 0.4, traffic: 0.3, school: 0.5, park: 0.9 })]);
    expect(h.rates('a')).toEqual([
      { t: 1900 + 1 / 12, crime: 0.2, traffic: 0.1 },
      { t: 1900 + 2 / 12, crime: 0.4, traffic: 0.3, school: 0.5, park: 0.9 },
    ]);
    expect(
      h.rates('a', 100, 1900.1).map((m) => m.crime),
      "from a game year on (a graph's range)",
    ).toEqual([0.4]);
    fs.rmSync(dir, { recursive: true });
  });

  it('reads long histories in a bounded number of points, averaged over stretches of time', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-history-'));
    const h = new History(path.join(dir, 'history.db'));
    const MONTHS = 3000; // 250 game years: about five days of a server
    const row = (mayor: string, m: number) => ({
      mayor,
      population: m,
      funds: 2 * m,
      income: 10,
      supply: 0,
      demand: m,
      sources: [{ kind: 'coal' as const, mw: 100 }],
      co2: { coal: 1, industry: 2, traffic: m / 1000 },
    });
    for (let m = 0; m < MONTHS; m++) h.recordMonth(1900 + m / 12, [row('a', m), row('b', m)]);
    const last = 1900 + (MONTHS - 1) / 12;
    // a city's series
    const city = h.city('a', 500);
    expect(city.length).toBeLessThanOrEqual(500);
    expect(city.length).toBeGreaterThan(400);
    expect(city.at(-1)![0], 'the last stretch ends with the last month').toBeCloseTo(last);
    for (let i = 1; i < city.length; i++) expect(city[i][0]).toBeGreaterThan(city[i - 1][0]);
    for (const [t, pop, funds, income] of city) {
      const m = (t - 1900) * 12; // the stretch's last month; its average is a few months before
      expect(pop).toBeLessThanOrEqual(m);
      expect(pop).toBeGreaterThan(m - 8);
      expect(funds).toBeCloseTo(2 * pop, -1);
      expect(income).toBe(10);
    }
    expect(h.city('a'), 'everything when it fits').toHaveLength(MONTHS);
    expect(h.city('a', 1)).toEqual([[last, Math.round((MONTHS - 1) / 2), MONTHS - 1, 10]]);
    const power = h.power('a', 500);
    expect(power.length).toBeLessThanOrEqual(500);
    expect(power[0].made).toEqual({ coal: 100 });
    const co2 = h.co2('a', 240);
    expect(co2.length).toBeLessThanOrEqual(240);
    expect(co2[5]).toMatchObject({ coal: 1, industry: 2 });
    // the world's: each stretch the average of its months' totals
    const world = h.worldCo2(240);
    expect(world.length).toBeLessThanOrEqual(240);
    expect(world.length).toBeGreaterThan(200);
    expect(world.at(-1)!.t).toBeCloseTo(last);
    for (const w of world) {
      expect(w.coal).toBeCloseTo(2);
      expect(w.industry).toBeCloseTo(4);
    }
    expect(h.worldCo2(240), 'kept until a month is recorded').toBe(world);
    h.recordMonth(last + 1 / 12, [row('a', MONTHS)]);
    expect(h.worldCo2(240)).not.toBe(world);
    expect(h.city('nobody', 500)).toEqual([]);
    fs.rmSync(dir, { recursive: true });
  });

  it('indexes city_month by month', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-history-'));
    new History(path.join(dir, 'history.db'));
    const db = new DatabaseSync(path.join(dir, 'history.db'));
    const plan = db.prepare('EXPLAIN QUERY PLAN SELECT MIN(t) FROM city_month WHERE t >= 1900').all() as { detail: string }[];
    expect(plan.map((r) => r.detail).join(' ')).toMatch(/city_month_t/);
    db.close();
    fs.rmSync(dir, { recursive: true });
  });

  it('keeps disasters across a restart, for 30 days', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-history-'));
    const file = path.join(dir, 'history.db');
    const day = 86_400_000,
      now = Date.now();
    const h = new History(file);
    h.recordDisaster(2, now - 40 * day);
    h.recordDisaster(0, now - 2 * day); // drops the one 40 days old
    h.recordDisaster(6, now - 1000);
    // the server restarts: a new History on the same file
    const again = new History(file);
    expect(again.disastersSince(now - day)).toEqual([{ kind: 6, at: now - 1000 }]);
    expect(again.disastersSince(now - 50 * day).map((d) => d.kind)).toEqual([0, 6]);
    fs.rmSync(dir, { recursive: true });
  });
});
