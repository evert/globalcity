import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterEach, describe, expect, it } from 'vitest';
import { AHEAD, ROVER_CAP, copy, ROVER_LANDING_MS, SPEC, WEAR, groundAt, landable, lightMs, sunAt, type Heights } from '@globalcity/shared';
import { LANDING_LEAD_MS, LOG_MAX, MarsRovers, TRACKS_MAX } from '../src/marsrovers.ts';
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
  const inOrbit = new Set<string>(['m1', 'm2']);
  r.hooks.flight = (id) => (inOrbit.has(id) ? { arriveAt: 0, arrived: true } : null);
  r.hooks.landed = (id) => inOrbit.delete(id);
  return { r, file, inOrbit };
}
/** A landable tile with `n` clear tiles east of it, on y. */
function clearRow(h: Heights, n: number, y = 2000): { x: number; y: number } {
  for (let x = 100; x < 8000; x++) {
    let ok = landable(h, x, y);
    for (let k = 1; ok && k <= n; k++) ok = groundAt(h, x + k, y) === AHEAD.clear;
    if (ok) return { x, y };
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
    expect(w.land(mayor('m2'), 3000, 2000, T0)).toBe(copy.marsRover.cant.notThere);
    expect(w.land(mayor('m2'), 3100, 2000, T0)).toBeNull();
    // Land here reaches it a light time later, and it comes down then, seen on the Earth as it happens
    const arrives = T0 + lightMs(T0),
      down = arrives + ROVER_LANDING_MS;
    expect(r.mine(p, T0)!.last).toBeNull();
    expect(r.mine(p, T0)!.landing).toEqual({ at: T0, arrives, down, x: at.x, y: at.y });
    expect(r.mine(p, down)!.landing).toBeNull();
    expect(r.mine(p, down - 1)!.last).toBeNull();
    expect(r.mine(p, down)!.last?.op).toBe('LAND');
    expect(r.mine(p, T0)!.goals.length).toBe(5);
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
    const p = mayor('m2');
    r.land(p, at.x + 10, at.y, T0);
    expect(r.uplink(p, Array(25).fill('LFT').join(';'), T0)).not.toBeNull();
    expect(r.uplink(p, '@A; ' + Array(24).fill('LFT').join(';'), T0)).toBeNull();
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
    // empty the battery: 200 / 10 a WAIT... no: turn it round on the spot (3 a turn)
    r.uplink(p, '@A; LFT; JMP @A', t);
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

  it('keeps its log and tracks bounded', () => {
    const { r } = rovers();
    const p = mayor();
    const at = clearRow(flat, 1);
    r.land(p, at.x, at.y, T0);
    // back and forth for a long while, waiting for power
    r.uplink(p, '@A; JMPIF P > 30 @B; WAIT; JMP @A; @B; FWD; BCK; JMP @A', T0);
    r.tick(T0 + 5 * 86_400_000);
    const end = T0 + 5 * 86_400_000 + lightMs(T0) + 1000;
    expect(r.mine(p, end)!.log.length).toBeLessThanOrEqual(40);
    const saved = JSON.parse(fs.readFileSync((r as unknown as { file: string }).file, 'utf8')) as { rovers: { log: unknown[]; tracks: unknown[] }[] };
    expect(saved.rovers[0].log.length).toBeLessThanOrEqual(LOG_MAX);
    expect(saved.rovers[0].tracks.length).toBeLessThanOrEqual(TRACKS_MAX * 3);
    expect(r.map(end).rovers[0].tracks.length).toBeLessThanOrEqual(TRACKS_MAX * 2);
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

  it('meets a goal and keeps it for its city', () => {
    const { r } = rovers();
    const p = mayor();
    const at = clearRow(flat, 1);
    r.land(p, at.x, at.y, T0);
    // two air samples: now (by day or night), and twelve hours on
    r.uplink(p, 'AIR', T0);
    let t = T0 + 3 * lightMs(T0);
    r.tick(t);
    const day = sunAt(at.x, at.y, T0 + lightMs(T0)) > 0;
    while (sunAt(at.x, at.y, t + lightMs(t)) > 0 === day) t += 30 * MIN;
    r.uplink(p, 'AIR', t);
    t += 3 * lightMs(t);
    r.tick(t);
    expect(r.mine(p, t)!.done.air).toBeDefined();
    // (its report has both samples: the pressure on flat ground at the datum about 610 Pa)
    const rep = r.mine(p, t)!.reports[0];
    expect(rep.goals.air).toBeDefined();
    for (const a of [rep.air.day!, rep.air.night!]) {
      expect(a.pa).toBeGreaterThan(580);
      expect(a.pa).toBeLessThan(640);
      expect(a.c).toBeLessThan(40);
    }
    expect(rep.air.day!.c).toBeGreaterThan(rep.air.night!.c - 20);
    expect(r.mine(p, t)!.log.filter((e) => e.op === 'AIR').every((e) => e.air?.length === 3)).toBe(true);
  });

  it('reports its survey, parks once every goal is done, and the city can send another', () => {
    const { r, inOrbit, file } = rovers();
    const news: { msg: string; open?: string }[] = [];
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
    expect(Object.keys(rep.goals).sort()).toEqual(['air', 'far', 'ice', 'photo', 'site']);
    expect(rep.ice!.cm).toBeGreaterThan(0);
    expect(rep.site!.iceCm).toBeGreaterThan(0);
    expect(rep.photo!.at).toBe(t);
    expect(rep.air.day && rep.air.night).toBeTruthy();
    expect(rep.dayH).toBeGreaterThanOrEqual(0);
    // (its news opens the report)
    expect(news.some((n) => n.open === 'marsReport')).toBe(true);
    // parked on the map as a rover, not a wreck
    const map = r.map(t);
    expect(map.wrecks.length).toBe(0);
    expect(map.rovers.length).toBe(1);
    expect(map.rovers[0].parked).toBe(t);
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
