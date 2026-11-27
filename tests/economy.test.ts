// G98 ข้อ 6: สูตรทอง/ราคาเขียนใหม่ด้วย q และรายได้ต่อเลเวลพอจ่าย "หลอมให้ทันเลเวล"
import { catchUpCost, expectedGoldPerLevel, matchGold, matchXp, PityCounter, reforgeCost, sellPrice, xpNext, xpTotalTo, dropWeights } from '../src/sim/economy';
import { openSlots, q } from '../src/sim/stats';
import { makeRng } from '../src/sim/rng';

describe('XP', () => {
  it('ตรงสูตร XP_next(L) = 300 + 60(L−1) · Lv10 = 4,860 · Lv15 = 9,660', () => {
    expect(xpNext(1)).toBe(300);
    expect(xpTotalTo(10)).toBe(4860);
    expect(xpTotalTo(15)).toBe(9660);
  });
  it('แมตช์ < 20 วิ ไม่ได้ XP/ทอง · d ≤ −3 ได้ ×0.25', () => {
    expect(matchXp({ win: true, perf: 60, d: 0, seconds: 19 })).toBe(0);
    expect(matchGold({ win: true, level: 5, d: 0, seconds: 19 })).toBe(0);
    expect(matchXp({ win: true, perf: 0, d: -3, seconds: 60 })).toBe(Math.round(250 * 0.25));
  });
  it('ชั้นสูงกว่าได้มากกว่า (d=+2 → XP ×1.3 ทอง ×1.4)', () => {
    expect(matchXp({ win: false, perf: 0, d: 2, seconds: 60 })).toBe(130);
    expect(matchGold({ win: true, level: 1, d: 2, seconds: 60 })).toBe(Math.round(80 * 1.4));
  });
});

describe('ทองใช้ q(L) ไม่ใช่ g(L)', () => {
  it('ทุกราคา/รางวัลโตตาม 1.04^(L−1)', () => {
    expect(matchGold({ win: true, level: 10, d: 0, seconds: 60 })).toBe(Math.round(80 * q(10)));
    expect(reforgeCost(10)).toBe(Math.round(30 * q(10)));
    expect(sellPrice('scrap', 10)).toBe(Math.round(10 * q(10)));
  });
  it('หลอมให้ทันเลเวลทั้งชุด 1 เลเวล ≤ 40% ของรายได้ต่อเลเวล ทุกเลเวล (อัตราชนะ 50%)', () => {
    for (let L = 2; L <= 15; L++) {
      const income = expectedGoldPerLevel(L - 1 < 1 ? 1 : L - 1);
      const cost = openSlots(L) * catchUpCost(L - 1, L);
      expect(cost / income).toBeLessThanOrEqual(0.4);
    }
  });
  it('แม้แพ้ทุกแมตช์ ยังหลอมทันทั้งชุดได้ (≤ 80% ของรายได้)', () => {
    for (let L = 2; L <= 15; L++) {
      const cost = openSlots(L) * catchUpCost(L - 1, L);
      expect(cost / expectedGoldPerLevel(L - 1, 0)).toBeLessThanOrEqual(0.8);
    }
  });
});

describe('ดรอป', () => {
  it('ตัวนับกันดวงแย่: ไม่มีช่วงเกิน 12 ชิ้นติดที่ไม่ได้ฉาบเทียนขึ้นไป', () => {
    const rng = makeRng(3);
    const p = new PityCounter();
    let run = 0, maxRun = 0;
    for (let i = 0; i < 100_000; i++) {
      const r = p.pick(rng.next(), 0);
      run = r === 'waxed' || r === 'cursed' ? 0 : run + 1;
      maxRun = Math.max(maxRun, run);
    }
    expect(maxRun).toBeLessThanOrEqual(12);
  });
  it('น้ำหนักเลื่อน +3 ต่อ d จากเศษเหล็กไปฉาบเทียน', () => {
    expect(dropWeights(2)).toEqual({ scrap: 49, fine: 30, waxed: 18, cursed: 3 });
    expect(dropWeights(-2)).toEqual(dropWeights(0));
  });
});
