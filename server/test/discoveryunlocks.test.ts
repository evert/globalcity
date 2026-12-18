// What a discovery unlocks that waits on more (discover.ts: the spaceport, also on 600,000 people and on research):
// its mayor hears of it once, when the last of them comes, and not again after a restart.
import { describe, expect, it } from 'vitest';
import { copy, discoveryUnlock, techById } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players } from '../src/players.ts';
import { Places } from '../src/places.ts';
import { Sim } from '../src/sim.ts';
import { applyBuild } from '../src/tools.ts';

const POP = discoveryUnlock('spaceport')!.pop!;
const SPACEPORT_NEWS = copy.cityEvents.cityStep.people(POP, copy.discoveries.discoveries.discover_moon.news.spaceport);

function city({ researched = true, peak = 0 } = {}) {
  const world = new World(256, 128);
  const players = new Players(world, new Places());
  players.science = researched ? techById('spaceflight')!.cost : 0;
  const p = players.create('Moonwatcher');
  p.funds = 1_000_000;
  p.peakPop = peak;
  expect(players.claim(p, 0, 0).ok).toBe(true);
  // (a power plant: a city that is simulated)
  expect(applyBuild({ world, players } as never, p, 'coal', 2, 2, { ignoreMilestones: true })).toMatchObject({ ok: true });
  let sim = new Sim(world, players, { randomFires: false });
  /** the news for its mayor from one tick */
  const tick = (): string[] =>
    sim
      .tick()
      .toasts.filter((t) => t.playerId === p.id)
      .map((t) => t.msg);
  /** the Moon found, as the Earth's server does it (net.ts discoveryNews): the buildings its news names */
  const discover = (): string[] => {
    expect(sim.discover(p, 'moon')).not.toBeNull();
    return sim.takeDiscoveryUnlocks(p).map((u) => u.tool);
  };
  const restart = (): void => void (sim = new Sim(world, players, { randomFires: false }));
  return { p, players, tick, discover, restart };
}

describe('the spaceport’s news', () => {
  it('600,000 people after the Moon: told then, once', () => {
    const c = city();
    expect(c.discover(), 'the discovery names the tidal plant only').toEqual(['tidal']);
    expect(c.tick()).not.toContain(SPACEPORT_NEWS);
    c.p.peakPop = POP;
    expect(c.tick().filter((m) => m === SPACEPORT_NEWS)).toHaveLength(1);
    expect(c.tick()).not.toContain(SPACEPORT_NEWS);
    c.restart();
    expect(c.tick(), 'nor after a restart').not.toContain(SPACEPORT_NEWS);
  });

  it('the Moon after 600,000 people: the discovery names it, and nothing comes after', () => {
    const c = city({ peak: POP });
    expect(c.discover()).toEqual(['tidal', 'spaceport']);
    expect(c.tick()).not.toContain(SPACEPORT_NEWS);
    expect(c.tick()).not.toContain(SPACEPORT_NEWS);
  });

  it('research last: told when the world has researched space missions', () => {
    const c = city({ researched: false, peak: POP });
    expect(c.discover()).toEqual(['tidal']);
    expect(c.tick()).not.toContain(SPACEPORT_NEWS);
    c.players.science = techById('spaceflight')!.cost;
    expect(c.tick().filter((m) => m === SPACEPORT_NEWS)).toHaveLength(1);
    expect(c.tick()).not.toContain(SPACEPORT_NEWS);
  });

  it('a city that could build it before a restart (from before this news) isn’t told at the restart', () => {
    const c = city({ peak: POP });
    c.p.discovered = ['discover_moon']; // (nothing told of it)
    c.restart();
    expect(c.tick()).not.toContain(SPACEPORT_NEWS);
  });

  it('a restart before 600,000 people keeps the news for when they come', () => {
    const c = city();
    c.discover();
    c.restart();
    c.p.peakPop = POP;
    expect(c.tick()).toContain(SPACEPORT_NEWS);
  });

  it('not for a city that already has one, and only one entry kept per building', () => {
    const c = city();
    c.discover();
    c.p.grandfathered = ['spaceport'];
    c.p.peakPop = POP;
    expect(c.tick()).not.toContain(SPACEPORT_NEWS);
    for (let i = 0; i < 3; i++) c.tick();
    expect(c.p.announced!.filter((a) => a.startsWith('discovery:')).sort()).toEqual(['discovery:spaceport', 'discovery:tidal']);
  });
});
