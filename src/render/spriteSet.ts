// รายการสไปรต์ทั้งหมดที่ต้องอบ (ใช้ร่วมกันระหว่าง tools/bake-sprites.ts และฝั่งเกม)
import { CHAR_GRID, bakeCharacter } from './bake';
import type { CharDef } from './roster';
import { bakeProp } from './props';
import { parseMap, type Obstacle } from '../scene/map';
import type { SpriteEntry } from './spriteBin';

export const propKey = (o: Obstacle, i: number) =>
  `prop:${o.kind}:${o.w}x${o.h}:${o.kind === 'stone' || o.kind === 'fence' || o.kind === 'tree' ? i : 0}`;

/** สไปรต์ตัวละคร 1 ตัว (8 ทิศ × 28 เฟรม) → ไฟล์ chars/<id>.bin */
export function bakeChar(d: CharDef): SpriteEntry {
  return { name: charKey(d.id), grid: CHAR_GRID, dirs: bakeCharacter(d.model) };
}
export const charKey = (id: string) => `char:${id}`;

/** ที่กำบังทุกแบบในผังสนาม → sprites.bin */
export function bakeProps(): SpriteEntry[] {
  const out: SpriteEntry[] = [];
  const seen = new Set<string>();
  parseMap().obstacles.forEach((o, i) => {
    const key = propKey(o, i);
    if (seen.has(key)) return;
    seen.add(key);
    const { grid, cells } = bakeProp(o.kind, o.w, o.h, i);
    out.push({ name: key, grid, dirs: [[cells]] });
  });
  return out;
}
