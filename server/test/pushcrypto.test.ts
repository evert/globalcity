// Push payload encryption (notify.ts encryptPush) against the worked example of RFC 8291, section 5: with the
// RFC's server key pair and salt it must give the RFC's message, byte for byte.
import { describe, it, expect } from 'vitest';
import { encryptPush } from '../src/notify.ts';

describe('push encryption', () => {
  it('matches the RFC 8291 example', () => {
    const d = (s: string): Buffer => Buffer.from(s, 'base64url');
    const out = encryptPush(
      Buffer.from('When I grow up, I want to be a watermelon'),
      'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      'BTBZMqHH6r4Tts7J_aSIgg',
      { asPrivate: d('yfWPiYE-n46HLnH0KqZOF1fJJU3MYrct3AELtAQ-oRw'), salt: d('DGv6ra1nlYgDCS1FRnbzlw') },
    );
    expect(out.toString('base64url')).toBe(
      'DGv6ra1nlYgDCS1FRnbzlwAAEABBBP4z9KsN6nGRTbVYI_c7VJSPQTBtkgcy27mlmlMoZIIgDll6e3vCYLocInmYWAmS6TlzAC8wEqKK6PBru3jl7A_yl95bQpu6cVPTpK4Mqgkf1CXztLVBSt2Ks3oZwbuwXPXLWyouBWLVWGNWQexSgSxsj_Qulcy4a-fN',
    );
  });

  it('uses a fresh key and salt for every message', () => {
    const p256dh = 'BCVxsr7N_eNgVRqvHtD0zTZsEc6-VV-JvLexhqUzORcxaOzi6-AYWXvTBHm4bjyPjs7Vd8pZGH6SRpkNtoIAiw4',
      auth = 'BTBZMqHH6r4Tts7J_aSIgg';
    const a = encryptPush(Buffer.from('hi'), p256dh, auth),
      b = encryptPush(Buffer.from('hi'), p256dh, auth);
    expect(a.equals(b)).toBe(false);
    expect(a.length).toBe(16 + 4 + 1 + 65 + 2 + 1 + 16); // header, the text, its delimiter, the tag
  });
});
