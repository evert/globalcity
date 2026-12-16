// A city's fire level (players.ts fireLevel; raised by launches.ts as its Venus landers are done): saved with its
// mayor, told with each of its plots, kept by a monument, and gone when the mayor starts over.
import { describe, expect, it } from 'vitest';
import { World } from '../src/world.ts';
import { Places } from '../src/places.ts';
import { Players, type PlayerRecord } from '../src/players.ts';

function city(): { players: Players; p: PlayerRecord; world: World } {
  const world = new World(256, 128);
  const players = new Players(world, new Places());
  const p = players.create('Firewatch');
  p.funds = 1_000_000;
  p.peakPop = 1_000_000;
  for (const cx of [0, 1]) expect(players.claim(p, cx, 0).ok).toBe(true);
  expect(
    players.claimInfosOf(p).every((c) => !('fireLevel' in c)),
    'none to tell of at first',
  ).toBe(true);
  p.fireLevel = 3;
  return { players, p, world };
}

describe('a city’s fire level', () => {
  it('is told with each of its plots, and kept over a restart', () => {
    const { players, p, world } = city();
    expect(players.claimInfosOf(p).map((c) => c.fireLevel)).toEqual([3, 3]);
    const again = new Players(world, new Places());
    again.load(JSON.parse(JSON.stringify(players.serialize())));
    expect(again.players.get(p.id)!.fireLevel).toBe(3);
    expect(again.allClaims().map((c) => c.fireLevel)).toEqual([3, 3]);
  });
  it('goes with an abandoned city, and one released', () => {
    const a = city();
    a.players.abandon(a.p);
    expect(a.p.fireLevel).toBeUndefined();
    const b = city();
    b.players.release(b.p);
    expect(b.p.fireLevel).toBeUndefined();
  });
  it('stays with a monument, its mayor starting over', () => {
    const { players, p } = city();
    const m = players.makeMonument(p);
    expect(m.fireLevel).toBe(3);
    expect(p.fireLevel).toBeUndefined();
    expect(players.claimInfosOf(m)[0].fireLevel).toBe(3);
  });
});
