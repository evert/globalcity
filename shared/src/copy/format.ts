// The little helpers the copy is written with.

/** A number as players read it: 12,345. */
export const n = (v: number): string => v.toLocaleString('en-US');

/** 'a', 'a and b', 'a, b and c'. */
export const and = (parts: string[]): string => parts.join(', ').replace(/, (?=[^,]*$)/, ' and ');

/** '1 base', '12 bases'. */
export const plural = (k: number, one: string, many: string): string => `${n(k)} ${k === 1 ? one : many}`;
