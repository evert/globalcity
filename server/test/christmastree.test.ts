// Christmas tree: a 2x4 custom building unlocked at 20,000 people that can only be built in December: placed in
// December, refused in November though unlocked. It is not a milestone (a city can reach every milestone in any month):
// it doesn't count towards them, and its notice comes when December does. In January it becomes a park.
import { describe, it, expect, beforeAll } from 'vitest';
import { LOMASK, ZONEBIT, CUSTOMFILL, CUSTOMCENTRE, MILESTONE_BUILDINGS, copy, isParkTile } from '@globalcity/shared';
import { TestClient, resetServer, configure, settle, waitFor, ticks } from './support/client.ts';
import { at } from './support/fixture.ts';

const toastsText = (r: { toasts: { kind: string; msg: string }[] }): string => r.toasts.map((t) => `${t.kind}: ${t.msg}`).join(' | ');

/** The checks both months share: found a city, climb the milestones to the tree. Returns the site. */
function climbToTheTree(month: number): { A: () => TestClient; at: () => { X: number; Y: number } } {
  let A: TestClient;
  let X: number, Y: number;
  beforeAll(async () => {
    await resetServer({ seasonMonth: month });
    A = await TestClient.connect('Mayor-Xmas', { v: 'test' });
  });

  it(`knows whether the tree is in season (month ${month})`, async () => {
    const site = await settle(A, [at('inland'), at('east')], 12, 8, { x0: 2, x1: 49, y0: 2, y1: 49 });
    X = site.x;
    Y = site.y;
    A.sendRaw({ t: 'devFunds', amount: 100000 }); // (handled before the build)
    await A.build('residential', X + 8, Y + 2); // a zone, so the city is simulated and milestones get announced
    await A.waitTicks(1); // inSeason comes with the stats of the next tick
    expect(A.stats!.inSeason?.includes('christmastree') ?? false).toBe(month === 12);
  });

  it('is locked below 20,000 people, and is not the next milestone', async () => {
    const r = await A.build('christmastree', X + 1, Y + 1);
    expect(toastsText(r)).toMatch(/Christmas tree unlocks at 20,000 people/);
    A.sendRaw({ t: 'devPeak', pop: 16000 });
    await A.sync(); // (its reply is the new stats)
    expect(A.stats!.unlocked, '16,000 unlocks the fire station').toContain('fire');
    expect(A.stats!.unlocked, '... and not the tree').not.toContain('christmastree');
    expect(A.stats!.nextMilestone, 'the next milestone after the fire station is the police station, not the tree').toBe(30000);
  });

  it(`unlocks at 20,000 people; ${month === 12 ? 'a notice says so (no milestone)' : 'no notice before December'}`, async () => {
    A.sendRaw({ t: 'devPeak', pop: 21000 });
    await A.waitTicks(2); // the stats at once; any milestone news or notice by the next tick
    expect(A.stats!.unlocked, '21,000 unlocks the tree').toContain('christmastree');
    expect(A.stats!.unlocked, '... not police').not.toContain('police');
    expect(
      A.toasts.some((t) => /🏛 20,000/.test(t.msg)),
      'not announced as a milestone',
    ).toBe(false);
    const tree = MILESTONE_BUILDINGS.christmastree;
    const notice = A.toasts.find((t) => t.kind === 'success' && t.msg === copy.cityEvents.cityStep.its(tree.seasonName, tree.news));
    if (month === 12) expect(notice, 'the December notice').toBeDefined();
    else expect(notice, 'announced when December comes, not before').toBeUndefined();
  });

  return { A: () => A, at: () => ({ X, Y }) };
}

describe('the Christmas tree in December', () => {
  const s = climbToTheTree(12);

  it('is placed as a 2x4 building', async () => {
    const A = s.A(),
      { X, Y } = s.at();
    await A.build('christmastree', X + 1, Y + 1);
    let fill = 0,
      centre = 0;
    for (let dy = 0; dy < 4; dy++)
      for (let dx = 0; dx < 2; dx++) {
        const v = A.tile(X + dx, Y + dy)!,
          id = v & LOMASK;
        if (id === CUSTOMFILL) fill++;
        if (id === CUSTOMCENTRE && v & ZONEBIT) centre++;
      }
    expect({ fill, centre }, '2x4 footprint').toEqual({ fill: 7, centre: 1 });
    expect(A.buildingEvents, 'the building layer reports the tree').toContain(`add christmastree ${X},${Y}`);
  });

  it('has no per-city limit', async () => {
    const A = s.A(),
      { X, Y } = s.at();
    const r = await A.build('christmastree', X + 4, Y + 1);
    expect(A.kind(X + 4, Y + 1), `a second tree (${toastsText(r)})`).toBe(CUSTOMCENTRE);
    await waitFor(() => A.stats!.built.christmastree === 2, 'the built count', ticks(3)).catch(() => undefined); // (checked below)
    expect(A.stats!.built.christmastree, 'built count').toBe(2);
  });

  it('becomes a park in January', async () => {
    const A = s.A(),
      { X, Y } = s.at();
    const tiles = () => [0, 3].flatMap((ox) => Array.from({ length: 8 }, (_, i) => A.tile(X + ox + (i % 2), Y + (i >> 1))! & LOMASK));
    await configure({ seasonMonth: 1 });
    await waitFor(() => tiles().every(isParkTile), 'both trees parks', ticks(3)).catch(() => undefined); // (checked below)
    expect(
      tiles().filter((id) => !isParkTile(id)),
      'tiles that are no park',
    ).toEqual([]);
    expect(A.buildingEvents, 'the building layer drops the tree').toContain(`remove christmastree ${X},${Y}`);
    expect(A.buildingEvents).toContain(`remove christmastree ${X + 3},${Y}`);
  });
});

describe('the Christmas tree in November', () => {
  const s = climbToTheTree(11);

  it('is refused out of season', async () => {
    const A = s.A(),
      { X, Y } = s.at();
    const r = await A.build('christmastree', X + 1, Y + 1);
    expect(toastsText(r)).toMatch(/can only be built in December/);
    expect(A.kind(X + 1, Y + 1), 'no tree placed out of season').not.toBe(CUSTOMCENTRE);
  });
});
