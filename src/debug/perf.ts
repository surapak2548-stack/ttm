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

/** p90 > 15.5 ms ติดกัน 3 วิ → ลด 1 ระดับ · p90 < 11 ms ติดกัน 20 วิ → เพิ่ม 1 ระดับ (ไม่เกินเพดานผู้ใช้) */
export class AutoTier {
  private badMs = 0;
  private goodMs = 0;
  private window: number[] = [];
  constructor(public tier: TierName, public cap: TierName = 'high', public enabled = true) {}
  push(dtMs: number): TierName | null {
    if (!this.enabled) return null;
    this.window.push(dtMs);
    if (this.window.length > 30) this.window.shift();
    if (this.window.length < 30) return null;
    const p90 = percentile(this.window, 90);
    if (p90 > 15.5) { this.badMs += dtMs; this.goodMs = 0; } else if (p90 < 11) { this.goodMs += dtMs; this.badMs = 0; } else { this.badMs = 0; this.goodMs = 0; }
    const idx = TIER_ORDER.indexOf(this.tier);
    if (this.badMs >= 3000 && idx > 0) return this.change(TIER_ORDER[idx - 1]!);
    if (this.goodMs >= 20_000 && idx < TIER_ORDER.indexOf(this.cap)) return this.change(TIER_ORDER[idx + 1]!);
    return null;
  }
  private change(t: TierName): TierName {
    this.tier = t;
    this.badMs = 0; this.goodMs = 0; this.window = [];
    return t;
  }
}

/** Low Power Mode บน iOS จำกัด ~30fps: มัธยฐาน dt ≈ 33 ms */
export function looksLikeLowPower(dts: number[]): boolean {
  if (dts.length < 120) return false;
  const m = percentile(dts, 50);
  return m > 30 && m < 36;
}
