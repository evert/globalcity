// A city whose mayor goes quiet freezes (no growth/decline, no taxes or upkeep); a neighbour keeps buying power
// from its plant, which the frozen city is paid for (idlepower.test.ts); the city resumes when the mayor is back.
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, isWater, type PlayerStats } from '@globalcity/shared';
import { TestClient, resetServer, TICK } from './support/client.ts';
import { at } from './support/fixture.ts';

const FREEZE = 4000;
const CANDIDATES: [number, number][] = [at('inland'), at('east')];

describe('frozen cities', () => {
  let A: TestClient, B: TestClient;
  beforeAll(async () => {
    await resetServer({ cityFreezeMs: FREEZE });
    A = await TestClient.connect('Away-A');
    B = await TestClient.connect('Neighbour-B');
  });

  it('builds two neighbouring towns, one powered by the other', { timeout: 60 * TICK + 30_000 }, async () => {
    // two adjacent free chunks with a dry band across the border
    let site: { cx: number; cy: number; Y: number } | null = null;
    for (const [ccx, ccy] of CANDIDATES) {
      const a = await A.findFree(ccx, ccy);
      if (!a) continue;
      const b = await B.findFree(a.cx + 1, a.cy);
      if (!b || b.cx !== a.cx + 1 || b.cy !== a.cy) continue;
      await A.subscribe([[a.cx, a.cy]]);
      await B.subscribe([[a.cx + 1, a.cy]]);
      const ca = A.chunk(a.cx, a.cy),
        cb = B.chunk(a.cx + 1, a.cy);
      for (let y = 4; y < 50 && !site; y++) {
        let ok = true;
        for (let dy = 0; dy < 10 && ok; dy++) {
          for (let x = 40; x < 64; x++) if (isWater(ca[(y + dy) * 64 + x])) ok = false;
          for (let x = 0; x < 16; x++) if (isWater(cb[(y + dy) * 64 + x])) ok = false;
        }
        if (ok) site = { cx: a.cx, cy: a.cy, Y: a.cy * 64 + y };
      }
      if (site) break;
    }
    expect(site, 'an adjacent dry site').not.toBeNull();
    const { cx, cy, Y } = site!,
      AX = (cx + 1) * CHUNK - 24,
      BX = (cx + 1) * CHUNK;
    await A.claim(cx, cy);
    await B.claim(cx + 1, cy);
    A.sendRaw({ t: 'devFunds', amount: 50000 });
    B.sendRaw({ t: 'devFunds', amount: 50000 });
    await A.build('coal', AX + 1, Y + 1);
    for (let x = AX + 4; x < BX; x++) await A.build('wire', x, Y + 1);
    for (let i = 0; i < 4; i++) await A.build('residential', AX + 5 + i * 4, Y + 4);
    for (let x = AX; x < BX; x++) await A.build('road', x, Y + 6);
    for (let x = BX; x < BX + 3; x++) await B.build('wire', x, Y + 1);
    await B.build('residential', BX + 4, Y + 1);
    await B.build('residential', BX + 8, Y + 1);
    for (let x = BX; x < BX + 12; x++) await B.build('road', x, Y + 3);
    // let A grow while A keeps "playing" (pings)
    const t0 = Date.now();
    while (Date.now() - t0 < 60 * TICK && !((A.stats?.population ?? 0) > 0 && (B.stats?.powerImported ?? 0) > 0)) {
      A.send({ t: 'ping' });
      B.send({ t: 'ping' });
      await B.waitTicks(0);
    }
    expect(A.stats!.population, 'A grew').toBeGreaterThan(0);
    expect(B.stats!.powerImported, 'B imports power from A').toBeGreaterThan(0);
  });

  it("freezes the quiet mayor's city, and the neighbour keeps its power", { timeout: FREEZE + 20 * TICK + 10_000 }, async () => {
    // A goes quiet; B keeps pinging
    const quietAt = Date.now();
    while (Date.now() - quietAt < FREEZE + 2 * TICK) {
      B.send({ t: 'ping' });
      await B.waitTicks(0);
    }
    const frozenStats = JSON.stringify(A.stats);
    for (let k = 0; k < 8; k++) {
      B.send({ t: 'ping' });
      await B.waitTicks(0); // (counted in server ticks: a slow machine can't make this pass)
    }
    const a = JSON.parse(frozenStats) as Record<string, unknown>,
      b = A.stats as unknown as Record<string, unknown>;
    const changed = Object.keys(b)
      .filter((k) => JSON.stringify(a[k]) !== JSON.stringify(b[k]))
      .map((k) => `${k} ${JSON.stringify(a[k])} -> ${JSON.stringify(b[k])}`);
    // nothing changes in it but the power it sells to B (its energy runs on), and the money for it
    const POWER_KEYS = new Set(['funds', 'budget', 'powerExported', 'powerTradeNet', 'lastIncome']);
    expect(
      changed.filter((c) => !POWER_KEYS.has(c.split(' ')[0])),
      'the frozen city changed',
    ).toEqual([]);
    expect((B.stats as PlayerStats).powerImported, 'the neighbour keeps power while A is frozen').toBeGreaterThan(0);
    expect((A.stats as PlayerStats).powerExported, 'sold by A').toBe((B.stats as PlayerStats).powerImported);
    expect(A.stats!.funds, 'A is paid for it').toBeGreaterThan(a.funds as number);
  });

  it('resumes the city when its mayor is back', async () => {
    // (stats came while it was frozen too, for the power it sold: the taxes show it runs again)
    const taxes = (): string => JSON.stringify([A.stats!.budget!.current.year, A.stats!.budget!.current.taxes]);
    const t0 = taxes();
    for (let k = 0; k < 10 && taxes() === t0; k++) {
      A.send({ t: 'ping' });
      B.send({ t: 'ping' });
      await B.waitTicks(0);
    }
    expect(taxes(), 'the city resumed').not.toBe(t0);
  });
});
