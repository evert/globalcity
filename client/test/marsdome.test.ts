// A dome's pictures (marsdome.ts): their order, and that each is there at the size it is drawn.
import fs from 'node:fs';
import { describe, expect, it } from 'vitest';
import { DOMES, type DomeId, type DomeRoom } from '@globalcity/shared';
import { DOME_IMAGES, domeBuild, domeLayers, domeLit, roomImage } from '../src/marsdome.ts';

const rooms: DomeRoom[] = [
  { id: 'quarters', x: 3, y: 4 },
  { id: 'greenhouse', x: 4, y: 2 },
];
const IDS = Object.keys(DOMES) as DomeId[];
const names = (r: DomeRoom[], glass: boolean): string[] => domeLayers('dome7', r, glass).map((l) => l.image);

describe('a dome on the map', () => {
  it('draws its square, its rooms north to south, then the glass, then the ports', () => {
    expect(names(rooms, true)).toEqual([
      'mars_dome7-back',
      'mars_dome7-square',
      roomImage('greenhouse'),
      roomImage('quarters', 3),
      'mars_dome7-glass',
      'mars_dome7-front',
    ]);
  });
  it('has no glass while edited', () => {
    expect(names([], false)).toEqual(['mars_dome7-back', 'mars_dome7-square', 'mars_dome7-front']);
  });
  it('has a port at each gate a pipe goes in at, those behind it first', () => {
    const l = domeLayers('dome7', [], true, [3, 0]).map((q) => q.image);
    expect([l[0], l.at(-1)]).toEqual(['mars_dome7-port-n', 'mars_dome7-port-w']);
    expect(l).toHaveLength(6);
  });
  it.each(IDS)('has every look of the quarters in a full %s, wherever it stands', (id) => {
    const full = DOMES[id].spots.map((s) => ({ id: 'quarters' as const, ...s }));
    for (const x of [0, 1, 2])
      expect(
        new Set(
          domeLayers(id, full, true, [], { x })
            .filter((l) => l.image.includes('room'))
            .map((l) => l.image),
        ).size,
      ).toBe(3);
  });
  it('has every picture, 16 px a tile', () => {
    const layers = IDS.flatMap((id) => {
      const built = domeBuild(id),
        full = DOMES[id].spots.map((s) => ({ id: 'quarters' as const, ...s }));
      return [
        ...domeLayers(id, [{ id: 'greenhouse', ...DOMES[id].spots[0] }], true, [0, 1, 2, 3]),
        ...domeLayers(id, full, true),
        { ...built, w: built.w * built.frames },
      ];
    });
    expect(new Set(layers.map((l) => l.image))).toEqual(new Set(DOME_IMAGES));
    for (const l of layers) {
      const png = fs.readFileSync(new URL(`../public/assets/buildings/${l.image}.png`, import.meta.url));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], l.image).toEqual([l.w * 16, l.h * 16]);
    }
    for (const image of DOME_IMAGES.filter((n) => !n.endsWith('-build')))
      expect(fs.existsSync(new URL(`../public/assets/buildings/${image}-night.png`, import.meta.url)), image).toBe(domeLit(image));
  });
});
