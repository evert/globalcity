// Monuments: a city above MONUMENT_MIN_POP can be retired as a monument. The plots pass to a frozen monument
// record (same names, flagged in claims, off the leaderboard, never claimable), the mayor gets a fresh start
// (starting funds, no plots) and can found a new city.
import { describe, it, expect, beforeAll } from 'vitest';
import { STARTING_FUNDS, type ClaimInfo, type ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, settle, waitFor, TICK, ticks } from './support/client.ts';
import { at } from './support/fixture.ts';

type Science = Extract<ServerMsg, { t: 'science' }>;
const lastScience = (c: TestClient): Science | undefined => [...c.log].reverse().find((m): m is Science => m.t === 'science');
const scienceCount = (c: TestClient): number => c.log.filter((m) => m.t === 'science').length;
/** Wait for n more 'science' messages (one every 6 ticks). */
const scienceMsgs = (c: TestClient, n: number): Promise<unknown> => {
  const want = scienceCount(c) + n;
  return waitFor(() => scienceCount(c) >= want, `${n} science messages`, ticks(6 * n + 6));
};

describe('monument', () => {
  let A: TestClient, B: TestClient;
  let s: { cx: number; cy: number; x: number; y: number };
  let key: string;
  let cityName: string | undefined;
  let mc: ClaimInfo;
  beforeAll(async () => {
    await resetServer({ monumentMinPop: 1 });
    A = await TestClient.connect('Builder', { v: 'test' });
    B = await TestClient.connect('Onlooker', { v: 'test' });
  });

  it('founds a small working town and people move in', { timeout: 60 * TICK + 30_000 }, async () => {
    s = await settle(A, [at('inland')], 22, 12, { x0: 3, x1: 39, y0: 3, y1: 47 });
    key = `${s.cx},${s.cy}`;
    const { x: X, y: Y } = s;
    // (fixed 40 ms sleeps between builds before; the build acks now)
    await A.build('coal', X + 1, Y + 1);
    for (let x = X + 4; x < X + 20; x++) await A.build('wire', x, Y + 1);
    for (let i = 0; i < 5; i++) await A.build('residential', X + 5 + i * 3, Y + 3);
    for (let x = X; x < X + 21; x++) await A.build('road', x, Y + 5);
    await waitFor(() => (A.stats?.population ?? 0) > 0, 'people', 60 * TICK).catch(() => undefined); // (checked below)
    expect(A.stats!.population, 'the town grew').toBeGreaterThan(0);
    cityName = A.claims.get(key)?.cityName;
  });

  it('gets a university, which researches for the world', { timeout: 30 * TICK + 10_000 }, async () => {
    const { x: X, y: Y } = s;
    A.sendRaw({ t: 'devFunds', amount: 200_000 });
    // a line from the coal plant across the road, and the university below it (5x4 from (X, Y+6))
    await A.build('wire', X + 1, Y + 4);
    await A.build('wire', X + 1, Y + 5);
    A.sendRaw({ t: 'devPlace', tool: 'university', x: X + 1, y: Y + 7 });
    await waitFor(() => (lastScience(B)?.pool ?? 0) > 0, 'science', 30 * TICK).catch(() => undefined); // (checked below)
    expect(lastScience(B)?.pool, 'its science reached the pool').toBeGreaterThan(0);
  });

  it('retires it as a monument and the mayor starts over', async () => {
    const welcomesBefore = A.welcomes,
      n = A.toasts.length;
    A.send({ t: 'monument' });
    await A.toastAfter(n, /is now a monument/); // (after the fresh welcome and the broadcasts)
    expect(A.welcomes, 'a fresh welcome after the monument').toBe(welcomesBefore + 1);
    expect({ pop: A.stats!.population, chunks: A.stats!.chunks, funds: A.stats!.funds }).toEqual({ pop: 0, chunks: 0, funds: STARTING_FUNDS });
    mc = A.claims.get(key)!;
    expect(mc, 'the claim passed to the monument').toBeDefined();
    expect(mc.monument).toBe(true);
    expect(mc.ownerId).not.toBe(A.id);
    expect(mc.cityName).toBe(cityName);
    expect(mc.ownerName).toBe('Builder');
    await B.sync(); // (B's news went out before A's toast)
    expect(B.claims.get(key)?.monument, 'other players are told about the monument').toBe(true);
    expect(B.hasToast(/retired .* as a monument/), 'announcement for other players').toBe(true);
  });

  it("takes no part in research: its university adds nothing, and it isn't among the contributors", async () => {
    await scienceMsgs(B, 1); // the first science message made after the monument
    const before = lastScience(B)!.pool;
    await scienceMsgs(B, 2);
    expect(lastScience(B)!.pool, "the monument's university adds nothing").toBe(before);
    expect(lastScience(B)!.top.map((t) => t.id)).not.toContain(mc.ownerId);
  });

  it('stays frozen, unclaimable and off the leaderboard', async () => {
    await scienceMsgs(B, 1); // the sim ran on
    const after = B.claims.get(key);
    expect(after?.monument).toBe(true);
    expect(after?.pop, 'the monument did not change').toBe(mc.pop);
    expect(await B.tryClaim(s.cx, s.cy), 'claiming the monument plot is refused').toBe(false);
    expect(B.claims.get(key)?.ownerId, 'the monument plot was not claimed').toBe(mc.ownerId);
    A.leaderboard = null;
    A.send({ t: 'leaderboard' });
    const lb = await waitFor(() => A.leaderboard, 'leaderboard');
    expect(
      lb.entries.some((e) => e.id === mc.ownerId),
      'monument on the leaderboard',
    ).toBe(false);
  });

  it('lets the mayor found a new city', async () => {
    const s2 = await A.findFree(s.cx + 3, s.cy);
    expect(s2).not.toBeNull();
    A.send({ t: 'claim', cx: s2!.cx, cy: s2!.cy });
    // up to 5 s: a busy machine is slow
    await waitFor(() => A.claims.get(`${s2!.cx},${s2!.cy}`)?.ownerId === A.id, `a new city at ${s2!.cx},${s2!.cy}`).catch(() => undefined);
    expect(A.claims.get(`${s2!.cx},${s2!.cy}`)?.ownerId, `new city (${A.toastText()})`).toBe(A.id);
  });
});
