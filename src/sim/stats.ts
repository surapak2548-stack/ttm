// deriveStats — สเตตัส RPG → ratings ที่ sim ใช้ (G94 ข้อ 2–3 แก้ด้วย G96/G97/G98)
// หน่วย: "หน่วยพลัง (PU)" ไม่ขึ้นกับเลเวล พลังตามเลเวลมาจาก q(L) เท่านั้น

import { BASE_HP } from '../data/combat';

export const MAX_PLAYER_LEVEL = 15;
export const LADDER_TIERS = 17;

/** พลังตามเลเวล q(L) = 1.04^(L−1) */
export function q(level: number): number {
  return Math.pow(1.04, level - 1);
}

export type OffAffix = 'Pp' | 'Pm' | 'Cr' | 'Ac';
export type DefAffix = 'Vit' | 'Ar' | 'Ev';
export type UtilAffix = 'MP' | 'manaRegen' | 'staminaRegen' | 'moveSpeed';
export type AffixType = OffAffix | DefAffix | UtilAffix;

export const OFF_AFFIXES: OffAffix[] = ['Pp', 'Pm', 'Cr', 'Ac'];
export const DEF_AFFIXES: DefAffix[] = ['Vit', 'Ar', 'Ev'];
export const UTIL_AFFIXES: UtilAffix[] = ['MP', 'manaRegen', 'staminaRegen', 'moveSpeed'];
export const ALL_AFFIXES: AffixType[] = [...OFF_AFFIXES, ...DEF_AFFIXES, ...UTIL_AFFIXES];

export type Slot =
  | 'weapon' | 'body' | 'boots' | 'head' | 'gloves' | 'offhand' | 'belt' | 'amulet' | 'ring';

/** ช่องเปิดตามเลเวล (G94 ข้อ 4.1) */
export const SLOT_UNLOCK: Record<Slot, number> = {
  weapon: 1, body: 1, boots: 1, head: 2, gloves: 3, offhand: 4, belt: 5, amulet: 6, ring: 8,
};
export const ALL_SLOTS = Object.keys(SLOT_UNLOCK) as Slot[];

export function openSlots(level: number): number {
  return ALL_SLOTS.filter((s) => SLOT_UNLOCK[s] <= level).length;
}

/** สัดส่วนช่องที่เปิด ใช้กับงบของมาตรฐาน เพดานสาย และค่าอ้างอิง */
export function slotFraction(level: number): number {
  return openSlots(level) / ALL_SLOTS.length;
}

export const LINE_CAP = 12;

export type Rarity = 'scrap' | 'fine' | 'waxed' | 'cursed';
export const RARITY: Record<Rarity, { affixes: number; budget: number }> = {
  scrap: { affixes: 2, budget: 1.3 },
  fine: { affixes: 3, budget: 1.55 },
  waxed: { affixes: 4, budget: 1.8 },
  cursed: { affixes: 4, budget: 1.95 },
};
export const ROLL_MIN = 0.9;
export const ROLL_MAX = 1.1;
export const AFFIX_MIN = 0.2;

export interface Affix { type: AffixType; units: number }
export interface Item { slot: Slot; rarity: Rarity; iL: number; affixes: Affix[] }

/** แต้มหลักเป็นสัดส่วน: str+dex+int = 15 หน่วยพลังเสมอ (แต้มดิบที่เพิ่มต่อเลเวลแค่เปลี่ยนทิศบิลด์) */
export interface Attributes { str: number; dex: number; int: number }
export const ATTR_TOTAL = 15;

export function attributesFromRaw(rawStr: number, rawDex: number, rawInt: number): Attributes {
  const sum = rawStr + rawDex + rawInt;
  if (sum <= 0) return { str: 5, dex: 5, int: 5 };
  return { str: (rawStr / sum) * ATTR_TOTAL, dex: (rawDex / sum) * ATTR_TOTAL, int: (rawInt / sum) * ATTR_TOTAL };
}

/** แต้มดิบที่แสดงบนจอ: ดิบ 5/5/5 + 3 ต่อเลเวล */
export function rawPointsAt(level: number): number {
  return 15 + 3 * (level - 1);
}

export interface Ratings {
  Pp: number; Pm: number; Cr: number; Ac: number;
  Vit: number; Ar: number; Ev: number; Mn: number;
  util: Record<UtilAffix, number>;
  /** หน่วยที่ตัดทิ้งเพราะเพดานสาย (แสดงสีเทาใน UI) */
  offExcess: number;
  defExcess: number;
  offGear: number;
  defGear: number;
}

/** หน่วยจริงของไอเทม = หน่วย × 1.04^(iL − L) เพดาน ×1.0 */
export function itemLevelFactor(iL: number, level: number): number {
  return Math.min(1, Math.pow(1.04, iL - level));
}

/** รวม affix ของชุดอุปกรณ์ (ข้ามช่องที่ยังไม่เปิด) แล้วบังคับเพดานสาย */
export function gearTotals(items: Item[], level: number): Ratings {
  const raw: Record<AffixType, number> = {
    Pp: 0, Pm: 0, Cr: 0, Ac: 0, Vit: 0, Ar: 0, Ev: 0, MP: 0, manaRegen: 0, staminaRegen: 0, moveSpeed: 0,
  };
  for (const it of items) {
    if (SLOT_UNLOCK[it.slot] > level) continue;
    const f = itemLevelFactor(it.iL, level);
    for (const a of it.affixes) raw[a.type] += a.units * f;
  }
  return applyCaps(raw, level);
}

export function applyCaps(raw: Record<AffixType, number>, level: number): Ratings {
  const cap = LINE_CAP * slotFraction(level);
  const offSum = raw.Pp + raw.Pm + raw.Cr + raw.Ac;
  const defSum = raw.Vit + raw.Ar + raw.Ev;
  const offK = offSum > cap ? cap / offSum : 1;
  const defK = defSum > cap ? cap / defSum : 1;
  return {
    Pp: raw.Pp * offK, Pm: raw.Pm * offK, Cr: raw.Cr * offK, Ac: raw.Ac * offK,
    Vit: raw.Vit * defK, Ar: raw.Ar * defK, Ev: raw.Ev * defK,
    Mn: raw.MP,
    util: { MP: raw.MP, manaRegen: raw.manaRegen, staminaRegen: raw.staminaRegen, moveSpeed: raw.moveSpeed },
    offExcess: Math.max(0, offSum - cap),
    defExcess: Math.max(0, defSum - cap),
    offGear: Math.min(offSum, cap),
    defGear: Math.min(defSum, cap),
  };
}

/** ค่าอ้างอิงมาตรฐาน: ส่วนจากแต้มหลัก 5/5/5 + ส่วนจากของ × สัดส่วนช่องที่เปิด */
export const STD_GEAR = { Pw: 4, Cr: 2, Ac: 2.5, Vit: 3, Ar: 4, Ev: 0 } as const;
export function refs(level: number) {
  const f = slotFraction(level);
  return {
    P: 2.5 + STD_GEAR.Pw * f,
    Cr: 2.5 + STD_GEAR.Cr * f,
    Ac: 0 + STD_GEAR.Ac * f,
    Vit: 2.5 + STD_GEAR.Vit * f,
    Ar: 0 + STD_GEAR.Ar * f,
    Ev: 2.5 + STD_GEAR.Ev * f,
    Mn: 2.5 + 0.5 * f,
  };
}

export interface Combatant {
  level: number;
  Pp: number; Pm: number; Cr: number; Ac: number;
  Vit: number; Ar: number; Ev: number; Mn: number;
}

export function combine(attr: Attributes, gear: Pick<Ratings, 'Pp' | 'Pm' | 'Cr' | 'Ac' | 'Vit' | 'Ar' | 'Ev' | 'Mn'>, level: number): Combatant {
  return {
    level,
    Pp: 0.5 * attr.str + gear.Pp,
    Vit: 0.5 * attr.str + gear.Vit,
    Cr: 0.5 * attr.dex + gear.Cr,
    Ev: 0.5 * attr.dex + gear.Ev,
    Pm: 0.5 * attr.int + gear.Pm,
    Mn: 0.5 * attr.int + gear.Mn,
    Ac: gear.Ac,
    Ar: gear.Ar,
  };
}

export function deriveStats(level: number, attr: Attributes, items: Item[]): Combatant {
  return combine(attr, gearTotals(items, level), level);
}

/** บอตมาตรฐานของอาวุธพลัง power (ตรงค่าอ้างอิงพอดี → ตัวคูณทุกตัว = 1) */
export function standardCombatant(level: number, power: 'Pp' | 'Pm'): Combatant {
  const f = slotFraction(level);
  const gear = {
    Pp: power === 'Pp' ? STD_GEAR.Pw * f : 0,
    Pm: power === 'Pm' ? STD_GEAR.Pw * f : 0,
    Cr: STD_GEAR.Cr * f, Ac: STD_GEAR.Ac * f, Vit: STD_GEAR.Vit * f, Ar: STD_GEAR.Ar * f, Ev: 0, Mn: 0.5 * f,
  };
  const c = combine({ str: 5, dex: 5, int: 5 }, gear, level);
  // บอตมาตรฐานถือไม้เท้าใช้ Pm เป็นพลังอาวุธ แต่ Pp เท่าเดิมไม่มีผล
  return c;
}

// ---------- ตัวคูณ ----------

export function hpMax(c: Combatant): number {
  return BASE_HP * q(c.level) * (1 + 0.008 * (c.Vit - refs(c.level).Vit));
}

export function damageMul(c: Combatant, power: 'Pp' | 'Pm'): number {
  return 1 + 0.008 * ((power === 'Pp' ? c.Pp : c.Pm) - refs(c.level).P);
}

export function critChance(c: Combatant): number {
  return clamp(0.12 + 0.016 * (c.Cr - refs(c.level).Cr), 0.05, 0.35);
}

/** โอกาสเฉียด γ ของผู้ยิง a ต่อเป้า t (ฐาน 6%) */
export function grazeChance(a: Combatant, t: Combatant): number {
  const ra = refs(a.level);
  const rt = refs(t.level);
  return clamp(0.06 + 0.016 * (t.Ev - rt.Ev) - 0.016 * (a.Ac - ra.Ac), 0, 0.3);
}

/** ตัวคูณดาเมจที่เป้ารับจากเกราะ (สัดส่วน) */
export function armorMul(t: Combatant): number {
  return 1 / (1 + 0.008 * (t.Ar - refs(t.level).Ar));
}

export function mpMax(c: Combatant): number {
  return 100 * (1 + 0.02 * (c.Mn - 3));
}

export function clamp(x: number, lo: number, hi: number): number {
  return x < lo ? lo : x > hi ? hi : x;
}
