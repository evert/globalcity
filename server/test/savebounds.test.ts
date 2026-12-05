// What keeps the save from growing as the server runs for months (players.ts, persist.ts): mayors away too long with
// nothing to keep are forgotten, new mayors are rate limited, the yearly world histories are bounded, and state.json is
// written when mayors change something, the simulation's progress alone at a bounded pace.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll, afterAll } from 'vitest';
import { configureWorld } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Places } from '../src/places.ts';
import { Players, PRUNE_VISITOR_DAYS, PRUNE_MAYOR_DAYS, HISTORY_MAX_POINTS, compactHistory } from '../src/players.ts';
import { Persist, STATE_PROGRESS_MS } from '../src/persist.ts';
import { config, updateConfig, resetConfig } from '../src/config.ts';

const DAY = 86_400_000;

describe('save bounds', () => {
  let world: World;
  beforeAll(() => {
    configureWorld(512, 256);
    world = new World();
    updateConfig({ abandonDayMs: DAY });
  });
  afterAll(resetConfig);

  it('forgets mayors away too long with nothing to keep', () => {
    const players = new Players(world, new Places());
    const now = Date.now();
    const away = (days: number) => now - days * DAY - 1000;
    const mk = (days: number, f: (p: ReturnType<Players['create']>) => void = () => {}) => {
      const p = players.create();
      p.lastSeen = away(days);
      f(p);
      return p.id;
    };
    const fresh = mk(0); // a visitor seen just now
    const visitor = mk(PRUNE_VISITOR_DAYS); // looked, never founded a city, left
    const oldCity = mk(PRUNE_VISITOR_DAYS, (p) => (p.cityName = 'Gone')); // had a city: kept longer...
    const longGone = mk(PRUNE_MAYOR_DAYS, (p) => (p.cityName = 'Long gone')); // ...but not for ever
    const leftCity = mk(PRUNE_VISITOR_DAYS, (p) => (p.leftPlots = { keys: ['1,1'], until: now }));
    const withPlots = mk(PRUNE_MAYOR_DAYS * 10, (p) => p.chunks.push('3,3'));
    const scientist = mk(PRUNE_MAYOR_DAYS * 10, (p) => (p.science = 5));
    const named = mk(PRUNE_MAYOR_DAYS * 10, (p) => (p.namesLocked = true));
    const founder = mk(PRUNE_MAYOR_DAYS * 10);
    const monument = mk(PRUNE_MAYOR_DAYS * 10, (p) => {
      p.chunks.push('5,5');
      p.monument = { at: now, population: 9000, founderId: founder };
    });
    players.dirty = false;
    expect(players.prune(now)).toBe(2);
    expect(players.dirty, 'saved soon').toBe(true);
    const left = new Set(players.players.keys());
    for (const id of [visitor, longGone]) expect(left.has(id)).toBe(false);
    for (const id of [fresh, oldCity, leftCity, withPlots, scientist, named, founder, monument]) expect(left.has(id)).toBe(true);
    expect(left.size).toBe(8);
    expect(players.prune(now), 'nothing more').toBe(0);
  });

  it('limits new mayors per address and in all', () => {
    updateConfig({ newMayorLimit: true });
    const players = new Players(world, new Places());
    const t0 = Date.now();
    let n = 0;
    while (players.allowNew('1.2.3.4', t0)) n++;
    expect(n, 'a few at once from one address').toBe(5);
    expect(players.allowNew('5.6.7.8', t0), 'another address has its own').toBe(true);
    expect(players.allowNew('1.2.3.4', t0 + 125_000), 'then one every two minutes').toBe(true);
    expect(players.allowNew('1.2.3.4', t0 + 126_000)).toBe(false);
    // from everywhere: a flood from many addresses runs dry
    let all = 0;
    for (let i = 0; i < 500; i++) if (players.allowNew(`10.0.${i >> 8}.${i & 255}`, t0 + 126_000)) all++;
    expect(all).toBeLessThan(60);
    expect(players.allowNew('9.9.9.9', t0 + 126_000)).toBe(false);
    updateConfig({ newMayorLimit: false });
    expect(players.allowNew('9.9.9.9', t0 + 126_000), 'off: no limit').toBe(true);
  });

  it('keeps the yearly world histories bounded, recent years exact', () => {
    const pts: [number, number][] = Array.from({ length: 10_000 }, (_, i) => [1900 + i, i * 10]);
    const c = compactHistory(pts);
    expect(c.length).toBeLessThanOrEqual(HISTORY_MAX_POINTS);
    expect(c.length).toBeGreaterThan(HISTORY_MAX_POINTS / 2);
    expect(c.at(-1), 'the last year as it was').toEqual(pts.at(-1));
    expect(c.slice(-500), 'recent years exact').toEqual(pts.slice(-500));
    for (let i = 1; i < c.length; i++) expect(c[i][0]).toBeGreaterThan(c[i - 1][0]);
    // averages: the line keeps its shape
    for (const [t, v] of c) expect(Math.abs(v - (t - 1900) * 10)).toBeLessThanOrEqual(5);
    // recording past the cap keeps it there
    const players = new Players(world, new Places());
    players.popHistory = pts.slice(0, HISTORY_MAX_POINTS);
    players.recordPopulation();
    expect(players.popHistory.length).toBeLessThanOrEqual(HISTORY_MAX_POINTS);
    // a save with a long history loads bounded
    const p2 = new Players(world, new Places());
    p2.load({ ...players.serialize(), popHistory: pts, climateHistory: pts.map(([t, v]) => [t, v / 1e4]) });
    expect(p2.popHistory.length).toBeLessThanOrEqual(HISTORY_MAX_POINTS);
    expect(p2.climateHistory.length).toBeLessThanOrEqual(HISTORY_MAX_POINTS);
  });

  it('writes state.json for what mayors do at once, the simulation’s progress at a bounded pace', () => {
    expect(config.abandonDayMs).toBe(DAY);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-savebounds-'));
    fs.writeFileSync(path.join(dir, 'world.txt'), '512x256\n');
    const players = new Players(world, new Places());
    const persist = new Persist(world, players, dir, '512x256');
    const file = path.join(dir, 'state.json');
    const saved = () => JSON.parse(fs.readFileSync(file, 'utf8')).time.step as number;
    let t = 1_000_000;
    players.time.step = 1;
    players.dirty = true;
    expect(persist.flush(true, t).state).toBe(true);
    // the simulation ticks: not written again until STATE_PROGRESS_MS has passed
    players.time.step = 2;
    players.progress = true;
    expect(persist.flush(true, (t += 10_000)).state).toBe(false);
    expect(saved()).toBe(1);
    expect(persist.flush(true, (t += STATE_PROGRESS_MS)).state).toBe(true);
    expect(saved()).toBe(2);
    // a mayor's change goes out on the next periodic save
    players.time.step = 3;
    players.dirty = true;
    expect(persist.flush(true, (t += 10_000)).state).toBe(true);
    expect(saved()).toBe(3);
    // nothing changed: nothing written
    expect(persist.flush(true, (t += STATE_PROGRESS_MS)).state).toBe(false);
    // shutdown (not lazy) writes the progress whenever
    players.time.step = 4;
    players.progress = true;
    expect(persist.flush(false, (t += 1)).state).toBe(true);
    expect(saved()).toBe(4);
    fs.rmSync(dir, { recursive: true });
  });
});
