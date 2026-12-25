// A tornado crosses into the next city only while that city's mayor is online, and as gently as a disaster of its own
// would come: not to a small town or a city struck lately, no meltdown (server/src/disasters.ts mayStrike).
import { describe, it, expect } from 'vitest';
import { BULLBIT, BURNBIT, CHUNK, Disaster, LOMASK, NUCLEAR, ROADS, RUBBLE, ZONEBIT, chunkKey } from '@globalcity/shared';
import { Disasters } from '../src/disasters.ts';

const W = 6 * CHUNK,
  BORDER = 3 * CHUNK;

/** Westville and Eastville, side by side, roads all over. A tornado from the west edge heads straight east. */
function twoCities(east: { online?: boolean; population?: number; struckAgo?: number; warned?: boolean } = {}) {
  const tiles = new Uint32Array(W * W).fill(ROADS | BULLBIT | BURNBIT);
  const claims = new Map<string, string>();
  const city = (id: string, x0: number, population: number) => {
    const chunks: string[] = [];
    for (let cy = 1; cy <= 4; cy++) for (let cx = x0; cx < x0 + 2; cx++) chunks.push(chunkKey(cx, cy));
    for (const c of chunks) claims.set(c, id);
    return { id, name: id, cityName: id, chunks, stats: { population }, lastDisaster: undefined as number | undefined };
  };
  const now = Date.now();
  const a = city('Westville', 1, 50_000),
    b = city('Eastville', 3, east.population ?? 50_000);
  if (east.struckAgo !== undefined) b.lastDisaster = now - east.struckAgo;
  const world = {
    W,
    H: W,
    CX: 6,
    buildings: { at: () => undefined },
    tiles,
    get: (x: number, y: number) => tiles[y * W + x],
    set: (x: number, y: number, v: number) => void (tiles[y * W + x] = v),
  };
  const players = { players: new Map([a, b].map((p) => [p.id, p])), claims, dirty: false };
  const d = new Disasters(world as never, players as never, new Uint8Array(36), {} as never, {
    ignite: () => false,
    isFrozen: () => false,
    warned: (id) => id === b.id && !!east.warned,
  });
  const state = { online: east.online ?? true };
  expect(d.start(a as never, Disaster.Tornado, now)).toBe(true);
  // from just inside the border, eastwards
  const run = (d as unknown as { runs: { x: number; y: number; dx: number; dy: number }[] }).runs[0];
  Object.assign(run, { x: BORDER - 8, y: 2.5 * CHUNK, dx: 1.6, dy: 0 });
  const step = (): void => d.step((state.online ? [a, b] : [a]) as never, now, false);
  const wrecked = (): number => tiles.reduce((n, v, i) => n + ((v & LOMASK) >= RUBBLE && (v & LOMASK) < RUBBLE + 4 && i % W >= BORDER ? 1 : 0), 0);
  d.takeToasts(); // (the start's news)
  const run2end = (): number => {
    let far = 0;
    for (let k = 0; k < 40 && d.active().length; k++) {
      far = Math.max(far, d.active()[0].x);
      step();
    }
    expect(d.active()).toEqual([]);
    return far;
  };
  return { d, a, b, tiles, state, step, wrecked, run2end, now };
}
/** A few tries, as it wanders (one that turned back before the border says nothing). */
const crossings = (make: () => ReturnType<typeof twoCities>): { c: ReturnType<typeof twoCities>; far: number }[] =>
  Array.from({ length: 12 }, () => {
    const c = make();
    return { c, far: c.run2end() };
  });

describe('a tornado at the border', () => {
  it('crosses while the mayor next door is online: told once, and it counts as their disaster', () => {
    const over = crossings(() => twoCities()).filter(({ far }) => far > BORDER + 3);
    expect(over.length).toBeGreaterThan(6);
    for (const { c } of over) {
      expect(c.wrecked()).toBeGreaterThan(0);
      const toasts = c.d.takeToasts();
      expect(toasts.map((t) => [t.playerId, t.kind])).toEqual([[c.b.id, 'error']]);
      expect(c.b.lastDisaster).toBe(c.now);
    }
  });

  for (const [why, east] of [
    ['is offline, or only just came', { online: false }],
    ['has a small town', { population: 5000 }],
    ['was struck lately', { struckAgo: 60 * 60_000 }],
  ] as const)
    it(`does not cross while the mayor next door ${why}`, () => {
      for (const { c } of crossings(() => twoCities(east))) {
        expect(c.wrecked()).toBe(0);
        expect(c.d.takeToasts()).toEqual([]);
      }
    });

  it('is gone when the mayor leaves while it is in their city', () => {
    let seen = 0;
    for (let k = 0; k < 12; k++) {
      const c = twoCities();
      while (c.d.active().length && c.d.active()[0].x < BORDER + 5) c.step();
      if (!c.d.active().length) continue;
      seen++;
      const before = c.wrecked();
      c.state.online = false;
      c.step();
      expect(c.d.active()).toEqual([]);
      expect(c.wrecked()).toBe(before);
    }
    expect(seen).toBeGreaterThan(0);
  });

  it("does half the damage under the next city's own weather satellite", () => {
    const sum = (warned: boolean): number => {
      let n = 0;
      for (let k = 0; k < 60; k++) {
        const c = twoCities({ warned });
        c.run2end();
        n += c.wrecked();
      }
      return n;
    };
    expect(sum(true) / sum(false)).toBeLessThan(0.8);
  });

  it('brings a nuclear plant next door down without a meltdown', () => {
    let down = 0;
    for (let k = 0; k < 12; k++) {
      const c = twoCities();
      // a wall of them just over the border
      const centres: number[] = [];
      for (let y = CHUNK + 1; y + 2 < 5 * CHUNK; y += 4) {
        for (let dy = -1; dy <= 2; dy++)
          for (let dx = -1; dx <= 2; dx++) c.tiles[(y + dy) * W + BORDER + 5 + dx] = (NUCLEAR - 5 + (dy + 1) * 4 + dx + 1) | BULLBIT;
        centres.push(y * W + BORDER + 5);
        c.tiles[centres.at(-1)!] = NUCLEAR | BULLBIT | ZONEBIT;
      }
      const kinds = new Set<number>();
      for (let n = 0; n < 40 && c.d.active().length; n++) {
        c.step();
        for (const a of c.d.active()) kinds.add(a.kind);
      }
      if (centres.some((i) => (c.tiles[i] & LOMASK) !== NUCLEAR)) down++;
      expect(kinds.has(Disaster.Meltdown)).toBe(false);
    }
    expect(down).toBeGreaterThan(0);
  });
});
