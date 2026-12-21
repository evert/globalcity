// The inbox: a mayor's own news (research breakthroughs, milestones, disasters, Moon base news, ...), kept with the
// player so what came while they were away, or faded before they read it, can still be read (the 🔔 in the top bar).
// Only news meant for this mayor: what everyone else hears of another city (its milestones, its disasters, a new
// city) isn't kept, nor passing status (power trade starting, a fire going out). Kept in the save with the player
// (state.json), and bounded, as the server runs for months: the newest INBOX_MAX, none older than INBOX_MAX_AGE_MS.
// Read or not is one time per mayor, `inboxSeen`: what came after it is unread; opening the inbox moves it up.
import { INBOX_REPEAT_MS, type InboxItem, type NewsAt } from '@globalcity/shared';
import type { PlayerRecord } from './players.ts';

export const INBOX_MAX = 50;
/** three weeks (real time) */
export const INBOX_MAX_AGE_MS = 21 * 86_400_000;

/** Drop what is too old, and the oldest past INBOX_MAX; returns whether anything went. */
export function trimInbox(p: PlayerRecord, now = Date.now()): boolean {
  const list = p.inbox;
  if (!list) return false;
  const kept = list.filter((i) => now - i.time < INBOX_MAX_AGE_MS).slice(-INBOX_MAX);
  if (kept.length === list.length) return false;
  if (kept.length) p.inbox = kept;
  else delete p.inbox;
  return true;
}

/** A place as kept (the Earth's without its world, as items from before worlds). */
const atOf = (at: NewsAt): NewsAt => ({ x: at.x, y: at.y, ...(at.world && at.world !== 'earth' ? { world: at.world } : {}) });

/** Put news in p's inbox (the caller marks the players dirty); returns the item as kept. */
export function addToInbox(p: PlayerRecord, news: Omit<InboxItem, 'time'>, now = Date.now()): InboxItem {
  const list = (p.inbox ??= []);
  const last = list[list.length - 1];
  if (last && last.msg === news.msg && now - last.time < INBOX_REPEAT_MS) {
    last.time = now;
    // where it happened this time (a second fire, not the first)
    if (news.at) last.at = atOf(news.at);
    else delete last.at;
    if (news.open) last.open = news.open;
    else delete last.open;
    return last;
  }
  const item: InboxItem = {
    time: now,
    msg: news.msg,
    kind: news.kind,
    ...(news.at ? { at: atOf(news.at) } : {}),
    ...(news.big ? { big: true } : {}),
    ...(news.open ? { open: news.open } : {}),
  };
  list.push(item);
  trimInbox(p, now);
  return item;
}

/** p's inbox as loaded from a save: only well-formed items, bounded. */
export function loadInbox(p: PlayerRecord, now = Date.now()): void {
  if (!Array.isArray(p.inbox)) delete p.inbox;
  else p.inbox = p.inbox.filter((i) => i && Number.isFinite(i.time) && typeof i.msg === 'string' && ['info', 'error', 'success'].includes(i.kind));
  if (!Number.isFinite(p.inboxSeen)) delete p.inboxSeen;
  trimInbox(p, now);
  if (p.inbox?.length === 0) delete p.inbox;
}
