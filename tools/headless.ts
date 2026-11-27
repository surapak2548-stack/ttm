// รายงาน headless: npx vite-node tools/headless.ts [จำนวนแมตช์ต่อคู่=200]
import { runMatch, standardLoadout, summarize } from '../src/sim/headless';
import type { WeaponBase } from '../src/data/combat';

const N = Number(process.argv[2] ?? 200);
const L = 10;
const t0 = Date.now();
const fmt = (x: number) => x.toFixed(1);

console.log(`== ความยาก: s0.7 vs s0.3 (เป้า 65–80%) ==`);
for (const w of ['pistol', 'staff', 'shotgun'] as WeaponBase[]) {
  const rs = Array.from({ length: N }, (_, i) => runMatch(1000 + i, standardLoadout(L, w), standardLoadout(L, w), 0.7, 0.3));
  const s = summarize(rs);
  console.log(`${w.padEnd(8)} s0.7 ชนะ ${(s.win0 * 100).toFixed(0)}% · เสมอ ${(s.draws * 100).toFixed(0)}% · มัธยฐาน ${fmt(s.median)} วิ p90 ${fmt(s.p90)} · ชนเพดานเวลา ${s.capped}`);
}

console.log(`\n== T_ปฏิบัติ (s0.5 กระจก: อาวุธเดียวกันสองฝั่ง) ==`);
const tp: Record<string, number> = {};
for (const w of ['pistol', 'staff', 'shotgun'] as WeaponBase[]) {
  const rs = Array.from({ length: N }, (_, i) => runMatch(5000 + i, standardLoadout(L, w), standardLoadout(L, w), 0.5, 0.5));
  const s = summarize(rs);
  tp[w] = s.median;
  console.log(`${w.padEnd(8)} มัธยฐาน ${fmt(s.median)} วิ · p90 ${fmt(s.p90)} · อัตราโดนต่อการลั่นไก ${(((s.acc0 + s.acc1) / 2) * 100).toFixed(0)}% · ชนเพดานเวลา ${s.capped}`);
}
const mean = (tp.pistol! + tp.staff! + tp.shotgun!) / 3;
console.log(`ต่างจากค่าเฉลี่ย: ${Object.entries(tp).map(([k, v]) => `${k} ${(((v - mean) / mean) * 100).toFixed(0)}%`).join(' · ')} (เป้า ±15%)`);

console.log(`\n== ข้ามอาวุธ s0.5 (อัตราชนะของฝั่งซ้าย) ==`);
const W: WeaponBase[] = ['pistol', 'staff', 'shotgun'];
for (const a of W) for (const b of W) if (a < b) {
  const rs = Array.from({ length: N }, (_, i) => runMatch(9000 + i, standardLoadout(L, a), standardLoadout(L, b), 0.5, 0.5));
  const s = summarize(rs);
  console.log(`${a} vs ${b}: ${(s.win0 * 100).toFixed(0)}% / ${(s.win1 * 100).toFixed(0)}% · มัธยฐาน ${fmt(s.median)} วิ`);
}
console.log(`\n(${((Date.now() - t0) / 1000).toFixed(1)} วิ)`);
