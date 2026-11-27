// G98 ข้อ 8 (ฉบับ CI): สุ่ม 50,000 ตัวอย่าง — ฉบับเต็ม 10^6 รันด้วย `npm run property`
import { runProperty } from '../src/sim/property';

it('ทุกบิลด์ที่ถูกกติกาอยู่ในกรอบ T และ burst (ลำดับจริง + ค่าคาดหวัง)', () => {
  const r = runProperty(Number(process.env.PROPERTY_N ?? 50_000));
  expect(r.violations.slice(0, 10)).toEqual([]);
});
