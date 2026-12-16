// Reading a zip's first matching file, for the generators (the gazetteer's KMZ files).
import { inflateRawSync } from 'node:zlib';

/** The first file in a zip whose name matches (stored or deflated): enough for a KMZ. */
export function unzipFirst(zip: Buffer, name: RegExp): string {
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
