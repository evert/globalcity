// Mars' sun (sun.ts marsClock, marsSubsolarPoint) against the worked examples of the NASA GISS Mars24 algorithm
// (https://www.giss.nasa.gov/tools/mars24/help/algorithm.html), its night, and its axes among the stars.
import { describe, it, expect } from 'vitest';
import {
  marsClock,
  marsSubsolarPoint,
  nightLevelOn,
  skyFrame,
  skyUnit,
  subsolarPointOn,
  describeLook,
  skinLook,
  groundLook,
  lookIn,
  Biome,
  BASE_BIOME_MASK,
  BIOME_COUNT,
  BIOME_LABELS,
  BIOME_NAMES,
  BIOME_PRECEDENCE,
  GROUND_PALETTES,
  DIRT,
  ROADS,
  mapIndex,
  MAP_PALETTE,
  MAP_PALETTE_SIZE,
  MAP_WATER,
} from '../src/index.ts';

describe('the sun on Mars (Mars24)', () => {
  it('2000-01-06 00:00 UTC: near midnight at the prime meridian', () => {
    const ms = Date.UTC(2000, 0, 6);
    const c = marsClock(ms);
    expect(c.ls).toBeCloseTo(277.18758, 3);
    expect(c.eot).toBeCloseTo(-5.18774, 3);
    expect(c.mst).toBeCloseTo(23.99425, 3);
    const sub = marsSubsolarPoint(ms);
    expect(sub.lon, 'Mars24: 174.726 degrees west').toBeCloseTo(-174.726, 2);
    expect(sub.lat).toBeCloseTo(-25.22825, 3);
  });

  it('2004-01-03 13:46:31 UTC: local true midnight where Spirit was to land', () => {
    const ms = 1073137591000;
    const c = marsClock(ms);
    expect(c.ls).toBeCloseTo(327.32416, 3);
    expect(c.mst).toBeCloseTo(13.16537, 3);
    const sub = subsolarPointOn('mars', ms);
    expect(sub.lon, 'Mars24: 4.705 degrees west').toBeCloseTo(-4.705, 2);
    expect(sub.lat).toBeCloseTo(-13.42065, 3);
    // Gusev, 184.702 W = 175.298 E: the sun is exactly opposite
    const opposite = ((175.298 - sub.lon + 540) % 360) - 180;
    expect(Math.abs(opposite)).toBeCloseTo(180, 1);
  });

  it('the sun goes round once a sol (24 h 39 m 35 s)', () => {
    const t = Date.UTC(2026, 11, 4, 12);
    const a = marsSubsolarPoint(t),
      b = marsSubsolarPoint(t + (24 * 3600 + 39 * 60 + 35) * 1000);
    expect(Math.abs(((b.lon - a.lon + 540) % 360) - 180)).toBeLessThan(0.1);
  });

  it('a short twilight: night by the time the sun is 6 degrees down', () => {
    expect(nightLevelOn('mars', 10)).toBe(0);
    expect(nightLevelOn('mars', 1)).toBe(0);
    expect(nightLevelOn('mars', -3)).toBeGreaterThan(0.3);
    expect(nightLevelOn('mars', -3)).toBeLessThan(0.9);
    expect(nightLevelOn('mars', -6)).toBe(1);
    expect(nightLevelOn('earth', -6), 'still twilight on the Earth').toBeLessThan(1);
  });

  it("Mars' axes among the stars put the sun over the subsolar point", () => {
    for (const ms of [Date.UTC(2000, 0, 6), 1073137591000, Date.UTC(2026, 11, 4, 18)]) {
      const f = skyFrame('mars', ms);
      // the frame is a rotation
      for (let r = 0; r < 3; r++) expect(Math.hypot(f[r * 3], f[r * 3 + 1], f[r * 3 + 2])).toBeCloseTo(1, 6);
      // the sun seen from Mars: opposite Mars' heliocentric place (Mars24 D-2..D-4), ecliptic to equatorial
      const d = ms / 86_400_000 + 2440587.5 - 2451545.0;
      const ls = marsClock(ms).ls;
      const l = ((ls + 85.061 - 0.015 * Math.sin(((71 + 2 * ls) * Math.PI) / 180) - 5.5e-6 * d) * Math.PI) / 180;
      const b = (-(1.8497 - 2.23e-5 * d) * Math.sin(((ls - 144.5 + 2.57e-6 * d) * Math.PI) / 180) * Math.PI) / 180;
      const e = (23.4393 * Math.PI) / 180;
      const ex = -Math.cos(b) * Math.cos(l),
        ey = -Math.cos(b) * Math.sin(l),
        ez = -Math.sin(b);
      const qx = ex,
        qy = ey * Math.cos(e) - ez * Math.sin(e),
        qz = ey * Math.sin(e) + ez * Math.cos(e);
      const ra = (Math.atan2(qy, qx) * 180) / Math.PI,
        dec = (Math.asin(qz) * 180) / Math.PI;
      const s = skyUnit(ra, dec);
      const v = [0, 1, 2].map((r) => f[r * 3] * s[0] + f[r * 3 + 1] * s[1] + f[r * 3 + 2] * s[2]);
      const lat = (Math.asin(v[1]) * 180) / Math.PI,
        lon = (Math.atan2(v[0], v[2]) * 180) / Math.PI;
      const sub = marsSubsolarPoint(ms);
      expect(lat).toBeCloseTo(sub.lat, 0);
      expect(Math.abs(((lon - sub.lon + 540) % 360) - 180)).toBeLessThan(1.5);
    }
  });
});

describe("Mars' ground", () => {
  it('biomes past 15 fit the base byte and a look', () => {
    expect(Biome.PolarCap & BASE_BIOME_MASK).toBe(Biome.PolarCap);
    expect(describeLook(skinLook(Biome.PolarCap, true))).toEqual({ kind: 'skin', biome: Biome.PolarCap, frozen: true });
    expect(describeLook(groundLook(Biome.Rust5, Biome.Rust0, 9))).toEqual({ kind: 'ground', a: Biome.Rust5, b: Biome.Rust0, mask: 9 });
  });

  it('bright dust frays into dark sand at a border; the caps into the dust', () => {
    // a 3x3 block: dust in the middle and to the north, basalt in the south row
    const b = Uint8Array.from([Biome.Rust5, Biome.Rust5, Biome.Rust5, Biome.Rust5, Biome.Rust5, Biome.Rust5, Biome.Rust0, Biome.Rust0, Biome.Rust0]);
    expect(lookIn(b, 3, 4, DIRT)).toBe(groundLook(Biome.Rust5, Biome.Rust0, 2 | 4));
    const c = Uint8Array.from([
      Biome.PolarCap,
      Biome.PolarCap,
      Biome.PolarCap,
      Biome.PolarCap,
      Biome.PolarCap,
      Biome.Rust4,
      Biome.PolarCap,
      Biome.PolarCap,
      Biome.PolarCap,
    ]);
    expect(describeLook(lookIn(c, 3, 4, DIRT))).toMatchObject({ kind: 'ground', a: Biome.PolarCap, b: Biome.Rust4 });
    expect(lookIn(b, 3, 4, ROADS), 'a road takes its own skin').toBe(skinLook(Biome.Rust5, false));
  });

  it('every biome has a palette, a label and its own zoomed-out map colours', () => {
    for (let b = 0; b < BIOME_COUNT; b++) {
      expect(GROUND_PALETTES[b as Biome], `palette ${b}`).toBeDefined();
      expect(BIOME_LABELS[b as Biome], `label ${b}`).toBeTruthy();
      expect(BIOME_PRECEDENCE, `precedence ${b}`).toContain(b);
    }
    expect(BIOME_NAMES.length).toBe(BIOME_COUNT);
    const i = mapIndex(DIRT, Biome.PolarCap);
    expect(i).toBeLessThan(MAP_WATER);
    expect(MAP_PALETTE[i]).toEqual([0xf0, 0xe8, 0xe0]);
    expect(MAP_PALETTE_SIZE).toBeLessThanOrEqual(256);
  });
});
