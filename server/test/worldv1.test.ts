// A version 1 world (the `main` branch's data/world: base.json without a version, a byte a tile, 0 water, 1 land,
// 2 forest) loads converted to today's layout, all temperate.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { configureWorld, WORLD_W, WORLD_H, BASE_WATER, BASE_TREES, baseIsWater, baseIsForest, baseBiome } from '@globalcity/shared';
import { loadBaseOrFallback } from '../src/world.ts';

describe('version 1 worlds', () => {
  it('converts water, land and forest', () => {
    configureWorld(256, 256);
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-worldv1-'));
    const file = path.join(dir, 'base.bin');
    const v1 = new Uint8Array(WORLD_W * WORLD_H);
    for (let i = 0; i < v1.length; i++) v1[i] = i % 3; // water, land, forest, ...
    fs.writeFileSync(file, v1);
    const base = loadBaseOrFallback(file, 1);
    expect([base[0], base[1], base[2]]).toEqual([BASE_WATER, 0, BASE_TREES]);
    expect(baseIsWater(base[3]) && !baseIsWater(base[4]) && baseIsForest(base[5])).toBe(true);
    expect(baseBiome(base[4])).toBe(0); // temperate
    // a version 2 world is read as it is
    fs.writeFileSync(
      file,
      Uint8Array.from(v1, (b) => b | BASE_TREES),
    );
    expect(loadBaseOrFallback(file, 2)[0]).toBe(BASE_TREES);
    fs.rmSync(dir, { recursive: true });
  });
});
