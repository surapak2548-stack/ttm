// ช่วง T คาดหวังของมาตรฐาน-vs-มาตรฐาน ทุก 75 ชุด
import { allCombos } from '../src/data/combat';
import { timeToKill, burst } from '../src/sim/balance';
import { standardCombatant } from '../src/sim/stats';
let lo = Infinity, hi = 0, rec = Infinity, bE = 0, a = '', b = '';
for (const w of allCombos()) for (const low of w.rune === 'rustbite' ? [false, true] : [false]) {
  const d = { shooter: standardCombatant(10, w.power), target: standardCombatant(10, 'Pp'), weapon: w, shooterLow: low };
  const f = timeToKill(d, { mode: 'expected', burn: true }).T, s = timeToKill(d, { mode: 'expected', burn: false }).T;
  if (low) rec = Math.min(rec, f); else if (f < lo) { lo = f; a = `${w.base}/${w.material}/${w.rune}`; }
  if (s > hi) { hi = s; b = `${w.base}/${w.material}/${w.rune}`; }
  bE = Math.max(bE, burst(d, { mode: 'expected', burn: true }).pct);
}
console.log(`std T ${lo.toFixed(2)} (${a}) – ${hi.toFixed(2)} (${b}) recovery ${rec.toFixed(2)} burstE ${(bE*100).toFixed(1)}%`);
