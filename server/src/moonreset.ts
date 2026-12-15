// The Moon reset (docs/moon-survival.md, "The Moon reset"): the Moon bases from before Moon survival (the `main`
// branch's moonbases.json: no crew, no stocks, a mission per launch) can't be carried over, so the first boot of the
// new code clears them. Every base goes, with what stands on its plot on the Moon (its modules, its lander: the plot
// back to its untouched landscape) and its landers in flight; the Moon's world itself stays. Each mayor whose city
// still stands gets back what their base's launches cost, as a gift from the team (the budget's Gifts line, as the
// admin's grants), and hears of it: in their inbox, a toast on their next visit, and a push if they signed up.
// The Earth's side stays: research, milestones (the Moon base milestone and its museums too), the spaceport, and
// the other missions (launches.ts, which `main` didn't have).
//
// Runs once: it writes DATA_DIR/moon-reset.json, the record of what it did, and moves the old bases to
// DATA_DIR/moonbases-before-reset.json. A boot that finds the marker, or bases in today's format (every base the new
// code saves has `launches`), or none, changes nothing. Called before MoonBases loads the bases (index.ts), so
// none of its own migrations (growOldModules, capWorkers, dropControl, the canisters) ever sees the old ones.
import fs from 'node:fs';
import path from 'node:path';
import { CHUNK, DIRT, clearFootprint, moduleOfKind } from '@globalcity/shared';
import { addToInbox } from './inbox.ts';
import { earn, type Players, type PlayerRecord } from './players.ts';
import type { Notify, PushNotice } from './notify.ts';
import { atomicWrite, type Persist } from './persist.ts';
import type { World } from './world.ts';
import { log, warn } from './util.ts';

/** The record of the reset, in the Earth's save directory: there, the reset is done. */
export const MOON_RESET_FILE = 'moon-reset.json';
/** Where the old bases go (moonbases.json, as `main` left it), for the record. */
export const OLD_BASES_FILE = 'moonbases-before-reset.json';
/** What a lander launch cost on `main` (lunar.ts LAUNCH_COST there, never changed): the only money a base took. */
export const OLD_LAUNCH_COST = 3_000_000;

/** A base as `main` saved it (moonbases.ts BaseRec there): only what the reset needs. */
interface OldBase {
  id: string;
  ownerId: string | null;
  cityName: string;
  mayor: string;
  cx: number | null;
  cy: number | null;
  /** one a launch, landed or on its way */
  missions: unknown[];
  /** (today's bases: launches flown) */
  launches?: number;
}

/** What became of one base. */
export interface ResetBase {
  id: string;
  cityName: string;
  mayor: string;
  ownerId: string | null;
  launches: number;
  refund: number;
  /** refunded and told; else why not */
  refunded: boolean;
  why?: string;
}
export interface MoonResetRecord {
  at: string;
  launchCost: number;
  /** the old bases, as they were */
  backup: string;
  /** Moon plots put back to their landscape */
  plots: number;
  bases: ResetBase[];
}

/** The news, for the inbox and the toast. */
export function resetNews(launches: number, refund: number): string {
  const spent = launches === 1 ? 'its launch' : `its ${launches} launches`;
  return (
    `🌙 Your Moon base was reset for the Moon’s new gameplay, and the $${refund.toLocaleString('en-US')} your city spent on ${spent} is refunded. ` +
    'Bases now have a crew to keep alive, power to keep through the lunar night and ice to mine. ' +
    'To go back, fly a probe and a crewed orbit from your spaceport first.'
  );
}
/** The push notification. */
export function resetPush(launches: number, refund: number): PushNotice {
  return {
    title: 'Your Moon base was reset',
    body: `The Moon has new gameplay. The $${refund.toLocaleString('en-US')} spent on your ${launches === 1 ? 'launch' : `${launches} launches`} is refunded.`,
    url: '/',
    tag: 'moon-reset',
  };
}

/** The bases in `file` if they are `main`'s (any without `launches`), else null: nothing to reset. */
function oldBases(file: string): OldBase[] | null {
  if (!fs.existsSync(file)) return null;
  let list: unknown;
  try {
    list = JSON.parse(fs.readFileSync(file, 'utf8'));
  } catch (e) {
    warn(`Moon reset: could not read ${file}: ${(e as Error).message}; left alone`);
    return null;
  }
  if (!Array.isArray(list)) return null;
  const bases = list.filter((b): b is OldBase => !!b && typeof b === 'object' && typeof (b as OldBase).id === 'string');
  return bases.some((b) => typeof b.launches !== 'number') ? bases : null;
}

/** Why mayor `ownerId` gets no refund (their city is gone), or null. */
function noCity(players: Players, ownerId: string | null): string | null {
  const p = ownerId ? players.players.get(ownerId) : undefined;
  if (!p) return ownerId ? 'its mayor is gone' : 'its city is gone (a monument base)';
  if (p.monument) return 'its city is a monument';
  if (p.chunks.length === 0) return 'its city was abandoned';
  return null;
}

/**
 * The Moon reset, if the bases in `saveDir`/moonbases.json are `main`'s and it hasn't run yet: returns what it did,
 * or null when there was nothing to do. `earth`: the Earth's mayors and save; `moon`: the Moon's world and save (null
 * on a server without one: its bases still go and are refunded); `notify`: the push sender.
 */
export function moonReset(opts: {
  saveDir: string;
  earth: { players: Players; persist: Pick<Persist, 'flush'> };
  moon: { world: World; players?: Pick<Players, 'ownerOf'>; persist: Pick<Persist, 'flush'> } | null;
  notify?: Pick<Notify, 'sendNotice'> | null;
  now?: number;
}): MoonResetRecord | null {
  const { saveDir, earth, moon } = opts;
  const marker = path.join(saveDir, MOON_RESET_FILE);
  if (fs.existsSync(marker)) return null;
  const file = path.join(saveDir, 'moonbases.json');
  const bases = oldBases(file);
  if (!bases) return null;
  const now = opts.now ?? Date.now();
  log(`Moon reset: ${bases.length} base(s) from before Moon survival`);

  // the Moon: every base's plot back to its landscape, and any module standing elsewhere (none should) taken up
  const plots = new Set<string>();
  for (const b of bases) if (Number.isInteger(b.cx) && Number.isInteger(b.cy)) plots.add(`${b.cx},${b.cy}`);
  if (moon) {
    for (const m of moon.world.buildings.list()) {
      if (!moduleOfKind(m.kind)) continue;
      const k = `${Math.floor(m.x / CHUNK)},${Math.floor(m.y / CHUNK)}`;
      if (plots.has(k)) continue;
      const [cx, cy] = k.split(',').map(Number);
      if (!moon.players?.ownerOf(cx, cy)) plots.add(k);
      else {
        const at = moon.world.buildings.at(m.x, m.y)!;
        warn(`Moon reset: a ${m.kind} at ${m.x},${m.y} on a Moon city's plot: taken up, the plot left as it is`);
        clearFootprint(moon.world, { cx: at.x + 1, cy: at.y + 1, w: at.w, h: at.h }, () => DIRT);
      }
    }
    let tiles = 0;
    for (const k of plots) {
      const [cx, cy] = k.split(',').map(Number);
      tiles += moon.world.restoreChunk(cx, cy);
    }
    log(`Moon reset: ${plots.size} plot(s) on the Moon back to their landscape (${tiles} tiles)`);
  } else if (plots.size) warn(`Moon reset: no Moon world on this server: what stands on its ${plots.size} base plot(s) stays in its save`);

  // the refunds and the news
  const done: ResetBase[] = [];
  const told: { p: PlayerRecord; launches: number; refund: number }[] = [];
  for (const b of bases) {
    const launches = typeof b.launches === 'number' ? b.launches : Array.isArray(b.missions) ? b.missions.length : 0;
    const refund = launches * OLD_LAUNCH_COST;
    const rec: ResetBase = { id: b.id, cityName: b.cityName, mayor: b.mayor, ownerId: b.ownerId, launches, refund, refunded: false };
    const why = launches === 0 ? 'no launches' : noCity(earth.players, b.ownerId);
    if (why) {
      rec.why = why;
      log(`Moon reset: ${b.cityName} (${b.mayor}): ${launches} launch(es), no refund: ${why}`);
    } else {
      const p = earth.players.players.get(b.ownerId!)!;
      earn(p, 'gifts', refund);
      const msg = resetNews(launches, refund);
      addToInbox(p, { msg, kind: 'info', big: true }, now);
      p.notice = p.notice ? `${p.notice} ${msg}` : msg;
      rec.refunded = true;
      told.push({ p, launches, refund });
      log(`Moon reset: ${p.cityName} (${p.name}): ${launches} launch(es), $${refund.toLocaleString('en-US')} refunded`);
    }
    done.push(rec);
  }
  earth.players.dirty = true;

  // saved in this order: the refunds and the cleared plots first, then the old bases moved away (from then on, a
  // boot finds nothing to reset), then the record
  earth.persist.flush();
  moon?.persist.flush();
  fs.renameSync(file, path.join(saveDir, OLD_BASES_FILE));
  const record: MoonResetRecord = { at: new Date(now).toISOString(), launchCost: OLD_LAUNCH_COST, backup: OLD_BASES_FILE, plots: plots.size, bases: done };
  atomicWrite(marker, JSON.stringify(record, null, 1));
  log(`Moon reset: done; ${told.length} mayor(s) refunded, the old bases in ${OLD_BASES_FILE}, the record in ${MOON_RESET_FILE}`);

  // the pushes, one mayor after another (sendNotice sends one notice at a time: a busy sender is tried again)
  const notify = opts.notify;
  if (notify && told.length)
    void (async () => {
      for (const t of told)
        for (let tries = 0; tries < 20; tries++) {
          const r = await notify.sendNotice(resetPush(t.launches, t.refund), 'moon-reset', (id) => id === t.p.id);
          if (r.skipped !== -1) break;
          await new Promise((res) => setTimeout(res, 3000));
        }
    })().catch((e: unknown) => warn('Moon reset: push failed:', e));
  return record;
}
