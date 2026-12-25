import { describe, expect, it } from 'vitest';
import { RESUME_CODE_LENGTH, readResumeCode, resumeCodeFrom, resumeLink, showResumeCode } from '../src/resume.ts';

describe('resume codes', () => {
  const code = resumeCodeFrom(Uint8Array.from({ length: RESUME_CODE_LENGTH }, (_, i) => i * 17));

  it('reads back what it shows, and its link', () => {
    expect(showResumeCode(code)).toMatch(/^(\w{4}-){3}\w{4}$/);
    for (const t of [code, showResumeCode(code), ` ${showResumeCode(code).toLowerCase()} `, resumeLink('https://example.com', code)])
      expect(readResumeCode(t)).toBe(code);
  });

  it('puts letters easily misread right', () => {
    expect(readResumeCode('OoIi-lL22-3333-4444')).toBe('0011112233334444');
  });

  it('is nothing else', () => {
    for (const t of ['', 'hello', `${code}0`, code.slice(1), 'UUUU-UUUU-UUUU-UUUU']) expect(readResumeCode(t)).toBeNull();
  });
});
