// Mars' surface temperature (sun.ts marsSurface): a rough model, checked against what the rovers' ground sensors
// see near the equator (Curiosity at Gale crater: about 0 °C on an afternoon, -85 °C before dawn) and the polar caps.
import { describe, it, expect } from 'vitest';
import { marsSurface } from '../src/index.ts';

describe("Mars' surface", () => {
  it('an equatorial sol: warmest after noon, coldest before dawn, the local time running a sol', () => {
    const t0 = Date.parse('2026-12-04T00:00:00Z');
    const sol = 88_775_244; // ms
    const samples = Array.from({ length: 96 }, (_, i) => marsSurface(-4.6, 137.4, t0 + (i * sol) / 96)); // Gale crater
    const temps = samples.map((s) => s.tempC);
    const hot = samples[temps.indexOf(Math.max(...temps))],
      cold = Math.min(...temps);
    expect(hot.hour).toBeGreaterThan(12.5);
    expect(hot.hour).toBeLessThan(15.5);
    expect(hot.tempC).toBeGreaterThan(-20);
    expect(hot.tempC).toBeLessThan(35);
    expect(cold).toBeGreaterThan(-100);
    expect(cold).toBeLessThan(-75);
    expect(samples.some((s) => s.sunUp) && samples.some((s) => !s.sunUp)).toBe(true);
    // the clock goes round once
    let turns = 0;
    for (let i = 1; i < samples.length; i++) if (samples[i].hour < samples[i - 1].hour) turns++;
    expect(turns).toBe(1);
  });

  it('never colder than carbon dioxide frost', () => {
    const t0 = Date.parse('2026-12-04T00:00:00Z');
    for (let i = 0; i < 200; i++) {
      const s = marsSurface(-90 + (i % 19) * 10, (i * 37) % 360, t0 + i * 3.7e8);
      expect(s.tempC).toBeGreaterThanOrEqual(148 - 273.15 - 1e-9);
    }
  });
});
