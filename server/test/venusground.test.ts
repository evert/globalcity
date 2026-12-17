// Venus' ground on the server (venusground.ts): from its two files, also without the newer of them, and as it is sent.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import zlib from 'node:zlib';
import { afterAll, describe, expect, it } from 'vitest';
import { unpackVenusGround, venusGround } from '@globalcity/shared';
import { VenusGroundFile } from '../src/venusground.ts';

const W = 64,
  H = 32;
const dirs: string[] = [];
const world = (files: Record<string, Uint8Array>): string => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'venusground-'));
  dirs.push(dir);
  for (const [name, b] of Object.entries(files)) fs.writeFileSync(path.join(dir, name), b);
  return dir;
};
afterAll(() => dirs.forEach((d) => fs.rmSync(d, { recursive: true })));
const heights = new Uint8Array(new Int16Array(W * H).fill(-1234).buffer);

describe("Venus' ground", () => {
  it('is read from the world, and sent as it is', () => {
    const g = new VenusGroundFile(world({ 'elevation.bin': heights, 'roughness.bin': new Uint8Array(W * H).fill(4) }), W, H);
    expect(venusGround(g.map, 3, 3)).toMatchObject({ metres: -1230, rough: 4 });
    expect(unpackVenusGround(new Uint8Array(zlib.gunzipSync(g.file.gz)))).toEqual(g.map);
  });
  it('does without roughness.bin', () => {
    const g = new VenusGroundFile(world({ 'elevation.bin': heights }), W, H);
    expect(venusGround(g.map, 3, 3)).toMatchObject({ metres: -1230, rough: 1 });
  });
  it('stops on a file of the wrong size', () => {
    expect(() => new VenusGroundFile(world({ 'elevation.bin': heights, 'roughness.bin': new Uint8Array(9) }), W, H)).toThrow(/9 bytes/);
  });
});
