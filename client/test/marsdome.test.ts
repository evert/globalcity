// A dome's pictures (marsdome.ts): their order, and that each is there at the size it is drawn.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import type { DomeRoom } from '@globalcity/shared';
import { DOME_IMAGES, domeBuild, domeLayers, roomImage } from '../src/marsdome.ts';

const rooms: DomeRoom[] = [
  { id: 'quarters', x: 2, y: 4 },
  { id: 'greenhouse', x: 1, y: 2 },
];
const names = (r: DomeRoom[], glass: boolean): string[] => domeLayers('dome7', r, glass).map((l) => l.image);

describe('a dome on the map', () => {
  it('draws its rooms north to south, then the glass, then the ports', () => {
    expect(names(rooms, true)).toEqual(['mars_dome7-back', roomImage('greenhouse'), roomImage('quarters'), 'mars_dome7-glass', 'mars_dome7-front']);
  });
  it('has no glass while edited, and its square while nothing stands there', () => {
    expect(names([], false)).toEqual(['mars_dome7-back', 'mars_dome7-square', 'mars_dome7-front']);
  });
  it('has every picture, 16 px a tile', () => {
    const built = domeBuild('dome7');
    const layers = [...domeLayers('dome7', rooms, true), ...domeLayers('dome7', [], false), { ...built, w: built.w * built.frames }];
    expect(new Set(layers.map((l) => l.image))).toEqual(new Set(DOME_IMAGES));
    for (const l of layers) {
      const png = fs.readFileSync(new URL(`../public/assets/buildings/${l.image}.png`, import.meta.url));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], l.image).toEqual([l.w * 16, l.h * 16]);
    }
  });
});
