// The missions but the Moon base landers (launches.ts), on their own with loaded dice: the chain each city flies
// (probe, then the satellites and crewed orbit, then its Moon base), several at once (one of each kind), launches
// that fail on the climb (crew safe, money gone, the mission still to do) and fail less once the city has flown,
// satellites that stay and meet debris and solar storms, a city's missions going with it, and saving (a save from
// before the Moon landing was dropped among them).
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import {
  discoveryOf,
  ROVER_LANDING_MS,
  BURST_MS,
  FAIL_AFTER_MS,
  FAIL_CHANCES,
  FAIL_LEAST_MS,
  FLOAT_MS,
  MISSIONS,
  MISSION_KINDS,
  LAUNCH_KINDS,
  flightMsAt,
  TECHS,
  failChance,
  flightStage,
  techById,
  deepSpaceOpen,
  GEO_SLOT_SEP,
  copy,
  scienceNews,
  missionLower,
  STORM_LOSS_WATCHED,
  STORM_MS,
  type FlareInfo,
  toolHidden,
  ROVER_LAUNCH_MILESTONE,
  YARD_AFTER_LAUNCH_MS,
  type LaunchKind,
  CARGO_LANDING_MS,
  MARS_BASE,
  ROCKET_STEEL_T,
  manifestTonnes,
  MARSBASE_MILESTONE,
  MOONBASE_MILESTONE,
  PAD_COUNTDOWN_MS,
  groundLegAt,
  orbitAt,
  orbitPlan,
  GOODS,
  launchFuelKg,
  tripOf,
} from '@globalcity/shared';

/** The splashdown news of a crewed orbit that opens the landers (no science, so it reads to its end). */
const LANDERS_OPEN = copy.launchEvents.ended.splashdownYourAstronautsHome(` ${copy.launchEvents.afterCrewed.youCanNowLaunchLanders}`, '');
import { Splashdowns } from '../src/splash.ts';
import { Launches } from '../src/launches.ts';
import { config } from '../src/config.ts';
import { settings } from '../src/settings.ts';
import { unlockedOf, type Players, type PlayerRecord } from '../src/players.ts';
import type { VenusMissions } from '../src/venusmissions.ts';

const DAY = 86_400_000;
const T0 = Date.UTC(2026, 11, 13);

settings.venusLanders = true; // (off by default)

function setup(file?: string) {
  file ??= path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'launches-')), 'launches.json');
  const p = {
    id: 'p1',
    name: 'Mayor',
    cityName: 'Testville',
    color: '#ff0000',
    funds: 50_000_000,
    stats: { funds: 50_000_000 },
    chunks: [],
  } as unknown as PlayerRecord;
  // (the world's research: all of it, unless a test says otherwise)
  const players = { players: new Map([[p.id, p]]), dirty: false, science: TECHS.at(-1)!.cost } as unknown as Players;
  const dice = { v: 0.999 };
  const l = new Launches(file, players, () => dice.v);
  // (as the server ticks: the flights' steps, then the hazards)
  const hazards = l.tick.bind(l);
  l.tick = (now) => {
    l.store.tick(now!);
    hazards(now);
  };
  const toasts: string[] = [];
  const science: { id: string; n: number }[] = [];
  const found: string[] = [];
  l.hooks = {
    changed: () => {},
    changedFor: () => {},
    toast: (t) => void toasts.push(t.msg),
    science: (id, n) => void science.push({ id, n }),
    // (the city discovers a world, the first time: as net.ts's discoverByMission)
    discover: (id, world) => !found.includes(`${id}:${world}`) && !!found.push(`${id}:${world}`),
  };
  const site = { why: null as string | null, cantFly: () => site.why, now: () => T0 };
  l.site = site;
  return { l, toasts, dice, file, p, site, players, science, found };
}
const pace = (ms: number): number => Math.round(ms / config.missionSpeed);
/** when one that fails does, on its climb */
const failsAfter = (): number => Math.max(pace(FAIL_AFTER_MS), FAIL_LEAST_MS);
/** fly mission k from `at` to its end (or into place), ticking at each step; returns when it's over */
function fly(l: Launches, p: PlayerRecord, k: LaunchKind, at: number): number {
  expect(l.launch(p, k, at)).toBeNull();
  const f = l.list().find((x) => x.kind === k && x.launchAt === at)!; // (not a probe flown before, at work)
  for (const t of [f.arriveAt, f.leaveAt, f.endAt]) if (t !== null) l.tick(t);
  return f.endAt ?? f.arriveAt;
}

describe('launches', () => {
  it('take steel, and don’t go without', () => {
    const { l, p } = setup();
    config.launchSteel = 50;
    try {
      p.goods = { steel: 49 };
      expect(l.cantLaunch(p, 'probe')).toBe(copy.market.launchNeedsSteel('50 t'));
      expect(l.launch(p, 'probe', T0)).not.toBeNull();
      expect([p.goods.steel, p.funds]).toEqual([49, 50_000_000]);
      p.goods = { steel: 70 };
      expect(l.launch(p, 'probe', T0)).toBeNull();
      expect(p.goods.steel).toBe(20);
    } finally {
      config.launchSteel = 0;
    }
  });
  it('take steel by their rocket’s size', () => {
    const { l, p } = setup();
    config.launchSteel = null;
    try {
      p.goods = { steel: ROCKET_STEEL_T.small - 1 };
      expect(l.cantLaunch(p, 'probe')).toBe(copy.market.launchNeedsSteel(`${ROCKET_STEEL_T.small} t`));
      p.goods = { steel: 100 };
      expect(l.launch(p, 'probe', T0)).toBeNull();
      expect(p.goods.steel).toBe(100 - ROCKET_STEEL_T.small);
    } finally {
      config.launchSteel = 0;
    }
  });
  it('burn hydrogen to get up and for what they carry, and a refused launch takes nothing', () => {
    const { l, p } = setup();
    config.launchFuel = true;
    try {
      // (Earth orbit: only what gets the rocket up)
      p.goods = { hydrogen: 490 };
      expect(l.launch(p, 'probe', T0)).toBe(copy.market.launchNeedsHydrogen(GOODS.hydrogen.fmt(500)));
      p.goods = { hydrogen: 600 };
      fly(l, p, 'probe', T0);
      expect(p.goods.hydrogen).toBe(100);
      p.discovered = [discoveryOf('mars')!.id];
      const need = launchFuelKg('mars');
      p.goods = { hydrogen: need - 10, steel: 5 };
      const funds = p.funds;
      expect(l.launch(p, 'mars', T0 + DAY)).toBe(copy.market.launchNeedsHydrogen(GOODS.hydrogen.fmt(need)));
      expect([p.goods, p.funds]).toEqual([{ hydrogen: need - 10, steel: 5 }, funds]);
      p.goods = { hydrogen: need + 50 };
      expect(l.launch(p, 'mars', T0 + DAY)).toBeNull();
      expect(p.goods.hydrogen).toBe(50);
    } finally {
      config.launchFuel = false;
    }
  });
  it('places communications satellites from nearby cities apart in the ring, and old ones too', () => {
    const { l, p, players, site } = setup();
    const q = { ...p, id: 'p2', cityName: 'Nextdoor' } as unknown as PlayerRecord;
    (players.players as Map<string, PlayerRecord>).set(q.id, q);
    // two spaceports a few tiles apart, on an Earth 3,600 tiles round (a tenth of a degree a tile)
    const pads: Record<string, { x: number; y: number }> = { p1: { x: 1800, y: 900 }, p2: { x: 1810, y: 905 } };
    Object.assign(site, { padOf: (o: PlayerRecord) => pads[o.id], earthWidth: () => 3600 });
    for (const o of [p, q]) fly(l, o, 'probe', T0);
    expect(l.launch(p, 'comms', T0 + DAY)).toBeNull();
    expect(l.launch(q, 'comms', T0 + DAY)).toBeNull();
    const [a, b] = ['p1', 'p2'].map((id) => l.list().find((f) => f.kind === 'comms' && f.ownerId === id)!.slot!);
    expect(a, 'over its city').toBeCloseTo(0.05, 5);
    expect(Math.abs(a - b), 'the other stepped aside').toBeGreaterThanOrEqual(GEO_SLOT_SEP);
  });

  it('fly the chain: a probe first, then crewed orbit, which opens the Moon base', () => {
    const { l, toasts, p, science, file } = setup();
    expect(l.cantLaunch(p, 'crewed')).toMatch(/First fly the probe/);
    expect(l.cantLaunch(p, 'weather')).toMatch(/First fly the probe/);
    const funds = p.funds;
    expect(l.launch(p, 'probe', T0)).toBeNull();
    expect(p.funds).toBe(funds - MISSIONS.probe.price);
    expect(l.cantLaunch(p, 'probe'), 'one of each kind at a time').toMatch(/Your city's probe is under way/);
    const f = l.list()[0];
    expect(flightStage(f, T0)).toBe('up');
    l.tick(f.arriveAt);
    expect(l.hasDone(p.id, 'probe')).toBe(true);
    expect(toasts.join()).toMatch(/probe is in orbit and beeping/);
    expect(flightStage(l.list()[0], f.arriveAt)).toBe('there');
    expect(l.cantLaunch(p, 'crewed'), 'beeping in orbit: no flight under way').toBeNull();
    l.tick(f.leaveAt!);
    expect(l.list(), 'burned up').toHaveLength(0);
    expect(l.cantLaunch(p, 'probe')).toMatch(/done this one/);
    for (const k of ['crewed', 'weather', 'comms'] as const) expect(l.cantLaunch(p, k)).toBeNull();
    // two at once: they don't depend on each other; what depends on one still waits for it
    expect(l.launch(p, 'weather', f.leaveAt!)).toBeNull();
    expect(l.cantLaunch(p, 'crewed'), 'the weather satellite climbing: no matter').toBeNull();

    expect(l.launch(p, 'crewed', f.leaveAt!)).toBeNull();
    expect(l.cantLaunch(p, 'crewed'), 'but one of each kind').toMatch(/Your city's crewed orbit is under way/);
    expect(l.hasDone(p.id, 'crewed'), 'the Moon base waits for the crew to be home').toBe(false);
    const c = l.list().find((x) => x.kind === 'crewed')!;
    l.tick(c.arriveAt);
    l.tick(c.leaveAt!);
    l.tick(c.endAt!);
    expect(toasts.join()).toContain(LANDERS_OPEN);
    expect(l.hasDone(p.id, 'crewed')).toBe(true);
    expect(MISSIONS.lander.needs).toBe('crewed');

    // crewed orbit flies again, for 20% less science each time; what it opened is said only the first time
    expect(l.cantLaunch(p, 'crewed'), 'again').toBeNull();
    const before = science.length;
    const n = toasts.length;
    const t = fly(l, p, 'crewed', c.endAt!);
    expect(science.slice(before)).toEqual([{ id: p.id, n: 120_000 }]);
    expect(toasts.slice(n).join()).toMatch(/Splashdown! Your astronauts are home\. \+120,000 science/);
    // (counted across a restart; a save from before the count has it as flown once; a new city starts over)
    const again = setup(file);
    expect(again.l.nextScience(p.id, 'crewed')).toBe(96_000);
    fly(again.l, again.p, 'crewed', t);
    expect(again.science).toEqual([{ id: p.id, n: 96_000 }]);
    const { flown: _, ...old } = JSON.parse(fs.readFileSync(file, 'utf8'));
    fs.writeFileSync(file, JSON.stringify(old));
    expect(setup(file).l.nextScience(p.id, 'crewed')).toBe(120_000);
    again.l.cityEnded(again.p);
    expect(again.l.nextScience(p.id, 'crewed')).toBe(150_000);
    expect(toasts.slice(n).join()).not.toMatch(/launch landers/);

    // a lander's first touchdown is the city's first Moon landing: once (moonbases.ts adds its science)
    expect(l.landed(p.id)).toBe(true);
    expect(l.landed(p.id)).toBe(false);
    expect(l.hasDone(p.id, 'lander')).toBe(true);
  });

  it('says landers can fly after crewed orbit (no research of their own since Dec 15)', () => {
    const { l, p, toasts, players } = setup();
    players.science = techById('spaceflight')!.cost;
    l.devDone(p, ['probe']);
    fly(l, p, 'crewed', T0);
    expect(toasts.join()).toContain(LANDERS_OPEN);
  });

  it('shares the spaceport’s checks, and wants the money', () => {
    const { l, p, site } = setup();
    site.why = 'Your spaceport needs power';
    expect(l.cantLaunch(p, 'probe')).toBe('Your spaceport needs power');
    site.why = null;
    p.funds = 1000;
    expect(l.launch(p, 'probe', T0)).toMatch(/costs \$240,000/);
    expect(l.list()).toHaveLength(0);
  });

  it('fails now and then on the climb: paid for, crew safe, still to do; less often with each launch, failed or not', () => {
    const { l, toasts, dice, p, file } = setup();
    expect(l.failChance(p.id)).toBe(FAIL_CHANCES[0]);
    dice.v = FAIL_CHANCES[0] - 0.01; // (fails at the first chance, not once the city has flown)
    const funds = p.funds;
    expect(l.launch(p, 'probe', T0)).toBeNull();
    l.tick(T0 + failsAfter() - 1);
    expect(l.list()).toHaveLength(1);
    expect(l.failChance(p.id), 'not before it is seen').toBe(FAIL_CHANCES[0]);
    expect(l.store.bursts(T0 + failsAfter() - 1)).toEqual([]);
    const at = T0 + failsAfter();
    l.tick(at);
    expect(l.list()).toHaveLength(0);
    expect(l.failChance(p.id), 'the failure counts').toBe(0.08);
    // (everyone sees where, while its pieces fall)
    expect(l.store.bursts(at)).toMatchObject([{ at, f: { kind: 'probe', ownerId: p.id, launchAt: T0 } }]);
    expect(l.store.bursts(at + BURST_MS)).toEqual([]);
    expect(p.funds).toBe(funds - MISSIONS.probe.price);
    expect(l.hasDone(p.id, 'probe')).toBe(false);
    expect(toasts.join()).toMatch(/probe's rocket failed on the way up/);

    dice.v = 0.999;
    fly(l, p, 'probe', T0 + DAY);
    expect(l.failChance(p.id), 'one failed, one made it').toBe(0.06);
    dice.v = 0;
    expect(l.launch(p, 'crewed', T0 + 10 * DAY)).toBeNull();
    l.tick(T0 + 10 * DAY + failsAfter());
    expect(toasts.join()).toMatch(/rocket failed on the way up\. Try again/);
    expect(toasts.join()).not.toMatch(/escape|safe/);
    expect(l.hasDone(p.id, 'crewed')).toBe(false);
    expect(l.failChance(p.id)).toBe(0.05);
    expect([0, 1, 2, 3, 4, 5, 6, 7, 100].map((n) => Math.round(failChance(n) * 100))).toEqual([10, 8, 6, 5, 4, 3, 2, 2, 2]);
    // saved, as the successes alone were before
    const save = JSON.parse(fs.readFileSync(file, 'utf8')) as { madeIt: Record<string, number> };
    expect(save.madeIt).toEqual({ [p.id]: 3 });
    save.madeIt = { [p.id]: 2 };
    fs.writeFileSync(file, JSON.stringify(save));
    const old = setup(file);
    expect(old.l.failChance(p.id)).toBe(0.06);
    // (its landers from before they counted, once, however often it's loaded)
    old.l.countOldLanders(new Map([[p.id, 2]]));
    expect(old.l.failChance(p.id)).toBe(0.04);
    old.l.countOldLanders(new Map([[p.id, 2]]));
    const twice = setup(file);
    twice.l.countOldLanders(new Map([[p.id, 3]]));
    expect(twice.l.failChance(p.id)).toBe(0.04);
    twice.l.landerThere(p.id);
    expect(setup(file).l.failChance(p.id)).toBe(0.03);
  });

  it('keeps satellites at work, one of each, till debris or a storm takes one', () => {
    const { l, toasts, dice, p } = setup();
    l.devDone(p, ['probe']);
    const w = fly(l, p, 'weather', T0);
    expect(l.working(p.id, 'weather')).toBe(true);
    expect(l.cantLaunch(p, 'weather')).toMatch(/already has a weather satellite/);
    expect(l.cantLaunch(p, 'comms'), 'a satellite at work is no flight under way').toBeNull();
    const c = fly(l, p, 'comms', w);
    expect(l.working(p.id, 'comms')).toBe(true);
    expect(l.list().every((f) => flightStage(f, c + 100 * DAY) === 'there')).toBe(true);
    dice.v = 0; // every roll comes up
    l.tick(c + DAY);
    expect(l.list(), 'debris took both').toHaveLength(0);
    expect(toasts.join()).toMatch(/Debris destroyed your weather satellite/);
    expect(l.cantLaunch(p, 'weather'), 'its slot free again').toBeNull();
    expect(l.hasDone(p.id, 'weather'), 'flown, once').toBe(true);
  });

  it('puts the satellites in Earth orbit at risk once at the start of each solar storm at the Earth, less with a solar watch probe', () => {
    const storm = (id: number, start: number, world: 'earth' | 'mars' = 'earth'): FlareInfo => ({
      id,
      at: start - 3 * 3_600_000,
      lon: 0,
      lat: 0,
      half: 20,
      hits: [{ world, start, end: start + STORM_MS }],
    });
    const s = setup();
    const flares: FlareInfo[] = [];
    s.l.flares = () => flares;
    s.l.devDone(s.p, ['probe']);
    s.dice.v = 0.999;
    const at = fly(s.l, s.p, 'comms', T0);
    // no flares (the solarFlares setting off, none fired by hand): no storm, ever, with dice that miss the debris but
    // would hit in any storm
    s.dice.v = 0.01;
    for (let d = 1; d < 400; d += 7) s.l.tick(at + d * DAY);
    expect(s.l.working(s.p.id, 'comms')).toBe(true);
    expect(s.toasts.join()).not.toMatch(/solar storm/i);
    // a storm at Mars: nothing here
    const t = at + 401 * DAY;
    flares.push(storm(1, t, 'mars'));
    s.l.tick(t + 1000);
    expect(s.l.working(s.p.id, 'comms')).toBe(true);
    // at the Earth: once, at its start, under the satellite's odds
    s.dice.v = MISSIONS.comms.stormLoss + 0.01;
    flares.push(storm(2, t + 2 * 3_600_000));
    s.l.tick(t + 2 * 3_600_000 + 1000);
    expect(s.toasts, 'news as a disaster’s, for the mayors not on the Moon').toContain(copy.disasterEvents.solarStorm.earth);
    expect(s.l.working(s.p.id, 'comms'), 'the dice above its odds').toBe(true);
    s.dice.v = 0;
    s.l.tick(t + 3 * 3_600_000);
    expect(s.l.working(s.p.id, 'comms'), 'rolled once: not again in the same storm').toBe(true);
    flares.push(storm(3, t + 10 * 3_600_000));
    s.dice.v = MISSIONS.comms.stormLoss - 0.01;
    s.l.tick(t + 10 * 3_600_000 + 1000);
    expect(s.toasts.join()).toMatch(/solar storm destroyed your communications satellite/);

    // with its city's solar watch probe in place: half the odds
    const w = setup();
    const wf: FlareInfo[] = [];
    w.l.flares = () => wf;
    w.l.devDone(w.p, ['probe', 'sunprobe']);
    w.dice.v = 0.999;
    const wat = fly(w.l, w.p, 'comms', T0);
    wf.push(storm(1, wat + 3_600_000));
    w.dice.v = MISSIONS.comms.stormLoss * STORM_LOSS_WATCHED + 0.01;
    w.l.tick(wat + 3_600_000 + 1000);
    expect(w.l.working(w.p.id, 'comms'), 'kept: halved odds').toBe(true);
    wf.push(storm(2, wat + 20 * 3_600_000));
    w.dice.v = MISSIONS.comms.stormLoss * STORM_LOSS_WATCHED - 0.01;
    w.l.tick(wat + 20 * 3_600_000 + 1000);
    expect(w.l.working(w.p.id, 'comms')).toBe(false);
    expect(w.l.working(w.p.id, 'sunprobe'), 'the probe, out of harm’s way').toBe(true);
  });

  it('adds each mission’s science to the world’s research when it makes it, once, credited to its mayor', () => {
    const { l, toasts, dice, p, science } = setup();
    const credited = (): number => science.filter((x) => x.id === p.id).reduce((n, x) => n + x.n, 0);
    expect(l.launch(p, 'probe', T0)).toBeNull();
    const f = l.list()[0];
    l.tick(f.arriveAt - 1);
    expect(science, 'not before it is in orbit').toEqual([]);
    l.tick(f.arriveAt);
    expect(science).toEqual([{ id: p.id, n: MISSIONS.probe.science }]);
    expect(toasts.join()).toMatch(/\+60,000 science for the world's research/);

    // crew: at splashdown, not in orbit
    expect(l.launch(p, 'crewed', f.leaveAt!)).toBeNull();
    const c = l.list().find((x) => x.kind === 'crewed')!;
    l.tick(c.arriveAt);
    l.tick(c.leaveAt!);
    expect(credited()).toBe(MISSIONS.probe.science);
    l.tick(c.endAt!);
    expect(credited()).toBe(MISSIONS.probe.science + MISSIONS.crewed.science);

    // a satellite lost and replaced: the first one's science only
    const w = fly(l, p, 'weather', c.endAt!);
    expect(credited()).toBe(MISSIONS.probe.science + MISSIONS.crewed.science + MISSIONS.weather.science);
    dice.v = 0;
    l.tick(w + DAY);
    expect(l.working(p.id, 'weather'), 'debris took it').toBe(false);
    dice.v = 0.999;
    fly(l, p, 'weather', w + 2 * DAY);
    expect(credited(), 'nothing new learnt').toBe(MISSIONS.probe.science + MISSIONS.crewed.science + MISSIONS.weather.science);

    // a launch that fails adds nothing
    const s = setup();
    s.dice.v = 0;
    expect(s.l.launch(s.p, 'probe', T0)).toBeNull();
    s.l.tick(T0 + DAY);
    expect(s.science).toEqual([]);
  });

  it('waits for the world’s research for the satellites, not for the rest', () => {
    const { l, p, players } = setup();
    players.science = techById('spaceflight')!.cost;
    expect(l.cantLaunch(p, 'weather'), 'the probe first').toMatch(/First fly the probe/);
    fly(l, p, 'probe', T0);
    expect(l.cantLaunch(p, 'weather')).toBe('Needs Weather satellites research');
    expect(l.cantLaunch(p, 'comms')).toBe('Needs Communications satellites research');
    expect(l.cantLaunch(p, 'crewed')).toBeNull();
    expect(l.launch(p, 'weather', T0 + DAY)).toBe('Needs Weather satellites research');
    players.science = techById('weathersat')!.cost;
    expect(l.cantLaunch(p, 'weather')).toBeNull();
    expect(l.cantLaunch(p, 'comms')).toBe('Needs Communications satellites research');
    players.science = techById('commsat')!.cost;
    expect(l.cantLaunch(p, 'comms')).toBeNull();
  });

  it('flies a probe to Mars: after the probe and finding Mars (no research of its own since Dec 15); it stays, adds science', () => {
    const { l, p, players, toasts, science, found } = setup();
    players.science = techById('commsat')!.cost;
    expect(l.knows(p, 'mars'), 'Mars not found yet: not told of it').toBe(false);
    expect(l.launch(p, 'mars', T0)).toBe('No such mission');
    p.discovered = [discoveryOf('mars')!.id];
    expect(l.knows(p, 'mars')).toBe(true);
    expect(l.cantLaunch(p, 'mars'), 'the probe first').toBe('First fly the probe');
    fly(l, p, 'probe', T0);
    expect(l.cantLaunch(p, 'mars')).toBeNull();
    const funds = p.funds;
    expect(l.launch(p, 'mars', T0 + DAY)).toBeNull();
    expect(p.funds).toBe(funds - MISSIONS.mars.price);
    expect(MISSIONS.mars.price, 'dearer than crewed orbit').toBeGreaterThan(MISSIONS.crewed.price);
    const f = l.list().find((x) => x.kind === 'mars')!;
    expect(f.arriveAt - f.launchAt).toBe(pace(flightMsAt('mars', T0 + DAY)));
    expect(f.leaveAt, 'one way').toBeNull();
    expect(l.cantLaunch(p, 'crewed'), 'another flight under way: no matter').toBeNull();
    const before = science.length;
    l.tick(f.arriveAt - 1);
    expect(found).toEqual([]);
    l.tick(f.arriveAt);
    expect(found, 'Mars discovered').toEqual([`${p.id}:mars`]);
    expect(science.slice(before)).toEqual([{ id: p.id, n: MISSIONS.mars.science }]);
    expect(toasts).toContain(copy.launchEvents.arrived.yourProbeReachedMarsAnd(MISSIONS.mars.emoji, ` ${scienceNews(MISSIONS.mars.science)}.`));
    expect(l.hasDone(p.id, 'mars')).toBe(true);
    expect(l.working(p.id, 'mars')).toBe(true);
    delete p.discovered;
    expect(l.knows(p, 'mars'), 'a probe there: known').toBe(true);
    expect(l.cantLaunch(p, 'mars'), 'flies again (Dec 18)').toBeNull();
    expect(l.cantLaunch(p, 'crewed'), 'at work, not under way').toBeNull();
    // out of the hazards' way: a year of debris rolls and storms, with dice that always hit
    const s = setup();
    s.players.science = techById('commsat')!.cost;
    s.p.discovered = [discoveryOf('mars')!.id];
    fly(s.l, s.p, 'probe', T0);
    fly(s.l, s.p, 'mars', T0 + DAY);
    s.dice.v = 0;
    for (let d = 2; d < 400; d += 10) s.l.tick(T0 + d * DAY);
    expect(s.l.working(s.p.id, 'mars')).toBe(true);
  });

  it('locks the Deep Space Probe till the world has its research and the city’s own Mars and Venus probes got there', () => {
    const { l, p, players } = setup();
    const told = (): string[] => MISSION_KINDS.filter((k) => MISSIONS[k].researchOnly && l.knows(p, k));
    const { noSuchMission, firstFly } = copy.launchEvents.cantLaunch;
    const refused = (at: number, why: string): void => {
      const funds = p.funds,
        flights = l.list().length;
      expect(l.launch(p, 'ioprobe', at)).toBe(why);
      expect([p.funds, l.list().length], 'nothing paid, nothing flown').toEqual([funds, flights]);
    };
    fly(l, p, 'probe', T0);
    p.bodiesSeen = ['mars', 'io', 'moon'];
    expect(told(), 'Venus not found: nothing told of it').toEqual([]);
    refused(T0 + DAY, noSuchMission);
    p.bodiesSeen = ['mars', 'venus', 'io', 'moon'];
    players.science = techById('deepspace')!.cost - 1;
    expect(told(), 'not researched: nothing told of it').toEqual([]);
    refused(T0 + DAY, noSuchMission);
    players.science = techById('deepspace')!.cost;
    expect(told(), 'locked; the Moon left out').toEqual(['ioprobe']);
    refused(T0 + DAY, firstFly(missionLower('mars')));
    let t = fly(l, p, 'mars', T0 + DAY);
    refused(t + DAY, firstFly(missionLower('venusprobe')));
    const venus = l.launch(p, 'venusprobe', t + DAY);
    expect(venus).toBeNull();
    refused(t + DAY, firstFly(missionLower('venusprobe')));
    t = l.list().find((f) => f.kind === 'venusprobe')!.arriveAt;
    l.tick(t);
    expect(deepSpaceOpen(l.doneBy(p.id), players.science)).toBe(true);
    players.science = techById('deepspace')!.cost - 1;
    refused(t + DAY, noSuchMission);
    players.science = techById('deepspace')!.cost;
    expect(l.launch(p, 'ioprobe', t + DAY)).toBeNull();
    expect(l.launch(p, 'moonprobe', t + DAY)).toBe(copy.launchEvents.cantLaunch.noSuchMission);
  });

  it('sends a research probe to any other body its mayor has found, one each, for science only', () => {
    const { l, p, toasts, science, found } = setup();
    fly(l, p, 'probe', T0);
    p.bodiesSeen = ['mars', 'venus'];
    fly(l, p, 'venusprobe', fly(l, p, 'mars', T0 + DAY) + DAY);
    p.bodiesSeen = [];
    const milestones = found.length;
    const told = (): string[] => MISSION_KINDS.filter((k) => MISSIONS[k].researchOnly && l.knows(p, k));
    expect(told(), 'nothing found').toEqual([]);
    expect(l.launch(p, 'ioprobe', T0 + 100 * DAY)).toBe('No such mission');
    p.bodiesSeen = ['io', 'uranus', 'sun'];
    expect(told().sort(), 'those found and no others; the Sun has its own').toEqual(['ioprobe', 'uranusprobe']);
    const opened = LAUNCH_KINDS.filter((k) => l.cantLaunch(p, k) === null);
    let t = T0 + 100 * DAY;
    for (const [k, body, again] of [
      ['ioprobe', 'Io', 'an Io probe'],
      ['uranusprobe', 'Uranus', 'a Uranus probe'],
    ] as const) {
      const n = science.length,
        funds = p.funds;
      expect(l.launch(p, k, t)).toBeNull();
      expect(p.funds).toBe(funds - MISSIONS[k].price);
      const f = l.list().find((x) => x.kind === k)!;
      expect(f.leaveAt, 'one way').toBeNull();
      l.tick(f.arriveAt);
      expect(science.slice(n)).toEqual([{ id: p.id, n: MISSIONS[k].science }]);
      expect(toasts.join('\n')).toContain(copy.launchEvents.arrived.yourProbeReachedAnd(MISSIONS[k].emoji, body, ''));
      expect(l.cantLaunch(p, k)).toBe(copy.launchEvents.cantLaunch.yourCityAlreadyHas(again));
      t = f.arriveAt + DAY;
    }
    expect(found.slice(milestones), 'no milestone').toEqual([]);
    expect(
      LAUNCH_KINDS.filter((k) => l.cantLaunch(p, k) === null),
      'opens nothing',
    ).toEqual(opened.filter((k) => !MISSIONS[k].researchOnly));
    for (const k of MISSION_KINDS.filter((x) => MISSIONS[x].researchOnly)) {
      expect(
        MISSION_KINDS.some((j) => MISSIONS[j].needs === k),
        k,
      ).toBe(false);
    }
  });

  it('sends a probe and landers to Venus once its mayor has found it, the landers with no probe there', () => {
    const { l, p, toasts, science, dice } = setup();
    fly(l, p, 'probe', T0);
    const told = (): string[] => (['venusprobe', 'venus'] as const).filter((k) => l.knows(p, k));
    const refused = (k: 'venusprobe' | 'venus'): void => {
      const funds = p.funds,
        flights = l.list().length;
      expect(l.launch(p, k, T0 + DAY), k).toBe('No such mission');
      expect([p.funds, l.list().length], 'nothing paid, nothing flown').toEqual([funds, flights]);
    };
    expect(told(), 'Venus not found').toEqual([]);
    refused('venusprobe');
    refused('venus');
    p.bodiesSeen = ['venus'];
    expect(told(), 'found').toEqual(['venusprobe', 'venus']);
    expect(l.cantLaunch(p, 'venus'), 'no probe there').toBeNull();
    // a probe that fails on its climb is gone
    dice.v = 0;
    expect(l.launch(p, 'venusprobe', T0 + DAY)).toBeNull();
    l.tick(T0 + 2 * DAY);
    dice.v = 0.99;
    expect(l.list().some((f) => f.kind === 'venusprobe')).toBe(false);
    const t = T0 + 3 * DAY,
      n = science.length;
    expect(l.launch(p, 'venusprobe', t)).toBeNull();
    const f = l.list().find((x) => x.kind === 'venusprobe')!;
    expect(f.arriveAt - f.launchAt, 'as far as for a lander').toBe(pace(flightMsAt('venus', t)));
    expect(f.leaveAt, 'one way').toBeNull();
    l.tick(f.arriveAt);
    expect(l.working(p.id, 'venusprobe')).toBe(true);
    expect(l.cantLaunch(p, 'venusprobe'), 'flies again (Dec 18)').toBeNull();
    expect([MISSIONS.venusprobe.price, MISSIONS.venusprobe.science], 'as the Mars probe').toEqual([MISSIONS.mars.price, MISSIONS.mars.science]);
    expect(science.slice(n)).toEqual([{ id: p.id, n: MISSIONS.venusprobe.science }]);
    const news = copy.launchEvents.arrived.yourProbeReachedVenusAnd(MISSIONS.venusprobe.emoji, ` ${scienceNews(MISSIONS.venusprobe.science)}.`);
    expect(toasts).toContain(news);
    expect(news, 'nothing of what comes next').not.toMatch(/lander/i);
    // the others hear of the landers with no "a" (Dec 19: "launches a Venus landers")
    expect(l.launch(p, 'venus', f.arriveAt)).toBeNull();
    expect(toasts).toContain(copy.launchEvents.launch.launches(p.cityName, missionLower('venus')));
    expect(toasts).toContain(copy.launchEvents.launch.launches(p.cityName, `a ${missionLower('venusprobe')}`));
  });

  for (const k of ['mars', 'venusprobe'] as const)
    it(`flies the ${k} probe again for 20% less science each time, one on its way at a time; its first opens what it opens once`, () => {
      const { l, p, toasts, science, found, file } = setup();
      p.discovered = [discoveryOf('mars')!.id];
      p.bodiesSeen = ['venus'];
      found.push(`${p.id}:mars`); // (found in the sky: its probe tells no milestone)
      fly(l, p, 'probe', T0);
      const ours = () => l.list().filter((f) => f.kind === k && f.ownerId === p.id);
      const news = (sci: number): string =>
        k === 'mars'
          ? copy.launchEvents.arrived.yourProbeReachedMarsAnd(MISSIONS.mars.emoji, ` ${scienceNews(sci)}.`)
          : copy.launchEvents.arrived.yourProbeReachedVenusAnd(MISSIONS.venusprobe.emoji, ` ${scienceNews(sci)}.`);
      let at = T0 + DAY;
      const sums: number[] = [];
      for (const want of [200_000, 160_000, 128_000]) {
        expect(l.nextScience(p.id, k)).toBe(want);
        const n = science.length,
          t = toasts.length;
        expect(l.launch(p, k, at)).toBeNull();
        expect(l.cantLaunch(p, k), 'one on its way at a time').toBe(copy.launchEvents.cantLaunch.yourCitysUnderWay(missionLower(k)));
        const f = ours().find((x) => flightStage(x, at) === 'up')!;
        l.tick(f.arriveAt);
        sums.push(...science.slice(n).map((x) => x.n));
        expect(toasts.slice(t)).toContain(news(want));
        expect(
          ours().map((x) => x.id),
          'the new one takes over at the planet',
        ).toEqual([f.id]);
        expect(l.working(p.id, k)).toBe(true);
        expect(l.cantLaunch(p, k)).toBeNull();
        at = f.arriveAt + DAY;
      }
      expect(sums).toEqual([200_000, 160_000, 128_000]);
      expect(found, 'Mars found once').toEqual([`${p.id}:mars`]);
      // (counted across a restart)
      expect(setup(file).l.nextScience(p.id, k)).toBe(102_400);
    });

  it('discovers Mars with the first Mars probe only', () => {
    const { l, p, found, toasts } = setup();
    p.bodiesSeen = ['mars'];
    fly(l, p, 'probe', T0);
    const t1 = fly(l, p, 'mars', T0 + DAY);
    expect(found).toEqual([`${p.id}:mars`]);
    const n = toasts.length;
    fly(l, p, 'mars', t1 + DAY);
    expect(found, 'once').toEqual([`${p.id}:mars`]);
    expect(toasts.slice(n), 'others hear of the probe').toContain(copy.launchEvents.arrived.sProbeReachedMars(MISSIONS.mars.emoji, p.cityName));
  });

  it('opens the Venus landers with Venus found, and probes there change nothing', () => {
    const { l, p, players } = setup();
    players.science = techById('heatproof')!.cost;
    p.bodiesSeen = ['venus'];
    expect(l.cantLaunch(p, 'venus'), 'the first probe still comes before').toBe(copy.launchEvents.cantLaunch.firstFly(missionLower('probe')));
    fly(l, p, 'probe', T0);
    expect(l.cantLaunch(p, 'venus')).toBeNull();
    const t1 = fly(l, p, 'venusprobe', T0 + DAY);
    expect(l.knows(p, 'venus')).toBe(true);
    expect(l.cantLaunch(p, 'venus')).toBeNull();
    fly(l, p, 'venusprobe', t1 + DAY);
    expect(l.knows(p, 'venus')).toBe(true);
    expect(l.cantLaunch(p, 'venus')).toBeNull();
    expect(
      l.doneBy(p.id).filter((k) => k === 'venusprobe'),
      'done once',
    ).toHaveLength(1);
  });

  it('flies a Venus lander only once Heat-proof electronics is researched; the probe needs no research', () => {
    const { l, p, players } = setup();
    players.science = techById('fusion')!.cost;
    fly(l, p, 'probe', T0);
    p.bodiesSeen = ['venus'];
    fly(l, p, 'venusprobe', T0 + DAY);
    const at = T0 + 40 * DAY,
      funds = p.funds;
    expect(l.knows(p, 'venus'), 'on show, locked').toBe(true);
    expect(l.launch(p, 'venus', at)).toBe('Needs Heat-proof electronics research');
    expect(p.funds).toBe(funds);
    players.science = techById('heatproof')!.cost;
    expect(l.launch(p, 'venus', at)).toBeNull();
  });

  it('shows the landers, locked, to a city that has found Venus, switched off too, till their research is done', () => {
    settings.venusLanders = false;
    try {
      const { l, p, players } = setup();
      players.science = techById('heatproof')!.cost - 1;
      fly(l, p, 'probe', T0);
      expect(l.knows(p, 'venus'), 'Venus not found').toBe(false);
      p.bodiesSeen = ['venus'];
      const at = T0 + 40 * DAY,
        funds = p.funds;
      expect(l.knows(p, 'venus')).toBe(true);
      expect(l.launch(p, 'venus', at)).toBe('Needs Heat-proof electronics research');
      expect(p.funds).toBe(funds);
      players.science++;
      expect(l.knows(p, 'venus'), 'researched, still switched off').toBe(false);
      expect(l.launch(p, 'venus', at)).toBe('No such mission');
    } finally {
      settings.venusLanders = true;
    }
  });

  it('flies none of the landers while they are switched off; a ship under way gets there', () => {
    settings.venusLanders = false;
    try {
      const { l, p } = setup();
      fly(l, p, 'probe', T0);
      p.bodiesSeen = ['venus'];
      fly(l, p, 'venusprobe', T0 + DAY);
      const at = T0 + 40 * DAY,
        funds = p.funds;
      expect(l.hasDone(p.id, 'venusprobe'), 'its probe is there').toBe(true);
      expect(l.knows(p, 'venus')).toBe(false);
      expect(l.launch(p, 'venus', at)).toBe('No such mission');
      expect(p.funds).toBe(funds);
      settings.venusLanders = true;
      expect(l.launch(p, 'venus', at)).toBeNull();
      settings.venusLanders = false;
      l.tick(l.list().find((f) => f.kind === 'venus')!.arriveAt);
      expect(l.hasDone(p.id, 'venus'), 'it gets there').toBe(true);
      expect(l.launch(p, 'venus', at + 40 * DAY), 'but it was the last').toBe('No such mission');
    } finally {
      settings.venusLanders = true;
    }
  });

  it('sends one ship with landers at a time, for $4M, till every request is answered', () => {
    const { l, p, toasts, file } = setup();
    const ended: string[] = [],
      there: string[] = [];
    let all = false;
    l.venus = { allAnswered: () => all, shipThere: (id: string) => there.push(id), cityEnded: (id: string) => ended.push(id) } as unknown as VenusMissions;
    fly(l, p, 'probe', T0);
    p.bodiesSeen = ['venus'];
    fly(l, p, 'venusprobe', T0 + DAY);
    const at = T0 + 40 * DAY,
      funds = p.funds;
    expect(l.launch(p, 'venus', at)).toBeNull();
    expect(funds - p.funds).toBe(4_000_000);
    const f = l.list().find((x) => x.kind === 'venus')!;
    expect(f.arriveAt - f.launchAt).toBe(pace(flightMsAt('venus', at)));
    expect([f.leaveAt, f.endAt], 'it stays').toEqual([null, null]);
    expect(l.cantLaunch(p, 'venus', at)).toMatch(/on its way/);
    l.tick(f.arriveAt);
    expect(there).toEqual([p.id]);
    expect(toasts.at(-1)).toMatch(/ship is in orbit of Venus/);
    expect(l.cantLaunch(p, 'venus', f.arriveAt + DAY)).toBe('Your ship at Venus still has landers');
    expect(
      setup(file)
        .l.list()
        .some((x) => x.kind === 'venus'),
      'through a restart',
    ).toBe(true);
    l.venusShipDone(p.id);
    expect(l.list().some((x) => x.kind === 'venus')).toBe(false);
    expect(l.cantLaunch(p, 'venus', f.arriveAt + DAY)).toBeNull();
    all = true;
    expect(l.cantLaunch(p, 'venus', f.arriveAt + DAY)).toBe('Your city has done this one');
    l.cityEnded(p);
    expect(ended).toEqual([p.id]);
  });

  it('raises a city’s fire level to the number of its answers, and lets go of the landers that flew one by one', () => {
    const { l, p, file } = setup();
    const told: (number | undefined)[] = [];
    l.hooks.cityChanged = (q) => void told.push(q.fireLevel);
    for (const n of [1, 1, 3, 2]) l.venusAnswered(p.id, n);
    expect([p.fireLevel, told]).toEqual([3, [1, 3]]);
    l.store.add({
      id: 'old',
      kind: 'venus',
      ownerId: p.id,
      ...tripOf('venus'),
      launchAt: 0,
      arriveAt: 1,
      leaveAt: 2,
      endAt: null,
      n: 1,
      arrived: true,
      left: true,
    });
    expect(setup(file).l.list()).toEqual([]);
  });

  it('forgets a city that ended, and keeps the rest through a restart', () => {
    const { l, p, file } = setup();
    fly(l, p, 'probe', T0);
    expect(l.launch(p, 'weather', T0 + 10 * DAY)).toBeNull();
    const again = setup(file);
    expect(again.l.hasDone(p.id, 'probe')).toBe(true);
    expect(again.l.list()).toMatchObject([{ kind: 'weather', ownerId: p.id }]);
    again.l.cityEnded(again.p);
    expect(again.l.list()).toHaveLength(0);
    expect(again.l.hasDone(p.id, 'probe')).toBe(false);
  });

  it('loads a save from before the Moon landing was dropped: its flights go, its done counts as the first touchdown', () => {
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'launches-')), 'launches.json');
    const flight = (id: string, ownerId: string, kind: string) => ({
      id,
      ownerId,
      kind,
      launchAt: T0,
      arriveAt: T0 + DAY,
      leaveAt: T0 + 2 * DAY,
      endAt: T0 + 3 * DAY,
    });
    fs.writeFileSync(
      file,
      JSON.stringify({
        flights: [
          flight('f1', 'p1', 'landing'),
          flight('f2', 'p2', 'landing'),
          { ...flight('f3', 'p2', 'weather'), leaveAt: null, endAt: null, arrived: true },
        ],
        // p1 flew it and is flying it again (a test server's devSpace), p2 is on the way; p3 flew it long ago
        done: { p1: ['probe', 'crewed', 'landing'], p2: ['probe', 'crewed'], p3: ['probe', 'crewed', 'landing', 'weather'] },
        madeIt: { p1: 3, p2: 2 },
        rolledAt: T0,
        stormAt: T0 + 100 * DAY,
      }),
    );
    const { l, p, toasts, science } = setup(file);
    expect(fs.readFileSync(file, 'utf8'), 'the random storm’s time dropped at once (Dec 19)').not.toMatch(/stormAt/);
    expect(
      l.list().map((f) => f.kind),
      'the landings dropped',
    ).toEqual(['weather']);
    expect(l.doneBy('p1').sort()).toEqual(['crewed', 'lander', 'probe']);
    expect(l.doneBy('p2').sort()).toEqual(['crewed', 'probe']);
    expect(l.doneBy('p3').sort()).toEqual(['crewed', 'lander', 'probe', 'weather']);
    // the city that flew it has had its first landing's science; the one on the way gets it from its first lander
    expect(l.landed('p1')).toBe(false);
    expect(l.landed('p2')).toBe(true);
    // the dropped flights do nothing on the clock, and a save afterwards has none of the old kind
    for (let d = 1; d <= 4; d++) l.tick(T0 + d * DAY);
    expect(toasts.join()).not.toMatch(/Moon walkers|walking on the Moon/);
    expect(science).toEqual([]);
    l.devDone(p, ['probe']);
    expect(fs.readFileSync(file, 'utf8')).not.toMatch(/landing/);
  });

  it("another city's launch news opens its flight, to follow", () => {
    const { l, p } = setup();
    const toasts: { playerId: string; except?: string; open?: unknown }[] = [];
    l.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => void toasts.push(t), science: () => {} };
    expect(l.launch(p, 'probe', T0)).toBeNull();
    const f = l.list()[0];
    expect(toasts.find((t) => t.playerId === '*')).toMatchObject({ except: p.id, open: { flight: f.id } });
  });

  it("a flight's news, its mayor's and everyone's, follows it, with its spaceport (or where it came down) to go to after", () => {
    const { l, p, site } = setup();
    const toasts: { playerId: string; msg: string; at?: unknown; open?: unknown }[] = [];
    l.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => void toasts.push(t), science: () => {} };
    Object.assign(site, { padOf: () => ({ x: 100, y: 50 }), splashFor: () => ({ x: 130, y: 60 }) });
    // in orbit
    expect(l.launch(p, 'probe', T0)).toBeNull();
    const f = l.list()[0];
    l.tick(f.arriveAt);
    const news = toasts.filter((t) => t.open);
    expect(news.map((t) => t.playerId)).toEqual(['*', p.id, '*']);
    for (const t of news) expect(t).toMatchObject({ open: { flight: f.id }, at: { x: 100, y: 50 } });
    // a crew home: where they splashed down
    toasts.length = 0;
    l.devDone(p, ['probe']);
    expect(l.launch(p, 'crewed', T0 + DAY)).toBeNull();
    const c = l.list().find((x) => x.kind === 'crewed')!;
    for (const t of [c.arriveAt, c.leaveAt!, c.endAt!]) l.tick(t);
    const home = toasts.filter((t) => t.open && (t.open as { flight: string }).flight === c.id);
    expect(home.length).toBeGreaterThanOrEqual(4); // (launched, in orbit, splashed down: theirs and everyone's)
    expect(home.at(-1)).toMatchObject({ at: { x: 130, y: 60 } });
  });

  it('a failed launch: its news to follow, its spaceport to go to', () => {
    const { l, p, dice, site } = setup();
    const toasts: { playerId: string; kind: string; at?: unknown; open?: unknown }[] = [];
    l.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => void toasts.push(t), science: () => {} };
    Object.assign(site, { padOf: () => ({ x: 100, y: 50 }) });
    dice.v = FAIL_CHANCES[0] - 0.01; // (it fails)
    expect(l.launch(p, 'probe', T0)).toBeNull();
    const f = l.list()[0];
    const n = toasts.length;
    l.tick(T0 + failsAfter());
    expect(l.list(), 'gone').toHaveLength(0);
    const lost = toasts.slice(n);
    expect(lost.map((t) => t.playerId).sort()).toEqual(['*', p.id].sort());
    for (const t of lost) expect(t).toMatchObject({ open: { flight: f.id }, at: { x: 100, y: 50 } });
  });

  it('counts down on the pad before its ignition: the whole flight later by that, the pad told when it was launched', () => {
    const { l, p, site } = setup();
    Object.assign(site, { padOf: () => ({ x: 100, y: 50 }) });
    const was = config.countdownMs;
    config.countdownMs = PAD_COUNTDOWN_MS;
    try {
      expect(l.launch(p, 'probe', T0)).toBeNull();
      const f = l.list()[0];
      expect(f.launchAt, 'its ignition').toBe(T0 + PAD_COUNTDOWN_MS);
      const without = setup();
      Object.assign(without.site, { padOf: () => ({ x: 100, y: 50 }) });
      config.countdownMs = 0;
      expect(without.l.launch(without.p, 'probe', T0)).toBeNull();
      const g = without.l.list()[0];
      expect(f.arriveAt - f.launchAt, 'the same flight, later').toBe(g.arriveAt - g.launchAt);
      expect(f.arriveAt).toBe(g.arriveAt + PAD_COUNTDOWN_MS);
      expect(l.store.pads(T0)).toEqual([{ ownerId: p.id, orderAt: T0, launchAt: T0 + PAD_COUNTDOWN_MS, readyAt: expect.any(Number), kind: 'probe' }]);
      expect(l.store.pads(T0)[0].readyAt - (T0 + PAD_COUNTDOWN_MS), 'the next rocket as long after its ignition').toBe(
        without.l.store.pads(T0)[0].readyAt - T0,
      );
      // (one rocket in one place: on the pad till its ignition in every view, its engines lit only then)
      expect(groundLegAt(f, T0)).toMatchObject({ world: 'earth', way: 'up', x: 100, y: 50 });
      expect(groundLegAt(f, f.launchAt + 1000)).toMatchObject({ way: 'up' });
      const plan = orbitPlan(f, [0, 1, 0], null);
      expect(orbitAt(f, plan, T0 + 1000).burning).toBe(false);
      expect(orbitAt(f, plan, T0 + 1000).pos).toEqual(orbitAt(f, plan, f.launchAt).pos);
      expect(orbitAt(f, plan, f.launchAt + 1000).burning).toBe(true);
      // it gets there at its time, and not before
      l.tick(f.arriveAt - 1);
      expect(l.hasDone(p.id, 'probe')).toBe(false);
      l.tick(f.arriveAt);
      expect(l.hasDone(p.id, 'probe')).toBe(true);
    } finally {
      config.countdownMs = was;
    }
  });

  it("loads a pad's wait from before the countdown", () => {
    const { file } = setup();
    fs.writeFileSync(
      path.join(path.dirname(file), 'flights.json'),
      JSON.stringify({ flights: [], pads: [{ ownerId: 'p1', launchAt: T0, readyAt: T0 + DAY }] }),
    );
    const again = setup(file);
    expect(again.l.store.pads(T0)).toEqual([{ ownerId: 'p1', launchAt: T0, readyAt: T0 + DAY }]);
  });

  it('crew splash down at sea off their spaceport, and the capsule floats a while', () => {
    const { l, p, site } = setup();
    const splashes = new Splashdowns();
    const toasts: { msg: string; at?: { x: number; y: number } }[] = [];
    l.hooks = { changed: () => {}, changedFor: () => {}, toast: (t) => void toasts.push(t), science: () => {} };
    Object.assign(site, { padOf: () => ({ x: 100, y: 50 }), splashFor: () => ({ x: 130, y: 60 }), splashes });
    l.devDone(p, ['probe']);
    expect(l.launch(p, 'crewed', T0)).toBeNull();
    const f = l.list()[0];
    expect(f).toMatchObject(tripOf('crewed', { x: 100, y: 50 }, { x: 130, y: 60 }));
    for (const t of [f.arriveAt, f.leaveAt!, f.endAt!]) l.tick(t);
    expect(toasts.find((t) => /Splashdown/.test(t.msg))?.at).toEqual({ x: 130, y: 60 });
    expect(splashes.current(f.endAt! + 1000)).toMatchObject([{ id: f.id, x: 130, y: 60, at: f.endAt, cityName: 'Testville' }]);
    expect(splashes.current(f.endAt! + FLOAT_MS), 'picked up').toHaveLength(0);
  });
});

describe('the Mars rover mission', () => {
  it('reminds its mayor once an hour while they play, after a day in orbit, till it is sent to land', async () => {
    const { MarsRovers } = await import('../src/marsrovers.ts');
    const { World } = await import('../src/world.ts');
    const { l, p } = setup();
    const mars = new MarsRovers(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mr-')), 'marsrovers.json'), { at: () => 0 }, [], {
      world: new World(1024, 4096),
    });
    l.mars = mars;
    mars.hooks.flight = (id) => l.marsRoverFlight(id);
    let online = true;
    const told: { playerId: string; passing?: boolean }[] = [];
    const msg = copy.marsRover.news.orbitWaiting(MISSIONS.marsrover.emoji);
    l.hooks.online = () => online;
    l.hooks.toast = (t) => void (t.msg === msg && told.push(t));
    fly(l, p, 'probe', T0);
    p.discovered = [discoveryOf('mars')!.id];
    expect(l.launch(p, 'marsrover', T0 + DAY)).toBeNull();
    const there = l.list().find((x) => x.kind === 'marsrover')!.arriveAt,
      due = there + DAY + 1,
      H = DAY / 24;
    l.tick(there);
    l.tick(there + DAY);
    expect(told, 'not in its first day').toHaveLength(0);
    l.tick(due);
    expect(told).toMatchObject([{ playerId: p.id, passing: true }]);
    l.tick(due + H - 1);
    expect(told, 'not within the hour').toHaveLength(1);
    l.tick(due + H);
    expect(told).toHaveLength(2);
    // away: nothing, then as they come back
    online = false;
    l.tick(due + 5 * H);
    expect(told).toHaveLength(2);
    online = true;
    l.tick(due + 5 * H + 1);
    expect(told).toHaveLength(3);
    // Land here sent: no more, though its flight is there till it is down
    let y = 2000;
    while (mars.land(p, 300, y, due + 6 * H)) y++;
    l.tick(due + 7 * H);
    expect(l.list().some((x) => x.kind === 'marsrover')).toBe(true);
    expect(told).toHaveLength(3);
  });
  it('flies once the city has found Mars and has the research, with no probe there, waits in orbit, and lands from there', async () => {
    const { MarsRovers } = await import('../src/marsrovers.ts');
    const { l, p, players } = setup();
    const { World } = await import('../src/world.ts');
    const mars = new MarsRovers(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mr-')), 'marsrovers.json'), { at: () => 0 }, [], {
      world: new World(1024, 4096),
    });
    l.mars = mars;
    mars.hooks.flight = (id) => l.marsRoverFlight(id);
    mars.hooks.landed = (id) => l.marsRoverLanded(id);
    mars.hooks.landing = (id) => l.marsRoverLanding(id);
    fly(l, p, 'probe', T0);
    expect(l.knows(p, 'marsrover'), 'Mars not found').toBe(false);
    p.discovered = [discoveryOf('mars')!.id];
    expect(l.knows(p, 'marsrover')).toBe(true);
    players.science = techById('heatproof')!.cost;
    expect(l.cantLaunch(p, 'marsrover')).toBe(needsResearchFor('marsrovers'));
    players.science = techById('marsrovers')!.cost;
    const t = T0 + 40 * DAY;
    expect(l.launch(p, 'marsrover', t)).toBeNull();
    expect(l.cantLaunch(p, 'marsrover', t + 1)).toMatch(/under ?way/i);
    p.moonBase = true;
    const f = l.list().find((x) => x.kind === 'marsrover')!;
    expect(f.arriveAt - f.launchAt).toBe(pace(flightMsAt('marsrover', t)));
    expect(mars.mine(p, f.arriveAt - 1)!.stage).toBe('flying');
    l.tick(f.arriveAt);
    expect(mars.mine(p, f.arriveAt)!.stage).toBe('orbit');
    expect(l.cantLaunch(p, 'marsrover', f.arriveAt)).not.toBeNull();
    // it lands: its flight stays in orbit, with its landing, till it is down (the space view shows it go down); then
    // it is over, its rover on the ground; another only once it is lost
    let y = 2000;
    while (mars.land(p, 300, y, f.arriveAt + 1)) y++;
    const land = mars.landingOf(p.id, f.arriveAt + 1)!;
    expect(land).toMatchObject({ x: 300, y, at: land.down - ROVER_LANDING_MS });
    expect(l.list().find((x) => x.kind === 'marsrover')?.marsLand).toEqual(land);
    mars.tick(land.down - 1);
    expect(l.list().some((x) => x.kind === 'marsrover')).toBe(true);
    mars.tick(land.down);
    expect(l.list().some((x) => x.kind === 'marsrover')).toBe(false);
    expect(mars.mine(p, f.arriveAt + 1)!.stage).toBe('ground');
    expect(l.cantLaunch(p, 'marsrover', f.arriveAt + 2)).toBe(copy.launchEvents.cantLaunch.yourCityAlreadyHas(`a ${missionLower('marsrover')}`));
    // its survey done, it parks, its site claimed: no more rovers to survey (Dec 20); the base's cargo rockets now,
    // and the crew rocket shown, locked
    const done = f.arriveAt + DAY / 4;
    expect(mars.devDone(p.id, done)).toBe(true);
    expect(mars.surveyDone(p.id)).toBe(true);
    expect(l.cantLaunch(p, 'marsrover', done)).toBe(copy.launchEvents.cantLaunch.yourCityHasDoneThis);
    expect(l.knows(p, 'marscargo')).toBe(true);
    expect(l.knows(p, 'marscrew')).toBe(true);
    expect(l.cantLaunch(p, 'marscrew', done)).not.toBeNull();
    mars.base.marsHooks.flights = (id) => l.marsCargoFlights(id);
    mars.base.marsHooks.landed = (fid) => l.marsCargoLanded(fid, true);
    mars.base.marsHooks.landing = (fid) => l.marsCargoLanded(fid, false);
    const funds = p.funds;
    l.marsLoad = () => null; // (past the starter loads)
    expect(l.launch(p, 'marscargo', done), 'a manifest it must have').not.toBeNull();
    expect(l.launch(p, 'marscargo', done, { rover: 2, solar: 2 })).toBeNull();
    expect(funds - p.funds).toBe(MISSIONS.marscargo.price);
    {
      // (the workshop's materials: out of the city's stock, the steel on top of the rocket's own)
      const id = l.list().find((x) => x.kind === 'marscargo')!.id;
      const inside = l as unknown as { flying?: unknown };
      config.launchSteel = 50;
      inside.flying = () => false;
      try {
        p.goods = { steel: 59, glass: 5 };
        expect(l.launch(p, 'marscargo', done, { steel: 10, glass: 5 })).toBe(copy.market.launchNeedsSteel('60 t'));
        expect(l.launch(p, 'marscargo', done, { glass: 6 })).toBe(copy.market.notInStock);
        p.goods = { steel: 61, glass: 5 };
        expect(l.launch(p, 'marscargo', done, { steel: 10, glass: 5 })).toBeNull();
        expect(p.goods).toEqual({ steel: 1 });
      } finally {
        config.launchSteel = 0;
        delete inside.flying;
      }
      // (gone again: the rest of this test as it was)
      const mine = l.list().find((x) => x.kind === 'marscargo' && x.id !== id)!;
      mars.base.cargoGone(p.id, mine.id);
      l.store.dropWhere((x) => x.id === mine.id);
    }
    const g = l.list().find((x) => x.kind === 'marscargo')!;
    expect(mars.base.mine(p, done)!.cargo[0].stage).toBe('flying');
    // (it took the landing zone, the drilled site's pad, at liftoff: it comes down on it by itself, Dec 22)
    l.tick(g.arriveAt);
    expect(mars.base.mine(p, g.arriveAt)!.cargo[0].stage).toBe('landing');
    expect(l.list().find((q) => q.id === g.id)?.marsLand).toBeDefined();
    const down = g.arriveAt + CARGO_LANDING_MS;
    mars.tick(down);
    expect(l.list().some((q) => q.id === g.id)).toBe(false);
    // (the survey rover joins the base with the first cargo: two rovers and it)
    expect(mars.base.mine(p, down)!.machines).toHaveLength(3);
    // (the crew rocket waits for the Mars base milestone: what earns it; then for what the base holds now)
    expect(l.cantLaunch(p, 'marscrew', down)).toBe(MARSBASE_MILESTONE.unlock);
    expect(mars.base.cantCrew(p, 1, down)).toBe(copy.marsBase.cant.crewFuel);
    mars.base.devStock(p.id, { methane: 2000, oxygen: 7000 });
    expect(mars.base.cantCrew(p, 1, down)).toBe(copy.marsBase.cant.habitat);
    p.marsBase = true;
    expect(unlockedOf(p)).toContain(MARSBASE_MILESTONE.id);
    expect(l.cantLaunch(p, 'marscrew', down), 'milestone earned').toBe(copy.marsBase.cant.habitat);
    {
      // (the base ready for 8 more, a pad free: the crew rocket seats 8 and carries what their seats leave of its payload)
      const inside = mars.base as unknown as { crewReady: unknown; freePads: unknown };
      const [ready, pads] = [inside.crewReady, inside.freePads];
      inside.crewReady = () => null;
      inside.freePads = () => ['0,0'];
      expect(l.launch(p, 'marscrew', down, undefined, MARS_BASE.crewSeats + 1)).toBe(copy.marsBase.cant.seats(MARS_BASE.crewSeats));
      const heavy = { solar: Math.floor((MARS_BASE.payloadT - 8 * MARS_BASE.seatT) / manifestTonnes({ solar: 1 }, 0, MARS_BASE)) + 1 };
      expect(l.launch(p, 'marscrew', down, heavy, 8)).toBe(copy.moonBuildings.checkManifest.tooHeavy(MARS_BASE.payloadT, manifestTonnes(heavy, 8, MARS_BASE)));
      const funds = p.funds;
      expect(l.launch(p, 'marscrew', down, { solar: 2 }, 8)).toBeNull();
      expect(funds - p.funds).toBe(MISSIONS.marscrew.price);
      const c = l.list().find((x) => x.kind === 'marscrew')!;
      expect(c.crew).toBe(8);
      const coming = mars.base.mine(p, down)!.cargo.find((x) => x.crew)!;
      expect(coming).toMatchObject({ crew: 8, manifest: { solar: 2 } });
      // (gone again: the rest of this test as it was)
      mars.base.cargoGone(p.id, c.id);
      l.store.dropWhere((x) => x.id === c.id);
      inside.crewReady = ready;
      inside.freePads = pads;
    }
    // (dev: a cargo rocket and a crew rocket in orbit at once, nothing paid, no spaceport needed)
    const before = p.funds;
    expect(l.devMarsOrbit(p, 'marscargo', { rover: 1, habitat: 1 })).toBe(true);
    expect(l.devMarsOrbit(p, 'marscrew', {}, 4)).toBe(true);
    expect(p.funds).toBe(before);
    const orbiting = mars.base.mine(p, Date.now())!.cargo.filter((c) => c.stage === 'orbit');
    expect(orbiting.map((c) => c.crew ?? 0).sort()).toEqual([0, 4]);
    // its city gone: its base with it, and its machines
    l.cityEnded(p);
    expect(mars.base.has(p.id)).toBe(false);
    expect(mars.map(down + DAY).rovers).toEqual([]);
  });
});

describe('the Mars rocket', () => {
  it('opens once the rover claims a base site; one price for any load; its starter loads never fail, the others may; crew after the survey', async () => {
    const { MarsRovers } = await import('../src/marsrovers.ts');
    const { l, p, dice, file } = setup();
    const { World } = await import('../src/world.ts');
    const mars = new MarsRovers(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mr-')), 'marsrovers.json'), { at: () => 0 }, [], {
      world: new World(1024, 4096),
    });
    l.mars = mars;
    mars.hooks.flight = (id) => l.marsRoverFlight(id);
    mars.hooks.landed = (id) => l.marsRoverLanded(id);
    mars.hooks.landing = (id) => l.marsRoverLanding(id);
    mars.base.marsHooks.flights = (id) => l.marsCargoFlights(id);
    p.moonBase = true;
    p.discovered = [discoveryOf('mars')!.id];
    fly(l, p, 'probe', T0);
    fly(l, p, 'mars', T0 + DAY);
    const t0 = T0 + 40 * DAY;
    expect(l.launch(p, 'marsrover', t0)).toBeNull();
    const f = l.list().find((x) => x.kind === 'marsrover')!;
    l.tick(f.arriveAt);
    let y = 2000;
    while (mars.land(p, 300, y, f.arriveAt + 1)) y++;
    const down = mars.landingOf(p.id, f.arriveAt + 1)!.down;
    mars.tick(down);
    expect(l.knows(p, 'marscargo'), 'no site yet').toBe(false);
    // its base site drilled (claimed), the rest of its survey still to do
    const t = down + 60_000;
    expect(mars.devDone(p.id, t, ['site'])).toBe(true);
    expect(mars.surveyDone(p.id)).toBe(false);
    expect([l.knows(p, 'marscargo'), l.knows(p, 'marscrew')]).toEqual([true, false]);
    // (a launch that fails if any can)
    dice.v = 0;
    expect(l.failChance(p.id)).toBeGreaterThan(0);
    const C = copy.marsBase.cant;
    for (const [i, kit] of MARS_BASE.kits!.entries()) {
      const funds = p.funds;
      // the starter loads first, in order, as they are, and no crew
      expect(l.marsLoad(p)).toBe(i);
      for (const other of [MARS_BASE.kits![1 - i], { ...kit, solar: kit.solar! + 1 }, { ...kit, rover: 0 }, { solar: 1 }])
        expect(l.launch(p, 'marscargo', t + i, other)).toBe(C.starterFirst(i + 1));
      expect(l.launch(p, 'marscargo', t + i, kit, 1)).toBe(C.starterFirst(i + 1));
      expect(l.cantLaunch(p, 'marscargo', t + i)).toBeNull();
      expect(l.launch(p, 'marscargo', t + i, kit)).toBeNull();
      expect(funds - p.funds).toBe(MISSIONS.marscargo.price);
      const g = l.store.all().find((x) => x.launchAt === t + i + config.countdownMs)!;
      expect(g).toMatchObject({ kind: 'marscargo', ownerId: p.id });
      expect(g.fails).toBeUndefined();
    }
    expect(mars.base.mine(p, t)!.cargo.map((c) => c.stage)).toEqual(['flying', 'flying']);
    expect(l.marsLoad(p)).toBeNull();
    // (then anything)
    expect(l.cantLaunch(p, 'marscargo', t + 5, { solar: 1 })).toBeNull();
    // (a starter load's twin too: it may fail like any)
    expect(l.launch(p, 'marscargo', t + 5, MARS_BASE.kits![0])).toBeNull();
    expect(l.store.all().find((x) => x.launchAt === t + 5 + config.countdownMs)!.fails).toBe(true);
    // a save from when those two loads were missions of their own: they count as the cargo rocket
    l.store.dropWhere((x) => x.kind === 'marscargo');
    const save = JSON.parse(fs.readFileSync(file, 'utf8')) as { done: Record<string, string[]> };
    save.done[p.id] = ['probe', 'mars', 'marsrover', 'marsbuild1', 'marsbuild2'];
    fs.writeFileSync(file, JSON.stringify(save));
    const again = setup(file);
    expect(again.l.marsStarted(p.id)).toBe(true);
    expect(again.l.hasDone(p.id, 'marscargo')).toBe(true);
    // (and as sent; one alone leaves the other to go)
    type B = { loads?: number[]; launches: number; cargo: object };
    const base = [...(mars.base as unknown as { bases: Map<string, B> }).bases.values()][0];
    again.l.mars = mars;
    delete base.loads;
    again.l.grantOldLoads();
    expect(l.marsLoad(p)).toBeNull();
    save.done[p.id] = ['probe', 'mars', 'marsrover', 'marsbuild1'];
    fs.writeFileSync(file, JSON.stringify(save));
    const one = setup(file);
    one.l.mars = mars;
    delete base.loads;
    base.launches = 1;
    one.l.grantOldLoads();
    expect(l.marsLoad(p)).toBe(1);
    base.loads = [0, 1];
    // the survey complete: crew too
    expect(mars.devDone(p.id, t + 1000)).toBe(true);
    expect(l.knows(p, 'marscrew')).toBe(true);
  });
});

describe('the Mars base waits for the Moon base', () => {
  /** p, its rover down on Mars; `site`: its base site claimed there and its survey done */
  async function landed() {
    const { MarsRovers } = await import('../src/marsrovers.ts');
    const { World } = await import('../src/world.ts');
    const file = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'ml-')), 'launches.json');
    const { l, p } = setup(file);
    const mars = new MarsRovers(path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'mr-')), 'marsrovers.json'), { at: () => 0 }, [], {
      world: new World(1024, 4096),
    });
    const news: { msg: string; open?: unknown }[] = [],
      opened: string[] = [];
    l.mars = mars;
    mars.hooks.toast = (t) => t.playerId === p.id && news.push({ msg: t.msg, ...(t.open ? { open: t.open } : {}) });
    mars.hooks.canBuild = () => l.canBuildMars(p);
    mars.hooks.building = (id) => opened.push(id);
    mars.hooks.flight = (id) => l.marsRoverFlight(id);
    mars.hooks.landed = (id) => l.marsRoverLanded(id);
    mars.base.marsHooks.flights = (id) => l.marsCargoFlights(id);
    p.discovered = [discoveryOf('mars')!.id];
    fly(l, p, 'probe', T0);
    expect(l.cantLaunch(p, 'marsrover'), 'the rover needs no Moon base').toBeNull();
    expect(l.launch(p, 'marsrover', T0 + 40 * DAY)).toBeNull();
    const f = l.list().find((x) => x.kind === 'marsrover')!;
    l.tick(f.arriveAt);
    let y = 2000;
    while (mars.land(p, 300, y, f.arriveAt + 1)) y++;
    const down = mars.landingOf(p.id, f.arriveAt + 1)!.down;
    mars.tick(down);
    const t = down + 60_000;
    return { l, p, mars, news, opened, t, file };
  }
  const N = copy.marsRover.news;
  const TOLD: string[] = [N.claimed, N.baseOpen];

  it('the site first, then the Moon base', async () => {
    const { l, p, mars, news, opened, t } = await landed();
    expect(mars.devDone(p.id, t)).toBe(true);
    const told = (): string[] => news.map((n) => n.msg).filter((m) => TOLD.includes(m));
    expect(told()).toEqual([N.claimed]);
    expect(l.canBuildMars(p)).toBe(false);
    for (const k of ['marscargo', 'marscrew'] as const) {
      expect(l.knows(p, k), k).toBe(true);
      expect(l.cantLaunch(p, k, t), k).toBe(MOONBASE_MILESTONE.unlock);
    }
    expect(l.launch(p, 'marscargo', t, { rover: 1 })).toBe(MOONBASE_MILESTONE.unlock);
    expect(l.list().some((x) => x.kind === 'marscargo')).toBe(false);
    expect(mars.base.has(p.id)).toBe(false);
    p.moonBase = true;
    mars.hooks.yard = () => true;
    mars.moonBaseDone(p.id, l.marsStarted(p.id));
    expect(told()).toEqual([N.claimed, N.baseOpen]);
    expect(news.at(-1)!.open).toBe('baseLevels');
    expect(opened).toEqual([p.id]);
    expect(l.canBuildMars(p)).toBe(true);
    expect(l.launch(p, 'marscargo', t, MARS_BASE.kits![0])).toBeNull();
  });

  it('the Moon base first, then the site', async () => {
    const { l, p, mars, news, opened, t } = await landed();
    p.moonBase = true;
    mars.moonBaseDone(p.id, false);
    expect(opened, 'no site yet').toEqual([]);
    expect(l.canBuildMars(p)).toBe(false);
    expect(mars.devDone(p.id, t)).toBe(true);
    expect(news.map((n) => n.msg).filter((m) => TOLD.includes(m))).toEqual([N.baseOpen]);
    expect(opened).toEqual([p.id]);
    expect(l.cantLaunch(p, 'marscargo', t)).toBeNull();
  });

  it('a city that sent a rocket before then goes on without one, over a restart too', async () => {
    const { l, p, mars, news, t, file } = await landed();
    p.moonBase = true;
    expect(mars.devDone(p.id, t)).toBe(true);
    expect(l.launch(p, 'marscargo', t, MARS_BASE.kits![0])).toBeNull();
    delete p.moonBase;
    expect(l.marsStarted(p.id), 'on its way').toBe(true);
    expect(l.canBuildMars(p)).toBe(true);
    expect(l.cantLaunch(p, 'marscargo', t)).toBeNull();
    const n = news.length;
    mars.moonBaseDone(p.id, l.marsStarted(p.id));
    expect(news.length, 'nothing new to tell').toBe(n);
    // (its flight over, its base there)
    l.store.dropWhere((f) => f.kind === 'marscargo');
    expect(mars.base.has(p.id)).toBe(true);
    expect(l.launch(p, 'marscargo', t, MARS_BASE.kits![1])).toBeNull();
    // (a save with only the launch in it)
    const again = setup(file);
    expect(again.l.marsStarted(p.id)).toBe(true);
  });
});

describe('the Rover Test Yard', () => {
  /** p with its Mars probe there and the world's research: ready to send a rover */
  function ready() {
    const s = setup();
    s.p.discovered = [discoveryOf('mars')!.id];
    fly(s.l, s.p, 'probe', T0);
    fly(s.l, s.p, 'mars', T0 + DAY);
    s.toasts.length = 0;
    return s;
  }
  const hidden = (p: PlayerRecord): boolean => toolHidden('roveryard', unlockedOf(p));

  it('is no tool till 10 minutes after the first rover lifts off, then news', () => {
    const { l, p, toasts } = ready();
    const t = T0 + 40 * DAY;
    l.tick(t);
    expect(hidden(p), 'before its launch').toBe(true);
    expect(l.launch(p, 'marsrover', t)).toBeNull();
    l.tick(t + YARD_AFTER_LAUNCH_MS - 60_000);
    expect(hidden(p), '9 minutes after').toBe(true);
    expect(toasts).not.toContain(copy.marsRover.milestone.news);
    l.tick(t + YARD_AFTER_LAUNCH_MS);
    expect(hidden(p), '10 minutes after').toBe(false);
    expect(unlockedOf(p)).toContain(ROVER_LAUNCH_MILESTONE.id);
    expect(toasts.filter((x) => x === copy.marsRover.milestone.news)).toHaveLength(1);
    l.tick(t + 2 * YARD_AFTER_LAUNCH_MS);
    expect(
      toasts.filter((x) => x === copy.marsRover.milestone.news),
      'told once',
    ).toHaveLength(1);
    // (and the research still: the build rules check it apart, as for every researched building)
    expect(techById('marsrovers')!.tools).toContain('roveryard');
  });

  it('counts a launch that failed on its climb, and keeps the first lift-off', () => {
    const { l, p, dice, toasts } = ready();
    dice.v = 0; // (it fails)
    const t = T0 + 40 * DAY;
    expect(l.launch(p, 'marsrover', t)).toBeNull();
    expect(failsAfter()).toBeLessThan(YARD_AFTER_LAUNCH_MS);
    l.tick(t + failsAfter());
    expect(
      l.list().some((f) => f.kind === 'marsrover'),
      'gone',
    ).toBe(false);
    expect(hidden(p)).toBe(true);
    dice.v = 0.999;
    expect(l.launch(p, 'marsrover', t + 5 * 60_000)).toBeNull();
    l.tick(t + YARD_AFTER_LAUNCH_MS);
    expect(hidden(p), 'from the first').toBe(false);
    expect(toasts).toContain(copy.marsRover.milestone.news);
  });

  it('is open at once, with no news, for cities from before: a yard, a rover sent, landed or lost', () => {
    const { l, p, players, toasts } = ready();
    const mk = (id: string): PlayerRecord => {
      const q = { ...p, id, stats: { ...p.stats } } as PlayerRecord;
      (players.players as Map<string, PlayerRecord>).set(id, q);
      return q;
    };
    const yard = mk('yard'),
      none = mk('none'),
      flying = mk('flying'),
      justOff = mk('justOff');
    // one whose rover got there (its flight over: landed, lost or parked; Launches knows it was done)
    l.devDone(p, ['marsrover']);
    delete p.roverLiftoffAt;
    const t = T0 + 40 * DAY;
    for (const q of [flying, justOff]) l.devDone(q, ['probe', 'mars']);
    expect(l.launch(flying, 'marsrover', t - DAY)).toBeNull();
    expect(l.launch(justOff, 'marsrover', t - 60_000)).toBeNull();
    delete flying.roverLiftoffAt; // (launched before lift-offs were kept)
    l.grantOldRovers(new Set(['yard']));
    expect(hidden(p), 'a rover there').toBe(false);
    expect(hidden(yard), 'a yard').toBe(false);
    expect(hidden(flying), 'on its way since before').toBe(false);
    expect(flying.roverLiftoffAt).toBe(t - DAY);
    expect(hidden(none)).toBe(true);
    expect(hidden(justOff), 'lifted off a minute ago, kept').toBe(true);
    l.tick(t);
    expect(hidden(justOff)).toBe(true);
    expect(toasts).not.toContain(copy.marsRover.milestone.news);
    l.tick(t - 60_000 + YARD_AFTER_LAUNCH_MS);
    expect(hidden(justOff)).toBe(false);
    expect(
      toasts.filter((x) => x === copy.marsRover.milestone.news),
      'its own news',
    ).toHaveLength(1);
  });
});
const needsResearchFor = (id: string): string => copy.missions.needsResearch.needsResearch(techById(id)!.name);

describe('a crew home from its Mars base', () => {
  it('flies to a splashdown, with its news and no mission done; not one of the rockets to Mars; kept in the save', () => {
    const { l, toasts, science, file, site } = setup();
    Object.assign(site, { padOf: () => ({ x: 100, y: 50 }), splashFor: () => ({ x: 130, y: 60 }) });
    const id = l.marsHome('p1', 8, { x: 10, y: 20 }, T0, T0 + DAY);
    const f = l.list().find((x) => x.id === id)!;
    expect(f).toMatchObject({
      kind: 'marscrew',
      crew: 8,
      launchAt: T0,
      arriveAt: T0 + DAY,
      from: { on: 'mars', at: { x: 10, y: 20 } },
      to: { on: 'earth', at: { x: 130, y: 60 } },
    });
    expect(flightStage(f, T0 + 1000)).toBe('home');
    expect(l.marsCargoFlights('p1')).toEqual([]);
    // (and the city's next crew may go meanwhile)
    expect((l as unknown as { flying(id: string, k: LaunchKind): unknown }).flying('p1', 'marscrew')).toBeUndefined();
    const again = setup(file).l.list();
    expect(again.find((x) => x.id === id)).toMatchObject({ from: { on: 'mars', at: { x: 10, y: 20 } }, arriveAt: T0 + DAY });
    l.tick(T0 + DAY / 2);
    expect(toasts).toEqual([]);
    l.tick(T0 + DAY);
    expect(toasts).toEqual([copy.marsBase.news.home(8)]);
    // (an empty lander: there to follow, and no news)
    l.marsHome('p1', 0, { x: 10, y: 20 }, T0 + DAY, T0 + 2 * DAY);
    expect(l.list()).toHaveLength(1);
    l.tick(T0 + 2 * DAY);
    expect(toasts).toHaveLength(1);
    expect(science).toEqual([]);
    expect(l.list()).toEqual([]);
  });
  it('flies on when its city is gone, under the name it had, with no one to tell', () => {
    const { l, p, toasts } = setup();
    const id = l.marsHome('p1', 8, { x: 10, y: 20 }, T0, T0 + DAY);
    l.cityEnded(p);
    expect(l.list()).toMatchObject([{ id, ownerId: null, cityName: 'Testville', crew: 8 }]);
    l.tick(T0 + DAY);
    expect(l.list()).toEqual([]);
    expect(toasts).toEqual([]);
  });
});
