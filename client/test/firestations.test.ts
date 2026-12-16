// A city's fire stations after its Venus landers (firestations.ts): which pictures they are drawn with, that they are
// drawn again when a lander is done (or the plot changes hands), and the antenna's blinking light.
import { describe, expect, it } from 'vitest';
import { ART_KINDS, CHUNK, FIRE, FIRESTATION, FIRESTBASE, PWRBIT, VENUS_LANDERS, ZONEBIT, fireStationKind, isFireStationTile } from '@globalcity/shared';
import sheet from '../public/assets/micropolis/tiles.json';
import { StationTiles, antennaBlink, fireStationRows } from '../src/firestations.ts';

describe('a fire station’s picture', () => {
  it('is the one there always was without landers, and another after each', () => {
    const looks = [0, 1, 2, 3, 4].map((n) => fireStationKind(FIRESTATION | ZONEBIT | PWRBIT, n));
    expect(looks[0]).toBe(FIRESTATION);
    expect(new Set(looks).size).toBe(VENUS_LANDERS.length + 1);
    expect(fireStationKind(FIRESTATION, 9), 'never past the last').toBe(looks[4]);
  });
  it('has art for every tile of every look', () => {
    const { count, height } = sheet;
    expect(height / 16).toBe(ART_KINDS / 16);
    for (let t = 0; t < 9; t++) for (let n = 1; n <= 4; n++) expect(fireStationKind(FIRESTBASE + t, n)).toBeLessThan(count);
  });
  it('is only for fire stations', () => {
    expect([FIRESTBASE - 1, FIRESTBASE, FIRESTBASE + 8, FIRESTBASE + 9].map(isFireStationTile)).toEqual([false, true, true, false]);
  });
});

describe('a plot’s fire stations', () => {
  const tiles = new Uint32Array(CHUNK * CHUNK);
  const put = (s: StationTiles, x: number, y: number, n: number): (number | null)[] =>
    Array.from({ length: 9 }, (_, k) => {
      const i = (y + Math.floor(k / 3)) * CHUNK + x + (k % 3);
      tiles[i] = (FIRESTBASE + k) | PWRBIT;
      return s.put(i, tiles[i], n);
    });

  it('are drawn again once when another lander is done, and not otherwise', () => {
    const s = new StationTiles();
    expect(s.changed(3), 'no stations: nothing to draw').toBe(false);
    expect(put(s, 4, 4, 1)).toEqual(Array.from({ length: 9 }, (_, k) => fireStationKind(FIRESTBASE + k, 1)));
    expect(s.changed(1)).toBe(false);
    expect(s.changed(2)).toBe(true);
    expect(s.changed(2)).toBe(false);
    expect(put(s, 4, 4, 2)[4]).toBe(fireStationKind(FIRESTATION, 2));
    expect(s.changed(0), 'the plot has another mayor').toBe(true);
  });
  it('leave the list when they burn down or go', () => {
    const s = new StationTiles();
    put(s, 10, 10, 4);
    expect([...s.corners(tiles)]).toEqual([10 * CHUNK + 10]);
    expect(isFireStationTile(FIRE), 'a burning tile is drawn as fire').toBe(false);
    s.drop(10 * CHUNK + 10);
    expect([...s.corners(tiles)]).toEqual([]);
    for (const i of [...s.at]) s.drop(i);
    expect(s.changed(1)).toBe(false);
  });
});

it('the antenna’s light flashes slowly, and is off longer than on', () => {
  let on = 0;
  for (let t = 0; t < 10_000; t += 10) if (antennaBlink(t).on) on++;
  expect(on / 1000).toBeGreaterThan(0.2);
  expect(on / 1000).toBeLessThan(0.5);
  for (const t of [0, 300, 649, 650, 1999]) {
    const b = antennaBlink(t);
    expect(antennaBlink(t + b.next).on).toBe(!b.on);
    expect(b.next).toBeGreaterThan(0);
  }
});

describe('a fire station’s card', () => {
  const on = (level: number, powered: boolean): string[] => fireStationRows(level, powered).flatMap((r) => (r.on ? [r.text] : []));
  it('says nothing new before the first lander, and more after each that shows', () => {
    expect([fireStationRows(0, true), fireStationRows(0, false)]).toEqual([[], []]);
    expect([1, 2, 3, 4].map((n) => on(n, true).length)).toEqual([1, 2, 3, 5]);
  });
  it('without power has only what holds all over the city at work, the rest under a heading', () => {
    expect([1, 2, 3, 4].map((n) => on(n, false).length)).toEqual([1, 1, 2, 2]);
    expect(fireStationRows(1, false), 'nothing of its own to wait for power').toEqual(fireStationRows(1, true));
    expect(
      fireStationRows(4, false)
        .map((r) => r.text)
        .slice(1),
    ).toEqual(fireStationRows(4, true).map((r) => r.text));
  });
});
