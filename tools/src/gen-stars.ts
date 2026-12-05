// The stars behind the globe (client/src/globe.ts): every star of the Yale Bright Star Catalogue (5th revised
// edition, Hoffleit & Warren 1991) down to magnitude MAX_MAG, about what the eye sees on a dark night, with what is
// shown when one is clicked: its IAU proper name (the IAU Catalog of Star Names, WGSN), its Bayer letter and Flamsteed
// number, its constellation (from the official IAU boundaries, Roman 1987), its spectral type and its parallax.
// Places are moved by their proper motion to EPOCH (on the J2000 equator; the client precesses them to the date).
// Writes client/public/assets/stars.json (what is drawn), brightest first:
//   { source, epoch, equinox, maxMag, stars: [[ra, dec (degrees), V, B-V or null], ...] }
// and stars-info.json (what a click shows, fetched only then), the same stars in the same order:
//   { source, cons: { abbr: [name, genitive] }, stars: [[HR, Bayer ('α¹' or ''), Flamsteed (or 0), constellation
//     (abbr), spectral type, parallax (arcsec, or 0), IAU name (or '')], ...] }
// Run: npm run gen:stars -w tools (downloads the catalogues into data/raw/stars the first time)
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { gunzipSync } from 'node:zlib';
import { precessionMatrix, raDecOf, skyUnit } from '@globalcity/shared';

const ROOT = resolve(dirname(fileURLToPath(import.meta.url)), '../..');
const RAW = resolve(ROOT, 'data/raw/stars');
const BSC_URL = 'http://tdc-www.harvard.edu/catalogs/bsc5.dat.gz';
const CSN_URL = 'https://www.pas.rochester.edu/~emamajek/WGSN/IAU-CSN.txt';
const ROMAN_URL = 'https://vizier.cfa.harvard.edu/viz-bin/asu-tsv?-source=VI/42/data&-out.all&-out.max=unlimited';
const OUT = resolve(ROOT, 'client/public/assets/stars.json');
const OUT_INFO = resolve(ROOT, 'client/public/assets/stars-info.json');
const MAX_MAG = 6.0;
/** The stars' places are for this year (proper motion from 2000; Arcturus has moved an arcminute since). */
const EPOCH = 2026;

/** The 88 constellations: IAU abbreviation, name, genitive (for "α Canis Majoris"). */
const CONSTELLATIONS: Record<string, [string, string]> = {
  And: ['Andromeda', 'Andromedae'],
  Ant: ['Antlia', 'Antliae'],
  Aps: ['Apus', 'Apodis'],
  Aqr: ['Aquarius', 'Aquarii'],
  Aql: ['Aquila', 'Aquilae'],
  Ara: ['Ara', 'Arae'],
  Ari: ['Aries', 'Arietis'],
  Aur: ['Auriga', 'Aurigae'],
  Boo: ['Boötes', 'Boötis'],
  Cae: ['Caelum', 'Caeli'],
  Cam: ['Camelopardalis', 'Camelopardalis'],
  Cnc: ['Cancer', 'Cancri'],
  CVn: ['Canes Venatici', 'Canum Venaticorum'],
  CMa: ['Canis Major', 'Canis Majoris'],
  CMi: ['Canis Minor', 'Canis Minoris'],
  Cap: ['Capricornus', 'Capricorni'],
  Car: ['Carina', 'Carinae'],
  Cas: ['Cassiopeia', 'Cassiopeiae'],
  Cen: ['Centaurus', 'Centauri'],
  Cep: ['Cepheus', 'Cephei'],
  Cet: ['Cetus', 'Ceti'],
  Cha: ['Chamaeleon', 'Chamaeleontis'],
  Cir: ['Circinus', 'Circini'],
  Col: ['Columba', 'Columbae'],
  Com: ['Coma Berenices', 'Comae Berenices'],
  CrA: ['Corona Australis', 'Coronae Australis'],
  CrB: ['Corona Borealis', 'Coronae Borealis'],
  Crv: ['Corvus', 'Corvi'],
  Crt: ['Crater', 'Crateris'],
  Cru: ['Crux', 'Crucis'],
  Cyg: ['Cygnus', 'Cygni'],
  Del: ['Delphinus', 'Delphini'],
  Dor: ['Dorado', 'Doradus'],
  Dra: ['Draco', 'Draconis'],
  Equ: ['Equuleus', 'Equulei'],
  Eri: ['Eridanus', 'Eridani'],
  For: ['Fornax', 'Fornacis'],
  Gem: ['Gemini', 'Geminorum'],
  Gru: ['Grus', 'Gruis'],
  Her: ['Hercules', 'Herculis'],
  Hor: ['Horologium', 'Horologii'],
  Hya: ['Hydra', 'Hydrae'],
  Hyi: ['Hydrus', 'Hydri'],
  Ind: ['Indus', 'Indi'],
  Lac: ['Lacerta', 'Lacertae'],
  Leo: ['Leo', 'Leonis'],
  LMi: ['Leo Minor', 'Leonis Minoris'],
  Lep: ['Lepus', 'Leporis'],
  Lib: ['Libra', 'Librae'],
  Lup: ['Lupus', 'Lupi'],
  Lyn: ['Lynx', 'Lyncis'],
  Lyr: ['Lyra', 'Lyrae'],
  Men: ['Mensa', 'Mensae'],
  Mic: ['Microscopium', 'Microscopii'],
  Mon: ['Monoceros', 'Monocerotis'],
  Mus: ['Musca', 'Muscae'],
  Nor: ['Norma', 'Normae'],
  Oct: ['Octans', 'Octantis'],
  Oph: ['Ophiuchus', 'Ophiuchi'],
  Ori: ['Orion', 'Orionis'],
  Pav: ['Pavo', 'Pavonis'],
  Peg: ['Pegasus', 'Pegasi'],
  Per: ['Perseus', 'Persei'],
  Phe: ['Phoenix', 'Phoenicis'],
  Pic: ['Pictor', 'Pictoris'],
  Psc: ['Pisces', 'Piscium'],
  PsA: ['Piscis Austrinus', 'Piscis Austrini'],
  Pup: ['Puppis', 'Puppis'],
  Pyx: ['Pyxis', 'Pyxidis'],
  Ret: ['Reticulum', 'Reticuli'],
  Sge: ['Sagitta', 'Sagittae'],
  Sgr: ['Sagittarius', 'Sagittarii'],
  Sco: ['Scorpius', 'Scorpii'],
  Scl: ['Sculptor', 'Sculptoris'],
  Sct: ['Scutum', 'Scuti'],
  Ser: ['Serpens', 'Serpentis'],
  Sex: ['Sextans', 'Sextantis'],
  Tau: ['Taurus', 'Tauri'],
  Tel: ['Telescopium', 'Telescopii'],
  Tri: ['Triangulum', 'Trianguli'],
  TrA: ['Triangulum Australe', 'Trianguli Australis'],
  Tuc: ['Tucana', 'Tucanae'],
  UMa: ['Ursa Major', 'Ursae Majoris'],
  UMi: ['Ursa Minor', 'Ursae Minoris'],
  Vel: ['Vela', 'Velorum'],
  Vir: ['Virgo', 'Virginis'],
  Vol: ['Volans', 'Volantis'],
  Vul: ['Vulpecula', 'Vulpeculae'],
};

/** The BSC's Bayer letters (bsc5.readme), as Greek. */
const GREEK: Record<string, string> = {
  Alp: 'α',
  Bet: 'β',
  Gam: 'γ',
  Del: 'δ',
  Eps: 'ε',
  Zet: 'ζ',
  Eta: 'η',
  The: 'θ',
  Iot: 'ι',
  Kap: 'κ',
  Lam: 'λ',
  Mu: 'μ',
  Nu: 'ν',
  Xi: 'ξ',
  Omi: 'ο',
  Pi: 'π',
  Rho: 'ρ',
  Sig: 'σ',
  Tau: 'τ',
  Ups: 'υ',
  Phi: 'φ',
  Chi: 'χ',
  Psi: 'ψ',
  Ome: 'ω',
};
const SUPERSCRIPT = '⁰¹²³⁴⁵⁶⁷⁸⁹';

async function raw(name: string, url: string): Promise<Buffer> {
  const path = resolve(RAW, name);
  if (!existsSync(path)) {
    mkdirSync(RAW, { recursive: true });
    const r = await fetch(url);
    if (!r.ok) throw new Error(`${url}: ${r.status}`);
    writeFileSync(path, Buffer.from(await r.arrayBuffer()));
  }
  return readFileSync(path);
}

/**
 * The constellation a J2000 place lies in: Roman, N.G. (1987), "Identification of a Constellation From a Position",
 * PASP 99, 695 (CDS VI/42). The IAU boundaries (Delporte 1930) run along lines of right ascension and declination of
 * the equinox of B1875, so the place is precessed there and the table read top down: the first band whose lower
 * declination is below it and whose right ascensions span it.
 */
function constellationFinder(tsv: string): (ra: number, dec: number) => string {
  const rows: [number, number, number, string][] = [];
  for (const line of tsv.split('\n')) {
    const f = line.split('\t');
    if (line.startsWith('#') || f.length < 5 || !/^\s*\d+\s*$/.test(f[0])) continue;
    rows.push([Number(f[1]) * 15, Number(f[2]) * 15, Number(f[3]), f[4].trim()]);
  }
  if (rows.length < 300) throw new Error('constellation table: too few rows');
  const P = precessionMatrix((2405889.258550475 - 2440587.5) * 86_400_000); // J2000 -> B1875
  return (ra, dec) => {
    const u = skyUnit(ra, dec);
    const p = raDecOf([P[0] * u[0] + P[1] * u[1] + P[2] * u[2], P[3] * u[0] + P[4] * u[1] + P[5] * u[2], P[6] * u[0] + P[7] * u[1] + P[8] * u[2]]);
    for (const [lo, hi, de, con] of rows) if (p.dec >= de && p.ra >= lo && p.ra < hi) return con;
    return '';
  };
}

/** IAU proper names by HR number (and by HD number, for the few the IAU lists by HD). */
function iauNames(txt: string): { byHr: Map<number, string>; byHd: Map<number, string> } {
  const byHr = new Map<number, string>(),
    byHd = new Map<number, string>();
  for (const line of txt.split('\n')) {
    if (line.startsWith('#') || line.startsWith('$') || line.length < 60) continue;
    // fixed columns: the ASCII name (0-17), the name with diacritics, then the designation ("HR 897", "HD 168746")
    const m = /(HR|HD) +(\d+) /.exec(line.slice(18));
    if (!m) continue;
    const name = line.slice(18, 18 + m.index).trim();
    (m[1] === 'HR' ? byHr : byHd).set(Number(m[2]), name);
  }
  return { byHr, byHd };
}

type Row = [number, number, number, number | null, number, string, number, string, string, number, string];

async function main(): Promise<void> {
  const bsc = gunzipSync(await raw('bsc5.dat.gz', BSC_URL)).toString('latin1');
  const names = iauNames((await raw('IAU-CSN.txt', CSN_URL)).toString('utf8'));
  const conOf = constellationFinder((await raw('roman1987-constellations.tsv', ROMAN_URL)).toString('utf8'));
  // fixed columns (bsc5.readme): HR 1-4, name 5-14 (Flamsteed 5-7, Bayer 8-10 and its index 11, constellation 12-14),
  // HD 26-31, J2000 RA h m s in 76-83, Dec sign d m s in 84-90, V in 103-107, B-V in 110-114, spectral type 128-147,
  // proper motion (arcsec a year, RA as a great circle) 149-160, parallax 162-166
  const col = (line: string, a: number, b: number): string => line.slice(a - 1, b).trim();
  const r2 = (n: number): number => Math.round(n * 100) / 100;
  const r3 = (n: number): number => Math.round(n * 1000) / 1000;
  const stars: Row[] = [];
  let mismatched = 0,
    named = 0;
  for (const line of bsc.split('\n')) {
    const vs = col(line, 103, 107),
      rah = col(line, 76, 77);
    if (!vs || !rah) continue; // (a few entries are not stars, or have no J2000 place)
    const v = Number(vs);
    if (!(v <= MAX_MAG)) continue;
    const hr = Number(col(line, 1, 4)),
      hd = Number(col(line, 26, 31));
    let ra = (Number(rah) + Number(col(line, 78, 79)) / 60 + Number(col(line, 80, 83)) / 3600) * 15;
    let dec = (col(line, 84, 84) === '-' ? -1 : 1) * (Number(col(line, 85, 86)) + Number(col(line, 87, 88)) / 60 + Number(col(line, 89, 90)) / 3600);
    const pmRa = Number(col(line, 149, 154)) || 0,
      pmDe = Number(col(line, 155, 160)) || 0;
    ra = (((ra + (pmRa * (EPOCH - 2000)) / 3600 / Math.cos((dec * Math.PI) / 180)) % 360) + 360) % 360;
    dec += (pmDe * (EPOCH - 2000)) / 3600;
    const bvs = col(line, 110, 114);
    const bayer = GREEK[col(line, 8, 10)] ? GREEK[col(line, 8, 10)] + (/\d/.test(line[10]) ? SUPERSCRIPT[Number(line[10])] : '') : '';
    const flam = Number(col(line, 5, 7)) || 0;
    const con = conOf(ra, dec);
    const bscCon = col(line, 12, 14);
    if (bscCon && CONSTELLATIONS[bscCon] && bscCon !== con) mismatched++;
    const plx = Number(col(line, 162, 166)) || 0;
    const name = names.byHr.get(hr) ?? (hd ? names.byHd.get(hd) : undefined) ?? '';
    if (name) named++;
    stars.push([r3(ra), r3(dec), r2(v), bvs ? r2(Number(bvs)) : null, hr, bayer, flam, con, col(line, 128, 147), plx > 0 ? plx : 0, name]);
  }
  stars.sort((a, b) => a[2] - b[2]);
  for (const s of stars) if (!CONSTELLATIONS[s[7]]) throw new Error(`HR ${s[4]}: no constellation (${s[7]})`);
  const credit = 'Yale Bright Star Catalogue, 5th revised ed. (Hoffleit & Warren 1991), ' + BSC_URL;
  writeFileSync(OUT, JSON.stringify({ source: credit, epoch: EPOCH, equinox: 'J2000', maxMag: MAX_MAG, stars: stars.map((s) => s.slice(0, 4)) }) + '\n');
  writeFileSync(
    OUT_INFO,
    JSON.stringify({
      source: `${credit}; names: IAU Catalog of Star Names (IAU WGSN), ${CSN_URL}; constellations: Roman (1987), CDS VI/42`,
      cons: CONSTELLATIONS,
      stars: stars.map((s) => s.slice(4)),
    }) + '\n',
  );
  console.log(`${stars.length} stars to magnitude ${MAX_MAG}, ${named} with IAU names, ${mismatched} where the BSC's constellation differs: ${OUT}`);
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
