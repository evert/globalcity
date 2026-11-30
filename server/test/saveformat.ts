// Save tile formats (persist.ts): this branch writes format 1 (Micropolis' 16-bit tiles) and stamps the save with
// format.txt; a format 2 save from `next` (kind 0-15, flags 16-21, 4 bytes a tile) still opens, kinds this branch
// doesn't know becoming bare ground, and is written back as format 1. Run with:
//   npm test -w server -- saveformat   (needs no server of its own; see test/run-all.sh)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { CHUNK, ROADS, FREEZ, ZONEBIT, BULLBIT, CONDBIT, PWRBIT } from '@globalcity/shared';
import { World } from '../src/world.ts';
import { Players } from '../src/players.ts';
import { Places } from '../src/places.ts';
import { Persist, SAVE_FORMAT } from '../src/persist.ts';

const fail = (m: string): never => { console.log('FAIL:', m); process.exit(1); };
const ok = (c: boolean, m: string): void => { if (!c) fail(m); console.log('ok', m); };
const TILES = CHUNK * CHUNK;
const NEW = { ZONE: 1 << 16, BULL: 4 << 16, COND: 16 << 16, PWR: 32 << 16 }; // format 2's flags

const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-saveformat-'));
fs.mkdirSync(path.join(dir, 'chunks'));
const buf = Buffer.alloc(TILES * 4);
buf.writeUInt32LE(ROADS | NEW.BULL, 0);
buf.writeUInt32LE(FREEZ | NEW.ZONE | NEW.COND | NEW.PWR, 4);
buf.writeUInt32LE(1500 | NEW.BULL, 8); // a kind only `next` has
fs.writeFileSync(path.join(dir, 'chunks', '1_0.bin'), buf);
fs.writeFileSync(path.join(dir, 'format.txt'), '2\n');

const open = (): { world: World; persist: Persist } => {
  const world = new World();
  const persist = new Persist(world, new Players(world, new Places()), dir);
  persist.loadState();
  persist.loadChunks();
  return { world, persist };
};
let { world, persist } = open();
const at = (i: number): number => world.chunkView(1, 0)[i];
ok(persist.format === 2, 'the save says format 2');
ok(at(0) === (ROADS | BULLBIT), 'a road keeps its flag');
ok(at(1) === (FREEZ | ZONEBIT | CONDBIT | PWRBIT), "a zone centre keeps all its flags in Micropolis' places");
ok(at(2) === 0, "a kind this branch doesn't know is bare ground");
persist.flush();
ok(fs.statSync(path.join(dir, 'chunks', '1_0.bin')).size === TILES * 2, 'written back at 2 bytes a tile');
ok(persist.format === SAVE_FORMAT && SAVE_FORMAT === 1, 'and the save says format 1');
({ world, persist } = open());
ok(at(1) === (FREEZ | ZONEBIT | CONDBIT | PWRBIT), 'format 1 reads back the same');
fs.rmSync(dir, { recursive: true, force: true });
console.log('PASS');
