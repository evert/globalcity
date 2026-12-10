// The route check (ROUTE_CHECK): a zone needs a road or rail tile touching it, and within ROUTE_BUDGET road tiles
// (rail counts a quarter) a zone of the kind it needs beside the road: homes need jobs (shops, industry, almost any
// other building), jobs need homes.
import { describe, it, expect, beforeAll } from 'vitest';
import { ROUTE_BUDGET, CHUNK, SCIENCE_MILESTONE } from '@globalcity/shared';
import { TestClient, resetServer, settle, waitFor, ticks } from './support/client.ts';
import { at } from './support/fixture.ts';

describe('route check', () => {
  let A: TestClient;
  let X: number, Y: number;
  const route = async (x: number, y: number) => (await A.query(X + x, Y + y)).route;
  const roadRow = async (y: number, x0: number, x1: number, tool: 'road' | 'rail' = 'road') => {
    for (let x = x0; x <= x1; x++) expect((await A.build(tool, X + x, Y + y)).ok, `${tool} at ${x},${y}`).toBe(true);
  };

  beforeAll(async () => {
    await resetServer({ routeCheck: true, routeCheckEvery: 1 });
    A = await TestClient.connect('Roadie', { v: 'test' });
    const s = await settle(A, [at('inland'), at('east')], 60, 28, { x0: 1, x1: 3, y0: 2, y1: 30 });
    X = s.x;
    Y = s.y;
    A.sendRaw({ t: 'devFunds', amount: 300_000 });
    await A.sync();
  });

  it('a zone with no road or rail touching it has no road', async () => {
    expect((await A.build('residential', X + 2, Y + 1)).ok).toBe(true);
    expect(await route(2, 1)).toBe('noRoad');
  });

  it('homes on a road with no jobs on it have no route; a shop on the road gives both a route', async () => {
    await roadRow(10, 0, 20);
    expect((await A.build('residential', X + 2, Y + 8)).ok).toBe(true);
    expect(await route(2, 8)).toBe('noJobs');
    expect((await A.build('commercial', X + 16, Y + 8)).ok).toBe(true);
    expect(await route(2, 8)).toBe('ok');
    expect(await route(16, 8)).toBe('ok');
  });

  it(`jobs more than ${ROUTE_BUDGET} road tiles away are out of reach`, async () => {
    await roadRow(16, 0, 58); // homes at 2, industry at 56: 53 tiles of road apart
    expect((await A.build('residential', X + 2, Y + 14)).ok).toBe(true);
    expect((await A.build('industrial', X + 56, Y + 14)).ok).toBe(true);
    expect(await route(2, 14)).toBe('noJobs');
    expect(await route(56, 14)).toBe('noHomes');
  });

  it('rail goes further: the same distance with rail in the middle is in reach', async () => {
    await roadRow(22, 0, 9);
    await roadRow(22, 10, 50, 'rail');
    await roadRow(22, 51, 58);
    expect((await A.build('residential', X + 2, Y + 20)).ok).toBe(true);
    expect((await A.build('industrial', X + 56, Y + 20)).ok).toBe(true);
    expect(await route(2, 20)).toBe('ok');
    expect(await route(56, 20)).toBe('ok');
    expect((await A.query(X + 2, Y + 20)).routeByTrain, 'the route rides the train').toBe(true);
    expect((await A.query(X + 2, Y + 8)).routeByTrain ?? false, 'a road-only route does not').toBe(false);
  });

  it('homes with a route grow; homes without one stay empty', { timeout: 120_000 }, async () => {
    // coal plants beside the homes on row 8 (route) and on row 14 (no route; the plant clear of the road on row 16, as
    // a power plant has jobs)
    expect((await A.build('coal', X + 5, Y + 7)).ok).toBe(true);
    expect((await A.build('coal', X + 5, Y + 12)).ok).toBe(true);
    const pop = async (y: number) => (await A.query(X + 2, Y + y)).zonePop ?? 0;
    for (let k = 0; k < 60 && (await pop(8)) === 0; k++) await A.waitTicks(0);
    expect(await pop(8), 'homes with a route to jobs grow').toBeGreaterThan(0);
    expect((await A.query(X + 2, Y + 14)).powered, 'the homes without a route have power').toBe(true);
    expect(await pop(14), 'homes with no route stay empty').toBe(0);
  });
});

describe('route check across cities', () => {
  let A: TestClient, B: TestClient;
  let E: number, R: number;

  beforeAll(async () => {
    await resetServer({ routeCheck: true, routeCheckEvery: 1 });
    A = await TestClient.connect('Commuter', { v: 'test' });
    B = await TestClient.connect('Employer', { v: 'test' });
    // A's plot, with dry land along its east edge; B takes the plot east of it
    const s = await settle(A, [at('inland'), at('east')], 12, 6, { x0: CHUNK - 12, x1: CHUNK - 12, y0: 4, y1: 50 });
    await B.claim(s.cx + 1, s.cy);
    A.sendRaw({ t: 'devFunds', amount: 100_000 });
    B.sendRaw({ t: 'devFunds', amount: 100_000 });
    await A.sync();
    await B.sync();
    E = (s.cx + 1) * CHUNK - 1; // A's easternmost column
    R = s.y + 4; // the road's row
  });

  it('homes find jobs in the next city along a road that runs into it', async () => {
    for (let x = E - 10; x <= E; x++) expect((await A.build('road', x, R)).ok, `A's road at ${x}`).toBe(true);
    for (let x = E + 1; x <= E + 8; x++) expect((await B.build('road', x, R)).ok, `B's road at ${x}`).toBe(true);
    expect((await A.build('residential', E - 6, R - 2)).ok).toBe(true);
    expect((await A.query(E - 6, R - 2)).route, 'no jobs anywhere yet').toBe('noJobs');
    expect((await B.build('commercial', E + 4, R - 2)).ok).toBe(true);
    const shop = await A.query(E + 4, R - 2);
    expect(shop.owner?.id, 'the shop is in the other city').toBe(B.id);
    expect((await A.query(E - 6, R - 2)).route, "A's homes reach B's shops").toBe('ok');
    expect(shop.route, "B's shops reach A's homes").toBe('ok');
  });
});

describe('route check: the city hall and the observatory have jobs', () => {
  let A: TestClient;
  let X: number, Y: number;
  const route = async (x: number, y: number) => (await A.query(X + x, Y + y)).route;

  beforeAll(async () => {
    await resetServer({ routeCheck: true, routeCheckEvery: 1 });
    A = await TestClient.connect('Civil', { v: 'test' });
    const s = await settle(A, [at('inland'), at('east')], 16, 14, { x0: 2, x1: 45, y0: 2, y1: 47 });
    X = s.x;
    Y = s.y;
    A.sendRaw({ t: 'devFunds', amount: 100_000 });
    A.sendRaw({ t: 'devPeak', pop: 80_000 }); // the city hall
    A.sendRaw({ t: 'devScience', amount: SCIENCE_MILESTONE.need, mine: true }); // the observatory
    await waitFor(() => ['cityhall', 'science'].every((b) => A.stats!.unlocked.includes(b)), 'the milestones', ticks(3));
  });

  for (const [tool, y] of [
    ['cityhall', 0],
    ['observatory', 8],
  ] as const)
    it(`homes on a road beside the ${tool} have a route to jobs`, async () => {
      for (let x = 0; x <= 14; x++) expect((await A.build('road', X + x, Y + y + 4)).ok).toBe(true);
      expect((await A.build('residential', X + 2, Y + y + 2)).ok).toBe(true);
      expect(await route(2, y + 2)).toBe('noJobs');
      const r = await A.build(tool, X + 9, Y + y + 1); // 4x4 from (8, y), beside the road below it
      expect(r.toasts.filter((t) => t.kind === 'error')).toEqual([]);
      expect(await route(2, y + 2)).toBe('ok');
    });
});
