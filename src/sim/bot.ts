// บอต FSM (G89 ช.11, G86 S5) — ค่า s ∈ [0,1] ตัวเดียวคุมความฉลาด
//  • เวลาตอบสนอง 21→11 tick (350→180 ms) · error เล็ง σ 9°→3° · โอกาสกลิ้งหลบ 15%→55%
//  • ช่วงห่างขั้นต่ำระหว่างร่าย 4.0→1.5 วิ · s ≥ 0.5 เล็งดักทางตามความเร็วเป้า
// บอตเห็นเฉพาะสิ่งที่ผู้เล่นเห็นได้ (ตำแหน่งที่ล่าช้าตามเวลาตอบสนอง, เส้นสายตา) ไม่โกง

import { WEAPONS } from '../data/combat';
import { DT, IDLE, MOVE, ROLL, SHOCK, lineOfSight, type Cmd, type MatchState } from './match';
import { makeRng, type Rng } from './rng';

export interface BotParams { reactTicks: number; aimSigmaDeg: number; dodge: number; skillGap: number; lead: number }
export function botParams(s: number): BotParams {
  const k = Math.max(0, Math.min(1, s));
  return { reactTicks: Math.round(21 - 10 * k), aimSigmaDeg: 9 - 6 * k, dodge: 0.15 + 0.4 * k, skillGap: 4 - 2.5 * k, lead: k >= 0.5 ? k : 0 };
}

const PREF: Record<string, [number, number]> = { pistol: [8, 13], staff: [7, 11], shotgun: [2.5, 4.2] };

export class Bot {
  p: BotParams;
  private rng: Rng;
  private hist: { x: number; y: number; vx: number; vy: number }[] = [];
  private decided = new Map<number, boolean>(); // การลั่นไก (trigger) → ตัดสินใจหลบแล้วหรือยัง (ลูกซอง 6 เม็ด = ตัดสินใจครั้งเดียว)
  private noLos = 0;
  private side = 1;
  private sideT = 0;
  private lastCast = -99;
  private aimErr = 0;
  private aimErrT = 0;
  private stuck = 0;
  private lastPos = { x: 0, y: 0 };

  constructor(public id: number, public s: number, seed: number) {
    this.p = botParams(s);
    this.rng = makeRng(seed * 7919 + id * 104729 + 17);
  }

  private gauss() { return Math.sqrt(-2 * Math.log(Math.max(1e-9, this.rng.next()))) * Math.cos(2 * Math.PI * this.rng.next()); }

  think(m: MatchState): Cmd {
    const me = m.fighters[this.id]!, foe = m.fighters[1 - this.id]!;
    this.hist.push({ x: foe.x, y: foe.y, vx: foe.vx, vy: foe.vy });
    if (this.hist.length > 40) this.hist.shift();
    if (me.dead) return IDLE;
    const seen = this.hist[Math.max(0, this.hist.length - 1 - this.p.reactTicks)]!;
    const dx = seen.x - me.x, dy = seen.y - me.y, dist = Math.hypot(dx, dy);
    const los = lineOfSight(m, me.x, me.y, seen.x, seen.y);
    const cmd: Cmd = { ...IDLE };

    // ---- หลบ: กระสุน/ลูกไฟที่จะโดนภายใน 0.5 วิ หรือเขตเตือนคลื่นกระแทก ----
    for (const pr of m.projectiles) {
      if (pr.owner === this.id || this.decided.has(pr.trigger)) continue;
      const rx = me.x - pr.x, ry = me.y - pr.y;
      const v2 = pr.vx * pr.vx + pr.vy * pr.vy;
      const tc = Math.max(0, (rx * pr.vx + ry * pr.vy) / v2);
      if (tc > 0.5) continue;
      const cx = pr.x + pr.vx * tc - me.x, cy = pr.y + pr.vy * tc - me.y;
      if (Math.hypot(cx, cy) > MOVE.radius + pr.r + 0.25) continue;
      // ตัดสินใจครั้งเดียวต่อกระสุน หลังเวลาตอบสนอง
      if (m.t - (pr.traveled / Math.hypot(pr.vx, pr.vy)) < (this.p.reactTicks * DT)) continue;
      const go = this.rng.next() < this.p.dodge;
      this.decided.set(pr.trigger, go);
      if (go && me.rollCd <= 0 && me.st >= ROLL.stamina) {
        const n = Math.hypot(pr.vx, pr.vy);
        const sgn = (pr.vx * ry - pr.vy * rx) > 0 ? 1 : -1;
        return { ...cmd, mx: (-pr.vy / n) * sgn, my: (pr.vx / n) * sgn, roll: true };
      }
    }
    if (this.decided.size > 200) this.decided.clear();
    for (const g of m.telegraphs) {
      if (g.owner === this.id || g.kind !== 'shockwave') continue;
      if (Math.hypot(me.x - g.x, me.y - g.y) < SHOCK.radius + 0.6 && !this.decided.has(-g.t0 * 1000)) {
        const go = this.rng.next() < this.p.dodge;
        this.decided.set(-g.t0 * 1000, go);
        if (go && me.rollCd <= 0 && me.st >= ROLL.stamina) {
          const n = Math.hypot(me.x - g.x, me.y - g.y) || 1;
          return { ...cmd, mx: (me.x - g.x) / n, my: (me.y - g.y) / n, roll: true };
        }
      }
    }

    // ---- ยาเมื่อ HP ต่ำและไม่อยู่ในสายตา ----
    if (me.hp / me.hpMax < 0.35 && me.potions > 0 && (!los || dist > 12)) cmd.potion = true;

    // ---- เคลื่อนที่: เข้าใกล้ / รักษาระยะ / เดินวน ----
    const [lo, hi] = PREF[me.weapon.base]!;
    this.sideT -= DT;
    if (this.sideT <= 0) { this.side = this.rng.next() < 0.5 ? 1 : -1; this.sideT = 0.8 + this.rng.next() * 1.6; }
    let mx = 0, my = 0;
    const ux = dx / (dist || 1), uy = dy / (dist || 1);
    this.noLos = los ? 0 : this.noLos + DT;
    if (this.noLos > 1.2) {
      // ไม่เห็นเป้านานเกิน → อ้อมที่กำบังทางด้านข้าง (สลับข้างทุก 2.5 วิ)
      if (Math.floor(this.noLos / 2.5) % 2 === 1 && this.sideT > 0.5) this.sideT = 0;
      mx = -uy * this.side * 0.9 + ux * 0.3; my = ux * this.side * 0.9 + uy * 0.3;
    } else if (!los || dist > hi) { mx = ux + (me.weapon.base === 'shotgun' ? -uy * this.side * 0.35 : 0); my = uy + (me.weapon.base === 'shotgun' ? ux * this.side * 0.35 : 0); }
    else if (dist < lo) { mx = -ux * 0.8 + -uy * this.side * 0.6; my = -uy * 0.8 + ux * this.side * 0.6; }
    else { mx = -uy * this.side; my = ux * this.side; }
    // ติดสิ่งกีดขวาง → เดินอ้อมด้านข้าง
    const moved = Math.hypot(me.x - this.lastPos.x, me.y - this.lastPos.y);
    this.lastPos = { x: me.x, y: me.y };
    this.stuck = moved < 0.02 && Math.hypot(mx, my) > 0.1 ? this.stuck + 1 : Math.max(0, this.stuck - 2);
    if (this.stuck > 6) { const t = mx; mx = -my * this.side; my = t * this.side; }
    const ml = Math.hypot(mx, my) || 1;
    // ลูกซอง: ต้องบุกเข้าระยะ — วิ่งเข้าเมื่อไกล และกลิ้งเข้าหาเมื่ออยู่ 5–9 เซลล์ (ถ้าไม่ได้ใช้กลิ้งหลบ)
    const closer = me.weapon.base === 'shotgun';
    if (closer && los && dist > 5 && dist < 9 && me.rollCd <= 0 && me.st >= 70 && this.rng.next() < 0.04 + 0.04 * this.s) {
      return { ...cmd, mx: ux, my: uy, roll: true };
    }
    const run = (!los || dist > hi + (closer ? 0.5 : 3)) && me.st > (closer ? 25 : 40);
    cmd.mx = (mx / ml) * (run ? 1 : 0.6);
    cmd.my = (my / ml) * (run ? 1 : 0.6);

    // ---- เล็งและยิง ----
    if (los && !foe.dead) {
      const speed = WEAPONS[me.weapon.base].bulletSpeed;
      const tt = (dist / speed) * this.p.lead;
      let ax = seen.x + seen.vx * tt - me.x, ay = seen.y + seen.vy * tt - me.y;
      this.aimErrT -= DT;
      if (this.aimErrT <= 0) { this.aimErr = this.gauss() * this.p.aimSigmaDeg * (Math.PI / 180); this.aimErrT = 0.25 + this.rng.next() * 0.35; }
      const a = Math.atan2(ay, ax) + this.aimErr;
      ax = Math.cos(a); ay = Math.sin(a);
      cmd.aimX = ax; cmd.aimY = ay;
      const range = me.range;
      cmd.fire = dist <= range * 1.02;
      // ---- สกิล ----
      if (m.t - this.lastCast >= this.p.skillGap && !me.cast) {
        if (dist <= SHOCK.radius - 0.3 && me.skillCd[1] <= 0 && me.mp >= 30) { cmd.skill = 1; this.lastCast = m.t; }
        else if (dist >= 4 && dist <= 13 && me.skillCd[0] <= 0 && me.mp >= 20) { cmd.skill = 0; this.lastCast = m.t; }
      }
    }
    return cmd;
  }
}

/** เป้าซ้อมของสนามฝึก (ด่าน C ข้อ 1): เดิน 5 เซลล์/วิ เปลี่ยนทิศสุ่มทุก 0.8–1.5 วิ seed คงที่ ไม่ยิงกลับ */
export class PracticeTarget {
  private rng: Rng;
  private dir = { x: 1, y: 0 };
  private t = 0;
  constructor(seed: number) { this.rng = makeRng(seed); }
  think(): Cmd {
    this.t -= DT;
    if (this.t <= 0) {
      const a = this.rng.next() * Math.PI * 2;
      this.dir = { x: Math.cos(a), y: Math.sin(a) };
      this.t = 0.8 + this.rng.next() * 0.7;
    }
    return { ...IDLE, mx: this.dir.x * (5 / 6) * 0.65, my: this.dir.y * (5 / 6) * 0.65 };
  }
}
