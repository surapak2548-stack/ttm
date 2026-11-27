// หากรอบ T / burst ของคู่ (ผู้ยิง, เป้า, อาวุธ) ทั้งแบบค่าคาดหวังและแบบลำดับจริง
// ลำดับจริง: ไล่ตาราง acc0 × เฟส r × เฟสเฉียด × นโยบายเกณฑ์คริ (เลวร้ายสุดทั้งสองทาง)

import { burst, timeToKill, type Duel, type Scenario } from './balance';
import { ACC0_MAX, THRESHOLD_MAX, THRESHOLD_MIN, constThreshold } from './rolls';

export interface Envelope {
  tExpFast: number; // ค่าคาดหวัง นับไฟ
  tExpSlow: number; // ค่าคาดหวัง ไม่นับไฟ
  tRealMin: number;
  tRealMax: number;
  burstExp: number; // สัดส่วน HP
  burstWorst: number;
}

const ACC_GRID = [0, 0.1, 0.2, 0.3, 0.4, ACC0_MAX];
const R_GRID = Array.from({ length: 12 }, (_, i) => i / 12);
const G_GRID = [0, 0.25, 0.5, 0.75, 0.999];

export function scenarios(fine = true): Scenario[] {
  const accs = fine ? ACC_GRID : [0, ACC0_MAX];
  const rs = fine ? R_GRID : [0, 0.37, 0.71];
  const gs = fine ? G_GRID : [0, 0.999];
  const ths = fine ? [THRESHOLD_MIN, 1, THRESHOLD_MAX] : [THRESHOLD_MIN, THRESHOLD_MAX];
  const out: Scenario[] = [];
  for (const acc0 of accs)
    for (const rPhase of rs)
      for (const grazeAcc0 of gs)
        for (const th of ths)
          out.push({ mode: 'realized', acc0, rPhase, grazeAcc0, threshold: constThreshold(th) });
  return out;
}

export function envelope(d: Duel, fine = true): Envelope {
  const tExpFast = timeToKill(d, { mode: 'expected', burn: true }).T;
  const tExpSlow = timeToKill(d, { mode: 'expected', burn: false }).T;
  const burstExp = burst(d, { mode: 'expected', burn: true }).pct;
  let tRealMin = Infinity, tRealMax = -Infinity, burstWorst = 0;
  for (const s of scenarios(fine)) {
    const t = timeToKill(d, s).T;
    if (t < tRealMin) tRealMin = t;
    if (t > tRealMax) tRealMax = t;
    const b = burst(d, s).pct;
    if (b > burstWorst) burstWorst = b;
  }
  return { tExpFast, tExpSlow, tRealMin, tRealMax, burstExp, burstWorst };
}

/** กรอบที่ต้องผ่าน (G96 แก้ด้วย G97 ข้อ 7.2 + G98) */
export const BOUNDS = {
  stdStd: { tMin: 9.0, tMax: 12.0, tMinRecovery: 8.0, burstExp: 0.6, burstWorst: 0.7 },
  d0: { tMin: 7.0, tMax: 16.0, burstExp: 0.68, burstWorst: 0.76 },
  d2: { tMin: 6.5, tMax: 16.5, burstExp: 0.73, burstWorst: 0.82 },
} as const;

export function boundsFor(dLevel: number) {
  return dLevel === 0 ? BOUNDS.d0 : BOUNDS.d2;
}

/**
 * decisions.md D4: กรอบ T ใช้กับ "ค่าคาดหวัง" (นิยาม T_ทฤษฎี ใน G94 ข้อ 5.2) แบบเข้มงวด
 * ส่วนค่าที่เกิดจริงจากลำดับคริ/r/เฉียด คลาดได้ไม่เกิน max(1 นัด, 15% ของขอบ)
 * burst ไม่มีขอบเผื่อ — ค่าจริงต้องอยู่ใต้เพดานเลวร้ายสุดเสมอ
 */
export const REALIZED_T_TOLERANCE = 0.15;
export function realizedTOk(T: number, b: { tMin: number; tMax: number }, interval: number): boolean {
  const lo = b.tMin - Math.max(interval, REALIZED_T_TOLERANCE * b.tMin);
  const hi = b.tMax + Math.max(interval, REALIZED_T_TOLERANCE * b.tMax);
  return T >= lo && T <= hi;
}
