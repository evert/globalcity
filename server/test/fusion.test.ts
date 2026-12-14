// Fusion power (helium3.ts, sim.ts he3Step): a fusion plant makes its 3 GW only while its city has helium 3, and
// burns it as it runs. Cities short of it buy it on the world market from cities with more than they keep for their
// own plants; a seller never sells what it keeps.
import { describe, it, expect, beforeAll } from 'vitest';
import { FUSION_POWER, HE3_CITY_MAX_KG, he3Keep, techById } from '@globalcity/shared';
import { TestClient, resetServer, settle, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';

describe('fusion power and the helium 3 market', () => {
  let a: TestClient, b: TestClient;
  const fusion = (c: TestClient) => c.stats!.powerSources?.find((x) => x.kind === 'fusion');
  /** Set c's helium 3 and wait for the sim to have seen it. */
  async function setHe3(c: TestClient, kg: number): Promise<void> {
    c.sendRaw({ t: 'devHe3', kg });
    await c.waitTicks(2);
  }

  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Mayor-Fusion');
    b = await TestClient.connect('Mayor-Moonminer');
    for (const [c, site] of [
      [a, at('inland')],
      [b, at('east')],
    ] as const) {
      const s = await settle(c, [site], 12, 10);
      c.sendRaw({ t: 'devFunds', amount: 10_000_000 });
      await c.build('residential', s.x + 9, s.y + 1); // a zone, so the city is simulated
      (c as TestClient & { spot?: typeof s }).spot = s;
    }
  });

  it('the fusion plant needs Fusion power research', async () => {
    const s = (a as TestClient & { spot: { x: number; y: number } }).spot;
    const r = await a.build('fusion', s.x + 3, s.y + 4);
    expect(r.ok).toBe(false);
    expect(r.toasts.map((t) => t.msg).join(' ')).toMatch(/fusion power/i);
    a.sendRaw({ t: 'devScience', amount: techById('fusion')!.cost });
    await waitFor(() => [...a.log].reverse().find((x) => x.t === 'science' && x.pool >= techById('fusion')!.cost), 'researched', 20_000);
    for (const c of [a, b]) {
      const t = (c as TestClient & { spot: { x: number; y: number } }).spot;
      const built = await c.build('fusion', t.x + 3, t.y + 4);
      expect(
        built.toasts.filter((x) => x.kind === 'error' && !/helium 3/.test(x.msg)),
        'built',
      ).toEqual([]);
      expect(built.ok).toBe(true);
    }
  });

  it('without helium 3 it makes nothing, and says so', async () => {
    await a.waitTicks(2);
    expect(fusion(a)?.count).toBe(1);
    expect(fusion(a)?.mw).toBe(0);
    expect(a.stats!.he3).toMatchObject({ kg: 0, plants: 1, fuel: 0 });
    expect(a.hasToast(/fusion plant has no helium 3/)).toBe(true);
  });

  it('with helium 3 it makes its full power and burns it', async () => {
    await setHe3(b, 0); // nobody sells yet
    await setHe3(a, 2);
    expect(fusion(a)?.mw).toBe(FUSION_POWER);
    expect(a.stats!.he3!.fuel).toBe(1);
    const before = a.stats!.he3!.kg;
    await a.waitTicks(3);
    expect(a.stats!.he3!.kg, 'burnt as it runs').toBeLessThan(before);
    expect(a.stats!.he3!.kg).toBeGreaterThan(1.99); // (a kg lasts a day)
  });

  it('a city keeps what its own plants need: it sells nothing below that', async () => {
    await setHe3(a, 0);
    await setHe3(b, he3Keep(1)); // b's own week of burn: nothing to spare
    await a.waitTicks(3);
    expect(fusion(a)?.mw, 'a gets none').toBe(0);
    expect(b.stats!.he3!.sellKgDay).toBe(0);
    expect(fusion(b)?.mw, 'b runs on its own').toBe(FUSION_POWER);
  });

  it('cities short of helium 3 buy it from cities with more than they keep', async () => {
    await setHe3(b, he3Keep(1) + 3);
    await waitFor(() => (a.stats?.he3?.buyKgDay ?? 0) > 0, 'a buys', 20_000);
    await a.waitTicks(2);
    expect(fusion(a)?.mw, 'bought fuel runs a').toBe(FUSION_POWER);
    expect(a.stats!.he3!.buyKgDay).toBeCloseTo(1, 1); // one plant's burn, a day
    expect(b.stats!.he3!.sellKgDay).toBeGreaterThan(0);
    expect(b.stats!.he3!.kg, 'b keeps its own').toBeGreaterThan(he3Keep(1));
    expect(a.hasToast(/Buying helium 3/)).toBe(true);
    expect(b.hasToast(/Selling helium 3/)).toBe(true);
  });

  it('a stock is bounded', async () => {
    a.sendRaw({ t: 'devHe3', kg: HE3_CITY_MAX_KG + 1 });
    await a.waitTicks(1);
    expect(a.stats!.he3!.kg).toBeLessThanOrEqual(HE3_CITY_MAX_KG);
  });
});
