// Venus' ground for the server (shared venusground.ts): read from the world's elevation.bin and roughness.bin when it
// boots, with what lies on it (venussites.ts), and sent packed to the clients that open its map (net.ts serveMap).
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { VENUS_H, VENUS_W, packVenusGround, venusGroundMap, type VenusGroundMap } from '@globalcity/shared';
import { VenusSites, namedMountains, squaresOf } from './venussites.ts';
import { timed, warn } from './util.ts';

export class VenusGroundFile {
  /** by landing square */
  readonly map: VenusGroundMap;
  /** where things are on it (null: not Venus' size) */
  readonly sites: VenusSites | null;
  private packed: { raw: Buffer; gz: Buffer; etag: string } | null = null;

  constructor(dir: string, w: number, h: number) {
    const elevation = new Int16Array(w * h);
    const e = read(path.join(dir, 'elevation.bin'), w * h * 2);
    if (e) for (let i = 0; i < elevation.length; i++) elevation[i] = e.readInt16LE(i * 2);
    const rough = read(path.join(dir, 'roughness.bin'), w * h);
    this.map = squaresOf(venusGroundMap(elevation, rough && new Uint8Array(rough), w, h));
    this.sites =
      w === VENUS_W && h === VENUS_H ? timed('venus: what lies where', () => new VenusSites(this.map, namedMountains(path.join(dir, 'places.json')))) : null;
    if (this.sites) this.map.on = this.sites.bits;
  }

  /** As the clients get it (it never changes while the server runs). */
  get file(): { raw: Buffer; gz: Buffer; etag: string } {
    if (!this.packed) {
      const raw = Buffer.from(packVenusGround(this.map));
      this.packed = { raw, gz: zlib.gzipSync(raw, { level: 9 }), etag: `"${crypto.createHash('sha1').update(raw).digest('hex').slice(0, 16)}"` };
    }
    return this.packed;
  }
}

function read(file: string, size: number): Buffer | null {
  if (!fs.existsSync(file)) {
    warn(`${file} not found (docs/world-format.md)`);
    return null;
  }
  const b = fs.readFileSync(file);
  if (b.length !== size) throw new Error(`${file} has ${b.length} bytes, expected ${size}`);
  return b;
}
