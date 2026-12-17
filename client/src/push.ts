// Web Push sign-up (server/src/notify.ts): the 🔔 in Research, for news of research breakthroughs, and the 🔔 in Missions'
// Active tab, for news of my own missions (pushbell.ts draws them). Both share the browser's one subscription; the
// server knows what it is for.
// In the Android app (a Trusted Web Activity with notification delegation) Chrome asks for Android's notification
// permission and the push arrives as an ordinary notification from the app.

import { copy } from '@globalcity/shared';

export type PushState =
  /** this browser can't do Web Push */
  | 'unsupported'
  /** iPhone/iPad Safari: Web Push only works once the game is added to the home screen */
  | 'ios-install'
  /** the player blocked notifications for the site */
  | 'denied'
  | 'off'
  | 'on';

/** What a device can be told of, each signed up for and off on its own. */
export type PushTopic = 'research' | 'missions';
/** The mayor signing up (their id and key). */
export type PushPlayer = { id?: string; token?: string };
const playerOf = (p?: PushPlayer): object => (p?.id && p.token ? { player: { id: p.id, token: p.token } } : {});
const post = (url: string, body: object): Promise<Response> =>
  fetch(url, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) });

/** The key push subscriptions must be made with (it comes with the world reset time). */
export async function fetchVapidKey(): Promise<string | null> {
  try {
    const r = await fetch('/api/world-reset', { cache: 'no-store' });
    if (!r.ok) return null;
    const j = (await r.json()) as { vapidKey?: unknown };
    return typeof j.vapidKey === 'string' && j.vapidKey ? j.vapidKey : null;
  } catch {
    return null;
  }
}

const isIos = (): boolean => /iPad|iPhone|iPod/.test(navigator.userAgent) || (/Macintosh/.test(navigator.userAgent) && navigator.maxTouchPoints > 1);
const standalone = (): boolean => matchMedia('(display-mode: standalone)').matches || (navigator as { standalone?: boolean }).standalone === true;

/** Which kind of device this is: whether to offer the Android app (ui.ts), and counted in the sign-up numbers. */
export function appKind(): 'android-app' | 'android' | 'ios' | 'desktop' | 'other' {
  if (document.referrer.startsWith('android-app://') || (/Android/.test(navigator.userAgent) && standalone())) return 'android-app';
  if (/Android/.test(navigator.userAgent)) return 'android';
  if (isIos()) return 'ios';
  if (/Windows|Macintosh|Linux|CrOS/.test(navigator.userAgent)) return 'desktop';
  return 'other';
}

const supported = (): boolean => 'serviceWorker' in navigator && 'PushManager' in window && 'Notification' in window;

async function registration(): Promise<ServiceWorkerRegistration | null> {
  if (!supported()) return null;
  try {
    if (!(await navigator.serviceWorker.getRegistration())) await navigator.serviceWorker.register('/sw.js');
    return await navigator.serviceWorker.ready;
  } catch {
    return null;
  }
}

const sameKey = (sub: PushSubscription, vapidKey: string): boolean => {
  const k = sub.options.applicationServerKey;
  if (!k) return true;
  return b64url(new Uint8Array(k)) === vapidKey.replace(/=+$/, '');
};

/** Is this device told of `topic` (the missions: this mayor's)? */
export async function pushState(vapidKey: string, topic: PushTopic, player?: PushPlayer): Promise<PushState> {
  if (!supported()) return isIos() && !standalone() ? 'ios-install' : 'unsupported';
  if (Notification.permission === 'denied') return 'denied';
  const reg = await registration();
  if (!reg) return 'unsupported';
  const sub = await reg.pushManager.getSubscription().catch(() => null);
  if (!sub || Notification.permission !== 'granted' || !sameKey(sub, vapidKey)) return 'off';
  const r = await post('/api/notify/state', { endpoint: sub.endpoint, ...playerOf(player) });
  if (!r.ok) throw new Error(copy.push.pushState.couldNotCheckNotifications);
  return ((await r.json()) as Partial<Record<PushTopic, boolean>>)[topic] ? 'on' : 'off';
}

/** Ask for permission, subscribe and tell the server. Returns the new state, or throws with a message to show. */
export async function enablePush(vapidKey: string, topic: PushTopic, player?: PushPlayer): Promise<PushState> {
  const reg = await registration();
  if (!reg) return 'unsupported';
  const perm = await Notification.requestPermission();
  if (perm === 'denied') return 'denied';
  if (perm !== 'granted') return 'off';
  let sub = await reg.pushManager.getSubscription();
  if (sub && !sameKey(sub, vapidKey)) {
    await sub.unsubscribe().catch(() => false);
    sub = null;
  }
  try {
    sub ??= await reg.pushManager.subscribe({ userVisibleOnly: true, applicationServerKey: fromB64url(vapidKey) });
  } catch {
    throw new Error(copy.push.enablePush.thisBrowserCouldNotSign);
  }
  // with the mayor's id and key the sign-up is theirs (the admin's list names them; the missions are that mayor's)
  const r = await post('/api/notify', { ...sub.toJSON(), app: appKind(), topic, ...playerOf(player) });
  if (!r.ok) throw new Error(copy.push.enablePush.serverCouldNotSaveYour);
  return 'on';
}

/** Sign off from `topic`: the browser's subscription goes with the last of them. Throws with a message to show. */
export async function disablePush(topic: PushTopic): Promise<PushState> {
  const reg = await registration();
  const sub = await reg?.pushManager.getSubscription();
  if (sub) {
    const r = await post('/api/notify/remove', { endpoint: sub.endpoint, topic }).catch(() => null);
    if (!r?.ok) throw new Error(copy.push.disablePush.couldNotTurnNotificationsOff);
    if (!((await r.json()) as { left?: boolean }).left) await sub.unsubscribe().catch(() => false);
  }
  return 'off';
}

function b64url(a: Uint8Array): string {
  let s = '';
  for (const b of a) s += String.fromCharCode(b);
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}
function fromB64url(s: string): Uint8Array<ArrayBuffer> {
  const bin = atob(s.replace(/-/g, '+').replace(/_/g, '/'));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}
