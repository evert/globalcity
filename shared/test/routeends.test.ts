// A crew's flight home from Mars, by the same way as any flight between two places (route.ts): on the map of Mars, through
// space, down to the sea, each view taking over where the one before let go.
import { describe, expect, it } from 'vitest';
import {
  BODY,
  ENTRY_STEPS,
  LANDER_UP_MS,
  byRoute,
  moonRun,
  paceOf,
  capsuleDown,
  earthEntryMs,
  flightStage,
  groundLegAt,
  mapUpMs,
  planRoute,
  routeUpAt,
  tripOf,
  type FlightInfo,
  type Trip,
} from '../src/index.ts';

const T = Date.UTC(2026, 11, 24);
const trip: Trip = { from: { on: 'mars', at: { x: 100, y: 50 } }, to: { on: 'earth', at: { x: 4100, y: 1520 } } };
const home = (ms: number): FlightInfo => ({
  ...{ id: 'h', kind: 'marscrew', ownerId: 'a', cityName: 'A', mayor: 'A', color: '#fff', crew: 8 },
  ...{ ...trip, launchAt: T, arriveAt: T + ms, leaveAt: null, endAt: null },
});
const len = (p: readonly number[]): number => Math.hypot(...p);

describe.each([2 * 60_000, 5 * 60_000, 3 * 86_400_000])('a crew home from Mars in %i ms', (ms) => {
  const f = home(ms),
    r = planRoute(f, { clock: (t) => t, spot: (g) => (g.on === 'mars' ? [0.6, 0.8, 0] : [0, 0.6, 0.8]) });
  it('goes from the map of Mars through space to the sea', () => {
    expect(flightStage(f, T + 1000)).toBe('home');
    expect(groundLegAt(f, T + 1000)).toMatchObject({ world: 'mars', way: 'up', x: 100.5, y: 50.5, to: T + LANDER_UP_MS });
    expect(groundLegAt(f, T + ms / 2)).toBeNull();
    const d = capsuleDown(f)!;
    expect(d).toMatchObject({ x: 4100, y: 1520, at: f.arriveAt });
    expect(d.opens).toBeCloseTo(f.arriveAt - earthEntryMs(f) * (1 - ENTRY_STEPS.chutes), 3);
    expect(groundLegAt(f, d.opens + 1)).toMatchObject({ world: 'earth', way: 'down' });
  });
  it('is over its base as the map lets go of it, and climbs from there on without a stop', () => {
    const high = (t: number): number => len(r.at(t).p) - BODY.mars.r;
    const off = T + mapUpMs('mars');
    expect(high(off)).toBeCloseTo(7, 1);
    let was = high(off);
    for (let t = off + 500; t < routeUpAt(f); t += 500) {
      expect(high(t), `${t - off} ms after`).toBeGreaterThan(was + 0.5);
      was = high(t);
    }
    expect(r.when.up).toBeCloseTo(routeUpAt(f), 3);
    expect(r.when.sinks).toBeCloseTo(f.arriveAt - earthEntryMs(f), 3);
  });
});

it('has a Moon probe fly as the landers do, but not as one of them: it is never landed', () => {
  expect(moonRun(tripOf('lander'))).toBe(true);
  expect(moonRun({ from: { on: 'moon' }, to: { on: 'earth' } })).toBe(true);
  expect(moonRun(tripOf('moonprobe'))).toBe(false);
  const probe = paceOf({ ...tripOf('moonprobe'), launchAt: T, arriveAt: T + 3 * 86_400_000 });
  expect(probe.waits).toBe(true);
  expect(probe.cross).toBeDefined();
});

it('goes by planRoute, but for the ways with a tuned one of their own', () => {
  expect(byRoute(trip)).toBe(true);
  expect(byRoute({ from: { on: 'moon' }, to: { on: 'moon' } })).toBe(true);
  expect(byRoute({ from: { on: 'moon' }, to: { on: 'mars' } })).toBe(true);
  expect(byRoute({ from: { on: 'earth' }, to: { on: 'mars' } })).toBe(true);
  expect(byRoute({ from: { round: 'mars' }, to: { round: 'jupiter' } })).toBe(true);
  expect(byRoute({ from: { on: 'moon' }, to: { on: 'earth' } })).toBe(true);
  expect(byRoute(tripOf('lander'))).toBe(true);
  for (const k of ['crewed', 'comms', 'mars', 'marscrew', 'sunprobe', 'moonprobe'] as const) expect(byRoute(tripOf(k)), k).toBe(false);
});
