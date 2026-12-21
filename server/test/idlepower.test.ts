// A city whose mayor is away (frozen) keeps its energy running: its plants power its own zones first and sell only
// the surplus to a running neighbour, who pays for it, the money booked as the idle city's powerSold. An idle city
// short of power never buys: its zones beyond its own supply go dark, and its funds don't move.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { CHUNK, PWRBIT, POWER_PRICE_PER_UNIT, isWater, type PlayerStats } from '@globalcity/shared';
import { TestClient, resetServer, TICK } from './support/client.ts';
import { at } from './support/fixture.ts';

const FREEZE = 3000;
const CANDIDATES: [number, number][] = [at('inland'), at('east')];
const BUYER_ZONES = 6;

describe('an idle city’s power', () => {
  // S sells: a wind turbine (a few MW in a light wind) and two homes of its own; B buys: six homes and no plant
  let S: TestClient, B: TestClient;
  let Y: number, SX: number, BX: number;
  let surplus = 0;
  const sZones = (): [number, number][] => [
    [SX + 4, Y + 3],
    [SX + 7, Y + 3],
  ];
  const bZones = (): [number, number][] => Array.from({ length: BUYER_ZONES }, (_, k) => [BX + 1 + 3 * k, Y + 3] as [number, number]);
  const powered = (c: TestClient, [x, y]: [number, number]): boolean => ((c.tile(x, y) ?? 0) & PWRBIT) !== 0;
  /** n ticks with `awake` pinging and the other mayor quiet; the awake one's view of every tick's stats. */
  async function ticksWith(awake: TestClient, n: number): Promise<void> {
    for (let k = 0; k < n; k++) {
      awake.send({ t: 'ping' });
      await awake.waitTicks(0);
    }
  }
  /** Funds in the stats messages c got since log index `from`, in order. */
  const fundsSince = (c: TestClient, from: number): { funds: number; exported: number }[] =>
    c.log.slice(from).flatMap((m) => (m.t === 'stats' ? [{ funds: (m.stats as PlayerStats).funds, exported: (m.stats as PlayerStats).powerExported }] : []));

  beforeAll(async () => {
    await resetServer({ cityFreezeMs: FREEZE });
    S = await TestClient.connect('Idle-Seller');
    B = await TestClient.connect('Busy-Buyer');
    S.sendRaw({ t: 'devWeather', wind: 3.1 }); // a light wind: one turbine makes about 5 MW
  });
  afterAll(() => B.sendRaw({ t: 'devWeather' }));

  it('builds a small wind-powered town beside a town with no plant', { timeout: 60 * TICK + 30_000 }, async () => {
    let site: { cx: number; cy: number; Y: number } | null = null;
    for (const [ccx, ccy] of CANDIDATES) {
      const a = await S.findFree(ccx, ccy);
      if (!a) continue;
      const b = await B.findFree(a.cx + 1, a.cy);
      if (!b || b.cx !== a.cx + 1 || b.cy !== a.cy) continue;
      await S.subscribe([
        [a.cx, a.cy],
        [a.cx + 1, a.cy],
      ]);
      await B.subscribe([[a.cx + 1, a.cy]]);
      const ca = S.chunk(a.cx, a.cy),
        cb = S.chunk(a.cx + 1, a.cy);
      for (let y = 2; y < 50 && !site; y++) {
        let ok = true;
        for (let dy = 0; dy < 6 && ok; dy++) {
          for (let x = 40; x < 64; x++) if (isWater(ca[(y + dy) * 64 + x])) ok = false;
          for (let x = 0; x < 22; x++) if (isWater(cb[(y + dy) * 64 + x])) ok = false;
        }
        if (ok) site = { cx: a.cx, cy: a.cy, Y: a.cy * 64 + y };
      }
      if (site) break;
    }
    expect(site, 'an adjacent dry site').not.toBeNull();
    const { cx, cy } = site!;
    Y = site!.Y;
    SX = (cx + 1) * CHUNK - 24;
    BX = (cx + 1) * CHUNK;
    await S.claim(cx, cy);
    await B.claim(cx + 1, cy);
    S.sendRaw({ t: 'devFunds', amount: 50000 });
    S.sendRaw({ t: 'devScience', amount: 1e9 }); // (every plant researched)
    S.sendRaw({ t: 'devPeak', pop: 160000 });
    B.sendRaw({ t: 'devFunds', amount: 50000 });
    await S.sync();
    expect((await S.build('windfarm', SX + 1, Y + 1)).ok, 'the wind turbine').toBe(true);
    for (let x = SX + 2; x < BX; x++) await S.build('wire', x, Y + 1);
    for (const [x, y] of sZones()) expect((await S.build('residential', x, y)).ok).toBe(true);
    for (let x = BX; x < BX + 3 * BUYER_ZONES; x++) await B.build('wire', x, Y + 1);
    for (const [x, y] of bZones()) expect((await B.build('residential', x, y)).ok).toBe(true);
    // both playing: B buys what S has left over
    const t0 = Date.now();
    while (Date.now() - t0 < 30 * TICK && !((B.stats?.powerImported ?? 0) > 0 && (S.stats?.powerSupply ?? 0) > 0)) {
      S.send({ t: 'ping' });
      await ticksWith(B, 1);
    }
    // (the power spreads over a tick or two: what B buys settles first)
    for (let last = -1, k = 0; k < 10 && B.stats!.powerImported !== last; k++) {
      last = B.stats!.powerImported ?? 0;
      await ticksWith(B, 1);
    }
    const s = S.stats!;
    surplus = s.powerSupply - s.powerDemand;
    expect(s.powerDemand, 'S powers its own two homes').toBe(2);
    expect(surplus, 'S has a little power left over').toBeGreaterThan(0);
    expect(surplus, 'less than B lacks').toBeLessThan(BUYER_ZONES);
    expect(B.stats!.powerImported, 'B buys the surplus').toBe(surplus);
    expect(B.stats!.brownout, 'the rest of B goes dark').toBe(BUYER_ZONES - surplus);
    expect(S.stats!.brownout, 'none in S').toBe(0);
  });

  it('sells only its surplus while its mayor is away, and is paid for it', { timeout: FREEZE + 30 * TICK + 10_000 }, async () => {
    const quietAt = Date.now();
    while (Date.now() - quietAt < FREEZE + 2 * TICK) await ticksWith(B, 1);
    const from = S.log.length,
      toasts = S.toasts.length,
      sold0 = S.stats!.budget!.current.powerSold,
      year0 = S.stats!.budget!.current.year;
    await ticksWith(B, 8);
    // its own homes have their power, and only what is left over goes to B (not all the turbine makes)
    for (const z of sZones()) expect(powered(S, z), `S's home at ${z}`).toBe(true);
    expect(B.stats!.powerImported, 'B gets only the surplus').toBe(surplus);
    expect(S.stats!.powerExported, 'S sells it').toBe(surplus);
    // S earns it, tick by tick, on its own books
    const seen = fundsSince(S, from);
    expect(seen.length, 'S hears of its money while away').toBeGreaterThanOrEqual(4);
    for (let k = 1; k < seen.length; k++) expect(seen[k].funds - seen[k - 1].funds, `tick ${k}`).toBe(seen[k].exported * POWER_PRICE_PER_UNIT);
    const sold = S.stats!.budget!.current;
    if (sold.year === year0) expect(sold.powerSold, 'booked as power sold').toBeGreaterThan(sold0);
    expect(S.toasts.length, 'no news for the mayor away').toBe(toasts);
  });

  it('never buys while its mayor is away: its homes go without', { timeout: FREEZE + 30 * TICK + 10_000 }, async () => {
    // S is back; B goes quiet (it has no plant of its own)
    const quietAt = Date.now();
    while (Date.now() - quietAt < FREEZE + 2 * TICK) await ticksWith(S, 1);
    const funds = B.stats!.funds,
      from = B.log.length;
    await ticksWith(S, 8);
    expect(B.stats!.powerImported, 'B buys nothing').toBe(0);
    expect(S.stats!.powerExported, 'S sells nothing').toBe(0);
    for (const m of fundsSince(B, from)) expect(m.funds, "B's funds stay put").toBe(funds);
    expect(B.stats!.funds).toBe(funds);
    for (const z of bZones()) expect(powered(S, z), `B's home at ${z} is dark`).toBe(false);
    // all of each home, not just its centre: no lights left on at night
    for (const [x, y] of bZones())
      for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) expect(powered(S, [x + dx, y + dy]), `B's home at ${x},${y} (${dx},${dy})`).toBe(false);
    // and its mayor back, it buys again
    const t0 = Date.now();
    while (Date.now() - t0 < 10 * TICK && !((B.stats?.powerImported ?? 0) > 0)) {
      B.send({ t: 'ping' });
      await ticksWith(S, 1);
    }
    expect(B.stats!.powerImported, 'B buys again').toBe(surplus);
  });
});
