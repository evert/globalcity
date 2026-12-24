// Suggested rewrites (copy/review/suggestions.txt) and requested changes (copy/changes.json): when each still applies
// to the text as the code has it now. The file format is described at the top of suggestions.txt.
import fs from 'node:fs';
import path from 'node:path';
import { ROOT, sameText } from './copy.ts';
import { drops } from './copyshape.ts';

export const SUGGESTIONS = path.join(ROOT, 'copy/review/suggestions.txt');

export interface Suggestion {
  text: string;
  /** the text as it read when the suggestion was written */
  for?: string;
}
export interface Suggestions {
  /** the comment at the top, kept as it is */
  head: string[];
  list: Map<string, Suggestion>;
}

/** "## file.section", then "name: suggestion" ("-": the section is the name) and "  for: the text it was written for". */
export function parseSuggestions(src: string): Suggestions {
  const head: string[] = [];
  const list = new Map<string, Suggestion>();
  let section = '';
  let last: Suggestion | undefined;
  for (const line of src.split('\n')) {
    if (line.startsWith('## ')) section = line.slice(3).trim();
    else if (line.startsWith('#')) {
      if (!section) head.push(line);
    } else if (/^\s+for: /.test(line)) {
      if (last) last.for = line.replace(/^\s+for: /, '');
    } else if (line.trim()) {
      const at = line.indexOf(': ');
      const name = line.slice(0, at);
      last = { text: line.slice(at + 2) };
      list.set(name === '-' ? section : `${section}.${name}`, last);
    }
  }
  return { head, list };
}

export function formatSuggestions({ head, list }: Suggestions): string {
  const out = [...head];
  let at = '';
  for (const [key, s] of list) {
    const parts = key.split('.');
    const [section, name] = parts.length < 3 ? [key, '-'] : [parts.slice(0, 2).join('.'), parts.slice(2).join('.')];
    if (section !== at) out.push(`## ${(at = section)}`);
    out.push(`${name}: ${s.text}`);
    if (s.for !== undefined) out.push(`  for: ${s.for}`);
  }
  return `${out.join('\n')}\n`;
}

export const readSuggestions = (): Suggestions => parseSuggestions(fs.existsSync(SUGGESTIONS) ? fs.readFileSync(SUGGESTIONS, 'utf8') : '');
export const writeSuggestions = (s: Suggestions): void => fs.writeFileSync(SUGGESTIONS, formatSuggestions(s));

/**
 * Why a suggestion isn't offered for the text as the code has it now, or '' when it is. Only for the text it was
 * written for, and never one that loses a value, choice, link or the emoji in front.
 */
export function unfit(s: Suggestion, text: string | undefined): string {
  if (text === undefined) return 'gone';
  if (s.for === undefined) return 'no base';
  if (sameText(s.for) !== sameText(text)) return 'text changed';
  if (sameText(s.text) === sameText(text)) return 'same';
  const lost = drops(text, s.text);
  return lost.length ? `drops ${lost.join(', ')}` : '';
}

/**
 * The old suggestions, which had no base: kept only when the text still reads as it did when they were written
 * (`then`, from the code at that time, where known) and they still fit it; the current text becomes their base.
 */
export function migrate(
  list: Map<string, Suggestion>,
  now: Map<string, string>,
  then?: Map<string, string>,
): { kept: Map<string, Suggestion>; dropped: [key: string, why: string][] } {
  const kept = new Map<string, Suggestion>();
  const dropped: [string, string][] = [];
  for (const [key, s] of list) {
    const text = now.get(key);
    const was = then ? then.get(key) : text;
    const why = text !== undefined && (was === undefined || sameText(was) !== sameText(text)) ? 'text changed' : unfit({ text: s.text, for: text }, text);
    if (why) dropped.push([key, why]);
    else kept.set(key, { text: s.text, for: text });
  }
  return { kept, dropped };
}

/** A text someone wants changed: how it read then, the words they want, what they said. */
export interface Change {
  text: string;
  new?: string;
  comment?: string;
}

/** New words asked for on older words than the code has now. */
export const askedOnOlder = (c: Change, text: string | undefined): boolean => text !== undefined && sameText(c.text) !== sameText(text);
