// Nuclear meltdown (server/src/disasters.ts meltdown): a nuclear plant brought down by an earthquake or a tornado, or
// failing by itself, melts down (the tornado's path is random, so it isn't tested here): it is announced, it shows in the 'disasters' list, fire breaks out round it, and radioactive fallout
// covers the land about it; the fallout can't be bulldozed, and it fades in real time even while the city is frozen.
// The plant itself is fire-proof: a fire can't melt it down.
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, LOMASK, NUCLEAR, RADTILE, ZONEBIT, Disaster, type ActiveDisaster } from '@globalcity/shared';
import { TestClient, resetServer, configure, waitFor } from './support/client.ts';
import { at } from './support/fixture.ts';

const seen = (c: TestClient): ActiveDisaster[] => c.log.flatMap((m) => (m.t === 'disasters' ? m.list : []));

describe('nuclear meltdown', () => {
  let A: TestClient;
  let s: { cx: number; cy: number }, s2: { cx: number; cy: number };
  const count = (cx: number, cy: number, pred: (v: number) => boolean): number => A.chunk(cx, cy).filter(pred).length;
  const plants = (cx: number, cy: number): number => count(cx, cy, (v) => (v & ZONEBIT) !== 0 && (v & LOMASK) === NUCLEAR);
  const radiation = (cx: number, cy: number): number => count(cx, cy, (v) => (v & LOMASK) === RADTILE);

  /** A nuclear plant in the middle of plot (cx, cy) (claimed, bare desert). */
  async function plant(cx: number, cy: number): Promise<void> {
    const t0 = A.toasts.length;
    A.sendRaw({ t: 'devPlace', tool: 'nuclear', x: cx * CHUNK + 32, y: cy * CHUNK + 32 });
    await A.toastAfter(t0, /devPlace nuclear ok/);
    await waitFor(() => plants(cx, cy) === 1, 'the plant stands');
  }

  beforeAll(async () => {
    await resetServer();
    A = await TestClient.connect('Atomic', { v: 'test' });
    s = (await A.findFree(...at('desert')))!;
    await A.claim(s.cx, s.cy);
    A.sendRaw({ t: 'devFunds', amount: 500_000 });
    await A.waitTicks(1);
    s2 = (await A.findFree(s.cx + 1, s.cy))!;
    await A.claim(s2.cx, s2.cy);
    await A.subscribe([
      [s.cx, s.cy],
      [s2.cx, s2.cy],
    ]);
  });

  it('melts down when an earthquake brings the plant down', async () => {
    await plant(s.cx, s.cy);
    // nothing else stands on the bare desert, so the earthquake strikes the plant; a strike may be a spark (15%), which
    // does nothing to a plant that can't burn: then another one
    const t0 = A.toasts.length;
    for (let k = 0; k < 12 && plants(s.cx, s.cy) === 1; k++) {
      const t1 = A.toasts.length;
      A.sendRaw({ t: 'devDisaster', kind: Disaster.Earthquake });
      await A.toastAfter(t1, /devDisaster Earthquake: started/);
      await A.sync();
      await new Promise((r) => setTimeout(r, 150)); // (its tiles)
    }
    const t = await A.toastAfter(t0, /☢️ A nuclear plant melted down in/);
    expect(t.kind).toBe('error');
    await waitFor(() => seen(A).some((d) => d.kind === Disaster.Meltdown && d.ownerId === A.id), 'the meltdown in the disasters list');
    await waitFor(() => radiation(s.cx, s.cy) > 50, `fallout (${radiation(s.cx, s.cy)} tiles)`);
    expect(plants(s.cx, s.cy)).toBe(0);
  });

  it("leaves fallout that can't be bulldozed", async () => {
    const i = A.chunk(s.cx, s.cy).findIndex((v) => (v & LOMASK) === RADTILE);
    const t0 = A.toasts.length;
    A.send({ t: 'build', tool: 'bulldozer', x: s.cx * CHUNK + (i % CHUNK), y: s.cy * CHUNK + Math.floor(i / CHUNK) });
    await A.toastAfter(t0, /Can't bulldoze radiation/);
  });

  it("doesn't catch fire", async () => {
    await plant(s2.cx, s2.cy);
    const melted = (): number => A.toasts.filter((t) => /melted down/.test(t.msg)).length;
    const before = melted();
    for (const [dx, dy] of [
      [0, 0],
      [-1, -1],
      [2, 2],
      [0, 1], // the swirl
    ]) {
      const t0 = A.toasts.length;
      A.sendRaw({ t: 'devIgnite', x: s2.cx * CHUNK + 32 + dx, y: s2.cy * CHUNK + 32 + dy });
      await A.toastAfter(t0, /is not burnable/);
    }
    await A.waitTicks(2);
    expect(plants(s2.cx, s2.cy)).toBe(1);
    expect(melted()).toBe(before);
  });

  it('melts down by itself', async () => {
    const t0 = A.toasts.length;
    A.sendRaw({ t: 'devDisaster', kind: Disaster.Meltdown });
    await A.toastAfter(t0, /☢️ A nuclear plant melted down in/);
    await waitFor(() => radiation(s2.cx, s2.cy) > 50, `fallout (${radiation(s2.cx, s2.cy)} tiles)`);
    expect(plants(s2.cx, s2.cy)).toBe(0);
  });

  it('fades in real time, though the mayor is away and the city frozen', async () => {
    const B = await TestClient.connect('Watcher', { v: 'test' });
    await B.subscribe([
      [s.cx, s.cy],
      [s2.cx, s2.cy],
    ]);
    const rad = (cx: number, cy: number): number => B.chunk(cx, cy).filter((v) => (v & LOMASK) === RADTILE).length;
    await waitFor(() => rad(s2.cx, s2.cy) > 50, 'the watcher sees the fallout');
    await configure({ cityFreezeMs: 1, radiationMeanMs: 500 });
    await A.close(); // the city freezes: it takes no steps
    await waitFor(() => rad(s.cx, s.cy) + rad(s2.cx, s2.cy) === 0, `fallout gone (${rad(s.cx, s.cy) + rad(s2.cx, s2.cy)} tiles left)`, 10_000);
    await configure({ cityFreezeMs: 15 * 60_000 });
  });
});
