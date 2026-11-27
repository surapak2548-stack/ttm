// สร้างไอคอน PNG ต้นฉบับ (ตะเกียงส้มในความมืด + เส้นหญ้า) ไม่ใช้ไลบรารีภายนอก
// ใช้: node tools/make-icons.mjs
import { writeFileSync, mkdirSync } from 'node:fs';
import { deflateSync } from 'node:zlib';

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
function png(size, pixel) {
  const raw = Buffer.alloc((size * 4 + 1) * size);
  for (let y = 0; y < size; y++) {
    raw[y * (size * 4 + 1)] = 0;
    for (let x = 0; x < size; x++) {
      const [r, g, b] = pixel(x / size, y / size);
      const o = y * (size * 4 + 1) + 1 + x * 4;
      raw[o] = r; raw[o + 1] = g; raw[o + 2] = b; raw[o + 3] = 255;
    }
  }
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; ihdr[10] = 0; ihdr[11] = 0; ihdr[12] = 0;
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

function pixel(u, v) {
  let r = 11, g = 15, b = 20;
  // แสงตะเกียง
  const d = Math.hypot(u - 0.5, v - 0.46);
  const glow = Math.max(0, 1 - d / 0.42) ** 2;
  r += 255 * glow * 0.9; g += 138 * glow * 0.9; b += 61 * glow * 0.6;
  // ตัวตะเกียง (วงกลม + ฝา)
  if (d < 0.11) { r = 255; g = 196; b = 120; }
  if (Math.abs(u - 0.5) < 0.09 && v > 0.31 && v < 0.35) { r = 90; g = 80; b = 70; }
  if (Math.abs(u - 0.5) < 0.015 && v > 0.24 && v < 0.31) { r = 90; g = 80; b = 70; }
  // เส้นหญ้าด้านล่าง
  for (let i = 0; i < 9; i++) {
    const x0 = 0.1 + i * 0.1, lean = ((i * 37) % 7 - 3) * 0.02;
    const t = (0.92 - v) / 0.22;
    if (t >= 0 && t <= 1 && Math.abs(u - (x0 + lean * t)) < 0.012) { r = 60 + 40 * t; g = 100 + 50 * t; b = 70; }
  }
  return [Math.min(255, r), Math.min(255, g), Math.min(255, b)];
}

mkdirSync('public/icons', { recursive: true });
for (const s of [180, 192, 512]) writeFileSync(`public/icons/icon-${s}.png`, png(s, pixel));
console.log('icons written');
