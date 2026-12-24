// Homes decline (facilities.ts RES_DECLINE_YEARS): in a big city a home taller than its block allows now (smog, no park,
// no school) loses a floor now and then, over game years, and grows back once the cause is gone; a small city's don't.
// The share of residents in smog is in the stats (stats.smog), and the query tool says why a home isn't growing.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  FACILITY_NAG_MONTHS,
  FACILITY_PARK_CAP,
  FACILITY_SHOW_WITHOUT,
  LOMASK,
  copy,
  inTen,
  RES_DECLINE_FROM,
  RZB,
  SMOG_FROM_PEAK,
  STEPS_PER_MONTH,
  lotHash,
  resBuildingCenter,
} from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players } from '../src/players.ts';
import { Places } from '../src/places.ts';
import { Sim } from '../src/sim.ts';
import { applyBuild } from '../src/tools.ts';
import { plopZone } from '../src/zones.ts';
import { config } from '../src/config.ts';

const STEPS = Number(process.env.STEPS_PER_MONTH) || STEPS_PER_MONTH;
const T0 = Date.UTC(2030, 0, 1);

/** A home lot that may grow to the top (maxDensity 3) on plot 1,0, at least 12 tiles from its west edge. */
function tallLot(): { x: number; y: number } {
  for (let y = 20; y < 50; y++) for (let x = 64 + 30; x < 64 + 40; x++) if (lotHash(x, y, 2) >= 0.45) return { x, y };
  throw new Error('no tall lot');
}

/** A city on plot 1,0 of a small map with one top-density home, powered from a coal plant far off (by wire), a road
 *  beside it, and a second coal plant right beside it (heavy smog), at peak population `peak`. */
function city(peak: number) {
  vi.useFakeTimers({ toFake: ['Date'] });
  vi.setSystemTime(T0);
  const world = new World(256, 128);
  const players = new Players(world, new Places());
  const p = players.create('Smogton');
  p.funds = 10_000_000;
  expect(players.claim(p, 1, 0).ok).toBe(true);
  const h = tallLot();
  const b = (tool: string, x: number, y: number) =>
    expect(applyBuild({ world, players } as never, p, tool as never, x, y, { ignoreMilestones: true }), `${tool} at ${x},${y}`).toMatchObject({ ok: true });
  b('residential', h.x, h.y);
  for (let x = h.x - 2; x <= h.x + 1; x++) b('road', x, h.y + 2);
  // the clean plant, 20 tiles west, wired to the home
  b('coal', h.x - 24, h.y);
  for (let x = h.x - 21; x <= h.x - 2; x++) b('wire', x, h.y - 1);
  // the smoky one, right beside it (east)
  b('coal', h.x + 3, h.y);
  plopZone(world, h.x, h.y, resBuildingCenter(3, 1) - 4);
  p.peakPop = peak;
  const sim = new Sim(world, players, { randomFires: false });
  let now = T0;
  /** before each tick (default: no school or park expected yet, the smog alone) */
  let before = (): void => void (p.facilityMonths = 0);
  const tick = (n = 1): void => {
    for (let k = 0; k < n; k++) {
      now += 5000;
      vi.setSystemTime(now);
      p.lastSeen = now;
      before();
      sim.tick();
    }
  };
  const density = (): number => {
    const id = world.get(h.x, h.y) & LOMASK;
    return id >= RZB && id < RZB + 144 ? Math.floor((id - RZB) / 9) % 4 : -1;
  };
  const clean = (): void => b('bulldozer', h.x + 3, h.y);
  /** the query tool's word on the home */
  const why = () => {
    before();
    return sim.zoneGrowth(h.x, h.y);
  };
  /** from now on, a city that covers enough of its homes with parks and schools (FACILITY_ENOUGH), its residents'
   *  expectations in full, though this home has no park */
  const covered = (): void => {
    before = () => {
      p.facilityMonths = 24;
      p.stats.facilities = { school: 1, park: 1, schoolStrength: 1, parkStrength: 1 };
    };
  };
  return { sim, p, h, tick, density, clean, world, why, covered };
}

const routeCheck = config.routeCheck;
afterEach(() => {
  vi.useRealTimers();
  config.routeCheck = routeCheck;
});

describe('homes in smog', () => {
  it('thin out over years in a big city, and grow back once the smog is gone', { timeout: 60_000 }, () => {
    config.routeCheck = false; // (a road within reach will do: no jobs here)
    const c = city(2_000_000);
    // (no dice going its way yet)
    const dice = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    c.tick(2);
    dice.mockRestore();
    expect(c.density()).toBe(3);
    // the query tool says so
    expect(c.why()).toEqual({ stuck: ['full'], shrink: ['smog'] });
    // not all at once: three floors take three checks, one every three game months
    c.tick(3 * STEPS);
    expect(c.density()).toBeGreaterThanOrEqual(1);
    expect(c.p.stats.smog, 'everyone lives in smog').toBe(1);
    let months = 2;
    while (c.density() > 0 && months < 600) {
      c.tick(STEPS);
      months++;
    }
    expect(c.density(), `heavy smog: the lowest building (after ${months} months)`).toBe(0);
    // it stays low while the smog is there
    c.tick(3 * STEPS);
    expect(c.density()).toBe(0);
    expect(c.why()).toEqual({ stuck: ['smog'], shrink: [] });
    // the smoky plant gone: it grows back
    c.clean();
    let steps = 0;
    while (c.density() < 3 && steps < 5000) {
      c.tick();
      steps++;
    }
    expect(c.density(), 'grown back').toBe(3);
    c.tick(6 * STEPS + 1);
    expect(c.p.stats.smog).toBe(0);
    expect(c.why()).toEqual({ stuck: ['full'], shrink: [] });
  });

  it("leaves a smaller city's homes alone (it still counts its residents in smog)", { timeout: 60_000 }, () => {
    config.routeCheck = false;
    const c = city(Math.max(SMOG_FROM_PEAK, RES_DECLINE_FROM - 1));
    c.tick(100 * STEPS);
    expect(c.density()).toBe(3);
    expect(c.p.stats.smog).toBe(1);
    expect(c.why(), 'not shrinking').toEqual({ stuck: ['full'], shrink: [] });
  });

  it('feels no smog at all below SMOG_FROM_PEAK: no share in the stats', { timeout: 60_000 }, () => {
    config.routeCheck = false;
    const c = city(SMOG_FROM_PEAK - 1);
    c.tick(4 * STEPS);
    expect(c.p.stats.smog).toBeUndefined();
  });
});

describe('homes without a park', () => {
  it('in a big city, grow no taller than FACILITY_PARK_CAP and come down to it', () => {
    const c = city(2_000_000);
    const sim = c.sim as unknown as {
      stepRes(
        x: number,
        y: number,
        v: number,
        served: boolean,
        demand: number,
        civic: boolean,
        noSchool: boolean,
        noPark: boolean,
        shrinkTo?: number,
        parkCap?: boolean,
      ): number;
    };
    const step = (shrinkTo = 3, parkCap = true): void =>
      void sim.stepRes(c.h.x, c.h.y, c.world.get(c.h.x, c.h.y), true, 1, false, false, true, shrinkTo, parkCap);
    // (no smog in a small city's growth: the cap here is the park's)
    (c.sim as unknown as { curPeak: number }).curPeak = 0;
    step(FACILITY_PARK_CAP);
    expect(c.density()).toBe(FACILITY_PARK_CAP);
    for (let k = 0; k < 200; k++) step();
    expect(c.density(), 'no taller without a park').toBe(FACILITY_PARK_CAP);
    // (a smaller city's: as tall as they get)
    for (let k = 0; k < 200; k++) step(3, false);
    expect(c.density()).toBe(3);
  });
});

describe('a home without a park in a city with parks enough elsewhere', () => {
  it('shrinks to FACILITY_PARK_CAP in a big city', { timeout: 60_000 }, () => {
    config.routeCheck = false;
    const c = city(2_000_000);
    c.clean(); // (no smog)
    c.covered();
    const dice = vi.spyOn(Math, 'random').mockReturnValue(0.99);
    c.tick(2);
    dice.mockRestore();
    expect(c.density()).toBe(3);
    expect(c.why()?.shrink).toEqual(['noPark']);
    let months = 0;
    while (c.density() > FACILITY_PARK_CAP && months < 600) {
      c.tick(STEPS);
      months++;
    }
    expect(c.density(), `after ${months} months`).toBe(FACILITY_PARK_CAP);
    c.tick(12 * STEPS);
    expect(c.density(), 'no lower, no taller').toBe(FACILITY_PARK_CAP);
    expect(c.why()?.stuck).toContain('noPark');
    expect(c.why()?.shrink).toEqual([]);
  });

  it("leaves a smaller city's alone", { timeout: 60_000 }, () => {
    config.routeCheck = false;
    const c = city(RES_DECLINE_FROM - 1);
    c.clean();
    c.covered();
    c.tick(100 * STEPS);
    expect(c.density()).toBe(3);
    expect(c.why()).toEqual({ stuck: ['full'], shrink: [] });
  });
});

describe('residents complaining about a missing park or school', () => {
  it(`do so only once more than ${FACILITY_SHOW_WITHOUT * 100}% of homes go without one`, () => {
    const c = city(2_000_000);
    const sim = c.sim as unknown as {
      toasts: { playerId: string; msg: string }[];
      facilityNews(p: unknown, peak: number, school: number, park: number, schoolStrength: number, parkStrength: number, newMonth: boolean): void;
    };
    /** a complaint month (FACILITY_NAG_MONTHS) with these shares of homes covered: did they complain? */
    const complains = (school: number, park: number): boolean => {
      c.p.facilityMonths = FACILITY_NAG_MONTHS - 1;
      sim.toasts.length = 0;
      sim.facilityNews(c.p, 2_000_000, school, park, 1, 1, true);
      const said = (share: number, what: string): string => copy.cityEvents.facilityNews.residentsComplain(inTen(1 - share), what);
      const complaints = [said(school, 'school'), said(park, copy.cityEvents.facilityNews.parkWoodsOrWater)];
      return sim.toasts.some((t) => complaints.includes(t.msg));
    };
    expect(complains(1, 1 - FACILITY_SHOW_WITHOUT + 0.01)).toBe(false);
    expect(complains(1 - FACILITY_SHOW_WITHOUT + 0.01, 1)).toBe(false);
    expect(complains(1, 1 - FACILITY_SHOW_WITHOUT - 0.05)).toBe(true);
    expect(complains(1 - FACILITY_SHOW_WITHOUT - 0.05, 1)).toBe(true);
  });
});
