// This browser's mayor: their id and key, kept in localStorage (the game's page, net.ts, and the rover levels' own,
// roveronline.ts).
export interface Identity {
  id?: string;
  token?: string;
  name?: string;
}

export const ID_KEY = 'globalcity.identity';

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
