// The pictures of what takes pipe on Mars (custom.ts PORTS): a port for each tile of its edge; and the ice tent's
// (ICE_TENT), by the sun and without, still and at work.
import fs from 'node:fs';
import { expect, it } from 'vitest';
import { CUSTOM_BUILDINGS } from '@globalcity/shared';
import { ICE_TENT, MARS_ART, PORTS } from '../src/custom.ts';

const size = (name: string): number[] => {
  const png = fs.readFileSync(new URL(`../public/assets/buildings/${name}.png`, import.meta.url));
  return [png.readUInt32BE(16), png.readUInt32BE(20)];
};

it('a port for each tile of its edge', () => {
  for (const [kind, image] of [...Object.entries(PORTS), [ICE_TENT.kind, ICE_TENT.litPorts]]) {
    const { w, h } = CUSTOM_BUILDINGS[kind];
    expect(w, `${kind}: square, a frame's size`).toBe(h);
    expect(size(image), image).toEqual([w * 16 * (w + h) * 2, h * 16]);
  }
});

it('the ice tent: its size, and as many frames of work with sun as without', () => {
  const { w, h } = CUSTOM_BUILDINGS[ICE_TENT.kind],
    lit = MARS_ART[ICE_TENT.kind];
  for (const name of [lit, `${lit}-night`, ICE_TENT.dark]) expect(size(name), name).toEqual([w * 16, h * 16]);
  for (const name of [lit, ICE_TENT.dark]) expect(size(`${name}-work`), name).toEqual([w * 16 * ICE_TENT.frames, h * 16]);
});
