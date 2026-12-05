// Generates Mars (data/world-mars): 8192 x 4096 tiles, about 2.6 km each (the Earth's are 2.4 km, the Moon's 2.7),
// from real Martian data, all public domain (NASA, USGS):
//   - MGS MOLA elevation, 32 pixels per degree (MEGDR, PDS Geosciences Node): 133 MB, read whole
//   - the Viking colorized global mosaic, 925 m a pixel (USGS Astrogeology), read a row at a time: the 800 MB
//     mosaic is raw bytes, a strip per row and colour, so only the 4096 rows of each colour the world needs are
//     fetched (about 280 MB)
//   - MGS TES albedo, 8 pixels per degree (USGS Astrogeology), 17 MB: the broad brightness, where the Viking
//     mosaic's seams are off
//   - IAU Mars nomenclature (USGS Gazetteer of Planetary Nomenclature): craters, montes, valles, plana, terrae and
//     the landing sites name the cities
// There is no water, no trees and no weather. The ground is Mars' biomes (shared/src/terrain.ts and biomeart.ts): six
// shades of rust, from the colour's brightness (dark basalt sand to bright dust) times a hillshade from the
// elevation, so craters, volcanoes and canyons show on the map and under the city; and the polar caps, where the
// mosaic is white. Raw data is cached in MARS_RAW (default data/raw/mars). Run: npm run gen:mars -w tools
// (WORLD_OUT=<dir> writes elsewhere; default data/world-mars)
import { mkdirSync, existsSync, writeFileSync, readFileSync, renameSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { inflateRawSync } from 'node:zlib';
import { fromFile, fromUrl } from 'geotiff';
import { Biome, CHUNK, BASE_BIOME_MASK, BASE_VERSION, GROUND_PALETTES, Disaster, hazardBit } from '@globalcity/shared';
import { writePngRgb } from './png.ts';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const RAW = resolve(ROOT, process.env.MARS_RAW || 'data/raw/mars');
const OUT = resolve(ROOT, process.env.WORLD_OUT || 'data/world-mars');
const W = 8192,
  H = 4096;
/** Mars' mean radius (m), as MOLA's grids are drawn on */
const RADIUS = 3396000;
const MOLA_URL = 'https://pds-geosciences.wustl.edu/mgs/mgs-m-mola-5-megdr-l3-v1/mgsl_300x/meg032/megt90n000fb.img';
const COLOUR_URL = 'https://asc-pds-services.s3.us-west-2.amazonaws.com/mosaic/Mars_Viking_ClrMosaic_global_925m.tif';
const NAMES_URL = 'https://asc-planetarynames-data.s3.us-west-2.amazonaws.com/MARS_nomenclature_center_pts.kmz';
const TES_URL = 'https://planetarymaps.usgs.gov/mosaic/Mars_MGS_TES_Albedo_mosaic_global_7410m.tif';

const t0 = Date.now();
const log = (s: string) => console.log(`[${((Date.now() - t0) / 1000).toFixed(1)}s] ${s}`);

async function download(url: string, file: string): Promise<void> {
  if (existsSync(file)) return;
  log(`downloading ${url}`);
  const r = await fetch(url);
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  writeFileSync(file + '.part', Buffer.from(await r.arrayBuffer()));
  renameSync(file + '.part', file);
}

/** MOLA topography (m above the areoid) resampled to W x H, x from longitude -180. */
async function elevation(): Promise<Float32Array> {
  const file = resolve(RAW, 'megt90n000fb.img');
  await download(MOLA_URL, file);
  const SW = 11520,
    SH = 5760; // 32 px/degree, longitude 0..360 east from column 0, latitude 90..-90; big-endian Int16
  const buf = readFileSync(file);
  if (buf.length !== SW * SH * 2) throw new Error(`megt90n000fb.img: ${buf.length} bytes, expected ${SW * SH * 2}`);
  const v = (a: number, b: number) => buf.readInt16BE((a * SW + b) * 2);
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const fy = ((y + 0.5) / H) * SH - 0.5,
      y0 = Math.max(0, Math.floor(fy)),
      y1 = Math.min(SH - 1, y0 + 1),
      ay = Math.min(1, Math.max(0, fy - y0));
    for (let x = 0; x < W; x++) {
      const lon = ((x + 0.5) / W) * 360 - 180;
      const fx = (((lon + 360) % 360) / 360) * SW - 0.5,
        x0 = (Math.floor(fx) + SW) % SW,
        x1 = (x0 + 1) % SW,
        ax = fx - Math.floor(fx);
      out[y * W + x] = (v(y0, x0) * (1 - ax) + v(y0, x1) * ax) * (1 - ay) + (v(y1, x0) * (1 - ax) + v(y1, x1) * ax) * ay;
    }
  }
  return out;
}

/** The Viking colour mosaic, W x H x RGB (0, 0, 0 = no data): one source row per world row, averaged across. */
async function colour(): Promise<Uint8Array> {
  const file = resolve(RAW, `colour_${W}x${H}.rgb`);
  if (existsSync(file)) return new Uint8Array(readFileSync(file));
  log(`reading the colour mosaic a row at a time (${COLOUR_URL})`);
  const tif = await fromUrl(COLOUR_URL);
  const im = await tif.getImage();
  const SW = im.getWidth(),
    SH = im.getHeight();
  const fd = im.fileDirectory;
  if (fd.getValue('Compression') !== 1 || fd.getValue('PlanarConfiguration') !== 2 || fd.getValue('RowsPerStrip') !== 1)
    throw new Error('the colour mosaic is not uncompressed, planar, a row per strip');
  // a strip per row and band: band b's row r is strip b * SH + r
  const offsets = (await fd.loadValue('StripOffsets')) as ArrayLike<number>;
  if (offsets.length !== 3 * SH) throw new Error(`${offsets.length} strips, expected ${3 * SH}`);
  const out = new Uint8Array(W * H * 3);
  const step = SW / W;
  let done = 0;
  const strip = async (from: number): Promise<Uint8Array> => {
    for (let attempt = 0; ; attempt++) {
      try {
        const r = await fetch(COLOUR_URL, { headers: { Range: `bytes=${from}-${from + SW - 1}` } });
        if (r.status !== 206) throw new Error(`HTTP ${r.status}`);
        const b = new Uint8Array(await r.arrayBuffer());
        if (b.length !== SW) throw new Error(`${b.length} bytes`);
        return b;
      } catch (e) {
        if (attempt >= 4) throw new Error(`colour strip at ${from}: ${(e as Error).message}`, { cause: e });
        await new Promise((res) => setTimeout(res, 1000 * (attempt + 1)));
      }
    }
  };
  const row = async (y: number): Promise<void> => {
    const line = Math.min(SH - 1, Math.floor(((y + 0.5) / H) * SH));
    const bands = await Promise.all([0, 1, 2].map((b) => strip(Number(offsets[b * SH + line]))));
    for (let x = 0; x < W; x++) {
      let r = 0,
        g = 0,
        bl = 0,
        n = 0;
      for (let i = Math.floor(x * step); i < Math.floor((x + 1) * step); i++) {
        if (!bands[0][i] && !bands[1][i] && !bands[2][i]) continue;
        r += bands[0][i];
        g += bands[1][i];
        bl += bands[2][i];
        n++;
      }
      const o = (y * W + x) * 3;
      if (n) {
        out[o] = Math.max(1, Math.round(r / n));
        out[o + 1] = Math.round(g / n);
        out[o + 2] = Math.round(bl / n);
      }
    }
    if (++done % 256 === 0) log(`colour: ${done}/${H} rows`);
  };
  let next = 0;
  await Promise.all(
    Array.from({ length: 8 }, async () => {
      while (next < H) await row(next++);
    }),
  );
  writeFileSync(file + '.part', out);
  renameSync(file + '.part', file);
  return out;
}

/** TES albedo (Lambert albedo, about 0.08 dark to 0.3 bright) resampled to W x H. */
async function tesAlbedo(): Promise<Float32Array> {
  const file = resolve(RAW, 'Mars_MGS_TES_Albedo_mosaic_global_7410m.tif');
  await download(TES_URL, file);
  const im = await (await fromFile(file)).getImage();
  const SW = im.getWidth(),
    SH = im.getHeight(); // 8 px/degree, longitude -180 from column 0, latitude 90..-90
  const [src] = (await im.readRasters()) as unknown as ArrayLike<number>[];
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const fy = Math.min(SH - 1, Math.max(0, ((y + 0.5) / H) * SH - 0.5)),
      y0 = Math.floor(fy),
      y1 = Math.min(SH - 1, y0 + 1),
      ay = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = ((x + 0.5) / W) * SW - 0.5,
        x0 = (Math.floor(fx) + SW) % SW,
        x1 = (x0 + 1) % SW,
        ax = fx - Math.floor(fx);
      const v = (r: number, c: number) => src[r * SW + c];
      out[y * W + x] = (v(y0, x0) * (1 - ax) + v(y0, x1) * ax) * (1 - ay) + (v(y1, x0) * (1 - ax) + v(y1, x1) * ax) * ay;
    }
  }
  return out;
}

/** `a` smoothed to a coarse grid (F x F tiles a cell), box-blurred twice by r cells, read back bilinearly. */
function lowPass(a: Float32Array, F: number, r: number): Float32Array {
  const cw = W / F,
    ch = H / F;
  let g = new Float32Array(cw * ch);
  for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) g[Math.floor(y / F) * cw + Math.floor(x / F)] += a[y * W + x] / (F * F);
  for (let pass = 0; pass < 2; pass++) {
    const t = new Float32Array(cw * ch),
      o = new Float32Array(cw * ch);
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) {
        let s = 0;
        for (let d = -r; d <= r; d++) s += g[y * cw + ((x + d + cw) % cw)];
        t[y * cw + x] = s / (2 * r + 1);
      }
    for (let y = 0; y < ch; y++)
      for (let x = 0; x < cw; x++) {
        let s = 0,
          n = 0;
        for (let d = -r; d <= r; d++) {
          const yy = y + d;
          if (yy < 0 || yy >= ch) continue;
          s += t[yy * cw + x];
          n++;
        }
        o[y * cw + x] = s / n;
      }
    g = o;
  }
  const out = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const fy = Math.min(ch - 1, Math.max(0, (y + 0.5) / F - 0.5)),
      y0 = Math.floor(fy),
      y1 = Math.min(ch - 1, y0 + 1),
      ay = fy - y0;
    for (let x = 0; x < W; x++) {
      const fx = (x + 0.5) / F - 0.5,
        x0 = (Math.floor(fx) + cw) % cw,
        x1 = (x0 + 1) % cw,
        ax = fx - Math.floor(fx);
      out[y * W + x] = (g[y0 * cw + x0] * (1 - ax) + g[y0 * cw + x1] * ax) * (1 - ay) + (g[y1 * cw + x0] * (1 - ax) + g[y1 * cw + x1] * ax) * ay;
    }
  }
  return out;
}

/**
 * The Viking mosaic is pieced together from 57 orbits' images under different skies, and some of its seams show as
 * broad bands of the wrong brightness (one runs across Elysium and Utopia). TES's albedo was mapped over years from
 * one orbit, but in narrow strips. Take the broad brightness (over a hundred kilometres or so) from TES and the detail
 * from Viking: Viking's luminance times TES's smoothed albedo over Viking's smoothed own, TES put on Viking's scale.
 * Towards the poles, where TES saw seasonal frost, Viking alone.
 */
function regionalAlbedo(lum: Float32Array, tes: Float32Array): void {
  const F = 8,
    R = 3; // cells of 8 tiles, blurred twice over 7: about 150 km across
  const vl = lowPass(lum, F, R),
    tl = lowPass(tes, F, R);
  // least squares vl ~ k * tl + c over the latitudes TES is trusted
  let n = 0,
    sx = 0,
    sy = 0,
    sxx = 0,
    sxy = 0;
  for (let y = 0; y < H; y++) {
    if (Math.abs(90 - ((y + 0.5) / H) * 180) > 55) continue;
    for (let x = 0; x < W; x += 4) {
      const i = y * W + x;
      n++;
      sx += tl[i];
      sy += vl[i];
      sxx += tl[i] * tl[i];
      sxy += tl[i] * vl[i];
    }
  }
  const k = (n * sxy - sx * sy) / (n * sxx - sx * sx),
    c = (sy - k * sx) / n;
  log(`TES albedo to Viking luminance: ${k.toFixed(3)} x + ${c.toFixed(3)}`);
  for (let y = 0; y < H; y++) {
    const lat = Math.abs(90 - ((y + 0.5) / H) * 180);
    const w = Math.min(1, Math.max(0, (65 - lat) / 10));
    if (!w) continue;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      const ratio = Math.max(0.5, Math.min(2, (k * tl[i] + c) / Math.max(0.02, vl[i])));
      lum[i] *= 1 + w * (ratio - 1);
    }
  }
}

/** Fill gaps (NaN) from the nearest data along the row, then the row's mean. */
function fillGaps(a: Float32Array): void {
  for (let y = 0; y < H; y++) {
    let last = NaN,
      s = 0,
      n = 0;
    for (let x = 0; x < W; x++) {
      const v = a[y * W + x];
      if (!Number.isNaN(v)) {
        s += v;
        n++;
      }
    }
    const mean = n ? s / n : 0.5;
    for (let x = 0; x < W; x++) {
      const v = a[y * W + x];
      if (Number.isNaN(v)) a[y * W + x] = Number.isNaN(last) ? mean : last;
      else last = v;
    }
  }
}

/** Box blur (radius r), wrapping east-west. */
function blur(src: Float32Array, r: number): Float32Array {
  const tmp = new Float32Array(W * H),
    out = new Float32Array(W * H);
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0;
      for (let d = -r; d <= r; d++) s += src[y * W + ((x + d + W) % W)];
      tmp[y * W + x] = s / (2 * r + 1);
    }
  for (let y = 0; y < H; y++)
    for (let x = 0; x < W; x++) {
      let s = 0,
        n = 0;
      for (let d = -r; d <= r; d++) {
        const yy = y + d;
        if (yy < 0 || yy >= H) continue;
        s += tmp[yy * W + x];
        n++;
      }
      out[y * W + x] = s / n;
    }
  return out;
}

/** Row y of `src` averaged over k tiles east-west (wrapping). */
function boxRow(src: Float32Array, y: number, k: number): Float32Array {
  const out = new Float32Array(W),
    r = k >> 1;
  for (let x = 0; x < W; x++) {
    let s = 0;
    for (let d = -r; d <= r; d++) s += src[y * W + ((x + d + W) % W)];
    out[x] = s / (2 * r + 1);
  }
  return out;
}

interface Place {
  name: string;
  x: number;
  y: number;
  pop: number;
  kind: string;
}

/** Where landers came down (planetocentric latitude, east longitude), with the names their sites were given. The
 *  gazetteer doesn't list them. */
const LANDING_SITES: [string, number, number][] = [
  ['Thomas Mutch Memorial Station', 22.697, -48.222], // Viking 1, Chryse Planitia, 1976
  ['Gerald Soffen Memorial Station', 47.668, 134.282], // Viking 2, Utopia Planitia, 1976
  ['Carl Sagan Memorial Station', 19.13, -33.22], // Mars Pathfinder, Ares Vallis, 1997
  ['Columbia Memorial Station', -14.568, 175.473], // Spirit, Gusev, 2004
  ['Challenger Memorial Station', -1.946, -5.527], // Opportunity, Meridiani Planum, 2004
  ['Green Valley', 68.219, -125.749], // Phoenix, Vastitas Borealis, 2008
  ['Bradbury Landing', -4.589, 137.442], // Curiosity, Gale, 2012
  ['InSight Landing', 4.502, 135.623], // InSight, Elysium Planitia, 2018
  ['Octavia E. Butler Landing', 18.445, 77.451], // Perseverance, Jezero, 2021
  ['Zhurong Landing', 25.066, 109.925], // Tianwen-1's Zhurong, Utopia Planitia, 2021
  ['Mars 3 Landing', -45, -158], // Mars 3, Terra Sirenum, 1971: the first soft landing
];

/** Named features from the IAU gazetteer and the landing sites: landing sites first, then the big plains and
 *  highlands, then craters, mountains and canyons by size. */
async function places(): Promise<Place[]> {
  const kmz = resolve(RAW, 'MARS_nomenclature_center_pts.kmz');
  await download(NAMES_URL, kmz);
  const kml = unzipFirst(readFileSync(kmz), /\.kml$/);
  const out: Place[] = [];
  const tileOf = (lat: number, lon: number) => ({
    x: Math.min(W - 1, Math.max(0, Math.floor(((lon + 180) / 360) * W))),
    y: Math.min(H - 1, Math.max(0, Math.floor(((90 - lat) / 180) * H))),
  });
  for (const [name, lat, lon] of LANDING_SITES) out.push({ name, ...tileOf(lat, lon), pop: 2e9, kind: 'Landing site' });
  // weight per feature type (pop = diameter squared times this)
  const WEIGHT: Record<string, number> = {
    PL: 40, // planitia
    VS: 40, // vastitas
    PM: 30, // planum
    TA: 30, // terra
    PA: 25, // palus
    AA: 20, // crater
    MO: 20, // mons, montes
    TH: 15, // tholus
    PE: 15, // patera
    CM: 15, // chasma
    CH: 15, // chaos
    LB: 12, // labyrinthus
    VA: 10, // vallis
    MN: 10, // mensa
    AL: 8, // albedo feature
    CO: 8, // colles
    RU: 8, // rupes
    FO: 6, // fossa
    CA: 6, // catena
    CB: 6, // cavus
    SU: 6, // sulcus
    SC: 6, // scopulus
    UN: 6, // undae
    LN: 6, // lingula
    FL: 6, // fluctus
    LA: 6, // labes
    DO: 5, // dorsum
    SE: 5, // serpens
  };
  for (const m of kml.matchAll(/<Placemark[\s\S]*?<\/Placemark>/g)) {
    const p = m[0];
    const f = (k: string) => p.match(new RegExp(`<SimpleData name="${k}">([^<]*)</SimpleData>`))?.[1] ?? '';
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
    const type = f('type').split(',')[0].trim();
    out.push({ name, ...tileOf(lat, lon), pop: Math.round(d * d * weight), kind: code === 'AL' ? 'Albedo feature' : type || code });
  }
  out.sort((a, b) => b.pop - a.pop);
  return out;
}

/** The first file in a zip whose name matches (stored or deflated): enough for a KMZ. */
function unzipFirst(zip: Buffer, name: RegExp): string {
  let o = 0;
  while (o + 30 <= zip.length && zip.readUInt32LE(o) === 0x04034b50) {
    const method = zip.readUInt16LE(o + 8),
      csize = zip.readUInt32LE(o + 18),
      nlen = zip.readUInt16LE(o + 26),
      xlen = zip.readUInt16LE(o + 28);
    const fname = zip.toString('utf8', o + 30, o + 30 + nlen);
    const data = zip.subarray(o + 30 + nlen + xlen, o + 30 + nlen + xlen + csize);
    if (name.test(fname)) return (method === 8 ? inflateRawSync(data) : data).toString('utf8');
    o += 30 + nlen + xlen + csize;
  }
  throw new Error(`no ${name} in the zip`);
}

/** Rust shades from dark to bright, as biome slots: higher precedence (looks.ts) is brighter, so bright dust frays
 *  into the darker sand next to it. */
export const SHADE_BIOMES: readonly Biome[] = [Biome.Rust0, Biome.Rust1, Biome.Rust2, Biome.Rust3, Biome.Rust4, Biome.Rust5];

async function main(): Promise<void> {
  mkdirSync(RAW, { recursive: true });
  mkdirSync(OUT, { recursive: true });
  const [elev, rgb, named] = await Promise.all([elevation(), colour(), places()]);
  log(`${named.length} named places`);

  // per tile: the colour's brightness and whiteness (how little redder than blue: the ice caps are white)
  const lum = new Float32Array(W * H),
    white = new Float32Array(W * H);
  for (let i = 0; i < W * H; i++) {
    const r = rgb[i * 3],
      g = rgb[i * 3 + 1],
      b = rgb[i * 3 + 2];
    if (!r && !g && !b) {
      lum[i] = white[i] = NaN;
      continue;
    }
    lum[i] = (0.299 * r + 0.587 * g + 0.114 * b) / 255;
    white[i] = b / Math.max(1, r);
  }
  fillGaps(lum);
  fillGaps(white);
  regionalAlbedo(lum, await tesAlbedo());
  const a = blur(lum, 1),
    wh = blur(white, 2);

  // the polar caps: white and bright, poleward of 70 degrees
  const cap = new Uint8Array(W * H);
  for (let y = 0; y < H; y++) {
    const lat = 90 - ((y + 0.5) / H) * 180;
    if (Math.abs(lat) < 70) continue;
    for (let x = 0; x < W; x++) {
      const i = y * W + x;
      if (wh[i] > CAP_WHITE && a[i] > CAP_LUM) cap[i] = 1;
    }
  }

  // brightness: the colour's, times a hillshade lit from the west-northwest, as on a shaded relief map
  const sorted = Float32Array.from(a).sort();
  const lo = sorted[Math.floor(sorted.length * 0.02)],
    hi = sorted[Math.floor(sorted.length * 0.98)];
  const TILE_M = (2 * Math.PI * RADIUS) / W; // metres per tile east-west at the equator (and north-south)
  const EXAG = 3; // vertical exaggeration, so craters and the volcanoes' gentle flanks read at 2.6 km a tile
  const sun = { x: -0.75, y: -0.35, z: 0.56 }; // from the west-northwest, about 34 degrees up
  const sl = Math.hypot(sun.x, sun.y, sun.z);
  const bright = new Float32Array(W * H);
  for (let y = 0; y < H; y++) {
    const lat = 90 - ((y + 0.5) / H) * 180;
    // toward the poles a tile is narrower on the ground: take the east-west slope and colour over as many tiles as
    // make the same distance, or the poles come out streaky
    const cos = Math.max(0.01, Math.cos((lat * Math.PI) / 180));
    const k = Math.min(256, Math.max(1, Math.round(1 / cos)));
    const dx = TILE_M * cos * k;
    const row = k > 1 ? boxRow(a, y, k) : a.subarray(y * W, (y + 1) * W);
    for (let x = 0; x < W; x++) {
      const e = (xx: number, yy: number) => elev[Math.min(H - 1, Math.max(0, yy)) * W + ((xx + W) % W)];
      const gx = ((e(x + k, y) - e(x - k, y)) / (2 * dx)) * EXAG,
        gy = ((e(x, y + 1) - e(x, y - 1)) / (2 * TILE_M)) * EXAG;
      const nl = Math.hypot(gx, gy, 1);
      const lambert = (-gx * sun.x - gy * sun.y + sun.z) / (nl * sl);
      const shade = Math.max(0, lambert) / (sun.z / sl); // 1 on flat ground
      const alv = Math.min(1, Math.max(0, (row[x] - lo) / (hi - lo)));
      bright[y * W + x] = (0.2 + 0.8 * alv) * (0.55 + 0.45 * Math.min(1.6, shade));
    }
  }
  // six shades by quantiles (of the ground outside the caps), so each is used about as much (more at the middle)
  const bs = Float32Array.from(bright.filter((_, i) => !cap[i])).sort();
  const cuts = [0.1, 0.25, 0.45, 0.68, 0.88].map((q) => bs[Math.floor(bs.length * q)]);
  const base = new Uint8Array(W * H);
  const counts = [0, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < W * H; i++) {
    if (cap[i]) {
      base[i] = Biome.PolarCap & BASE_BIOME_MASK;
      counts[6]++;
      continue;
    }
    let k = 0;
    while (k < 5 && bright[i] > cuts[k]) k++;
    base[i] = SHADE_BIOMES[k] & BASE_BIOME_MASK;
    counts[k]++;
  }
  log(`shades (dark to bright, then the caps): ${counts.map((c) => ((c / (W * H)) * 100).toFixed(1) + '%').join(' ')}`);

  const elevI = new Int16Array(W * H);
  for (let i = 0; i < W * H; i++) elevI[i] = Math.max(-32768, Math.min(32767, Math.round(elev[i])));
  // marsquakes can strike anywhere (InSight felt over 1300 of them); dust storms aren't a disaster here: in air a
  // hundredth as thick as the Earth's they don't knock anything down
  const hazards = new Uint8Array((W / CHUNK) * (H / CHUNK)).fill(hazardBit(Disaster.Earthquake));

  writeFileSync(resolve(OUT, 'base.bin'), base);
  writeFileSync(resolve(OUT, 'elevation.bin'), Buffer.from(elevI.buffer));
  writeFileSync(resolve(OUT, 'hazards.bin'), hazards);
  writeFileSync(
    resolve(OUT, 'places.json'),
    JSON.stringify({
      generatedAt: new Date().toISOString(),
      source: NAMES_URL,
      places: named.map((p) => [p.name, p.x, p.y, p.pop, p.kind]),
    }),
  );
  writeFileSync(
    resolve(OUT, 'base.json'),
    JSON.stringify(
      {
        w: W,
        h: H,
        version: BASE_VERSION,
        planet: 'mars',
        layout: 'one byte per tile: bits 0-4 biome, 15-20 rust shade (darkest to brightest), 21 polar cap; no water, trees or ice',
        generatedAt: new Date().toISOString(),
        elevation: 'elevation.bin: Int16 little-endian per tile, metres above the areoid (MOLA)',
        hazards: 'hazards.bin: marsquakes (earthquake, bit 0) everywhere',
        sources: [MOLA_URL, COLOUR_URL, TES_URL, NAMES_URL],
      },
      null,
      2,
    ),
  );
  // preview, 4x4 tiles per pixel, in the ground's colours
  const S = 4,
    mw = W / S,
    mh = H / S,
    px = new Uint8Array(mw * mh * 4);
  for (let y = 0; y < mh; y++)
    for (let x = 0; x < mw; x++) {
      const c = GROUND_PALETTES[(base[y * S * W + x * S] & BASE_BIOME_MASK) as Biome].dirt,
        o = (y * mw + x) * 4;
      px[o] = (c >> 16) & 255;
      px[o + 1] = (c >> 8) & 255;
      px[o + 2] = c & 255;
      px[o + 3] = 255;
    }
  writeFileSync(resolve(OUT, 'preview.png'), writePngRgb({ w: mw, h: mh, px }));
  log(`wrote ${OUT}`);
}

/** The caps: at least this blue for the red (the ground is about half) and this bright, in the colour mosaic. */
const CAP_WHITE = 0.8,
  CAP_LUM = 0.55;

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
