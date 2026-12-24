// The monster (server/src/monster.ts): it goes for the worst pollution, wrecks what it walks over,
// goes home and is gone, and comes by itself rarely, with the setting on; at the border it follows the tornado's rule (tornadoborder.test.ts). On a made-up city of 4 x 4 plots.
import { describe, it, expect, afterEach } from 'vitest';
import {
  BULLBIT,
  BURNBIT,
  CHUNK,
  COALSMOKE1,
  DIRT,
  Disaster,
  LOMASK,
  NUCLEAR,
  RADTILE,
  ZONEBIT,
  RIVER,
  ROADS,
  RUBBLE,
  chunkKey,
  isWater,
} from '@globalcity/shared';
import { Disasters } from '../src/disasters.ts';
import { MONSTER_MAX_STEPS } from '../src/monster.ts';
import { config, resetConfig } from '../src/config.ts';
import { settings } from '../src/settings.ts';

const N = 6, // the city is the middle 4 x 4 plots of 6 x 6
  W = N * CHUNK,
  ROAD = ROADS | BULLBIT | BURNBIT;
const COAL = { x: 200, y: 180 };
const isRubble = (v: number): boolean => (v & LOMASK) >= RUBBLE && (v & LOMASK) < RUBBLE + 4;
const near = (a: { x: number; y: number }, b: { x: number; y: number }): number => Math.max(Math.abs(a.x - b.x), Math.abs(a.y - b.y));

function city(opts: { water?: boolean; coal?: boolean; hazards?: number } = {}) {
  const tiles = new Uint32Array(W * W).fill(DIRT);
  // roads everywhere, but for open ground on the left and (maybe) the sea on the right
  for (let y = 0; y < W; y++) for (let x = 0; x < W; x++) tiles[y * W + x] = x < 150 ? DIRT : opts.water && x > 235 ? RIVER : ROAD;
  if (opts.coal !== false) tiles[COAL.y * W + COAL.x] = COALSMOKE1 | BULLBIT;
  const p = { id: 'a', name: 'A', cityName: 'Smogville', chunks: [] as string[], stats: { population: 50_000 } };
  const claims = new Map<string, string>();
  for (let cy = 1; cy <= 4; cy++)
    for (let cx = 1; cx <= 4; cx++) {
      p.chunks.push(chunkKey(cx, cy));
      claims.set(chunkKey(cx, cy), p.id);
    }
  const world = {
    W,
    H: W,
    CX: N,
    buildings: { at: () => undefined },
    tiles,
    get: (x: number, y: number) => tiles[y * W + x],
    set: (x: number, y: number, v: number) => void (tiles[y * W + x] = v),
  };
  const players = { players: new Map([[p.id, p]]), claims, fallout: new Map(), dirty: false };
  const d = new Disasters(world as never, players as never, new Uint8Array(N * N).fill(opts.hazards ?? 0), { at: () => 5 } as never, {
    ignite: () => false,
    isFrozen: () => false,
  });
  return { tiles, p, d, players };
}

/** A monster's whole visit: every place it was. */
function visit(c: ReturnType<typeof city>): { x: number; y: number }[] {
  const now = Date.now();
  expect(c.d.start(c.p as never, Disaster.Monster, now)).toBe(true);
  const at: { x: number; y: number }[] = [];
  for (let k = 0; k < MONSTER_MAX_STEPS + 2 && c.d.active().length; k++) {
    const { x, y } = c.d.active()[0];
    at.push({ x, y });
    c.d.step([], now + k, false);
  }
  expect(c.d.active(), 'gone in the end').toEqual([]);
  return at;
}

afterEach(() => {
  resetConfig();
  settings.monsters = false;
});

describe('a monster', () => {
  it('walks to the pollution, wrecks its way and goes home, all in its city', () => {
    for (let k = 0; k < 20; k++) {
      const c = city();
      const before = c.tiles.slice();
      const at = visit(c);
      expect(Math.min(...at.map((p) => near(p, COAL)))).toBeLessThanOrEqual(3);
      expect(near(at.at(-1)!, at[0])).toBeLessThanOrEqual(3);
      let wrecked = 0;
      c.tiles.forEach((v, i) => {
        if (v === before[i]) return;
        const p = { x: i % W, y: Math.floor(i / W) };
        expect(isRubble(v)).toBe(true);
        expect(p.x >= CHUNK && p.x < 5 * CHUNK && p.y >= CHUNK && p.y < 5 * CHUNK, 'inside the city').toBe(true);
        expect(Math.min(...at.map((q) => near(p, q))), 'under its feet').toBeLessThanOrEqual(3);
        wrecked++;
      });
      expect(wrecked).toBeGreaterThan(10);
    }
  });

  it('comes out of the water, if there is any near', () => {
    for (let k = 0; k < 20; k++) {
      const c = city({ water: true });
      const from = visit(c)[0];
      expect(isWater(c.tiles[from.y * W + from.x])).toBe(true);
    }
  });

  it('comes to a clean city too, when started there', () => {
    expect(visit(city({ coal: false })).length).toBeGreaterThan(1);
  });

  it('comes by itself only with the monsters setting on, and more rarely than the others', () => {
    config.disasterEveryMs = 1; // (a disaster every step)
    const strikes = (runs: number): Map<number, number> => {
      const came = new Map<number, number>();
      for (let k = 0; k < runs; k++) {
        const c = city({ water: true, hazards: 255 });
        c.d.step([c.p as never], Date.now(), true);
        for (const a of c.d.active()) came.set(a.kind, (came.get(a.kind) ?? 0) + 1);
      }
      return came;
    };
    const off = strikes(300);
    expect(off.get(Disaster.Tornado), 'the others do').toBeGreaterThan(0);
    expect(off.has(Disaster.Monster)).toBe(false);
    settings.monsters = true;
    const on = strikes(600);
    expect(on.get(Disaster.Monster)).toBeGreaterThan(0);
    expect(on.get(Disaster.Monster)!).toBeLessThan(on.get(Disaster.Tornado)!);
  });
});

/** Smogville (left of x = 192) and Nextdoor beside it, with the worst smog. */
function twoCities() {
  const c = city({ coal: false });
  for (let y = 0; y < W; y++) for (let x = 110; x < W; x++) c.tiles[y * W + x] = ROAD;
  c.tiles[180 * W + 170] = COALSMOKE1 | BULLBIT;
  for (let k = 0; k < 4; k++) c.tiles[(180 + k) * W + 230] = COALSMOKE1 | BULLBIT;
  const b = { ...c.p, id: 'b', name: 'B', cityName: 'Nextdoor', chunks: c.p.chunks.filter((k) => Number(k.split(',')[0]) >= 3) };
  c.p.chunks = c.p.chunks.filter((k) => !b.chunks.includes(k));
  for (const k of b.chunks) c.players.claims.set(k, b.id);
  c.players.players.set(b.id, b);
  const now = Date.now();
  const rubbleNextDoor = (): number => c.tiles.reduce((n, v, i) => n + (isRubble(v) && i % W >= BORDER ? 1 : 0), 0);
  const start = (): void => {
    expect(c.d.start(c.p as never, Disaster.Monster, now)).toBe(true);
    c.d.takeToasts();
  };
  const step = (online: boolean): void => c.d.step((online ? [c.p, b] : [c.p]) as never, now, false);
  return { ...c, b, rubbleNextDoor, start, step };
}
const BORDER = 3 * CHUNK;

describe('a monster at the border', () => {
  it('walks into the next city while its mayor is online, and tells them once', () => {
    for (let k = 0; k < 10; k++) {
      const c = twoCities();
      c.start();
      let far = 0;
      while (c.d.active().length) {
        far = Math.max(far, c.d.active()[0].x);
        c.step(true);
      }
      expect(far).toBeGreaterThan(BORDER + 20);
      expect(c.rubbleNextDoor()).toBeGreaterThan(0);
      expect(c.d.takeToasts().map((t) => t.playerId)).toEqual(['b']);
    }
  });

  it('stays on its side while the mayor next door is offline', () => {
    for (let k = 0; k < 10; k++) {
      const c = twoCities();
      c.start();
      while (c.d.active().length) {
        expect(c.d.active()[0].x).toBeLessThan(BORDER);
        c.step(false);
      }
      expect(c.rubbleNextDoor()).toBe(0);
      expect(c.d.takeToasts()).toEqual([]);
    }
  });

  it('melts a nuclear plant down in the next city too, that city alone', () => {
    let melted = 0;
    for (let k = 0; k < 20; k++) {
      const c = twoCities();
      // a wall of plants just over the border, across its way
      const centres: number[] = [];
      for (let y = CHUNK + 1; y + 2 < 5 * CHUNK; y += 4) {
        const x = BORDER + 9;
        for (let dy = -1; dy <= 2; dy++) for (let dx = -1; dx <= 2; dx++) c.tiles[(y + dy) * W + x + dx] = (NUCLEAR - 5 + (dy + 1) * 4 + dx + 1) | BULLBIT;
        c.tiles[y * W + x] = NUCLEAR | BULLBIT | ZONEBIT;
        centres.push(y * W + x);
      }
      c.start();
      const owners = new Set<string>();
      while (c.d.active().some((a) => a.kind === Disaster.Monster)) {
        c.step(true);
        for (const a of c.d.active()) if (a.kind === Disaster.Meltdown) owners.add(a.ownerId);
      }
      const down = centres.some((i) => (c.tiles[i] & LOMASK) !== NUCLEAR);
      expect(owners.has('b'), 'a plant down is a meltdown').toBe(down);
      expect(owners.has('a')).toBe(false);
      c.tiles.forEach((v, i) => (v & LOMASK) === RADTILE && expect(i % W, 'fallout').toBeGreaterThanOrEqual(BORDER));
      if (down) melted++;
    }
    expect(melted).toBeGreaterThan(0);
  });

  it('turns back at the border when the mayor next door leaves as it comes', () => {
    const c = twoCities();
    c.start();
    let online = true;
    while (c.d.active().length) {
      if (c.d.active()[0].x > BORDER - 10) online = false;
      c.step(online);
      if (c.d.active().length) expect(c.d.active()[0].x).toBeLessThan(BORDER);
    }
    expect(online).toBe(false);
    expect(c.rubbleNextDoor()).toBe(0);
  });

  it('wrecks nothing more and walks home when the mayor leaves while it is in their city', () => {
    const c = twoCities();
    c.start();
    const home = c.d.active()[0];
    let last = home,
      left = -1;
    while (c.d.active().length) {
      last = c.d.active()[0];
      if (left < 0 && last.x > BORDER + 12) left = c.rubbleNextDoor();
      c.step(left < 0);
      if (left >= 0) expect(c.rubbleNextDoor()).toBe(left);
    }
    expect(left).toBeGreaterThanOrEqual(0);
    expect(near(last, home), 'back where it came from').toBeLessThanOrEqual(3);
  });
});
