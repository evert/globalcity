// The Moon generator's own logic (tools/src/gen-moon.ts). Generating the Moon downloads ~250 MB of lunar data, so
// these test the parts that don't: the gazetteer's KMZ and KML, the albedo gap fill and the blur.
import { deflateRawSync } from 'node:zlib';
import { describe, it, expect } from 'vitest';
import { blur, fillGaps, MOON_H, MOON_W, parsePlaces } from '../src/gen-moon.ts';
import { unzipFirst } from '../src/zip.ts';

/** A zip of local file entries only (all unzipFirst reads): method 0 stored, 8 deflated. */
function zip(files: { name: string; data: string; method: 0 | 8 }[]): Buffer {
  return Buffer.concat(
    files.map(({ name, data, method }) => {
      const raw = Buffer.from(data),
        body = method === 8 ? deflateRawSync(raw) : raw,
        head = Buffer.alloc(30);
      head.writeUInt32LE(0x04034b50, 0);
      head.writeUInt16LE(method, 8);
      head.writeUInt32LE(body.length, 18);
      head.writeUInt32LE(raw.length, 22);
      head.writeUInt16LE(Buffer.byteLength(name), 26);
      return Buffer.concat([head, Buffer.from(name), body]);
    }),
  );
}

const placemark = (f: Record<string, string | number>): string =>
  `<Placemark><ExtendedData><SchemaData>${Object.entries(f)
    .map(([k, v]) => `<SimpleData name="${k}">${v}</SimpleData>`)
    .join('')}</SchemaData></ExtendedData></Placemark>`;
const adopted = { approval: 'Adopted by IAU' };

describe('gen-moon', () => {
  it('reads the first matching file from a zip, stored or deflated', () => {
    const z = zip([
      { name: 'doc.txt', data: 'not this', method: 0 },
      { name: 'moon.kml', data: '<kml>deflated</kml>', method: 8 },
      { name: 'other.kml', data: 'later', method: 0 },
    ]);
    expect(unzipFirst(z, /\.kml$/)).toBe('<kml>deflated</kml>');
    expect(unzipFirst(z, /\.txt$/)).toBe('not this');
    expect(() => unzipFirst(z, /\.png$/)).toThrow(/no/);
  });

  it('names places from the gazetteer: adopted names of known kinds, biggest first', () => {
    const kml = [
      placemark({ ...adopted, code: 'AA', clean_name: 'Tycho', center_lon: 348.8, center_lat: -43.3, diameter: 85 }),
      placemark({ ...adopted, code: 'ST', clean_name: 'Statio Tranquillitatis', center_lon: 23.5, center_lat: 0.7, diameter: 0 }),
      placemark({ ...adopted, code: 'ME', clean_name: 'Mare Imbrium', center_lon: -15.6, center_lat: 34.7, diameter: 1146 }),
      placemark({ ...adopted, code: 'AA', clean_name: 'Marco Polo P', center_lon: 1, center_lat: 1, diameter: 9 }), // satellite crater
      placemark({ ...adopted, code: 'XX', clean_name: 'Unknown kind', center_lon: 1, center_lat: 1, diameter: 9 }),
      placemark({ approval: 'Dropped', code: 'AA', clean_name: 'Gone', center_lon: 1, center_lat: 1, diameter: 9 }),
      placemark({ ...adopted, code: 'AA', clean_name: 'O&apos;Day', center_lon: 157.5, center_lat: -30.6, diameter: 71 }),
    ].join('\n');
    const p = parsePlaces(kml);
    expect(p.map((q) => q.name)).toEqual(['Mare Imbrium', 'Tycho', "O'Day", 'Statio Tranquillitatis']);
    expect(p.map((q) => q.kind)).toEqual(['Mare', 'Crater', 'Crater', 'Landing site']);
    // longitude 0..360 east or -180..180, both to x from -180; latitude 90 at the top
    const tycho = p[1];
    expect(tycho.x).toBe(Math.floor(((348.8 - 360 + 180) / 360) * MOON_W));
    expect(tycho.y).toBe(Math.floor(((90 + 43.3) / 180) * MOON_H));
    expect(p[0].x).toBe(Math.floor(((-15.6 + 180) / 360) * MOON_W));
    for (const q of p) {
      expect(q.x).toBeGreaterThanOrEqual(0);
      expect(q.x).toBeLessThan(MOON_W);
      expect(q.y).toBeGreaterThanOrEqual(0);
      expect(q.y).toBeLessThan(MOON_H);
      expect(q.pop).toBeGreaterThan(0);
    }
  });

  it('fills albedo gaps from the west along the row, the mean before any data', () => {
    const a = new Uint8Array(MOON_W * MOON_H);
    a[5] = 100; // row 0
    a[9] = 200;
    a[MOON_W + 3] = 50; // row 1
    const f = fillGaps(a);
    expect(f.length).toBe(MOON_W * MOON_H);
    const mean = (100 + 200 + 50) / 3;
    expect(f[0]).toBeCloseTo(mean);
    expect(f[4]).toBeCloseTo(mean);
    expect([f[5], f[6], f[8], f[9], f[MOON_W - 1]]).toEqual([100, 100, 100, 200, 200]);
    expect(f[MOON_W + 2]).toBeCloseTo(mean); // a new row starts over
    expect(f[MOON_W + 3]).toBe(50);
    expect(f[2 * MOON_W]).toBeCloseTo(mean); // a row without data
  });

  it('blurs wrapping east-west but not north-south', () => {
    const src = new Float32Array(MOON_W * MOON_H);
    src[0] = 9; // the top-left tile
    const b = blur(src, 1);
    // spread over 3 x 3 tiles, the west column wrapped to the east edge; the top row averages over 2 rows only
    expect(b[0]).toBeCloseTo(9 / 3 / 2);
    expect(b[MOON_W - 1]).toBeCloseTo(9 / 3 / 2);
    expect(b[1]).toBeCloseTo(9 / 3 / 2);
    expect(b[MOON_W]).toBeCloseTo(9 / 3 / 3);
    expect(b[2]).toBe(0);
    expect(b[(MOON_H - 1) * MOON_W]).toBe(0); // not wrapped to the bottom row
  });
});
