// อบสไปรต์ทั้งหมดตอน build (G89 ก.3)
//   public/sprites.bin      = ที่กำบังทุกแบบ (โหลดตอนเปิดเกม)
//   public/chars/<id>.bin   = ตัวละครละไฟล์ (โหลดเฉพาะตัวที่อยู่ในแมตช์)
// ใช้: npx vite-node tools/bake-sprites.ts
import { writeFileSync, mkdirSync } from 'node:fs';
import { bakeChar, bakeProps } from '../src/render/spriteSet';
import { encodeSprites, type SpriteEntry } from '../src/render/spriteBin';
import { ROSTER } from '../src/render/roster';

const cellsOf = (es: SpriteEntry[]) => es.reduce((s, e) => s + e.dirs.reduce((a, d) => a + d.reduce((b, f) => b + f.length, 0), 0), 0);
mkdirSync('public/chars', { recursive: true });
let t = Date.now();
const props = bakeProps();
const pbin = encodeSprites(props);
writeFileSync('public/sprites.bin', pbin);
console.log(`  sprites.bin ${(pbin.length / 1024).toFixed(1)} KB · ที่กำบัง ${props.length} แบบ · ${cellsOf(props)} ไมโครเซลล์ (${Date.now() - t} ms)`);
for (const d of ROSTER) {
  t = Date.now();
  const e = bakeChar(d);
  const bin = encodeSprites([e]);
  writeFileSync(`public/chars/${d.id}.bin`, bin);
  console.log(`  chars/${d.id}.bin ${(bin.length / 1024).toFixed(1)} KB · ${d.name} · ${cellsOf([e])} ไมโครเซลล์ (${Date.now() - t} ms)`);
}
