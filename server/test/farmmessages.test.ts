// Farms over the wire: starting one, what its page is told and what its neighbours see, and that a farmer can do nothing
// but farm their own land.
import { describe, it, expect, beforeAll } from 'vitest';
import { CHUNK, LOT_H, LOT_W, isFieldTile, isRoad, isTrack, type ClientMsg, type ServerMsg, type ToolId } from '@globalcity/shared';
import { TestClient, resetServer, ticks, waitFor } from './support/client.ts';
import { site } from './support/fixture.ts';

type Of<T extends ServerMsg['t']> = Extract<ServerMsg, { t: T }>;
/** What a socket has been sent of the farms. */
class Ear {
  farm: Of<'myFarm'>['farm'] = null;
  days: Of<'farmDay'>['day'][] = [];
  shows: Of<'farmShow'>['list'] = [];
  offers: Of<'farmOffers'>['list'] = [];
  constructor(c: TestClient) {
    c.ws.on('message', (raw: Buffer, bin: boolean) => {
      if (bin) return;
      const m = JSON.parse(raw.toString()) as ServerMsg;
      if (m.t === 'myFarm') this.farm = m.farm;
      else if (m.t === 'farmDay') this.days.push(m.day);
      else if (m.t === 'farmShow') this.shows.push(...m.list);
      else if (m.t === 'farmOffers') this.offers = m.list;
    });
  }
}

describe('a farm beside a city', () => {
  let farmer: TestClient, mayor: TestClient, f: Ear, m: Ear;
  const { cx, cy } = site('inland'),
    X = cx * CHUNK,
    Y = cy * CHUNK;
  /** the farm's first lot */
  const lot = (): { x: number; y: number } => {
    const l = f.farm!.s.lots[0];
    return { x: X + (l % 4) * LOT_W, y: Y + Math.floor(l / 4) * LOT_H };
  };
  const tiles = async (c: TestClient, is: (v: number) => boolean): Promise<number> => {
    await c.sync();
    return c.chunk(cx, cy).reduce((n, v) => n + (is(v) ? 1 : 0), 0);
  };
  const refused = async (c: TestClient, msg: ClientMsg): Promise<void> => {
    const n = c.toasts.length;
    c.send(msg);
    await waitFor(() => c.toasts.slice(n).some((t) => t.kind === 'error'), `${JSON.stringify(msg)} refused`);
  };

  beforeAll(async () => {
    await resetServer();
    farmer = await TestClient.connect('Fay');
    mayor = await TestClient.connect('Max');
    f = new Ear(farmer);
    m = new Ear(mayor);
    await mayor.claim(cx - 1, cy);
    await farmer.subscribe([[cx, cy]]);
    await mayor.subscribe([
      [cx - 1, cy],
      [cx, cy],
    ]);
  });

  it('is started on free land, and its neighbour sees whose it is', async () => {
    await refused(farmer, { t: 'farm', op: 'found', x: X - 5, y: Y + 5 });
    farmer.send({ t: 'farm', op: 'found', x: X + 20, y: Y + 20 });
    await waitFor(() => f.farm, 'my farm');
    expect([f.farm!.cx, f.farm!.cy]).toEqual([cx, cy]);
    expect(f.farm!.s.seed, 'its chance is the server’s secret').toBe(0);
    const claim = await waitFor(() => mayor.claims.get(`${cx},${cy}`), 'the farm’s plot');
    expect(claim).toMatchObject({ farm: true, ownerName: 'Fay' });
    expect(farmer.myClaims()).toHaveLength(0);
    expect((await mayor.query(X + 3, Y + 3)).farmer).toBe('Fay');
    expect(m.shows.some((s) => s.cx === cx && s.tractors.length === 1)).toBe(true);
    expect(m.farm).toBeNull();
  });

  it('lays out fields its neighbour sees, and hears of each day', async () => {
    const { x, y } = lot();
    farmer.sendRaw({ t: 'devFarm', money: 0, days: 0, level: 9 });
    farmer.send({ t: 'farm', op: 'field', x0: x, y0: y + 4, x1: x + 9, y1: y + 7 });
    await waitFor(() => f.farm!.s.fields.length === 1, 'a field');
    expect(await tiles(farmer, isFieldTile)).toBe(40);
    expect(await tiles(mayor, isFieldTile)).toBe(40);
    const n = f.days.length;
    await waitFor(() => f.days.length >= n + 2, 'two days', ticks(4));
    expect(f.days.at(-1)!.day).toBeGreaterThan(f.days[n].day);
    expect(f.days.at(-1)!.view).toBeUndefined();
    farmer.send({ t: 'farm', op: 'view', view: 'water' });
    await waitFor(() => f.days.at(-1)!.view, 'the water');
    expect(m.days).toHaveLength(0);
  });

  it('has roads and dirt track on its own land only, and none of a mayor’s tools', async () => {
    const { x, y } = lot();
    expect((await farmer.build('track', x + 1, y + 1)).ok).toBe(true);
    expect((await farmer.build('road', x + 2, y + 1)).ok).toBe(true);
    expect(await tiles(mayor, isTrack)).toBe(1);
    expect(await tiles(mayor, isRoad)).toBe(1);
    for (const tool of ['residential', 'coal', 'rail', 'wire', 'park', 'fire'] as ToolId[])
      expect((await farmer.build(tool, x + 5, y + 2)).ok, tool).toBe(false);
    // the field, the city next door, and land that is nobody's
    for (const [tx, ty] of [
      [x + 2, y + 5],
      [X - 3, Y + 10],
      [X + CHUNK + 3, Y + 10],
    ])
      for (const tool of ['road', 'track', 'bulldozer'] as ToolId[]) expect((await farmer.build(tool, tx, ty)).ok, `${tool} at ${tx},${ty}`).toBe(false);
  });

  it('is out of its neighbours’ reach', async () => {
    const { x, y } = lot();
    for (const tool of ['road', 'track', 'bulldozer', 'residential'] as ToolId[]) expect((await mayor.build(tool, x + 1, y + 1)).ok, tool).toBe(false);
    expect((await mayor.build('track', X - 3, Y + 3)).ok, 'a city has no dirt track').toBe(false);
    expect(await mayor.tryClaim(cx, cy)).toBe(false);
    for (const msg of [
      { t: 'farm', op: 'field', x0: x, y0: y, x1: x + 3, y1: y + 3 },
      { t: 'farm', op: 'unfield', x0: x, y0: y, x1: x + 9, y1: y + 9 },
      { t: 'farm', op: 'leave' },
      { t: 'farm', op: 'tractor' },
    ] satisfies ClientMsg[])
      await refused(mayor, msg);
    expect(await tiles(farmer, isFieldTile)).toBe(40);
  });

  it('drops what makes no sense', async () => {
    const was = JSON.stringify(f.farm!.s.fields.map((q) => q.plan));
    for (const msg of [
      { op: 'plan', id: 1, plan: ['gold'], at: 0 },
      { op: 'plan', id: 1, plan: [], at: 0 },
      { op: 'plan', id: 1, plan: Array(99).fill('wheat'), at: 0 },
      { op: 'sell', crop: 'wheat', tonnes: -5 },
      { op: 'herd', animal: 'cow', n: 0.5 },
      { op: 'herd', animal: 'constructor', n: 10 },
      { op: 'place', kind: 'toString', x: X, y: Y },
      { op: 'sell', crop: '__proto__', tonnes: 5 },
      { op: 'place', kind: 'home', x: X, y: Y },
      { op: 'field', x0: 0.5, y0: 1, x1: 2, y1: 3 },
      { op: 'lot', lot: 'all' },
      { op: 'money', amount: 1e9 },
      {},
    ])
      farmer.sendRaw({ t: 'farm', ...msg });
    await farmer.sync();
    expect(JSON.stringify(f.farm!.s.fields.map((q) => q.plan))).toBe(was);
    expect(f.farm!.s.buildings).toHaveLength(1);
  });

  it('is sold to the city next door', async () => {
    mayor.sendRaw({ t: 'devSetFunds', amount: 500_000 });
    await waitFor(() => mayor.stats?.funds === 500_000, 'the city’s money');
    mayor.send({ t: 'farm', op: 'offer', cx, cy, price: 200_000 });
    const [o] = await waitFor(() => (f.farm!.offers.length ? f.farm!.offers : null), 'an offer');
    expect(m.offers).toEqual([{ cx, cy, price: 200_000 }]);
    // (nobody but the farmer says yes)
    await refused(mayor, { t: 'farm', op: 'answer', from: o.from, price: o.price, yes: true });
    farmer.send({ t: 'farm', op: 'answer', from: o.from, price: o.price, yes: true });
    await waitFor(() => f.farm === null, 'the farm gone');
    await waitFor(() => mayor.myClaims().length === 2, 'the plot');
    expect(mayor.claims.get(`${cx},${cy}`)!.farm).toBeUndefined();
    expect(mayor.stats!.funds).toBe(300_000);
    expect(await tiles(mayor, isFieldTile)).toBe(0);
    expect((await mayor.build('road', X + 1, Y + 1)).ok).toBe(true);
  });
});
