// อบสไปรต์ทั้งหมดตอน build → public/sprites.bin (G89 ก.3)
// ใช้: npx vite-node tools/bake-sprites.ts
import { writeFileSync, mkdirSync } from 'node:fs';
import { bakeAll } from '../src/render/spriteSet';
import { encodeSprites } from '../src/render/spriteBin';

const entries = bakeAll((s) => console.log(' ', s));
const bin = encodeSprites(entries);
mkdirSync('public', { recursive: true });
writeFileSync('public/sprites.bin', bin);
const cells = entries.reduce((s, e) => s + e.dirs.reduce((a, d) => a + d.reduce((b, f) => b + f.length, 0), 0), 0);
console.log(`sprites.bin ${(bin.length / 1024).toFixed(1)} KB · ${entries.length} รายการ · ${cells} ไมโครเซลล์`);
