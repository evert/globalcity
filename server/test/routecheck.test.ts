// The route check (ROUTE_CHECK): a zone needs a road or rail tile touching it, and within ROUTE_BUDGET road tiles
// (rail counts a quarter) a zone of the kind it needs beside the road: homes need jobs, jobs need homes.
import { describe, it, expect, beforeAll } from 'vitest';
import { ROUTE_BUDGET } from '@globalcity/shared';
import { TestClient, resetServer, settle, sleep, TICK } from './support/client.ts';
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
    const s = await settle(A, [at('inland'), at('east')], 50, 28, { x0: 2, x1: 12, y0: 2, y1: 30 });
    X = s.x;
    Y = s.y;
    A.sendRaw({ t: 'devFunds', amount: 300_000 });
    await sleep(TICK * 2);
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
    await roadRow(16, 0, 45);
    expect((await A.build('residential', X + 2, Y + 14)).ok).toBe(true);
    expect((await A.build('industrial', X + 42, Y + 14)).ok).toBe(true);
    expect(await route(2, 14)).toBe('noJobs');
    expect(await route(42, 14)).toBe('noHomes');
  });

  it('rail goes further: the same distance with rail in the middle is in reach', async () => {
    await roadRow(22, 0, 9);
    await roadRow(22, 10, 35, 'rail');
    await roadRow(22, 36, 45);
    expect((await A.build('residential', X + 2, Y + 20)).ok).toBe(true);
    expect((await A.build('industrial', X + 42, Y + 20)).ok).toBe(true);
    expect(await route(2, 20)).toBe('ok');
    expect(await route(42, 20)).toBe('ok');
  });

  it('homes with a route grow; homes without one stay empty', { timeout: 120_000 }, async () => {
    // coal plants beside the homes on row 8 (route) and on row 14 (no route)
    expect((await A.build('coal', X + 5, Y + 7)).ok).toBe(true);
    expect((await A.build('coal', X + 5, Y + 13)).ok).toBe(true);
    const pop = async (y: number) => (await A.query(X + 2, Y + y)).zonePop ?? 0;
    for (let k = 0; k < 60 && (await pop(8)) === 0; k++) await sleep(TICK);
    expect(await pop(8), 'homes with a route to jobs grow').toBeGreaterThan(0);
    expect((await A.query(X + 2, Y + 14)).powered, 'the homes without a route have power').toBe(true);
    expect(await pop(14), 'homes with no route stay empty').toBe(0);
  });
});
