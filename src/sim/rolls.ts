// ลำดับคริ / เฉียด / ช่วงดาเมจ แบบตัวสะสม — กำหนดผลได้และพิสูจน์เพดานได้
// G98 ข้อ 1: acc0 ≤ 0.5 · G98 ข้อ 4 (ผู้ใช้เลือกค่าแนะนำ): ช่วงห่างระหว่างคริสุ่มแบบมีขอบเขต

import type { Rng } from './rng';

export const ACC0_MAX = 0.5;
/** เกณฑ์ของคริแรก = 1 (จึงต้องสะสมอย่างน้อย 0.5/c นัด) เกณฑ์ถัดไปสุ่ม U[0.5, 1.5] */
export const FIRST_THRESHOLD = 1;
export const THRESHOLD_MIN = 0.5;
export const THRESHOLD_MAX = 1.5;

export const GOLDEN = 0.6180339887498949;
export const R_MIN = 0.85;
export const R_MAX = 1.15;

/** แหล่งค่าเกณฑ์คริถัดไป — เกมใช้ RNG, เทสต์ใช้นโยบายเลวร้ายสุด */
export type ThresholdSource = () => number;

export class CritRoller {
  acc: number;
  threshold: number;
  constructor(public c: number, acc0: number, private nextThreshold: ThresholdSource) {
    this.acc = Math.min(acc0, ACC0_MAX);
    this.threshold = FIRST_THRESHOLD;
  }
  /** เรียกหนึ่งครั้งต่อการลั่นไกที่โดน (ลูกซองหนึ่งครั้งต่อชุด) */
  roll(): boolean {
    this.acc += this.c;
    if (this.acc >= this.threshold) {
      this.acc -= this.threshold;
      this.threshold = this.nextThreshold();
      return true;
    }
    return false;
  }
}

export class GrazeRoller {
  constructor(public g: number, public acc: number) {}
  roll(): boolean {
    this.acc += this.g;
    if (this.acc >= 1) {
      this.acc -= 1;
      return true;
    }
    return false;
  }
}

/** r_k = 0.85 + 0.3·frac(phase + k·φ) — ผลรวมใกล้ค่าเฉลี่ยมาก */
export class RangeSeq {
  private k = 0;
  constructor(public phase: number) {}
  next(): number {
    const x = this.phase + this.k * GOLDEN;
    this.k++;
    return R_MIN + (R_MAX - R_MIN) * (x - Math.floor(x));
  }
}

export function rngThresholds(rng: Rng): ThresholdSource {
  return () => rng.range(THRESHOLD_MIN, THRESHOLD_MAX);
}
export const constThreshold = (v: number): ThresholdSource => () => v;

/** ค่าเริ่มต่อแมตช์จาก seed */
export function matchRollState(rng: Rng) {
  return { acc0: rng.range(0, ACC0_MAX), grazeAcc0: rng.next(), rPhase: rng.next() };
}

/** เพดานพิสูจน์: คริสูงสุดใน n นัด */
export function maxCritsBound(c: number, n: number): number {
  // คริแรกต้องการ acc ≥ 1 จาก acc0 ≤ 0.5 → หลังจากนั้นช่วงห่าง ≥ 0.5/c
  const total = ACC0_MAX + n * c;
  if (total < FIRST_THRESHOLD) return 0;
  return 1 + Math.floor((total - FIRST_THRESHOLD) / THRESHOLD_MIN + 1e-9);
}
