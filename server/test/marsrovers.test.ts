import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import {
  AHEAD,
  AIR_SAMPLES,
  MARS_TILE_KM,
  ROVER_CAP,
  MEMORY_BY_LEVEL,
  ROVER_MEMORY,
  copy,
  ROVER_LANDING_MS,
  SHIELD_DROP_MS,
  SHIELD_FALL_MS,
  SPEC,
  WEAR,
  groundAt,
  landable,
  landingGoals,
  lightMs,
  sunAt,
  type Heights,
  type MarsGoal,
  type RoverLogEntry,
  type ToastOpen,
  type NewsAt,
} from '@globalcity/shared';
import { LANDING_LEAD_MS, LOG_MAX, MarsRovers, PATH_MAX, PATH_MS, SHIELDS_A_CITY, TRACKS_MAX, readMarsPlaces } from '../src/marsrovers.ts';
import type { PlayerRecord } from '../src/players.ts';

const flat: Heights = { at: () => 0 };
const T0 = Date.UTC(2027, 0, 10, 12);
const MIN = 60_000;
const dirs: string[] = [];
afterEach(() => {
  for (const d of dirs.splice(0)) fs.rmSync(d, { recursive: true, force: true });
});

/** A mayor whose yard has every level solved. */
const mayor = (id = 'm1', levels = 11): PlayerRecord =>
  ({
    id,
    name: 'Ann',
    cityName: 'Annville',
    color: '#ff0000',
    roverYard: Object.fromEntries(Array.from({ length: levels }, (_, i) => [i + 1, {}])),
  }) as unknown as PlayerRecord;

function rovers(h: Heights = flat, file?: string): { r: MarsRovers; file: string; inOrbit: Set<string> } {
  if (!file) {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marsrovers-'));
    dirs.push(dir);
    file = path.join(dir, 'marsrovers.json');
  }
  const r = new MarsRovers(file, h);
  const inOrbit = new Set<string>(['m1', 'm2', 'big']);
  r.hooks.flight = (id) => (inOrbit.has(id) ? { arriveAt: 0, arrived: true } : null);
  r.hooks.landed = (id) => inOrbit.delete(id);
  return { r, file, inOrbit };
}
/** A tile a rover can land on (room for its base site by it) with `n` clear tiles east of it, on y. */
function clearRow(h: Heights, n: number, y = 2000): { x: number; y: number } {
  for (let x = 100; x < 8000; x++) {
    let ok = landable(h, x, y);
    for (let k = 1; ok && k <= n; k++) ok = groundAt(h, x + k, y) === AHEAD.clear;
    if (ok && landingGoals(h, x, y)) return { x, y };
  }
  throw new Error('no clear row');
}
/** A landable tile with a rock right east of it. */
function rockEast(h: Heights, y = 2000): { x: number; y: number } {
  for (let x = 100; x < 8000; x++) if (landable(h, x, y) && groundAt(h, x + 1, y) === AHEAD.rock) return { x, y };
  throw new Error('no rock');
}

describe('Mars rovers', () => {
  it('lands only from orbit, on clear ground, once', () => {
    const { r } = rovers();
    const p = mayor();
    const at = clearRow(flat, 3);
    expect(r.land(mayor('m3'), at.x, at.y, T0)).not.toBeNull();
    expect(r.land(p, at.x, 100, T0)).not.toBeNull(); // (by the pole)
    expect(r.land(p, at.x, at.y, T0)).toBeNull();
    expect(r.land(p, at.x, at.y, T0)).not.toBeNull();
    expect(r.hasRover('m1')).toBe(true);
    // (not walled in: every goal must be within the rover's drive; marsground.ts landingGoals)
    const walled: Heights = { at: (x, y) => (Math.max(Math.abs(x - 3000), Math.abs(y - 2000)) === 6 ? 3000 : 0) };
    const w = rovers(walled).r;
    expect(Object.values(copy.marsRover.cant.landing)).toContain(w.land(mayor('m2'), 3000, 2000, T0));
    expect(w.land(mayor('m2'), 3100, 2000, T0)).toBeNull();
    // Land here reaches it a light time later, and it comes down then, seen on the Earth as it happens
    const arrives = T0 + lightMs(T0),
      down = arrives + ROVER_LANDING_MS;
    expect(r.mine(p, T0)!.last).toBeNull();
    expect(r.mine(p, T0)!.landing).toEqual({ at: T0, arrives, down, x: at.x, y: at.y });
    expect(r.mine(p, down)!.landing).toBeNull();
    expect(r.mine(p, down - 1)!.last).toBeNull();
    expect(r.mine(p, down)!.last?.op).toBe('LAND');
    expect(r.mine(p, T0)!.goals.length).toBe(4);
  });

  it('is seen coming down for ROVER_LANDING_MS once Land here reaches it, by everyone; on the ground only after', () => {
    const { r, file } = rovers();
    const p = mayor();
    const at = clearRow(flat, 3);
    const told: number[] = [];
    r.hooks.map = () => told.push(1);
    r.land(p, at.x, at.y, T0);
    const down = T0 + lightMs(T0) + ROVER_LANDING_MS,
      seen = down;
    // not before its descent is about to start (pages are told a little early, and wait); then where it comes down,
    // and when it is down
    const start = seen - ROVER_LANDING_MS - LANDING_LEAD_MS;
    expect(start).toBe(T0 + lightMs(T0) - LANDING_LEAD_MS);
    r.tick(start - 1);
    expect(told.length).toBe(0);
    expect(r.map(start - 1).rovers).toEqual([]);
    r.tick(start);
    expect(told.length).toBe(1);
    const coming = r.map(seen - 10_000).rovers[0];
    expect(coming).toMatchObject({ x: at.x, y: at.y, landed: seen, tracks: [] });
    r.tick(seen);
    expect(told.length).toBe(2);
    expect(r.map(seen).rovers[0].landed).toBe(seen);
    // a restart knows it as well
    r.flush();
    const again = new MarsRovers(file, flat);
    expect(again.map(seen - 10_000).rovers[0].landed).toBe(seen);
    // its battery counts from the touchdown on: a program sent at once still runs after it
    expect(r.uplink(p, 'FWD', T0 + 1)).toBeNull();
    r.tick(T0 + 1 + 3 * lightMs(T0));
    expect(r.mine(p, T0 + 1 + 3 * lightMs(T0))!.log.find((e) => e.op === 'UP')!.at).toBeGreaterThanOrEqual(down);
  });

  it('runs what it is sent a light time later, a tile at a time, seen as it does', () => {
    const { r } = rovers();
    const p = mayor();
    const at = clearRow(flat, 3);
    r.land(p, at.x, at.y, T0 - 30 * MIN);
    expect(r.uplink(p, 'FWD; FWD; FWD', T0)).toBeNull();
    expect(r.uplink(p, 'FWD', T0)).not.toBeNull(); // (one at a time)
    const lt = lightMs(T0);
    r.tick(T0 + lt - 1000);
    expect(r.mine(p, T0 + lt - 1000)!.running).toBe(false);
    expect(r.mine(p, T0 + lt - 1000)!.uplink?.arrives).toBe(T0 + lt);
    // (arrived: it runs, and the Earth sees each step as it starts)
    r.tick(T0 + lt + 1000);
    const first = r.mine(p, T0 + lt + 1000)!;
    expect(first.uplink).toBeNull();
    expect(first.running).toBe(true);
    expect(first.last!.x).toBe(at.x + 1);
    expect(first.last!.line).toBe(0);
    const FWD_MS = SPEC.FWD.secs * 1000;
    const later = T0 + lt + 3 * FWD_MS + 1000;
    r.tick(later);
    const seen = r.mine(p, later)!;
    expect(seen.last!.x).toBe(at.x + 3);
    expect(seen.running).toBe(false);
    expect(seen.program).toBe('FWD\nFWD\nFWD');
    expect(seen.log.filter((e) => e.op === 'FWD').map((e) => e.at - (T0 + lt))).toEqual([0, FWD_MS, 2 * FWD_MS]);
    const map = r.map(later);
    expect(map.rovers[0].tracks).toEqual([at.x + 1, at.y, at.x + 2, at.y, at.x + 3, at.y]);
    // (its latest steps, to draw it driving a moment behind: the start pose first, then each step's)
    const path = map.rovers[0].path!;
    expect(path.filter((e) => e.op === 'FWD').map((e) => [e.x, e.at - (T0 + lt), e.ms])).toEqual([
      [at.x + 1, 0, FWD_MS],
      [at.x + 2, FWD_MS, FWD_MS],
      [at.x + 3, 2 * FWD_MS, FWD_MS],
    ]);
    expect(path.length).toBeLessThanOrEqual(PATH_MAX);
    // (none once it has stood still a while)
    r.tick(later + PATH_MS + 3 * FWD_MS);
    expect(r.map(later + PATH_MS + 3 * FWD_MS).rovers[0].path).toBeUndefined();
  });

  it('runs its base and what the yard taught, and what fits in its memory', () => {
    const { r } = rovers();
    const at = clearRow(flat, 1);
    const novice = mayor('m1', 0);
    r.land(novice, at.x, at.y, T0);
    expect(r.uplink(novice, 'LOOK', T0)).not.toBeNull();
    expect(r.uplink(novice, '@A; FWD; JMP @A', T0)).not.toBeNull();
    expect(r.uplink(novice, 'FWD; LFT; RGT; DRL; PIC; AIR', T0)).toBeNull();
    expect(r.mine(novice, T0)!.regs).toEqual(['a', 'b', 'c']);
    // (10 instructions with no level solved, more with each one: MEMORY_BY_LEVEL)
    expect(r.mine(novice, T0)!.memory).toBe(ROVER_MEMORY);
    expect(
      r.uplink(
        novice,
        Array(ROVER_MEMORY + 1)
          .fill('LFT')
          .join(';'),
        T0,
      ),
    ).not.toBeNull();
    const p = mayor('m2', 7);
    r.land(p, at.x + 10, at.y, T0);
    expect(r.mine(p, T0)!.memory).toBe(MEMORY_BY_LEVEL[7]);
    const q = mayor('big');
    const qAt = clearRow(flat, 1, 2100);
    r.land(q, qAt.x, qAt.y, T0);
    const most = Math.max(...Object.values(MEMORY_BY_LEVEL));
    expect(r.mine(q, T0)!.memory).toBe(most);
    expect(
      r.uplink(
        q,
        Array(most + 1)
          .fill('LFT')
          .join(';'),
        T0,
      ),
    ).not.toBeNull();
    expect(r.uplink(q, '@A; ' + Array(most).fill('LFT').join(';'), T0)).toBeNull();
  });

  it('keeps where a Call returns to over a restart mid-run, and comments in its program but not its log', () => {
    const { r, file } = rovers();
    const p = mayor();
    const at = clearRow(flat, 3);
    r.land(p, at.x, at.y, T0 - 30 * MIN);
    expect(r.uplink(p, '# out and back\nCALL @A; FWD; RET\n@A:\nFWD # in it\nRET', T0)).toBeNull();
    const lt = lightMs(T0);
    // (in @A: its first Forward under way, the Return next)
    const mid = T0 + lt + 500;
    r.tick(mid);
    expect(r.mine(p, mid)!.last).toMatchObject({ op: 'FWD', x: at.x + 1 });
    r.flush();
    const again = rovers(flat, file).r;
    const end = T0 + lt + 10_000;
    again.tick(end);
    const seen = again.mine(p, end)!;
    expect(seen.running).toBe(false);
    expect(seen.last).toMatchObject({ x: at.x + 2, why: 'end' });
    expect(seen.log.filter((e) => e.at >= T0 + lt).map((e) => e.op)).toEqual(['UP', 'CALL', 'FWD', 'RET', 'FWD', 'DONE']);
    expect(seen.program).toBe('# out and back\nCALL @A\nFWD\nRET\n@A:\nFWD\n# in it\nRET');
  });

  it('is hurt driving into a rock it did not look at, not one it did', () => {
    const { r } = rovers();
    const at = rockEast(flat);
    const blind = mayor('m1'),
      careful = mayor('m2');
    r.land(blind, at.x, at.y, T0);
    r.land(careful, at.x, at.y, T0);
    r.uplink(blind, 'FWD', T0);
    r.uplink(careful, 'LOOK; FWD', T0);
    const end = T0 + 3 * lightMs(T0);
    r.tick(end);
    const a = r.mine(blind, end)!,
      b = r.mine(careful, end)!;
    expect(a.last!.wear).toBe(WEAR.rock);
    expect(a.last!.why).toBe('rock');
    expect(b.last!.wear).toBe(0);
    expect(b.last!.why).toBe('rock');
  });

  it('stops when Stop reaches it', () => {
    const { r } = rovers();
    const p = mayor();
    const at = clearRow(flat, 1);
    r.land(p, at.x, at.y, T0);
    r.uplink(p, '@A; LFT; JMP @A', T0);
    r.tick(T0 + lightMs(T0) + 10 * MIN);
    r.stop(p, T0 + lightMs(T0) + 10 * MIN);
    const end = T0 + 4 * lightMs(T0) + 20 * MIN;
    r.tick(end);
    const s = r.mine(p, end)!;
    expect(s.running).toBe(false);
    expect(s.log.filter((e) => e.why).pop()!.why).toBe('stop');
  });

  it('drains at night and is hurt when empty in the dark; charges by day', () => {
    const { r } = rovers();
    const p = mayor();
    const at = clearRow(flat, 1);
    // land at dusk
    let t = T0;
    while (sunAt(at.x, at.y, t) <= 0) t += 10 * MIN;
    while (sunAt(at.x, at.y, t) > 0) t += 10 * MIN;
    r.land(p, at.x, at.y, t);
    // empty the battery: turn it round on the spot, till it has next to none (5 Wh a round: 4 left)
    r.uplink(p, 'WHILE b < 119; LFT; INC b; END', t);
    r.tick(t + 2 * 3_600_000);
    let s = r.mine(p, t + 2 * 3_600_000 + 30 * MIN)!;
    expect(s.last!.regs[5]).toBeLessThan(ROVER_CAP);
    // a whole night: hurt once
    const dawn = t + 14 * 3_600_000;
    r.tick(dawn);
    s = r.mine(p, dawn + 30 * MIN)!;
    expect(s.log.filter((e) => e.op === 'NIGHT').length).toBe(1);
    // the day charges it
    const noon = dawn + 8 * 3_600_000;
    r.tick(noon);
    s = r.mine(p, noon + 30 * MIN)!;
    expect(s.last!.regs[5]).toBeGreaterThan(50);
  });

  it('waits on a line it has too little battery for, charging, and goes on (a Stop ends the wait)', () => {
    const { r } = rovers();
    const p = mayor();
    const at = clearRow(flat, 1);
    // land in the morning
    let t = T0;
    while (sunAt(at.x, at.y, t) > 0) t += 10 * MIN;
    while (sunAt(at.x, at.y, t) <= 0) t += 10 * MIN;
    r.land(p, at.x, at.y, t);
    // turn till it is near empty, then a Drill (15) it has too little for, then one more line
    r.uplink(p, 'WHILE b < 119; LFT; INC b; END; DRL; a = 7', t);
    const soon = t + lightMs(t) + 40 * MIN;
    r.tick(soon);
    let s = r.mine(p, soon)!;
    expect(s.running).toBe(true);
    expect(s.log.some((e) => e.op === 'CHARGE' && e.line === 4)).toBe(true);
    const day = soon + 6 * 3_600_000;
    r.tick(day);
    s = r.mine(p, day)!;
    expect(s.running).toBe(false);
    expect(s.log.some((e) => e.op === 'DRL')).toBe(true);
    expect(s.last!.why).toBe('end');
    expect(s.last!.regs[0]).toBe(7);
    // (the same at dusk, waiting all night: stopped from the Earth while it waits)
    const q = mayor('m2');
    let u = day;
    while (sunAt(at.x, at.y, u) > 0) u += 10 * MIN;
    r.land(q, at.x, at.y + 3, u);
    r.uplink(q, 'WHILE b < 119; LFT; INC b; END; DRL', u);
    const late = u + lightMs(u) + 3_600_000;
    r.tick(late);
    expect(r.mine(q, late)).toMatchObject({ running: true });
    expect(r.mine(q, late)!.log.some((e) => e.op === 'CHARGE')).toBe(true);
    r.stop(q, late);
    r.tick(late + 3 * lightMs(late));
    s = r.mine(q, late + 3 * lightMs(late))!;
    expect(s.running).toBe(false);
    expect(s.log.some((e) => e.op === 'DRL')).toBe(false);
  });

  it("gives its mayor a copy of its progress that stays as it was (the feed's last one sent, compared with the next)", () => {
    const { r } = rovers();
    const p = mayor();
    const at = clearRow(flat, 1);
    r.land(p, at.x, at.y, T0);
    const t = T0 + lightMs(T0) + ROVER_LANDING_MS + MIN;
    r.tick(t);
    const before = r.mine(p, t)!;
    const air = before.progress.air.length;
    r.uplink(p, 'AIR', t);
    const end = t + 2 * lightMs(t) + 30 * MIN;
    r.tick(end);
    expect(r.mine(p, end)!.progress.air.length).toBe(air + 1);
    expect(before.progress.air.length).toBe(air);
  });

  it('is lost when worn out: a wreck for everyone, and its mayor can land another', () => {
    const { r, inOrbit } = rovers();
    const p = mayor();
    const at = rockEast(flat);
    r.land(p, at.x, at.y, T0);
    let t = T0;
    for (let k = 0; k < 4; k++) {
      r.uplink(p, 'FWD', t);
      t += 3 * lightMs(t);
      r.tick(t);
    }
    expect(r.hasRover('m1')).toBe(false);
    expect(r.mine(p, t + lightMs(t))!.stage).toBe('lost');
    expect(r.map(t + lightMs(t)).wrecks.length).toBe(1);
    expect(r.map(t + lightMs(t)).rovers.length).toBe(0);
    inOrbit.add('m1');
    const next = clearRow(flat, 0, at.y + 5);
    expect(r.land(p, next.x, next.y, t)).toBeNull();
  });

  it("goes on with a lost rover's survey: its goals and what was done, landing on any clear tile", () => {
    const { r, inOrbit } = rovers();
    const p = mayor();
    const at = rockEast(flat);
    r.land(p, at.x, at.y, T0);
    let t = T0 + lightMs(T0) + ROVER_LANDING_MS + MIN;
    // (an air sample taken, then lost driving into the rock)
    r.uplink(p, 'AIR', t);
    t += 3 * lightMs(t);
    r.tick(t);
    const first = r.mine(p, t)!;
    expect(first.progress.air.length).toBe(1);
    for (let k = 0; k < 4; k++) {
      r.uplink(p, 'FWD', t);
      t += 3 * lightMs(t);
      r.tick(t);
    }
    expect(r.mine(p, t + lightMs(t))!.stage).toBe('lost');
    expect(r.mine(p, t + lightMs(t))!.reports[0].lost).toBe(true);
    inOrbit.add('m1');
    // in orbit: the survey to go on with, its goals on show
    const orbit = r.mine(p, t)!;
    expect(orbit.stage).toBe('orbit');
    expect(orbit.resume).toBe(true);
    expect(orbit.goals).toEqual(first.goals);
    expect(orbit.progress.air.length).toBe(1);
    // any clear tile, far from a base site's room, but not on a rock
    const rock = rockEast(flat, at.y + 60);
    expect(r.land(p, rock.x + 1, rock.y, t)).toBe(copy.marsRover.cant.landing.rock);
    expect(r.land(p, rock.x, rock.y, t)).toBeNull();
    const next = r.mine(p, t)!;
    expect(next.goals).toEqual(first.goals);
    expect(next.progress.air.length).toBe(1);
    expect(next.reports.length).toBe(1);
    expect(next.reports[0].lost).toBeUndefined();
    expect(next.reports[0].endAt).toBeUndefined();
    expect(r.hasRover('m1')).toBe(true);
  });

  it("keeps every city's wrecks, not just its last few", () => {
    const { r, inOrbit } = rovers();
    const p = mayor();
    let t = T0;
    for (let n = 0; n < 5; n++) {
      inOrbit.add('m1');
      const at = rockEast(flat, 2000 + 40 * n);
      expect(r.land(p, at.x, at.y, t)).toBeNull();
      for (let k = 0; k < 4; k++) {
        r.uplink(p, 'FWD', t);
        t += 3 * lightMs(t);
        r.tick(t);
      }
      expect(r.hasRover('m1')).toBe(false);
    }
    expect(r.map(t + lightMs(t)).wrecks.length).toBe(5);
  });

  it('keeps its log and tracks bounded', () => {
    const { r } = rovers();
    const p = mayor();
    const at = clearRow(flat, 1);
    r.land(p, at.x, at.y, T0);
    // back and forth for a long while, more moves than the log and tracks keep (charging when it runs low), then stop
    r.uplink(p, 'WHILE a < 200; FWD; BCK; INC a; END', T0);
    r.tick(T0 + 5 * 86_400_000);
    const end = T0 + 5 * 86_400_000 + lightMs(T0) + 1000;
    expect(r.mine(p, end)!.log.length).toBeLessThanOrEqual(40);
    const saved = JSON.parse(fs.readFileSync((r as unknown as { file: string }).file, 'utf8')) as { rovers: { log: unknown[]; tracks: unknown[] }[] };
    expect(saved.rovers[0].log.length).toBeLessThanOrEqual(LOG_MAX);
    expect(saved.rovers[0].tracks.length).toBeLessThanOrEqual(TRACKS_MAX * 3);
    expect(r.map(end).rovers[0].tracks.length).toBeLessThanOrEqual(TRACKS_MAX * 2);
  });

  it("runs If and While blocks, each logged with its line (an If's End too, for nothing), and Jump if from the text", () => {
    const { r } = rovers();
    const p = mayor();
    const at = clearRow(flat, 2);
    r.land(p, at.x, at.y, T0);
    expect(r.uplink(p, 'WHILE a < 2; INC a; IF a = 2; FWD; END; END; @A; JMPIF b > 0 @A', T0)).toBeNull();
    r.tick(T0 + 3_600_000);
    const log = r.mine(p, T0 + 3_600_000)!.log.filter((e) => e.op !== 'LAND' && e.op !== 'UP');
    expect(log.map((e) => `${e.op} ${e.line}`)).toEqual([
      'WHILE 0',
      'INC 1',
      'IF 2',
      'END 4',
      'END 5',
      'INC 1',
      'IF 2',
      'FWD 3',
      'END 4',
      'END 5',
      'JMPIF 7',
      'DONE 8',
    ]);
    // (the If's End: lit for as long as the While's, taking nothing from the battery)
    const ifEnd = log.filter((e) => e.op === 'END' && e.line === 4);
    expect(ifEnd.map((e) => e.ms)).toEqual([100, 100]);
    const k = log.indexOf(ifEnd[0]);
    expect(log[k].regs[5]).toBe(log[k - 1].regs[5]);
    expect(log[log.length - 1].why).toBe('end');
    // (no block level solved: no Jump if)
    expect(r.uplink(mayor('m2', 3), 'JMPIF a > 0 @A; @A', T0)).not.toBeNull();
  });

  it('picks up where it was after a restart', () => {
    const { r, file } = rovers();
    const p = mayor();
    const at = clearRow(flat, 4);
    r.land(p, at.x, at.y, T0);
    r.uplink(p, 'FWD; FWD; FWD; FWD', T0);
    const lt = lightMs(T0);
    r.tick(T0 + lt + 3 * MIN);
    r.flush();
    // the server is down for a while; the times kept, it catches up
    const again = rovers(flat, file).r;
    const end = T0 + 2 * lt + 20 * MIN;
    again.tick(end);
    expect(again.mine(p, end)!.last!.x).toBe(at.x + 4);
  });

  /** Rover m1 landed on a clear row; run(program) sends it and waits till it has run. */
  function airRover(n = 40) {
    const h = rovers();
    const p = mayor();
    const at = clearRow(flat, n);
    h.r.land(p, at.x, at.y, T0);
    const w = { t: T0 + lightMs(T0) + ROVER_LANDING_MS + MIN, r: h.r };
    w.r.tick(w.t);
    // (a sol after each, to charge)
    const run = (prog: string): void => {
      expect(w.r.uplink(p, prog, w.t)).toBeNull();
      w.t += lightMs(w.t) + 90 * MIN;
      w.r.tick(w.t);
      w.t += 25 * 60 * MIN;
      w.r.tick(w.t);
    };
    const fwd = (k: number): string => Array(k).fill('FWD').join('; ');
    const drive = (k: number): void => {
      for (; k > 5; k -= 5) run(fwd(5));
      run(fwd(k));
    };
    return { ...h, w, p, at, run, drive };
  }

  it('meets a goal and keeps it for its city', () => {
    const { w, p, run, drive } = airRover();
    // air: samples from three places, each 15 tiles from every one that counted; one too close is read but said so
    const airs: RoverLogEntry[] = [];
    const sample = (): void => {
      run('AIR');
      airs.push(
        w.r
          .mine(p, w.t)!
          .log.filter((e) => e.op === 'AIR')
          .at(-1)!,
      );
    };
    sample();
    drive(5);
    sample();
    expect(w.r.mine(p, w.t)!.progress.air.length).toBe(1);
    drive(10);
    sample();
    expect(w.r.mine(p, w.t)!.done.air).toBeUndefined();
    drive(15);
    sample();
    const mine = w.r.mine(p, w.t)!;
    expect(mine.done.air).toBeDefined();
    expect(new Set(airs.map((e) => e.at)).size).toBe(4);
    expect(airs.every((e) => e.air?.length === 3)).toBe(true);
    expect(airs.map((e) => !!e.close)).toEqual([false, true, false, false]);
    expect(airs[3].goals).toEqual(['air']);
    // (its report has the three that counted: the pressure on flat ground at the datum about 610 Pa)
    const rep = mine.reports[0];
    expect(rep.goals.air).toBeDefined();
    expect(rep.air.map((a) => a.at)).toEqual([airs[0].at, airs[2].at, airs[3].at]);
    for (const a of rep.air) {
      expect(a.pa).toBeGreaterThan(580);
      expect(a.pa).toBeLessThan(640);
      expect(a.c).toBeLessThan(40);
    }
  });

  it('counts a rover saved before air wanted places apart again, from its log', () => {
    const { w, p, file, run, drive } = airRover();
    run('AIR');
    drive(5);
    run('AIR');
    drive(10);
    run('AIR');
    w.r.flush();
    // (as saved before Dec 19: one by day and one at night, both in, so done)
    const f = JSON.parse(fs.readFileSync(file, 'utf8'));
    const rv = f.rovers[0],
      city = f.cities.m1,
      airs = rv.log.filter((e: { op: string }) => e.op === 'AIR');
    const doneAt = airs[2].at;
    rv.progress = { site: 0, airDay: true, airNight: true };
    rv.met = { air: doneAt };
    city.done = { air: doneAt };
    for (const e of airs) delete e.close;
    airs[2].goals = ['air'];
    const sample = (at: number) => ({ at, pa: 600, c: -60, dust: 0.5 });
    city.reports[0].goals = { air: doneAt };
    city.reports[0].air = { night: sample(airs[1].at), day: sample(airs[0].at) };
    city.reports.unshift({ ...city.reports[0], id: 'old', done: true, air: { day: sample(5), night: sample(2) } });
    fs.writeFileSync(file, JSON.stringify(f));
    const again = rovers(flat, file).r;
    const mine = again.mine(p, w.t)!;
    // two count under the new rule: not done; the one too close said so
    expect(mine.progress.air.length).toBe(2);
    expect(mine.done.air).toBeUndefined();
    again.flush();
    const logged = (JSON.parse(fs.readFileSync(file, 'utf8')).rovers[0].log as RoverLogEntry[]).filter((e) => e.op === 'AIR');
    expect(logged.map((e) => !!e.close)).toEqual([false, true, false]);
    expect(logged.some((e) => e.goals)).toBe(false);
    const [rep, old] = [mine.reports.find((q) => q.id !== 'old')!, mine.reports.find((q) => q.id === 'old')!];
    expect(rep.goals.air).toBeUndefined();
    expect(rep.air.map((a) => a.at)).toEqual([airs[0].at, airs[2].at]);
    // (another rover's report: its samples kept, a list)
    expect(old.air.map((a) => a.at)).toEqual([2, 5]);
    expect(JSON.parse(fs.readFileSync(file, 'utf8')).cities.m1.done.air).toBeUndefined();
    // a third place: done
    w.r = again;
    drive(15);
    run('AIR');
    expect(again.mine(p, w.t)!.done.air).toBeDefined();
    expect(again.mine(p, w.t)!.reports.find((q) => q.id !== 'old')!.air.length).toBe(3);
  });

  it('reports its survey, parks once every goal is done, and the city can send another', () => {
    const { r, inOrbit, file } = rovers();
    const news: { msg: string; open?: ToastOpen; at?: NewsAt }[] = [];
    r.hooks.toast = (t) => news.push(t);
    const p = mayor();
    const at = clearRow(flat, 1);
    r.land(p, at.x, at.y, T0);
    const t = T0 + lightMs(T0) + ROVER_LANDING_MS + MIN;
    r.tick(t);
    const working = r.mine(p, t)!;
    expect(working.reports.length).toBe(1);
    expect(working.reports[0]).toMatchObject({ x: at.x, y: at.y });
    expect(working.reports[0].done).toBeUndefined();
    expect(r.devDone('m1', t)).toBe(true);
    const parked = r.mine(p, t)!;
    expect(parked.stage).toBe('parked');
    expect(r.hasRover('m1')).toBe(false);
    const rep = parked.reports[0];
    expect(rep.done).toBe(true);
    expect(rep.endAt).toBe(t);
    expect(Object.keys(rep.goals).sort()).toEqual(['air', 'photo', 'shield', 'site']);
    // (flat ground: no crater nor riverbed, the heat shield instead, as far from the landing as it fell)
    const sh = working.goals.find((g) => g.kind === 'shield')!;
    expect(rep.shield!.km).toBe(Math.round(Math.hypot(sh.x - at.x, sh.y - at.y) * MARS_TILE_KM));
    expect(r.map(t).shields).toEqual([{ x: sh.x, y: sh.y, at: T0 + lightMs(T0) + SHIELD_DROP_MS + SHIELD_FALL_MS }]);
    expect(rep.site!.iceCm).toBeGreaterThan(0);
    expect(rep.photo!.at).toBe(t);
    expect(rep.air.length).toBe(AIR_SAMPLES);
    expect(rep.dayH).toBeGreaterThanOrEqual(0);
    // (its news opens the report)
    expect(news.some((n) => n.open === 'marsReport')).toBe(true);
    // (and every piece of its news goes to where it was on Mars)
    expect(news.length).toBeGreaterThan(1);
    for (const n of news) expect(n.at, n.msg).toMatchObject({ world: 'mars' });
    expect(news[0].at).toMatchObject({ x: at.x, y: at.y });
    // on the map as a rover (at work still), not a wreck
    const map = r.map(t);
    expect(map.wrecks.length).toBe(0);
    expect(map.rovers.length).toBe(1);
    expect(map.rovers[0]).toMatchObject({ x: parked.last!.x, y: parked.last!.y });
    // another rover: in orbit, the old report there to compare; it lands elsewhere, both on the map
    inOrbit.add('m1');
    expect(r.mine(p, t)!.stage).toBe('orbit');
    expect(r.mine(p, t)!.reports.length).toBe(1);
    const next = clearRow(flat, 1, at.y + 300);
    expect(r.land(p, next.x, next.y, t)).toBeNull();
    const t2 = t + lightMs(t) + ROVER_LANDING_MS + MIN;
    r.tick(t2);
    expect(r.mine(p, t2)!.stage).toBe('ground');
    expect(r.mine(p, t2)!.reports.map((q) => q.x)).toEqual([next.x, at.x]);
    expect(r.map(t2).rovers.length).toBe(2);
    // all kept after a restart
    r.flush();
    const again = rovers(flat, file).r;
    expect(again.mine(p, t2)!.reports).toEqual(r.mine(p, t2)!.reports);
    expect(again.map(t2).rovers.length).toBe(2);
  });

  it('works on once its survey is complete: takes programs and charges, its report kept as it was', () => {
    const { r } = rovers();
    const p = mayor();
    const at = clearRow(flat, 3);
    // (landed at dusk, so that it has a night to drain in and a day to charge)
    let t = T0;
    while (sunAt(at.x, at.y, t) <= 0) t += 10 * MIN;
    while (sunAt(at.x, at.y, t) > 0) t += 10 * MIN;
    r.land(p, at.x, at.y, t);
    t += lightMs(t) + ROVER_LANDING_MS + MIN;
    r.tick(t);
    expect(r.devDone('m1', t)).toBe(true);
    const done = r.mine(p, t)!;
    expect(done.stage).toBe('parked');
    // a program: it runs, a light time later
    expect(r.uplink(p, 'FWD; FWD', t)).toBeNull();
    const ran = t + lightMs(t) + 2 * SPEC.FWD.secs * 1000 + 1000;
    r.tick(ran);
    const s = r.mine(p, ran)!;
    expect(s.stage).toBe('parked');
    expect(s.last!.x).toBe(done.last!.x + 2);
    expect(s.reports).toEqual(done.reports.map((q) => ({ ...q })));
    expect(Object.keys(s.done).sort()).toEqual(Object.keys(done.done).sort());
    // drawn where it drove (once)
    const m = r.map(ran);
    expect(m.rovers.length).toBe(1);
    expect(m.rovers[0].x).toBe(done.last!.x + 2);
    // the night drains it, the next day charges it
    let noon = ran;
    while (sunAt(at.x, at.y, noon) <= 0) noon += 10 * MIN;
    r.tick(noon);
    const before = r.mine(p, noon)!.last!.regs[5];
    noon += 4 * 3_600_000;
    r.tick(noon);
    expect(r.mine(p, noon)!.last!.regs[5]).toBeGreaterThan(before);
    // Stop reaches it too
    expect(r.stop(p, noon)).toBeNull();
  });

  it('names its goals after the crater and valley they are at, and reports what it found there', () => {
    // a crater 12 tiles round 50 tiles west of the landing, and (with `channel`) a channel falling east south of it
    const R = 12;
    const heights = (channel: boolean): Heights => ({
      at: (x, y) => {
        const d = Math.hypot(x - 2000, y - 2000) / R;
        const c = d < 0.6 ? -900 : d < 1 ? -900 + 1200 * ((d - 0.6) / 0.4) : d < 1.6 ? 300 * (1 - (d - 1) / 0.6) : 0;
        return Math.round(c) + (channel && x >= 1960 && x <= 2100 && Math.abs(y - 2040) <= 1 ? -400 - 8 * (x - 1960) : 0);
      },
    });
    const run = (channel: boolean) => {
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'marsrovers-'));
      dirs.push(dir);
      const placesFile = path.join(dir, 'places.json');
      fs.writeFileSync(
        placesFile,
        JSON.stringify({
          places: [
            ['Testa', 2000, 2000, Math.round((2 * R * MARS_TILE_KM) ** 2 * 20), 'Crater'],
            ['Test Vallis', 2030, 2040, Math.round((140 * MARS_TILE_KM) ** 2 * 10), 'Vallis'],
            ['Test Mons', 2010, 2010, 1000, 'Mons'],
          ],
        }),
      );
      const r = new MarsRovers(path.join(dir, 'marsrovers.json'), heights(channel), readMarsPlaces(placesFile));
      r.hooks.flight = () => ({ arriveAt: 0, arrived: true });
      const news: string[] = [];
      r.hooks.toast = (q) => news.push(q.msg);
      const p = mayor();
      expect(r.land(p, 2050, 2010, T0)).toBeNull();
      const t = T0 + lightMs(T0) + ROVER_LANDING_MS + MIN;
      r.tick(t);
      const goals = r.mine(p, t)!.goals;
      // (its heat shield fell all the same, not a goal)
      expect(r.map(t).shields.length).toBe(1);
      expect(r.devDone('m1', t)).toBe(true);
      return { goals, rep: r.mine(p, t)!.reports[0], news };
    };
    // a riverbed and a crater both in range: the riverbed alone
    const both = run(true);
    expect(both.goals.map((g) => g.kind)).toEqual(['site', 'river', 'photo', 'air']);
    expect(both.goals.find((g) => g.kind === 'river')!.name).toBe('Test Vallis');
    expect(both.rep.river).toMatchObject({ name: 'Test Vallis' });
    expect(both.rep.river!.iceCm).toBeGreaterThan(0);
    expect(both.rep.rim).toBeUndefined();
    expect(both.rep.shield).toBeUndefined();
    // the crater alone: its rim
    const crater = run(false);
    expect(crater.goals.map((g) => g.kind)).toEqual(['site', 'rim', 'photo', 'air']);
    expect(crater.goals.find((g) => g.kind === 'rim')!.name).toBe('Testa');
    expect(crater.rep.rim).toMatchObject({ name: 'Testa' });
    expect(crater.rep.rim!.depthM).toBeGreaterThan(1000);
    expect(crater.news).toContain(copy.marsRover.news.goal(copy.marsRover.named.rim('Testa')));
  });

  it("keeps an old rover's long drive, as it was", () => {
    const { r, file } = rovers();
    const p = mayor();
    const at = clearRow(flat, 3);
    r.land(p, at.x, at.y, T0);
    const t = T0 + lightMs(T0) + ROVER_LANDING_MS + MIN;
    r.tick(t);
    r.flush();
    // (as saved before Dec 19: a flag far off in place of the heat shield, which it never had)
    const f = JSON.parse(fs.readFileSync(file, 'utf8'));
    const rv = f.rovers[0];
    rv.goals = rv.goals.map((g: MarsGoal) => (g.kind === 'shield' ? { kind: 'far', x: at.x + 2, y: at.y, w: 1, h: 1 } : g));
    delete rv.shield;
    delete f.shields;
    fs.writeFileSync(file, JSON.stringify(f));
    const again = rovers(flat, file).r;
    const mine = again.mine(p, t)!;
    expect(mine.goals.map((g) => g.kind)).toEqual(['site', 'far', 'photo', 'air']);
    expect(again.map(t).shields).toEqual([]);
    expect(again.uplink(p, 'FWD; FWD', t)).toBeNull();
    const t2 = t + lightMs(t) + MIN;
    again.tick(t2);
    expect(again.mine(p, t2)!.done.far).toBeDefined();
    expect(again.mine(p, t2)!.reports[0].goals.far).toBeDefined();
  });

  it("drops an old rover's shallow ice, not done (scrapped Dec 20), and parks it if that was all it had left", () => {
    const { r, file } = rovers();
    const p = mayor();
    const at = clearRow(flat, 3);
    r.land(p, at.x, at.y, T0);
    const t = T0 + lightMs(T0) + ROVER_LANDING_MS + MIN;
    r.tick(t);
    r.flush();
    // (as saved before Dec 20: an ice patch to drill)
    const f = JSON.parse(fs.readFileSync(file, 'utf8'));
    f.rovers[0].goals.splice(1, 0, { kind: 'ice', x: at.x + 3, y: at.y, w: 3, h: 3 });
    fs.writeFileSync(file, JSON.stringify(f));
    expect(
      rovers(flat, file)
        .r.mine(p, t)!
        .goals.map((g) => g.kind),
    ).toEqual(['site', 'shield', 'photo', 'air']);
    // (every other goal done: parked as it loads)
    f.rovers[0].met = Object.fromEntries(['site', 'shield', 'photo', 'air'].map((k) => [k, t]));
    fs.writeFileSync(file, JSON.stringify(f));
    const { r: again, inOrbit } = rovers(flat, file);
    inOrbit.clear();
    expect(again.mine(p, t)!.stage).toBe('parked');
    expect(again.hasRover(p.id)).toBe(false);
  });

  it('keeps reports and parked rovers bounded', () => {
    const { r, inOrbit } = rovers();
    const p = mayor();
    let t = T0;
    for (let k = 0; k < 14; k++) {
      inOrbit.add('m1');
      const at = clearRow(flat, 1, 1000 + 40 * k);
      expect(r.land(p, at.x, at.y, t)).toBeNull();
      t += lightMs(t) + ROVER_LANDING_MS + MIN;
      r.tick(t);
      expect(r.devDone('m1', t)).toBe(true);
    }
    expect(r.mine(p, t)!.reports.length).toBe(10);
    expect(r.map(t).rovers.length).toBeLessThanOrEqual(3);
    expect(r.map(t).shields.length).toBe(SHIELDS_A_CITY);
  });

  it("lists every city's newest rover, its goals and base sites for the Mars stats: the most goals first, then sites, then by name", () => {
    const { r, inOrbit } = rovers();
    // m3 on its way (not there yet), big in orbit, m1 and m2 to land, m4 to be lost; 'gone' has no city any more
    const flying = new Set(['m3', 'gone']);
    r.hooks.flight = (id) => (inOrbit.has(id) ? { arriveAt: 0, arrived: true } : flying.has(id) ? { arriveAt: T0 + 3_600_000, arrived: false } : null);
    inOrbit.add('m4');
    const names: Record<string, string> = { m1: 'Ashby', m2: 'Cove', m3: 'Bree', m4: 'Dale', big: 'Avon' };
    const who = (id: string) => (names[id] ? { cityName: names[id], mayor: `Mayor ${id}`, color: '#00ff00' } : null);
    const stats = (t: number) => r.stats(who, [...inOrbit, ...flying], t);
    // landing (Land here sent, not down yet), then at work, then its survey complete
    const a = clearRow(flat, 1, 1500);
    r.land(mayor('m1'), a.x, a.y, T0);
    const b = clearRow(flat, 1, 1800);
    r.land(mayor('m2'), b.x, b.y, T0);
    expect(stats(T0).find((c) => c.ownerId === 'm1')).toMatchObject({ rover: 'landing', goals: 0, sites: 0 });
    let t = T0 + lightMs(T0) + ROVER_LANDING_MS + MIN;
    r.tick(t);
    expect(stats(t).find((c) => c.ownerId === 'm1')!.rover).toBe('working');
    expect(r.devDone('m1', t)).toBe(true);
    // lost driving into rocks
    const c = rockEast(flat, 2200);
    r.land(mayor('m4'), c.x, c.y, t);
    for (let k = 0; k < 4; k++) {
      r.uplink(mayor('m4'), 'FWD', t);
      t += 3 * lightMs(t);
      r.tick(t);
    }
    const list = stats(t);
    expect(list.map((q) => [q.ownerId, q.rover])).toEqual([
      ['m1', 'parked'],
      ['big', 'orbit'],
      ['m3', 'flying'],
      ['m2', 'working'],
      ['m4', 'lost'],
    ]);
    expect(list[0]).toEqual({ ownerId: 'm1', cityName: 'Ashby', mayor: 'Mayor m1', color: '#00ff00', rover: 'parked', goals: 4, sites: 1 });
    expect(list[0].goals).toBe(r.doneOf('m1', t).length);
    expect(list.slice(1).every((q) => q.goals === 0 && q.sites === 0)).toBe(true);
    // the next one in orbit after the survey: in orbit, its city's goals and sites kept; more sites first among equals
    inOrbit.add('m1');
    expect(stats(t)[0]).toMatchObject({ ownerId: 'm1', rover: 'orbit', goals: 4, sites: 1 });
    expect(r.devDone('m2', t)).toBe(true);
    expect(
      stats(t)
        .slice(0, 2)
        .map((q) => q.ownerId),
    ).toEqual(['m1', 'm2']);
    // a city that ends drops out
    r.cityEnded('m2', t);
    expect(stats(t).some((q) => q.ownerId === 'm2')).toBe(false);
  });

  it('can be run ahead for tests', () => {
    const { r } = rovers();
    const p = mayor();
    const at = clearRow(flat, 2);
    r.land(p, at.x, at.y, T0);
    r.uplink(p, 'FWD; FWD', T0);
    expect(r.devSkip('m1', 3_600_000, T0)).toBe(true);
    expect(r.mine(p, T0)!.last!.x).toBe(at.x + 2);
  });
});
