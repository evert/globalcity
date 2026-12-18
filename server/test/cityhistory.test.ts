// The hidden City history dialog: every city's population and money once a game month (history.db), any city on request, and the list of
// cities to pick from. And the hidden Emissions dialog: the world's CO2 over time and who emitted most.
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { resetServer, closeAll, TestClient, waitFor, settle, sleep } from './support/client.ts';
import { at } from './support/fixture.ts';
import { BUDGET_YEARS_SENT, EXPENSE_LINES, INCOME_LINES } from '@globalcity/shared';

describe('city history', () => {
  let a: TestClient, b: TestClient;
  beforeAll(async () => {
    await resetServer();
    a = await TestClient.connect('Chronicler');
    b = await TestClient.connect('Neighbour');
    const s = await settle(a, [at('inland'), at('east')], 6, 6);
    expect((await a.build('residential', s.x + 2, s.y + 2)).ok).toBe(true);
    expect((await a.build('industrial', s.x + 2, s.y + 6)).ok).toBe(true); // industry: CO2
    await settle(b, [at('east'), at('inland')], 6, 6);
  });
  afterAll(closeAll);

  it("records a point a month, and shows another mayor's city with the list of cities", async () => {
    await a.waitTicks(2 * 30 + 2); // two game months
    b.cityHistory = null;
    b.send({ t: 'cityHistory', id: a.welcome!.player.id, list: true });
    const m = await waitFor(() => b.cityHistory, 'cityHistory');
    expect(m.city?.id).toBe(a.welcome!.player.id);
    const h = m.city!.history;
    expect(h.length, 'two monthly points and now').toBeGreaterThanOrEqual(3);
    for (let i = 1; i < h.length; i++) expect(h[i][0]).toBeGreaterThan(h[i - 1][0]);
    // and its money: funds, and the month's income
    for (const [, pop, funds, income] of h) expect([pop, funds, income].every(Number.isFinite)).toBe(true);
    expect(h[h.length - 1][2], 'funds now').toBe(a.stats!.funds);
    // and its completed years, from history.db (tests run a game month a step: some years have closed)
    expect(m.city!.years.length).toBeGreaterThan(0);
    for (const [t, funds, net] of m.city!.years) expect([t, funds, net].every(Number.isFinite)).toBe(true);
    expect(m.cities!.map((c) => c.id)).toEqual(expect.arrayContaining([a.welcome!.player.id, b.welcome!.player.id]));
    // without an id: my own city, and no list
    b.cityHistory = null;
    b.send({ t: 'cityHistory' });
    const mine = await waitFor(() => b.cityHistory, 'cityHistory');
    expect(mine.city?.id).toBe(b.welcome!.player.id);
    expect(mine.cities).toBeUndefined();
    // CO2 a month, by source
    expect(m.city!.co2!.length).toBeGreaterThanOrEqual(3);
    expect(m.city!.co2!.at(-1)!.industry).toBeGreaterThan(0);
    // its power now, for the Energy tab: the same stats as the last power point
    const e = m.city!.energy!;
    expect(e.powerDemand).toBe(m.city!.power!.at(-1)!.used);
    for (const v of [e.powerSupply, e.powerImported, e.powerExported, e.powerTradeNet]) expect(Number.isFinite(v)).toBe(true);
    expect(e.lastYear, 'a completed year').toMatchObject({ year: expect.any(Number), power: expect.any(Number), powerSold: expect.any(Number) });
  });

  it("sends another mayor's budget, as their own Budget panel has it", async () => {
    b.cityHistory = null;
    b.send({ t: 'cityHistory', id: a.welcome!.player.id });
    const m = await waitFor(() => b.cityHistory, 'cityHistory');
    await a.waitTicks(1);
    const mine = a.stats!.budget!;
    const sent = m.city!.budget!;
    expect(sent.years.length).toBeGreaterThan(0);
    expect(sent.years.length).toBeLessThanOrEqual(BUDGET_YEARS_SENT);
    // the completed years are a's own (a year may have closed since: compare the ones both have)
    const both = sent.years.filter((y) => mine.years.some((o) => o.year === y.year));
    expect(both.length).toBeGreaterThan(0);
    for (const y of both) expect(y).toEqual(mine.years.find((o) => o.year === y.year));
    for (const y of [...sent.years, sent.current]) for (const k of [...INCOME_LINES, ...EXPENSE_LINES]) expect(Number.isFinite(y[k])).toBe(true);
    expect(m.city!.debt).toBe(0);
  });

  it('adds up the world’s CO2 and ranks the emitters', async () => {
    b.emissions = null;
    b.send({ t: 'emissions' });
    const e = await waitFor(() => b.emissions, 'emissions');
    expect(e.world.length).toBeGreaterThanOrEqual(2);
    for (let i = 1; i < e.world.length; i++) expect(e.world[i].t).toBeGreaterThan(e.world[i - 1].t);
    expect(e.top[0].id).toBe(a.welcome!.player.id);
    expect(e.top[0].cityName).toBeTruthy();
    expect(e.top[0].mt).toBeGreaterThan(0);
    expect(e.total).toBeGreaterThanOrEqual(e.top[0].mt);
    expect(e.mine, 'b emits nothing').toBeUndefined();
    a.emissions = null;
    a.send({ t: 'emissions' });
    expect((await waitFor(() => a.emissions, 'emissions')).mine).toMatchObject({ rank: 1 });
  });

  it('answers a socket asking too often at its pace, the latest question last', async () => {
    const c = await TestClient.connect('Impatient');
    const answers = () => c.log.filter((m) => m.t === 'emissions' || m.t === 'cityHistory').length;
    for (let i = 0; i < 8; i++) c.send({ t: 'emissions' });
    c.send({ t: 'cityHistory', id: a.welcome!.player.id });
    await waitFor(() => answers() >= 4, 'the first few at once');
    await sleep(300);
    expect(answers(), 'a few at once').toBe(4);
    // then the latest of each kind, one every 2 s
    await waitFor(() => answers() >= 6, 'the waiting ones', 8000);
    await sleep(2500);
    expect(answers()).toBe(6);
    const last = c.log.filter((m) => m.t === 'cityHistory');
    expect(last.length).toBe(1);
  });
});
