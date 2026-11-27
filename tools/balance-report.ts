// รายงานกรอบ T/burst ของมุมสุดขั้ว (ผู้ยิง × เป้า) × 75 ชุดอาวุธ × d ∈ {−2..2} × สถานะสนิมกัด
// ใช้: npx vite-node tools/balance-report.ts [--fine]

import { allCombos } from '../src/data/combat';
import { cornerShooters, cornerTargets } from '../src/sim/builds';
import { envelope, boundsFor, BOUNDS } from '../src/sim/envelope';
import { standardCombatant } from '../src/sim/stats';

const L = 10;
const combos = allCombos();
const fine = process.argv.includes('--fine');

type Rec = { v: number; what: string };
const mk = () => ({
  tMin: { v: Infinity, what: '' } as Rec, tMax: { v: -Infinity, what: '' } as Rec,
  tExpMin: { v: Infinity, what: '' } as Rec, tExpMax: { v: -Infinity, what: '' } as Rec,
  bE: { v: 0, what: '' } as Rec, bW: { v: 0, what: '' } as Rec,
});
const worst = { d0: mk(), d2: mk() };
const bad: string[] = [];
const badExp: string[] = [];
const t0 = Date.now();
for (const d of [-2, -1, 0, 1, 2]) {
  const shooters = cornerShooters(L);
  const targets = cornerTargets(L + d);
  const key = d === 0 ? 'd0' : 'd2';
  const b = boundsFor(d);
  for (const w of combos)
    for (const s of shooters)
      for (const t of targets)
        for (const low of [false, true]) {
          if (low && w.rune !== 'rustbite') continue;
          const e = envelope({ shooter: s.c, target: t.c, weapon: w, shooterLow: low }, fine);
          const what = `${w.base}/${w.material}/${w.rune}${low ? '(low)' : ''} d=${d} ${s.name} → ${t.name}`;
          const W = worst[key];
          const tmin = Math.min(e.tExpFast, e.tRealMin);
          const tmax = Math.max(e.tExpSlow, e.tRealMax);
          if (e.tExpFast < W.tExpMin.v) W.tExpMin = { v: e.tExpFast, what };
          if (e.tExpSlow > W.tExpMax.v) W.tExpMax = { v: e.tExpSlow, what };
          if (tmin < W.tMin.v) W.tMin = { v: tmin, what };
          if (tmax > W.tMax.v) W.tMax = { v: tmax, what };
          if (e.burstExp > W.bE.v) W.bE = { v: e.burstExp, what };
          if (e.burstWorst > W.bW.v) W.bW = { v: e.burstWorst, what };
          if (e.tExpFast < b.tMin || e.tExpSlow > b.tMax)
            badExp.push(`${what}  Texp ${e.tExpFast.toFixed(2)}–${e.tExpSlow.toFixed(2)}`);
          if (tmin < b.tMin || tmax > b.tMax || e.burstExp > b.burstExp || e.burstWorst > b.burstWorst)
            bad.push(`${what}  T ${tmin.toFixed(2)}–${tmax.toFixed(2)}  burst ${(e.burstExp * 100).toFixed(1)}/${(e.burstWorst * 100).toFixed(1)}%`);
        }
}
console.log('violations', bad.length, `(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
for (const x of bad.slice(0, 25)) console.log('  ✗', x);
console.log('expected-value violations', badExp.length);
for (const x of badExp.slice(0, 40)) console.log('  ✗E', x);
for (const k of ['d0', 'd2'] as const) {
  const W = worst[k];
  console.log(`== ${k} ==`);
  console.log(` Texp min ${W.tExpMin.v.toFixed(3)}  ${W.tExpMin.what}`);
  console.log(` Texp max ${W.tExpMax.v.toFixed(3)}  ${W.tExpMax.what}`);
  console.log(` T min  ${W.tMin.v.toFixed(3)}  ${W.tMin.what}`);
  console.log(` T max  ${W.tMax.v.toFixed(3)}  ${W.tMax.what}`);
  console.log(` burstE ${(W.bE.v * 100).toFixed(1)}%  ${W.bE.what}`);
  console.log(` burstW ${(W.bW.v * 100).toFixed(1)}%  ${W.bW.what}`);
}
let sMin = Infinity, sMax = -Infinity, sRec = Infinity, sbE = 0, sbW = 0;
for (const w of combos) {
  const a = standardCombatant(L, w.power), t = standardCombatant(L, 'Pp');
  for (const low of [false, true]) {
    if (low && w.rune !== 'rustbite') continue;
    const e = envelope({ shooter: a, target: t, weapon: w, shooterLow: low }, true);
    const tmin = Math.min(e.tExpFast, e.tRealMin);
    if (low) sRec = Math.min(sRec, tmin); else sMin = Math.min(sMin, tmin);
    sMax = Math.max(sMax, e.tExpSlow, e.tRealMax);
    sbE = Math.max(sbE, e.burstExp); sbW = Math.max(sbW, e.burstWorst);
  }
}
console.log(`== std-std == Tmin ${sMin.toFixed(3)} Tmax ${sMax.toFixed(3)} recovery ${sRec.toFixed(3)} burstE ${(sbE * 100).toFixed(1)}% burstW ${(sbW * 100).toFixed(1)}%`, JSON.stringify(BOUNDS.stdStd));
