// พรีวิวตัวละครเป็นไฟล์ PNG ด้วยตัวอักษรจริง (ไม่ต้องเปิดเบราว์เซอร์) — ลงแสงด้วยฟังก์ชันเดียวกับตอนรัน
// มาตราส่วนเท่าจอ iPhone 16 ตอนอยู่ในแมตช์ (กว้าง 1179 px, 44 คอลัมน์, ซูม 2.1)
// ใช้: npx vite-node tools/sprite-png.ts <out.png> [lineup|dirs] [ท่า: idle|walk|run|roll|cast|hit|death] [เฟรม] [id ตัวละคร]
//   lineup = ทุกตัวหันเฉียง 1 ภาพ · dirs = ตัวเดียว 8 ทิศ
import { writeFileSync } from 'node:fs';
import { createCanvas } from '@napi-rs/canvas';
import { CHAR_GRID, MAT, animOffset, bakeView, cellScreen, poses, rotY, SPRITE_SCALE, type Anim, type Frame } from '../src/render/bake';
import { backingColor, charGlyph, shadeMicro, type PointLight } from '../src/render/charShade';
import { ROSTER, type CharDef } from '../src/render/roster';
import { PALETTES, moonDir } from '../src/scene/palette';

const out = process.argv[2] ?? 'sprites.png';
const mode = process.argv[3] ?? 'lineup';
const anim = (process.argv[4] ?? 'idle') as Anim;
const fi = Number(process.argv[5] ?? 0);
const only = process.argv[6];

const ZOOM = Number(process.env.PREVIEW_ZOOM ?? 1); // ขยายภาพไว้ตรวจรายละเอียด (1 = เท่าจอจริง)
const PX = (1179 / 44) * 2.1 * ZOOM, PY = PX * 1.6; // px ต่อหน่วยโลก (แนวนอน/แนวตั้ง) เหมือนในเกม
const CHAR_GLYPH = 1.12, BACK_W = 1.3, BACK_H = 1.18; // ต้องตรงกับ src/scene/stress.ts
const G = CHAR_GRID;
const P = PALETTES.moon;
const env = { moon: moonDir(P), moonCol: P.moonCol, ambient: P.ambient };
const pose = poses()[animOffset(anim) + fi]!;
const frameOf = (d: CharDef, dir: number): Frame => bakeView((q) => d.model(rotY(q, -(dir * Math.PI) / 4), pose), G, SPRITE_SCALE);

const tileW = Math.round(G.cols * G.pw * PX), tileH = Math.round(G.rows * G.ph * PY) + 50;
const tiles: { d: CharDef; dir: number }[] = mode === 'dirs'
  ? [0, 1, 2, 3, 4, 5, 6, 7].map((dir) => ({ d: ROSTER.find((r) => r.id === (only ?? 'warden'))!, dir }))
  : ROSTER.filter((r) => !only || r.id === only).map((d) => ({ d, dir: 0 }));
const perRow = mode === 'dirs' ? 4 : 3;
const W = tileW * perRow, H = tileH * Math.ceil(tiles.length / perRow);
const cv = createCanvas(W, H);
const g = cv.getContext('2d');
const css = (c: ArrayLike<number>) => `rgb(${Math.round(Math.min(1, c[0]!) * 255)},${Math.round(Math.min(1, c[1]!) * 255)},${Math.round(Math.min(1, c[2]!) * 255)})`;

// พื้นหญ้ามืด: เส้นหญ้าเฉียงสุ่ม
g.fillStyle = css(P.clear); g.fillRect(0, 0, W, H);
let seed = 7;
const rnd = () => ((seed = (seed * 1103515245 + 12345) & 0x7fffffff) / 0x7fffffff);
for (let k = 0; k < (W * H) / 260; k++) {
  const x = rnd() * W, y = rnd() * H, l = 10 + rnd() * 22, t = 0.25 + rnd() * 0.6;
  g.strokeStyle = css([P.grassDark[0] * 2.2 * t, P.grassDark[1] * 2.2 * t, P.grassDark[2] * 2.2 * t]);
  g.lineWidth = 1.2; g.beginPath(); g.moveTo(x, y); g.lineTo(x + l * 0.3, y - l); g.stroke();
}

const col = [0, 0, 0], bk = [0, 0, 0];
const qw = G.pw * PX * CHAR_GLYPH, qh = G.ph * PY * CHAR_GLYPH;
const glyphFont = `${qh * 0.78}px Consolas`;
g.textAlign = 'center'; g.textBaseline = 'middle';
const sxScale = (qw / qh) / (64 / 96); // atlas 64×96 ถูกยืดลงกล่องกลิฟ
tiles.forEach(({ d, dir }, ti) => {
  const f = frameOf(d, dir);
  const ox = (ti % perRow) * tileW - G.x0 * PX, oy = Math.floor(ti / perRow) * tileH + 8;
  const baseY = oy + (G.rows * G.ph - G.y0) * PY; // จุดเท้า (sy = 0)
  const lights: PointLight[] = [{ x: -0.9, y: 0.2, r: d.light.r, i: d.light.i, col: d.light.kind === 'lantern' ? P.lantern : P.lens }];
  const emiss = d.light.kind === 'lantern' ? P.lantern : P.lens;
  g.fillStyle = 'rgba(0,0,0,0.55)'; g.beginPath(); g.ellipse(ox, baseY, 0.9 * PX, 0.45 * PY, 0, 0, Math.PI * 2); g.fill();
  for (const c of f) {
    const { sx, sy } = cellScreen(G, c.ix, c.iy);
    backingColor(P.mats[c.mat]!, bk);
    g.fillStyle = css(bk);
    g.fillRect(ox + (sx - (G.pw * BACK_W) / 2) * PX, baseY + (sy - (G.ph * BACK_H) / 2) * PY, G.pw * BACK_W * PX, G.ph * BACK_H * PY);
  }
  g.font = glyphFont;
  for (const c of f) {
    const { sx, sy } = cellScreen(G, c.ix, c.iy);
    let ch: string;
    if (c.mat === MAT.glow || c.mat === MAT.glass) {
      const e = c.mat === MAT.glass ? P.lens : emiss;
      col[0] = e[0] * 1.3; col[1] = e[1] * 1.3; col[2] = e[2] * 1.3; ch = c.mat === MAT.glass ? '@' : '#';
    } else ch = charGlyph(shadeMicro(c, P.mats[c.mat]!, env, lights, c.gx, c.gz, col));
    g.fillStyle = css(col);
    g.save(); g.translate(ox + sx * PX, baseY + sy * PY + 2); g.scale(sxScale, 1); g.fillText(ch, 0, 0); g.restore();
  }
  g.font = '30px Tahoma'; g.fillStyle = '#d8d4cc';
  g.fillText(mode === 'dirs' ? `ทิศ ${dir}` : `${ti + 1}. ${d.name}`, ox, oy + tileH - 36);
});
writeFileSync(out, cv.toBuffer('image/png'));
console.log(`เขียน ${out} (${W}×${H}) ${mode} ท่า ${anim} เฟรม ${fi}`);
