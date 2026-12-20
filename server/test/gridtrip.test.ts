// A solar storm at the Earth trips the power grid of a city under the aurora band (gridtrip.ts): only one being played
// (as disasters), once a storm, for GRID_TRIP_MS, then its power comes back by itself; with no storm, nothing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import { GRID_TRIP_MS, PWRBIT, STORM_MS, gridTripChance, magLat, type FlareInfo } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players } from '../src/players.ts';
import { Places } from '../src/places.ts';
import { Sim } from '../src/sim.ts';
import { applyBuild } from '../src/tools.ts';
import { GridTrips } from '../src/gridtrip.ts';
import { countHouses } from '../src/zones.ts';

const T0 = Date.UTC(2030, 0, 1);
const MIN = 60_000;

/** A city with a coal plant wired to homes, on plot `cx`,`cy` of a small whole-Earth map (1,0: magnetic latitude 53;
 *  2,0: 40, out of the band). */
function city(cx: number, cy: number, dice = 0) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  const world = new World(256, 128);
  const players = new Players(world, new Places());
  const p = players.create('Northern');
  p.funds = 1_000_000;
  expect(players.claim(p, cx, cy).ok).toBe(true);
  const x0 = cx * 64,
    y0 = cy * 64;
  const b = (tool: string, x: number, y: number) =>
    expect(applyBuild({ world, players } as never, p, tool as never, x0 + x, y0 + y, { ignoreMilestones: true })).toMatchObject({ ok: true });
  b('coal', 2, 2);
  for (let x = 5; x < 12; x++) b('wire', x, 3);
  b('residential', 13, 3);
  const sim = new Sim(world, players, { randomFires: false });
  (sim as unknown as { gridTrips: GridTrips }).gridTrips = new GridTrips(() => dice);
  const flares: FlareInfo[] = [];
  sim.storms = { flares: () => flares, watching: () => false };
  const powered = (): boolean => (world.get(x0 + 13, y0 + 3) & PWRBIT) !== 0;
  /** a tick at `ms`, its mayor playing (or not) */
  const tick = (ms: number, playing = true): void => {
    vi.setSystemTime(ms);
    if (playing) p.lastSeen = ms;
    sim.tick();
  };
  const storm = (start: number): void =>
    void flares.push({ id: flares.length + 1, at: start - 3 * 3_600_000, lon: 0, lat: 0, half: 20, hits: [{ world: 'earth', start, end: start + STORM_MS }] });
  /** houses on the homes' lot (it has no road: unserved, it empties once it can) */
  const houses = (): number => countHouses(world, x0 + 13, y0 + 3);
  const addHouse = (): void => (sim as unknown as { placeHouse(x: number, y: number, v: number): void }).placeHouse(x0 + 13, y0 + 3, 0);
  return { sim, p, powered, tick, storm, flares, houses, addHouse };
}

afterEach(() => vi.useRealTimers());

describe('power grids in a solar storm', () => {
  it('trips a played city under the band once a storm, for five minutes', () => {
    const c = city(1, 0);
    // (playing a while first: disasters' grace)
    for (let m = 0; m <= 12; m++) c.tick(T0 + m * MIN);
    expect(c.powered(), 'powered, no storm').toBe(true);
    const s = T0 + 20 * MIN;
    c.storm(s);
    c.tick(s + 1000);
    expect(c.powered(), 'tripped').toBe(false);
    c.tick(s + GRID_TRIP_MS - 1000);
    expect(c.powered()).toBe(false);
    c.tick(s + GRID_TRIP_MS + 2000);
    expect(c.powered(), 'back by itself').toBe(true);
    for (let m = 6; m < 60; m += 5) c.tick(s + m * MIN);
    expect(c.powered(), 'once a storm').toBe(true);
    // the next storm: again
    const s2 = s + STORM_MS + 60 * MIN;
    c.storm(s2);
    c.tick(s2 + 1000);
    expect(c.powered()).toBe(false);
  });

  it('leaves alone a city whose mayor is away, one just back, one out of the band, and all with no storm', () => {
    const away = city(1, 0);
    for (let m = 0; m <= 12; m++) away.tick(T0 + m * MIN);
    away.storm(T0 + 20 * MIN);
    away.tick(T0 + 20 * MIN + 1000, false); // (last seen 8 minutes ago)
    expect(away.powered(), 'away').toBe(true);

    const back = city(1, 0);
    back.storm(T0 + MIN);
    back.tick(T0 + MIN + 1000);
    back.tick(T0 + 2 * MIN);
    expect(back.powered(), 'just back: the grace').toBe(true);

    const south = city(2, 0);
    for (let m = 0; m <= 12; m++) south.tick(T0 + m * MIN);
    south.storm(T0 + 20 * MIN);
    south.tick(T0 + 20 * MIN + 1000);
    expect(south.powered(), 'out of the band').toBe(true);

    const calm = city(1, 0);
    for (let m = 0; m <= 30; m++) calm.tick(T0 + m * MIN);
    expect(calm.powered(), 'no storm').toBe(true);
  });

  it('holds its zones as they are while it is out: nothing moves out, then life goes on', () => {
    const c = city(1, 0);
    for (let m = 0; m <= 12; m++) c.tick(T0 + m * MIN);
    for (let k = 0; k < 4; k++) c.addHouse();
    const before = c.houses();
    expect(before).toBeGreaterThan(2);
    const s = T0 + 20 * MIN;
    c.storm(s);
    // (a tick every 3 seconds through the outage: an unserved lot loses a house in 1 of 8)
    for (let t = s + 1000; t < s + GRID_TRIP_MS; t += 3000) c.tick(t);
    expect(c.powered()).toBe(false);
    expect(c.houses(), 'none lost while out').toBe(before);
    for (let t = s + GRID_TRIP_MS + 1000, k = 0; k < 80; k++, t += 3000) c.tick(t);
    expect(c.powered()).toBe(true);
    expect(c.houses(), 'held only while out (no road: it empties as before)').toBeLessThan(before);
  });

  it('rolls the odds: dice above them, no trip', () => {
    const c = city(1, 0, 0.99);
    for (let m = 0; m <= 12; m++) c.tick(T0 + m * MIN);
    c.storm(T0 + 20 * MIN);
    c.tick(T0 + 20 * MIN + 1000);
    expect(c.powered()).toBe(true);
  });

  it('halves the odds of a city with its solar watch probe in place', () => {
    const start = T0;
    const flares: FlareInfo[] = [{ id: 1, at: start - 3_600_000, lon: 0, lat: 0, half: 20, hits: [{ world: 'earth', start, end: start + STORM_MS }] }];
    const oslo = { id: 'o', lat: 59.9, lon: 10.7 };
    const odds = gridTripChance(magLat(oslo.lat, oslo.lon), 200, false);
    const roll = (watched: boolean): string[] =>
      new GridTrips(() => odds * 0.75).step(
        start + 1000,
        flares,
        [oslo],
        () => 200,
        () => watched,
      );
    expect(roll(false)).toEqual(['o']);
    expect(roll(true)).toEqual([]);
  });
});
