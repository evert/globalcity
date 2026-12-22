// The solar storms' lines in Needs you (stormalerts.ts): one for each world of mine that is hit, each to its own place.
import { describe, expect, it } from 'vitest';
import type { FlareHit, FlareInfo } from '@globalcity/shared';
import { stormAlerts } from '../src/stormalerts.ts';
import { stormLine } from '../src/moonui.ts';

const H = 3_600_000;
const hit = (world: 'earth' | 'mars', h: number): FlareHit => ({ world, start: Date.now() + h * H, end: Date.now() + (h + 6) * H });
const flare = (...hits: FlareHit[]): FlareInfo => ({ id: 1, at: Date.now() - H, lon: 0, lat: 0, half: 80, hits });
function mayor(flares: FlareInfo[], o: { probe?: boolean; moon?: boolean; mars?: number } = {}) {
  const went: string[] = [];
  const state = {
    flares,
    flaresOffset: 0,
    space: { done: o.probe ? ['sunprobe'] : [] },
    myMoonBase: o.moon === false ? null : { life: { crew: 3 } },
    myBase: o.mars === undefined ? null : { life: { crew: o.mars } },
    hasMoonBase: () => o.moon !== false,
    moonReached: () => o.moon !== false,
  } as unknown as Parameters<typeof stormAlerts>[0];
  const rows = stormAlerts(state, { look: (w) => went.push(`look ${w}`), base: (w) => went.push(`base ${w}`) });
  for (const r of rows) r.act?.run();
  return { state, rows, went, ids: rows.map((r) => r.id) };
}

describe('the solar storms in Needs you', () => {
  it('one that hits both worlds: a line each, told apart, to the Sun from there', () => {
    const m = mayor([flare(hit('earth', 1), hit('mars', 2))], { probe: true, mars: 4 });
    expect(m.ids).toEqual(['storm', 'storm-mars']);
    expect(m.rows[0].text).not.toBe(m.rows[1].text);
    expect(m.went).toEqual(['look earth', 'look mars']);
  });
  it('without the probe: to the base, once it is near', () => {
    expect(mayor([flare(hit('earth', 1), hit('mars', 2))], { mars: 4 }).ids).toEqual([]);
    expect(mayor([flare(hit('earth', -1), hit('mars', 0.2))], { mars: 4 }).went).toEqual(['base moon', 'base mars']);
  });
  it('Mars’ only with crew there, the Earth’s only on the Moon', () => {
    const both = [flare(hit('earth', -1), hit('mars', -1))];
    expect(mayor(both, { mars: 0 }).ids).toEqual(['storm']);
    expect(mayor(both, { moon: false, mars: 2 }).ids).toEqual(['storm-mars']);
    expect(mayor(both, { moon: false }).ids).toEqual([]);
  });
  it('each world’s line is its own storm', () => {
    const { state } = mayor([flare(hit('earth', -1))], { mars: 4 });
    expect(stormLine(state, 'earth')).toMatchObject({ on: true });
    expect(stormLine(state, 'mars')).toBeNull();
  });
});
