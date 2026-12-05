// The Moon's surface (sun.ts lunarSurface): hot under a high sun, very cold at night, the change at the terminator
// sharp (no air), and a lunar day of 29.5 Earth days.
import { describe, it, expect } from 'vitest';
import { lunarSurface, lunarSubsolarPoint, LUNAR_DAY_DAYS } from '../src/index.ts';

describe('the Moon’s surface', () => {
  const now = Date.UTC(2026, 11, 5, 12);
  const sub = lunarSubsolarPoint(now);

  it('about 120 °C with the sun overhead, around -170 to -180 °C before dawn', () => {
    const noon = lunarSurface(sub.lat, sub.lon, now);
    expect(noon.sunUp).toBe(true);
    expect(noon.tempC).toBeGreaterThan(110);
    expect(noon.tempC).toBeLessThan(125);
    const dawn = lunarSurface(0, sub.lon - 95, now);
    expect(dawn.sunUp).toBe(false);
    expect(dawn.tempC).toBeLessThan(-170);
    expect(dawn.daysToChange, 'sunrise soon').toBeLessThan(0.6);
  });

  it('just after sunset it is still warmer than before dawn; the poles colder than the equator', () => {
    const dusk = lunarSurface(0, sub.lon + 95, now),
      dawn = lunarSurface(0, sub.lon - 95, now);
    expect(dusk.tempC).toBeGreaterThan(dawn.tempC);
    expect(lunarSurface(70, sub.lon + 180, now).tempC).toBeLessThan(lunarSurface(0, sub.lon + 180, now).tempC);
    expect(dusk.daysToChange + LUNAR_DAY_DAYS / 2, 'a night is half a lunar day').toBeCloseTo(LUNAR_DAY_DAYS, 0);
  });
});
