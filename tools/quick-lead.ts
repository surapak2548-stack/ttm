// ทดลองค่าตะกั่ว: npx vite-node tools/quick-lead.ts 1.06
import { MATERIALS, ALL_BASES, ALL_CORE_RUNES, deriveWeapon } from '../src/data/combat';
import { cornerShooters, cornerTargets } from '../src/sim/builds';
import { envelope, boundsFor } from '../src/sim/envelope';
import { standardCombatant } from '../src/sim/stats';

(MATERIALS.lead as { damage: number }).damage = Number(process.argv[2] ?? 1.1);
if (process.argv[3]) (MATERIALS.lead as { interval: number }).interval = Number(process.argv[3]);
const L = 10;
let badE = 0, badR = 0, minE = Infinity, maxE = 0, stdMin = Infinity, stdMax = 0, bw = 0;
for (const base of ALL_BASES)
  for (const rune of ALL_CORE_RUNES) {
    const w = deriveWeapon(base, 'lead', rune);
    for (const d of [-2, -1, 0, 1, 2]) {
      const B = boundsFor(d);
      for (const s of cornerShooters(L)) for (const t of cornerTargets(L + d)) {
        const e = envelope({ shooter: s.c, target: t.c, weapon: w, shooterLow: false }, false);
        if (e.tExpFast < B.tMin || e.tExpSlow > B.tMax) badE++;
        if (e.burstWorst > B.burstWorst || e.burstExp > B.burstExp) badR++;
        minE = Math.min(minE, e.tExpFast); maxE = Math.max(maxE, e.tExpSlow); bw = Math.max(bw, e.burstWorst);
      }
    }
    const a = standardCombatant(L, w.power);
    const e = envelope({ shooter: a, target: standardCombatant(L, 'Pp'), weapon: w, shooterLow: false }, false);
    stdMin = Math.min(stdMin, e.tExpFast); stdMax = Math.max(stdMax, e.tExpSlow);
  }
console.log(`lead dmg ${MATERIALS.lead.damage} int ${MATERIALS.lead.interval}: Texp violations ${badE} burst violations ${badR} · Texp ${minE.toFixed(2)}–${maxE.toFixed(2)} · std ${stdMin.toFixed(2)}–${stdMax.toFixed(2)} · burstW ${(bw * 100).toFixed(1)}%`);
