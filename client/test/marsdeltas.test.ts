// The Mars map and my rover's panel as changes come (marsdelta.ts, state.ts, dispatch.ts): the changes make what the
// whole message would; one not from the version the page has is dropped, and the page asks for all of it again.
import { describe, expect, it } from 'vitest';
import { marsMapDelta, myMarsDelta, type MarsMapState, type MarsRoverInfo, type MyMarsRover, type RoverStep, type ServerMsg } from '@globalcity/shared';

Object.assign(globalThis, {
  location: { protocol: 'http:', host: 'test', pathname: '/', search: '', hash: '' },
  localStorage: { getItem: () => null, setItem: () => {} },
  __BUILD_VERSION__: 'dev',
});
const { AppState } = await import('../src/state.ts');
const { TileMap } = await import('../src/map.ts');
const { handleServerMsg } = await import('../src/dispatch.ts');

const step = (x: number, at: number): RoverStep => ({ op: 'FWD', x, y: 50, dir: 1, at, ms: 1200 });
const rover = (ownerId: string, x: number, tracks: number[], more: Partial<MarsRoverInfo> = {}): MarsRoverInfo => ({
  ownerId,
  cityName: `${ownerId}ville`,
  color: '#f00',
  x,
  y: 50,
  dir: 1,
  tracks,
  ...more,
});
const track = (from: number, to: number): number[] => Array.from({ length: to - from }, (_, i) => [from + i, 50]).flat();

/** A drive: a rover going east tile by tile (its tracks a sliding window of 6 tiles), another coming down then
 *  parking, a wreck appearing. */
function maps(): MarsMapState[] {
  const out: MarsMapState[] = [];
  for (let k = 0; k < 14; k++) {
    const x = 10 + k;
    const rovers = [rover('a', x, track(Math.max(11, x - 5), x + 1), k ? { path: [step(x - 1, k * 1200 - 1200), step(x, k * 1200)] } : {})];
    if (k >= 3 && k < 9) rovers.push(rover('b', 200, [], { landed: 9000, ...(k < 5 ? { shield: { x: 201, y: 52 } } : {}) }));
    if (k >= 9) rovers.unshift(rover('b', 200, track(200, 203), { parked: 50_000 }));
    out.push({
      v: 10 + k,
      rovers,
      wrecks: k >= 7 ? [{ cityName: 'Cville', color: '#0f0', x: 5, y: 5, dir: 0, at: 1 }] : [],
      shields: [{ x: 201, y: 52, at: 3 }],
    });
  }
  return out;
}

const setup = () => {
  const state = new AppState('mars'),
    map = new TileMap();
  const asked: string[] = [];
  const ui = { actions: { askMarsAgain: (w: string) => void asked.push(w) } };
  const t = { state, map, renderer: {} as never, ui: ui as never };
  return { state, asked, say: (m: ServerMsg) => handleServerMsg(JSON.parse(JSON.stringify(m)) as ServerMsg, t) };
};

describe('Mars changes on a page', () => {
  it('make the same map as the whole message would', () => {
    const { state, asked, say } = setup();
    const all = maps();
    say({ t: 'marsRovers', ...all[0], now: 1 });
    for (let k = 1; k < all.length; k++) {
      say({ t: 'marsRoversDelta', now: 1, ...marsMapDelta(all[k - 1], all[k]) });
      expect({ rovers: state.marsRovers, wrecks: state.marsWrecks, shields: state.marsShields }).toEqual({
        rovers: all[k].rovers,
        wrecks: all[k].wrecks,
        shields: all[k].shields,
      });
      expect(state.marsV).toBe(all[k].v);
    }
    expect(asked).toEqual([]);
    // (a tile on: its two new numbers and one step, not the whole track)
    const d = marsMapDelta(all[7], all[8]);
    expect(d.rovers?.find((p) => p.i === 0)?.tracks).toEqual([2, [18, 50]]);
    expect(d.rovers?.find((p) => p.i === 0)?.path).toEqual([1, [step(18, 9600)]]);
  });

  it('one not from the version the page has is dropped, and the whole map asked for', () => {
    const { state, asked, say } = setup();
    const all = maps();
    say({ t: 'marsRovers', ...all[0], now: 1 });
    say({ t: 'marsRoversDelta', now: 1, ...marsMapDelta(all[1], all[2]) });
    expect(state.marsRovers).toEqual(all[0].rovers);
    expect(asked).toEqual(['map']);
    say({ t: 'marsRovers', ...all[2], now: 1 });
    say({ t: 'marsRoversDelta', now: 1, ...marsMapDelta(all[2], all[3]) });
    expect(state.marsRovers).toEqual(all[3].rovers);
  });

  it("my rover's panel: only what changed, its log as a tail", () => {
    const { state, asked, say } = setup();
    const entry = (k: number) => ({
      at: k,
      seen: k,
      op: 'FWD' as const,
      line: k % 5,
      x: k,
      y: 50,
      dir: 1 as const,
      regs: [0, 0, 0, 0, 0, 300 - k] as [number, number, number, number, number, number],
      wear: 0,
      ms: 1200,
    });
    const mine = (k: number): MyMarsRover =>
      ({
        stage: 'ground',
        ops: ['FWD'],
        regs: ['a'],
        last: entry(k),
        running: true,
        program: 'FWD',
        uplink: null,
        stop: null,
        landing: null,
        log: Array.from({ length: Math.min(k, 40) }, (_, i) => entry(k - Math.min(k, 40) + i + 1)),
        goals: [],
        progress: { site: 0, air: [] },
        done: {},
        reports: [{ id: 'r', x: 1, y: 2, lat: 3, landedAt: 0, goals: {}, rock: 0, sand: 0, air: [] }],
        landedAt: 0,
        light: 600_000 + k,
        ...(k > 50 ? { dev: true } : {}),
      }) as unknown as MyMarsRover;
    say({ t: 'marsRover', mine: mine(1), now: 1, v: 1 });
    for (let k = 2; k < 60; k++) {
      const d = myMarsDelta(mine(k - 1), mine(k), k - 1, k)!;
      if (k > 41) expect(d.log).toEqual([1, [entry(k)]]);
      expect(d.set?.reports).toBeUndefined();
      say({ t: 'marsRoverDelta', now: 1, ...d });
      expect(state.myMars).toEqual(mine(k));
    }
    expect(asked).toEqual([]);
    say({ t: 'marsRoverDelta', now: 1, ...myMarsDelta(mine(70), mine(71), 70, 71)! });
    expect(state.myMars).toEqual(mine(59));
    expect(asked).toEqual(['mine']);
  });
});
