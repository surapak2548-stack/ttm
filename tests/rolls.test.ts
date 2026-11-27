// G98 ข้อ 4: คริเดาจังหวะไม่ได้ แต่ยังมีเพดานพิสูจน์ได้
import { CritRoller, RangeSeq, maxCritsBound, rngThresholds, constThreshold, ACC0_MAX, THRESHOLD_MIN } from '../src/sim/rolls';
import { makeRng } from '../src/sim/rng';

describe('ตัวสะสมคริ', () => {
  it('acc0 ถูกจำกัดที่ ≤ 0.5 เสมอ', () => {
    expect(new CritRoller(0.2, 0.99, constThreshold(1)).acc).toBe(ACC0_MAX);
  });

  it('คริแรกต้องสะสมอย่างน้อย 0.5/c นัด (ลูกซองไม่คริในชุดแรกเมื่อ c ≤ 0.35 ... ยกเว้น c ≥ 0.5)', () => {
    for (const c of [0.05, 0.12, 0.2, 0.35]) {
      const r = new CritRoller(c, 0.5, constThreshold(THRESHOLD_MIN));
      let first = 0;
      while (!r.roll()) first++;
      expect(first + 1).toBeGreaterThanOrEqual(Math.ceil(0.5 / c - 1e-9));
    }
  });

  it('คริสูงสุดใน n นัด ≤ เพดานพิสูจน์ ทุก c และทุก acc0 (นโยบายเกณฑ์เลวร้ายสุด)', () => {
    for (const c of [0.05, 0.08, 0.12, 0.144, 0.2, 0.27, 0.35])
      for (let a = 0; a <= 0.5; a += 0.05)
        for (const n of [1, 2, 3, 5, 8, 9, 12, 20, 40]) {
          const r = new CritRoller(c, a, constThreshold(THRESHOLD_MIN));
          let crits = 0;
          for (let k = 0; k < n; k++) if (r.roll()) crits++;
          expect(crits).toBeLessThanOrEqual(maxCritsBound(c, n));
        }
  });

  it('อัตราคริเฉลี่ยระยะยาว = c (±1%)', () => {
    const rng = makeRng(7);
    for (const c of [0.05, 0.12, 0.35]) {
      const r = new CritRoller(c, 0.25, rngThresholds(rng));
      let crits = 0;
      const n = 200_000;
      for (let k = 0; k < n; k++) if (r.roll()) crits++;
      expect(Math.abs(crits / n - c) / c).toBeLessThan(0.01);
    }
  });

  it('ช่วงห่างระหว่างคริกระจายจริง (เดาจังหวะไม่ได้): c=12% ช่วงห่างมีอย่างน้อย 7 ค่าต่างกัน', () => {
    const r = new CritRoller(0.12, 0.3, rngThresholds(makeRng(42)));
    const gaps = new Set<number>();
    let last = -1;
    for (let k = 0; k < 2000; k++) if (r.roll()) { if (last >= 0) gaps.add(k - last); last = k; }
    expect(gaps.size).toBeGreaterThanOrEqual(7);
    expect(Math.min(...gaps)).toBeGreaterThanOrEqual(Math.floor(0.5 / 0.12));
  });
});

describe('ลำดับช่วงดาเมจ r', () => {
  // G94 อ้าง "<2%" สำหรับช่วง 0.8–1.2; ค่าจริงของ Weyl sequence ช่วง 0.85–1.15 สูงสุด ~2.1%
  it('อยู่ใน [0.85, 1.15) และค่าเฉลี่ย 10 ฮิตคลาด < 2.5%', () => {
    for (let p = 0; p < 1; p += 0.05) {
      const s = new RangeSeq(p);
      let sum = 0;
      for (let k = 0; k < 10; k++) {
        const r = s.next();
        expect(r).toBeGreaterThanOrEqual(0.85);
        expect(r).toBeLessThan(1.15);
        sum += r;
      }
      expect(Math.abs(sum / 10 - 1)).toBeLessThan(0.025);
    }
  });
});
