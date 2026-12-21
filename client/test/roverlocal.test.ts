// The rover levels' own page keeps its yard in the browser (client/src/roverlocal.ts): solves checked here, bests,
// the sandbox's map and the stored programs, read back from whatever localStorage holds.
import { describe, expect, it } from 'vitest';
import { LEVELS, MAX_PROGRAMS, emptySandbox, paintSandbox } from '@globalcity/shared';
import { LOCAL_KEY, LocalYard, readKept } from '../src/roverlocal.ts';

/** a localStorage of its own */
function memory(init: Record<string, string> = {}): Storage & { data: Record<string, string> } {
  const data = { ...init };
  return {
    data,
    get length() {
      return Object.keys(data).length;
    },
    clear: () => Object.keys(data).forEach((k) => delete data[k]),
    getItem: (k) => (Object.hasOwn(data, k) ? data[k] : null),
    key: (i) => Object.keys(data)[i] ?? null,
    removeItem: (k) => void delete data[k],
    setItem: (k, v) => void (data[k] = String(v)),
  };
}
const FIRST = LEVELS[0].id;
/** the first level solved in 5 instructions, and in 6 (a Drill after it ends) */
const GOOD = 'FWD; FWD; FWD; FWD; DRL';
const LONGER = 'FWD; FWD; FWD; FWD; DRL; DRL';
const tick = (): Promise<void> => Promise.resolve();

describe('the rover page kept in the browser', () => {
  it('keeps a level solved, with its best scores, and not one that is not', async () => {
    const store = memory();
    let t = 1000;
    const y = new LocalYard(store, () => t);
    let heard = 0;
    y.on('yard', () => heard++);
    y.solve(FIRST, 'FWD; DRL');
    y.solve(LEVELS[1].id, GOOD); // (not open yet)
    await tick();
    expect(y.yard().solved).toEqual({});
    expect(heard).toBe(0);
    y.solve(FIRST, LONGER);
    await tick();
    expect(heard).toBe(1);
    const first = y.yard().solved[FIRST];
    expect(first).toMatchObject({ at: 1000 });
    t = 2000;
    y.solve(FIRST, GOOD);
    const best = y.yard().solved[FIRST];
    expect(best.size).toBeLessThan(first.size);
    expect(best.at).toBe(1000);
    // (the program kept as it reads back; the best of each score kept)
    expect(best.program).toBe('FWD\nFWD\nFWD\nFWD\nDRL');
    y.solve(FIRST, LONGER);
    expect(y.yard().solved[FIRST].size).toBe(best.size);
    // read back by another page
    expect(new LocalYard(store).yard().solved).toEqual(y.yard().solved);
  });

  it('keeps the sandbox map, a good one only', () => {
    const store = memory();
    const y = new LocalYard(store);
    expect(y.yard().sandbox).toBeUndefined();
    const m = paintSandbox(emptySandbox(), 5, 5, 'r');
    y.keepSandbox(m);
    y.keepSandbox({ ...m, tiles: 'x' });
    expect(new LocalYard(store).yard().sandbox).toEqual(m);
  });

  it('keeps stored programs by the same rules as the server', async () => {
    const store = memory();
    const y = new LocalYard(store, () => 5);
    let heard = 0;
    y.on('programs', () => heard++);
    y.saveProgram('findIce', 'FWD; DRL');
    y.saveProgram('2bad', 'FWD');
    y.saveProgram('broken', 'FLY');
    await tick();
    expect(heard).toBe(1);
    expect(y.programs()).toEqual([{ name: 'findIce', text: 'FWD\nDRL', at: 5 }]);
    y.saveProgram('FindIce', 'FWD'); // (the same name, case aside: replaced)
    y.saveProgram('other', 'LFT');
    y.renameProgram('other', 'findice'); // (taken)
    y.renameProgram('other', 'turn');
    y.deleteProgram('nope');
    expect(y.programs().map((p) => p.name)).toEqual(['FindIce', 'turn']);
    y.deleteProgram('FINDICE');
    expect(new LocalYard(store).programs().map((p) => p.name)).toEqual(['turn']);
    for (let i = 0; i < MAX_PROGRAMS + 5; i++) y.saveProgram(`p${i}`, 'FWD');
    expect(y.programs()).toHaveLength(MAX_PROGRAMS);
  });

  it('reads back bad or old data as far as it goes', () => {
    for (const raw of [null, '', '{', 'null', '[]', '42', '"x"', '{"solved":[1],"programs":{}}'])
      expect(readKept(raw)).toEqual({ v: 1, solved: {}, programs: [] });
    const best = { size: 5, cycles: 9, power: 20, program: 'FWD' };
    const kept = readKept(
      JSON.stringify({
        solved: { [FIRST]: best, 999: best, abc: best, [LEVELS[1].id]: { ...best, size: -1 }, [LEVELS[2].id]: { ...best, program: 3 } },
        sandbox: { ...emptySandbox(), x: 99 },
        programs: [
          { name: 'ok', text: 'FWD', at: 1 },
          { name: 'OK', text: 'LFT', at: 2 },
          { name: 'no name', text: 'FWD' },
          { name: 'bad', text: 'FLY' },
          'x',
          null,
          { name: 'noTime', text: 'RGT' },
        ],
      }),
    );
    expect(kept.solved).toEqual({ [FIRST]: best });
    expect(kept.sandbox).toBeUndefined();
    expect(kept.programs).toEqual([
      { name: 'ok', text: 'FWD', at: 1 },
      { name: 'noTime', text: 'RGT', at: 0 },
    ]);
    const many = Array.from({ length: MAX_PROGRAMS + 9 }, (_, i) => ({ name: `p${i}`, text: 'FWD', at: i }));
    expect(readKept(JSON.stringify({ programs: many })).programs).toHaveLength(MAX_PROGRAMS);
    // (and what can't be read starts afresh, and is written over on the next change)
    const store = memory({ [LOCAL_KEY]: '{broken' });
    const y = new LocalYard(store);
    y.solve(FIRST, GOOD);
    expect(JSON.parse(store.data[LOCAL_KEY]).solved[FIRST].size).toBe(5);
  });

  it('plays on without a storage, or one that refuses', () => {
    const y = new LocalYard(null);
    y.solve(FIRST, GOOD);
    expect(Object.keys(y.yard().solved)).toEqual([String(FIRST)]);
    const refusing = {
      getItem: () => null,
      setItem: () => {
        throw new Error('full');
      },
    };
    const z = new LocalYard(refusing);
    z.saveProgram('a', 'FWD');
    expect(z.programs()).toHaveLength(1);
  });

  it('has no leaderboards, and its own drafts', () => {
    const y = new LocalYard(memory());
    expect(y.boards).toBeNull();
    expect(y.draftsKey).not.toBe('globalcity.roverYard');
  });
});
