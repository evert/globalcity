// Satellites on their own (launches.ts), with loaded dice: one gets there and works; one whose rocket falls short is
// lost at its time; debris strikes in Earth orbit (not round the Moon), a solar storm puts all of them at risk (the
// geostationary ring most), the days of debris a stopped server missed aren't all rolled at once, and a city's go
// with it. Saved and loaded again.
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MISSIONS, STORM_EVERY_DAYS } from '@globalcity/shared';
import { Satellites } from '../src/launches.ts';
import type { Players, PlayerRecord } from '../src/players.ts';

const DAY = 86_400_000,
  MIN = 60_000;
const T0 = Date.UTC(2026, 11, 10);

function setup(): { sats: Satellites; toasts: string[]; dice: { v: number }; file: string; players: Players; p: PlayerRecord } {
  const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'sats-')), 'satellites.json');
  const p = { id: 'p1', name: 'Mayor', cityName: 'Testville', color: '#ff0000' } as PlayerRecord;
  const players = { players: new Map([[p.id, p]]) } as unknown as Players;
  const dice = { v: 0.999 };
  const sats = new Satellites(file, players, () => dice.v);
  const toasts: string[] = [];
  sats.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => toasts.push(t.msg) };
  return { sats, toasts, dice, file, players, p };
}

describe('satellites', () => {
  it('get there and work from then on', () => {
    const { sats, toasts, p } = setup();
    sats.launch(p, 'weather', null, T0);
    expect(sats.flying(p.id)).toBe(true);
    sats.tick(T0 + MISSIONS.weather.flightMs - 1);
    expect(sats.working(p.id, 'weather')).toBe(false);
    sats.tick(T0 + MISSIONS.weather.flightMs);
    expect(sats.working(p.id, 'weather')).toBe(true);
    expect(sats.flying(p.id)).toBe(false);
    expect(toasts.some((t) => /weather satellite is in place/.test(t))).toBe(true);
    expect(sats.list()).toMatchObject([{ kind: 'weather', ownerId: p.id, cityName: 'Testville', working: true }]);
  });

  it('are lost where their rocket falls short', () => {
    const { sats, toasts, p } = setup();
    sats.launch(p, 'comms', 'climb', T0);
    sats.tick(T0 + 7 * MIN);
    expect(sats.has(p.id, 'comms')).toBe(true);
    sats.tick(T0 + 8 * MIN);
    expect(sats.has(p.id, 'comms')).toBe(false);
    expect(toasts.some((t) => /fell back on its climb/.test(t))).toBe(true);
  });

  it('meet debris in Earth orbit, a day at a time, but not round the Moon', () => {
    const { sats, toasts, dice, p } = setup();
    sats.launch(p, 'weather', null, T0);
    sats.launch(p, 'orbiter', null, T0);
    const there = T0 + MISSIONS.orbiter.flightMs;
    sats.tick(there);
    expect(sats.working(p.id, 'weather') && sats.working(p.id, 'orbiter')).toBe(true);
    dice.v = 0; // every roll comes up
    sats.tick(there + DAY - 1);
    expect(sats.working(p.id, 'weather'), 'not a day yet').toBe(true);
    sats.tick(there + DAY);
    expect(sats.has(p.id, 'weather')).toBe(false);
    expect(sats.working(p.id, 'orbiter'), 'no debris round the Moon').toBe(true);
    expect(toasts.some((t) => /Debris destroyed your weather satellite/.test(t))).toBe(true);
  });

  it('are put at risk all at once by a solar storm, the geostationary ring most', () => {
    const { sats, toasts, dice, p } = setup();
    sats.launch(p, 'weather', null, T0);
    sats.launch(p, 'comms', null, T0);
    const there = T0 + MISSIONS.comms.flightMs;
    sats.tick(there);
    // the storm after the first tick: -ln(1 - 0.999) x 91 days = 629 days on
    const storm = there + Math.round(-Math.log(1 - 0.999) * STORM_EVERY_DAYS * DAY);
    sats.tick(storm - 1);
    expect(sats.working(p.id, 'weather') && sats.working(p.id, 'comms')).toBe(true);
    dice.v = 0.15; // under the ring's 1 in 5, over the rest's 1 in 10 (and over debris's 1 in 1,000)
    sats.tick(storm);
    expect(sats.working(p.id, 'weather')).toBe(true);
    expect(sats.has(p.id, 'comms')).toBe(false);
    expect(toasts.some((t) => /solar storm sweeps past/.test(t))).toBe(true);
    expect(toasts.some((t) => /solar storm destroyed your communications satellite/.test(t))).toBe(true);
  });

  it('don’t roll a stopped server’s missed days all at once', () => {
    const { sats, dice, p } = setup();
    sats.launch(p, 'weather', null, T0);
    sats.tick(T0 + MISSIONS.weather.flightMs);
    dice.v = 0.0005; // a hit on any debris roll, but no storm comes for a while (its time drawn before this)
    sats.tick(T0 + MISSIONS.weather.flightMs + 40 * DAY);
    expect(sats.working(p.id, 'weather'), '40 days down: let go').toBe(true);
  });

  it('go with their city, and are saved', () => {
    const { sats, file, players, p } = setup();
    sats.launch(p, 'weather', null, T0);
    sats.tick(T0 + MISSIONS.weather.flightMs);
    const again = new Satellites(file, players);
    expect(again.working(p.id, 'weather')).toBe(true);
    again.cityEnded(p);
    expect(again.list()).toEqual([]);
    expect(new Satellites(file, players).list()).toEqual([]);
  });
});
