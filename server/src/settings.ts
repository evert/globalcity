// Settings an admin changes while the server runs (deploy/pi/admin.sh set <name> <value>, admin.ts), kept in
// <data>/settings.json so a restart keeps them (the tests' runtime settings are config.ts). Each starts from its
// default:
//
//   releaseIdleCities  true: a city is released after ABANDON_FREE_DAYS without a visit, and a small one (fewer than
//                      SMALL_CITY_MAX_ITEMS things built) after SMALL_CITY_RELEASE_MS away (sim.ts); false: never,
//                      e.g. in the last days before a world reset
//   venusLanders       true: a city whose Venus probe has arrived can send landers (shared venus.ts), and gets what they
//                      bring; false: nobody can fly that mission, and it is only shown, locked, while it waits for its
//                      research (launches.ts knows). What a city has of them by then it keeps, and one under way
//                      finishes.
//   solarFlares        true: the Sun's active regions fire flares by themselves (flares.ts: storms, auroras, the Moon's
//                      dose); false: none but those fired by hand (admin.sh flare)
//   sinkholes          true: sinkholes strike by themselves, among the other disasters (disasters.ts); false: only by hand
//                      (the test servers' dialog and dev hook)
//   monsters           true: a monster strikes by itself, far more rarely than the other disasters (disasters.ts); false:
//                      only by hand (admin.sh monster)
import fs from 'node:fs';
import path from 'node:path';
import { log, warn } from './util.ts';

export interface Settings {
  releaseIdleCities: boolean;
  venusLanders: boolean;
  solarFlares: boolean;
  sinkholes: boolean;
  monsters: boolean;
}
const DEFAULTS: Settings = { releaseIdleCities: true, venusLanders: false, solarFlares: false, sinkholes: false, monsters: false };

/** The live settings: read them where they are used. */
export const settings: Settings = { ...DEFAULTS };
let file: string | null = null;

/** Load <dataDir>/settings.json (once, at boot); missing or unreadable means the defaults. */
export function loadSettings(dataDir: string): void {
  file = path.join(dataDir, 'settings.json');
  if (!fs.existsSync(file)) return;
  try {
    const j = JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, unknown>;
    for (const k of Object.keys(DEFAULTS) as (keyof Settings)[]) if (typeof j[k] === 'boolean') settings[k] = j[k];
    if (!settings.releaseIdleCities) log('settings: idle cities are not released (releaseIdleCities off)');
  } catch (e) {
    warn(`Could not read ${file}: ${(e as Error).message}; using the defaults`);
  }
}

/** Change some settings and save them. Returns an error message, changing nothing, if any is unknown or invalid. */
export function updateSettings(patch: Record<string, unknown>): string | null {
  const next: Settings = { ...settings };
  for (const [k, v] of Object.entries(patch)) {
    if (!(k in DEFAULTS)) return `unknown setting ${k} (settings: ${Object.keys(DEFAULTS).join(', ')})`;
    if (typeof v !== 'boolean') return `${k} must be true or false`;
    (next as unknown as Record<string, boolean>)[k] = v;
  }
  Object.assign(settings, next);
  if (file) {
    const tmp = `${file}.tmp`;
    fs.writeFileSync(tmp, JSON.stringify(settings, null, 2) + '\n');
    fs.renameSync(tmp, file);
  }
  log(`settings: ${JSON.stringify(settings)}`);
  return null;
}
