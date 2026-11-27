// ข้อมูลอาวุธ วัสดุ รูน และสกิล — ค่าตาม G91 แก้ด้วย G93/G94/G96 (ดู docs/decisions.md)
// ทุกค่าเป็นข้อมูลล้วน sim/UI/บอต/headless ใช้ร่วมกันผ่าน deriveWeapon()

export type WeaponBase = 'pistol' | 'staff' | 'shotgun';
export type Material = 'raw' | 'lead' | 'chrome' | 'bone' | 'ash';
export type CoreRune = 'none' | 'smolder' | 'echo' | 'veil' | 'rustbite';
export type SurfaceRune = 'none' | 'barbwire' | 'neon';

export interface WeaponSpec {
  /** ดาเมจต่อการลั่นไก (ลูกซอง = รวมทุกเม็ดที่ระยะ ≤4 เซลล์) */
  damage: number;
  interval: number;
  mag: number;
  reload: number;
  /** อาวุธใช้พลังกายภาพหรือเวท */
  power: 'Pp' | 'Pm';
  bulletSpeed: number;
  range: number;
  spreadDeg: number;
}

export const WEAPONS: Record<WeaponBase, WeaponSpec> = {
  pistol: { damage: 6, interval: 1 / 3, mag: 10, reload: 1.2, power: 'Pp', bulletSpeed: 30, range: 18, spreadDeg: 1.5 },
  staff: { damage: 14, interval: 0.8, mag: 6, reload: 1.8, power: 'Pm', bulletSpeed: 20, range: 16, spreadDeg: 0 },
  shotgun: { damage: 27, interval: 1.6, mag: 4, reload: 1.8, power: 'Pp', bulletSpeed: 26, range: 11, spreadDeg: 18 },
};

export interface MaterialSpec {
  damage: number;
  interval: number;
  reload: number;
  /** ตัวคูณแม็ก (ปัดครึ่งขึ้น ขั้นต่ำ 3) */
  mag: number;
  bulletSpeed: number;
  range: number;
  spread: number;
}

const M = (p: Partial<MaterialSpec>): MaterialSpec => ({
  damage: 1, interval: 1, reload: 1, mag: 1, bulletSpeed: 1, range: 1, spread: 1, ...p,
});

export const MATERIALS: Record<Material, MaterialSpec> = {
  raw: M({}),
  // G93 ข้อ 1 เคยให้ interval ×1.15 · property test (decisions.md D3) พบลูกซองตะกั่ว+ม่าน/สะท้อน
  // ฆ่าเป้า INT ล้วนที่ d=−2 ใน 4 ชุด = 5.52 วิ < 6.5 → ดาเมจ ×1.06, interval ×1.10 (DPS 0.964)
  lead: M({ damage: 1.06, interval: 1.1, bulletSpeed: 0.9 }),
  chrome: M({ damage: 0.95, bulletSpeed: 1.2 }),
  bone: M({ range: 1.25, spread: 0.75, interval: 1.05 }),
  ash: M({ reload: 0.7, mag: 0.75 }),
};

export const RUNES = {
  smolder: { directMul: 0.95, burnPerStackPerSec: 0.5, maxStacks: 2, duration: 2 },
  // G96: ×1.30 → ×1.20 · G94: รีเซ็ตเมื่อไม่โดน 3.5 วิ · decisions.md: นาฬิกาหยุดระหว่างรีโหลด
  echo: { every: 4, mul: 1.2, interval: 1.1, resetAfter: 3.5 },
  veil: { mul: 1.2, window: 1.2, rollStamina: 35 },
  rustbite: { threshold: 0.4, reloadHigh: 1.15, reloadLow: 0.75 },
} as const;

export const SKILLS = {
  fireball: { mana: 20, cooldown: 4, damage: 11, burnPerSec: 2, burnDuration: 2, windup: 0.3 },
  shockwave: { mana: 30, cooldown: 6, damage: 6, windup: 0.5 },
  raiseStone: { mana: 25, cooldown: 10, damage: 0, windup: 0.3 },
  lureLantern: { mana: 30, cooldown: 12, damage: 0, windup: 0.3 },
} as const;

export const BASE_HP = 150;
export const CRIT_MUL = 1.5;
export const GRAZE_MUL = 0.5;
/** ค่าคาดหวังคริ×เฉียดของมาตรฐาน (1+0.5·0.12)(1−0.5·0.06) = 1.06 × 0.97 */
export const STD_NORMALISER = 1.06 * 0.97;

export interface DerivedWeapon {
  base: WeaponBase;
  material: Material;
  rune: CoreRune;
  damage: number;
  interval: number;
  mag: number;
  reload: number;
  power: 'Pp' | 'Pm';
}

function roundHalfUp(x: number): number {
  return Math.floor(x + 0.5);
}

export function deriveWeapon(base: WeaponBase, material: Material, rune: CoreRune): DerivedWeapon {
  const w = WEAPONS[base];
  const m = MATERIALS[material];
  let damage = w.damage * m.damage;
  let interval = w.interval * m.interval;
  let mag = m.mag === 1 ? w.mag : Math.max(3, roundHalfUp(w.mag * m.mag));
  const reload = w.reload * m.reload;
  if (rune === 'smolder') damage *= RUNES.smolder.directMul;
  if (rune === 'echo') interval *= RUNES.echo.interval;
  return { base, material, rune, damage, interval, mag, reload, power: w.power };
}

export const ALL_BASES: WeaponBase[] = ['pistol', 'staff', 'shotgun'];
export const ALL_MATERIALS: Material[] = ['raw', 'lead', 'chrome', 'bone', 'ash'];
export const ALL_CORE_RUNES: CoreRune[] = ['none', 'smolder', 'echo', 'veil', 'rustbite'];

/** 3 × 5 × 5 = 75 ชุด */
export function allCombos(): DerivedWeapon[] {
  const out: DerivedWeapon[] = [];
  for (const b of ALL_BASES) for (const m of ALL_MATERIALS) for (const r of ALL_CORE_RUNES) out.push(deriveWeapon(b, m, r));
  return out;
}
