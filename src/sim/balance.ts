// T_ทฤษฎี และ burst — นิยามตาม G91 ข้อ 2.3/2.5 แก้ด้วย G94 ข้อ 5, G96 ข้อ 3, G97, G98
// • ทุกนัดโดน ระยะดีที่สุด เริ่มแม็กเต็ม ไม่กลิ้ง ไม่ใช้สกิล (สำหรับ T) สถานะเริ่ม "รูนพร้อม"
// • T = เวลาที่ดาเมจสะสม ≥ HP เป้า โดยนัดที่ k ยิงที่ k·interval + floor(k/mag)·reload
// • burst = ดาเมจในหน้าต่าง [0, 3.0) รวมสกิลลูกไฟ+คลื่น ที่ t0 / HP เป้า

import { CRIT_MUL, GRAZE_MUL, RUNES, SKILLS, STD_NORMALISER, type DerivedWeapon } from '../data/combat';
import { CritRoller, GrazeRoller, RangeSeq, type ThresholdSource } from './rolls';
import { armorMul, critChance, damageMul, grazeChance, hpMax, q, type Combatant } from './stats';

export const BURST_WINDOW = 3.0;
export const SHOTGUN_PELLETS = 6;
/** decisions.md D2: ลูกซองทอยต่อเม็ด (ปิดได้เพื่อเทียบกับกติกาเดิม G94 "ทั้งชุดคริพร้อมกัน") */
export const BALANCE_OPTS = { pelletRolls: true };

export type Scenario =
  | { mode: 'expected'; burn: boolean }
  | { mode: 'realized'; acc0: number; grazeAcc0: number; rPhase: number; threshold: ThresholdSource };

export interface Duel {
  shooter: Combatant;
  target: Combatant;
  weapon: DerivedWeapon;
  /** สถานะสนิมกัด: ผู้ยิง HP ≤ 40% */
  shooterLow: boolean;
}

export interface HitEvent { t: number; dmg: number; crit: boolean; graze: boolean }

export function effectiveReload(w: DerivedWeapon, shooterLow: boolean): number {
  if (w.rune !== 'rustbite') return w.reload;
  return w.reload * (shooterLow ? RUNES.rustbite.reloadLow : RUNES.rustbite.reloadHigh);
}

export function shotTime(k: number, w: DerivedWeapon, reload: number): number {
  return k * w.interval + Math.floor(k / w.mag) * reload;
}

/** นัดที่ k ได้โบนัสรูน (ม่านควัน = นัดแรก, เสียงสะท้อนตัวนับเริ่มที่ 3 → นัด 0,4,8,…) */
export function runeBonus(w: DerivedWeapon, k: number): number {
  if (w.rune === 'veil') return k === 0 ? RUNES.veil.mul : 1;
  if (w.rune === 'echo') return k % RUNES.echo.every === 0 ? RUNES.echo.mul : 1;
  return 1;
}

/** ตัวคูณพื้นต่อนัด (ยังไม่รวม r คริ เฉียด รูน) */
export function baseHit(d: Duel): number {
  return (d.weapon.damage * q(d.shooter.level) * damageMul(d.shooter, d.weapon.power) * armorMul(d.target)) / STD_NORMALISER;
}

/** ดาเมจไฟคุไฟต่อวินาทีต่อชั้น (DoT คูณ D, เกราะ, เลเวล — ไม่คริ ไม่เฉียด ไม่หารตัวปรับ) */
export function burnPerStack(d: Duel): number {
  return RUNES.smolder.burnPerStackPerSec * q(d.shooter.level) * damageMul(d.shooter, d.weapon.power) * armorMul(d.target);
}

export function skillBurst(d: Duel): number {
  const mul = q(d.shooter.level) * damageMul(d.shooter, 'Pm') * armorMul(d.target);
  const fb = SKILLS.fireball;
  return (fb.damage + fb.burnPerSec * fb.burnDuration + SKILLS.shockwave.damage) * mul;
}

/** สร้างลำดับฮิตของอาวุธ (ไม่รวมไฟ) */
export function* hits(d: Duel, s: Scenario): Generator<HitEvent> {
  const base = baseHit(d);
  const c = critChance(d.shooter);
  const g = grazeChance(d.shooter, d.target);
  const reload = effectiveReload(d.weapon, d.shooterLow);
  const crit = s.mode === 'realized' ? new CritRoller(c, s.acc0, s.threshold) : null;
  const graze = s.mode === 'realized' ? new GrazeRoller(g, s.grazeAcc0) : null;
  const rs = s.mode === 'realized' ? new RangeSeq(s.rPhase) : null;
  for (let k = 0; ; k++) {
    const t = shotTime(k, d.weapon, reload);
    const bonus = runeBonus(d.weapon, k);
    if (s.mode === 'expected') {
      const xExp = c * Math.max(CRIT_MUL, bonus) + (1 - c) * bonus;
      yield { t, dmg: base * xExp * (1 - (1 - GRAZE_MUL) * g), crit: false, graze: false };
    } else {
      // ลูกซอง: แต่ละเม็ดทอยคริ/เฉียด/r ของตัวเอง (ตัวสะสมเดียวกัน) → ชุดหนึ่งไม่แกว่งเป็นก้อน
      const parts = d.weapon.base === 'shotgun' && BALANCE_OPTS.pelletRolls ? SHOTGUN_PELLETS : 1;
      let dmg = 0, anyCrit = false, anyGraze = false;
      for (let p = 0; p < parts; p++) {
        const isCrit = crit!.roll();
        const isGraze = graze!.roll();
        const x = Math.max(isCrit ? CRIT_MUL : 1, bonus);
        dmg += Math.fround((base / parts) * rs!.next() * x * (isGraze ? GRAZE_MUL : 1));
        anyCrit ||= isCrit;
        anyGraze ||= isGraze;
      }
      yield { t, dmg, crit: anyCrit, graze: anyGraze };
    }
  }
}

interface BurnState { stacks: number; expiry: number }

/** ไฟ: เริ่ม "รูนพร้อม" 2 ชั้น ทุกการลั่นไก +1 ชั้น (สูงสุด 2) และรีเฟรช 2 วิ */
function burnEnabled(d: Duel, s: Scenario): boolean {
  return d.weapon.rune === 'smolder' && (s.mode === 'realized' || s.burn);
}

export interface KillResult { T: number; hits: number }

/** เวลาที่ดาเมจสะสมถึง HP เป้า */
export function timeToKill(d: Duel, s: Scenario, maxHits = 400): KillResult {
  const hp = hpMax(d.target);
  const burn = burnEnabled(d, s);
  const bps = burn ? burnPerStack(d) : 0;
  const st: BurnState = { stacks: burn ? RUNES.smolder.maxStacks : 0, expiry: RUNES.smolder.duration };
  let dealt = 0;
  let now = 0;
  let n = 0;
  for (const h of hits(d, s)) {
    // ไฟระหว่าง now → h.t
    if (burn && st.stacks > 0) {
      const end = Math.min(h.t, st.expiry);
      if (end > now) {
        const rate = st.stacks * bps;
        if (dealt + rate * (end - now) >= hp) return { T: now + (hp - dealt) / rate, hits: n };
        dealt += rate * (end - now);
      }
      if (h.t >= st.expiry) st.stacks = 0;
    }
    now = h.t;
    dealt += h.dmg;
    n++;
    if (burn) {
      st.stacks = Math.min(RUNES.smolder.maxStacks, st.stacks + 1);
      st.expiry = h.t + RUNES.smolder.duration;
    }
    if (dealt >= hp) return { T: h.t, hits: n };
    if (n >= maxHits) break;
  }
  return { T: Infinity, hits: n };
}

export interface BurstResult { damage: number; pct: number; weapon: number; skills: number; burn: number }

export function burst(d: Duel, s: Scenario): BurstResult {
  const hp = hpMax(d.target);
  let weapon = 0;
  let last = -Infinity;
  const burn = d.weapon.rune === 'smolder';
  const bps = burn ? burnPerStack(d) : 0;
  let burnDmg = 0;
  // ไฟเต็ม 2 ชั้นตั้งแต่ t0 และทุกนัดรีเฟรช → ไฟลุกถึง min(3, นัดสุดท้าย+2)
  for (const h of hits(d, s)) {
    if (h.t >= BURST_WINDOW) break;
    weapon += h.dmg;
    last = h.t;
  }
  if (burn) {
    // ช่วงที่ไฟลุก: [0, min(3, max(2, last+2))) ด้วย 2 ชั้นเสมอ (interval ≤ 2 วิ ภายในแม็กแรก)
    const end = Math.min(BURST_WINDOW, Math.max(RUNES.smolder.duration, last + RUNES.smolder.duration));
    burnDmg = 2 * bps * end;
  }
  const skills = skillBurst(d);
  const damage = weapon + skills + burnDmg;
  return { damage, pct: damage / hp, weapon, skills, burn: burnDmg };
}
