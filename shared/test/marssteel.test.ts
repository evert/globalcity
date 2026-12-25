// Steel on Mars (docs/mars-colony.md, "Steel"): the iron in the ground, what a mine and a smelter do in a time however it is
// cut up, their trains, and where a base's meteorite lies.
import { describe, expect, it } from 'vitest';
import {
  AHEAD,
  CAR_KG,
  CHUNK,
  DOCKS,
  IRON_MEAN,
  MARS_H,
  MARS_W,
  SMELTER,
  SOIL_MINE,
  STEEL_WORKS,
  cargoOf,
  cleanWorks,
  dig,
  groundAt,
  hallTrack,
  haulSteel,
  ironAt,
  meteoriteSpot,
  moduleKind,
  plotAt,
  smelt,
  works,
  worksWait,
  type FreightStop,
  type Heights,
  MODULES,
} from '../src/index.ts';

const flat: Heights = { at: () => 0 };

describe('the iron in the ground', () => {
  it('is as Mars Odyssey measured it: 10 to 20 percent, smooth, the same over the map’s seam', () => {
    let sum = 0,
      n = 0;
    for (let y = 0; y < MARS_H; y += 97)
      for (let x = 0; x < MARS_W; x += 101) {
        const v = ironAt(x, y);
        expect(v).toBeGreaterThan(10);
        expect(v).toBeLessThan(20);
        expect(Math.abs(ironAt(x + 1, y) - v)).toBeLessThan(0.05);
        const w = Math.sin((Math.PI * (y + 0.5)) / MARS_H);
        sum += v * w;
        n += w;
      }
    expect(Math.abs(sum / n - IRON_MEAN)).toBeLessThan(0.5);
    expect(Math.abs(ironAt(MARS_W - 1, 900) - ironAt(0, 900))).toBeLessThan(0.05);
  });
});

describe('a mine and a smelter', () => {
  it('make the same in one step as in many, and never more than they hold', () => {
    let m = works(),
      s = works(20);
    for (let i = 0; i < 24; i++) [m, s] = [dig(m, 1, 1, 1), smelt(s, 1, 0.5, 1e9).works];
    expect(m.soil).toBeCloseTo(dig(works(), 1, 1, 24).soil);
    expect(m.soil).toBeCloseTo(SOIL_MINE.day);
    expect(s.steel).toBeCloseTo(smelt(works(20), 1, 12, 1e9).works.steel);
    expect(dig(works(), 1, 1, 1e6).soil).toBe(SOIL_MINE.holds);
    const full = smelt(works(SMELTER.soil, SMELTER.steel - 1), 1, 1e6, 1e9);
    expect(full.works).toEqual(works(SMELTER.soil - 1 / SMELTER.yield, SMELTER.steel));
  });
  it('do less on poor ground, with fewer workers, and with little water', () => {
    expect(dig(works(), 0.8, 0.5, 24).soil).toBeCloseTo(SOIL_MINE.day * 0.4);
    const r = smelt(works(30), 1, 24, SMELTER.water * 10);
    expect(r).toMatchObject({ oxygen: SMELTER.oxygen * 10, water: SMELTER.water * 10 });
    expect(r.works.steel).toBeCloseTo(10 * SMELTER.yield);
  });
  it('wait when full, without soil, without water', () => {
    expect(worksWait('soilmine', works(SOIL_MINE.holds), 0, 0.5)).toBe('full');
    expect(worksWait('soilmine', works(), 0, 0.5)).toBeNull();
    expect(worksWait('smelter', works(60, SMELTER.steel), 1e3, 0.5)).toBe('full');
    expect(worksWait('smelter', works(), 1e3, 0.5)).toBe('soil');
    expect(worksWait('smelter', works(30), 0, 0.5)).toBe('water');
    expect(worksWait('smelter', works(30), 1e3, 0.5)).toBeNull();
  });
  it('come back from any save', () => {
    expect(cleanWorks('smelter', { soil: 1e9, steel: NaN })).toEqual(works(SMELTER.soil, 0));
    expect(cleanWorks('soilmine', null)).toEqual(works());
  });
  it('have their docks’ track inside their own tiles', () => {
    for (const id of STEEL_WORKS) {
      const { w, h } = MODULES[id],
        d = DOCKS[id],
        long = d.flat ? w : h;
      expect(d.at).toBeLessThan(d.flat ? h : w);
      expect(d.to).toBeLessThanOrEqual(long);
      const b = { kind: moduleKind(id), x: 10, y: 10 };
      const at = { at: (x: number, y: number) => (x >= 10 && y >= 10 && x < 10 + w && y < 10 + h ? b : undefined) };
      let n = 0;
      for (let y = 9; y < 12 + h; y++) for (let x = 9; x < 12 + w; x++) if (hallTrack(at, x, y) === (d.flat ? 'ew' : 'ns')) n++;
      expect(n).toBe(long);
    }
  });
});

describe('their trains', () => {
  const stop = (id: string, q: Partial<FreightStop> = {}): FreightStop => ({ id, x: 0, y: 0, ...q });
  it('have a car for what their stops give and take', () => {
    expect(cargoOf({ stops: [stop('s'), stop('d', { dome: 'd' })] })).toEqual(['food']);
    expect(cargoOf({ stops: [stop('s'), stop('f', { works: 'smelter' }), stop('m', { works: 'soilmine' })] })).toEqual(['soil', 'steel']);
    expect(cargoOf({ stops: [stop('s'), stop('d', { dome: 'd' }), stop('f', { works: 'smelter' }), stop('m', { works: 'soilmine' })] })).toEqual([
      'food',
      'soil',
      'steel',
    ]);
  });
  it('lose nothing: what has no room stays', () => {
    const sum = (r: ReturnType<typeof haulSteel>): [number, number] => {
      const all = [...r.mines, ...r.smelters];
      return [all.reduce((a, w) => a + w.soil, 0), all.reduce((a, w) => a + w.steel, 0) + r.steel];
    };
    for (const [rounds, room] of [
      [0, 10],
      [1, 10],
      [3, 1.5],
      [100, 0],
    ]) {
      const r = haulSteel([works(40), works(10)], [works(55, 4), works(0, 6)], rounds, room);
      expect(sum(r)[0]).toBeCloseTo(105);
      expect(sum(r)[1]).toBeCloseTo(10);
      expect(r.steel).toBeLessThanOrEqual(Math.min(room, (rounds * CAR_KG.steel) / 1000) + 1e-9);
      for (const w of r.smelters) expect(w.soil).toBeLessThanOrEqual(SMELTER.soil + 1e-9);
    }
  });
});

describe('a base’s meteorite', () => {
  it('lies past a corner of its plot, in no plot beside it, always on the same tile', () => {
    const cx = 5,
      cy = 15,
      home = { x: cx * CHUNK + 30, y: cy * CHUNK + 30 };
    const at = meteoriteSpot(flat, { cx, cy }, home, () => true)!;
    expect(meteoriteSpot(flat, { cx, cy }, home, () => true)).toEqual(at);
    expect(groundAt(flat, at.x, at.y)).toBe(AHEAD.clear);
    const [px, py] = plotAt(at.x, at.y);
    expect([Math.abs(px - cx), Math.abs(py - cy)]).toEqual([1, 1]);
    expect(meteoriteSpot(flat, { cx, cy }, home, (x, y) => x !== at.x || y !== at.y)).not.toEqual(at);
  });
});
