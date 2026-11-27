// ตารางปลดล็อก Lv1–15 (รวม G89 ช.5 + G91 + G94 ช่องอุปกรณ์) — แก้ข้อขัดแย้งตาม decisions.md D7
// v1: ของแต่งตัวเป็น "แบบสี/รูปทรง" ของช่องที่มีอยู่ (ไม่มีตู้แต่งตัว) · แสงตะเกียงติดตัวเสมอ แยกจากช่องมือรอง

export type Unlock =
  | { kind: 'weapon'; id: 'pistol' | 'staff' | 'shotgun' }
  | { kind: 'skill'; id: 'fireball' | 'shockwave' | 'raiseStone' | 'lureLantern' }
  | { kind: 'skillSlot'; n: number }
  | { kind: 'item'; id: 'potion' | 'smoke' }
  | { kind: 'material'; id: 'raw' | 'lead' | 'chrome' | 'bone' | 'ash' }
  | { kind: 'runeSlot'; id: 'core' | 'surface' }
  | { kind: 'rune'; id: 'smolder' | 'echo' | 'veil' | 'barbwire' | 'neon' | 'rustbite' }
  | { kind: 'gearSlot'; id: 'weapon' | 'body' | 'boots' | 'head' | 'gloves' | 'offhand' | 'belt' | 'amulet' | 'ring' }
  | { kind: 'look'; id: string; label: string };

export const UNLOCKS: Record<number, Unlock[]> = {
  1: [
    { kind: 'weapon', id: 'pistol' }, { kind: 'skill', id: 'fireball' }, { kind: 'skill', id: 'shockwave' },
    { kind: 'skillSlot', n: 2 }, { kind: 'item', id: 'potion' }, { kind: 'material', id: 'raw' },
    { kind: 'gearSlot', id: 'weapon' }, { kind: 'gearSlot', id: 'body' }, { kind: 'gearSlot', id: 'boots' },
  ],
  2: [{ kind: 'weapon', id: 'shotgun' }, { kind: 'gearSlot', id: 'head' }],
  3: [{ kind: 'runeSlot', id: 'core' }, { kind: 'rune', id: 'smolder' }, { kind: 'rune', id: 'echo' }, { kind: 'gearSlot', id: 'gloves' }],
  4: [{ kind: 'weapon', id: 'staff' }, { kind: 'gearSlot', id: 'offhand' }],
  5: [{ kind: 'material', id: 'lead' }, { kind: 'skill', id: 'raiseStone' }, { kind: 'skillSlot', n: 3 }, { kind: 'gearSlot', id: 'belt' }],
  6: [{ kind: 'item', id: 'smoke' }, { kind: 'rune', id: 'veil' }, { kind: 'gearSlot', id: 'amulet' }, { kind: 'look', id: 'hood2', label: 'ฮู้ดแบบที่ 2' }],
  7: [{ kind: 'material', id: 'chrome' }, { kind: 'runeSlot', id: 'surface' }, { kind: 'rune', id: 'barbwire' }],
  8: [{ kind: 'gearSlot', id: 'ring' }, { kind: 'look', id: 'coat2', label: 'เสื้อคลุมแบบที่ 2' }],
  9: [{ kind: 'material', id: 'bone' }, { kind: 'skill', id: 'lureLantern' }, { kind: 'skillSlot', n: 4 }],
  10: [{ kind: 'rune', id: 'neon' }, { kind: 'look', id: 'lampColor2', label: 'สีแสงตะเกียง 2 แบบ' }],
  11: [{ kind: 'material', id: 'ash' }, { kind: 'look', id: 'boots2', label: 'รองเท้าแบบที่ 2' }],
  12: [{ kind: 'rune', id: 'rustbite' }, { kind: 'look', id: 'rollTrail2', label: 'เส้นกลิ้งสีใหม่' }],
  13: [{ kind: 'look', id: 'hood3', label: 'ฮู้ดแบบที่ 3' }, { kind: 'look', id: 'coat3', label: 'เสื้อคลุมแบบที่ 3' }],
  14: [{ kind: 'look', id: 'lampColor3', label: 'สีแสงตะเกียงแบบที่ 3' }, { kind: 'look', id: 'badge2', label: 'ตราบนป้ายชื่อ' }],
  15: [{ kind: 'look', id: 'title', label: 'ฉายาบนป้ายชื่อ' }],
};

export function unlockedAt(level: number): Unlock[] {
  const out: Unlock[] = [];
  for (let l = 1; l <= level; l++) out.push(...(UNLOCKS[l] ?? []));
  return out;
}
