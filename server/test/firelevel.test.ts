// A city's fire level (players.ts fireLevel; raised by launches.ts as its Venus landers are done): saved with its
// mayor, told with each of its plots, kept by a monument, and gone when the mayor starts over.
import { afterEach, describe, expect, it } from 'vitest';
import { MILESTONE_LADDER, MILESTONE_TOTAL, milestoneSecret, techById, VENUS_MILESTONE } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Places } from '../src/places.ts';
import { Players, unlockedOf, type PlayerRecord } from '../src/players.ts';
import { Leaderboard } from '../src/leaderboard.ts';
import { settings } from '../src/settings.ts';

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
  const was = settings.venusLanders; // (shared with the other files' tests)
  afterEach(() => void (settings.venusLanders = was));
  it('is so many milestones in the top list, while the landers fly, and one in its unlocked list at the last', () => {
    const { players, p } = city();
    p.stats.population = 1000;
    const of = (level: number): { pct: number; ids: string[] } => {
      p.fireLevel = level;
      return { pct: new Leaderboard(players).entries[0].milestones!, ids: unlockedOf(p) };
    };
    const flat = (why: string): number => {
      const pcts = [0, 1, 2, 3, 4].map((n) => of(n).pct);
      expect(new Set(pcts).size, why).toBe(1);
      return pcts[0];
    };
    settings.venusLanders = true;
    players.science = techById('heatproof')!.cost - 1;
    flat('still to be researched');
    players.science++;
    settings.venusLanders = false;
    // (the milestones still a secret, buried power lines, aren't counted)
    const total = MILESTONE_TOTAL - MILESTONE_LADDER.filter((b) => milestoneSecret(b, players.science)).length;
    const had = (flat('switched off') * total) / 100;
    settings.venusLanders = true;
    const on = [0, 1, 2, 3, 4].map(of);
    expect(on.map((x) => x.pct)).toEqual([0, 1, 2, 3, 4].map((n) => Math.round((100 * (Math.round(had) + n)) / (total + 4))));
    for (const n of [1, 2, 3]) expect(on[n].ids).toEqual(on[0].ids);
    expect(on[4].ids).toEqual([...on[0].ids, VENUS_MILESTONE.id, 'helibase']);
  });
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
