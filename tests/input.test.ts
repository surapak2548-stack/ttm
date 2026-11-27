// G98 ข้อ 7: หน่วยโลก 26×42 px และลำดับ pointer ปุ่มกลิ้ง/แผ่นเล็ง
import { aimToWorld, groundGlyphCell, makeView, screenToWorld, worldToScreen } from '../src/sim/units';
import { IPHONE_LAYOUT, PointerRouter, hitTest, scaleLayout } from '../src/input/pointerRouter';

describe('หน่วยโลก', () => {
  const v = makeView(1179, 'phone', 3);
  it('iPhone 16: กล่องตัวอักษรพื้น 26×42 px และโลกกว้าง 44 หน่วยเต็มจอ', () => {
    expect([v.cellW, v.cellH]).toEqual([26, 42]);
    expect(v.sx).toBe(Math.floor(1179 / 44));
    expect(v.sx * 44).toBeLessThanOrEqual(1179);
  });
  it('iPad Air (1640 px แนวตั้ง) มองเห็น 52 หน่วย', () => {
    const t = makeView(1640, 'tablet', 2);
    expect(Math.floor(1640 / t.sx)).toBeGreaterThanOrEqual(52);
  });
  it('ทิศที่ลากบนจอ = ทิศกระสุนที่วาดบนจอ ทุกมุม ทั้งโหมดจัตุรัสและไม่จัตุรัส', () => {
    for (const iso of [true, false]) {
      const view = makeView(1179, 'phone', 3, iso);
      for (let a = 0; a < 360; a += 7.5) {
        const dx = Math.cos((a * Math.PI) / 180) * 40, dy = Math.sin((a * Math.PI) / 180) * 40;
        const w = aimToWorld(dx, dy, view);
        const s = worldToScreen(w, { x: 0, y: 0 }, view);
        const back = (Math.atan2(s.y, s.x) * 180) / Math.PI;
        const diff = ((back - a + 540) % 360) - 180;
        expect(Math.abs(diff)).toBeLessThan(1e-9);
        expect(Math.hypot(w.x, w.y)).toBeCloseTo(1, 12);
      }
    }
  });
  it('โหมดจัตุรัส (ค่าเริ่มต้น): ระยะ 1 หน่วยเท่ากันทุกทิศบนจอ', () => {
    const a = worldToScreen({ x: 1, y: 0 }, { x: 0, y: 0 }, v);
    const b = worldToScreen({ x: 0, y: 1 }, { x: 0, y: 0 }, v);
    expect(Math.hypot(a.x, a.y)).toBe(Math.hypot(b.x, b.y));
  });
  it('แปลงไป-กลับ จอ↔โลก ได้ค่าเดิม และหาแถวตัวอักษรพื้นได้', () => {
    const cam = { x: 12.5, y: 30.25 };
    const p = { x: 20.3, y: 41.7 };
    const back = screenToWorld(worldToScreen(p, cam, v), cam, v);
    expect(back.x).toBeCloseTo(p.x, 10);
    expect(back.y).toBeCloseTo(p.y, 10);
    expect(groundGlyphCell({ x: 3, y: 3 }, v)).toEqual({ col: 3, row: Math.floor((3 * 26) / 42) });
  });
});

describe('ลำดับ pointer', () => {
  const L = IPHONE_LAYOUT;
  it('ปุ่มกลิ้งชนะโซนที่ซ้อน (ขอบซ้ายซ้อนจอยเดิน ขอบขวาซ้อนแผ่นเล็ง)', () => {
    expect(hitTest(L, 27, 13).kind).toBe('roll');
    expect(hitTest(L, 45, 13).kind).toBe('roll');
    expect(hitTest(L, 50, 13).kind).toBe('aim');
    expect(hitTest(L, 10, 13).kind).toBe('move');
  });
  it('ปุ่มสกิลไม่ทับยอดที่นิ้วเล็งขึ้นไปถึง (~27 มม.) และไม่ทับปุ่มกลิ้ง', () => {
    for (const s of L.skills) expect(s.y - s.r).toBeGreaterThanOrEqual(32.5 - 1e-9);
    for (const s of L.skills) expect(Math.hypot(s.x - L.roll.x, s.y - L.roll.y)).toBeGreaterThan(s.r + L.roll.r);
  });
  it('กลิ้งทันทีตอน touch-down', () => {
    const r = new PointerRouter(L);
    expect(r.down(1, 36, 13, 0)).toEqual([{ type: 'roll' }]);
  });
  it('ลากจากปุ่มกลิ้งเข้าแผ่นเล็งภายใน 400 ms → แผ่นเล็งรับนิ้วต่อ', () => {
    const r = new PointerRouter(L);
    r.down(1, 36, 13, 0);
    expect(r.move(1, 40, 13, 100)).toEqual([]);
    expect(r.move(1, 50, 14, 300)).toEqual([{ type: 'aimStart', x: 50, y: 14 }]);
    expect(r.ownerOf(1)).toEqual({ kind: 'aim' });
    expect(r.move(1, 52, 15, 320)).toEqual([{ type: 'aimDrag', x: 52, y: 15 }]);
  });
  it('ลากเข้าแผ่นเล็งหลัง 400 ms → ไม่ส่งต่อ (ป้องกันยิงโดยไม่ตั้งใจ)', () => {
    const r = new PointerRouter(L);
    r.down(1, 36, 13, 0);
    expect(r.move(1, 50, 14, 401)).toEqual([]);
    expect(r.ownerOf(1)).toEqual({ kind: 'roll' });
  });
  it('ไม่ส่งต่อถ้าแผ่นเล็งมีนิ้วอยู่แล้ว', () => {
    const r = new PointerRouter(L);
    r.down(2, 55, 15, 0);
    r.down(1, 36, 13, 10);
    expect(r.move(1, 50, 14, 100)).toEqual([]);
  });
  it('นิ้วที่เริ่มบนแผ่นเล็งไม่ถูกปุ่มอื่นแย่ง แม้ลากผ่านปุ่มกลิ้ง/สกิล', () => {
    const r = new PointerRouter(L);
    r.down(1, 55, 15, 0);
    expect(r.move(1, 36, 13, 50)).toEqual([{ type: 'aimDrag', x: 36, y: 13 }]);
    expect(r.move(1, 44.1, 38, 80)).toEqual([{ type: 'aimDrag', x: 44.1, y: 38 }]);
  });
  it('นิ้วที่สองในโซนจอยเดียวกันถูกเมิน · เดิน+เล็ง+กลิ้งพร้อมกันได้', () => {
    const r = new PointerRouter(L);
    expect(r.down(1, 10, 10, 0)[0]!.type).toBe('moveStart');
    expect(r.down(2, 12, 12, 5)).toEqual([]);
    expect(r.down(3, 55, 10, 5)[0]!.type).toBe('aimStart');
    expect(r.down(4, 36, 13, 6)).toEqual([{ type: 'roll' }]);
    expect(r.up(1, 10, 10)).toEqual([{ type: 'moveEnd', x: 10, y: 10 }]);
  });
  it('ผัง iPad ×1.2 ยังรักษาลำดับเดียวกัน', () => {
    const P = scaleLayout(L, 1.2);
    expect(hitTest(P, 36 * 1.2, 13 * 1.2).kind).toBe('roll');
    expect(hitTest(P, 44.1 * 1.2, 38 * 1.2)).toEqual({ kind: 'skill', i: 0 });
  });
});
