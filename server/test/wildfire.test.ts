// A wildfire surges at first (WILDFIRE_SURGE_MS): its city's fires spread faster (WILDFIRE_SPREAD_P) and fire
// stations can't hold them back. The same fire in the same well-covered park barely spreads without one. (Parks burn
// tile by tile, like woods; a zone that catches fire is rubble at once, which stops a fire.)
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, FIRE, LASTFIRE, RUBBLE, LASTRUBBLE, Disaster, isBurntKind, isTree } from '@globalcity/shared';
import { TestClient, resetServer, settle, configure, waitFor, ticks, TICK } from './support/client.ts';
import { at } from './support/fixture.ts';

describe('wildfire surge', () => {
  let A: TestClient;
  let X: number, Y: number;
  /** Burning or burnt-out tiles in the park (all of it within reach of the two fire stations). */
  const burnt = (): number => {
    let n = 0;
    for (let y = Y + 4; y <= Y + 12; y++)
      for (let x = X; x <= X + 20; x++) {
        if (burntAt(x, y)) n++;
      }
    return n;
  };
  /** Is it burning or burnt out (a burnt park is bare ground)? */
  const burntAt = (x: number, y: number): boolean => {
    const id = A.tile(x, y)! & 0xffff;
    return (id >= FIRE && id <= LASTFIRE) || (id >= RUBBLE && id <= LASTRUBBLE) || id === 0;
  };
  const fires = (): number => {
    let n = 0;
    for (const v of A.chunk(Math.floor(X / CHUNK), Math.floor(Y / CHUNK))) if ((v & 0xffff) >= FIRE && (v & 0xffff) <= LASTFIRE) n++;
    return n;
  };

  /** A new city: two powered fire stations over a park; `woods`: and the plot of woods beside it. */
  const town = async (woods = false): Promise<void> => {
    await resetServer();
    A = await TestClient.connect('Firewatch', { v: 'test' });
    const [fx, fy] = at('forest');
    const s = await settle(A, woods ? [[fx - 1, fy]] : [at('inland'), at('east')], 24, 16, { x0: 2, x1: 37, y0: 2, y1: 45 });
    X = s.x;
    Y = s.y;
    A.sendRaw({ t: 'devFunds', amount: 300_000 });
    A.sendRaw({ t: 'devPeak', pop: 20_000 }); // fire stations (and fires spreading into the city) come at 15,000
    // a coal plant, two fire stations touching it (powered), and a park filling the area below them
    expect((await A.build('coal', X + 1, Y + 1)).ok).toBe(true);
    expect((await A.build('fire', X + 5, Y + 1)).ok).toBe(true);
    expect((await A.build('fire', X + 8, Y + 1)).ok).toBe(true);
    for (let y = Y + 4; y <= Y + 12; y++) for (let x = X; x <= X + 20; x++) await A.build('park', x, y);
    await A.waitTicks(3);
    expect(burnt(), 'the park is whole').toBe(0);
  };
  beforeAll(() => town());

  it('a fire in the covered town barely spreads', { timeout: 30_000 }, async () => {
    const before = burnt();
    for (const [dx, dy] of [
      [3, 6],
      [6, 9],
      [9, 6],
    ])
      A.sendRaw({ t: 'devIgnite', x: X + dx, y: Y + dy });
    await A.waitTicks(7);
    const spread = burnt() - before;
    console.log('without a wildfire, tiles burnt:', spread);
    expect(spread, 'the fire stations hold the three fires to a few tiles').toBeLessThan(12);
    await waitFor(() => fires() === 0, 'the fires out', 30 * TICK).catch(() => undefined);
  });

  it('during a wildfire the same fire sweeps through, fire stations or not', { timeout: 30_000 }, async () => {
    const n = A.toasts.length;
    A.sendRaw({ t: 'devDisaster', kind: Disaster.Wildfire });
    await A.toastAfter(n, /devDisaster/);
    const before = burnt();
    for (const [dx, dy] of [
      [13, 6],
      [16, 9],
      [19, 6],
    ])
      A.sendRaw({ t: 'devIgnite', x: X + dx, y: Y + dy });
    await waitFor(() => burnt() - before >= 25, 'the fire sweeping through', ticks(8)).catch(() => undefined); // (checked below)
    const spread = burnt() - before;
    console.log('during the wildfire, tiles burnt:', spread);
    expect(spread, 'it spreads through the park').toBeGreaterThanOrEqual(25);
  });

  it('burnt woods are left where a forest burned, and grow back into it', { timeout: 120_000 }, async () => {
    // a second mayor on the all-woods plot
    const F = await TestClient.connect('Forester', { v: 'test' });
    const spot = (await F.findFree(...at('forest')))!;
    await F.claim(spot.cx, spot.cy);
    await F.subscribe([[spot.cx, spot.cy]]);
    const kinds = (): number[] => [...F.chunk(spot.cx, spot.cy)].map((v) => v & 0xffff);
    const burning = (): number => kinds().filter((k) => k >= FIRE && k <= LASTFIRE).length;
    const tree = F.chunk(spot.cx, spot.cy).findIndex((v, i) => isTree(v) && i % CHUNK > 20 && i % CHUNK < 44 && i > 20 * CHUNK);
    expect(tree, 'the plot has woods').toBeGreaterThanOrEqual(0);
    const x = spot.cx * CHUNK + (tree % CHUNK),
      y = spot.cy * CHUNK + Math.floor(tree / CHUNK);
    F.sendRaw({ t: 'devIgnite', x, y });
    await waitFor(() => burning() > 0, 'the fire');
    await waitFor(() => burning() === 0, 'the fire burnt out', 120 * TICK).catch(() => undefined); // (checked below)
    expect(kinds().filter((k) => isBurntKind(k)).length, 'burnt woods where the trees burned').toBeGreaterThan(0);
    expect((await F.query(x, y)).name).toBe('Burnt woods');
    await configure({ regrowMs: 500, regrowP: 1 });
    await waitFor(() => !kinds().some((id) => isBurntKind(id)), 'the woods grown back', 20 * TICK).catch(() => undefined);
    await configure({ regrowMs: 5 * 60_000, regrowP: 0.02 });
    expect(kinds().filter((k) => isBurntKind(k)).length, 'all grown back, in a city in play').toBe(0);
    expect(isTree(F.chunk(spot.cx, spot.cy)[tree]), 'woods again where the fire started').toBe(true);
    await F.close();
  });

  it('a city whose first answer from Venus gave its firefighters the suits holds a wildfire from the start', { timeout: 60_000 }, async () => {
    // (the wildfire's own fires start in the woods, off the park and away from the power plant)
    await A.close();
    await town(true);
    const [fx, fy] = at('forest');
    expect(await A.tryClaim(fx, fy), 'the woods are the city’s').toBe(true);
    A.sendRaw({ t: 'devVenus', fresh: true, answer: 1 });
    const n = A.toasts.length;
    A.sendRaw({ t: 'devDisaster', kind: Disaster.Wildfire });
    await A.toastAfter(n, /devDisaster/);
    const before = burnt();
    for (const [dx, dy] of [
      [3, 6],
      [6, 9],
      [9, 6],
    ])
      A.sendRaw({ t: 'devIgnite', x: X + dx, y: Y + dy });
    await A.waitTicks(7);
    const spread = burnt() - before;
    console.log('during a wildfire with the suits, tiles burnt:', spread);
    expect((await A.query(X + 5, Y + 1)).powered, 'the stations are at work').toBe(true);
    expect(spread, 'held to a few tiles, as without a wildfire').toBeLessThan(12);
  });
});
