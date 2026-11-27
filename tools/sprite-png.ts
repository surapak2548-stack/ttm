// พรีวิวสไปรต์ตัวละครเป็นไฟล์ PNG (ไม่ต้องเปิดเบราว์เซอร์) — ลงแสงด้วยฟังก์ชันเดียวกับตอนรัน
// ใช้: npx vite-node tools/sprite-png.ts <out.png> [ท่า: idle|walk|run|roll|cast|hit|death] [เฟรม]
// ภาพ: 2 แถว (ผู้ถือตะเกียง / หุ่นหน้ากาก) × 8 ทิศ บนพื้นหญ้ามืด
import { writeFileSync } from 'node:fs';
import { deflateSync } from 'node:zlib';
import { CHAR_GRID, MAT, animOffset, bakeCharacter, cellScreen, gasmask, lanternBearer, type Anim } from '../src/render/bake';
import { backingColor, shadeMicro, type PointLight } from '../src/render/charShade';
import { RAMP } from '../src/render/atlas';
import { PALETTES, moonDir } from '../src/scene/palette';

const out = process.argv[2] ?? 'sprites.png';
const anim = (process.argv[3] ?? 'idle') as Anim;
const fi = Number(process.argv[4] ?? 0);
const PX = 46; // พิกเซลต่อหน่วยโลก (≈ iPhone 16 ที่ซูม 1.35)
const G = CHAR_GRID;
const cellW = 6.2 * 1.0, cellH = 7.2 * 1.0;
const W = Math.round(8 * cellW * PX / 46 * 6.5 * 6), H = 2 * 420;
const img = new Float32Array(W * H * 3);
const P = PALETTES.moon;
const env = { moon: moonDir(P), moonCol: P.moonCol, ambient: P.ambient };
// พื้นหญ้ามืด + เส้นหญ้าสุ่ม
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
for (let i = 0; i < W * H; i++) { img[i * 3] = 0.03; img[i * 3 + 1] = 0.045; img[i * 3 + 2] = 0.04; }
for (let k = 0; k < W * H / 90; k++) {
  const x = Math.floor(rnd() * W), y = Math.floor(rnd() * H), l = 6 + rnd() * 10, c = 0.2 + rnd() * 0.35;
  for (let j = 0; j < l; j++) { const yy = y - j, xx = x + Math.round(j * 0.25); if (yy >= 0 && xx < W) { const o = (yy * W + xx) * 3; img[o] = 0.13 * c * 2; img[o + 1] = 0.3 * c * 2; img[o + 2] = 0.18 * c * 2; } }
}
function rect(x: number, y: number, w: number, h: number, c: number[], a = 1) {
  for (let yy = Math.max(0, Math.floor(y)); yy < Math.min(H, Math.ceil(y + h)); yy++)
    for (let xx = Math.max(0, Math.floor(x)); xx < Math.min(W, Math.ceil(x + w)); xx++) {
      const o = (yy * W + xx) * 3;
      img[o] = img[o]! * (1 - a) + c[0]! * a; img[o + 1] = img[o + 1]! * (1 - a) + c[1]! * a; img[o + 2] = img[o + 2]! * (1 - a) + c[2]! * a;
    }
}
const COVER: Record<string, number> = { ' ': 0, '.': 0.1, ',': 0.12, ':': 0.18, ';': 0.22, '-': 0.2, '=': 0.32, '+': 0.32, '*': 0.38, '#': 0.6, '%': 0.55, '@': 0.7 };
const col = [0, 0, 0], bk = [0, 0, 0];
[lanternBearer, gasmask].forEach((model, row) => {
  const dirs = bakeCharacter(model);
  for (let d = 0; d < 8; d++) {
    const f = dirs[d]![animOffset(anim) + fi]!;
    const ox = (d + 0.5) * (W / 8), oy = row * 420 + 340;
    const lights: PointLight[] = row === 0 ? [{ x: -0.9, y: 0.2, r: 7, i: 1.3, col: P.lantern }] : [{ x: -0.9, y: 0.2, r: 3.5, i: 0.7, col: P.lens }];
    for (const c of f) { // ฉากหลังทึบ + ขอบเข้ม
      const { sx, sy } = cellScreen(G, c.ix, c.iy);
      backingColor(P.mats[c.mat]!, bk);
      rect(ox + (sx - G.pw * 0.85) * PX, oy + (sy - G.ph * 0.75) * PX, G.pw * 1.7 * PX, G.ph * 1.5 * PX, bk);
    }
    for (const c of f) {
      const { sx, sy } = cellScreen(G, c.ix, c.iy);
      let cov: number;
      if (c.mat === MAT.glow || c.mat === MAT.glass) { const e = c.mat === MAT.glass ? P.lens : P.lantern; col[0] = e[0]; col[1] = e[1]; col[2] = e[2]; cov = 0.95; }
      else {
        const L = shadeMicro(c, P.mats[c.mat]!, env, lights, c.gx, c.gz, col);
        const ch = RAMP[Math.min(RAMP.length - 1, 4 + Math.round(L * 7))]!;
        cov = Math.min(1, COVER[ch]! * 1.5);
      }
      rect(ox + (sx - G.pw / 2) * PX, oy + (sy - G.ph / 2) * PX, G.pw * PX, G.ph * PX, col, cov);
    }
  }
});
// เข้ารหัส PNG
const raw = Buffer.alloc((W * 3 + 1) * H);
for (let y = 0; y < H; y++) { raw[y * (W * 3 + 1)] = 0; for (let x = 0; x < W * 3; x++) raw[y * (W * 3 + 1) + 1 + x] = Math.round(Math.min(1, Math.max(0, img[y * W * 3 + x]!)) ** (1 / 1) * 255); }
const crcT = new Int32Array(256).map((_, n) => { let c = n; for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1; return c; });
const crc = (b: Buffer) => { let c = -1; for (const x of b) c = crcT[(c ^ x) & 255]! ^ (c >>> 8); return (c ^ -1) >>> 0; };
const chunk = (t: string, d: Buffer) => { const l = Buffer.alloc(4); l.writeUInt32BE(d.length); const td = Buffer.concat([Buffer.from(t), d]); const c = Buffer.alloc(4); c.writeUInt32BE(crc(td)); return Buffer.concat([l, td, c]); };
const ihdr = Buffer.alloc(13); ihdr.writeUInt32BE(W, 0); ihdr.writeUInt32BE(H, 4); ihdr[8] = 8; ihdr[9] = 2;
writeFileSync(out, Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', ihdr), chunk('IDAT', deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]));
console.log(`เขียน ${out} (${W}×${H}) ท่า ${anim} เฟรม ${fi}`);
