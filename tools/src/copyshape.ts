// What a text has that the code fills in or acts on, so a rewrite can't quietly lose it: values {name}, choices
// {?when: this | that}, links [words] and the emoji it starts with. No imports: the review page loads this file too,
// as /shape.js (tools/src/copyreview.ts).

export interface Shape {
  values: string[];
  choices: string[];
  links: string[];
  emoji: string;
}

const EMOJI = /^\p{Extended_Pictographic}\uFE0F?/u;
const all = (text: string, re: RegExp): string[] => [...text.matchAll(re)].map((m) => m[1].trim());

export function shape(text: string): Shape {
  return {
    values: all(text, /\{(?!\?)([^{}:|]+)\}/g),
    choices: all(text, /\{\?([^{}:]+):/g),
    links: all(text, /\[([^[\]]+)\]/g),
    emoji: text.match(EMOJI)?.[0].replace('\uFE0F', '') ?? '',
  };
}

/** What `was` has that `text` lost, as a person would name it: e.g. ['{year}', '{?unlocked: …}', '[our Discord]', '🔬']. */
export function drops(was: string, text: string): string[] {
  const a = shape(was);
  const b = shape(text);
  const out: string[] = [];
  if (a.emoji && a.emoji !== b.emoji) out.push(a.emoji);
  for (const v of new Set(a.values)) if (!b.values.includes(v)) out.push(`{${v}}`);
  for (const c of new Set(a.choices)) if (!b.choices.includes(c)) out.push(`{?${c}: …}`);
  // (a link's words may change; one fewer link is what loses it)
  const lost = a.links.length - b.links.length;
  if (lost > 0) {
    const gone = a.links.filter((l) => !b.links.includes(l));
    out.push(...(gone.length >= lost ? gone : a.links).slice(0, lost).map((l) => `[${l}]`));
  }
  return out;
}
