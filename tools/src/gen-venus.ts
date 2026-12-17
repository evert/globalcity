// Generates Venus (data/world-venus): 1024 x 512 tiles, about 37 km each: far smaller than the other worlds for its
// size, as only the cities' landers come down there (shared/src/venus.ts). From NASA's Magellan (public domain, at
// USGS Astrogeology):
//   - the radar mosaic, 2 km a pixel (C3-MDIR), 176 MB: smooth lava is dark, rough ground bright
//   - the topography, 4.6 km a pixel, 67 MB
//   - IAU Venus nomenclature (USGS Gazetteer of Planetary Nomenclature)
// There is no water, no trees and no weather. The ground is Venus' biomes (shared/src/terrain.ts and biomeart.ts): six
// shades of basalt, from the radar's brightness times a hillshade from the elevation, so the volcanoes, the coronae and
// the highlands (Ishtar, Aphrodite) show on the map. Raw data is cached in VENUS_RAW (default data/raw/venus). Run:
// npm run gen:venus -w tools (WORLD_OUT=<dir> writes elsewhere; default data/world-venus)
// npm run gen:venus -w tools -- --roughness makes roughness.bin alone, for a Venus made before there was any.
import { mkdirSync, existsSync, writeFileSync, readFileSync, renameSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { fromFile } from 'geotiff';
import { Biome, CHUNK, BASE_BIOME_MASK, BASE_VERSION, GROUND_PALETTES, VENUS_W as W, VENUS_H as H, VENUS_ROUGH_MAX, venusSteepness } from '@globalcity/shared';
import { writePngRgb } from './png.ts';
import { unzipFirst } from './zip.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const RAW = resolve(ROOT, process.env.VENUS_RAW || 'data/raw/venus');
const OUT = resolve(ROOT, process.env.WORLD_OUT || 'data/world-venus');
/** Venus' mean radius (m) */
const RADIUS = 6_051_800;
const MOSAICS = 'https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/';
const RADAR_URL = `${MOSAICS}Venus_Magellan_C3-MDIR_Global_Mosaic_2025m.tif`;
const TOPO_URL = `${MOSAICS}Venus_Magellan_Topography_Global_4641m_v02.tif`;
const NAMES_URL = 'https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/VENUS_nomenclature_center_pts.kmz';

const t0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);

async function download(url: string): Promise<string> {
  const file = resolve(RAW, url.slice(url.lastIndexOf('/') + 1));
  if (existsSync(file)) return file;
  log(`downloading ${url}`);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  writeFileSync(file + '.part', Buffer.from(await r.arrayBuffer()));
  renameSync(file + '.part', file);
  return file;
}

/** A global mosaic (longitude -180 at its left edge, latitude 90 at its top) averaged to W x H, without its gaps
 *  (`gap`: no data); NaN where a tile is partly gap, and within `edge` tiles of one (the radar fades out there). */
async function averaged(url: string, gap: number, edge: number): Promise<Float32Array> {
  const im = await (await fromFile(await download(url))).getImage();
  const sw = im.getWidth(),
    sh = im.getHeight();
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const y0 = Math.floor((y / H) * sh),
      y1 = Math.max(y0 + 1, Math.floor(((y + 1) / H) * sh));
    const [src] = (await im.readRasters({ window: [0, y0, sw, y1] })) as unknown as ArrayLike<number>[];
    for (let x = 0; x < W; x++) {
      const x0 = Math.floor((x / W) * sw),
        x1 = Math.max(x0 + 1, Math.floor(((x + 1) / W) * sw));
      let s = 0,
        n = 0,
        all = 0;
      for (let j = 0; j < y1 - y0; j++)
        for (let i = x0; i < x1; i++) {
          const v = src[j * sw + i];
          all++;
          if (v === gap) continue;
          s += v;
          n++;
        }
      out[y * W + x] = n > all * 0.95 ? s / n : NaN;
    }
  }
  for (let k = 0; k < edge; k++) {
    const was = Float32Array.from(out);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++)
        for (const [dx, dy] of [
          [1, 0],
          [-1, 0],
          [0, 1],
          [0, -1],
        ])
          if (y + dy >= 0 && y + dy < H && Number.isNaN(was[(y + dy) * W + ((x + dx + W) % W)])) out[y * W + x] = NaN;
  }
  return out;
}

/** Fill gaps (NaN) from what is around them, a ring further each time. */
function fillGaps(a: Float32Array): void {
  for (let left = true; left;) {
    left = false;
    const was = Float32Array.from(a);
    for (let y = 0; y < H; y++)
      for (let x = 0; x < W; x++) {
        if (!Number.isNaN(was[y * W + x])) continue;
        let s = 0,
          n = 0;
        for (let dy = -1; dy <= 1; dy++)
          for (let dx = -1; dx <= 1; dx++) {
            const yy = y + dy;
            if (yy < 0 || yy >= H) continue;
            const v = was[yy * W + ((x + dx + W) % W)];
            if (Number.isNaN(v)) continue;
            s += v;
            n++;
          }
        if (n) a[y * W + x] = s / n;
        else left = true;
      }
  }
}

/** Box blur (radius r), wrapping east-west. */
function blur(src: Float32Array, r: number): Float32Array {
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0,
        n = 0;
      for (let dy = -r; dy <= r; dy++)
        for (let dx = -r; dx <= r; dx++) {
          const yy = y + dy;
          if (yy < 0 || yy >= H) continue;
          s += src[yy * W + ((x + dx + W) % W)];
          n++;
        }
      out[y * W + x] = s / n;
    }
  return out;
}

/** How rough the ground is, 1 to VENUS_ROUGH_MAX a tile: the radar's brightness (rough ground scatters it back) with
 *  the steepness of the heights mixed in, so that the old folded highlands (tesserae) and the volcanoes' flanks and tops
 *  come out roughest and the lava plains smooth. */
function roughness(radar: Float32Array, elev: Float32Array): Uint8Array {
  const a = ranks(blur(radar, 1)),
    s = ranks(blur(venusSteepness(elev, W, H), 1));
  const score = new Float32Array(W * H);
  for (let i = 0; i < score.length; i++) score[i] = 0.55 * a[i] + 0.45 * s[i];
  const r = ranks(score);
  return Uint8Array.from(r, (v) => Math.min(VENUS_ROUGH_MAX, 1 + ROUGH_SHARES.filter((q) => v >= q).length));
}
/** The share of the tiles below roughness 2, 3, 4 and 5. */
const ROUGH_SHARES = [0.28, 0.56, 0.78, 0.92];
/** Each value's place among all of them, 0 to 1. */
function ranks(v: Float32Array): Float32Array {
  const order = Uint32Array.from(v, (_, i) => i).sort((i, j) => v[i] - v[j] || i - j);
  const out = new Float32Array(v.length);
  order.forEach((i, k) => (out[i] = k / v.length));
  return out;
}

/** Where the landers that sent something back from the ground came down (latitude, east longitude). */
const LANDING_SITES: [string, number, number][] = [
  ['Venera 7 Landing', -5, -9], // 1970: the first data from the ground of another planet
  ['Venera 8 Landing', -10.7, -24.75],
  ['Venera 9 Landing', 31.01, -68.36], // 1975: the first pictures
  ['Venera 10 Landing', 15.42, -68.49],
  ['Venera 11 Landing', -14, -61],
  ['Venera 12 Landing', -7, -66],
  ['Venera 13 Landing', -7.5, -56.5], // 1982: colour pictures, and the longest there: 127 minutes
  ['Venera 14 Landing', -13.25, -50],
  ['Vega 2 Landing', -7.14, 177.67],
];
/** How much of a name a kind of feature is, for its diameter squared. */
const WEIGHT: Record<string, number> = {
  TA: 40, // terra
  PL: 40, // planitia
  PM: 30, // planum
  RE: 30, // regio
  MO: 25, // mons, montes
  CR: 20, // corona
  AA: 20, // crater
  CM: 15, // chasma
  TE: 12, // tessera
  TH: 15, // tholus
  PE: 15, // patera
  FR: 15, // farrum
  FE: 10, // fluctus
  VA: 10, // vallis
  CO: 8, // colles
  RU: 8, // rupes
  FO: 6, // fossa
  DO: 5, // dorsum
  LI: 5, // linea
};

async function places(): Promise<[string, number, number, number, string][]> {
  const kml = unzipFirst(readFileSync(await download(NAMES_URL)), /\.kml$/);
  const out: [string, number, number, number, string][] = [];
  const add = (name: string, lat: number, lon: number, pop: number, kind: string): void => {
    const x = Math.min(W - 1, Math.max(0, Math.floor(((lon + 180) / 360) * W))),
      y = Math.min(H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * H)));
    out.push([name, x, y, pop, kind]);
  };
  for (const [name, lat, lon] of LANDING_SITES) add(name, lat, lon, 2e9, 'Landing site');
  for (const m of kml.matchAll(/<Placemark[\s\S]*?<\/Placemark>/g)) {
    const f = (k: string) => m[0].match(new RegExp(`<SimpleData name="${k}">([^<]*)</SimpleData>`))?.[1] ?? '';
    const code = f('code'),
      weight = WEIGHT[code];
    if (!weight || !f('approval').startsWith('Adopted')) continue;
    const name = f('clean_name')
      .replace(/&apos;/g, "'")
      .replace(/&quot;/g, '"')
      .replace(/&amp;/g, '&');
    const lon = ((Number(f('center_lon')) + 540) % 360) - 180,
      lat = Number(f('center_lat'));
    const d = Math.max(1, Number(f('diameter')) || 1);
    if (!name || !Number.isFinite(lon) || !Number.isFinite(lat)) continue;
    add(name, lat, lon, Math.round(d * d * weight), f('type').split(',')[0].trim() || code);
  }
  return out.sort((a, b) => b[3] - a[3]);
}

/** Dark to bright, as biome slots: higher precedence (looks.ts) is brighter. */
const SHADE_BIOMES: readonly Biome[] = [Biome.Basalt0, Biome.Basalt1, Biome.Basalt2, Biome.Basalt3, Biome.Basalt4, Biome.Basalt5];

async function main(): Promise<void> {
  mkdirSync(RAW, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const radar = await averaged(RADAR_URL, 0, 2);
  log('radar read');
  const elev = await averaged(TOPO_URL, -32768, 1);
  fillGaps(radar);
  fillGaps(elev);
  writeFileSync(resolve(OUT, 'roughness.bin'), roughness(radar, elev));
  if (process.argv.includes('--roughness')) return log(`wrote ${resolve(OUT, 'roughness.bin')}`);
  const named = await places();
  let top = 0;
  for (let i = 0; i < W * H; i++) if (elev[i] > elev[top]) top = i;
  const topLat = 90 - ((Math.floor(top / W) + 0.5) / H) * 180,
    topLon = (((top % W) + 0.5) / W) * 360 - 180;
  log(`${named.length} named places; the highest tile ${elev[top].toFixed(0)} m at ${topLat.toFixed(1)}, ${topLon.toFixed(1)} (Maxwell Montes: 65.2, 3.3)`);
  if (Math.abs(topLat - 65.2) > 3 || Math.abs(topLon - 3.3) > 6) throw new Error('the topography is not laid out as expected');

  // brightness: the radar's, the swaths' seams smoothed a little, times a hillshade lit from the west-northwest
  const a = blur(radar, 1);
  const sorted = Float32Array.from(a).sort();
  const lo = sorted[Math.floor(sorted.length * 0.02)],
    hi = sorted[Math.floor(sorted.length * 0.98)];
  const TILE_M = (2 * Math.PI * RADIUS) / W;
  const EXAG = 24; // (a tile is 37 km: without it nothing would show)
  const sun = { x: -0.75, y: -0.35, z: 0.56 },
    sl = Math.hypot(sun.x, sun.y, sun.z);
  const bright = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const lat = 90 - ((y + 0.5) / H) * 180;
    // (toward the poles a tile is narrower on the ground: slope and brightness over as many as make the same distance)
    const cos = Math.max(0.01, Math.cos((lat * Math.PI) / 180));
    const k = Math.min(64, Math.max(1, Math.round(1 / cos))),
      r = k >> 1;
    const e = (xx: number, yy: number) => elev[Math.min(H - 1, Math.max(0, yy)) * W + ((xx + W) % W)];
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let d = -r; d <= r; d++) s += a[y * W + ((x + d + W) % W)];
      const gx = ((e(x + k, y) - e(x - k, y)) / (2 * TILE_M * cos * k)) * EXAG,
        gy = ((e(x, y + 1) - e(x, y - 1)) / (2 * TILE_M)) * EXAG;
      const lambert = (-gx * sun.x - gy * sun.y + sun.z) / (Math.hypot(gx, gy, 1) * sl);
      const shade = Math.max(0, lambert) / (sun.z / sl); // 1 on flat ground
      const alv = Math.min(1, Math.max(0, (s / (2 * r + 1) - lo) / (hi - lo)));
      bright[y * W + x] = (0.25 + 0.75 * alv) * (0.55 + 0.45 * Math.min(1.6, shade));
    }
  }
  const bs = Float32Array.from(bright).sort();
  const cuts = [0.1, 0.28, 0.52, 0.76, 0.92].map((q) => bs[Math.floor(bs.length * q)]);
  const base = new Uint8Array(W * H),
    elevI = new Int16Array(W * H);
  for (let i = 0; i < W * H; i++) {
    let k = 0;
    while (k < 5 && bright[i] > cuts[k]) k++;
    base[i] = SHADE_BIOMES[k] & BASE_BIOME_MASK;
    elevI[i] = Math.round(elev[i]);
  }

  writeFileSync(resolve(OUT, 'base.bin'), base);
  writeFileSync(resolve(OUT, 'elevation.bin'), Buffer.from(elevI.buffer));
  writeFileSync(resolve(OUT, 'hazards.bin'), new Uint8Array((W / CHUNK) * (H / CHUNK))); // (nothing stands there to hit)
  writeFileSync(resolve(OUT, 'places.json'), JSON.stringify({ generatedAt: new Date().toISOString(), source: NAMES_URL, places: named }));
  writeFileSync(
    resolve(OUT, 'base.json'),
    JSON.stringify(
      {
        w: W,
        h: H,
        version: BASE_VERSION,
        planet: 'venus',
        layout: 'one byte per tile: bits 0-4 biome, 22-27 basalt shade (darkest to brightest); no water, trees or ice',
        generatedAt: new Date().toISOString(),
        elevation: 'elevation.bin: Int16 little-endian per tile, metres above the mean radius (Magellan)',
        roughness: 'roughness.bin: one byte per tile, 1 (smooth) to 5, from the radar and the slopes',
        hazards: 'hazards.bin: none',
        sources: [RADAR_URL, TOPO_URL, NAMES_URL],
      },
      null,
      2,
    ),
  );
  const px = new Uint8Array(W * H * 4);
  for (let i = 0; i < W * H; i++) {
    const c = GROUND_PALETTES[base[i] as Biome].dirt;
    px.set([(c >> 16) & 255, (c >> 8) & 255, c & 255, 255], i * 4);
  }
  writeFileSync(resolve(OUT, 'preview.png'), writePngRgb({ w: W, h: H, px }));
  log(`wrote ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
