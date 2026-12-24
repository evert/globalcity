// A crew's flight home from Mars: the flight out it is the reverse of (marshome.ts), and where it is on a flat map.
import { describe, expect, it } from 'vitest';
import {
  LANDER_UP_MS,
  MARS_ENTRY_MS,
  capsuleDown,
  climbEnd,
  groundLegAt,
  homeEntryMs,
  homeFromMars,
  homeOut,
  homeTime,
  marsEntryStart,
  type FlightInfo,
} from '../src/index.ts';

const T = Date.UTC(2026, 11, 24);
const home = (ms: number): FlightInfo => ({
  ...{ id: 'h', kind: 'marscrew', ownerId: 'a', cityName: 'A', mayor: 'A', color: '#fff', crew: 8 },
  ...{ launchAt: T, arriveAt: T + ms, leaveAt: null, endAt: null, from: { on: 'mars', at: { x: 100, y: 50 } }, to: { on: 'earth', at: { x: 4100, y: 1520 } } },
});

describe.each([2 * 60_000, 5 * 60_000, 30 * 86_400_000])('a crew home from Mars in %i ms', (ms) => {
  const f = home(ms),
    out = homeOut(f);
  it('is a flight out, backwards', () => {
    expect(homeFromMars(f)).toBe(true);
    expect(homeFromMars(out)).toBe(false);
    // (it lifts off as the other lands, and is in orbit as the other leaves it)
    expect(homeTime(f, T)).toBe(out.marsLand!.down);
    expect(homeTime(f, T + LANDER_UP_MS + MARS_ENTRY_MS)).toBe(marsEntryStart(out));
    expect(homeTime(f, f.arriveAt)).toBe(out.launchAt);
    expect(climbEnd(out)).toBeLessThan(out.arriveAt);
    expect(out.arriveAt).toBeLessThanOrEqual(marsEntryStart(out)!);
    expect(homeEntryMs(f)).toBe(climbEnd(out) - out.launchAt);
  });
  it('goes from the map of Mars through space to the sea', () => {
    expect(groundLegAt(f, T + 1000)).toMatchObject({ world: 'mars', way: 'up', x: 100.5, y: 50.5 });
    expect(groundLegAt(f, T + ms / 2 + 5000)?.world).not.toBe('mars');
    const d = capsuleDown(f)!;
    expect(d).toMatchObject({ x: 4100, y: 1520, at: f.arriveAt });
    expect(d.opens).toBeGreaterThan(f.arriveAt - homeEntryMs(f));
    expect(groundLegAt(f, d.opens + 1)).toMatchObject({ world: 'earth', way: 'down' });
  });
});
