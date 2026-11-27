// สถิติ frame time + ด่าน A + ปรับระดับคุณภาพอัตโนมัติ (G89 ก.6) — logic ล้วน ทดสอบได้

export class FrameStats {
  private ring: Float32Array;
  private i = 0;
  private n = 0;
  constructor(public size = 1000) { this.ring = new Float32Array(size); }
  push(dtMs: number) {
    this.ring[this.i] = dtMs;
    this.i = (this.i + 1) % this.size;
    this.n = Math.min(this.n + 1, this.size);
  }
  /** ค่าล่าสุด k เฟรม */
  last(k: number): number[] {
    const out: number[] = [];
    const m = Math.min(k, this.n);
    for (let j = 1; j <= m; j++) out.push(this.ring[(this.i - j + this.size) % this.size]!);
    return out;
  }
  count(over: number): number {
    let c = 0;
    for (let j = 0; j < this.n; j++) if (this.ring[j]! > over) c++;
    return c;
  }
  get filled() { return this.n; }
}

export function percentile(xs: number[], p: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
}

// ---------- ด่าน A ----------
export const GATE = { frames: 1000, over20: 10, over33: 2 } as const;

export interface GateBlock { over20: number; over33: number; ms: number }
export interface GateMinute { minute: number; fps: number; p90: number; tier: string }

export class GateRun {
  blocks: GateBlock[] = [];
  minutes: GateMinute[] = [];
  invalid: string[] = [];
  private cur = { over20: 0, over33: 0, n: 0, ms: 0 };
  private minuteDts: number[] = [];
  private minuteStart = 0;
  elapsedMs = 0;
  constructor(public durationMs: number, public tier: string) {}
  push(dtMs: number, tier: string) {
    if (this.done) return;
    this.elapsedMs += dtMs;
    const c = this.cur;
    c.n++; c.ms += dtMs;
    if (dtMs > 20) c.over20++;
    if (dtMs > 33) c.over33++;
    if (c.n === GATE.frames) {
      this.blocks.push({ over20: c.over20, over33: c.over33, ms: c.ms });
      this.cur = { over20: 0, over33: 0, n: 0, ms: 0 };
    }
    this.minuteDts.push(dtMs);
    if (this.elapsedMs - this.minuteStart >= 60_000) {
      const sum = this.minuteDts.reduce((a, b) => a + b, 0);
      this.minutes.push({ minute: this.minutes.length + 1, fps: (this.minuteDts.length * 1000) / sum, p90: percentile(this.minuteDts, 90), tier });
      this.minuteDts = [];
      this.minuteStart = this.elapsedMs;
    }
    if (tier !== this.tier) this.invalid.push(`ระดับคุณภาพเปลี่ยนเป็น ${tier}`);
  }
  markInvalid(why: string) { this.invalid.push(why); }
  get done() { return this.elapsedMs >= this.durationMs; }
  get worst(): GateBlock { return this.blocks.reduce((w, b) => (b.over20 > w.over20 || b.over33 > w.over33 ? { over20: Math.max(w.over20, b.over20), over33: Math.max(w.over33, b.over33), ms: 0 } : w), { over20: 0, over33: 0, ms: 0 }); }
  get passed(): boolean {
    return this.blocks.length > 0 && this.invalid.length === 0 && this.blocks.every((b) => b.over20 <= GATE.over20 && b.over33 <= GATE.over33);
  }
  failedBlocks(): number { return this.blocks.filter((b) => b.over20 > GATE.over20 || b.over33 > GATE.over33).length; }
}

// ---------- ระดับคุณภาพอัตโนมัติ ----------
export type TierName = 'high' | 'medium' | 'low';
export const TIER_ORDER: TierName[] = ['low', 'medium', 'high'];

/**
 * ปรับระดับอัตโนมัติ (decisions.md D11)
 * เดิมใช้ "p90 ของช่วงห่าง rAF > 15.5 ms" แต่ช่วงห่าง rAF ถูกล็อกที่ vsync 16.7 ms เสมอ
 * (ผลด่าน A จริงบน iPhone 16: p90 = 17.0 ms ที่ 60.1 fps) → ระดับตกลง low ทุกครั้งทั้งที่ไม่กระตุก
 * กติกาใหม่วัด "เฟรมที่หลุด vsync" แทน:
 *  • ลด 1 ระดับ: ใน 3 วิล่าสุด เฟรม > 20 ms เกิน 3%
 *  • เพิ่ม 1 ระดับ: 20 วิติดกัน เฟรม > 20 ms ≤ 0.5% และเวลา JS ต่อเฟรม p90 < 6 ms (ไม่เกินเพดานผู้ใช้)
 *  • ระดับที่เพิ่งถูกลดมา ห้ามกลับขึ้นไป 5 นาที (กันแกว่ง) · ช่วง Low Power (~30fps) ไม่ปรับ
 */
export class AutoTier {
  private dts: number[] = [];
  private work: number[] = [];
  private sinceChange = 0;
  private goodMs = 0;
  private blocked: { tier: TierName; untilMs: number } | null = null;
  private clock = 0;
  constructor(public tier: TierName, public cap: TierName = 'high', public enabled = true) {}
  push(dtMs: number, workMs = 0): TierName | null {
    this.clock += dtMs;
    if (!this.enabled) return null;
    this.sinceChange += dtMs;
    this.dts.push(dtMs);
    this.work.push(workMs);
    if (this.dts.length > 180) { this.dts.shift(); this.work.shift(); }
    if (this.dts.length < 180) return null;
    if (looksLikeLowPower(this.dts)) { this.goodMs = 0; return null; }
    const missed = this.dts.filter((d) => d > 20).length / this.dts.length;
    const idx = TIER_ORDER.indexOf(this.tier);
    if (missed > 0.03 && this.sinceChange >= 3000 && idx > 0) {
      this.blocked = { tier: this.tier, untilMs: this.clock + 5 * 60_000 };
      return this.change(TIER_ORDER[idx - 1]!);
    }
    this.goodMs = missed <= 0.005 && percentile(this.work, 90) < 6 ? this.goodMs + dtMs : 0;
    const up = TIER_ORDER[idx + 1];
    if (this.goodMs >= 20_000 && up && idx < TIER_ORDER.indexOf(this.cap) && !(this.blocked?.tier === up && this.clock < this.blocked.untilMs))
      return this.change(up);
    return null;
  }
  private change(t: TierName): TierName {
    this.tier = t;
    this.goodMs = 0; this.sinceChange = 0; this.dts = []; this.work = [];
    return t;
  }
}

/** Low Power Mode บน iOS จำกัด ~30fps: มัธยฐาน dt ≈ 33 ms */
export function looksLikeLowPower(dts: number[]): boolean {
  if (dts.length < 120) return false;
  const m = percentile(dts, 50);
  return m > 30 && m < 36;
}
