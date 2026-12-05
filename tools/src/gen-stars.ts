// The stars behind the globe (client/src/globe.ts): every star of the Yale Bright Star Catalogue (5th revised
// edition, Hoffleit & Warren 1991) down to magnitude MAX_MAG, about what the eye sees on a dark night, with its J2000
// position, brightness and colour. Writes client/public/assets/stars.json, brightest first:
//   { source, epoch, stars: [[ra degrees, dec degrees, V magnitude, B-V colour or null], ...] }
// Run: npm run gen:stars -w tools
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const RAW = resolve(ROOT, 'data/raw/stars/bsc5.dat.gz');
const URL = 'http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz';
const OUT = resolve(ROOT, 'client/public/assets/stars.json');
const MAX_MAG = 6.0;

async function main(): Promise<void> {
  if (!existsSync(RAW)) {
    mkdirSync(dirname(RAW), { recursive: true });
    const r = await fetch(URL);
    if (!r.ok) throw new Error(`${URL}: ${r.status}`);
    writeFileSync(RAW, Buffer.from(await r.arrayBuffer()));
  }
  // fixed columns (bsc5.readme): J2000 RA h m s in 76-83, Dec sign d m s in 84-90, V in 103-107, B-V in 110-114
  const col = (line: string, a: number, b: number): string => line.slice(a - 1, b).trim();
  const stars: [number, number, number, number | null][] = [];
  for (const line of gunzipSync(readFileSync(RAW)).toString('latin1').split('\n')) {
    const vs = col(line, 103, 107),
      rah = col(line, 76, 77);
    if (!vs || !rah) continue; // (a few entries are not stars, or have no J2000 place)
    const v = Number(vs);
    if (!(v <= MAX_MAG)) continue;
    const ra = (Number(rah) + Number(col(line, 78, 79)) / 60 + Number(col(line, 80, 83)) / 3600) * 15;
    const dec = (col(line, 84, 84) === '-' ? -1 : 1) * (Number(col(line, 85, 86)) + Number(col(line, 87, 88)) / 60 + Number(col(line, 89, 90)) / 3600);
    const bvs = col(line, 110, 114);
    const r2 = (n: number): number => Math.round(n * 100) / 100;
    stars.push([r2(ra), r2(dec), r2(v), bvs ? r2(Number(bvs)) : null]);
  }
  stars.sort((a, b) => a[2] - b[2]);
  writeFileSync(
    OUT,
    JSON.stringify({ source: 'Yale Bright Star Catalogue, 5th revised ed. (Hoffleit & Warren 1991), ' + URL, epoch: 'J2000', maxMag: MAX_MAG, stars }) + '\n',
  );
  console.log(`${stars.length} stars to magnitude ${MAX_MAG}: ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
