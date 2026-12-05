// A save remembers the landscape it was made on (generate.ts checkLandscape): written the first time, the same land
// passes every start after, and land regenerated differently stops the server instead of misplacing every city.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { describe, it, expect } from 'vitest';
import { checkLandscape } from '../src/generate.ts';

describe('the landscape a save was made on', () => {
  it('is remembered, checked, and a changed one refused', () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-landscape-'));
    const world = path.join(dir, 'world'),
      save = path.join(dir, 'save');
    fs.mkdirSync(world);
    fs.writeFileSync(path.join(world, 'base.bin'), Buffer.from([1, 2, 3, 4]));
    checkLandscape('moon', world, save);
    expect(fs.readFileSync(path.join(save, 'landscape.sha256'), 'utf8').trim()).toMatch(/^[0-9a-f]{64}$/);
    expect(() => checkLandscape('moon', world, save), 'the same land').not.toThrow();
    fs.writeFileSync(path.join(world, 'base.bin'), Buffer.from([1, 2, 3, 5]));
    expect(() => checkLandscape('moon', world, save)).toThrow(/another moon landscape/);
    fs.rmSync(dir, { recursive: true });
  });
});
