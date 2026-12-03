// Bike lanes: the world's first research, and then a city of 65,000 people; painted on roads (any shape, which they keep) or laid with a new road, green
// (orange in most of Europe, blue in Japan); homes on them reach jobs by bike, and Query says so.
import { describe, it, expect, beforeAll } from 'vitest';
import { LOMASK, isBikeRoad, isLevelCrossing, roadSetOf, roadPiece, techFor, TECHS } from '@globalcity/shared';
import { TestClient, resetServer, settle, sleep, TICK } from './support/client.ts';
import { at } from './support/fixture.ts';

const PIECE_INTERSECTION = 12;

describe('bike lanes', () => {
  let A: TestClient;
  let X: number, Y: number;
  const kind = (x: number, y: number): number => A.tile(X + x, Y + y)! & LOMASK;

  beforeAll(async () => {
    await resetServer({ routeCheck: true, routeCheckEvery: 1 });
    A = await TestClient.connect('Cyclist', { v: 'test' });
    const s = await settle(A, [at('inland')], 30, 20, { y0: 20, y1: 40 });
    X = s.x;
    Y = s.y;
    A.sendRaw({ t: 'devFunds', amount: 200_000 });
    await sleep(TICK * 2);
  });

  it('are the first research, and unlock at 65,000 people', async () => {
    expect(TECHS[0].tools).toEqual(['bikelane']);
    expect((await A.build('road', X, Y + 5)).ok).toBe(true);
    const n = A.toasts.length;
    expect((await A.build('bikelane', X, Y + 5)).ok).toBe(false);
    expect(A.toastText(n)).toMatch(/65,000/);
    A.sendRaw({ t: 'devPeak', pop: 70_000 });
    await sleep(TICK * 2);
    expect(A.stats!.unlocked).toContain('bikelane');
    const m = A.toasts.length;
    expect((await A.build('bikelane', X, Y + 5)).ok, 'not before the world has researched them').toBe(false);
    expect(A.toastText(m)).toMatch(/Roads with bike lanes need bike lanes \(1894\)/);
    A.sendRaw({ t: 'devScience', amount: techFor('bikelane')!.cost });
    await sleep(TICK * 2);
  });

  it('paints them on roads, keeping each shape, and lays new road with them', async () => {
    for (let x = 1; x <= 20; x++) expect((await A.build('road', X + x, Y + 5)).ok).toBe(true);
    for (let y = 0; y <= 10; y++) if (y !== 5) expect((await A.build('road', X + 10, Y + y)).ok).toBe(true);
    for (let x = 0; x <= 20; x++) expect((await A.build('bikelane', X + x, Y + 5)).ok, `bike lanes at ${x}`).toBe(true);
    // on open land: a road with them
    for (let x = 21; x <= 23; x++) expect((await A.build('bikelane', X + x, Y + 5)).ok).toBe(true);
    await sleep(TICK);
    for (let x = 0; x <= 23; x++) expect(isBikeRoad(kind(x, 5)), `a road with bike lanes at ${x}`).toBe(true);
    expect(roadSetOf(kind(5, 5)), 'green, outside Europe and Japan').toBe(1);
    expect(roadPiece(kind(10, 5)), 'the crossing is still a crossing').toBe(PIECE_INTERSECTION);
    expect(isBikeRoad(kind(10, 4)), 'the side road stays plain').toBe(false);
    // a road joining later turns it into a T, lanes kept
    expect((await A.build('road', X + 5, Y + 6)).ok).toBe(true);
    await sleep(TICK);
    expect(isBikeRoad(kind(5, 5))).toBe(true);
    expect(roadPiece(kind(5, 5)), 'a T now').toBe(10);
    const n = A.toasts.length;
    expect((await A.build('bikelane', X + 3, Y + 5)).ok).toBe(false);
    expect(A.toastText(n)).toMatch(/already has bike lanes/);
  });

  it('Query names them, and homes on them reach the shops by bike', async () => {
    expect((await A.query(X + 3, Y + 5)).name).toBe('Road with bike lanes');
    // homes and shops on the bike-lane road, 11 tiles apart
    expect((await A.build('residential', X + 2, Y + 3)).ok).toBe(true);
    expect((await A.build('commercial', X + 15, Y + 3)).ok).toBe(true);
    // the same on a plain road
    for (let x = 0; x <= 20; x++) expect((await A.build('road', X + x, Y + 15)).ok).toBe(true);
    expect((await A.build('residential', X + 2, Y + 13)).ok).toBe(true);
    expect((await A.build('commercial', X + 15, Y + 13)).ok).toBe(true);
    await sleep(TICK * 2);
    const bike = await A.query(X + 2, Y + 3);
    expect(bike.route).toBe('ok');
    expect(bike.routeBy, 'by bike').toBe('bike');
    const car = await A.query(X + 2, Y + 13);
    expect(car.route).toBe('ok');
    expect(car.routeBy, 'by car: no bike lanes').toBeUndefined();
  });

  it('homes with shops 10 road tiles away or less walk', async () => {
    for (let x = 0; x <= 12; x++) expect((await A.build('road', X + x, Y + 19)).ok).toBe(true);
    expect((await A.build('residential', X + 2, Y + 17)).ok).toBe(true);
    expect((await A.build('commercial', X + 8, Y + 17)).ok).toBe(true);
    await sleep(TICK * 2);
    const q = await A.query(X + 2, Y + 17);
    expect(q.route).toBe('ok');
    expect(q.routeBy, 'on foot').toBe('walk');
  });

  it('cross rail at a level crossing, which trips on foot and by bike go over', async () => {
    for (let y = 2; y <= 8; y++) expect((await A.build('rail', X + 26, Y + y)).ok).toBe(true);
    for (let x = 24; x <= 28; x++) expect((await A.build('bikelane', X + x, Y + 5)).ok, `across the rail at ${x}`).toBe(true);
    await sleep(TICK);
    expect(isLevelCrossing(A.tile(X + 26, Y + 5)!), 'a level crossing').toBe(true);
    expect(isBikeRoad(A.tile(X + 25, Y + 5)!) && isBikeRoad(A.tile(X + 27, Y + 5)!), 'lanes either side').toBe(true);
    // shops past the crossing, homes before it: they walk, over the crossing
    expect((await A.build('residential', X + 22, Y + 7)).ok).toBe(true);
    expect((await A.build('commercial', X + 28, Y + 3)).ok).toBe(true);
    await sleep(TICK * 2);
    const q = await A.query(X + 28, Y + 3);
    expect(q.route).toBe('ok');
    expect(q.routeBy, 'on foot over the crossing').toBe('walk');
  });

  it('are orange in a city that started in the Netherlands', async () => {
    const B = await TestClient.connect('Fietser', { v: 'test' });
    const s = await settle(B, [at('east')], 6, 3);
    B.sendRaw({ t: 'devFunds', amount: 50_000 });
    B.sendRaw({ t: 'devPeak', pop: 70_000 });
    await sleep(TICK * 2);
    expect((await B.build('bikelane', s.x + 1, s.y + 1)).ok).toBe(true);
    await sleep(TICK);
    expect(roadSetOf(B.tile(s.x + 1, s.y + 1)! & LOMASK)).toBe(2);
  });
});
