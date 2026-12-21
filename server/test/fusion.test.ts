// Fusion power (helium3.ts, sim.ts he3Step): a fusion plant makes its 3 GW only while its own city has helium 3, and
// burns it as it runs. There is no trade in it: a city without any gets none from others, and its plants stop.
import { describe, it, expect, beforeAll } from 'vitest';
import { FUSION_POWER, TERMINAL_STOCK_KG, copy, techById } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Places } from '../src/places.ts';
import { Players } from '../src/players.ts';
import { TestClient, resetServer, configure, settle, textRe, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';

describe('fusion power on helium 3', () => {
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
    // (both have had helium 3: the milestone that lets them know of the plant, fusionmilestones.test.ts)
    for (const c of [a, b]) {
      c.sendRaw({ t: 'devHe3', kg: 1 });
      await waitFor(() => c.stats!.unlocked.includes('helium3') || null, 'the helium 3 milestone');
      await setHe3(c, 0);
    }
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

  it('is fire-proof, like the nuclear plant', async () => {
    const s = (a as TestClient & { spot: { x: number; y: number } }).spot;
    a.sendRaw({ t: 'devIgnite', x: s.x + 4, y: s.y + 5 });
    await waitFor(() => a.hasToast(/not burnable/) || null, 'the fire refused');
    await a.waitTicks(2);
    expect(fusion(a)?.count, 'still standing').toBe(1);
  });

  it('without helium 3 it makes nothing, and says so', async () => {
    await a.waitTicks(2);
    expect(fusion(a)?.count).toBe(1);
    expect(fusion(a)?.mw).toBe(0);
    expect(a.stats!.he3).toEqual({ kg: 0, plants: 1, fuel: 0 });
    expect(a.hasToast(textRe(copy.cityEvents.he3Step.yourFusionPlantPlantsOut(1)))).toBe(true);
    const s = (a as TestClient & { spot: { x: number; y: number } }).spot;
    const q = await a.query(s.x + 5, s.y + 6);
    expect(q.power).toMatchObject({ now: 0, max: FUSION_POWER, he3: { kg: 0, plants: 1, fuel: 0 } });
  });

  it('with helium 3 it makes its full power and burns it', async () => {
    await setHe3(a, 2);
    expect(fusion(a)?.mw).toBe(FUSION_POWER);
    expect(a.stats!.he3!.fuel).toBe(1);
    const before = a.stats!.he3!.kg;
    await a.waitTicks(3);
    expect(a.stats!.he3!.kg, 'burnt as it runs').toBeLessThan(before);
    expect(a.stats!.he3!.kg).toBeGreaterThan(1.99); // (a kg lasts a day)
  });

  it('no helium 3 or money moves between cities: one without any stays without', async () => {
    await setHe3(a, 0);
    await setHe3(b, 50); // plenty to spare, beside b's own plant
    const funds = { a: a.stats!.funds, b: b.stats!.funds };
    await a.waitTicks(6);
    expect(a.stats!.he3!.kg, 'a gets none').toBe(0);
    expect(fusion(a)?.mw, 'so a makes nothing').toBe(0);
    expect(fusion(b)?.mw, 'b runs on its own').toBe(FUSION_POWER);
    expect(b.stats!.he3!.kg, 'b only burns its own').toBeGreaterThan(49.99);
    expect(b.stats!.he3!.kg).toBeLessThan(50);
    // (the cities are far apart: no power trade either, so nothing at all is booked between them)
    expect(a.stats!.budget!.current.powerBought).toBe(0);
    expect(b.stats!.budget!.current.powerSold).toBe(0);
    expect(a.stats!.funds - funds.a, 'a pays nobody').toBeGreaterThan(-1_000_000);
    expect(b.stats!.funds - funds.b, 'b earns nothing from a').toBeLessThan(1_000_000);
    expect(a.hasToast(/buying|bought/i) || b.hasToast(/selling|sold/i)).toBe(false);
  });

  it('running dry stops it once, without flickering', async () => {
    await setHe3(a, 0.00003); // about 2.6 s of one plant's burn: a few ticks
    const seen: number[] = [];
    for (let i = 0; i < 14; i++) {
      await a.waitTicks(1);
      seen.push(fusion(a)?.mw ?? -1);
    }
    expect(seen.at(-1), 'stopped').toBe(0);
    for (let i = 1; i < seen.length; i++) expect(seen[i], `never back up: ${seen.join(', ')}`).toBeLessThanOrEqual(seen[i - 1]);
    expect(seen.filter((mw) => mw > 0 && mw < FUSION_POWER).length, 'at most one part step').toBeLessThanOrEqual(1);
    expect(a.stats!.he3).toEqual({ kg: 0, plants: 1, fuel: 0 });
  });

  it('burns on while its mayor is away and the city frozen', async () => {
    await setHe3(a, 2);
    await configure({ cityFreezeMs: 1 }); // (a sends nothing more: its city freezes)
    try {
      const before = a.stats!.he3!.kg;
      await waitFor(() => a.stats!.he3!.kg < before - 1e-6 || null, 'burnt while frozen');
      expect(fusion(a)?.mw ?? FUSION_POWER, 'still fuelled').toBe(FUSION_POWER);
    } finally {
      await configure({ cityFreezeMs: 15 * 60_000 });
    }
  });

  it('a stock is bounded', async () => {
    a.sendRaw({ t: 'devHe3', kg: TERMINAL_STOCK_KG + 1 });
    await a.waitTicks(1);
    expect(a.stats!.he3!.kg).toBeLessThanOrEqual(TERMINAL_STOCK_KG);
  });
});

describe('helium 3 in old saves', () => {
  it('drops what the old world market kept in a city stats', () => {
    const players = new Players(new World(), new Places());
    const p = players.create('Trader');
    (p as { he3?: number }).he3 = 12; // (as saved before the goods market)
    const state = JSON.parse(JSON.stringify(players.serialize()));
    state.players[0].stats.he3 = { kg: 12, plants: 1, fuel: 1, buyKgDay: 0.5, sellKgDay: 0 };
    const again = new Players(new World(), new Places());
    again.load(state);
    const q = again.players.get(p.id)!;
    expect(q.goods).toEqual({ he3: 12 });
    expect(q.stats.he3).toEqual({ kg: 12, plants: 1, fuel: 1 });
  });
});
