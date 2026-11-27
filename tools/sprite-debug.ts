// ตรวจสไปรต์ตัวละคร: จำนวนไมโครเซลล์และขอบเขตต่อเฟรม + พิมพ์ภาพ ASCII ของเฟรมที่เลือก
// ใช้: npx vite-node tools/sprite-debug.ts [lanternBearer|gasmask] [dir] [frame]
import { CHAR_GRID, bakeCharacter, gasmask, lanternBearer } from '../src/render/bake';

const which = process.argv[2] ?? 'lanternBearer';
const dir = Number(process.argv[3] ?? 0), frame = Number(process.argv[4] ?? 0);
const dirs = bakeCharacter(which === 'gasmask' ? gasmask : lanternBearer);
dirs.forEach((d, di) => {
  const s = d.map((f) => (f.length ? `${f.length}[${Math.min(...f.map((c) => c.ix))}-${Math.max(...f.map((c) => c.ix))},${Math.min(...f.map((c) => c.iy))}-${Math.max(...f.map((c) => c.iy))}]` : '0'));
  console.log(`dir ${di}: ${s.join(' ')}`);
});
const f = dirs[dir]![frame]!;
const rows: string[] = [];
for (let iy = CHAR_GRID.rows - 1; iy >= 0; iy--) {
  let line = '';
  for (let ix = 0; ix < CHAR_GRID.cols; ix++) {
    const c = f.find((q) => q.ix === ix && q.iy === iy);
    line += c ? '0123456789ABCDEFGHIJKLMN'[c.mat] : '.';
  }
  rows.push(line);
}
console.log(rows.join('\n'));
