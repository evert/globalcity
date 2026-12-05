// tools/src/png.ts: what the writers write, the reader reads back.
import { describe, it, expect } from 'vitest';
import { encodeRgbPng, readPng, writePngRgb } from '../src/png.ts';

describe('png', () => {
  const w = 5,
    h = 3,
    rgb = Uint8Array.from({ length: w * h * 3 }, (_, i) => (i * 37) & 255);

  it('encodes packed RGB', () => {
    const { w: rw, h: rh, px } = readPng(encodeRgbPng(w, h, rgb));
    expect([rw, rh]).toEqual([w, h]);
    for (let i = 0; i < w * h; i++) expect([...px.subarray(i * 4, i * 4 + 4)]).toEqual([...rgb.subarray(i * 3, i * 3 + 3), 255]);
  });

  it('writes RGBA as opaque RGB', () => {
    const px = new Uint8Array(w * h * 4);
    for (let i = 0; i < w * h; i++) px.set([...rgb.subarray(i * 3, i * 3 + 3), 7], i * 4);
    const back = readPng(writePngRgb({ w, h, px }));
    for (let i = 0; i < w * h; i++) expect(back.px[i * 4 + 3]).toBe(255);
    expect(readPng(encodeRgbPng(w, h, rgb)).px).toEqual(back.px);
  });
});
