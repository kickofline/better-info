// Regenerates src/public/icon/*.png: node scripts/make-icons.cjs src/public/icon
// Ink rounded square with a white "i" and a blue course swatch. Supersampled for anti-aliasing.
const zlib = require('zlib');
const fs = require('fs');
const path = require('path');
const out = process.argv[2];
function crc32(buf) {
  let c, crc = 0xffffffff;
  for (let n = 0; n < buf.length; n++) {
    c = (crc ^ buf[n]) & 0xff;
    for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
    crc = (crc >>> 8) ^ c;
  }
  return (crc ^ 0xffffffff) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4); len.writeUInt32BE(data.length);
  const td = Buffer.concat([Buffer.from(type), data]);
  const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(td));
  return Buffer.concat([len, td, crc]);
}
const INK = [32, 33, 36], WHITE = [255, 255, 255], FILL = [207, 226, 255];
function inRound(x, y, x0, y0, x1, y1, r) {
  if (x < x0 || x > x1 || y < y0 || y > y1) return false;
  const cx = Math.min(Math.max(x, x0 + r), x1 - r), cy = Math.min(Math.max(y, y0 + r), y1 - r);
  return (x - cx) ** 2 + (y - cy) ** 2 <= r * r;
}
// Shapes in a 0..1 unit square, painted in order.
function sample(u, v) {
  if (!inRound(u, v, 0.02, 0.02, 0.98, 0.98, 0.2)) return null;
  let c = INK;
  // "i": dot and stem
  if ((u - 0.40) ** 2 + (v - 0.27) ** 2 <= 0.075 ** 2) c = WHITE;
  if (inRound(u, v, 0.33, 0.41, 0.47, 0.80, 0.025)) c = WHITE;
  // course swatch
  if (inRound(u, v, 0.56, 0.56, 0.80, 0.80, 0.05)) c = FILL;
  return c;
}
for (const size of [16, 32, 48, 128]) {
  const S = 8;
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0;
      for (let sy = 0; sy < S; sy++) for (let sx = 0; sx < S; sx++) {
        const c = sample((x + (sx + 0.5) / S) / size, (y + (sy + 0.5) / S) / size);
        if (c) { r += c[0]; g += c[1]; b += c[2]; a++; }
      }
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = a ? Math.round(r / a) : 0; raw[o + 1] = a ? Math.round(g / a) : 0; raw[o + 2] = a ? Math.round(b / a) : 0;
      raw[o + 3] = Math.round((a / (S * S)) * 255);
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4); ihdr[8] = 8; ihdr[9] = 6;
  const png = Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
  fs.writeFileSync(path.join(out, `${size}.png`), png);
}
console.log('icons written');
