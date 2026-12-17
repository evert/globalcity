// The Venus landers' rules that everybody knows (venuslander.ts): the timetable, what a page may send, the requests.
import { describe, expect, it } from 'vitest';
import {
  ASK_EASY,
  ASK_POOL,
  BATTERY_WH,
  LANDER_JOBS_MAX,
  LANDER_LIMIT,
  LANDER_PARTS,
  SHIP_HOLD,
  VENUS_ASKS,
  emptyPack,
  holdLess,
  jobsFrom,
  landerTimetable,
  mendAsks,
  packFrom,
  packWeight,
  packetHome,
  pickAsks,
  type LanderJob,
  type VenusAsk,
} from '../src/index.ts';

const dice = (seed: number) => (): number => (seed = (seed * 16807) % 2147483647) / 2147483647;
const pack = { ...emptyPack(), camera: 1, coolant: 2, antenna: 1 };

describe('the timetable', () => {
  const passes = [{ from: 10, to: 18 }];
  it('does the jobs one after another, and sends when the ship is overhead', () => {
    const t = landerTimetable(passes, pack, [{ id: 'photo' }, { id: 'send' }]);
    expect(t.spans).toEqual([
      { from: 0, to: 4 },
      { from: 4, to: 14 },
    ]);
    expect(t.packets).toHaveLength(1);
    expect(packetHome(t.packets[0])).toBe(true);
    expect(t.minutes[5].waits).toBe(true);
    expect(t.minutes.at(-1)!.power).toBeLessThan(BATTERY_WH);
  });
  it('sends slower without the big antenna, till the ship is gone', () => {
    const t = landerTimetable(passes, { ...pack, antenna: 0 }, [{ id: 'photo' }, { id: 'send' }]);
    expect(t.packets[0].sent).toBeCloseTo(6.4);
    expect(packetHome(t.packets[0])).toBe(false);
    expect(t.spans[1]!.to).toBe(18);
  });
  it('passes over what it has no instrument for, and a job cut short brings nothing', () => {
    expect(landerTimetable(passes, pack, [{ id: 'drill' }, { id: 'photo' }]).skipped[0]).toBe(0);
    const t = landerTimetable(passes, pack, [{ id: 'photo' }], { can: () => true, radio: 1, minute: (m) => m < 2 });
    expect(t.packets).toHaveLength(0);
    expect(t.minutes).toHaveLength(3);
  });
});

describe('what a page sends', () => {
  it('takes a pack that fits the lander and the hold', () => {
    expect(packFrom({ camera: 1, coolant: 2 }, SHIP_HOLD)).toEqual({ ...emptyPack(), camera: 1, coolant: 2 });
    const bad: unknown[] = [null, 'x', { camera: -1 }, { camera: 0.5 }, { camera: 2 }, { coolant: '2' }, { camera: NaN }, { coolant: 6, insulation: 5 }];
    for (const p of bad) expect(packFrom(p, SHIP_HOLD)).toBeNull();
    expect(packFrom({ camera: 1 }, { ...SHIP_HOLD, camera: 0 })).toBeNull();
    expect(Object.keys(packFrom({ camera: 1, __proto__x: 3 }, SHIP_HOLD)!)).toEqual(Object.keys(emptyPack()));
  });
  it('takes jobs the pack can do, up to so many', () => {
    expect(jobsFrom([{ id: 'photo', x: 1 }, { id: 'wait', min: 10 }, { id: 'send' }], pack)).toEqual([
      { id: 'photo' },
      { id: 'wait', min: 10 },
      { id: 'send' },
    ]);
    const bad: unknown[] = [
      null,
      [],
      {},
      [null],
      [{ id: 'drill' }],
      [{ id: 'toString' }],
      [{ id: 'wait' }],
      [{ id: 'wait', min: 7 }],
      [{ id: 'wait', min: 1e9 }],
      Array(LANDER_JOBS_MAX + 1).fill({ id: 'photo' }),
    ];
    for (const j of bad) expect(jobsFrom(j, pack)).toBeNull();
  });
  it('keeps count of the hold', () => {
    expect(holdLess(SHIP_HOLD, pack).coolant).toBe(SHIP_HOLD.coolant - 2);
    expect(packWeight(pack)).toBeLessThanOrEqual(LANDER_LIMIT);
    expect(LANDER_PARTS.map((p) => p.id)).toEqual(Object.keys(SHIP_HOLD));
  });
});

describe('the requests', () => {
  it('are one of each group, always one about a volcano and one easy', () => {
    const seen = new Set<VenusAsk>();
    for (let i = 1; i < 400; i++) {
      const asks = pickAsks(dice(i * 977));
      expect(asks).toHaveLength(ASK_POOL.length);
      asks.forEach((a, k) => expect(ASK_POOL[k]).toContain(a));
      expect(asks.some((a) => ASK_EASY.includes(a))).toBe(true);
      expect(asks.some((a) => a === 'gas' || a === 'smoke')).toBe(true);
      for (const a of asks) seen.add(a);
    }
    expect([...seen].sort()).toEqual(Object.keys(VENUS_ASKS).sort());
  });
  it('are mended when one is dropped from the game', () => {
    const asks = mendAsks(['peak', 'gone', 'rocks', 7], [], dice(3));
    expect(asks[0]).toBe('peak');
    expect(asks[2]).toBe('rocks');
    expect(ASK_POOL[1]).toContain(asks[1]);
    expect(ASK_POOL[3]).toContain(asks[3]);
    for (let i = 0; i < 20; i++) expect(mendAsks(['peak', 'gas', 'rocks', 'gone'], ['hour', 'high', 'low'], dice(i))[3], 'not one it has done').toBe('late');
  });
  it('take a job that a lander has', () => {
    const jobs: LanderJob[] = [{ id: 'listen' }];
    expect(jobsFrom(jobs, { ...emptyPack(), mic: 1 })).toEqual(jobs);
  });
});
