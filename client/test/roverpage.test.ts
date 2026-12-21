// The rover levels' own page (/rover) builds as an entry of its own: rover.html and its script, with the yard and none
// of the game (no map, no server, no state).
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { build, type Rollup } from 'vite';

const client = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

describe('the rover page', () => {
  it('builds on its own, without the game', { timeout: 60_000 }, async () => {
    const out = (await build({
      root: client,
      configFile: path.join(client, 'vite.config.ts'),
      mode: 'rover',
      logLevel: 'silent',
      build: { write: false, sourcemap: false },
    })) as Rollup.RollupOutput;
    const html = out.output.find((o) => o.fileName === 'rover.html');
    expect(html?.type).toBe('asset');
    const chunks = out.output.filter((o): o is Rollup.OutputChunk => o.type === 'chunk');
    expect(chunks.filter((c) => c.isEntry)).toHaveLength(1);
    const mods = chunks.flatMap((c) => c.moduleIds).map((id) => path.relative(client, id));
    for (const m of ['src/rover.ts', 'src/roveryard.ts', 'src/roverlocal.ts', 'src/roverprograms.ts']) expect(mods).toContain(m);
    for (const m of ['src/main.ts', 'src/ui.ts', 'src/net.ts', 'src/state.ts', 'src/actions.ts', 'src/renderer.ts']) expect(mods).not.toContain(m);
    // (the script and styles it loads are the ones built)
    const page = String((html as Rollup.OutputAsset).source);
    for (const o of out.output) if (o.fileName.endsWith('.js') || o.fileName.endsWith('.css')) expect(page).toContain(o.fileName);
    // (no game's version file: that's the game's build)
    expect(out.output.some((o) => o.fileName === 'version.json')).toBe(false);
  });
});
