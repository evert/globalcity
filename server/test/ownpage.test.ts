// An extension-less path's own page in the client build (net.ts ownPage): /rover is rover.html; anything else falls
// back to the game.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { afterAll, describe, expect, it } from 'vitest';
import { ownPage } from '../src/net.ts';

describe('own pages', () => {
  const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'gc-dist-'));
  fs.writeFileSync(path.join(dist, 'rover.html'), '');
  fs.mkdirSync(path.join(dist, 'odd.html'));
  afterAll(() => fs.rmSync(dist, { recursive: true, force: true }));
  const at = (p: string): string => path.resolve(dist, '.' + p);

  it('serves rover.html for /rover', () => {
    expect(ownPage(dist, at('/rover'))).toBe(path.join(dist, 'rover.html'));
    expect(ownPage(dist, at('/rover/'))).toBe(path.join(dist, 'rover.html'));
  });
  it('has none for other paths', () => {
    expect(ownPage(dist, at('/nothing'))).toBeNull();
    expect(ownPage(dist, at('/odd'))).toBeNull();
    expect(ownPage(dist, at('/'))).toBeNull();
    expect(ownPage(dist, path.resolve(dist, '../rover'))).toBeNull();
  });
});
