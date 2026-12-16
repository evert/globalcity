// Worlds the server doesn't have yet are generated when it starts (GENERATE_WORLDS, on unless "0"): the generators in
// tools/src (gen-world, gen-moon, gen-mars, gen-venus) from their public raw data, downloaded as needed into data/raw (the
// Earth's from the terrain-data mirror, tools/fetch-terrain-data.sh; the others' by their generators). They
// are deterministic: the same code makes the same landscape on any machine (checked on the Pi against a dev machine:
// base, elevation, ice and hazards byte for byte). A generator writes into <dir>.generating, renamed into place only
// when it has finished, so a crash halfway never leaves a broken world behind.
//
// A save remembers the landscape it was made on (landscape.sha256 beside world.txt, checkLandscape): a server whose
// world was regenerated differently refuses to start on that save rather than putting every city in the wrong place.
import { spawn, spawnSync } from 'node:child_process';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type { WorldId } from '@globalcity/shared';
import { log, warn } from './util.ts';

/** The commands that make each world (run at the repo root, WORLD_OUT naming the folder to write). */
const GENERATORS: Record<WorldId, string[][]> = {
  earth: [
    ['bash', 'tools/fetch-terrain-data.sh'],
    ['npm', 'run', 'gen:world', '-w', 'tools'],
  ],
  moon: [['npm', 'run', 'gen:moon', '-w', 'tools']],
  mars: [['npm', 'run', 'gen:mars', '-w', 'tools']],
  venus: [['npm', 'run', 'gen:venus', '-w', 'tools']],
};

/** Should missing worlds be generated (GENERATE_WORLDS; the tests turn it off)? */
export const generateWorlds = (): boolean => process.env.GENERATE_WORLDS !== '0';

/** Make world `id` into `dir` now, blocking (the Earth: the game can't start without it). Returns whether it worked. */
export function generateNow(id: WorldId, dir: string, root: string): boolean {
  const tmp = begin(id, dir);
  const t = Date.now();
  for (const cmd of GENERATORS[id]) {
    const r = spawnSync(cmd[0], cmd.slice(1), { cwd: root, env: { ...process.env, WORLD_OUT: tmp }, stdio: 'inherit' });
    if (r.status !== 0) {
      warn(`Generating the ${id} failed (${cmd.join(' ')}: ${r.error?.message ?? `exit ${r.status}`})`);
      return false;
    }
  }
  return finish(id, dir, tmp, t);
}

/** Make world `id` into `dir` in the background (another world: the game starts without it, and adds it when it's
 *  made). Resolves to whether it worked. */
export async function generateLater(id: WorldId, dir: string, root: string): Promise<boolean> {
  const tmp = begin(id, dir);
  const t = Date.now();
  for (const cmd of GENERATORS[id]) {
    const ok = await new Promise<boolean>((resolve) => {
      const p = spawn(cmd[0], cmd.slice(1), { cwd: root, env: { ...process.env, WORLD_OUT: tmp }, stdio: ['ignore', 'pipe', 'pipe'] });
      // (its output in the server's log, a line at a time, marked with the world)
      const relay = (s: NodeJS.ReadableStream) =>
        s.on('data', (d: Buffer) => {
          for (const line of d.toString().split('\n')) if (line.trim()) log(`[gen ${id}] ${line}`);
        });
      relay(p.stdout);
      relay(p.stderr);
      p.on('error', (e) => {
        warn(`Generating the ${id} failed (${cmd.join(' ')}: ${e.message})`);
        resolve(false);
      });
      p.on('exit', (code) => {
        if (code !== 0) warn(`Generating the ${id} failed (${cmd.join(' ')}: exit ${code})`);
        resolve(code === 0);
      });
    });
    if (!ok) return false;
  }
  return finish(id, dir, tmp, t);
}

function begin(id: WorldId, dir: string): string {
  const tmp = `${dir}.generating`;
  fs.rmSync(tmp, { recursive: true, force: true }); // (what a crashed run left)
  log(`Generating the ${id} into ${dir} (first start without it; this takes a while)`);
  return tmp;
}

function finish(id: WorldId, dir: string, tmp: string, t: number): boolean {
  if (!fs.existsSync(path.join(tmp, 'base.bin'))) {
    warn(`Generating the ${id}: no base.bin was written`);
    return false;
  }
  fs.rmSync(dir, { recursive: true, force: true }); // (an empty or partial folder in the way)
  fs.renameSync(tmp, dir);
  log(`Generated the ${id} in ${((Date.now() - t) / 1000).toFixed(0)} s`);
  return true;
}

/**
 * The save in `saveDir` was made on the landscape in `worldDir`: its fingerprint (the SHA-256 of base.bin) is written
 * the first time and checked every start after. Throws if it changed: the save's cities would no longer fit the land.
 */
export function checkLandscape(id: WorldId, worldDir: string, saveDir: string): void {
  const base = path.join(worldDir, 'base.bin');
  if (!fs.existsSync(base)) return; // (a fallback world: nothing to keep)
  const sha = crypto.createHash('sha256').update(fs.readFileSync(base)).digest('hex');
  const file = path.join(saveDir, 'landscape.sha256');
  fs.mkdirSync(saveDir, { recursive: true });
  const was = fs.existsSync(file) ? fs.readFileSync(file, 'utf8').trim() : '';
  if (!was) fs.writeFileSync(file, sha + '\n');
  else if (was !== sha)
    throw new Error(
      `${saveDir} was made on another ${id} landscape (base.bin ${sha.slice(0, 12)}, the save's ${was.slice(0, 12)}): put that world back in ${worldDir}, or start this one with another DATA_DIR`,
    );
}
