// Domes (dome.ts): the floor, what fits on it, and what the rooms hold and use.
import { describe, expect, it } from 'vitest';
import {
  CREW_FOOD_KG_DAY,
  DOMES,
  GREENHOUSE_FEEDS,
  HABITAT_ROOM,
  MARS_BASE,
  ROOMS,
  cantRoom,
  cleanRooms,
  defOf,
  domeBeds,
  domeFloor,
  domeKw,
  domeUse,
  roomAt,
  roomFits,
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
  { id: 'greenhouse', x: 1, y: 2 },
  { id: 'quarters', x: 2, y: 4 },
];

describe('a 7x7 dome', () => {
  it('has a round floor of 21 tiles', () => {
    const rows = Array.from({ length: 7 }, (_, y) => Array.from({ length: 7 }, (_, x) => (domeFloor(7, x, y) ? '#' : '.')).join(''));
    expect(rows).toEqual(['.......', '..###..', '.#####.', '.#####.', '.#####.', '..###..', '.......']);
  });
  it('takes four quarters, or a greenhouse and one', () => {
    for (const rooms of [four, mixed]) {
      expect(cleanRooms('dome7', rooms)).toEqual(rooms);
      expect(roomFits('dome7', rooms, 'quarters')).toBe(false);
    }
    expect(roomFits('dome7', four.slice(1), 'quarters')).toBe(true);
  });
  it('refuses a room off the floor or on another', () => {
    expect(cantRoom('dome7', [], 'quarters', 1, 1)).toBe('edge');
    expect(cantRoom('dome7', [], 'quarters', -1, 2)).toBe('edge');
    expect(cantRoom('dome7', [], 'quarters', 2.5, 2)).toBe('edge');
    expect(cantRoom('dome7', mixed, 'quarters', 3, 3)).toBe('taken');
    expect(roomAt(mixed, 4, 3)?.id).toBe('greenhouse');
    expect(roomAt(mixed, 5, 3)).toBeUndefined();
  });
  it('drops what makes no sense from a save', () => {
    expect(cleanRooms('dome7', undefined)).toEqual([]);
    expect(cleanRooms('dome7', [null, { id: 'park', x: 2, y: 2 }, { id: 'quarters' }, four[0], four[0]])).toEqual([four[0]]);
  });
});

describe('what the rooms do', () => {
  it('beat habitats a tonne and a tile, once full', () => {
    const t = (c: { steel: number; glass: number }) => c.steel + c.glass;
    const tonnes = t(DOMES.dome7.cost) + 4 * t(ROOMS.quarters.cost),
      beds = domeBeds(four),
      hab = defOf('habitat', MARS_BASE);
    expect(tonnes / beds).toBeLessThan((shopTonnes('habitat', MARS_BASE) / HABITAT_ROOM) * 0.85);
    expect(beds / 49).toBeGreaterThan((HABITAT_ROOM / (hab.w * hab.h)) * 1.5);
    expect(domeKw('dome7', four) / beds).toBeLessThan(hab.kw / HABITAT_ROOM);
  });
  it('use supplies by the person, and grow food by the worker', () => {
    expect(domeUse(four, 10, 0)).toEqual({ water: 5, oxygen: 8.4, food: 18 });
    expect(domeUse(mixed, GREENHOUSE_FEEDS, 4).food).toBeCloseTo(0, 9);
    expect(domeUse(mixed, 0, 2).food).toBeCloseTo((-GREENHOUSE_FEEDS * CREW_FOOD_KG_DAY) / 2, 9);
    expect(domeUse(mixed, 0, 9)).toEqual(domeUse(mixed, 0, 4));
  });
});
