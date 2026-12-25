#!/usr/bin/env node
/**
 * Builds a multi-resolution Windows .ico (16, 32, 64, 128, 256 px PNG frames) from public/icons/
 * with zero external dependencies.
 */
import { readFileSync, writeFileSync } from 'node:fs';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';
import { deflateSync, inflateSync } from 'node:zlib';

const DESKTOP_DIR = dirname(fileURLToPath(import.meta.url));
const ICONS_DIR = resolve(DESKTOP_DIR, '..', 'public', 'icons');
const OUTPUT_ICO = join(DESKTOP_DIR, 'icon.ico');

const PNG_SIG = Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]);

const CRC_TABLE = new Uint32Array(256);
for (let n = 0; n < 256; n += 1) {
  let c = n;
  for (let k = 0; k < 8; k += 1) c = (c & 1) ? (0xedb88320 ^ (c >>> 1)) : (c >>> 1);
  CRC_TABLE[n] = c >>> 0;
}

function crc32(buf) {
  let c = 0xffffffff;
  for (let i = 0; i < buf.length; i += 1) c = CRC_TABLE[(c ^ buf[i]) & 0xff] ^ (c >>> 8);
  return (c ^ 0xffffffff) >>> 0;
}

function pngChunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 4, 'ascii');
  const tail = Buffer.alloc(4);
  tail.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
  return Buffer.concat([head, data, tail]);
}

function paeth(a, b, c) {
  const p = a + b - c;
  const pa = Math.abs(p - a);
  const pb = Math.abs(p - b);
  const pc = Math.abs(p - c);
  return pa <= pb && pa <= pc ? a : pb <= pc ? b : c;
}

function decodeRgbaPng(buf) {
  if (!buf.subarray(0, 8).equals(PNG_SIG)) throw new Error('Invalid PNG signature');
  let width = 0;
  let height = 0;
  const idats = [];
  for (let offset = 8; offset < buf.length;) {
    const length = buf.readUInt32BE(offset);
    const type = buf.subarray(offset + 4, offset + 8).toString('ascii');
    const data = buf.subarray(offset + 8, offset + 8 + length);
    if (type === 'IHDR') {
      width = data.readUInt32BE(0);
      height = data.readUInt32BE(4);
      if (data[8] !== 8 || data[9] !== 6) throw new Error('Expected 8-bit RGBA PNG');
    } else if (type === 'IDAT') {
      idats.push(data);
    } else if (type === 'IEND') {
      break;
    }
    offset += 12 + length;
  }
  const raw = inflateSync(Buffer.concat(idats));
  const stride = width * 4;
  const rgba = Buffer.alloc(width * height * 4);
  for (let y = 0; y < height; y += 1) {
    const filter = raw[y * (stride + 1)];
    const srcRow = y * (stride + 1) + 1;
    const dstRow = y * stride;
    for (let x = 0; x < stride; x += 1) {
      const val = raw[srcRow + x];
      const a = x >= 4 ? rgba[dstRow + x - 4] : 0;
      const b = y > 0 ? rgba[dstRow - stride + x] : 0;
      const c = x >= 4 && y > 0 ? rgba[dstRow - stride + x - 4] : 0;
      let out = val;
      if (filter === 1) out = (val + a) & 0xff;
      else if (filter === 2) out = (val + b) & 0xff;
      else if (filter === 3) out = (val + ((a + b) >> 1)) & 0xff;
      else if (filter === 4) out = (val + paeth(a, b, c)) & 0xff;
      rgba[dstRow + x] = out;
    }
  }
  return { width, height, rgba };
}

function encodeRgbaPng({ width, height, rgba }) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(width, 0);
  ihdr.writeUInt32BE(height, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const stride = width * 4;
  const raw = Buffer.alloc((stride + 1) * height);
  for (let y = 0; y < height; y += 1) {
    raw[y * (stride + 1)] = 0; // filter None
    rgba.copy(raw, y * (stride + 1) + 1, y * stride, (y + 1) * stride);
  }
  return Buffer.concat([
    PNG_SIG,
    pngChunk('IHDR', ihdr),
    pngChunk('IDAT', deflateSync(raw, { level: 9 })),
    pngChunk('IEND', Buffer.alloc(0)),
  ]);
}

function downsampleHalf({ width, height, rgba }) {
  const nextW = width >> 1;
  const nextH = height >> 1;
  const out = Buffer.alloc(nextW * nextH * 4);
  for (let y = 0; y < nextH; y += 1) {
    for (let x = 0; x < nextW; x += 1) {
      let r = 0;
      let g = 0;
      let b = 0;
      let a = 0;
      for (let dy = 0; dy < 2; dy += 1) {
        for (let dx = 0; dx < 2; dx += 1) {
          const i = ((y * 2 + dy) * width + (x * 2 + dx)) * 4;
          const alpha = rgba[i + 3];
          r += rgba[i] * alpha;
          g += rgba[i + 1] * alpha;
          b += rgba[i + 2] * alpha;
          a += alpha;
        }
      }
      const o = (y * nextW + x) * 4;
      const avgA = Math.round(a / 4);
      out[o] = a > 0 ? Math.round(r / a) : 0;
      out[o + 1] = a > 0 ? Math.round(g / a) : 0;
      out[o + 2] = a > 0 ? Math.round(b / a) : 0;
      out[o + 3] = avgA;
    }
  }
  return { width: nextW, height: nextH, rgba: out };
}

function packIco(frames) {
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // ICO type
  header.writeUInt16LE(frames.length, 4);

  const dir = Buffer.alloc(frames.length * 16);
  let dataOffset = header.length + dir.length;
  for (let i = 0; i < frames.length; i += 1) {
    const { size, png } = frames[i];
    const entry = i * 16;
    dir[entry] = size >= 256 ? 0 : size;
    dir[entry + 1] = size >= 256 ? 0 : size;
    dir[entry + 2] = 0;
    dir[entry + 3] = 0;
    dir.writeUInt16LE(1, entry + 4); // planes
    dir.writeUInt16LE(32, entry + 6); // bpp
    dir.writeUInt32LE(png.length, entry + 8);
    dir.writeUInt32LE(dataOffset, entry + 12);
    dataOffset += png.length;
  }
  return Buffer.concat([header, dir, ...frames.map((frame) => frame.png)]);
}

const img512 = decodeRgbaPng(readFileSync(join(ICONS_DIR, 'icon-512.png')));
const img256 = downsampleHalf(img512);
const img128 = downsampleHalf(img256);
const img64 = downsampleHalf(img128);

const frames = [
  { size: 16, png: readFileSync(join(ICONS_DIR, 'favicon-16.png')) },
  { size: 32, png: readFileSync(join(ICONS_DIR, 'favicon-32.png')) },
  { size: 64, png: encodeRgbaPng(img64) },
  { size: 128, png: encodeRgbaPng(img128) },
  { size: 256, png: encodeRgbaPng(img256) },
];

const ico = packIco(frames);
writeFileSync(OUTPUT_ICO, ico);
console.log(`Generated ${OUTPUT_ICO} (${ico.length} bytes, sizes: ${frames.map((f) => f.size).join(', ')})`);
