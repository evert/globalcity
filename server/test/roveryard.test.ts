// The rover test yard (docs/mars-rover.md): a city builds it once the world has the Mars rovers research and 10 minutes
// have gone by since its first rover lifted off; solutions sent from its panel count only once the server has run them
// on every test of their level.
import { describe, it, expect, beforeAll } from 'vitest';
import { ROVER_LAUNCH_MILESTONE, copy, techById, type ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, settle, textRe, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';
import { boardOf, ranksOf, solveLevel, yardOf } from '../src/roveryard.ts';
import type { PlayerRecord } from '../src/players.ts';

type Yard = Extract<ServerMsg, { t: 'roverYard' }>;
type Board = Extract<ServerMsg, { t: 'roverBoard' }>;
// (by level id: Forward and Turning, the first two)
const GOOD = { 12: 'FWD; FWD; FWD; FWD; DRL', 13: 'FWD; FWD; FWD; FWD; LFT; FWD; FWD; LFT; PIC' };
// (the first two base levels)
const B1 = 'GRAB; FWD; FWD; FWD; FWD; RGT; FWD; DROP',
  B2 = '@A; FWD; CABLE; JMP @A';

describe('rover test yard', () => {
  let a: TestClient, b: TestClient;
  let spot: { x: number; y: number };
  const yards = (c: TestClient): Yard[] => c.log.filter((m): m is Yard => m.t === 'roverYard');
  /** Send a solution; the yard sent back after it, or null with the toast that said no. */
  async function solve(c: TestClient, level: number, program: string): Promise<Yard | null> {
    const n = yards(c).length,
      t = c.toasts.length;
    c.send({ t: 'roverSolve', level, program });
    const r = await waitFor<Yard | 'no'>(() => yards(c)[n] ?? (c.hasToast(textRe(copy.roverYard.notSolved), t) ? 'no' : null), `an answer to level ${level}`);
    return r === 'no' ? null : r;
  }

  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Mayor-Yard');
    b = await TestClient.connect('Mayor-NoYard');
    spot = await settle(a, [at('inland')], 12, 10);
    await settle(b, [at('east')], 12, 10);
    a.sendRaw({ t: 'devFunds', amount: 1_000_000 });
  });

  it('is no tool before its rover lifted off, and needs the research', async () => {
    let r = await a.build('roveryard', spot.x + 2, spot.y + 2);
    expect(r.ok).toBe(false);
    expect(r.toasts.map((t) => t.msg)).toContain(copy.buildRules.applyBuildRules.unknownTool);
    a.sendRaw({ t: 'bodiesSeen', ids: ['mars'] });
    await waitFor(() => a.stats?.unlocked.includes('discover_mars') || null, 'Mars found');
    r = await a.build('roveryard', spot.x + 2, spot.y + 2);
    expect(r.ok).toBe(false);
    a.sendRaw({ t: 'devScience', amount: techById('marsrovers')!.cost });
    await waitFor(() => [...a.log].reverse().find((x) => x.t === 'science' && x.pool >= techById('marsrovers')!.cost), 'researched', 20_000);
    r = await a.build('roveryard', spot.x + 2, spot.y + 2);
    expect(
      r.toasts.map((t) => t.msg),
      'not before its rover lifted off',
    ).toContain(copy.buildRules.applyBuildRules.unknownTool);
    // (a rover in orbit at Mars, as if it lifted off long ago: launches.test.ts has the 10 minutes)
    const told = a.toasts.length;
    a.sendRaw({ t: 'devSpace', done: ['probe', 'mars', 'marsrover'] });
    await waitFor(() => a.stats?.unlocked.includes(ROVER_LAUNCH_MILESTONE.id) || null, 'the rover milestone');
    await waitFor(() => a.hasToast(textRe(copy.marsRover.milestone.news), told) || null, 'its news');
    r = await a.build('roveryard', spot.x + 2, spot.y + 2);
    expect(r.ok, a.toastText()).toBe(true);
    r = await a.build('roveryard', spot.x + 7, spot.y + 2);
    expect(r.toasts.map((t) => t.msg)).toContain(copy.buildRules.applyBuildRules.yourCityAlreadyHasRoverYard);
  });

  it('keeps the programs behind the first and best solves, for leaderboards', () => {
    const p = {} as PlayerRecord;
    expect(solveLevel(p, 12, 'FWD; FWD; FWD; DRL', 1)).toBe(false);
    expect(p.roverYardSolves).toBeUndefined();
    expect(solveLevel(p, 12, GOOD[12], 1000)).toBe(true);
    expect(solveLevel(p, 12, GOOD[12], 2000)).toBe(true);
    const k = p.roverYardSolves![12];
    expect(k.count).toBe(2);
    expect(k.first).toMatchObject({ program: GOOD[12].replaceAll('; ', '\n'), at: 1000 });
    expect(k.size.at).toBe(1000);
  });

  it('keeps a level solved only once the server has run it, in order', async () => {
    a.send({ t: 'roverYard' });
    await waitFor(() => yards(a)[0], 'the yard');
    expect(yards(a)[0].yard.solved).toEqual({});
    expect(await solve(a, 13, GOOD[13]), 'level 2 is not open yet').toBeNull();
    expect(await solve(a, 12, 'FWD; FWD; FWD; DRL'), 'not on the mark').toBeNull();
    expect(await solve(a, 12, 'FWD; LOOK'), 'not in its kit').toBeNull();
    expect(await solve(a, 1, 'FWD; FWD; LFT; FWD; FWD; RGT; FWD; FWD; FWD'), 'a level no longer there').toBeNull();
    const t0 = Date.now();
    const told = a.log.length;
    const y = await solve(a, 12, GOOD[12]);
    // (its rover's panel hears the yard's new memory at once)
    await waitFor(() => a.log.slice(told).some((m) => m.t === 'marsRover') || null, 'its rover told');
    expect(y?.yard.solved[12]).toMatchObject({ size: 5, program: GOOD[12].replaceAll('; ', '\n') });
    const first = y!.yard.solved[12].at!;
    expect(first).toBeGreaterThanOrEqual(t0);
    const seen = b.log.length;
    const y2 = await solve(a, 13, GOOD[13]);
    expect(Object.keys(y2!.yard.solved)).toEqual(['12', '13']);
    // (solved again: still the first time)
    expect((await solve(a, 12, GOOD[12]))!.yard.solved[12].at).toBe(first);
    // another mayor sees the highest level on the city's claims (the yard's roof)
    const mine = (m: ServerMsg) => m.t === 'claims' && m.claims.some((c) => c.ownerId === a.id && c.yardLevel === 2);
    await waitFor(() => b.log.slice(seen).some(mine) || null, "the city's yard level");
  });

  it('opens the base levels once the city can build on Mars, or with one solved before', async () => {
    // (no base site: refused, though its page asks)
    expect(yards(a).at(-1)!.yard.building).toBeUndefined();
    expect(await solve(a, 21, B1)).toBeNull();
    const p = {} as PlayerRecord;
    expect(yardOf(p).building).toBeUndefined();
    expect(solveLevel(p, 21, B1)).toBe(false);
    expect(yardOf(p, true).building).toBe(true);
    expect(solveLevel(p, 22, B2, 1, true), 'B1 first').toBe(false);
    expect(solveLevel(p, 21, B1, 1, true)).toBe(true);
    // (solved before they waited for it: they stay open)
    expect(solveLevel(p, 22, B2)).toBe(true);
  });

  it("doesn't take solutions from a city without a yard", async () => {
    expect(await solve(b, 12, GOOD[12])).toBeNull();
  });

  it("answers a level's leaderboard only to a mayor who has solved it, with no programs", async () => {
    const boards = (c: TestClient): Board[] => c.log.filter((m): m is Board => m.t === 'roverBoard');
    async function board(c: TestClient, level: number): Promise<Board> {
      const n = boards(c).length;
      c.send({ t: 'roverBoard', level });
      return waitFor(() => boards(c)[n], `the board of ${level}`);
    }
    expect((await board(b, 12)).board, 'not solved by b').toBeUndefined();
    expect((await board(a, 14)).board, 'not solved by a').toBeUndefined();
    const r = await board(a, 12);
    expect(r.board!.scores.size.top[0]).toMatchObject({ rank: 1, value: 5, me: true });
    expect(r.board!.scores.size.me.rank).toBe(1);
    expect(JSON.stringify(r)).not.toContain('FWD');
    const n = a.log.length;
    a.send({ t: 'roverRanks' });
    const ranks = await waitFor(() => a.log.slice(n).find((m) => m.t === 'roverRanks'), 'the ranks');
    expect(ranks).toMatchObject({ ranks: { 12: 1, 13: 1 } });
  });
});

describe('rover yard leaderboards', () => {
  let k = 0;
  /** a mayor with level 12 solved at these scores (or with no record of it) */
  const mayor = (best?: { size: number; cycles: number; power: number; at?: number }, extra: Partial<PlayerRecord> = {}): PlayerRecord =>
    ({
      id: `m${++k}`,
      name: `Mayor ${k}`,
      cityName: `City ${k}`,
      color: '#123456',
      ...(best ? { roverYard: { 12: { ...best, program: 'FWD\nDRL' } } } : {}),
      ...extra,
    }) as PlayerRecord;
  /** a mayor whose solves are kept: each at its own time */
  const solver = (...runs: { size: number; cycles: number; power: number; at: number }[]): PlayerRecord => {
    const p = mayor();
    for (const r of runs) {
      const b = p.roverYard?.[12];
      p.roverYard = {
        12: b
          ? { size: Math.min(b.size, r.size), cycles: Math.min(b.cycles, r.cycles), power: Math.min(b.power, r.power), program: 'x', at: b.at }
          : { ...r, program: 'x' },
      };
      const s = p.roverYardSolves?.[12];
      const run = { program: `SECRET${r.at}`, ...r };
      const pick = (key: 'size' | 'cycles' | 'power') => (s && s[key][key] <= r[key] ? s[key] : run);
      p.roverYardSolves = {
        12: s
          ? { first: s.first, size: pick('size'), cycles: pick('cycles'), power: pick('power'), count: s.count + 1 }
          : { first: run, size: run, cycles: run, power: run, count: 1 },
      };
    }
    return p;
  };

  it('is refused before solving', () => {
    const me = mayor(),
      other = mayor({ size: 5, cycles: 9, power: 3, at: 1 });
    expect(boardOf([me, other], me, 12)).toBeNull();
    expect(boardOf([me, other], other, 999), 'no such level').toBeNull();
    expect(ranksOf([me, other], me)).toEqual({});
  });

  it('ranks by each score, the earlier ahead of an equal, from the exact best solves', () => {
    const a = solver({ size: 6, cycles: 20, power: 9, at: 100 }, { size: 5, cycles: 30, power: 9, at: 300 });
    const b = solver({ size: 5, cycles: 25, power: 8, at: 200 });
    const c = solver({ size: 7, cycles: 20, power: 8, at: 50 });
    const board = boardOf([a, b, c], a, 12)!;
    const top = (key: 'size' | 'cycles' | 'power') => board.scores[key].top.map((r) => [r.name, r.value, r.at]);
    // (a reached 5 instructions at 300, b at 200)
    expect(top('size')).toEqual([
      [b.name, 5, 200],
      [a.name, 5, 300],
      [c.name, 7, 50],
    ]);
    expect(top('cycles')).toEqual([
      [c.name, 20, 50],
      [a.name, 20, 100],
      [b.name, 25, 200],
    ]);
    expect(top('power')).toEqual([
      [c.name, 8, 50],
      [b.name, 8, 200],
      [a.name, 9, 100],
    ]);
    expect(board.scores.size.top.map((r) => r.rank)).toEqual([1, 2, 3]);
    expect(board.scores.size.me).toMatchObject({ rank: 2, value: 5, me: true, city: a.cityName, color: '#123456' });
    expect(board.scores.size.top.filter((r) => r.me)).toHaveLength(1);
    expect(ranksOf([a, b, c], a)).toEqual({ 12: 2 });
    expect(ranksOf([a, b, c], c)).toEqual({ 12: 1 });
  });

  it('falls back on the best scores kept from before solves were, and leaves out monuments', () => {
    const old = mayor({ size: 4, cycles: 40, power: 2, at: 10 });
    const older = mayor({ size: 4, cycles: 50, power: 2 });
    const kept = solver({ size: 5, cycles: 30, power: 3, at: 20 });
    // (its best from before, 4, is better than what it has sent since)
    const both = solver({ size: 6, cycles: 35, power: 3, at: 30 });
    both.roverYard![12].size = 4;
    both.roverYard![12].at = 5;
    const gone = mayor({ size: 1, cycles: 1, power: 1, at: 1 }, { monument: { at: 1, population: 9, founderId: 'x' } });
    const board = boardOf([old, older, kept, both, gone], kept, 12)!;
    expect(board.scores.size.top.map((r) => [r.name, r.value])).toEqual([
      [older.name, 4],
      [both.name, 4],
      [old.name, 4],
      [kept.name, 5],
    ]);
    expect(board.scores.size.top[0].at).toBeUndefined();
    expect(board.scores.size.top[1].at).toBe(5);
    expect(board.scores.cycles.top.map((r) => r.value)).toEqual([30, 35, 40, 50]);
    expect(boardOf([gone], gone, 12), 'a monument asks nothing').toBeNull();
  });

  it('sends no programs', () => {
    const a = solver({ size: 6, cycles: 20, power: 9, at: 100 });
    const b = mayor({ size: 5, cycles: 25, power: 8, at: 200 });
    const json = JSON.stringify(boardOf([a, b], a, 12));
    expect(json).not.toContain('SECRET');
    expect(json).not.toContain('FWD');
    expect(json).not.toContain('program');
  });

  it('gives my own rank outside the top ten', () => {
    const others = Array.from({ length: 14 }, (_, i) => mayor({ size: 5 + i, cycles: 10, power: 1, at: i }));
    const me = mayor({ size: 30, cycles: 10, power: 1, at: 99 });
    const board = boardOf([...others, me], me, 12)!;
    expect(board.scores.size.top).toHaveLength(10);
    expect(board.scores.size.top.some((r) => r.me)).toBe(false);
    expect(board.scores.size.me).toMatchObject({ rank: 15, value: 30, me: true });
    // (equal cycles and power: the earliest first, so me last)
    expect(board.scores.cycles.me.rank).toBe(15);
    expect(ranksOf([...others, me], me)).toEqual({ 12: 15 });
  });
});
