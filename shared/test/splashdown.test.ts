// A capsule's last way down under its parachutes on the flat map (splash.ts capsuleDown, capsulesNow): when it shows,
// and that the one floating takes over just when and where the one coming down ends.
import { describe, expect, it } from 'vitest';
import {
  ENTRY_H,
  ENTRY_STEPS,
  FLOAT_MS,
  HOME_H,
  HOME_MS,
  MISSIONS,
  capsuleDown,
  capsulesNow,
  nextChutes,
  type FlightInfo,
  type SplashInfo,
  tripOf,
} from '../src/index.ts';

const T = Date.UTC(2026, 11, 15);
const SPOT = { x: 7819, y: 2514 };
const base = { ownerId: 'a', cityName: 'A', mayor: 'A', color: '#fff', crew: 2 };
/** crew from orbit, and a lander flying home from the Moon, at `speed` times the real pace */
const crewed = (speed = 10): FlightInfo => {
  const arriveAt = T + MISSIONS.crewed.flightMs / speed,
    leaveAt = arriveAt + MISSIONS.crewed.stayMs! / speed;
  return { ...base, id: 'c', kind: 'crewed', ...tripOf('crewed', null, SPOT), launchAt: T, arriveAt, leaveAt, endAt: leaveAt + MISSIONS.crewed.homeMs / speed };
};
const homeward = (speed = 10): FlightInfo => ({
  ...base,
  id: 'h',
  kind: 'lander',
  from: { on: 'moon' },
  to: { on: 'earth', at: SPOT },
  launchAt: T,
  arriveAt: T + HOME_MS / speed,
  leaveAt: null,
  endAt: null,
});
const splashOf = (f: FlightInfo): SplashInfo => ({ id: 's', ownerId: 'a', cityName: 'A', color: '#fff', ...SPOT, at: capsuleDown(f)!.at });

describe('a capsule under its parachutes', () => {
  it('opens them for the last third of the re-entry, the same from orbit and from the Moon', () => {
    for (const f of [crewed(), homeward()]) {
      const d = capsuleDown(f)!;
      expect(d).toMatchObject(SPOT);
      expect(d.at).toBe(f.endAt ?? f.arriveAt);
      // (about half a minute at the server's pace)
      expect(d.at - d.opens).toBeCloseTo((ENTRY_H * 3_600_000 * (1 - ENTRY_STEPS.chutes)) / 10, 0);
      expect((d.at - d.opens) / 1000).toBeCloseTo(30.6, 1);
    }
    expect(ENTRY_H / HOME_H).toBeLessThan(0.01);
  });

  it('is only for what comes down at a known spot at sea', () => {
    expect(capsuleDown({ ...crewed(), ...tripOf('crewed') })).toBeNull();
    expect(capsuleDown({ ...homeward(), ...tripOf('lander', SPOT) })).toBeNull(); // (a lander on its way out)
    expect(capsuleDown({ ...crewed(), kind: 'weather', ...tripOf('weather', SPOT), leaveAt: null, endAt: null })).toBeNull();
  });

  it('shows from its parachutes opening, and floats from the splashdown on with no gap and no double', () => {
    for (const f of [crewed(), homeward(), crewed(2000)]) {
      const d = capsuleDown(f)!,
        s = splashOf(f);
      expect(capsulesNow([f], [], d.opens - 1)).toEqual([]);
      expect(capsulesNow([f], [], d.opens)).toEqual([{ ...SPOT, age: d.opens - d.at, down: 0, id: f.id }]);
      const mid = capsulesNow([f], [], (d.opens + d.at) / 2)[0];
      expect(mid.down).toBeCloseTo(0.5, 6);
      // its time has come, the server's list still without it (it looks every few seconds): floating already
      expect(capsulesNow([f], [], d.at)).toEqual([{ ...SPOT, age: 0, down: 1, id: f.id }]);
      expect(capsulesNow([f], [], d.at + 4000)).toEqual([{ ...SPOT, age: 4000, down: 1, id: f.id }]);
      // then the list has it, the flight gone; or both for a moment
      for (const flights of [[], [f]]) expect(capsulesNow(flights, [s], d.at + 5000)).toEqual([{ ...SPOT, age: 5000, down: 1 }]);
      expect(capsulesNow([f], [s], d.at + FLOAT_MS)).toEqual([]);
    }
  });

  it('says when the next parachutes open, so the map can rest till then', () => {
    const a = crewed(),
      b = homeward();
    const first = Math.min(capsuleDown(a)!.opens, capsuleDown(b)!.opens),
      last = Math.max(capsuleDown(a)!.opens, capsuleDown(b)!.opens);
    expect(nextChutes([a, b], T)).toBe(first);
    expect(nextChutes([a, b], first)).toBe(last);
    expect(nextChutes([a, b], last)).toBeNull();
    expect(nextChutes([], T)).toBeNull();
  });
});
