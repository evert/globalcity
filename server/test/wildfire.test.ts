// A wildfire surges at first (WILDFIRE_SURGE_MS): its city's fires spread faster (WILDFIRE_SPREAD_P) and fire
// stations can't hold them back. The same fire in the same well-covered park barely spreads without one. (Parks burn
// tile by tile, like woods; a zone that catches fire is rubble at once, which stops a fire.)
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, FIRE, LASTFIRE, RUBBLE, LASTRUBBLE, Disaster } from '@globalcity/shared';
import { TestClient, resetServer, settle, sleep, TICK } from './support/client.ts';
import { at } from './support/fixture.ts';

describe('wildfire surge', () => {
  let A: TestClient;
  let X: number, Y: number;
  /** Burning or burnt-out tiles in the park (all of it within reach of the two fire stations). */
  const burnt = (): number => {
    let n = 0;
    for (let y = Y + 4; y <= Y + 12; y++)
      for (let x = X; x <= X + 20; x++) {
        const id = A.tile(x, y)! & 0xffff;
        if ((id >= FIRE && id <= LASTFIRE) || (id >= RUBBLE && id <= LASTRUBBLE) || id === 0) n++; // a burnt park is bare ground
      }
    return n;
  };
  const fires = (): number => {
    let n = 0;
    for (const v of A.chunk(Math.floor(X / CHUNK), Math.floor(Y / CHUNK))) if ((v & 0xffff) >= FIRE && (v & 0xffff) <= LASTFIRE) n++;
    return n;
  };

  beforeAll(async () => {
    await resetServer();
    A = await TestClient.connect('Firewatch', { v: 'test' });
    const s = await settle(A, [at('inland'), at('east')], 24, 16, { x0: 2, x1: 37, y0: 2, y1: 45 });
    X = s.x;
    Y = s.y;
    A.sendRaw({ t: 'devFunds', amount: 300_000 });
    A.sendRaw({ t: 'devPeak', pop: 20_000 }); // fire stations (and fires spreading into the city) come at 15,000
    await sleep(TICK * 2);
    // a coal plant, two fire stations touching it (powered), and a park filling the area below them
    expect((await A.build('coal', X + 1, Y + 1)).ok).toBe(true);
    expect((await A.build('fire', X + 5, Y + 1)).ok).toBe(true);
    expect((await A.build('fire', X + 8, Y + 1)).ok).toBe(true);
    for (let y = Y + 4; y <= Y + 12; y++) for (let x = X; x <= X + 20; x++) await A.build('park', x, y);
    await sleep(TICK * 4);
    expect(burnt(), 'the park is whole').toBe(0);
  });

  it('a fire in the covered town barely spreads', { timeout: 30_000 }, async () => {
    const before = burnt();
    for (const [dx, dy] of [
      [3, 6],
      [6, 9],
      [9, 6],
    ])
      A.sendRaw({ t: 'devIgnite', x: X + dx, y: Y + dy });
    await sleep(TICK * 8);
    const spread = burnt() - before;
    console.log('without a wildfire, tiles burnt:', spread);
    expect(spread, 'the fire stations hold the three fires to a few tiles').toBeLessThan(12);
    for (let k = 0; k < 30 && fires() > 0; k++) await sleep(TICK);
  });

  it('during a wildfire the same fire sweeps through, fire stations or not', { timeout: 30_000 }, async () => {
    A.sendRaw({ t: 'devDisaster', kind: Disaster.Wildfire });
    await sleep(300);
    const before = burnt();
    for (const [dx, dy] of [
      [13, 6],
      [16, 9],
      [19, 6],
    ])
      A.sendRaw({ t: 'devIgnite', x: X + dx, y: Y + dy });
    await sleep(TICK * 8);
    const spread = burnt() - before;
    console.log('during the wildfire, tiles burnt:', spread);
    expect(spread, 'it spreads through the park').toBeGreaterThanOrEqual(25);
  });
});
