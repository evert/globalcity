// Which track joins a station's own (build.ts railJoined): its ends, and a line straight up to it, but not one alongside.
import { describe, it, expect } from 'vitest';
import {
  CUSTOMFILL,
  CUSTOM_BUILDINGS,
  LHRAIL,
  LOMASK,
  LVRAIL,
  clearFootprint,
  fixStationTrack,
  fixZone,
  isRail,
  railJoined,
  type BuildWorld,
} from '../src/index.ts';

const W = 40,
  H = 30;
/** A world with a station at (10, 10). */
function world(kind: string) {
  const tiles = new Map<number, number>();
  const list: { kind: string; x: number; y: number; w: number; h: number }[] = [];
  const w = {
    W,
    H,
    get: (x: number, y: number) => tiles.get(y * W + x) ?? 0,
    set: (x: number, y: number, v: number) => void tiles.set(y * W + x, v),
    frozen: () => false,
    buildings: {
      at: (x: number, y: number) => list.find((b) => x >= b.x && x < b.x + b.w && y >= b.y && y < b.y + b.h),
      add: () => {},
      remove: (b: { x: number; y: number }) => void list.splice(list.indexOf(b as (typeof list)[number]), 1),
    },
  } as unknown as BuildWorld;
  const def = CUSTOM_BUILDINGS[kind],
    b = { kind, x: 10, y: 10, w: def.w, h: def.h };
  list.push(b);
  const row = 10 + def.railRow!,
    out = def.railRow === 0 ? -1 : 1; // (away from the building)
  for (let dy = 0; dy < def.h; dy++) for (let dx = 0; dx < def.w; dx++) w.set(10 + dx, 10 + dy, 10 + dy === row ? LHRAIL : CUSTOMFILL);
  fixStationTrack(w, b);
  const rail = (x: number, y: number): void => {
    w.set(x, y, LHRAIL);
    fixZone(w, x, y);
  };
  return { w, b, def, row, out, rail, kind: (x: number, y: number) => w.get(x, y) & LOMASK };
}

describe.each(['grandcentral', 'terminal_inland', 'terminal_s'])('track at %s', (kind) => {
  it('runs alongside without joining, laid in either direction', () => {
    for (const back of [false, true]) {
      const s = world(kind);
      const xs = Array.from({ length: s.def.w }, (_, i) => 10 + i);
      for (const x of back ? xs.reverse() : xs) s.rail(x, s.row + s.out);
      for (const x of xs) {
        expect([s.kind(x, s.row), s.kind(x, s.row + s.out)], `column ${x}`).toEqual([LHRAIL, LHRAIL]);
        expect(railJoined(s.w, x, s.row, x, s.row + s.out)).toBe(false);
        expect(railJoined(s.w, x, s.row + s.out, x, s.row), 'the same from the other side').toBe(false);
      }
    }
  });
  it('joins a line straight up to it, and lets go of it when track is laid beside that', () => {
    const s = world(kind);
    for (const d of [3, 2, 1]) s.rail(12, s.row + d * s.out);
    expect(railJoined(s.w, 12, s.row, 12, s.row + s.out)).toBe(true);
    expect(s.kind(12, s.row + s.out)).toBe(LVRAIL);
    expect(s.kind(12, s.row), 'a junction').not.toBe(LHRAIL);
    s.rail(13, s.row + s.out);
    expect(railJoined(s.w, 12, s.row, 12, s.row + s.out)).toBe(false);
    expect(s.kind(12, s.row)).toBe(LHRAIL);
  });
  it('joins at both ends, and plain track joins as ever', () => {
    const s = world(kind);
    s.rail(9, s.row);
    s.rail(10 + s.def.w, s.row);
    expect(railJoined(s.w, 9, s.row, 10, s.row)).toBe(true);
    s.rail(9, s.row + s.out);
    expect(railJoined(s.w, 9, s.row, 9, s.row + s.out)).toBe(true);
  });
  it('is plain track once the station is gone', () => {
    const s = world(kind);
    for (let i = 0; i < s.def.w; i++) s.rail(10 + i, s.row + s.out);
    clearFootprint(s.w, { cx: 11, cy: 11, w: s.def.w, h: s.def.h }, () => 0);
    expect(s.w.buildings.at(12, 12), 'the building is gone').toBeUndefined();
    expect(isRail(s.w.get(12, s.row))).toBe(true);
    expect(railJoined(s.w, 12, s.row, 12, s.row + s.out)).toBe(true);
    expect(s.kind(12, s.row + s.out)).not.toBe(LHRAIL);
  });
});
