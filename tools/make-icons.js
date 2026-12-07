// Draws the extension icons (a stopwatch on a dark tile) as PNGs: node tools/make-icons.js
// No dependencies: a 4x supersampled rasteriser and a minimal PNG writer (zlib is built into node).
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = buf => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    rgba.copy(raw, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

// the picture in a 0..1 square: returns [r, g, b, a] or null
function shade(x, y) {
  const tile = roundRect(x, y, 0.02, 0.02, 0.98, 0.98, 0.2);
  if (!tile) return null;
  const cx = 0.5, cy = 0.56, d = Math.hypot(x - cx, y - cy);
  const gold = [255, 196, 90, 255], dark = [28, 25, 21, 255], face = [46, 40, 33, 255], green = [120, 220, 140, 255];
  // crown button
  if (Math.abs(x - cx) < 0.07 && y > 0.12 && y < 0.22) return gold;
  if (d < 0.36 && d > 0.29) return gold;
  if (d <= 0.29) {
    // hands: to 12 and to 4 o'clock
    if (Math.abs(x - cx) < 0.035 && y < cy && y > cy - 0.22) return green;
    const ax = 0.17, ay = 0.1, t = ((x - cx) * ax + (y - cy) * ay) / (ax * ax + ay * ay);
    if (t > 0 && t < 1 && Math.hypot(x - cx - t * ax, y - cy - t * ay) < 0.035) return green;
    if (d < 0.05) return gold;
    return face;
  }
  return dark;
}
function roundRect(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const qx = Math.max(x0 + r - x, 0, x - (x1 - r)), qy = Math.max(y0 + r - y, 0, y - (y1 - r));
  return Math.hypot(qx, qy) <= r;
}

function draw(size) {
  const S = 4, out = Buffer.alloc(size * size * 4);
  for (let py = 0; py < size; py++) {
    for (let px = 0; px < size; px++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) {
        for (let sx = 0; sx < S; sx++) {
          const c = shade((px + (sx + 0.5) / S) / size, (py + (sy + 0.5) / S) / size);
          if (!c) continue;
          r += c[0] * c[3]; g += c[1] * c[3]; b += c[2] * c[3]; a += c[3];
        }
      }
      const i = (py * size + px) * 4;
      if (a > 0) { out[i] = r / a; out[i + 1] = g / a; out[i + 2] = b / a; }
      out[i + 3] = a / (S * S);
    }
  }
  return png(size, out);
}

const dir = path.join(__dirname, '..', 'extension', 'icons');
fs.mkdirSync(dir, { recursive: true });
const pngs = {};
for (const s of [16, 32, 48, 128]) fs.writeFileSync(path.join(dir, `icon${s}.png`), (pngs[s] = draw(s)));

// icon.ico for the desktop shortcut (update.ps1): PNG images inside an ICO (Windows Vista and later)
const sizes = [16, 32, 48, 128];
const head = Buffer.alloc(6 + 16 * sizes.length);
head.writeUInt16LE(0, 0); head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
let offset = head.length;
sizes.forEach((s, i) => {
  const e = 6 + i * 16;
  head[e] = s >= 256 ? 0 : s; head[e + 1] = s >= 256 ? 0 : s; head[e + 2] = 0; head[e + 3] = 0;
  head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
  head.writeUInt32LE(pngs[s].length, e + 8); head.writeUInt32LE(offset, e + 12);
  offset += pngs[s].length;
});
fs.writeFileSync(path.join(dir, 'icon.ico'), Buffer.concat([head, ...sizes.map(s => pngs[s])]));
console.log('icons written to', dir);
