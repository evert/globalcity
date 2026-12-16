// The page the copy is reviewed on, a round at a time: what needs a pass, with suggested rewrites beside it.
//   npx tsx tools/src/copyreview.ts build 1         copy/review/round1.txt (suggestions) -> round1.json, the page's data
//   npx tsx tools/src/copyreview.ts read 1 docs.json  the decisions made on the page (its db, collection round1) ->
//                                                   approvals in copy/approved.json, and the rewrites still to make
// The page is copy/review/index.html with round<N>.json beside it as texts.json. Run read again once the rewrites are in.
import { createHash } from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { allTexts, approve, readApproved, ROOT, sameText, statusOf } from './copy.ts';

const DIR = path.join(ROOT, 'copy/review');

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
  ['Moon base panels', ['moonPanel']],
  ['Moon modules', ['moonModules', 'moonBuildings', 'lunarlife', 'rover']],
  ['Moon news', ['moonEvents', 'moonreset']],
  ['Moon stats', ['moonStats']],
  ['Space view', ['space', 'sky']],
  ['Cockpit', ['cockpit']],
];

export interface PageText {
  id: string;
  key: string;
  /** other places with the same words */
  also: string[];
  screen: string;
  section: string;
  text: string;
  suggestion?: string;
  was?: string;
  note?: string;
  examples?: string[];
}

const sha = (s: string): string => createHash('sha1').update(s).digest('hex').slice(0, 10);
const words = (s: string): string => {
  const w = s.replace(/([a-z])([A-Z])/g, '$1 $2').toLowerCase();
  return w[0].toUpperCase() + w.slice(1);
};

/** "## file.section" then "name: text" lines ("-": the section is the text). */
function readSuggestions(round: string): Map<string, string> {
  const out = new Map<string, string>();
  const file = path.join(DIR, `round${round}.txt`);
  let section = '';
  for (const line of fs.existsSync(file) ? fs.readFileSync(file, 'utf8').split('\n') : []) {
    if (line.startsWith('## ')) section = line.slice(3).trim();
    else if (line.trim()) {
      const at = line.indexOf(': ');
      const name = line.slice(0, at);
      out.set(name === '-' ? section : `${section}.${name}`, line.slice(at + 2));
    }
  }
  return out;
}

function build(round: string): void {
  const approved = readApproved();
  const suggestions = readSuggestions(round);
  const texts = allTexts();
  for (const key of suggestions.keys()) if (!texts.some((t) => t.key === key)) throw new Error(`round${round}.txt: no text ${key}`);
  const seen = new Map<string, PageText>();
  for (const t of texts) {
    const status = statusOf(t, approved);
    if (status === 'approved') continue;
    const [file, section] = t.key.split('.');
    const suggestion = suggestions.get(t.key);
    const same = `${sameText(t.text)}\n${suggestion ?? ''}`;
    const first = seen.get(same);
    if (first) {
      first.also.push(t.key);
      continue;
    }
    seen.set(same, {
      id: `t${sha(t.key)}`,
      key: t.key,
      also: [],
      screen: SCREENS.find(([, files]) => files.includes(file))?.[0] ?? words(file),
      section: words(section),
      text: t.text,
      ...(suggestion && suggestion !== t.text ? { suggestion } : {}),
      ...(status === 'changed' ? { was: approved[t.key] } : {}),
      ...(t.note ? { note: t.note } : {}),
      ...(t.examples.length ? { examples: t.examples } : {}),
    });
  }
  const order = SCREENS.map(([name]) => name);
  const rank = (t: PageText): number => (order.includes(t.screen) ? order.indexOf(t.screen) : order.length);
  const rows = [...seen.values()].sort((a, b) => rank(a) - rank(b));
  fs.writeFileSync(path.join(DIR, `round${round}.json`), `${JSON.stringify({ round, texts: rows }, null, 1)}\n`);
  console.log(
    `${rows.length} texts to review (${rows.filter((t) => t.suggestion).length} with a suggestion), for ${rows.reduce((n, t) => n + 1 + t.also.length, 0)} places`,
  );
}

/** A decision on the page: approved as it was, or with new words; a comment alone leaves it open. */
interface Decision {
  s?: 'ok' | 'new';
  n?: string;
  c?: string;
}

function read(round: string, file: string): void {
  const rows = (JSON.parse(fs.readFileSync(path.join(DIR, `round${round}.json`), 'utf8')) as { texts: PageText[] }).texts;
  const decisions = Object.assign({}, ...(JSON.parse(fs.readFileSync(file, 'utf8')) as Record<string, Decision | null>[])) as Record<string, Decision | null>;
  const now = new Map(allTexts().map((t) => [t.key, t.text]));
  const ok: Record<string, string> = {};
  const todo: string[] = [];
  let open = 0;
  for (const t of rows) {
    const d = decisions[t.id];
    if (!d?.s) open++;
    else
      for (const key of [t.key, ...t.also]) {
        const text = d.s === 'new' ? d.n! : t.text;
        if (d.s === 'new' && now.has(key) && sameText(now.get(key)!) !== sameText(text)) todo.push(`${key}\n  now: ${now.get(key)}\n  new: ${text}`);
        else ok[key] = text;
      }
    if (d?.c) todo.push(`${t.key}\n  text: ${t.text}\n  comment: ${d.c}`);
  }
  const { added, stale } = approve(ok);
  console.log(`${added} approved, ${open} not decided yet${stale.length ? `, ${stale.length} changed since: ${stale.join(', ')}` : ''}`);
  if (todo.length) console.log(`\nTo do:\n${todo.join('\n')}`);
}

const [what, round, file] = process.argv.slice(2);
if (what === 'build' && round) build(round);
else if (what === 'read' && round && file) read(round, file);
else console.error('copyreview.ts build <round> | read <round> <docs.json>');
