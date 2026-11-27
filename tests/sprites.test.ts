// M1: สไปรต์อบจากโมเดลโค้ด + ไฟล์ sprites.bin + ตรรกะวัด contrast ของด่าน B
import { ANIMS, ANIM_ORDER, CHAR_GRID, FRAME_COUNT, animOffset, bakeCharacter, gasmask, lanternBearer, poses } from '../src/render/bake';
import { bakeAll } from '../src/render/spriteSet';
import { decodeSprites, encodeSprites } from '../src/render/spriteBin';
import { luminance, ratio, measure } from '../src/debug/contrast';
import { parseMap } from '../src/scene/map';
import { propKey } from '../src/render/spriteSet';

describe('ท่าทางตัวละคร (G89 ก.3)', () => {
  it('ยืน 2 เดิน 6 วิ่ง 6 กลิ้ง 4 ร่าย 3 โดน 1 ตาย 6 = 28 เฟรม', () => {
    expect(ANIM_ORDER.map((a) => ANIMS[a].frames)).toEqual([2, 6, 6, 4, 3, 1, 6]);
    expect(FRAME_COUNT).toBe(28);
    expect(poses().length).toBe(28);
    expect(animOffset('death')).toBe(22);
  });

  const chars = { lanternBearer: bakeCharacter(lanternBearer), gasmask: bakeCharacter(gasmask) };
  it.each(Object.keys(chars))('%s: 8 ทิศ × 28 เฟรม ทุกเฟรมมีไมโครเซลล์ และอยู่ในกริด', (k) => {
    const dirs = chars[k as keyof typeof chars];
    expect(dirs.length).toBe(8);
    for (const d of dirs) {
      expect(d.length).toBe(28);
      for (const f of d) {
        expect(f.length).toBeGreaterThan(60);
        for (const c of f) {
          expect(c.ix).toBeLessThan(CHAR_GRID.cols);
          expect(c.iy).toBeLessThan(CHAR_GRID.rows);
          expect(Math.hypot(c.nx, c.ny, c.nz)).toBeCloseTo(1, 1);
        }
      }
    }
  });
  it('ตัวละครไม่ถูกตัดขอบกริด (ไม่มีไมโครเซลล์ติดแถวบนสุด/คอลัมน์ริม) ทุกเฟรม', () => {
    for (const dirs of Object.values(chars)) for (const d of dirs) for (const f of d) for (const c of f) {
      expect(c.iy).toBeLessThan(CHAR_GRID.rows - 1);
      expect(c.ix).toBeGreaterThan(0);
      expect(c.ix).toBeLessThan(CHAR_GRID.cols - 1);
    }
  });
  it('ท่าตายเฟรมสุดท้ายเตี้ยกว่าท่ายืน (ล้มลงจริง)', () => {
    const top = (f: { h: number }[]) => Math.max(...f.map((c) => c.h));
    const d = chars.lanternBearer[0]!;
    expect(top(d[animOffset('death') + 5]!)).toBeLessThan(top(d[0]!) * 0.5);
  });
});

describe('sprites.bin', () => {
  const entries = bakeAll();
  it('มีสไปรต์ครบทุกที่กำบังในผังสนาม', () => {
    const names = new Set(entries.map((e) => e.name));
    parseMap().obstacles.forEach((o, i) => expect(names.has(propKey(o, i))).toBe(true));
  });
  it('เข้ารหัส/ถอดรหัสแล้วได้ค่าเดิมภายในความละเอียดที่กำหนด', () => {
    const bin = encodeSprites(entries);
    const back = decodeSprites(bin.buffer.slice(bin.byteOffset, bin.byteOffset + bin.byteLength) as ArrayBuffer);
    for (const e of entries) {
      const b = back.get(e.name)!;
      expect(b.grid).toEqual({ ...e.grid, x0: Math.fround(e.grid.x0), y0: Math.fround(e.grid.y0), pw: Math.fround(e.grid.pw), ph: Math.fround(e.grid.ph) });
      const f0 = e.dirs[0]![0]!, g0 = b.dirs[0]![0]!;
      expect(g0.length).toBe(f0.length);
      for (let i = 0; i < f0.length; i += 7) {
        expect(Math.abs(g0[i]!.gx - f0[i]!.gx)).toBeLessThanOrEqual(1 / 48 + 1e-9);
        expect(Math.abs(g0[i]!.h - f0[i]!.h)).toBeLessThanOrEqual(1 / 72 + 1e-9);
        expect(g0[i]!.mat).toBe(f0[i]!.mat);
        expect(Math.abs(g0[i]!.gz - f0[i]!.gz)).toBeLessThanOrEqual(0.7 / 72 + 1e-6); // gz คำนวณคืนจาก sy + 0.7h
        expect(Math.hypot(g0[i]!.nx - f0[i]!.nx, g0[i]!.ny - f0[i]!.ny, g0[i]!.nz - f0[i]!.nz)).toBeLessThan(0.03); // octahedral 2 ไบต์
      }
    }
  });
  it('ขนาดไฟล์ไม่เกิน 1.5 MB', () => {
    expect(encodeSprites(entries).length).toBeLessThan(1.5 * 1024 * 1024);
  });
});

describe('contrast (ด่าน B)', () => {
  it('สูตร WCAG: ขาว/ดำ = 21:1', () => {
    expect(luminance(255, 255, 255)).toBeCloseTo(1, 6);
    expect(ratio(1, 0)).toBeCloseTo(21, 6);
  });
  it('วัดตัวละครสว่างบนพื้นมืดผ่าน และตัวละครมืดไม่ผ่าน', () => {
    const W = 40, H = 40;
    const img = (fg: number) => {
      const px = new Uint8Array(W * H * 4);
      for (let y = 0; y < H; y++) for (let x = 0; x < W; x++) {
        const o = ((H - 1 - y) * W + x) * 4;
        const inBody = x >= 15 && x <= 25 && y >= 10 && y <= 30;
        const v = inBody ? fg : (x + y) % 4 === 0 ? 60 : 12;
        px[o] = px[o + 1] = px[o + 2] = v; px[o + 3] = 255;
      }
      return px;
    };
    const body = { x0: 15, y0: 10, x1: 25, y1: 30 }, ring = { x0: 5, y0: 2, x1: 35, y1: 38 };
    expect(measure('a', 0.6, img(200), W, H, body, ring).pass).toBe(true);
    expect(measure('b', 0.03, img(40), W, H, body, ring).pass).toBe(false);
  });
});
