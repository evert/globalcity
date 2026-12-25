// A flight between the Earth and the Moon by route.ts, asked about by its flight hours (lunar.ts) and from the Earth's
// middle, as the tests of it do.
import { ENTRY_H, FLIGHT_H, homeward, missionTimeAt, planRoute, type FlightPlace, type Route, type RouteStretch, type Trip } from '../src/index.ts';

type Vec3 = readonly number[];
export interface MoonFlight extends Trip {
  launchAt: number;
  arriveAt: number;
  r: Route;
  /** the pole of its way round */
  pole: number[];
}
export interface MoonFlightFrom {
  pad?: Vec3 | null;
  splash?: Vec3 | null;
  site?: Vec3 | null;
  clock: (t: number) => number;
}
export function moonFlight(f: Trip & { launchAt: number; arriveAt: number }, o: MoonFlightFrom): MoonFlight {
  const at = { x: 0, y: 0 },
    placed = (p: FlightPlace): FlightPlace => ({ ...p, at });
  const m = { from: placed(f.from), to: placed(f.to), launchAt: f.launchAt, arriveAt: f.arriveAt };
  const r = planRoute(m, { clock: o.clock, spot: (g) => (g.on === 'moon' ? o.site : (o.pad ?? o.splash)) ?? null });
  return { ...m, r, pole: r.plane!.pole };
}
export const lunarTime = (p: MoonFlight, h: number): number => missionTimeAt(p, h);
/** Where it is at flight hour `h` (km from the Earth), the Moon at `moonNow`. */
export function lunarAt(p: MoonFlight, h: number, moonNow: Vec3): number[] {
  const q = p.r.at(lunarTime(p, h));
  return q.centre === 'moon' ? q.p.map((v, i) => v + moonNow[i]) : q.p;
}
export const lunarPole = (p: MoonFlight, h: number): number[] => p.r.at(lunarTime(p, h)).pole;
const COAST_END_HOME = FLIGHT_H.land - FLIGHT_H.tli;
export const lunarCoasting = (p: MoonFlight, h: number): boolean =>
  homeward(p) ? h > FLIGHT_H.land - FLIGHT_H.loi && h < COAST_END_HOME : h >= FLIGHT_H.tli && h < FLIGHT_H.loi;
export function lunarCoastPath(p: MoonFlight, now: number): { flown: number[][]; ahead: number[][] } {
  const v = p.r.path(now),
    coast = (part: readonly RouteStretch[]): number[][] => part.filter((s) => s.leg === 'cross').flatMap((s) => s.pts);
  return { flown: coast(v.flown), ahead: coast(v.ahead) };
}
export const lunarEntry = (p: MoonFlight, h: number): { from: number[]; to: number[]; s: number } | null =>
  p.r.entry && h >= COAST_END_HOME ? { ...p.r.entry, s: Math.min(1, (h - COAST_END_HOME) / ENTRY_H) } : null;
