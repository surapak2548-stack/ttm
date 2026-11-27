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
  it('ผลด่าน A จริง (60.1 fps, p90 17.0 ms ตาม vsync) ต้องไม่ถูกลดระดับ', () => {
    const a = new AutoTier('high');
    for (let i = 0; i < 20 * 60 * 60; i++) expect(a.push(i % 3 === 0 ? 17.0 : 16.6, 4)).toBeNull();
    expect(a.tier).toBe('high');
  });
  it('เฟรมหลุด vsync > 3% ใน 3 วิ → ลด 1 ระดับ', () => {
    const a = new AutoTier('high');
    let t = null;
    for (let i = 0; i < 600 && !t; i++) t = a.push(i % 10 === 0 ? 33.3 : 16.7, 9);
    expect(t).toBe('medium');
  });
  it('ลื่น 20 วิ + JS < 6 ms → เพิ่มระดับ แต่ห้ามกลับขึ้นระดับที่เพิ่งตก 5 นาที และไม่เกินเพดาน', () => {
    const a = new AutoTier('medium', 'high');
    let t = null;
    for (let i = 0; i < 3000 && !t; i++) t = a.push(16.7, 3);
    expect(t).toBe('high');
    for (let i = 0; i < 600 && t === 'high'; i++) t = a.push(i % 5 === 0 ? 34 : 16.7, 3) ?? 'high';
    expect(t).toBe('medium');
    let up = null;
    for (let i = 0; i < 60 * 60 * 4 && !up; i++) up = a.push(16.7, 3); // 4 นาที
    expect(up).toBeNull();
    for (let i = 0; i < 60 * 60 * 2 && !up; i++) up = a.push(16.7, 3);
    expect(up).toBe('high');
    for (let i = 0; i < 5000; i++) expect(a.push(16.7, 3)).toBeNull();
  });
  it('ไม่เพิ่มระดับถ้าเวลา JS สูง (อาจตกเมื่อเพิ่มงาน)', () => {
    const a = new AutoTier('low', 'high');
    for (let i = 0; i < 3000; i++) expect(a.push(16.7, 9)).toBeNull();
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
