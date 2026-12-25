// The Query tool has a name for everything drawn on the map (things.ts, hits.ts). A picture new to custom.ts fails the
// first test here until it is said what a click on it tells.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AHEAD, CUSTOM_BUILDINGS, DIRT, MARS_W, copy, groundAt, type MarsBaseInfo, type MoonBaseInfo } from '@globalcity/shared';
import { CustomLayer } from '../src/custom.ts';
import { MarsHeights } from '../src/marsrocks.ts';
import { marsThing, moonThing, type MarsThings, type ThingId } from '../src/things.ts';

/** The pictures that are no building's own, by what Query has for them: a name (things.ts), the card of what it is
 *  part of or belongs to ('building'), or a card of its own ('card': flightcard.ts, a rover's, a lander's). */
const PICTURES: [RegExp, ThingId | 'building' | 'card'][] = [
  [/:work$|-work$|-ports$|-dark$|-dusty$|-verydusty$/, 'building'],
  [/^moon_fuelcell-|^mars_battery-/, 'building'],
  [/^mars_(control|dish|garage|habitat|hydroponics|icemine|lab|solar|tank|canister_\w+)$/, 'building'],
  [/dome|room/, 'building'],
  [/^helibase-parked$|^offshore-rotor$|^crew$|^moon-rover$|^mars_loader$/, 'building'],
  [/^rocket|rocket$/, 'building'],
  [/^mars_workshop-melt$/, 'building'],
  // (the crew out: the array they clean, or where they work)
  [/^moon_solar-cleaner$|^moon_crew-walk$/, 'building'],
  // (a rover, with the meteorite in its arm; a landing under way)
  [/^mars-rover$|^mars_meteorite-held$|^mars-landing$|^mars-touchdown-dust$/, 'card'],
  // (copy.marsBase.meteorite)
  [/^mars_meteorite$/, 'card'],
  [/^venus_/, 'card'],
  [/^moon-ice$/, 'ice'],
  [/^moon-icerich$/, 'richIce'],
  [/^moon-he3rich$/, 'richHe3'],
  [/^mars-shield$/, 'heatShield'],
  [/^marstrain/, 'freightTrain'],
  // (track and pipe: tiles, named by the server)
  [/^marstrack$|^marspipe$/, 'building'],
];

describe('what Query says', () => {
  afterEach(() => vi.unstubAllGlobals());
  it('has something for every picture on the map', () => {
    vi.stubGlobal('Image', class {});
    vi.stubGlobal('__BUILD_VERSION__', '');
    const layer = new CustomLayer();
    layer.load();
    const missing = [...layer.images.keys()].filter((k) => !CUSTOM_BUILDINGS[k] && !PICTURES.some(([re]) => re.test(k)));
    expect(missing).toEqual([]);
  });
  it('has a name for every building', () => {
    expect(Object.entries(CUSTOM_BUILDINGS).flatMap(([k, d]) => (d.name?.trim() ? [] : [k]))).toEqual([]);
  });
});

const T = copy.query.things;
const flat = (): MarsHeights => {
  const h = new MarsHeights(
    () => '',
    () => {},
  );
  for (let cx = 0; cx < 3; cx++) for (let cy = 30; cy < 34; cy++) h.put(cx, cy, new Int16Array(64 * 64));
  return h;
};
const mars = (o: Partial<MarsThings> = {}): MarsThings => ({ wrecks: [], shields: [], bases: [], mine: null, heights: flat(), ...o });
const base = (o: object): MarsBaseInfo => ({ id: 'b', cityName: 'Springfield', color: '#0f0', ...o }) as MarsBaseInfo;

describe('on Mars', () => {
  const Y = 2000;
  it('a heat shield, once it has fallen', () => {
    const m = mars({ shields: [{ x: 70, y: Y, at: 100 }] });
    expect(marsThing(m, 70, Y, DIRT, 100)).toEqual({ name: T.heatShield });
    expect(marsThing(m, 70, Y, DIRT, 99)?.name).not.toBe(T.heatShield);
    expect(marsThing(m, 71, Y, DIRT, 100)?.name).not.toBe(T.heatShield);
  });
  it('wrecks, a lander’s on its 3x3, across the date line too', () => {
    const w = { cityName: 'Springfield', color: '#0f0', dir: 1 as const, at: 0 };
    const m = mars({
      wrecks: [
        { ...w, x: 80, y: Y },
        { ...w, x: MARS_W - 1, y: Y, lander: true },
      ],
    });
    expect(marsThing(m, 80, Y, DIRT, 1)).toEqual({ name: copy.query.cityThing('Springfield', T.roverWreck), color: '#0f0' });
    expect(marsThing(m, 1, Y + 2, DIRT, 1)?.name).toBe(copy.query.cityThing('Springfield', T.landerWreck));
    expect(marsThing(m, 2, Y, DIRT, 1)?.name).not.toBe(copy.query.cityThing('Springfield', T.landerWreck));
  });
  it('landers standing there, and the meteorite', () => {
    const m = mars({
      bases: [
        base({
          parked: [
            { x: 70, y: Y },
            { x: 80, y: Y },
          ],
          parkedCargo: [{ x: 80, y: Y }],
          coming: [{ x: 90, y: Y, down: 50 }],
          meteorite: { x: 100, y: Y },
        }),
      ],
    });
    const name = (x: number, now = 100): string | undefined => marsThing(m, x, Y, DIRT, now)?.name;
    expect(name(72)).toBe(copy.query.cityThing('Springfield', T.crewLander));
    expect(name(80)).toBe(copy.query.cityThing('Springfield', T.cargoLander));
    expect(name(90)).toBe(copy.query.cityThing('Springfield', T.cargoLander));
    expect(name(90, 49)).not.toBe(copy.query.cityThing('Springfield', T.cargoLander));
    expect(name(100)).toBe(copy.marsBase.meteorite);
  });
  it('every rock and sand drawn, and nothing on clear ground', () => {
    const m = mars(),
      seen = new Set<string | undefined>();
    for (let y = Y; y < Y + 40; y++)
      for (let x = 70; x < 110; x++) {
        const g = groundAt(m.heights, x, y),
          name = marsThing(m, x, y, DIRT, 0)?.name;
        expect(name).toBe(g === AHEAD.rock ? T.rock : g === AHEAD.sand ? T.sand : undefined);
        seen.add(name);
      }
    expect(seen).toEqual(new Set([T.rock, T.sand, undefined]));
  });
});

it('on the Moon: the ice and the rich patches', () => {
  const b = { ice: { x: 1, y: 2 }, survey: { deposits: [{ kind: 'he3', x: 3, y: 4 }] } } as unknown as MoonBaseInfo;
  expect(moonThing([b], 1, 2)).toEqual({ name: T.ice });
  expect(moonThing([b], 3, 4)).toEqual({ name: T.richHe3 });
  expect(moonThing([b], 5, 5)).toBeNull();
});
