// Which of the game's texts are signed off. The texts are in shared/src/copy (and a few static files); the ones
// approved, word for word, in copy/approved.json. A text that isn't there, or reads differently now, needs a pass.
//   npm run copy                        what still needs a pass
//   npm run copy -- --count             just how many (deploy/pi/push.sh prints it)
//   npm run copy -- --json out.json     every text with its status (copy/review/build.ts makes the review page of it)
//   npm run copy -- --approve file.json record a review's decisions: {key: text as it was approved}
// Approvals come from a review only: never approve a text because it was just written.
import fs from 'node:fs';
import path from 'node:path';
import ts from 'typescript';
import { copy } from '../../shared/src/copy/index.ts';

export const ROOT = path.resolve(import.meta.dirname, '../..');
const DIR = path.join(ROOT, 'shared/src/copy');
export const APPROVED = path.join(ROOT, 'copy/approved.json');

export interface CopyText {
  /** where it is: file.section.name */
  key: string;
  /** what it says: values as {name}, choices as {?when: this | that} */
  text: string;
  /** how it reads with values filled in, when it has choices in it */
  examples: string[];
  /** the comment above it: where it shows, when that isn't clear */
  note: string;
}
export type Status = 'approved' | 'changed' | 'new';

// ---- reading the copy folder

const K = ts.SyntaxKind;
const isText = (n: ts.Node): n is ts.StringLiteral | ts.NoSubstitutionTemplateLiteral => ts.isStringLiteral(n) || ts.isNoSubstitutionTemplateLiteral(n);

/** A condition in words: `crew > 1`, `not idle`. */
function when(n: ts.Expression): string {
  if (ts.isParenthesizedExpression(n)) return when(n.expression);
  if (ts.isPrefixUnaryExpression(n) && n.operator === K.ExclamationToken) return `not ${when(n.operand)}`;
  return n
    .getText()
    .replace(/\s+/g, ' ')
    .replace(/ ?===? ?/g, ' = ')
    .replace(/ ?!==? ?/g, ' ≠ ')
    .replace(/ && /g, ' and ')
    .replace(/ \|\| /g, ' or ');
}

/** An expression of a text as it's shown and stored. */
function show(n: ts.Expression): string {
  if (isText(n)) return n.text;
  if (ts.isParenthesizedExpression(n)) return show(n.expression);
  if (ts.isTemplateExpression(n)) return n.head.text + n.templateSpans.map((s) => show(s.expression) + s.literal.text).join('');
  if (ts.isConditionalExpression(n)) {
    const no = show(n.whenFalse);
    return `{?${when(n.condition)}: ${show(n.whenTrue)}${no ? ` | ${no}` : ''}}`;
  }
  if (ts.isBinaryExpression(n)) {
    const op = n.operatorToken.kind;
    if (op === K.PlusToken) return show(n.left) + show(n.right);
    if (op === K.BarBarToken || op === K.QuestionQuestionToken) return `{?${when(n.left)}: ${show(n.left)} | ${show(n.right)}}`;
  }
  if (ts.isCallExpression(n)) {
    const f = n.expression.getText();
    if (f === 'n' || f === 'and') return show(n.arguments[0]);
    if (f === 'plural') return `${show(n.arguments[0])} {?${when(n.arguments[0])} = 1: ${show(n.arguments[1])} | ${show(n.arguments[2])}}`;
  }
  return `{${n.getText()}}`;
}

/** The comment right above a property, without its slashes. */
function noteOf(n: ts.Node, src: string): string {
  return (ts.getLeadingCommentRanges(src, n.getFullStart()) ?? [])
    .map((r) =>
      src
        .slice(r.pos, r.end)
        .replace(/^\/\*+|\*+\/$|^\/\/ ?/g, '')
        .replace(/\n\s*\* ?/g, ' ')
        .trim(),
    )
    .join(' ');
}

/** Values to try a parameter with: the first one reads as {name}. */
function samples(p: ts.ParameterDeclaration, text: string): unknown[] {
  const name = p.name.getText();
  const type = p.type?.getText() ?? 'string';
  const none = /undefined/.test(type) ? [undefined] : /null/.test(type) ? [null] : [];
  if (type.endsWith('[]')) return [[`{${name}}`, `{${name}}`], [`{${name}}`], ...none];
  if (type.includes('{')) return [new Proxy({}, { get: (_, k) => `{${String(k)}}` }), ...none];
  if (/number/.test(type)) {
    // (only the figures its choices turn on)
    const asks = (how: string): boolean => new RegExp(`\\b${name}${how}`).test(text);
    return [12, ...(asks(' (=|>) 1\\b') ? [1] : []), ...(asks('( (=|>) 0\\b|:| and )') ? [0] : []), ...(asks(' (<|>=) 0\\b') ? [-12] : []), ...none];
  }
  if (/boolean/.test(type)) return [true, false];
  return [`{${name}}`, '', ...none];
}

/** How a text with choices reads: each value changed in turn, then every on/off pair, at most 5 different ones. */
function examplesOf(fn: ts.ArrowFunction, text: string, run: (...a: unknown[]) => string): string[] {
  const all = fn.parameters.map((p) => samples(p, text));
  const base = all.map((s) => s[0]);
  const tries = [base];
  all.forEach((s, i) => s.slice(1).forEach((v) => tries.push(base.map((b, j) => (i === j ? v : b)))));
  tries.push(all.map((s) => s[s.length - 1]));
  const seen = new Set<string>();
  for (const t of tries) {
    const read = run(...t);
    if (read.trim() && !/undefined|NaN/.test(read)) seen.add(read);
  }
  return [...seen].slice(0, 5);
}

function copyTexts(): CopyText[] {
  const out: CopyText[] = [];
  for (const file of fs.readdirSync(DIR).sort()) {
    if (['index.ts', 'texts.ts', 'format.ts'].includes(file)) continue;
    const src = fs.readFileSync(path.join(DIR, file), 'utf8');
    const sf = ts.createSourceFile(file, src, ts.ScriptTarget.Latest, true);
    const walk = (n: ts.Expression, keys: string[], live: unknown, note: string): void => {
      if (ts.isObjectLiteralExpression(n)) {
        for (const p of n.properties) {
          if (!ts.isPropertyAssignment(p)) throw new Error(`${file}: ${p.getText().slice(0, 60)} is not a plain text`);
          const name = ts.isStringLiteral(p.name) ? p.name.text : p.name.getText();
          walk(p.initializer, [...keys, name], (live as Record<string, unknown>)[name], noteOf(p, src) || note);
        }
        return;
      }
      const fn = ts.isArrowFunction(n) ? n : null;
      const text = show(fn ? (fn.body as ts.Expression) : n);
      const examples = fn && text.includes('{?') ? examplesOf(fn, text, live as (...a: unknown[]) => string) : [];
      out.push({ key: keys.join('.'), text, examples, note });
    };
    for (const s of sf.statements) {
      if (!ts.isVariableStatement(s)) continue;
      const d = s.declarationList.declarations[0];
      const name = d.name.getText();
      walk(d.initializer!, [name], (copy as Record<string, unknown>)[name], '');
    }
  }
  return out;
}

// ---- the texts outside the code: pages and the service worker, which can't import anything

const STATIC: [key: string, file: string, find: RegExp, note: string][] = [
  ['static.page.description', 'client/index.html', /name="description" content="([^"]*)"/, 'Search results'],
  ['static.page.share', 'client/index.html', /property="og:description" content="([^"]*)"/, 'Link previews'],
  ['static.page.iconAlt', 'client/index.html', /property="og:image:alt" content="([^"]*)"/, 'Link preview image, for screen readers'],
  ['static.page.noScript', 'client/index.html', /<noscript>([^<]*)</, 'A browser without JavaScript'],
  ['static.app.description', 'client/public/manifest.json', /"description": "([^"]*)"/, 'The installed app'],
  ['static.offline.title', 'client/public/offline.html', /<h1>([^<]*)</, 'The offline page'],
  ['static.offline.text', 'client/public/offline.html', /<p>([^<]*)</, 'The offline page'],
  ['static.offline.button', 'client/public/offline.html', /<button[^>]*>([^<]*)</, 'The offline page'],
  ['static.push.title', 'client/public/sw.js', /title: '([^']*)'/, 'A push notification that came without a text'],
  ['static.push.body', 'client/public/sw.js', /body: '([^']*)'/, 'A push notification that came without a text'],
];

function staticTexts(): CopyText[] {
  return STATIC.map(([key, file, find, note]) => {
    const m = fs.readFileSync(path.join(ROOT, file), 'utf8').match(find);
    if (!m) throw new Error(`${key}: not found in ${file} any more (tools/src/copy.ts)`);
    return { key, text: m[1], examples: [], note };
  });
}

export const allTexts = (): CopyText[] => [...copyTexts(), ...staticTexts()];

// ---- what's approved

/** A text with its values numbered, so renaming one in the code changes nothing, and ’ as '. */
export function sameText(text: string): string {
  const names = new Map<string, number>();
  const num = (w: string): string => {
    if (/^(not|and|or|\d+)$/.test(w)) return w;
    if (!names.has(w)) names.set(w, names.size + 1);
    return `#${names.get(w)}`;
  };
  return text.replace(/’/g, "'").replace(/\{(\??)([^{}:|]*)/g, (_, q: string, inside: string) => `{${q}${inside.replace(/[A-Za-z_$][\w$.]*|\d+/g, num)}`);
}

export const readApproved = (): Record<string, string> => (fs.existsSync(APPROVED) ? JSON.parse(fs.readFileSync(APPROVED, 'utf8')) : {});

/** Approved: these words were, here or anywhere else (a text may move). Changed: they read differently when they were. */
export function statusOf(t: Pick<CopyText, 'key' | 'text'>, approved: Record<string, string>, words = new Set(Object.values(approved).map(sameText))): Status {
  if (words.has(sameText(t.text))) return 'approved';
  return approved[t.key] === undefined ? 'new' : 'changed';
}

/** Record approvals; drops the texts that are gone. */
export function approve(decisions: Record<string, string>): { added: number; stale: string[] } {
  const texts = new Map(allTexts().map((t) => [t.key, t.text]));
  const was = readApproved();
  const next: Record<string, string> = {};
  const stale: string[] = [];
  let added = 0;
  for (const [key, text] of Object.entries(decisions)) {
    // (approved as it read on the page: if the code says something else by now, that isn't what was approved)
    if (texts.get(key) === undefined || sameText(texts.get(key)!) !== sameText(text)) stale.push(key);
    else if (was[key] !== texts.get(key)) {
      was[key] = texts.get(key)!;
      added++;
    }
  }
  for (const key of Object.keys(was).sort()) if (texts.has(key)) next[key] = was[key];
  fs.mkdirSync(path.dirname(APPROVED), { recursive: true });
  fs.writeFileSync(APPROVED, `${JSON.stringify(next, null, 2)}\n`);
  return { added, stale };
}

// ---- texts written outside the copy folder

const SRC = ['client/src', 'server/src', 'shared/src'];
/** Not players' texts: tests, the admin's side, developers' overlays and the server's own files. */
const NOT_PLAYERS =
  /(selftest|perf|admin|solar|skins|spacegl|spacetex|generate|persist|index|config|env|elevation|maptiles|world|worldmap|bikelanes|history|grib|png|settings)\.ts$/;
const NOT_PLAYERS_FN =
  /^(enableTestDisasters|testDisaster|demo\w*|onTestDisaster|onDevMessage|adminPlayer|adminGrant|adminResetCity|handleHttp|handle|serveFile|serveMap)$/;
const TEXT_PROP = /^(text|title|aria-label|placeholder|label|name|blurb|msg|message|news|benefits|tradeoff|hint|note|why|unlock|unlocks)$/;
const TEXT_CALL = /(^|\.)(el|toast|append|replaceChildren|fail|fillText)$/;

const PLANET = /^(Mercury|Venus|Earth|Mars|Jupiter|Saturn|Uranus|Neptune)$/;

/** Player texts the code holds itself: `file:line text`. */
export function strayTexts(): string[] {
  const out: string[] = [];
  const walk = (d: string): string[] =>
    fs
      .readdirSync(d, { withFileTypes: true })
      .flatMap((e) =>
        e.isDirectory() ? (path.join(d, e.name) === DIR ? [] : walk(path.join(d, e.name))) : e.name.endsWith('.ts') ? [path.join(d, e.name)] : [],
      );
  for (const file of SRC.flatMap((d) => walk(path.join(ROOT, d)))) {
    if (NOT_PLAYERS.test(file)) continue;
    const sf = ts.createSourceFile(file, fs.readFileSync(file, 'utf8'), ts.ScriptTarget.Latest, true);
    const visit = (n: ts.Node): void => {
      if ((ts.isMethodDeclaration(n) || ts.isFunctionDeclaration(n)) && n.name && NOT_PLAYERS_FN.test(n.name.getText())) return;
      if ((isText(n) || ts.isTemplateExpression(n)) && shown(n)) {
        out.push(`${path.relative(ROOT, file)}:${sf.getLineAndCharacterOfPosition(n.getStart()).line + 1} ${n.getText().slice(0, 80)}`);
        return;
      }
      ts.forEachChild(n, visit);
    };
    visit(sf);
  }
  return out;
}

/** A literal that ends up on screen: prose, or any word in a place that shows text. */
function shown(n: ts.StringLiteral | ts.NoSubstitutionTemplateLiteral | ts.TemplateExpression): boolean {
  const own = isText(n) ? n.text : n.head.text + n.templateSpans.map((s) => `\u0000${s.literal.text}`).join('');
  const words = own.split('\u0000').join(' ');
  if (/^(info|error|success)$/.test(own)) return false; // (a toast's kind)
  // (units and figures: "12 kg", "3 h 20 min", "64×64")
  if (!words.split(/[^A-Za-z]+/).some((w) => w.length > 1 && !/^(kg|kwh|kw|mw|gw|tw|min|ppm|px|co|rem|ms|mo|km)$/i.test(w))) return false;
  let c: ts.Node = n;
  let p: ts.Node = n.parent;
  while (
    ts.isParenthesizedExpression(p) ||
    (ts.isConditionalExpression(p) && p.condition !== c) ||
    (ts.isBinaryExpression(p) && [K.PlusToken, K.BarBarToken, K.QuestionQuestionToken].includes(p.operatorToken.kind)) ||
    ts.isTemplateSpan(p) ||
    ts.isTemplateExpression(p)
  ) {
    c = p;
    p = p.parent;
  }
  if (PLANET.test(own)) return false;
  if (ts.isPropertyAssignment(p) && p.name !== n) {
    const name = p.name.getText().replace(/['"]/g, '');
    if (TEXT_PROP.test(name)) return /[A-Z\s]/.test(words.trim());
    return false;
  }
  if (ts.isBinaryExpression(p) && p.operatorToken.kind === K.EqualsToken) return /\.(textContent|title|placeholder|innerText)$/.test(p.left.getText());
  if (ts.isCallExpression(p)) {
    const f = p.expression.getText();
    if (!TEXT_CALL.test(f)) return false;
    return !/(^|\.)el$/.test(f) || p.arguments.indexOf(c as ts.Expression) > 1;
  }
  // returned, or kept in a variable: only what reads as a sentence
  return (
    (ts.isReturnStatement(p) || ts.isArrowFunction(p) || ts.isVariableDeclaration(p)) && /^\P{L}*\p{Lu}\p{Ll}+ \p{L}/u.test(words) && !/[{};<>]/.test(words)
  );
}

// ---- the command

function main(args: string[]): void {
  const at = (flag: string): string | undefined => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);
  const decisions = at('--approve');
  if (decisions) {
    const { added, stale } = approve(JSON.parse(fs.readFileSync(decisions, 'utf8')));
    console.log(`${added} approved${stale.length ? `; ${stale.length} changed since the review, so still waiting:\n  ${stale.join('\n  ')}` : ''}`);
  }
  const approved = readApproved();
  const words = new Set(Object.values(approved).map(sameText));
  const texts = allTexts().map((t) => Object.assign(t, { status: statusOf(t, approved, words), was: approved[t.key] ?? '' }));
  const out = at('--json');
  if (out) fs.writeFileSync(out, JSON.stringify(texts));
  const waiting = texts.filter((t) => t.status !== 'approved');
  const total = `${waiting.length} of ${texts.length} texts need a pass${waiting.length ? ' (npm run copy)' : ''}`;
  if (args.includes('--count') || out || decisions) {
    console.log(total);
    return;
  }
  const most = args.includes('--all') ? Infinity : 40;
  for (const t of waiting.slice(0, most)) console.log(`${t.key}\n  ${t.status === 'changed' ? `was: ${t.was}\n  now: ` : ''}${t.text}`);
  if (waiting.length > most) console.log(`… and ${waiting.length - most} more (--all)`);
  console.log(`${waiting.length ? '\n' : ''}${total.replace(' (npm run copy)', '')}`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === path.resolve(import.meta.filename)) main(process.argv.slice(2));
