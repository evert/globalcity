// A mayor's resume code: the secret that opens their game on another device (typed there, or a link in a QR code).
// 16 characters of Crockford's base32 (80 random bits, so guessing is hopeless), shown in fours.
const ALPHABET = '0123456789ABCDEFGHJKMNPQRSTVWXYZ';
export const RESUME_CODE_LENGTH = 16;

/** The code made of these bytes (the low 5 bits of each). */
export const resumeCodeFrom = (bytes: Uint8Array): string => Array.from(bytes.subarray(0, RESUME_CODE_LENGTH), (b) => ALPHABET[b & 31]).join('');

/** What was typed or pasted, as a code: any case, with or without dashes, letters easily misread put right, or the
 *  whole link. Null: not a code. */
export function readResumeCode(text: string): string | null {
  const code = text
    .replace(/^.*#resume=/s, '')
    .toUpperCase()
    .replace(/[\s-]/g, '')
    .replace(/O/g, '0')
    .replace(/[IL]/g, '1');
  return code.length === RESUME_CODE_LENGTH && [...code].every((c) => ALPHABET.includes(c)) ? code : null;
}

/** The code as it is shown: K7QM-3XPA-9RTD-W2HF. */
export const showResumeCode = (code: string): string => code.match(/.{1,4}/g)?.join('-') ?? '';

/** The link that opens the game with it (after the #, so it never reaches a server's log). */
export const resumeLink = (origin: string, code: string): string => `${origin}/#resume=${code}`;
