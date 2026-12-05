// Save tile formats (persist.ts): a format 1 save (Micropolis' 16-bit tiles, as every save before format 2 and
// the `main` branch write) still opens, with every flag where it belongs; it is written back as format 2, which
// keeps tile kinds above Micropolis' 1023.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect, beforeAll } from 'vitest';
import { configureWorld, CHUNK, ROADS, FREEZ, WOODS2, ZONEBIT, BULLBIT, BURNBIT, CONDBIT, PWRBIT, ANIMBIT, withoutLook } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players } from '../src/players.ts';
import { Places } from '../src/places.ts';
import { Persist, SAVE_FORMAT, OLD_EARTH_SAVE } from '../src/persist.ts';

const TILES = CHUNK * CHUNK;
// Micropolis' 16-bit flags, as format 1 has them
const OLD = { ZONE: 0x0400, ANIM: 0x0800, BULL: 0x1000, BURN: 0x2000, COND: 0x4000, PWR: 0x8000 };

function open(dir: string): { world: World; persist: Persist } {
  const world = new World();
  const persist = new Persist(world, new Players(world, new Places()), dir, OLD_EARTH_SAVE);
  persist.loadState();
  persist.loadChunks();
  return { world, persist };
}
const tile = (w: World, i: number): number => withoutLook(w.chunkView(1, 0)[i]);

describe('save tile formats', () => {
  let dir: string;
  beforeAll(() => {
    configureWorld(512, 256);
    dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-saveformat-'));
    fs.mkdirSync(path.join(dir, 'chunks'));
    fs.writeFileSync(path.join(dir, 'world.txt'), '512x256\n');
    const buf = Buffer.alloc(TILES * 2);
    buf.writeUInt16LE(ROADS | OLD.BULL, 0);
    buf.writeUInt16LE(FREEZ | OLD.ZONE | OLD.COND | OLD.PWR, 2);
    buf.writeUInt16LE(WOODS2 | OLD.BULL | OLD.BURN | OLD.ANIM, 4);
    fs.writeFileSync(path.join(dir, 'chunks', '1_0.bin'), buf);
  });

  it('opens a format 1 save with every flag in its new place', () => {
    const { world, persist } = open(dir);
    expect(persist.format, 'a save without format.txt is format 1').toBe(1);
    expect(tile(world, 0)).toBe(ROADS | BULLBIT);
    expect(tile(world, 1)).toBe(FREEZ | ZONEBIT | CONDBIT | PWRBIT);
    expect(tile(world, 2)).toBe(WOODS2 | BULLBIT | BURNBIT | ANIMBIT);
    expect(world.dirty.size, 'the old chunk is written back on the next flush').toBe(1);
    persist.flush();
    expect(fs.statSync(path.join(dir, 'chunks', '1_0.bin')).size, 'now 4 bytes a tile').toBe(TILES * 4);
    expect(persist.format).toBe(SAVE_FORMAT);
  });

  it('keeps tile kinds above 1023 in format 2', () => {
    let { world, persist } = open(dir);
    expect(tile(world, 1), 'format 2 reads back the same').toBe(FREEZ | ZONEBIT | CONDBIT | PWRBIT);
    world.set(1 * CHUNK + 5, 0, 1500 | BULLBIT);
    persist.flush();
    ({ world, persist } = open(dir));
    expect(tile(world, 5)).toBe(1500 | BULLBIT);
    expect(tile(world, 0)).toBe(ROADS | BULLBIT);
  });
});
