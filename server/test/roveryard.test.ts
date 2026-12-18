// The rover test yard (docs/mars-rover.md): a city builds it once the world has the Mars rovers research and the city
// has found Mars; solutions sent from its panel count only once the server has run them on every test of their level.
import { describe, it, expect, beforeAll } from 'vitest';
import { copy, techById, type ServerMsg } from '@globalcity/shared';
import { TestClient, resetServer, settle, textRe, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';

type Yard = Extract<ServerMsg, { t: 'roverYard' }>;
const GOOD = { 1: 'FWD; FWD; LFT; FWD; FWD; RGT; FWD; FWD; FWD', 2: 'FWD; FWD; SCAN; FWD; FWD; SCAN; RGT; FWD; FWD; SCAN' };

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

  it('is no tool before Mars is found, and needs the research', async () => {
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
    expect(r.ok, a.toastText()).toBe(true);
    r = await a.build('roveryard', spot.x + 7, spot.y + 2);
    expect(r.toasts.map((t) => t.msg)).toContain(copy.buildRules.applyBuildRules.yourCityAlreadyHasRoverYard);
  });

  it('keeps a level solved only once the server has run it, in order', async () => {
    a.send({ t: 'roverYard' });
    await waitFor(() => yards(a)[0], 'the yard');
    expect(yards(a)[0].yard.solved).toEqual({});
    expect(await solve(a, 2, GOOD[2]), 'level 2 is not open yet').toBeNull();
    expect(await solve(a, 1, 'FWD; FWD; FWD'), 'not at the flag').toBeNull();
    expect(await solve(a, 1, 'FWD; LOOK'), 'not in its kit').toBeNull();
    const t0 = Date.now();
    const y = await solve(a, 1, GOOD[1]);
    expect(y?.yard.solved[1]).toMatchObject({ size: 9, program: GOOD[1].replaceAll('; ', '\n') });
    const first = y!.yard.solved[1].at!;
    expect(first).toBeGreaterThanOrEqual(t0);
    const seen = b.log.length;
    const y2 = await solve(a, 2, GOOD[2]);
    expect(Object.keys(y2!.yard.solved)).toEqual(['1', '2']);
    // (solved again: still the first time)
    expect((await solve(a, 1, GOOD[1]))!.yard.solved[1].at).toBe(first);
    // another mayor sees the highest level on the city's claims (the yard's roof)
    const mine = (m: ServerMsg) => m.t === 'claims' && m.claims.some((c) => c.ownerId === a.id && c.yardLevel === 2);
    await waitFor(() => b.log.slice(seen).some(mine) || null, "the city's yard level");
  });

  it("doesn't take solutions from a city without a yard", async () => {
    expect(await solve(b, 1, GOOD[1])).toBeNull();
  });
});
