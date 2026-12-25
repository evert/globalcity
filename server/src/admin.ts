// Admin: client build version tracking and announcements.
//
// Version: the client build writes dist/version.json; we read it at boot and poll it, so a deploy that
// only rebuilds the client (no restart) still tells every connected client to update.
//
// Announcements: POST /admin/announce {msg, minutes?, level?}, POST /admin/clear, GET /admin/status.
// Grants: POST /admin/grant {name | id (prefix), amount}: add cash to one city, live (no restart).
// Reset a city: POST /admin/reset-city {name | id (prefix) | city}: its plots back to the untouched landscape and
// released (graffiti and the like); the mayor starts over as after abandoning, kept off those plots for a while.
// World reset (notify.ts): GET /admin/notify (sign-ups), POST /admin/reset-at {at: ISO date | epoch ms | null},
// POST /admin/notify-reset {again?}: send the "new world is open" notification to everyone who signed up.
// GET /admin/settings, POST /admin/settings {name: value}: server settings (settings.ts), kept across restarts.
// GET /admin/mayors: every mayor, most recently seen first, with the browser they last played from (User-Agent).
// Tell one mayor: POST /admin/tell {name | id (prefix) | city, msg}: into their inbox, and a toast now or on their next visit.
// Build in a city: POST /admin/build {tool, x, y}: one click of a build tool (not the bulldozer) on the Earth, for the
// mayor who owns the plot, free, by the same rules as theirs.
// A solar flare by hand: POST /admin/flare {aim: 'earth' | 'mars' | 'none' | degrees (heliocentric longitude), half?}:
// it flashes now, its storm comes as any flare's (flares.ts; the solarFlares setting fires them by themselves).
// A stronger storm: POST /admin/storm {world: 'earth' (the Moon's too) | 'mars', by}: the one on or coming there takes
// its dose times `by` from now on.
// A sinkhole in a city: POST /admin/sinkhole {name | id (prefix) | city}: opens there now; its mayor has to be online.
// A monster in a city: POST /admin/monster {name | id (prefix) | city}: loose there now (monster.ts); its mayor has to be
// online. By themselves they come with the monsters setting on.
// Only from the machine itself (loopback, and never through the Cloudflare tunnel, which also connects
// from loopback but adds cf-* headers) and with the token in <data dir>/admin-token (created at boot, 0600).
// An asteroid: POST /admin/asteroid {name | id (prefix) | city, minutes?, need?}: one on its way to that city, there in
// `minutes` (2 days), pushed away by `need` rockets (by how many cities can send one). The only way one comes (asteroids.ts).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import type http from 'node:http';
import { log, warn } from './util.ts';
import type { Notify } from './notify.ts';
import { settings, updateSettings } from './settings.ts';
import type { Players } from './players.ts';

export interface Announcement {
  id: string;
  msg: string;
  level: 'info' | 'warn';
  until: number;
}
export type GrantResult = { ok: true; id: string; name: string; cityName: string; funds: number } | { ok: false; error: string };
export type ResetCityResult = { ok: true; id: string; name: string; cityName: string; plots: number; tiles: number } | { ok: false; error: string };
export type TellResult = { ok: true; id: string; name: string; cityName: string; shown: boolean } | { ok: false; error: string };
/** id and name: the mayor credited; absent for a grant to the world's pool alone ({ world: true }) */
export type ScienceResult = { ok: true; id?: string; name?: string; science?: number; pool: number } | { ok: false; error: string };
export type AdminBuildResult = { ok: true; id: string; name: string; cityName: string; msg?: string } | { ok: false; error: string };
export type Who = { id?: string; name?: string; city?: string };
/** the flare fired: its id, where it's aimed, how wide, and the worlds it hits when */
export type FlareResult =
  | { ok: true; id: number; lon: number; half: number; hits: { world: string; start: number; end: number }[] }
  | { ok: false; error: string };

/** the storm made stronger: where, times what, and when it is */
export type StormResult = { ok: true; world: string; by: number; start: number; end: number } | { ok: false; error: string };
/** the asteroid sent: where to, when it is there, the rockets it takes */
export type AsteroidResult = { ok: true; city: string; x: number; y: number; hitsAt: string; need: number } | { ok: false; error: string };

/** the sinkhole opened: in whose city, and where */
export type SinkholeResult = { ok: true; id: string; name: string; cityName: string; x: number; y: number } | { ok: false; error: string };
/** the monster let loose: in whose city, and where it is */
export type MonsterResult = { ok: true; id: string; name: string; cityName: string; x: number; y: number } | { ok: false; error: string };

export class Admin {
  version = '';
  announcement: Announcement | null = null;
  private readonly token: string;
  private readonly versionFile: string;

  constructor(
    clientDist: string,
    dataDir: string,
    private readonly onVersion: (v: string) => void,
    private readonly onAnnounce: (a: Announcement | null) => void,
    private readonly onGrant: (who: { id?: string; name?: string }, amount: number) => GrantResult = () => ({ ok: false, error: 'grants not available' }),
    private readonly notify: Notify | null = null,
    private readonly players: (() => Players) | null = null,
    private readonly onSettings: () => void = () => {},
    private readonly onResetCity: (who: Who) => ResetCityResult = () => ({ ok: false, error: 'resets not available' }),
    private readonly onScience: (who: Who | null, amount: number) => ScienceResult = () => ({ ok: false, error: 'science grants not available' }),
    private readonly onTell: (who: Who, msg: string) => TellResult = () => ({ ok: false, error: 'messages not available' }),
    private readonly onFlare: (aim: 'earth' | 'mars' | 'none' | number, half?: number) => FlareResult = () => ({ ok: false, error: 'flares not available' }),
    private readonly onBuild: (tool: string, x: number, y: number) => AdminBuildResult = () => ({ ok: false, error: 'builds not available' }),
    private readonly onStorm: (world: 'earth' | 'mars', by: number) => StormResult = () => ({ ok: false, error: 'storms not available' }),
    private readonly onAsteroid: (who: Who, ms?: number, need?: number) => AsteroidResult = () => ({ ok: false, error: 'asteroids not available' }),
    private readonly onSinkhole: (who: Who) => SinkholeResult = () => ({ ok: false, error: 'sinkholes not available' }),
    private readonly onMonster: (who: Who) => MonsterResult = () => ({ ok: false, error: 'monsters not available' }),
  ) {
    this.versionFile = path.join(clientDist, 'version.json');
    this.readVersion();
    fs.watchFile(this.versionFile, { interval: 5000 }, () => {
      const before = this.version;
      this.readVersion();
      if (this.version && this.version !== before) {
        log(`client build changed: ${before || '(none)'} -> ${this.version}`);
        this.onVersion(this.version);
      }
    });
    const tokenFile = path.join(dataDir, 'admin-token');
    try {
      this.token = fs.readFileSync(tokenFile, 'utf8').trim();
    } catch {
      this.token = crypto.randomBytes(24).toString('hex');
      fs.mkdirSync(dataDir, { recursive: true });
      fs.writeFileSync(tokenFile, this.token + '\n', { mode: 0o600 });
      log(`admin token written to ${tokenFile}`);
    }
  }

  private readVersion(): void {
    try {
      this.version = String(JSON.parse(fs.readFileSync(this.versionFile, 'utf8')).version ?? '');
    } catch {
      /* no build yet */
    }
  }

  /** Active announcement, or null once it has expired. */
  active(now = Date.now()): Announcement | null {
    if (this.announcement && this.announcement.until <= now) this.announcement = null;
    return this.announcement;
  }

  /** Handle /admin/* requests. Returns false if the path is not an admin path. */
  handle(req: http.IncomingMessage, res: http.ServerResponse, pathname: string): boolean {
    if (!pathname.startsWith('/admin/')) return false;
    const remote = req.socket.remoteAddress ?? '';
    const loopback = remote === '127.0.0.1' || remote === '::1' || remote === '::ffff:127.0.0.1';
    const tunneled = Object.keys(req.headers).some((h) => h.startsWith('cf-'));
    const given = String(req.headers['x-admin-token'] ?? '');
    const ok = loopback && !tunneled && given.length === this.token.length && crypto.timingSafeEqual(Buffer.from(given), Buffer.from(this.token));
    if (!ok) {
      if (loopback && !tunneled) warn(`admin request rejected (bad token) ${req.method} ${pathname}`);
      res.writeHead(404, { 'content-type': 'text/plain' });
      res.end('Not found');
      return true;
    }
    const reply = (code: number, body: unknown) => {
      res.writeHead(code, { 'content-type': 'application/json' });
      res.end(JSON.stringify(body));
    };
    if (req.method === 'GET' && pathname === '/admin/status') {
      reply(200, {
        version: this.version,
        announcement: this.active(),
        worldReset: this.notify ? { at: this.notify.resetAt, signups: this.notify.stats().total } : null,
        settings,
      });
      return true;
    }
    if (pathname === '/admin/settings') {
      if (req.method === 'GET') {
        reply(200, settings);
        return true;
      }
      if (req.method !== 'POST') {
        reply(405, { error: 'GET or POST' });
        return true;
      }
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let j: unknown;
        try {
          j = JSON.parse(body);
        } catch {
          reply(400, { error: 'invalid JSON' });
          return;
        }
        if (!j || typeof j !== 'object') {
          reply(400, { error: 'expected an object of settings' });
          return;
        }
        const err = updateSettings(j as Record<string, unknown>);
        if (!err) this.onSettings(); // tell the clients (they show idle cities only while releases are on)
        reply(err ? 400 : 200, err ? { error: err } : settings);
      });
      return true;
    }
    if (req.method === 'GET' && pathname === '/admin/mayors') {
      const list = [...(this.players?.().players.values() ?? [])]
        .filter((p) => !p.monument)
        .sort((a, b) => b.lastSeen - a.lastSeen)
        .map((p) => ({
          name: p.name,
          city: p.cityName || null,
          id: p.id.slice(0, 8),
          lastSeen: new Date(p.lastSeen).toISOString(),
          population: p.stats.population,
          plots: p.chunks.length,
          userAgent: p.userAgent ?? null,
        }));
      reply(200, { mayors: list });
      return true;
    }
    if (pathname === '/admin/notify' || pathname === '/admin/reset-at' || pathname === '/admin/notify-reset') {
      const notify = this.notify;
      if (!notify) {
        reply(404, { error: 'notifications not available' });
        return true;
      }
      if (req.method === 'GET' && pathname === '/admin/notify') {
        const at = notify.resetAt;
        const mayors = this.players?.().players;
        const signups = notify.list().map((r) => {
          const p = r.playerId ? mayors?.get(r.playerId) : undefined;
          return {
            at: new Date(r.createdAt).toISOString(),
            app: r.app,
            topic: r.topic,
            missions: !!r.missions,
            mayor: p ? p.name : null,
            city: p?.cityName || null,
            id: r.playerId ? r.playerId.slice(0, 8) : null,
          };
        });
        reply(200, { resetAt: at === null ? null : new Date(at).toISOString(), ...notify.stats(), signups });
        return true;
      }
      if (req.method !== 'POST') {
        reply(405, { error: 'POST only' });
        return true;
      }
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let j: { at?: unknown; again?: unknown };
        try {
          j = body.trim() ? JSON.parse(body) : {};
        } catch {
          reply(400, { error: 'invalid JSON' });
          return;
        }
        if (pathname === '/admin/reset-at') {
          const at = j.at === null || j.at === 'none' ? null : typeof j.at === 'number' ? j.at : typeof j.at === 'string' ? Date.parse(j.at) : NaN;
          if (at !== null && !Number.isFinite(at)) {
            reply(400, { error: 'at must be an ISO date (with time zone), epoch ms, or null/"none"' });
            return;
          }
          notify.resetAt = at;
          log(`admin: world reset ${at === null ? 'cleared' : `set to ${new Date(at).toISOString()}`}`);
          reply(200, { ok: true, resetAt: at === null ? null : new Date(at).toISOString() });
          return;
        }
        log(`admin: sending the world reset notification${j.again === true ? ' (again, to everyone)' : ''}`);
        notify.sendAll(undefined, j.again === true).then(
          (r) => reply(r.skipped < 0 ? 409 : 200, r.skipped < 0 ? { error: 'already sending' } : { ok: true, ...r }),
          (e: Error) => reply(500, { error: e.message }),
        );
      });
      return true;
    }
    if (req.method === 'POST' && pathname === '/admin/clear') {
      this.announcement = null;
      this.onAnnounce(null);
      log('admin: announcement cleared');
      reply(200, { ok: true });
      return true;
    }
    if (req.method === 'POST' && pathname === '/admin/announce') {
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 8192) req.destroy();
      });
      req.on('end', () => {
        let j: { msg?: unknown; minutes?: unknown; level?: unknown };
        try {
          j = JSON.parse(body);
        } catch {
          reply(400, { error: 'invalid JSON' });
          return;
        }
        const msg =
          typeof j.msg === 'string'
            ? j.msg
                .replace(/[\u0000-\u001f]/g, ' ')
                .trim()
                .slice(0, 280)
            : '';
        if (!msg) {
          reply(400, { error: 'msg required' });
          return;
        }
        const minutes = typeof j.minutes === 'number' && j.minutes > 0 ? Math.min(j.minutes, 7 * 24 * 60) : 60;
        const level = j.level === 'warn' ? 'warn' : 'info';
        this.announcement = { id: crypto.randomBytes(6).toString('hex'), msg, level, until: Date.now() + minutes * 60_000 };
        log(`admin: announcement (${level}, ${minutes} min): ${msg}`);
        this.onAnnounce(this.announcement);
        reply(200, { ok: true, announcement: this.announcement });
      });
      return true;
    }
    if (req.method === 'POST' && pathname === '/admin/grant') {
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let j: { id?: unknown; name?: unknown; amount?: unknown };
        try {
          j = JSON.parse(body);
        } catch {
          reply(400, { error: 'invalid JSON' });
          return;
        }
        const amount = j.amount;
        if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0 || amount > 10_000_000) {
          reply(400, { error: 'amount must be a whole number from 1 to 10,000,000' });
          return;
        }
        const who = { id: typeof j.id === 'string' ? j.id : undefined, name: typeof j.name === 'string' ? j.name : undefined };
        if (!who.id && !who.name) {
          reply(400, { error: 'name or id required' });
          return;
        }
        const r = this.onGrant(who, amount);
        if (r.ok) log(`admin: granted $${amount} to ${r.name} (${r.id.slice(0, 8)}, ${r.cityName || 'no city'}); funds now $${r.funds}`);
        reply(r.ok ? 200 : 400, r);
      });
      return true;
    }
    if (req.method === 'POST' && pathname === '/admin/science') {
      // science into the world's research pool, credited to one mayor (the contributors list), or to nobody ({ world: true })
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let j: { id?: unknown; name?: unknown; amount?: unknown; world?: unknown };
        try {
          j = JSON.parse(body);
        } catch {
          reply(400, { error: 'invalid JSON' });
          return;
        }
        const amount = j.amount;
        if (typeof amount !== 'number' || !Number.isInteger(amount) || amount <= 0 || amount > 10_000_000) {
          reply(400, { error: 'amount must be a whole number from 1 to 10,000,000' });
          return;
        }
        const who = j.world === true ? null : { id: typeof j.id === 'string' ? j.id : undefined, name: typeof j.name === 'string' ? j.name : undefined };
        if (who && !who.id && !who.name) {
          reply(400, { error: 'name, id or world required' });
          return;
        }
        const r = this.onScience(who, amount);
        if (r.ok) log(`admin: ${amount} science from ${r.name && r.id ? `${r.name} (${r.id.slice(0, 8)})` : 'the world'}; pool now ${r.pool}`);
        reply(r.ok ? 200 : 400, r);
      });
      return true;
    }
    if (req.method === 'POST' && pathname === '/admin/flare') {
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let j: { aim?: unknown; half?: unknown };
        try {
          j = JSON.parse(body);
        } catch {
          reply(400, { error: 'invalid JSON' });
          return;
        }
        const aim = j.aim === 'earth' || j.aim === 'mars' || j.aim === 'none' ? j.aim : typeof j.aim === 'number' && Number.isFinite(j.aim) ? j.aim : null;
        if (aim === null) {
          reply(400, { error: "aim must be 'earth', 'mars', 'none' or a longitude in degrees" });
          return;
        }
        const half = j.half === undefined ? undefined : typeof j.half === 'number' && j.half > 0 && j.half <= 180 ? j.half : null;
        if (half === null) {
          reply(400, { error: 'half must be a number of degrees from 1 to 180' });
          return;
        }
        const r = this.onFlare(aim, half);
        if (r.ok)
          log(`admin: solar flare #${r.id} at ${r.lon}°, ${r.half}° each side${r.hits.length ? `, hits ${r.hits.map((h) => h.world).join(', ')}` : ''}`);
        reply(r.ok ? 200 : 400, r);
      });
      return true;
    }
    if (req.method === 'POST' && (pathname === '/admin/sinkhole' || pathname === '/admin/monster')) {
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let j: { id?: unknown; name?: unknown; city?: unknown };
        try {
          j = JSON.parse(body);
        } catch {
          reply(400, { error: 'invalid JSON' });
          return;
        }
        const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
        const who = { id: str(j.id), name: str(j.name), city: str(j.city) };
        if (!who.id && !who.name && !who.city) {
          reply(400, { error: 'city, name or id required' });
          return;
        }
        const monster = pathname === '/admin/monster';
        const r = monster ? this.onMonster(who) : this.onSinkhole(who);
        if (r.ok) log(`admin: a ${monster ? 'monster' : 'sinkhole'} in ${r.cityName || 'the city'} of ${r.name} (${r.id.slice(0, 8)}) at ${r.x},${r.y}`);
        reply(r.ok ? 200 : 400, r);
      });
      return true;
    }
    if (req.method === 'POST' && pathname === '/admin/storm') {
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let j: { world?: unknown; by?: unknown };
        try {
          j = JSON.parse(body);
        } catch {
          reply(400, { error: 'invalid JSON' });
          return;
        }
        if (j.world !== 'earth' && j.world !== 'mars') {
          reply(400, { error: "world must be 'earth' or 'mars'" });
          return;
        }
        if (typeof j.by !== 'number' || !(j.by >= 0.1 && j.by <= 10)) {
          reply(400, { error: 'by must be a number from 0.1 to 10' });
          return;
        }
        const r = this.onStorm(j.world, j.by);
        if (r.ok) log(`admin: the storm at ${r.world} is ${r.by} times as strong`);
        reply(r.ok ? 200 : 400, r);
      });
      return true;
    }
    if (req.method === 'POST' && pathname === '/admin/asteroid') {
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let j: { id?: unknown; name?: unknown; city?: unknown; minutes?: unknown; need?: unknown } | null;
        try {
          j = JSON.parse(body);
        } catch {
          reply(400, { error: 'invalid JSON' });
          return;
        }
        const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);
        const who: Who = { id: str(j?.id), name: str(j?.name), city: str(j?.city) };
        if (!who.id && !who.name && !who.city) {
          reply(400, { error: 'name, id or city required' });
          return;
        }
        const { minutes, need } = j!;
        if (minutes !== undefined && !(typeof minutes === 'number' && minutes >= 1 && minutes <= 30 * 1440)) {
          reply(400, { error: 'minutes must be a number from 1 to 43,200 (30 days)' });
          return;
        }
        if (need !== undefined && !(Number.isInteger(need) && (need as number) >= 1 && (need as number) <= 50)) {
          reply(400, { error: 'need must be a whole number from 1 to 50' });
          return;
        }
        const r = this.onAsteroid(who, minutes === undefined ? undefined : minutes * 60_000, need as number | undefined);
        if (r.ok) log(`admin: an asteroid on its way to ${r.city}, there ${r.hitsAt}`);
        reply(r.ok ? 200 : 400, r);
      });
      return true;
    }
    if (req.method === 'POST' && pathname === '/admin/build') {
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let j: { tool?: unknown; x?: unknown; y?: unknown } | null;
        try {
          j = JSON.parse(body);
        } catch {
          reply(400, { error: 'invalid JSON' });
          return;
        }
        const { tool, x, y } = j ?? {};
        if (typeof tool !== 'string' || !Number.isInteger(x) || !Number.isInteger(y)) {
          reply(400, { error: 'tool, and x and y as whole numbers, required' });
          return;
        }
        const r = this.onBuild(tool, x as number, y as number);
        if (r.ok) log(`admin: built ${tool} at ${x},${y} for ${r.name} (${r.id.slice(0, 8)}, ${r.cityName || 'no city'})`);
        reply(r.ok ? 200 : 400, r);
      });
      return true;
    }
    if (req.method === 'POST' && pathname === '/admin/tell') {
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let j: { id?: unknown; name?: unknown; city?: unknown; msg?: unknown };
        try {
          j = JSON.parse(body);
        } catch {
          reply(400, { error: 'invalid JSON' });
          return;
        }
        const msg = typeof j.msg === 'string' ? j.msg.trim() : '';
        if (!msg || msg.length > 500) {
          reply(400, { error: 'msg must be 1 to 500 characters' });
          return;
        }
        const str = (v: unknown): string | undefined => (typeof v === 'string' && v ? v : undefined);
        const who = { id: str(j.id), name: str(j.name), city: str(j.city) };
        if (!who.id && !who.name && !who.city) {
          reply(400, { error: 'name, id or city required' });
          return;
        }
        const r = this.onTell(who, msg);
        if (r.ok) log(`admin: told ${r.name} (${r.id.slice(0, 8)}, ${r.cityName || 'no city'}) ${r.shown ? 'now' : 'for their next visit'}: ${msg}`);
        reply(r.ok ? 200 : 400, r);
      });
      return true;
    }
    if (req.method === 'POST' && pathname === '/admin/reset-city') {
      let body = '';
      req.on('data', (c) => {
        body += c;
        if (body.length > 4096) req.destroy();
      });
      req.on('end', () => {
        let j: { id?: unknown; name?: unknown; city?: unknown };
        try {
          j = JSON.parse(body);
        } catch {
          reply(400, { error: 'invalid JSON' });
          return;
        }
        const str = (v: unknown): string | undefined => (typeof v === 'string' && v.trim() ? v : undefined);
        const who: Who = { id: str(j.id), name: str(j.name), city: str(j.city) };
        if (!who.id && !who.name && !who.city) {
          reply(400, { error: 'name, id or city required' });
          return;
        }
        const r = this.onResetCity(who);
        if (r.ok) log(`admin: reset ${r.cityName || 'the city'} of ${r.name} (${r.id.slice(0, 8)}): ${r.plots} plot(s), ${r.tiles} tile(s) restored`);
        reply(r.ok ? 200 : 400, r);
      });
      return true;
    }
    reply(404, { error: 'unknown admin action' });
    return true;
  }
}
