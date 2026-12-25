// The hydrogen plant's and the battery's pictures at work (custom.ts MAKING_LOOKS): strips of whole frames, by day and for its night lights.
import fs from 'node:fs';
import { expect, it } from 'vitest';
import { CUSTOM_BUILDINGS } from '@globalcity/shared';
import { MAKING_LOOKS } from '../src/custom.ts';

it('each look is a strip of frames the module’s size, and its lights too', () => {
  for (const [makes, { art, frames }] of Object.entries(MAKING_LOOKS)) {
    const { w, h } = CUSTOM_BUILDINGS[makes.endsWith('charging') ? 'moon_battery' : 'moon_fuelcell'];
    for (const name of [art, `${art}-night`]) {
      const png = fs.readFileSync(new URL(`../public/assets/buildings/${name}.png`, import.meta.url));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], name).toEqual([w * 16 * frames, h * 16]);
    }
  }
});
