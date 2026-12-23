// The page the copy is signed off on, served from this machine: every text as the code has it now, with suggested
// rewrites (copy/review/suggestions.txt) beside it. Approvals go straight into copy/approved.json; new words and
// comments into copy/changes.json, for whoever makes them in the code.
//   npm run copy:review              the page, on http://localhost:5250 (PORT picks another)
//   npx tsx tools/src/copyreview.ts todo      the new words and comments waiting in copy/changes.json
//   npx tsx tools/src/copyreview.ts done      after making them: approves the texts that now read as asked, and drops
//                                             what's dealt with, suggestions too
//   npx tsx tools/src/copyreview.ts suggest   after writing new suggestions: records the text each is for
// (not `npm run copy:review -- todo`: that script is `tsx watch`, which never exits)
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import ts from 'typescript';
import { allTexts, approve, readApproved, ROOT, sameText, statusOf, unapprove } from './copy.ts';
import { drops } from './copyshape.ts';
import { askedOnOlder, type Change, readSuggestions, unfit, writeSuggestions } from './suggestions.ts';

const DIR = path.join(ROOT, 'copy/review');
const CHANGES = path.join(ROOT, 'copy/changes.json');

/** The page's screens, in order, and the copy files each takes in; a file not named here gets its own. */
const SCREENS: [name: string, files: string[]][] = [
  ['Welcome and about', ['welcome', 'app', 'static']],
  ['Top bar', ['topbar', 'alerts', 'common', 'statsui', 'state', 'tiles', 'renderer', 'panels', 'worlds']],
  ['Toolbar', ['toolbar']],
  ['Buildings', ['buildings']],
  ['Building rules', ['buildRules']],
  ['Map views', ['overlays', 'charts']],
  ['Query tool', ['query', 'queryServer', 'terrain', 'worlddefs', 'weatherpower', 'cargo']],
  ['Budget, history, energy', ['cityPanels']],
  ['Milestones and research', ['progress', 'science', 'discoveries', 'facilities']],
  ['Mayor, lifeline, monument', ['mayorPanel', 'mayors']],
  ['World stats', ['worldPanel']],
  ['City news', ['cityEvents', 'disasterEvents', 'disasters', 'replies']],
  ['Notifications', ['inbox', 'push', 'pushSettings']],
  ['Missions', ['missions', 'launchEvents']],
  ['Venus', ['venusMissions', 'venus']],
  ['Moon base panels', ['moonPanel']],
  ['Moon modules', ['moonModules', 'moonBuildings', 'lunarlife', 'rover']],
  ['Moon news', ['moonEvents', 'moonreset', 'rescue']],
  ['Moon stats', ['moonStats']],
  ['Space view', ['space', 'sky']],
  ['Cockpit', ['cockpit']],
];

interface PageText {
  key: string;
  /** other places with the same words */
  also: string[];
  screen: string;
  section: string;
  text: string;
  suggestion?: string;
  was?: string;
  /** new words asked for when the text read differently */
  asked?: string;
  note?: string;
  examples?: string[];
  d?: Decision;
}
/** Approved, or to be changed to `n`; a comment alone leaves it open. */
interface Decision {
  s?: 'ok' | 'new';
  n?: string;
  c?: string;
}

const readChanges = (): Record<string, Change> => (fs.existsSync(CHANGES) ? JSON.parse(fs.readFileSync(CHANGES, 'utf8')) : {});
function writeChanges(c: Record<string, Change>): void {
  const sorted = Object.fromEntries(Object.entries(c).sort(([a], [b]) => (a < b ? -1 : 1)));
  fs.writeFileSync(CHANGES, `${JSON.stringify(sorted, null, 2)}\n`);
}

const words = (s: string): string => {
  const w = s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return w[0].toUpperCase() + w.slice(1);
};

/** Every text, the same words once, in the page's order. */
function pageTexts(): PageText[] {
  const approved = readApproved();
  const okWords = new Set(Object.values(approved).map(sameText));
  const suggestions = readSuggestions().list;
  const changes = readChanges();
  const seen = new Map<string, PageText>();
  for (const t of allTexts()) {
    const [file, section] = t.key.split('.');
    let row = seen.get(sameText(t.text));
    if (row) row.also.push(t.key);
    else {
      const status = statusOf(t, approved, okWords);
      row = {
        key: t.key,
        also: [],
        screen: SCREENS.find(([, files]) => files.includes(file))?.[0] ?? words(file),
        section: words(section ?? file),
        text: t.text,
        ...(status === 'changed' ? { was: approved[t.key] } : {}),
        ...(t.note ? { note: t.note } : {}),
        ...(t.examples.length ? { examples: t.examples } : {}),
        ...(status === 'approved' ? { d: { s: 'ok' as const } } : {}),
      };
      seen.set(sameText(t.text), row);
    }
    const suggestion = suggestions.get(t.key);
    if (suggestion && !unfit(suggestion, t.text)) row.suggestion ??= suggestion.text;
    const c = changes[t.key];
    if (c?.new !== undefined && askedOnOlder(c, t.text)) row.asked = c.new;
    else if (c?.new !== undefined) row.d = { ...row.d, s: 'new', n: c.new };
    if (c?.comment) row.d = { ...row.d, c: c.comment };
  }
  const order = SCREENS.map(([name]) => name);
  const rank = (t: PageText): number => (order.includes(t.screen) ? order.indexOf(t.screen) : order.length);
  return [...seen.values()].sort((a, b) => rank(a) - rank(b));
}

/** Choices from the page, by key, each with the words it was made on. Returns the keys whose text reads differently by now. */
function decide(choices: Record<string, { text: string; d: Decision | null }>): string[] {
  const approved = readApproved();
  const rows = new Map(pageTexts().map((t) => [t.key, t]));
  const changes = readChanges();
  const ok: Record<string, string> = {};
  const open: string[] = [];
  const stale: string[] = [];
  for (const [key, { text, d }] of Object.entries(choices)) {
    const row = rows.get(key);
    if (!row || row.text !== text) {
      stale.push(key);
      continue;
    }
    for (const k of [key, ...row.also]) {
      if (d?.s === 'ok') ok[k] = text;
      // (an older wording that was approved stays, to show beside the new one)
      else if (approved[k] !== undefined && sameText(approved[k]) === sameText(text)) open.push(k);
      if (d?.s === 'new' || d?.c) changes[k] = { text, ...(d.s === 'new' ? { new: d.n ?? '' } : {}), ...(d.c ? { comment: d.c } : {}) };
      else delete changes[k];
    }
  }
  writeChanges(changes);
  unapprove(open);
  return [...stale, ...approve(ok).stale];
}

/** After the changes are made in the code: what reads as asked is approved, and what was commented on and changed is dropped. */
function done(): void {
  const now = new Map(allTexts().map((t) => [t.key, t.text]));
  const changes = readChanges();
  const ok: Record<string, string> = {};
  for (const [key, c] of Object.entries(changes)) {
    const text = now.get(key);
    const asked = text !== undefined && c.new !== undefined && sameText(text) === sameText(c.new);
    if (asked) ok[key] = text;
    if (asked ? !c.comment : text === undefined || sameText(text) !== sameText(c.text)) delete changes[key];
    else if (asked) changes[key] = { text, comment: c.comment };
  }
  approve(ok);
  writeChanges(changes);
  // (a suggestion for words the code doesn't have any more, or that it has now)
  const s = readSuggestions();
  const before = s.list.size;
  for (const [key, one] of s.list) if (!['', 'no base'].includes(unfit(one, now.get(key)))) s.list.delete(key);
  writeSuggestions(s);
  console.log(`${Object.keys(ok).length} approved as asked, ${Object.keys(changes).length} still to do, ${before - s.list.size} suggestions dropped`);
}

/** New suggestions, written as "name: text" lines: each gets the text it was written for, or goes when it loses part of it. */
function suggest(): void {
  const now = new Map(allTexts().map((t) => [t.key, t.text]));
  const s = readSuggestions();
  let added = 0;
  for (const [key, one] of s.list) {
    if (one.for !== undefined) continue;
    const why = unfit({ ...one, for: now.get(key) }, now.get(key));
    if (why) {
      console.log(`${key}: dropped (${why})\n  ${one.text}`);
      s.list.delete(key);
    } else {
      one.for = now.get(key);
      added++;
    }
  }
  writeSuggestions(s);
  console.log(`${added} suggestions added, ${s.list.size} in all`);
}

function todo(): void {
  const now = new Map(allTexts().map((t) => [t.key, t.text]));
  for (const [key, c] of Object.entries(readChanges())) {
    const text = now.get(key);
    const lost = c.new !== undefined && text !== undefined ? drops(text, c.new) : [];
    console.log(
      [
        askedOnOlder(c, text) ? `${key}  STALE: asked on older words` : key,
        `  ${askedOnOlder(c, text) ? 'then' : 'now'}: ${c.text}`,
        askedOnOlder(c, text) ? `  now: ${text}` : '',
        text === undefined ? '  now: (gone from the code)' : '',
        c.new !== undefined ? `  new: ${c.new}` : '',
        lost.length ? `  drops: ${lost.join(', ')}` : '',
        c.comment ? `  comment: ${c.comment}` : '',
      ]
        .filter(Boolean)
        .join('\n'),
    );
  }
}

/** copyshape.ts for the page, without its types. */
const shapeJs = (): string =>
  ts.transpileModule(fs.readFileSync(path.join(import.meta.dirname, 'copyshape.ts'), 'utf8'), {
    compilerOptions: { module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022 },
  }).outputText;

function serve(port: number): void {
  const server = http.createServer((req, res) => {
    const send = (status: number, type: string, body: string): void => {
      res.writeHead(status, { 'content-type': `${type}; charset=utf-8`, 'cache-control': 'no-store' }).end(body);
    };
    const { pathname } = new URL(req.url ?? '/', 'http://localhost');
    if (req.method === 'GET' && pathname === '/') return send(200, 'text/html', fs.readFileSync(path.join(DIR, 'index.html'), 'utf8'));
    if (req.method === 'GET' && pathname === '/shape.js') return send(200, 'text/javascript', shapeJs());
    if (req.method === 'GET' && pathname === '/texts') return send(200, 'application/json', JSON.stringify(pageTexts()));
    // (JSON only: another site's page can't send that here)
    if (req.method !== 'POST' || pathname !== '/decide' || req.headers['content-type'] !== 'application/json') return send(404, 'text/plain', 'Not found');
    let body = '';
    req.setEncoding('utf8');
    req.on('data', (part: string) => (body += part));
    req.on('end', () => {
      try {
        send(200, 'application/json', JSON.stringify({ stale: decide(JSON.parse(body)) }));
      } catch (e) {
        console.error(e);
        send(500, 'text/plain', 'Not saved');
      }
    });
  });
  server.listen(port, '0.0.0.0', () => console.log(`Copy review: http://localhost:${port}`));
}

const what = process.argv[2];
if (what === 'todo') todo();
else if (what === 'done') done();
else if (what === 'suggest') suggest();
else serve(Number(process.env.PORT) || 5250);
