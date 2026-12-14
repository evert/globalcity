// Science (science.ts): a powered university makes science for the world's shared pool, more with more funding (which
// costs money), credited to its mayor. The pool unlocks power plants in history's order for every mayor at once: the
// nuclear plant is refused until the world has researched fission, then anyone can build it (the population
// milestones of the others still apply), and everyone hears of the breakthrough.
import { describe, it, expect, beforeAll } from 'vitest';
import { TECHS, techFor, gameYearAmount, RESEARCH_COST, SCIENCE_MILESTONE, type ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, configure, settle, waitFor, ticks, TICK } from './support/client.ts';
import { at } from './support/fixture.ts';

type Science = Extract<ServerMsg, { t: 'science' }>;
const lastScience = (c: TestClient): Science | undefined => [...c.log].reverse().find((m): m is Science => m.t === 'science');
const scienceCount = (c: TestClient): number => c.log.filter((m) => m.t === 'science').length;
/** Wait for the next 'science' message (one every 6 ticks). */
const nextScience = (c: TestClient): Promise<unknown> => {
  const want = scienceCount(c) + 1;
  return waitFor(() => scienceCount(c) >= want, 'a science message', ticks(12));
};
const toasts = (r: { toasts: { kind: string; msg: string }[] }): string => r.toasts.map((t) => `${t.kind}: ${t.msg}`).join(' | ');

describe('science', () => {
  let A: TestClient, B: TestClient;
  let X: number, Y: number;
  beforeAll(async () => {
    await resetServer();
    A = await TestClient.connect('Mayor-Lab', { v: 'test' });
    B = await TestClient.connect('Mayor-Other', { v: 'test' });
    const s = await settle(A, [at('inland'), at('east')], 16, 10, { x0: 2, x1: 45, y0: 2, y1: 51 });
    X = s.x;
    Y = s.y;
    A.sendRaw({ t: 'devFunds', amount: 200000 });
    A.sendRaw({ t: 'devPeak', pop: 250000 }); // the university comes at 200,000
    await A.sync();
  });

  it('every client hears of the shared research on welcome', () => {
    const s = lastScience(B);
    expect(s?.pool).toBe(0);
    expect(s?.top).toEqual([]);
  });

  it('the nuclear plant needs fission first', async () => {
    const r = await A.build('nuclear', X + 12, Y + 6);
    expect(toasts(r)).toMatch(/need nuclear fission \(1954\)/);
  });

  it('a powered university makes science for the pool, credited to its mayor; funding sets how much and what it costs', async () => {
    let r = await A.build('university', X + 2, Y + 2); // 5x4 from (X+1, Y+1)
    expect(toasts(r).includes('error'), toasts(r)).toBe(false);
    r = await A.build('coal', X + 7, Y + 2); // 4x4 touching it: powers it
    expect(toasts(r).includes('error'), toasts(r)).toBe(false);
    await A.build('residential', X + 2, Y + 7); // a zone, so the city is simulated
    await A.waitTicks(3);
    let q = await A.query(X + 2, Y + 2);
    expect(q.research, 'the query shows the research').toBeDefined();
    expect(q.research!.funding).toBe(1);
    expect(q.research!.perHour).toBeGreaterThan(0);
    A.send({ t: 'fund', x: X + 2, y: Y + 2, funding: 2 }); // (handled before the query)
    q = await A.query(X + 2, Y + 2);
    expect(q.research!.funding).toBe(2);
    expect(q.research!.costPerYear).toBe(gameYearAmount(RESEARCH_COST * 2));
    // another mayor can't touch it
    B.send({ t: 'fund', x: X + 2, y: Y + 2, funding: 0 });
    await B.sync();
    expect((await A.query(X + 2, Y + 2)).research!.funding).toBe(2);
    await waitFor(
      () => (lastScience(B)?.pool ?? 0) > 0 && (A.stats!.budget?.current.research ?? 0) > 0,
      'science in the pool and research in the budget',
      ticks(8), // the science message comes every 6 ticks
    ).catch(() => undefined); // (checked below)
    const s = lastScience(B)!;
    expect(s.pool).toBeGreaterThan(0);
    expect(s.top[0]?.name).toBe('Mayor-Lab');
    expect(A.stats!.budget!.current.research, 'research is its own budget line').toBeGreaterThan(0);
  });

  it('RESEARCH_SPEED (a dev setting) multiplies what universities make', async () => {
    const base = (await A.query(X + 2, Y + 2)).research!.perHour;
    await configure({ researchSpeed: 10 });
    expect((await A.query(X + 2, Y + 2)).research!.perHour).toBeCloseTo(base * 10, -1); // (both rounded)
    await configure({ researchSpeed: 1 });
  });

  it("keeps researching while its mayor is away (a frozen city's university still works for the world)", async () => {
    await configure({ cityFreezeMs: 1 }); // every city freezes as soon as its mayor is gone
    const id = A.id,
      token = A.token;
    await A.close();
    await B.waitTicks(1); // frozen
    await nextScience(B); // made after the freeze
    const before = lastScience(B)!.pool;
    await nextScience(B);
    expect(lastScience(B)!.pool, 'the pool still grows').toBeGreaterThan(before);
    await configure({ cityFreezeMs: 15 * 60_000 });
    A = await TestClient.connect('Mayor-Lab', { v: 'test', resume: { id, token } });
  });

  it('contributing 1,000 science is a milestone, which unlocks the observatory (one per city)', async () => {
    expect(A.stats!.unlocked).not.toContain('science');
    expect(toasts(await A.build('observatory', X + 6, Y + 7))).toMatch(/observatory unlocks when your universities/);
    A.sendRaw({ t: 'devScience', amount: SCIENCE_MILESTONE.need, mine: true });
    await waitFor(() => A.stats!.unlocked.includes('science'), 'the science milestone', ticks(2)).catch(() => undefined); // (checked below)
    expect(A.stats!.unlocked).toContain('science');
    expect(A.stats!.science).toBeGreaterThanOrEqual(SCIENCE_MILESTONE.need);
    let r = await A.build('observatory', X + 6, Y + 7); // 4x4 from (X+5, Y+6)
    expect(toasts(r).includes('error'), toasts(r)).toBe(false);
    r = await A.build('observatory', X + 12, Y + 1);
    expect(toasts(r)).toMatch(/already has an observatory/);
  });

  it('a breakthrough unlocks it for everyone, with the news (and a mayor who was away hears of it on their return)', async () => {
    const C = await TestClient.connect('Mayor-Away', { v: 'test' });
    const away = { id: C.id, token: C.token };
    await C.close();
    const n = B.toasts.length;
    expect(A.hasToast(/can now build a nuclear/i), 'no nuclear plant news before fission (the city passed 150,000 long ago)').toBe(false);
    A.sendRaw({ t: 'devScience', amount: techFor('nuclear')!.cost });
    const news = await B.toastAfter(n, /New research: Nuclear fission! Cities of 150,000 people or more can now build a nuclear plant\./, TICK * 10);
    expect(news.big).toBe(true);
    await A.toastAfter(0, /150,000 people! You can build a nuclear plant now/, TICK * 6); // and now it is news
    const r = await A.build('nuclear', X + 12, Y + 6);
    expect(toasts(r).includes('error'), toasts(r)).toBe(false);
    expect(lastScience(A)!.pool).toBeGreaterThanOrEqual(techFor('nuclear')!.cost);
    const back = await TestClient.connect('Mayor-Away', { v: 'test', resume: away });
    await back.toastAfter(0, /New research: Nuclear fission! Cities of 150,000 people or more can now build a nuclear plant\./, TICK * 4); // the same news as everyone's
    const again = await TestClient.connect('Mayor-Away', { v: 'test', resume: away });
    await again.sync(); // (the news would come with the welcome)
    expect(again.hasToast(/New research: Nuclear fission/), 'told only once').toBe(false);
  });

  it('universities keep making science (and earning the milestone) when everything is researched', async () => {
    A.sendRaw({ t: 'devScience', amount: TECHS.at(-1)!.cost * 2 }); // the whole timeline done
    await A.waitTicks(1);
    const before = A.stats!.science ?? 0;
    await waitFor(() => (A.stats!.science ?? 0) > before, 'more science', ticks(4)).catch(() => undefined); // (checked below)
    expect(A.stats!.science ?? 0, "the city's science still grows").toBeGreaterThan(before);
  });
});
