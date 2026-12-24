// A click on news (newsgo.ts): a craft followed while it flies, else where the news happened; the survey report opened.
import { describe, expect, it } from 'vitest';
import type { Place } from '@globalcity/shared';
import { goToNews, type NewsGoes } from '../src/newsgo.ts';

function goes(flying: string[]): NewsGoes & { did: string[] } {
  const did: string[] = [];
  return {
    did,
    report: () => void did.push('report'),
    baseLevels: () => void did.push('base levels'),
    follow: (id, tell) => {
      did.push(`follow ${id}${tell ? ' (tell)' : ''}`);
      return flying.includes(id);
    },
    ship: (id) => {
      did.push(`ship ${id}`);
      return flying.includes(id);
    },
    goTo: (at) => void did.push(`go ${at.world} ${at.x},${at.y}`),
  };
}
const pad: Place = { world: 'earth', x: 100, y: 50 };

describe('news a click takes us to', () => {
  it('follows a craft while it flies', () => {
    const g = goes(['f1']);
    goToNews({ flight: 'f1' }, pad, g);
    expect(g.did).toEqual(['follow f1']);
  });

  it('goes where it was once the craft is gone', () => {
    const g = goes([]);
    goToNews({ flight: 'f1' }, pad, g);
    expect(g.did).toEqual(['follow f1', 'go earth 100,50']);
  });

  it('says why not, for a craft with nowhere else to go', () => {
    const g = goes([]);
    goToNews({ flight: 'f1' }, undefined, g);
    expect(g.did).toEqual(['follow f1 (tell)']);
  });

  it('follows goods on their way, else goes where they were', () => {
    const g = goes(['s1']);
    goToNews({ shipment: 's1' }, pad, g);
    goToNews({ shipment: 's2' }, pad, g);
    expect(g.did).toEqual(['ship s1', 'ship s2', 'go earth 100,50']);
  });

  it('goes to a tile on any world', () => {
    const g = goes([]);
    goToNews(undefined, { world: 'moon', x: 96, y: 160 }, g);
    expect(g.did).toEqual(['go moon 96,160']);
  });

  it("opens the rover's report, and nothing for news of nowhere", () => {
    const g = goes([]);
    goToNews('marsReport', { world: 'mars', x: 1, y: 2 }, g);
    goToNews(undefined, undefined, g);
    expect(g.did).toEqual(['report']);
  });

  it('opens the yard at its base levels', () => {
    const g = goes([]);
    goToNews('baseLevels', { world: 'mars', x: 1, y: 2 }, g);
    expect(g.did).toEqual(['base levels']);
  });
});
