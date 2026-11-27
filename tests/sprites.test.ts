// M1: สไปรต์อบจากโมเดลโค้ด + ไฟล์ sprites.bin + ตรรกะวัด contrast ของด่าน B
import { ANIMS, ANIM_ORDER, CHAR_GRID, FRAME_COUNT, H_SCALE, animOffset, poses, type Frame } from '../src/render/bake';
import { bakeChar, bakeProps, charKey } from '../src/render/spriteSet';
import { HQ, decodeSprites, encodeSprites } from '../src/render/spriteBin';
import { ROSTER } from '../src/render/roster';
import { luminance, ratio, measure } from '../src/debug/contrast';
import { parseMap } from '../src/scene/map';
import { propKey } from '../src/render/spriteSet';

// ตัวละครทั้งหมดในรายชื่อ (อบครั้งเดียวใช้ทุกเทสต์ในไฟล์นี้ ~2 นาที)
const chars: Record<string, Frame[][]> = Object.fromEntries(ROSTER.map((d) => [d.id, bakeChar(d).dirs]));

describe('ท่าทางตัวละคร (G89 ก.3)', () => {
  it('ยืน 2 เดิน 6 วิ่ง 6 กลิ้ง 4 ร่าย 3 โดน 1 ตาย 6 = 28 เฟรม', () => {
    expect(ANIM_ORDER.map((a) => ANIMS[a].frames)).toEqual([2, 6, 6, 4, 3, 1, 6]);
    expect(FRAME_COUNT).toBe(28);
    expect(poses().length).toBe(28);
    expect(animOffset('death')).toBe(22);
  });

  it.each(Object.keys(chars))('%s: 8 ทิศ × 28 เฟรม ทุกเฟรมมีไมโครเซลล์ และอยู่ในกริด', (k) => {
    const dirs = chars[k]!;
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
  it('รายชื่อตัวละคร: id ไม่ซ้ำ ชื่อไม่ซ้ำ อย่างน้อย 7 ตัว', () => {
    expect(ROSTER.length).toBeGreaterThanOrEqual(7);
    expect(new Set(ROSTER.map((d) => d.id)).size).toBe(ROSTER.length);
    expect(new Set(ROSTER.map((d) => d.name)).size).toBe(ROSTER.length);
  });
  it('ความสูงทุกไมโครเซลล์เก็บในไฟล์ได้ไม่ถูกตัด (คทา/ปีก/วงแหวน)', () => {
    for (const dirs of Object.values(chars)) for (const d of dirs) for (const f of d) for (const c of f) expect(c.h).toBeLessThan(255 / HQ);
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
    for (const dirs of Object.values(chars)) {
      const d = dirs[0]!;
      expect(top(d[animOffset('death') + 5]!)).toBeLessThan(top(d[0]!) * 0.5);
    }
  });
});

describe('sprites.bin + chars/<id>.bin', () => {
  const props = bakeProps();
  const entries = [...props, bakeChar(ROSTER[0]!)];
  it('มีสไปรต์ครบทุกที่กำบังในผังสนาม', () => {
    const names = new Set(props.map((e) => e.name));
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
        expect(Math.abs(g0[i]!.h - f0[i]!.h)).toBeLessThanOrEqual(1 / (2 * HQ) + 1e-9);
        expect(g0[i]!.mat).toBe(f0[i]!.mat);
        expect(Math.abs(g0[i]!.gz - f0[i]!.gz)).toBeLessThanOrEqual(H_SCALE / (2 * HQ) + 1e-6); // gz คำนวณคืนจาก sy + H·h
        expect(Math.hypot(g0[i]!.nx - f0[i]!.nx, g0[i]!.ny - f0[i]!.ny, g0[i]!.nz - f0[i]!.nz)).toBeLessThan(0.03); // octahedral 2 ไบต์
      }
    }
  });
  it('ไฟล์ที่กำบังเล็ก (โหลดตอนเปิด) และตัวละครแต่ละไฟล์ไม่เกิน 1.2 MB (โหลด 2 ไฟล์ต่อแมตช์)', () => {
    expect(encodeSprites(props).length).toBeLessThan(64 * 1024);
    for (const [id, dirs] of Object.entries(chars)) expect(encodeSprites([{ name: charKey(id), grid: CHAR_GRID, dirs }]).length, id).toBeLessThan(1.2 * 1024 * 1024);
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
