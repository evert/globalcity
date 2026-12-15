// The budget's taxes by part (players.ts taxParts, bookTaxParts, roundedYear): the parts add up to the taxes line to
// the dollar, every year; books and years from before parts were kept load and show their taxes whole.
import { describe, it, expect, beforeAll } from 'vitest';
import {
  configureWorld,
  emptyBudgetYear,
  roundTaxBy,
  TAX_PARTS,
  TAX_RATE,
  TAX_MULT,
  CITYHALL_TAX_BONUS,
  SEAPORT_IND_TAX_BOOST,
  CRIME_TAX_LOSS,
  type BudgetYear,
  type TaxBy,
} from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Places } from '../src/places.ts';
import { Players, earn, taxParts, bookTaxParts, closeYear, budgetStats, type PlayerRecord } from '../src/players.ts';

const sum = (by: TaxBy | undefined): number => TAX_PARTS.reduce((s, k) => s + (by?.[k] ?? 0), 0);

/** A month of taxes the way the simulation books them. */
function taxMonth(p: PlayerRecord, rnd: () => number): void {
  const c = { R: rnd() * 900, C: rnd() * 40, I: rnd() * 60, civicJobs: rnd() < 0.5 ? rnd() * 6 : 0, seaport: rnd() < 0.5 };
  const { total, parts } = taxParts(c, rnd() < 0.5, CRIME_TAX_LOSS * rnd(), rnd() < 0.5 ? 0.1 : 0);
  earn(p, 'taxes', total / 12);
  if (total > 0) bookTaxParts(p, parts, 1 / 12);
}

/** A small seeded generator, so a failure repeats. */
function rng(seed: number): () => number {
  return () => (seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff;
}

describe('taxes by part', () => {
  let world: World;
  beforeAll(() => {
    configureWorld(512, 256);
    world = new World();
  });

  it('splits the tax formula into parts that add up to it', () => {
    const rnd = rng(7);
    for (let i = 0; i < 200; i++) {
      const R = rnd() * 2000,
        C = rnd() * 80,
        I = rnd() * 80,
        civicJobs = rnd() * 5,
        seaport = rnd() < 0.5,
        hall = rnd() < 0.5,
        bite = rnd(),
        comms = rnd() < 0.5 ? 0.1 : 0;
      const { total, parts } = taxParts({ R, C, I, civicJobs, seaport }, hall, CRIME_TAX_LOSS * bite, comms);
      // the formula as it was before the split
      const jobs = (C + I + civicJobs) * 8;
      const port = seaport ? I * 8 * SEAPORT_IND_TAX_BOOST : 0;
      const was = (R + jobs + port) * TAX_RATE * TAX_MULT * (hall ? 1 + CITYHALL_TAX_BONUS : 1) * (1 - CRIME_TAX_LOSS * bite) * (1 + comms);
      expect(total).toBeCloseTo(was, 6);
      expect(sum(parts)).toBeCloseTo(total, 6);
      expect(parts.crime!).toBeLessThanOrEqual(0);
      if (!hall) expect(parts.hall).toBe(0);
      if (!seaport) expect(parts.port).toBe(0);
    }
  });

  it('books the parts so they add up to the taxes line exactly, this year and closed years', () => {
    const players = new Players(world, new Places());
    const p = players.create();
    const rnd = rng(42);
    for (let year = 1900; year < 1908; year++) {
      for (let m = 0; m < 12; m++) {
        for (let step = 0; step < 3; step++) taxMonth(p, rnd);
        const now = budgetStats(p, year)!.current;
        expect(now.taxBy, 'the year so far has parts').toBeDefined();
        expect(sum(now.taxBy)).toBe(now.taxes);
      }
      const closed = closeYear(p, year);
      expect(closed.taxes).toBeGreaterThan(0);
      expect(sum(closed.taxBy)).toBe(closed.taxes);
      for (const v of Object.values(closed.taxBy!)) expect(Number.isInteger(v) && v !== 0).toBe(true);
    }
    // bounded: the save keeps only the last few years, each with at most one figure a part
    const b = budgetStats(p, 1908)!;
    expect(p.budgetHistory!.length).toBeLessThanOrEqual(5);
    for (const y of b.years) {
      expect(Object.keys(y.taxBy!).length).toBeLessThanOrEqual(TAX_PARTS.length);
      expect(sum(y.taxBy)).toBe(y.taxes);
    }
  });

  it('puts the rounding remainder on the biggest part', () => {
    // three parts of $0.4 each: rounded they are $0, the taxes $1
    expect(roundTaxBy({ res: 0.4, com: 0.45, ind: 0.4 }, 1)).toEqual({ com: 1 });
    expect(roundTaxBy({ res: 10.4, com: 2.4, ind: 2.4, crime: -0.4 }, 15)).toEqual({ res: 11, com: 2, ind: 2 });
    expect(roundTaxBy({}, 0)).toBeUndefined();
  });

  it('loads books and years from before parts were kept, and shows their taxes whole', () => {
    const old = new Players(world, new Places());
    const p = old.create();
    p.chunks.push('3,3');
    const oldYear = (year: number): BudgetYear => ({ ...emptyBudgetYear(year), taxes: 1200 + year - 1900, roads: 300 });
    p.budgetHistory = [oldYear(1901), oldYear(1902)];
    for (const y of p.budgetHistory) delete y.taxBy;
    const { taxBy: _none, ...book } = { ...emptyBudgetYear(0), taxes: 340.6, roads: 50 };
    p.yearBook = book; // an old book: taxes booked, no parts
    const state = JSON.parse(JSON.stringify(old.serialize()));

    const players = new Players(world, new Places());
    players.load(state);
    const q = players.players.get(p.id)!;
    const b = budgetStats(q, 1903)!;
    expect(b.years.map((y) => [y.year, y.taxes, y.taxBy])).toEqual([
      [1901, 1201, undefined],
      [1902, 1202, undefined],
    ]);
    expect(b.current.taxes).toBe(341);
    expect(b.current.taxBy, 'the old book shows its taxes whole').toBeUndefined();
    // more taxes this year: still whole (parts of part of a year would not add up)
    taxMonth(q, rng(3));
    expect(budgetStats(q, 1903)!.current.taxBy).toBeUndefined();
    expect(budgetStats(q, 1903)!.current.taxes).toBeGreaterThan(341);
    // the next year is booked by part
    const closed = closeYear(q, 1903);
    expect(closed.taxBy).toBeUndefined();
    taxMonth(q, rng(4));
    const next = budgetStats(q, 1904)!;
    expect(next.current.taxBy).toBeDefined();
    expect(sum(next.current.taxBy)).toBe(next.current.taxes);
    expect(next.years.map((y) => y.taxBy)).toEqual([undefined, undefined, undefined]);
  });
});
