// The bodies of the solar system found in space: one flown to (double-clicked) is named, with its orbit, from then on (globe.ts). Kept
// in this browser (every world's page shares it) and, on the Earth's page, with the mayor on the server, for their
// other devices: the welcome brings the server's list, merged in here, and what only this browser knew goes up.
import type { BodyId } from '@globalcity/shared';
import { PAGE_WORLD } from './pageworld.ts';

const KEY = 'gc.bodiesSeen';

function load(): string[] {
  try {
    const v: unknown = JSON.parse(localStorage.getItem(KEY) ?? '[]');
    return Array.isArray(v) ? v.filter((x): x is string => typeof x === 'string') : [];
  } catch {
    return [];
  }
}
const seen = new Set<string>(load());
function save(): void {
  try {
    localStorage.setItem(KEY, JSON.stringify([...seen]));
  } catch {
    /* private mode: for this visit only */
  }
}
/** sends ids to the server (set once the mayor is welcomed on the Earth's page) */
let send: ((ids: string[]) => void) | null = null;
/** the server keeps them (it said which it had) */
let synced = false;

/** Found already? The Earth and this page's world always are: we live there. */
export const hasSeen = (id: BodyId): boolean => id === 'earth' || id === PAGE_WORLD || seen.has(id);

/** Clicked in space: found, for good. True when it is new. */
export function see(id: BodyId): boolean {
  if (hasSeen(id)) return false;
  seen.add(id);
  save();
  if (synced) send?.([id]);
  return true;
}

/** How to tell the server (main.ts: each world's connection; in step again once its welcome says what it has). */
export function setSeenSender(f: (ids: string[]) => void): void {
  send = f;
  synced = false;
}

/** The welcome's list (absent from old servers and on other worlds' pages: nothing to keep in step with). */
export function syncSeen(server: readonly string[] | undefined): void {
  if (!server) return;
  for (const id of server) seen.add(id);
  save();
  synced = true;
  const mine = [...seen].filter((id) => !server.includes(id));
  if (mine.length) send?.(mine);
}
