// The prototype as one HTML file, its pictures inside: node tools/prototype/farm/build.mjs [out.html]
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { build } from 'esbuild';

const HERE = dirname(fileURLToPath(import.meta.url)),
  ROOT = resolve(HERE, '../../..');
const out = resolve(process.argv[2] || resolve(ROOT, 'dist/farm.html'));
const { outputFiles } = await build({
  entryPoints: [resolve(HERE, 'game.ts')],
  bundle: true,
  minify: true,
  write: false,
  format: 'iife',
  target: 'es2022',
  loader: { '.png': 'dataurl' },
  treeShaking: true,
});
// the game's own colours, buttons, top bar and panels: the first part of its stylesheet, without its map and phone rules
const css = readFileSync(resolve(ROOT, 'client/src/style.css'), 'utf8');
const game = css.slice(0, css.indexOf('/* RCI */'));
let html = readFileSync(resolve(HERE, 'index.html'), 'utf8');
const put = (mark, text) => (html = html.replace(mark, () => text));
put('/*GAME_CSS*/', game);
put('/*CSS*/', readFileSync(resolve(HERE, 'style.css'), 'utf8'));
put('/*JS*/', outputFiles[0].text.replaceAll('</script', '<\\/script'));
writeFileSync(out, html);
console.log(out, `${Math.round(html.length / 1024)} KB`);
