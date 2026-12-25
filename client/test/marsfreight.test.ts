// Mars' track in its sheet (marsfreight.ts).
import { describe, expect, it } from 'vitest';
import {
  HRAILROAD,
  LHPOWER,
  LHRAIL,
  LVRAIL,
  LVRAIL2,
  LVRAIL10,
  PIPEBASE,
  PIPEHPOWERV,
  PIPEHRAILV,
  PIPEVRAILH,
  LVPOWER,
  DIRT,
  RAILHPOWERV,
  RAILVPOWERH,
  RAIL_DIAGONAL_BASE,
} from '@globalcity/shared';
import { carRows, pipeFrame, trackFrame, underLine } from '../src/marsfreight.ts';
import { backToFront, carBox, carIn, cutAtDoor, type Item } from '../src/marsstation.ts';

describe('track on Mars', () => {
  it('is drawn by the sides it joins', () => {
    expect(trackFrame(LHRAIL)).toEqual({ x: 10, y: 0 });
    expect(trackFrame(LVRAIL)).toEqual({ x: 5, y: 0 });
    expect(trackFrame(LVRAIL2)).toEqual({ x: 3, y: 0 });
    expect(trackFrame(LVRAIL10)).toEqual({ x: 15, y: 0 });
  });
  it('goes straight over a power line', () => {
    expect(trackFrame(RAILHPOWERV)).toEqual({ x: 10, y: 0 });
    expect(trackFrame(RAILVPOWERH)).toEqual({ x: 5, y: 0 });
  });
  it('goes over a pipe, and the pipe with it', () => {
    expect([trackFrame(PIPEHRAILV), trackFrame(PIPEVRAILH)]).toEqual([
      { x: 5, y: 0 },
      { x: 10, y: 0 },
    ]);
    expect([PIPEBASE + 7, PIPEHPOWERV, PIPEVRAILH, LHRAIL].map(pipeFrame)).toEqual([{ x: 7, y: 0 }, { x: 0, y: 1 }, { x: 3, y: 1 }, null]);
    expect([underLine(PIPEHPOWERV), underLine(PIPEHRAILV), underLine(RAILVPOWERH)]).toEqual([LVPOWER, DIRT, LHPOWER]);
  });
  it('has its diagonals in the second row, and nothing for what is no track', () => {
    expect(trackFrame(RAIL_DIAGONAL_BASE + 11)).toEqual({ x: 11, y: 1 });
    expect(trackFrame(LHPOWER)).toBeNull();
    expect(trackFrame(HRAILROAD)).toBeNull();
  });
});

describe('a train and its stations', () => {
  const flat = { kind: 'moon_freight', x: 10, y: 10 },
    tall = { kind: 'mars_station_e', x: 10, y: 10 };
  const ew = (x: number) => ({ x, y: 10.5, vx: 1, vy: 0 }),
    ns = (y: number) => ({ x: 11.5, y, vx: 0, vy: -1 });
  it('is hidden inside, and seen going in at the west and the south doors', () => {
    expect([9, 10, 12.5, 15, 16].map((x) => carIn(ew(x), flat))).toEqual([null, 'front', 'hidden', 'back', null]);
    expect([9, 10, 12.5, 15, 16].map((y) => carIn(ns(y), tall))).toEqual([null, 'back', 'hidden', 'front', null]);
    expect(carIn({ ...ew(12), y: 11.5 }, flat), 'not on its track').toBeNull();
    expect(carIn(ns(12), flat), 'track across').toBeNull();
  });
  it('is cut off at the door', () => {
    const to = { dx: (x: number) => x * 16, dy: (y: number) => y * 16 };
    // (never past the door by more than its roof leans)
    for (const [x, , w] of cutAtDoor(flat, 160, 168, 1, to)) expect(x + w).toBeLessThanOrEqual(160 + 1.5 + 4);
    for (const [, y] of cutAtDoor(tall, 184, 240, 1, to)) expect(y).toBeGreaterThanOrEqual(240 - 1.5 - 7);
  });
  it('is drawn over what is north or east of it, and under what is south or west', () => {
    const order = (items: Omit<Item, 'draw'>[]) => backToFront(items.map((i) => ({ ...i, draw: () => {} })));
    const hall = { x: 10, y: 10, w: 5, h: 2 };
    expect(order([{ box: hall }, { box: carBox({ ...ew(12), y: 9.5 }) }]), 'on track behind it').toEqual([1, 0]);
    expect(order([{ box: carBox({ ...ew(12), y: 12.5 }) }, { box: hall }]), 'before it').toEqual([1, 0]);
    expect(order([{ box: carBox(ew(15)), under: 1 }, { box: hall }])).toEqual([0, 1]);
    expect(order([{ box: carBox(ew(10)), over: 1 }, { box: hall }])).toEqual([1, 0]);
  });
  it('has its lights ahead and behind whichever way it goes', () => {
    expect([carRows(['food'], 0, false), carRows(['food'], 0, true), carRows(['food'], 1, false), carRows(['food'], 1, true)].map((r) => r.lights)).toEqual([
      0, 1, 2, 3,
    ]);
  });
});
