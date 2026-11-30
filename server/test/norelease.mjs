// The releaseIdleCities setting (settings.ts): with it off, a small city whose mayor is away is not released (nor
// would an idle one be); it is kept in settings.json; turned back on, the release happens as usual.
// Run the server with SMALL_CITY_RELEASE_MS=3000.
import fs from 'node:fs';
import path from 'node:path';
import WebSocket from 'ws';
const PORT = process.env.PORT, WAIT = Number(process.env.SMALL_CITY_RELEASE_MS) || 3000, TICK = Number(process.env.TICK_MS) || 500;
const BASE = `http://127.0.0.1:${PORT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const fail = (m) => { console.log('FAIL:', m); process.exit(1); };
const ok = (c, m) => { if (!c) fail(m); console.log('ok', m); };
const token = fs.readFileSync(path.join(process.env.DATA_DIR, 'admin-token'), 'utf8').trim();
const admin = (method, p, body) => fetch(BASE + p, { method, headers: { 'x-admin-token': token, 'content-type': 'application/json' }, ...(body ? { body: JSON.stringify(body) } : {}) })
  .then(async (r) => ({ status: r.status, body: await r.json() }));

class C {
  constructor(name) { this.name = name; this.unclaims = []; this.spot = null; }
  async connect() {
    this.ws = new WebSocket(`ws://127.0.0.1:${PORT}/ws`);
    this.ws.on('message', (d, bin) => {
      if (bin) return;
      const m = JSON.parse(d.toString());
      if (m.t === 'welcome') { this.id = m.player.id; this.releaseIdle = m.releaseIdleCities; }
      else if (m.t === 'settings') this.releaseIdle = m.releaseIdleCities;
      else if (m.t === 'unclaim') this.unclaims.push(`${m.cx},${m.cy}`);
      else if (m.t === 'freeSpot') this.spot = m;
    });
    await new Promise((r) => this.ws.on('open', r));
    this.send({ t: 'hello', name: this.name });
    while (!this.id) await sleep(20);
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  async settle(cx, cy) {
    this.spot = null; this.send({ t: 'findFree', cx, cy }); while (!this.spot) await sleep(20);
    this.send({ t: 'claim', cx: this.spot.cx, cy: this.spot.cy }); await sleep(300);
    return this.spot;
  }
}

ok((await admin('GET', '/admin/settings')).body.releaseIdleCities === true, 'idle cities are released by default');
const V = new C('Viewer'); await V.connect();
ok(V.releaseIdle === true, 'the welcome says so (the map shows idle cities)');
ok((await admin('POST', '/admin/settings', { releaseIdleCities: 'no' })).status === 400, 'a setting must be true or false');
ok((await admin('POST', '/admin/settings', { nonsense: true })).status === 400, 'an unknown setting is refused');
ok((await admin('POST', '/admin/settings', { releaseIdleCities: false })).body.releaseIdleCities === false, 'the admin turns it off');
ok(JSON.parse(fs.readFileSync(path.join(process.env.DATA_DIR, 'settings.json'), 'utf8')).releaseIdleCities === false, 'kept in settings.json');
await sleep(200);
ok(V.releaseIdle === false, 'and every client is told (the map stops showing idle and abandoned cities)');
V.ws.close();

const W = new C('Watcher'), S = new C('Small');
await W.connect(); await S.connect();
const s = await S.settle(70, 14);
for (let k = 0; k < 3; k++) { S.send({ t: 'build', tool: 'road', x: s.cx * 64 + 10 + k, y: s.cy * 64 + 10 }); await sleep(40); }
await sleep(300);
S.ws.close();
const key = `${s.cx},${s.cy}`;
for (let t0 = Date.now(); Date.now() - t0 < WAIT + 8 * TICK; ) { W.send({ t: 'ping' }); await sleep(TICK); }
ok(!W.unclaims.includes(key), `with the setting off, a small city stays after ${((WAIT + 8 * TICK) / 1000).toFixed(1)} s away`);

ok((await admin('POST', '/admin/settings', { releaseIdleCities: true })).body.releaseIdleCities === true, 'the admin turns it back on');
for (let t0 = Date.now(); Date.now() - t0 < 8 * TICK && !W.unclaims.includes(key); ) { W.send({ t: 'ping' }); await sleep(TICK); }
ok(W.unclaims.includes(key), 'and the small city is released');
W.ws.close();
console.log('PASS');
