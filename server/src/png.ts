// Minimal PNG writers: 8-bit palette images (the map tiles) and 8-bit RGB (the weather grid, the tile skins); and a
// reader for 8-bit RGB and RGBA images without interlacing (the tile sheet, skins.ts).
import zlib from 'node:zlib';

const CRC = new Uint32Array(256);
for (let n = 0; n < 256; n++) {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  CRC[n] = c >>> 0;
}
function crc32(buf: Uint8Array): number {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i++) c = CRC[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}
function chunk(type: string, data: Uint8Array): Buffer {
  const out = Buffer.alloc(12 + data.length);
  out.writeUInt32BE(data.length, 0);
  out.write(type, 4, 'ascii');
  out.set(data, 8);
  out.writeUInt32BE(crc32(out.subarray(4, 8 + data.length)), 8 + data.length);
  return out;
}

/** `px`: w*h palette indices; `palette`: RGB per index; `alpha`: optional alpha per index (tRNS). */
export function encodeIndexedPng(w: number, h: number, px: Uint8Array, palette: readonly (readonly number[])[], alpha?: readonly number[]): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 3; // 8-bit, indexed colour
  const plte = Buffer.alloc(palette.length * 3);
  palette.forEach((c, i) => {
    plte[i * 3] = c[0];
    plte[i * 3 + 1] = c[1];
    plte[i * 3 + 2] = c[2];
  });
  const raw = Buffer.alloc((w + 1) * h);
  for (let y = 0; y < h; y++) raw.set(px.subarray(y * w, y * w + w), y * (w + 1) + 1); // filter 0 per row
  const parts = [Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('PLTE', plte)];
  if (alpha) {
    let last = alpha.length;
    while (last > 0 && alpha[last - 1] === 255) last--;
    parts.push(chunk('tRNS', Uint8Array.from(alpha.slice(0, last))));
  }
  parts.push(chunk('IDAT', zlib.deflateSync(raw, { level: 6 })), chunk('IEND', new Uint8Array(0)));
  return Buffer.concat(parts);
}

/** `rgb`: w*h*3 bytes, 8-bit truecolour (the weather grid, the tile skins); `level`: how hard to deflate. */
export function encodeRgbPng(w: number, h: number, rgb: Uint8Array, level = 9): Buffer {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(w, 0);
  ihdr.writeUInt32BE(h, 4);
  ihdr[8] = 8;
  ihdr[9] = 2; // 8-bit, RGB
  // filter 1 (Sub) on every row: each byte stored as the difference from the same channel one pixel to the left, which
  // turns smooth fields like the weather into runs of small numbers that deflate well (smaller here than Paeth)
  const stride = w * 3;
  const raw = Buffer.alloc((stride + 1) * h);
  for (let y = 0; y < h; y++) {
    const o = y * (stride + 1),
      src = y * stride;
    raw[o] = 1;
    for (let i = 0; i < stride; i++) raw[o + 1 + i] = (rgb[src + i] - (i >= 3 ? rgb[src + i - 3] : 0)) & 0xff;
  }
  return Buffer.concat([
    Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(raw, { level })),
    chunk('IEND', new Uint8Array(0)),
  ]);
}

/** An 8-bit RGB or RGBA PNG without interlacing, as w*h*4 bytes of RGBA. Throws on anything else. */
export function decodePng(buf: Uint8Array): { w: number; h: number; rgba: Uint8ClampedArray } {
  const b = Buffer.from(buf.buffer, buf.byteOffset, buf.byteLength);
  if (b.length < 8 || b.readUInt32BE(0) !== 0x89504e47 || b.readUInt32BE(4) !== 0x0d0a1a0a) throw new Error('not a PNG');
  let w = 0,
    h = 0,
    type = -1;
  const idat: Buffer[] = [];
  for (let o = 8; o + 12 <= b.length;) {
    const len = b.readUInt32BE(o),
      kind = b.toString('ascii', o + 4, o + 8),
      data = b.subarray(o + 8, o + 8 + len);
    if (kind === 'IHDR') {
      w = data.readUInt32BE(0);
      h = data.readUInt32BE(4);
      type = data[9];
      if (data[8] !== 8 || (type !== 2 && type !== 6) || data[12] !== 0) throw new Error('only 8-bit RGB or RGBA PNGs without interlacing');
    } else if (kind === 'IDAT') idat.push(data);
    else if (kind === 'IEND') break;
    o += 12 + len;
  }
  if (!w || !h) throw new Error('PNG without IHDR');
  const bpp = type === 6 ? 4 : 3,
    stride = w * bpp;
  const raw = zlib.inflateSync(Buffer.concat(idat));
  if (raw.length < (stride + 1) * h) throw new Error('PNG data too short');
  const px = new Uint8Array(stride * h);
  for (let y = 0; y < h; y++) {
    const f = raw[y * (stride + 1)],
      src = y * (stride + 1) + 1,
      dst = y * stride;
    for (let i = 0; i < stride; i++) {
      const x = raw[src + i],
        a = i >= bpp ? px[dst + i - bpp] : 0,
        up = y > 0 ? px[dst - stride + i] : 0,
        c = y > 0 && i >= bpp ? px[dst - stride + i - bpp] : 0;
      let v: number;
      if (f === 0) v = x;
      else if (f === 1) v = x + a;
      else if (f === 2) v = x + up;
      else if (f === 3) v = x + ((a + up) >> 1);
      else if (f === 4) {
        const p = a + up - c,
          pa = Math.abs(p - a),
          pb = Math.abs(p - up),
          pc = Math.abs(p - c);
        v = x + (pa <= pb && pa <= pc ? a : pb <= pc ? up : c);
      } else throw new Error(`PNG filter ${f}`);
      px[dst + i] = v & 255;
    }
  }
  const rgba = new Uint8ClampedArray(w * h * 4);
  for (let i = 0, j = 0; i < w * h; i++, j += bpp) {
    rgba[i * 4] = px[j];
    rgba[i * 4 + 1] = px[j + 1];
    rgba[i * 4 + 2] = px[j + 2];
    rgba[i * 4 + 3] = bpp === 4 ? px[j + 3] : 255;
  }
  return { w, h, rgba };
}
