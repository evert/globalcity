// A Venus lander's run (venusrun.ts), on a made-up ground.
import { describe, expect, it } from 'vitest';
import { VENUS_H, VENUS_W, emptyPack, packetHome, venusGroundMap, venusSurfaces, type LanderJob } from '@globalcity/shared';
import { VenusSites, tileOf } from '../src/venussites.ts';
import { asksMet, flyLander, spotAt, eruption, type VenusActivity } from '../src/venusrun.ts';

const elev = new Int16Array(VENUS_W * VENUS_H),
  rough = new Uint8Array(VENUS_W * VENUS_H).fill(2);
const maat = tileOf(0.5, 194.6),
  baltis = tileOf(37.3, 161.4);
elev[maat.y * VENUS_W + maat.x] = 9500;
rough[maat.y * VENUS_W + maat.x] = 5;
const sites = new VenusSites(venusGroundMap(elev, rough, VENUS_W, VENUS_H));
const act: VenusActivity = { volcano: 0, eruptions: [30, 70, 110, 150].map(eruption), quakes: () => [10, 35, 60, 85] };
const plain = { x: 500, y: 330 };
const photo: LanderJob[] = [{ id: 'photo' }, { id: 'send' }];
const cam = { ...emptyPack(), camera: 1, insulation: 2, coolant: 3, battery: 2, antenna: 1 };

describe('a run', () => {
  it('is the same every time, and ends', () => {
    const s = spotAt(sites, act, plain);
    const a = flyLander(s, cam, photo);
    expect(flyLander(s, cam, photo)).toEqual(a);
    expect(a.end.at).toBeLessThan(180);
    expect(a.temps).toHaveLength(a.minutes.length);
    expect(packetHome(a.packets[0])).toBe(true);
  });
  it('lasts longer the better it is packed, and nothing cools it', () => {
    const s = spotAt(sites, act, plain);
    const ends = [0, 1, 2, 3].map((n) => flyLander(s, { ...emptyPack(), insulation: n, coolant: n, battery: 4 }, photo).end.at);
    expect([...ends].sort((x, y) => x - y)).toEqual(ends);
    const t = flyLander(s, cam, photo).temps.map((m) => m.inside);
    for (let i = 1; i < t.length; i++) expect(t[i]).toBeGreaterThanOrEqual(t[i - 1]);
  });
  it('tips on rough ground without the wide ring', () => {
    const s = spotAt(sites, act, maat);
    expect(flyLander(s, cam, photo).tipped).toBe(true);
    expect(flyLander(s, { ...cam, ring: 1 }, photo).tipped).toBe(false);
    const drill = flyLander(s, { ...emptyPack(), drill: 1, insulation: 2, coolant: 2 }, [{ id: 'drill' }, { id: 'send' }]);
    expect(drill.packets).toHaveLength(0);
  });
  it('gets its requests from what came home only', () => {
    const s = spotAt(sites, act, maat);
    const r = flyLander(s, { ...cam, ring: 1 }, photo);
    expect(r.did.has('peak')).toBe(true);
    expect(asksMet(['peak', 'gas', 'rocks', 'airs'], new Set(r.did.keys()))).toEqual(['peak']);
    expect(asksMet(['rocks'], new Set(['mountain']))).toEqual([]);
    expect(flyLander(s, { ...cam, ring: 1 }, [{ id: 'photo' }]).did.size).toBe(0);
  });
  it('finds a channel where its name is, and as the map has it', () => {
    const drill = { ...emptyPack(), drill: 1, insulation: 1, coolant: 3, battery: 2, antenna: 1 };
    const jobs: LanderJob[] = [{ id: 'drill' }, { id: 'drill' }, { id: 'send' }, { id: 'send' }];
    expect(flyLander(spotAt(sites, act, baltis), drill, jobs).did.has('channel')).toBe(true);
    // (what the page is sent, tile by tile, is what a drill finds)
    const at = { frost: 'frost', channel: 'channel', folds: 'folds', mountain: 'mountain' } as const;
    for (let i = 0; i < sites.bits.length; i += 37) {
      const p = { x: i % VENUS_W, y: Math.floor(i / VENUS_W) },
        seen = venusSurfaces(sites.bits[i]);
      const r = flyLander(spotAt(sites, act, p), { ...drill, ring: 1 }, [{ id: 'drill' }]).packets[0].finding;
      expect(r.job === 'drill' && r.ground, `${p.x},${p.y}`).toBe(seen.map((s) => (s === 'rift' ? null : at[s])).find(Boolean) ?? 'plain');
      expect(sites.rift(p) !== null).toBe(seen.includes('rift'));
    }
  });
});
