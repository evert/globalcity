// Drawbridges: a bridge of 5 tiles or more opens for a ship sailing near, Micropolis' way (the middle three deck tiles
// water, raised halves either side), closes once it has gone, and a save's open bridge closes at boot.
import { describe, it, expect, beforeAll } from 'vitest';
import { configureWorld, LOMASK, BULLBIT, RIVER, DIRT, HBRIDGE, VBRIDGE, BRWH, BRWV, HBRDG0, VBRDG0, ROADS, isRoad } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Drawbridges, closeSavedBridges, OPEN_RANGE } from '../src/drawbridges.ts';

const id = (w: World, x: number, y: number): number => w.get(x, y) & LOMASK;

/** A river 7 tiles wide (x 20-26), an east-west road across it on row 30 (the bridge 20-26, its middle at 23), and a
 *  north-south river 7 tiles high (y 60-66) with a road down column 80 (the bridge 60-66, middle at 63). */
function riverWorld(): World {
  const w = new World();
  for (let y = 0; y < 100; y++) for (let x = 0; x < 120; x++) w.set(x, y, DIRT);
  for (let y = 0; y < 50; y++) for (let x = 20; x <= 26; x++) w.set(x, y, RIVER);
  for (let x = 10; x <= 36; x++) w.set(x, 30, (x >= 20 && x <= 26 ? HBRIDGE : ROADS) | BULLBIT);
  for (let y = 60; y <= 66; y++) for (let x = 50; x < 110; x++) w.set(x, y, RIVER);
  for (let y = 52; y <= 74; y++) w.set(80, y, (y >= 60 && y <= 66 ? VBRIDGE : ROADS) | BULLBIT);
  return w;
}

describe('drawbridges', () => {
  beforeAll(() => configureWorld(512, 256));

  it('open for a ship near, the Micropolis way, and close behind it', () => {
    const w = riverWorld(),
      d = new Drawbridges();
    d.step(w, [{ x: 23, y: 30 - OPEN_RANGE + 1 }], () => 0); // a ship coming down the river
    expect([id(w, 22, 30), id(w, 23, 30), id(w, 24, 30)], 'the gap').toEqual([RIVER, BRWH, RIVER]);
    expect([id(w, 21, 30), id(w, 25, 30)], 'the decks either side').toEqual([HBRDG0, HBRDG0 + 2]);
    expect([id(w, 21, 29), id(w, 25, 29)], 'raised over the water').toEqual([HBRDG0 + 1, HBRDG0 + 3]);
    expect(isRoad(w.get(22, 30)), 'the road is cut').toBe(false);
    // the ship sails on, out of reach: the bridge closes
    d.step(w, [{ x: 23, y: 0 }], () => 0);
    for (let x = 20; x <= 26; x++) expect(id(w, x, 30)).toBe(HBRIDGE);
    expect([id(w, 21, 29), id(w, 25, 29)]).toEqual([RIVER, RIVER]);
    expect(d.open.size).toBe(0);
  });

  it('a north-south bridge opens too; a short one never does; no ship, no opening', () => {
    const w = riverWorld(),
      d = new Drawbridges();
    d.step(w, [], () => 0);
    expect(d.open.size).toBe(0);
    d.step(w, [{ x: 90, y: 63 }], () => 0);
    expect([id(w, 80, 62), id(w, 80, 63), id(w, 80, 64)]).toEqual([RIVER, BRWV, RIVER]);
    expect([id(w, 80, 61), id(w, 81, 61), id(w, 80, 65), id(w, 81, 65)]).toEqual([VBRDG0, VBRDG0 + 1, VBRDG0 + 2, VBRDG0 + 3]);
    // a 4-tile bridge stays shut
    const s = new World();
    for (let y = 0; y < 20; y++) for (let x = 10; x <= 13; x++) s.set(x, y, RIVER);
    for (let x = 10; x <= 13; x++) s.set(x, 10, HBRIDGE | BULLBIT);
    d.step(s, [{ x: 11, y: 5 }], () => 0);
    for (let x = 10; x <= 13; x++) expect(id(s, x, 10)).toBe(HBRIDGE);
  });

  it('a bridge left open in a save closes at boot', () => {
    const w = riverWorld(),
      d = new Drawbridges();
    d.step(w, [{ x: 23, y: 20 }], () => 0);
    expect(id(w, 23, 30)).toBe(BRWH);
    expect(closeSavedBridges(w, [{ cx: 0, cy: 0 }])).toBe(1);
    for (let x = 20; x <= 26; x++) expect(id(w, x, 30)).toBe(HBRIDGE);
    expect([id(w, 21, 29), id(w, 25, 29)]).toEqual([RIVER, RIVER]);
  });
});
