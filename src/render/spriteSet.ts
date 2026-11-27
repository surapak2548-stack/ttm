// รายการสไปรต์ทั้งหมดที่ต้องอบ (ใช้ร่วมกันระหว่าง tools/bake-sprites.ts และฝั่งเกม)
import { CHAR_GRID, bakeCharacter, gasmask, lanternBearer } from './bake';
import { bakeProp } from './props';
import { parseMap, type Obstacle } from '../scene/map';
import type { SpriteEntry } from './spriteBin';

export const propKey = (o: Obstacle, i: number) =>
  `prop:${o.kind}:${o.w}x${o.h}:${o.kind === 'stone' || o.kind === 'fence' || o.kind === 'tree' ? i : 0}`;

export function bakeAll(log: (s: string) => void = () => {}): SpriteEntry[] {
  const out: SpriteEntry[] = [];
  let t = Date.now();
  out.push({ name: 'char:lanternBearer', grid: CHAR_GRID, dirs: bakeCharacter(lanternBearer) });
  out.push({ name: 'char:gasmask', grid: CHAR_GRID, dirs: bakeCharacter(gasmask) });
  log(`ตัวละคร 2 × 8 ทิศ × 28 เฟรม (${Date.now() - t} ms)`);
  t = Date.now();
  const seen = new Set<string>();
  parseMap().obstacles.forEach((o, i) => {
    const key = propKey(o, i);
    if (seen.has(key)) return;
    seen.add(key);
    const { grid, cells } = bakeProp(o.kind, o.w, o.h, i);
    out.push({ name: key, grid, dirs: [[cells]] });
  });
  log(`ที่กำบัง ${seen.size} แบบ (${Date.now() - t} ms)`);
  return out;
}
