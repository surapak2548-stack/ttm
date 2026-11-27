// M0: ตรรกะด่าน A และระดับคุณภาพอัตโนมัติ
import { AutoTier, FrameStats, GateRun, looksLikeLowPower } from '../src/debug/perf';

describe('ด่าน A', () => {
  it('ผ่านเมื่อทุกช่วง 1,000 เฟรม มีเฟรม > 20 ms ≤ 10 และ > 33 ms ≤ 2', () => {
    const g = new GateRun(60_000, 'high');
    for (let i = 0; i < 3600; i++) g.push(i % 100 === 0 ? 25 : 16.7, 'high');
    expect(g.done).toBe(true);
    expect(g.passed).toBe(true);
  });
  it('ตกเมื่อมีช่วงที่เฟรม > 33 ms เกิน 2', () => {
    const g = new GateRun(30_000, 'high');
    for (let i = 0; i < 2000; i++) g.push(i < 3 ? 40 : 16.7, 'high');
    expect(g.passed).toBe(false);
    expect(g.failedBlocks()).toBe(1);
  });
  it('เปลี่ยนระดับคุณภาพระหว่างวัด = ผลใช้ไม่ได้', () => {
    const g = new GateRun(20_000, 'high');
    for (let i = 0; i < 1100; i++) g.push(16.7, i > 500 ? 'medium' : 'high');
    expect(g.passed).toBe(false);
  });
  it('สรุปรายนาที (ดูผลความร้อน)', () => {
    const g = new GateRun(180_000, 'high');
    for (let i = 0; i < 3 * 3600; i++) g.push(16.7, 'high');
    expect(g.minutes.length).toBe(3);
    expect(g.minutes[0]!.fps).toBeCloseTo(59.9, 0);
  });
});

describe('ระดับคุณภาพอัตโนมัติ', () => {
  it('p90 > 15.5 ms ติด 3 วิ → ลด, p90 < 11 ms ติด 20 วิ → เพิ่ม ไม่เกินเพดาน', () => {
    const a = new AutoTier('high');
    let t = null;
    for (let i = 0; i < 400 && !t; i++) t = a.push(20);
    expect(t).toBe('medium');
    t = null;
    let ms = 0;
    for (let i = 0; i < 5000 && !t; i++) { t = a.push(8); ms += 8; }
    expect(t).toBe('high');
    expect(ms).toBeGreaterThanOrEqual(20_000);
    for (let i = 0; i < 5000; i++) expect(a.push(8)).toBeNull();
  });
  it('ตรวจ Low Power Mode (~30fps)', () => {
    expect(looksLikeLowPower(Array(200).fill(33.3))).toBe(true);
    expect(looksLikeLowPower(Array(200).fill(16.7))).toBe(false);
  });
  it('FrameStats นับเฟรมช้าใน 1,000 เฟรมล่าสุด', () => {
    const s = new FrameStats();
    for (let i = 0; i < 1500; i++) s.push(i % 50 === 0 ? 34 : 16);
    expect(s.count(33)).toBe(20);
  });
});
