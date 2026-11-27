// G98 ข้อ 2 และ 6: ตัวอย่างหลังเต่า, ตัวนับเสียงสะท้อนกับรีโหลด, ตารางปลดล็อกไม่ขัดกัน
import { EchoCounter } from '../src/sim/runes';
import { UNLOCKS, unlockedAt } from '../src/data/unlocks';
import { fromGear } from '../src/sim/builds';
import { armorMul, SLOT_UNLOCK, ALL_SLOTS, refs } from '../src/sim/stats';
import { SKILLS } from '../src/data/combat';

describe('ตัวอย่าง "หลังเต่า" (G97 ข้อ 2)', () => {
  it('ของ Vit 4 Ar 4 Ev 4 ให้เกราะ Ar = 4 (ไม่ใช่ 8) → ตัวคูณเกราะ = 1.0', () => {
    const t = fromGear(10, { str: 15, dex: 0, int: 0 }, { Vit: 4, Ar: 4, Ev: 4 });
    expect(t.Ar).toBe(4);
    expect(refs(10).Ar).toBe(4);
    expect(armorMul(t)).toBe(1);
  });
});

describe('ตัวนับเสียงสะท้อน (G98 ข้อ 6)', () => {
  it('ลูกซองแม็ก 4: ช่วงห่างข้ามรีโหลด = interval + รีโหลด = 3.56–3.82 วิ > 3.5 แต่ไม่รีเซ็ต เพราะนาฬิกาหยุดตอนรีโหลด', () => {
    const e = new EchoCounter();
    const dt = 1 / 60;
    e.hit(); e.hit(); // นับ 2
    for (let i = 0; i < Math.round(1.76 / dt); i++) e.tick(dt, false); // interval
    for (let i = 0; i < Math.round(1.8 / dt); i++) e.tick(dt, true); // รีโหลด
    expect(e.count).toBe(2);
    e.hit();
    expect(e.hit()).toBe(1.2); // นัดที่ 4
  });
  it('ไม่โดนนานเกิน 3.5 วิ (ไม่ได้รีโหลด) → รีเซ็ต', () => {
    const e = new EchoCounter();
    e.hit(); e.hit(); e.hit();
    for (let i = 0; i < 3.6 * 60; i++) e.tick(1 / 60, false);
    expect(e.count).toBe(0);
    expect(e.hit()).toBe(1);
  });
});

describe('ตารางปลดล็อก (G98 ข้อ 6)', () => {
  it('ช่องอุปกรณ์ในตารางตรงกับ SLOT_UNLOCK ของ deriveStats', () => {
    for (const s of ALL_SLOTS) {
      const lv = Object.entries(UNLOCKS).find(([, u]) => u.some((x) => x.kind === 'gearSlot' && x.id === s))?.[0];
      expect(Number(lv)).toBe(SLOT_UNLOCK[s]);
    }
  });
  it('สกิล v1 = 4 อย่าง ตรงกับช่องสกิล 4 ช่อง และทุกเลเวล 1–15 มีของปลด', () => {
    const at15 = unlockedAt(15);
    expect(at15.filter((u) => u.kind === 'skill').length).toBe(Object.keys(SKILLS).length);
    expect(Math.max(...at15.filter((u) => u.kind === 'skillSlot').map((u) => (u as { n: number }).n))).toBe(4);
    for (let l = 1; l <= 15; l++) expect((UNLOCKS[l] ?? []).length).toBeGreaterThan(0);
  });
  it('ไม่มีของปลดซ้ำ และไม่มี "ตู้แต่งตัว" ใน v1 (ของแต่งตัวเป็นแบบของช่องที่มีอยู่)', () => {
    const keys = unlockedAt(15).map((u) => `${u.kind}:${'id' in u ? u.id : (u as { n: number }).n}`);
    expect(new Set(keys).size).toBe(keys.length);
  });
});
