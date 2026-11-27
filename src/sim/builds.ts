// สร้างบิลด์ที่ถูกกติกา (สุ่ม + มุมสุดขั้ว) สำหรับ property test, บอตแม่แบบ และ UI เทียบของ

import type { Rng } from './rng';
import {
  ALL_AFFIXES, ALL_SLOTS, AFFIX_MIN, RARITY, ROLL_MAX, ROLL_MIN, SLOT_UNLOCK, applyCaps, combine,
  type AffixType, type Attributes, type Combatant, type Item, type Rarity, type Slot,
} from './stats';

export type GearRaw = Record<AffixType, number>;
export const zeroGear = (): GearRaw => ({
  Pp: 0, Pm: 0, Cr: 0, Ac: 0, Vit: 0, Ar: 0, Ev: 0, MP: 0, manaRegen: 0, staminaRegen: 0, moveSpeed: 0,
});

export function fromGear(level: number, attr: Attributes, gear: Partial<GearRaw>): Combatant {
  return combine(attr, applyCaps({ ...zeroGear(), ...gear }, level), level);
}

const RARITIES: Rarity[] = ['scrap', 'fine', 'waxed', 'cursed'];

/** สุ่มไอเทมหนึ่งชิ้นตามกติกา: จำนวน affix ตาม rarity, ไม่ซ้ำชนิด, แต่ละตัว ≥ 0.2, งบ = ฐาน × roll */
export function randomItem(rng: Rng, slot: Slot, iL: number, rarity?: Rarity): Item {
  const r = rarity ?? RARITIES[rng.int(RARITIES.length)]!;
  const spec = RARITY[r];
  const budget = spec.budget * rng.range(ROLL_MIN, ROLL_MAX);
  const pool = [...ALL_AFFIXES];
  const types: AffixType[] = [];
  for (let i = 0; i < spec.affixes; i++) types.push(pool.splice(rng.int(pool.length), 1)[0]!);
  // แบ่งงบ: ขั้นต่ำ 0.2 ทุกตัว ส่วนที่เหลือแบ่งตามน้ำหนักสุ่ม (ยกกำลังเพื่อให้มีกรณีสุดขั้ว)
  const free = budget - AFFIX_MIN * types.length;
  const w = types.map(() => Math.pow(rng.next(), 3));
  const ws = w.reduce((a, b) => a + b, 0) || 1;
  return { slot, rarity: r, iL, affixes: types.map((type, i) => ({ type, units: AFFIX_MIN + (free * w[i]!) / ws })) };
}

export function randomGearSet(rng: Rng, level: number): Item[] {
  return ALL_SLOTS.filter((s) => SLOT_UNLOCK[s] <= level).map((s) => randomItem(rng, s, level));
}

export function randomAttributes(rng: Rng): Attributes {
  // บางครั้งสุ่มมุม (ทุ่มแกนเดียว) บางครั้งสุ่มกระจาย
  const mode = rng.int(4);
  if (mode === 0) {
    const k = rng.int(3);
    return { str: k === 0 ? 15 : 0, dex: k === 1 ? 15 : 0, int: k === 2 ? 15 : 0 };
  }
  const a = rng.next(), b = rng.next(), c = rng.next();
  const s = a + b + c || 1;
  return { str: (a / s) * 15, dex: (b / s) * 15, int: (c / s) * 15 };
}

/** มุมสุดขั้วแบบกำหนด: แกนหลักทุ่มหนึ่งแกน × ของทุ่ม Off 12 ไปที่ affix เดียว/สอง × Def ทุ่มสุด/ศูนย์ */
export function cornerCombatants(level: number): { name: string; c: Combatant }[] {
  const out: { name: string; c: Combatant }[] = [];
  const attrs: [string, Attributes][] = [
    ['STR', { str: 15, dex: 0, int: 0 }],
    ['DEX', { str: 0, dex: 15, int: 0 }],
    ['INT', { str: 0, dex: 0, int: 15 }],
    ['BAL', { str: 5, dex: 5, int: 5 }],
  ];
  const offs: [string, Partial<GearRaw>][] = [
    ['off0', {}],
    ['Pp12', { Pp: 12 }], ['Pm12', { Pm: 12 }], ['Cr12', { Cr: 12 }], ['Ac12', { Ac: 12 }],
    ['Pp6Cr6', { Pp: 6, Cr: 6 }], ['Pm6Cr6', { Pm: 6, Cr: 6 }],
  ];
  const defs: [string, Partial<GearRaw>][] = [
    ['def0', {}], ['Vit12', { Vit: 12 }], ['Ar12', { Ar: 12 }], ['Ev12', { Ev: 12 }], ['Vit4Ar4Ev4', { Vit: 4, Ar: 4, Ev: 4 }],
  ];
  for (const [an, a] of attrs)
    for (const [on, o] of offs)
      for (const [dn, d] of defs) {
        // งบรวมของทั้งชุดสูงสุด 9 × 1.95 × 1.10 = 19.3 → Off + Def ต้องไม่เกิน
        const total = Object.values(o).reduce((x, y) => x + y, 0) + Object.values(d).reduce((x, y) => x + y, 0);
        if (total > MAX_GEAR_UNITS + 1e-9) {
          // ลด Def ให้พอดีงบ (คงมุมไว้มากที่สุด)
          const k = Math.max(0, MAX_GEAR_UNITS - Object.values(o).reduce((x, y) => x + y, 0)) / Object.values(d).reduce((x, y) => x + y, 0);
          const d2: Partial<GearRaw> = {};
          for (const [key, v] of Object.entries(d)) d2[key as AffixType] = (v as number) * k;
          out.push({ name: `${an}/${on}/${dn}*`, c: fromGear(level, a, { ...o, ...d2 }) });
        } else {
          out.push({ name: `${an}/${on}/${dn}`, c: fromGear(level, a, { ...o, ...d }) });
        }
      }
  return out;
}

const ATTR_CORNERS: [string, Attributes][] = [
  ['STR', { str: 15, dex: 0, int: 0 }],
  ['DEX', { str: 0, dex: 15, int: 0 }],
  ['INT', { str: 0, dex: 0, int: 15 }],
  ['BAL', { str: 5, dex: 5, int: 5 }],
  ['STR+DEX', { str: 7.5, dex: 7.5, int: 0 }],
];

/** มุมฝั่งยิง: ดาเมจที่ออกขึ้นกับ Pp/Pm/Cr/Ac ของผู้ยิงเท่านั้น จึงไม่ต้องไล่ Def ของผู้ยิง */
export function cornerShooters(level: number): { name: string; c: Combatant }[] {
  const offs: [string, Partial<GearRaw>][] = [
    ['off0', {}], ['Pp12', { Pp: 12 }], ['Pm12', { Pm: 12 }], ['Cr12', { Cr: 12 }], ['Ac12', { Ac: 12 }],
    ['Pp6Cr6', { Pp: 6, Cr: 6 }], ['Pm6Cr6', { Pm: 6, Cr: 6 }], ['Pp8Ac4', { Pp: 8, Ac: 4 }],
  ];
  const out: { name: string; c: Combatant }[] = [];
  for (const [an, a] of ATTR_CORNERS) for (const [on, o] of offs) out.push({ name: `${an}/${on}`, c: fromGear(level, a, o) });
  return out;
}

/** มุมฝั่งเป้า: ดาเมจที่รับขึ้นกับ Vit/Ar/Ev ของเป้าเท่านั้น */
export function cornerTargets(level: number): { name: string; c: Combatant }[] {
  const defs: [string, Partial<GearRaw>][] = [
    ['def0', {}], ['Vit12', { Vit: 12 }], ['Ar12', { Ar: 12 }], ['Ev12', { Ev: 12 }], ['Vit4Ar4Ev4', { Vit: 4, Ar: 4, Ev: 4 }],
    ['Vit6Ar6', { Vit: 6, Ar: 6 }], ['Ar6Ev6', { Ar: 6, Ev: 6 }],
  ];
  const out: { name: string; c: Combatant }[] = [];
  for (const [an, a] of ATTR_CORNERS) for (const [dn, d] of defs) out.push({ name: `${an}/${dn}`, c: fromGear(level, a, d) });
  return out;
}

export const MAX_GEAR_UNITS = 9 * RARITY.cursed.budget * ROLL_MAX;
