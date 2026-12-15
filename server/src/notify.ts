// Notifications for the world reset: the reset time, and the players who asked to be told when it happens.
//
// Players subscribe with Web Push (the browser's PushManager; in the Android app Chrome hands the notification to
// the app, so it shows as a normal Android notification). Subscriptions live in an SQLite database next to the save
// directory (<data>/notify.db, so it outlives the world it was made in) together with the VAPID key pair they are
// bound to: a subscription only accepts pushes signed with the key it was made for, so the keys must never change.
// The world reset push carries no payload: the service worker (client/public/sw.js) knows what to say. News for
// everyone signed up (a research breakthrough, sendNotice) carries its text, encrypted for each subscription
// (RFC 8291, encryptPush).
//
//   GET  /api/world-reset          { at: epoch ms | null, vapidKey }
//   POST /api/notify               a PushSubscription's JSON (+ app, + player: { id, token } to link the sign-up to
//                                  that mayor): signs up for the world reset notification; with topic: 'research',
//                                  for research breakthroughs only (the 🔔 in Research); with topic: 'missions', for
//                                  that mayor's own missions (the 🔔 in Missions, Active: player needed)
//   POST /api/notify/state         { endpoint, player }: { research, missions }, what this device is signed up for
//                                  (missions: that mayor's)
//   POST /api/notify/remove        { endpoint }: signs off again, from everything; with a topic ('research' or
//                                  'missions'), from that only: { left: still signed up for something }
// Admin (admin.ts): GET /admin/notify (sign-ups), POST /admin/reset-at { at }, POST /admin/notify-reset.
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import type http from 'node:http';
import { DatabaseSync } from 'node:sqlite';
import { log, warn } from './util.ts';

/** When the world resets unless an admin sets another time: Thursday 3 December 2026, noon in Toronto (EST). */
export const DEFAULT_RESET_AT = Date.parse('2026-12-03T12:00:00-05:00');
export const TOPIC_WORLD_RESET = 'world-reset';
/** Signed up from the Research panel: breakthrough news (sendNotice), never the world reset push. */
export const TOPIC_RESEARCH = 'research';
/** Signed up from Missions only: its mayor's missions (sendMission), never the news for everyone nor the world reset. */
export const TOPIC_MISSIONS = 'missions';
type NewsTopic = typeof TOPIC_RESEARCH | typeof TOPIC_MISSIONS;
/** VAPID "sub": who to contact about these pushes. */
const VAPID_SUBJECT = 'https://globalcity.evertpot.com/';
const MAX_SUBSCRIPTIONS = 200_000;
const SEND_CONCURRENCY = 16;
const APPS = new Set(['android-app', 'android', 'ios', 'desktop', 'other']);

export interface NotifyStats {
  total: number;
  sent: number;
  byApp: Record<string, number>;
  lastDay: number;
}
export interface SendResult {
  sent: number;
  failed: number;
  removed: number;
  skipped: number;
}

const b64url = (b: Buffer): string => b.toString('base64url');

/** A sign-up as the admin sees it. */
export interface SignupRow {
  createdAt: number;
  app: string;
  topic: string;
  playerId: string | null;
  sent: number;
  /** also told of a mayor's missions (1 or 0) */
  missions: number;
}
/** A sign-up to push to. */
interface PushTo {
  endpoint: string;
  p256dh: string | null;
  auth: string | null;
}

/** A push message's text, as the service worker shows it. */
export interface PushNotice {
  title: string;
  body: string;
  url?: string;
  /** notifications with the same tag replace each other on the device */
  tag?: string;
}

/** The push of a mission's news (the mayor's toast `msg`): under `title`, the same words without the emoji, and
 *  without the title said twice. Its flight's news replace each other on the device. */
export function missionNotice(msg: string, push: { title: string; flight: string; url?: string }): PushNotice {
  let body = msg.replace(/^[^\p{L}\p{N}]+/u, '');
  if (body.startsWith(`${push.title} `)) body = body.slice(push.title.length + 1);
  return { title: push.title, body, url: push.url ?? '/', tag: `mission-${push.flight}` };
}

/**
 * Encrypt a push payload for one subscription (RFC 8291 Web Push encryption, RFC 8188 aes128gcm, one record):
 * an ECDH key agreed with the subscription's p256dh key, mixed with its auth secret. `fixed` pins the server's
 * key pair and salt (the RFC's test vector); otherwise both are fresh for every message.
 */
export function encryptPush(payload: Buffer, p256dh: string, auth: string, fixed?: { asPrivate: Buffer; salt: Buffer }): Buffer {
  const uaPublic = Buffer.from(p256dh, 'base64url'),
    authSecret = Buffer.from(auth, 'base64url');
  const ecdh = crypto.createECDH('prime256v1');
  if (fixed) ecdh.setPrivateKey(fixed.asPrivate);
  else ecdh.generateKeys();
  const asPublic = ecdh.getPublicKey();
  const shared = ecdh.computeSecret(uaPublic);
  const salt = fixed?.salt ?? crypto.randomBytes(16);
  const ikm = Buffer.from(crypto.hkdfSync('sha256', shared, authSecret, Buffer.concat([Buffer.from('WebPush: info\0'), uaPublic, asPublic]), 32));
  const cek = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: aes128gcm\0'), 16));
  const nonce = Buffer.from(crypto.hkdfSync('sha256', ikm, salt, Buffer.from('Content-Encoding: nonce\0'), 12));
  const cipher = crypto.createCipheriv('aes-128-gcm', cek, nonce);
  const sealed = Buffer.concat([cipher.update(Buffer.concat([payload, Buffer.from([2])])), cipher.final(), cipher.getAuthTag()]); // 2: the last record
  const rs = Buffer.alloc(4);
  rs.writeUInt32BE(4096);
  return Buffer.concat([salt, rs, Buffer.from([asPublic.length]), asPublic, sealed]);
}

export class Notify {
  private readonly db: DatabaseSync;
  readonly vapidPublic: string;
  private readonly vapidPrivate: crypto.KeyObject;
  private sending = false;
  private sendingNotice = false;

  constructor(
    file: string,
    private readonly allowInsecureEndpoints = false,
  ) {
    fs.mkdirSync(path.dirname(file), { recursive: true });
    this.db = new DatabaseSync(file);
    this.db.exec(`
      CREATE TABLE IF NOT EXISTS settings (key TEXT PRIMARY KEY, value TEXT NOT NULL);
      CREATE TABLE IF NOT EXISTS push_subscriptions (
        endpoint   TEXT PRIMARY KEY,
        topic      TEXT NOT NULL,
        p256dh     TEXT,
        auth       TEXT,
        app        TEXT NOT NULL,
        created_at INTEGER NOT NULL,
        sent_at    INTEGER,
        last_error TEXT
      );
      CREATE INDEX IF NOT EXISTS push_subscriptions_topic ON push_subscriptions (topic);
    `);
    // the mayor who signed up (sign-ups from before this was kept have none)
    const cols = new Set((this.db.prepare('PRAGMA table_info(push_subscriptions)').all() as { name: string }[]).map((c) => c.name));
    if (!cols.has('player_id')) this.db.exec('ALTER TABLE push_subscriptions ADD COLUMN player_id TEXT');
    // the mayor whose missions this device is told of (null: none), whatever else it signed up for (its topic)
    if (!cols.has('missions_for')) this.db.exec('ALTER TABLE push_subscriptions ADD COLUMN missions_for TEXT');
    this.db.exec('CREATE INDEX IF NOT EXISTS push_subscriptions_missions ON push_subscriptions (missions_for)');
    let pub = this.setting('vapid_public'),
      priv = this.setting('vapid_private');
    if (!pub || !priv) {
      const { publicKey, privateKey } = crypto.generateKeyPairSync('ec', { namedCurve: 'prime256v1' });
      const jwk = publicKey.export({ format: 'jwk' });
      pub = b64url(Buffer.concat([Buffer.from([4]), Buffer.from(jwk.x!, 'base64url'), Buffer.from(jwk.y!, 'base64url')]));
      priv = privateKey.export({ format: 'pem', type: 'pkcs8' }).toString();
      this.setSetting('vapid_public', pub);
      this.setSetting('vapid_private', priv);
      log(`notify: new VAPID key pair in ${file}`);
    }
    this.vapidPublic = pub;
    this.vapidPrivate = crypto.createPrivateKey(priv);
  }

  private setting(key: string): string | undefined {
    const row = this.db.prepare('SELECT value FROM settings WHERE key = ?').get(key) as { value: string } | undefined;
    return row?.value;
  }
  private setSetting(key: string, value: string): void {
    this.db.prepare('INSERT INTO settings (key, value) VALUES (?, ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value').run(key, value);
  }

  /** Forget every sign-up and the reset time set by an admin; the VAPID keys stay (devReset). */
  resetForTests(): void {
    this.db.exec(`DELETE FROM push_subscriptions; DELETE FROM settings WHERE key = 'world_reset_at';`);
  }

  /** When the world resets (epoch ms), or null when no reset is planned. */
  get resetAt(): number | null {
    const v = this.setting('world_reset_at');
    if (v === undefined) return DEFAULT_RESET_AT;
    return v === 'none' ? null : Number(v);
  }
  set resetAt(at: number | null) {
    this.setSetting('world_reset_at', at === null ? 'none' : String(at));
  }

  stats(topic = TOPIC_WORLD_RESET): NotifyStats {
    const byApp: Record<string, number> = {};
    for (const r of this.db.prepare('SELECT app, COUNT(*) AS n FROM push_subscriptions WHERE topic = ? GROUP BY app').all(topic) as {
      app: string;
      n: number;
    }[])
      byApp[r.app] = r.n;
    const one = (sql: string, ...a: (string | number)[]): number => (this.db.prepare(sql).get(...a) as { n: number }).n;
    return {
      total: one('SELECT COUNT(*) AS n FROM push_subscriptions WHERE topic = ?', topic),
      sent: one('SELECT COUNT(*) AS n FROM push_subscriptions WHERE topic = ? AND sent_at IS NOT NULL', topic),
      lastDay: one('SELECT COUNT(*) AS n FROM push_subscriptions WHERE topic = ? AND created_at > ?', topic, Date.now() - 86_400_000),
      byApp,
    };
  }

  /** Who is signing up: the id of the mayor whose id and key these are, else null (index.ts sets it). */
  identify: (id: unknown, token: unknown) => string | null = () => null;

  /** Every sign-up, oldest first, without the push addresses (the admin's list). */
  list(): SignupRow[] {
    return this.db
      .prepare(
        'SELECT created_at AS createdAt, app, topic, player_id AS playerId, sent_at IS NOT NULL AS sent, missions_for IS NOT NULL AS missions FROM push_subscriptions ORDER BY created_at, rowid',
      )
      .all() as unknown as SignupRow[];
  }

  /** Store a subscription; an error message if it isn't one. `playerId`: the mayor signing up, if known. A research
   *  sign-up from a browser already signed up for the world reset keeps that sign-up (sendNotice reaches both); one
   *  for missions (its mayor must be known) leaves what the browser was signed up for as it is. */
  subscribe(body: unknown, topic = TOPIC_WORLD_RESET, playerId: string | null = null): string | null {
    const j = body as { endpoint?: unknown; keys?: { p256dh?: unknown; auth?: unknown }; app?: unknown } | null;
    const endpoint = typeof j?.endpoint === 'string' ? j.endpoint : '';
    if (!this.validEndpoint(endpoint)) return 'invalid endpoint';
    const key = (v: unknown): string | null => (typeof v === 'string' && /^[A-Za-z0-9_-]{1,200}={0,2}$/.test(v) ? v : null);
    const app = typeof j?.app === 'string' && APPS.has(j.app) ? j.app : 'other';
    const missions = topic === TOPIC_MISSIONS;
    if (missions && !playerId) return 'unknown mayor';
    const exists = this.db.prepare('SELECT 1 FROM push_subscriptions WHERE endpoint = ?').get(endpoint);
    if (!exists && this.stats(topic).total >= MAX_SUBSCRIPTIONS) return 'too many subscriptions';
    this.db
      .prepare(`INSERT INTO push_subscriptions (endpoint, topic, p256dh, auth, app, created_at, player_id, missions_for) VALUES (?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT (endpoint) DO UPDATE SET ${
        topic === TOPIC_WORLD_RESET
          ? 'topic = excluded.topic, sent_at = NULL, '
          : missions
            ? 'missions_for = excluded.missions_for, '
            : `topic = CASE topic WHEN '${TOPIC_MISSIONS}' THEN excluded.topic ELSE topic END, `
      }p256dh = excluded.p256dh, auth = excluded.auth, app = excluded.app, last_error = NULL,
        player_id = COALESCE(excluded.player_id, player_id)`)
      .run(endpoint, topic, key(j?.keys?.p256dh), key(j?.keys?.auth), app, Date.now(), playerId, missions ? playerId : null);
    return null;
  }

  unsubscribe(endpoint: string): boolean {
    return Number(this.db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ?').run(endpoint).changes) > 0;
  }

  /** Sign off from one thing: the news (research, and the world reset with it) or the missions. A sign-up left with
   *  neither goes. Returns whether it is still signed up for the other. */
  unsubscribeFrom(endpoint: string, topic: NewsTopic): boolean {
    if (topic === TOPIC_MISSIONS) this.db.prepare('UPDATE push_subscriptions SET missions_for = NULL WHERE endpoint = ?').run(endpoint);
    else this.db.prepare('UPDATE push_subscriptions SET topic = ? WHERE endpoint = ?').run(TOPIC_MISSIONS, endpoint);
    this.db.prepare('DELETE FROM push_subscriptions WHERE endpoint = ? AND topic = ? AND missions_for IS NULL').run(endpoint, TOPIC_MISSIONS);
    return !!this.db.prepare('SELECT 1 FROM push_subscriptions WHERE endpoint = ?').get(endpoint);
  }

  /** What a device is signed up for: the news, and mayor `playerId`'s missions. */
  signedUp(endpoint: string, playerId: string | null): { research: boolean; missions: boolean } {
    const r = this.db.prepare('SELECT topic, missions_for AS missionsFor FROM push_subscriptions WHERE endpoint = ?').get(endpoint) as
      | { topic: string; missionsFor: string | null }
      | undefined;
    return { research: !!r && r.topic !== TOPIC_MISSIONS, missions: !!r && r.missionsFor !== null && r.missionsFor === playerId };
  }

  private validEndpoint(s: string): boolean {
    if (s.length > 1024) return false;
    let u: URL;
    try {
      u = new URL(s);
    } catch {
      return false;
    }
    if (u.protocol === 'https:') return true;
    return this.allowInsecureEndpoints && u.protocol === 'http:' && (u.hostname === '127.0.0.1' || u.hostname === 'localhost');
  }

  /** VAPID (RFC 8292) Authorization header for a push service origin. */
  private vapidAuth(audience: string): string {
    const enc = (o: object): string => b64url(Buffer.from(JSON.stringify(o)));
    const unsigned = `${enc({ typ: 'JWT', alg: 'ES256' })}.${enc({ aud: audience, exp: Math.floor(Date.now() / 1000) + 12 * 3600, sub: VAPID_SUBJECT })}`;
    const sig = crypto.sign('sha256', Buffer.from(unsigned), { key: this.vapidPrivate, dsaEncoding: 'ieee-p1363' });
    return `vapid t=${unsigned}.${b64url(sig)}, k=${this.vapidPublic}`;
  }

  /** Push to one endpoint: 'ok', 'gone' (the subscription is dead: delete it) or an error. With `data` (already
   *  encrypted for it) the push carries a payload; `topic` lets a newer push replace one not yet delivered. */
  private async push(endpoint: string, data?: Buffer, topic = 'worldreset'): Promise<'ok' | 'gone' | string> {
    try {
      const headers: Record<string, string> = { authorization: this.vapidAuth(new URL(endpoint).origin), ttl: String(3 * 86_400), urgency: 'high', topic };
      if (data) {
        headers['content-encoding'] = 'aes128gcm';
        headers['content-type'] = 'application/octet-stream';
      }
      const res = await fetch(endpoint, {
        method: 'POST',
        headers,
        body: data ? new Uint8Array(data) : '',
        signal: AbortSignal.timeout(15_000),
      });
      await res.arrayBuffer().catch(() => undefined);
      if (res.ok) return 'ok';
      if (res.status === 404 || res.status === 410) return 'gone';
      return `HTTP ${res.status}`;
    } catch (e) {
      return (e as Error).message || 'network error';
    }
  }

  /** Notify every subscriber of a topic that hasn't been notified yet (or all of them again with `again`). */
  async sendAll(topic = TOPIC_WORLD_RESET, again = false): Promise<SendResult> {
    const result: SendResult = { sent: 0, failed: 0, removed: 0, skipped: 0 };
    if (this.sending) {
      result.skipped = -1;
      return result;
    }
    this.sending = true;
    try {
      const rows = this.db.prepare(`SELECT endpoint FROM push_subscriptions WHERE topic = ?${again ? '' : ' AND sent_at IS NULL'}`).all(topic) as {
        endpoint: string;
      }[];
      result.skipped = again ? 0 : this.stats(topic).sent;
      const markSent = this.db.prepare('UPDATE push_subscriptions SET sent_at = ?, last_error = NULL WHERE endpoint = ?');
      const markFailed = this.db.prepare('UPDATE push_subscriptions SET last_error = ? WHERE endpoint = ?');
      let next = 0;
      const worker = async (): Promise<void> => {
        while (next < rows.length) {
          const { endpoint } = rows[next++];
          const r = await this.push(endpoint);
          if (r === 'ok') {
            markSent.run(Date.now(), endpoint);
            result.sent++;
          } else if (r === 'gone') {
            this.unsubscribe(endpoint);
            result.removed++;
          } else {
            markFailed.run(r.slice(0, 200), endpoint);
            result.failed++;
          }
        }
      };
      await Promise.all(Array.from({ length: Math.min(SEND_CONCURRENCY, rows.length) }, worker));
      log(`notify: ${topic}: ${result.sent} sent, ${result.failed} failed, ${result.removed} expired and removed, ${result.skipped} already notified`);
      return result;
    } finally {
      this.sending = false;
    }
  }

  /**
   * Tell everyone signed up some news (a research breakthrough), for that or the world reset (not those signed up for
   * their missions only): the text goes with the
   * push, encrypted for each subscription. Sign-ups from before the keys were kept are skipped (they could only show
   * the world reset text). The world reset's "sent" marks are left alone. `to`: only the sign-ups of these mayors (a
   * sign-up with no mayor gets none of it).
   */
  async sendNotice(notice: PushNotice, topic = 'news', to?: (playerId: string | null) => boolean): Promise<SendResult> {
    if (this.sendingNotice) return { sent: 0, failed: 0, removed: 0, skipped: -1 };
    this.sendingNotice = true;
    try {
      const rows = this.db
        .prepare('SELECT endpoint, p256dh, auth, player_id AS playerId FROM push_subscriptions WHERE topic <> ?')
        .all(TOPIC_MISSIONS) as unknown as (PushTo & { playerId: string | null })[];
      return await this.deliver(to ? rows.filter((r) => to(r.playerId)) : rows, notice, topic);
    } finally {
      this.sendingNotice = false;
    }
  }

  /** Tell mayor `playerId`'s devices signed up for their missions of one of them (missionNotice), playing or not, as
   *  the research news. Any number at once: a storm can take several mayors' satellites. A newer push of the same
   *  flight replaces one not delivered yet. */
  async sendMission(playerId: string, notice: PushNotice): Promise<SendResult> {
    const rows = this.db.prepare('SELECT endpoint, p256dh, auth FROM push_subscriptions WHERE missions_for = ?').all(playerId) as unknown as PushTo[];
    if (!rows.length) return { sent: 0, failed: 0, removed: 0, skipped: 0 };
    // (a push Topic is at most 32 base64url characters: RFC 8030)
    const topic = crypto
      .createHash('sha256')
      .update(notice.tag ?? 'mission')
      .digest('base64url')
      .slice(0, 32);
    return this.deliver(rows, notice, topic);
  }

  /** Push a notice to these sign-ups, encrypted for each; those whose subscription is dead are deleted. */
  private async deliver(rows: PushTo[], notice: PushNotice, topic: string): Promise<SendResult> {
    const result: SendResult = { sent: 0, failed: 0, removed: 0, skipped: 0 };
    const payload = Buffer.from(JSON.stringify(notice));
    const markFailed = this.db.prepare('UPDATE push_subscriptions SET last_error = ? WHERE endpoint = ?');
    let next = 0;
    const worker = async (): Promise<void> => {
      while (next < rows.length) {
        const { endpoint, p256dh, auth } = rows[next++];
        if (!p256dh || !auth) {
          result.skipped++;
          continue;
        }
        let data: Buffer;
        try {
          data = encryptPush(payload, p256dh, auth);
        } catch {
          result.failed++;
          continue;
        }
        const r = await this.push(endpoint, data, topic);
        if (r === 'ok') result.sent++;
        else if (r === 'gone') {
          this.unsubscribe(endpoint);
          result.removed++;
        } else {
          markFailed.run(r.slice(0, 200), endpoint);
          result.failed++;
        }
      }
    };
    await Promise.all(Array.from({ length: Math.min(SEND_CONCURRENCY, rows.length) }, worker));
    log(`notify: "${notice.title}": ${result.sent} sent, ${result.failed} failed, ${result.removed} expired and removed, ${result.skipped} without keys`);
    return result;
  }

  /** Handle /api/world-reset and /api/notify*. Returns false if the path isn't one of them. */
  handle(req: http.IncomingMessage, res: http.ServerResponse, pathname: string): boolean {
    const reply = (code: number, body: unknown): void => {
      res.writeHead(code, { 'content-type': 'application/json; charset=utf-8', 'cache-control': 'no-store' });
      res.end(JSON.stringify(body));
    };
    if (pathname === '/api/world-reset') {
      if (req.method !== 'GET' && req.method !== 'HEAD') {
        reply(405, { error: 'GET only' });
        return true;
      }
      reply(200, { at: this.resetAt, vapidKey: this.vapidPublic });
      return true;
    }
    if (pathname !== '/api/notify' && pathname !== '/api/notify/remove' && pathname !== '/api/notify/state') return false;
    if (req.method !== 'POST') {
      reply(405, { error: 'POST only' });
      return true;
    }
    let body = '';
    req.on('data', (c) => {
      body += c;
      if (body.length > 4096) {
        reply(413, { error: 'too large' });
        req.destroy();
      }
    });
    req.on('end', () => {
      if (res.headersSent) return;
      let j: unknown;
      try {
        j = JSON.parse(body);
      } catch {
        reply(400, { error: 'invalid JSON' });
        return;
      }
      try {
        const q = j as { endpoint?: unknown; topic?: unknown; player?: { id?: unknown; token?: unknown } } | null;
        const endpoint = typeof q?.endpoint === 'string' ? q.endpoint : '';
        const asked = q?.topic === TOPIC_RESEARCH || q?.topic === TOPIC_MISSIONS ? q.topic : null;
        const mayor = q?.player ? this.identify(q.player.id, q.player.token) : null;
        if (pathname === '/api/notify') {
          const err = this.subscribe(j, asked ?? TOPIC_WORLD_RESET, mayor);
          reply(err ? 400 : 200, err ? { error: err } : { ok: true });
        } else if (pathname === '/api/notify/state') reply(200, this.signedUp(endpoint, mayor));
        else if (asked) reply(200, { ok: true, left: this.unsubscribeFrom(endpoint, asked) });
        else reply(200, { ok: true, removed: this.unsubscribe(endpoint) });
      } catch (e) {
        warn(`notify: ${pathname}: ${(e as Error).message}`);
        reply(500, { error: 'server error' });
      }
    });
    return true;
  }
}
