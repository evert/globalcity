// Domes (dome.ts): the floor, what fits on it, and what the rooms hold and use.
import { describe, expect, it } from 'vitest';
import {
  DOMES,
  HABITAT_ROOM,
  MARS_BASE,
  MARS_PEOPLE,
  cantRoom,
  cleanRooms,
  copy,
  defOf,
  domeBeds,
  MODULES,
  roomsKw,
  roomAt,
  roomFits,
  roomSpot,
  ROOM_IDS,
  shopTonnes,
  type DomeRoom,
} from '../src/index.ts';

const four: DomeRoom[] = [
  { id: 'quarters', x: 2, y: 1 },
  { id: 'quarters', x: 4, y: 2 },
  { id: 'quarters', x: 3, y: 4 },
  { id: 'quarters', x: 1, y: 3 },
];
const mixed: DomeRoom[] = [
  { id: 'greenhouse', x: 4, y: 2 },
  { id: 'greenhouse', x: 1, y: 3 },
  { id: 'quarters', x: 3, y: 4 },
];

describe('a 7x7 dome', () => {
  it('has four spots, any room on any of them', () => {
    for (const rooms of [four, [...mixed, { id: 'quarters' as const, x: 2, y: 1 }]]) {
      expect(cleanRooms('dome7', rooms)).toEqual(rooms);
      for (const id of ROOM_IDS) expect(roomFits('dome7', rooms, id)).toBe(false);
    }
    expect(roomFits('dome7', mixed, 'greenhouse')).toBe(true);
    expect(roomAt(four, 3, 3), 'the square in the middle').toBeUndefined();
  });
  it('refuses a room off its spots or on another', () => {
    for (const [x, y] of [
      [1, 1],
      [2, 2],
      [-1, 2],
      [2.5, 2],
    ])
      expect(cantRoom('dome7', [], 'quarters', x, y)).toBe('edge');
    expect(cantRoom('dome7', mixed, 'quarters', 4, 2)).toBe('taken');
    expect(roomAt(mixed, 5, 3)?.id).toBe('greenhouse');
  });
  it('puts a room on the free spot nearest the click', () => {
    expect(roomSpot('dome7', [], 'greenhouse', 0, 0)).toEqual({ x: 2, y: 1 });
    expect(roomSpot('dome7', [], 'greenhouse', 6, 3)).toEqual({ x: 4, y: 2 });
    expect(roomSpot('dome7', mixed, 'greenhouse', 3, 3)).toEqual({ x: 2, y: 1 });
    expect(roomSpot('dome7', mixed, 'greenhouse', 5, 3), 'on a room').toBeNull();
    expect(roomSpot('dome7', four, 'greenhouse', 3, 3), 'full').toBeNull();
  });
  it('drops what makes no sense from a save', () => {
    expect(cleanRooms('dome7', undefined)).toEqual([]);
    expect(cleanRooms('dome7', [null, { id: 'park', x: 2, y: 2 }, { id: 'quarters' }, four[0], four[0]])).toEqual([four[0]]);
  });
});

describe('an 11x11 dome', () => {
  const all = DOMES.dome11.spots.map((s): DomeRoom => ({ id: 'greenhouse', ...s }));
  const tile = (r: { x: number; y: number }): string[] => [0, 1].flatMap((i) => [0, 1].map((j) => `${r.x + i},${r.y + j}`));
  it('has eight spots inside the glass, off the park in the middle and the walks to its gates', () => {
    expect(cleanRooms('dome11', all)).toEqual(all);
    for (const id of ROOM_IDS) expect(roomFits('dome11', all, id)).toBe(false);
    for (const { x, y } of all) {
      for (const [i, j] of [
        [0, 0],
        [2, 0],
        [0, 2],
        [2, 2],
      ])
        expect(Math.hypot(x + i - 5.5, y + j - 5.5)).toBeLessThan(5.3);
      expect(
        tile({ x, y }).some((t) => t.split(',').includes('5')),
        `${x},${y} on a walk`,
      ).toBe(false);
    }
    for (let x = 4; x < 7; x++) for (let y = 4; y < 7; y++) expect(roomAt(all, x, y)).toBeUndefined();
    expect(cantRoom('dome11', [], 'quarters', 4, 4)).toBe('edge');
    // (as many as its texts say)
    expect(MARS_PEOPLE.find((s) => s.module === 'dome11')!.benefits).toContain(copy.marsBase.people.dome11.rooms(all.length));
    expect(MODULES.dome11.blurb).toBe(copy.moonBuildings.modules.dome11.blurb(all.length));
  });
  it('is the same from each gate', () => {
    const at = new Set(all.map((r) => `${r.x},${r.y}`));
    for (const r of all) expect(at.has(`${9 - r.y},${r.x}`)).toBe(true);
  });
  it('holds more for its materials than a 7x7', () => {
    const each = (id: 'dome7' | 'dome11'): number => shopTonnes(id, MARS_BASE) / DOMES[id].spots.length;
    expect(each('dome11')).toBeLessThan(each('dome7'));
    expect(shopTonnes('dome11', MARS_BASE)).toBe(MODULES.dome11.tonnes);
  });
});

describe('what the rooms do', () => {
  it('beat habitats a tonne and a tile, once full', () => {
    const tonnes = shopTonnes('dome7', MARS_BASE) + 4 * shopTonnes('quarters', MARS_BASE),
      beds = domeBeds(four),
      hab = defOf('habitat', MARS_BASE);
    expect(tonnes / beds).toBeLessThan((shopTonnes('habitat', MARS_BASE) / HABITAT_ROOM) * 0.85);
    expect(beds / 49).toBeGreaterThan((HABITAT_ROOM / (hab.w * hab.h)) * 1.5);
    expect((MODULES.dome7.kw + roomsKw(four)) / beds).toBeLessThan(hab.kw / HABITAT_ROOM);
  });
});
