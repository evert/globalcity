// The copy review's suggestions and requested changes: offered and kept only for the words they were made on
// (tools/src/suggestions.ts, tools/src/copyshape.ts).
import { describe, expect, it } from 'vitest';
import { drops } from '../src/copyshape.ts';
import { askedOnOlder, formatSuggestions, migrate, parseSuggestions, unfit } from '../src/suggestions.ts';

describe('rewrites', () => {
  it('lose nothing the code fills in or acts on', () => {
    const text = '🔬 needs {name}{?year = null:  |  ({year})}: {pct}%{?unlocked:  (see [Research])}';
    expect(drops(text, text)).toEqual([]);
    expect(drops(text, '🔬 {name} ({year}) is {pct}% done{?unlocked:  (see [the research list])}{?year = null: }')).toEqual([]);
    expect(drops(text, '🔬 needs {name} ({year}): {pct}%{?unlocked:  (see [Research])}')).toEqual(['{?year = null: …}']);
    expect(drops(text, 'needs {name}{?year = null:  |  ({year})}: {pct}%{?unlocked:  (see Research)}')).toEqual(['🔬', '[Research]']);
    expect(drops('{crew} crew{?lander: . {lander.text}{?lander.fix: . {lander.fix}}}', '{crew} crew{?lander: . {lander.text}. {lander.fix}}')).toEqual([
      '{?lander.fix: …}',
    ]);
    expect(drops('Costs ${price} a year', 'Costs money')).toEqual(['{price}']);
    expect(drops('Meet us on [our Discord].', 'Meet us on ')).toEqual(['[our Discord]']);
    expect(drops('☀️ {kw} in sunlight', '☀ {kw} by day')).toEqual([]);
  });
});

describe('suggestions', () => {
  it('are offered only for the words they were written for', () => {
    const text = 'Meet your neighbours on [our Discord].';
    expect(unfit({ text: 'Talk to your neighbours on [our Discord].', for: text }, text)).toBe('');
    expect(unfit({ text: 'Talk to your neighbours on [our Discord].', for: 'Meet your neighbours.' }, text)).toBe('text changed');
    expect(unfit({ text: 'Talk to your neighbours on [our Discord].' }, text)).toBe('no base');
    expect(unfit({ text: 'Meet your neighbours on ', for: text }, text)).toBe('drops [our Discord]');
    expect(unfit({ text, for: text }, text)).toBe('same');
    expect(unfit({ text: 'Hi', for: 'Hello' }, undefined)).toBe('gone');
    // (a value renamed in the code: the suggestion still has the old name)
    expect(unfit({ text: 'It costs {price}', for: 'Costs {price}' }, 'Costs {cost}')).toBe('drops {cost}');
  });

  it('read and write the file as it was', () => {
    const src = '# about\n## a.b\nc: Hello\n  for: Hi\nd.e: {n} more\n  for: {n} others\n## f.g\n-: Gone\n';
    const s = parseSuggestions(src);
    expect([...s.list]).toEqual([
      ['a.b.c', { text: 'Hello', for: 'Hi' }],
      ['a.b.d.e', { text: '{n} more', for: '{n} others' }],
      ['f.g', { text: 'Gone' }],
    ]);
    expect(formatSuggestions(s)).toBe(src);
  });

  it('written before they had a base: kept only when the text still reads as it did then', () => {
    const list = new Map([
      ['a.kept', { text: 'One finger draws' }],
      ['a.applied', { text: 'Opens the Globe view' }],
      ['a.rewritten', { text: 'Keep it running on the fuel cells' }],
      ['a.lossy', { text: 'Meet us on ' }],
      ['a.gone', { text: 'Bye' }],
    ]);
    const now = new Map([
      ['a.kept', 'Draw with one finger'],
      ['a.applied', 'Opens the Globe view'],
      ['a.rewritten', 'Keep it running on hydrogen'],
      ['a.lossy', 'Meet us on [our Discord].'],
    ]);
    const then = new Map([...now, ['a.applied', 'With an observatory the Globe view opens'], ['a.rewritten', 'Keep it running in the night, on fuel cells']]);
    const { kept, dropped } = migrate(list, now, then);
    expect([...kept]).toEqual([['a.kept', { text: 'One finger draws', for: 'Draw with one finger' }]]);
    expect(dropped).toEqual([
      ['a.applied', 'text changed'],
      ['a.rewritten', 'text changed'],
      ['a.lossy', 'drops [our Discord]'],
      ['a.gone', 'gone'],
    ]);
    // (without the history, only the rules for the text as it is now)
    expect([...migrate(list, now).kept.keys()]).toEqual(['a.kept', 'a.rewritten']);
  });
});

describe('requested changes', () => {
  it('are stale when the code reads differently than when they were asked', () => {
    expect(askedOnOlder({ text: 'Costs {price}', new: 'Price: {price}' }, 'Costs {price}')).toBe(false);
    expect(askedOnOlder({ text: 'Costs {price}', new: 'Price: {price}' }, 'Costs {cost}')).toBe(false); // a value renamed
    expect(askedOnOlder({ text: 'Costs {price}', new: 'Price: {price}' }, 'It costs {price}')).toBe(true);
    expect(askedOnOlder({ text: 'Costs {price}', new: 'Price: {price}' }, undefined)).toBe(false);
  });
});
