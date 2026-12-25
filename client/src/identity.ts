// This browser's mayor: their id and key, kept in localStorage (the game's page, net.ts, and the rover levels' own,
// roveronline.ts).
export interface Identity {
  id?: string;
  token?: string;
  name?: string;
}

export const ID_KEY = 'globalcity.identity';

/** Signed out, the page starts over after this long: the message is read by then, and a tab of the browser that made
 *  the new code finds the new key. */
export const SIGNED_OUT_MS = 3000;

/** Set when this browser goes on as another mayor, or with a new key: its other tabs start over with it (else they
 *  would say hello with what they had, and keep the new mayor that makes). */
const SWITCHED_KEY = 'globalcity.switched';

/** Keep `id` as this browser's mayor from now on, in every tab. */
export function switchIdentity(id: Identity): void {
  saveIdentity(id);
  try {
    localStorage.setItem(SWITCHED_KEY, `${Date.now()}`);
  } catch {
    /* ignore */
  }
}

/** Another tab did. */
export function onSwitched(fn: () => void): void {
  if (typeof window !== 'undefined') window.addEventListener('storage', (e) => e.key === SWITCHED_KEY && fn());
}

/** The resume code of the link the page was opened with (#resume=<code>), taken out of the address bar at once. */
export function takeResumeHash(): string | null {
  const m = location.hash.match(/^#resume=(.*)$/);
  if (!m) return null;
  history.replaceState(null, '', location.pathname + location.search);
  return m[1];
}

/** This browser's mayor. */
export function loadIdentity(): Identity {
  // a link that opens the game as a given mayor (#mayor=<id>.<token>): kept like any other identity, and the token
  // taken out of the address bar at once
  const m = location.hash.match(/^#mayor=([\w-]+)\.([\w-]+)$/);
  if (m) {
    const id: Identity = { id: m[1], token: m[2] };
    saveIdentity(id);
    history.replaceState(null, '', location.pathname + location.search);
    return id;
  }
  try {
    const raw = localStorage.getItem(ID_KEY);
    if (raw) {
      const v = JSON.parse(raw);
      if (v && typeof v === 'object') return v as Identity;
    }
  } catch {
    /* ignore */
  }
  return {};
}

export function saveIdentity(id: Identity): void {
  try {
    localStorage.setItem(ID_KEY, JSON.stringify(id));
  } catch {
    /* ignore */
  }
}
