// The hydrogen plant's pictures at work (custom.ts PLANT_LOOKS): strips of whole frames, by day and for its night lights.
import fs from 'node:fs';
import { expect, it } from 'vitest';
import { CUSTOM_BUILDINGS } from '@globalcity/shared';
import { PLANT_FRAMES, PLANT_LOOKS } from '../src/custom.ts';

it('each look is a strip of frames the plant’s size, and its lights too', () => {
  const { w, h } = CUSTOM_BUILDINGS.moon_fuelcell;
  for (const look of Object.values(PLANT_LOOKS))
    for (const name of [look, `${look}-night`]) {
      const png = fs.readFileSync(new URL(`../public/assets/buildings/${name}.png`, import.meta.url));
      expect([png.readUInt32BE(16), png.readUInt32BE(20)], name).toEqual([w * 16 * PLANT_FRAMES, h * 16]);
    }
});
