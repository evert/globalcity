// The order a city got its milestones in (players.ts orderUnlocks): the milestones panel lists them latest first.
import { describe, it, expect } from 'vitest';
import { MOONBASE_MILESTONE } from '@globalcity/shared';
import { orderUnlocks, type PlayerRecord } from '../src/players.ts';

const city = (over: Partial<PlayerRecord>): PlayerRecord => ({ peakPop: 0, ...over }) as PlayerRecord;

describe('unlock order', () => {
  it('keeps the order things were won in, not the ladder order', () => {
    const p = city({ railLinked: true }); // an old save: Grand Central and no order yet
    expect(orderUnlocks(p)).toEqual(['grandcentral']);
    p.peakPop = 1e9; // every population milestone at once, after the rail link
    const all = orderUnlocks(p);
    expect(all[0]).toBe('grandcentral');
    p.moonBase = true;
    expect(orderUnlocks(p).at(-1)).toBe(MOONBASE_MILESTONE.id);
    expect(orderUnlocks(p)).toEqual([...all, MOONBASE_MILESTONE.id]); // stable
  });

  it('one taken back goes to the end when won again', () => {
    const p = city({ moonBase: true, railLinked: true });
    expect(orderUnlocks(p)).toEqual(['grandcentral', MOONBASE_MILESTONE.id]);
    p.moonBase = false; // a Moon reset
    expect(orderUnlocks(p)).toEqual(['grandcentral']);
    p.discovered = ['discover_moon'];
    p.moonBase = true;
    expect(orderUnlocks(p)).toEqual(['grandcentral', 'discover_moon', MOONBASE_MILESTONE.id]);
  });
});
