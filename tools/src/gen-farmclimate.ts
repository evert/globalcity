// The Koppen-Geiger class of every plot of the Earth, packed small for the server (farms' climate: shared/src/farmclimate.ts):
//   npx tsx tools/src/gen-farmclimate.ts        writes server/src/koppen.ts from data/raw/koppen
// A plot takes the class most of its land has (sampled); one all at sea, 0.
import { writeFileSync } from 'node:fs';
import { resolve, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateRawSync } from 'node:zlib';
import { fromFile } from 'geotiff';
import { CHUNK, WORLD_H, WORLD_W, dryAround, farmPlace } from '@globalcity/shared';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const CX = WORLD_W / CHUNK,
  CY = WORLD_H / CHUNK;
const im = await (await fromFile(resolve(ROOT, 'data/raw/koppen/1991_2020/koppen_geiger_0p00833333.tif'))).getImage();
const [lon0, lat0] = im.getOrigin(),
  res = im.getResolution()[0],
  w = im.getWidth(),
  h = im.getHeight();
const out = new Uint8Array(CX * CY);
for (let cy = 0; cy < CY; cy++) {
  const top = Math.round((lat0 - (90 - (cy / CY) * 180)) / res),
    rows = Math.round(180 / CY / res);
  const r0 = Math.max(0, top),
    r1 = Math.min(h, top + rows);
  if (r1 <= r0) continue;
  const [band] = (await im.readRasters({ window: [0, r0, w, r1] })) as unknown as Uint8Array[];
  for (let cx = 0; cx < CX; cx++) {
    const n = new Uint32Array(31),
      a = Math.round(((cx / CX) * 360 - 180 - lon0) / res);
    for (let r = 0; r < r1 - r0; r += 4)
      for (let k = 0; k < 360 / CX / res; k += 4) {
        const c = band[r * w + ((a + k + w) % w)];
        if (c >= 1 && c <= 30) n[c]++;
      }
    let best = 0;
    for (let c = 1; c <= 30; c++) if (n[c] > n[best]) best = c;
    out[cy * CX + cx] = best;
  }
}
const packed = deflateRawSync(out, { level: 9 }).toString('base64');
writeFileSync(
  resolve(ROOT, 'server/src/koppen.ts'),
  `// Written by tools/src/gen-farmclimate.ts from Beck et al. (2023), High-resolution (1 km) Koppen-Geiger maps, Scientific\n// Data 10, 724 (1991-2020): the class (1-30, 0 the sea) of each of the Earth's ${CX}x${CY} plots, deflated.\n// prettier-ignore\nexport const KOPPEN = '${packed}';\n`,
);
console.log(`server/src/koppen.ts: ${packed.length} bytes`);
const places: [string, number, number, number[]][] = [
  ['Norfolk, Ontario', 42.8, -80.4, [-5, -4.5, 0, 7, 13.5, 19, 21.5, 20.5, 16.5, 10, 4, -1.5]],
  ['Flevoland', 52.5, 5.6, [3.3, 3.6, 6.1, 9.3, 13, 15.8, 18, 17.7, 14.8, 10.9, 6.9, 4.1]],
  ['Saskatoon', 52.1, -106.7, [-14, -11.5, -5, 5, 11.8, 16.2, 19, 18.2, 12.2, 4.5, -5, -12]],
  ['Moscow', 55.7, 37.6, [-6.5, -6.2, -0.7, 6.9, 13.6, 17.3, 19.7, 17.6, 11.9, 5.8, -0.5, -4.4]],
  ['Kansas City', 39.1, -94.6, [-1.5, 1, 7, 13, 18.5, 24, 26, 25, 20.5, 14, 7, 0.5]],
  ['Buenos Aires', -35, -59, [25, 23.6, 21.9, 17.9, 14.5, 11.7, 11, 12.8, 14.6, 17.8, 20.7, 23.3]],
  ['Punjab', 30.9, 75.8, [12.5, 15.5, 20.5, 27, 31, 32, 30, 29.5, 28.5, 24.5, 18.5, 13.5]],
];
for (const [name, lat, lon, real] of places) {
  const cx = Math.floor(((lon + 180) / 360) * CX),
    cy = Math.floor(((90 - lat) / 180) * CY),
    k = out[cy * CX + cx],
    p = farmPlace(k, lat, lon, dryAround(out, cx, cy, CX)),
    off = Math.sqrt(p.temp.reduce((s, t, m) => s + (t - real[m]) ** 2, 0) / 12);
  console.log(
    `${name}: class ${k}, off by ${off.toFixed(1)} degC (rms)\n  ${p.temp.join(' ')}\n  ${real.join(' ')}\n  rain ${p.rain.join(' ')} = ${p.rain.reduce((a, b) => a + b)}, wet days ${p.wet}`,
  );
}
