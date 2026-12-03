// history.db: a save's budget books (budgetHistory in state.json) are carried over at boot with every line, their
// funds worked back from today's; the save keeps the last few years.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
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
});
