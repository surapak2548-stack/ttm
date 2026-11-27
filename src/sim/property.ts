// Property test (G98 ข้อ 8): สุ่มบิลด์ที่ถูกกติกา × 75 ชุดอาวุธ/วัสดุ/รูน × d ∈ {−2..2}
// แต่ละตัวอย่างตรวจ (1) ค่าคาดหวังตามนิยาม — เข้มงวด (2) ลำดับคริ/r/เฉียดจริงจาก seed — ตาม D4

import { allCombos } from '../data/combat';
import { burst, timeToKill, type Duel } from './balance';
import { randomAttributes, randomGearSet } from './builds';
import { boundsFor, realizedTOk } from './envelope';
import { makeRng } from './rng';
import { matchRollState, rngThresholds } from './rolls';
import { LADDER_TIERS, MAX_PLAYER_LEVEL, deriveStats } from './stats';

export interface PropertyReport {
  n: number;
  violations: { what: string; value: number; kind: string }[];
  extremes: Record<'d0' | 'd2', { tExpMin: number; tExpMax: number; tRealMin: number; tRealMax: number; burstExp: number; burstReal: number }>;
}

export function runProperty(n: number, seed = 20261127): PropertyReport {
  const rng = makeRng(seed);
  const combos = allCombos();
  const mk = () => ({ tExpMin: Infinity, tExpMax: -Infinity, tRealMin: Infinity, tRealMax: -Infinity, burstExp: 0, burstReal: 0 });
  const ex = { d0: mk(), d2: mk() };
  const violations: PropertyReport['violations'] = [];
  for (let i = 0; i < n; i++) {
    const La = 1 + rng.int(MAX_PLAYER_LEVEL);
    const d = rng.int(5) - 2;
    const Lt = La + d;
    if (Lt < 1 || Lt > LADDER_TIERS) continue;
    const shooter = deriveStats(La, randomAttributes(rng), randomGearSet(rng, La));
    const target = deriveStats(Lt, randomAttributes(rng), randomGearSet(rng, Lt));
    const weapon = combos[rng.int(combos.length)]!;
    const duel: Duel = { shooter, target, weapon, shooterLow: weapon.rune === 'rustbite' && rng.next() < 0.5 };
    const st = matchRollState(rng);
    const T = timeToKill(duel, { mode: 'realized', ...st, threshold: rngThresholds(rng) }).T;
    const tFast = timeToKill(duel, { mode: 'expected', burn: true }).T;
    const tSlow = timeToKill(duel, { mode: 'expected', burn: false }).T;
    const b = burst(duel, { mode: 'realized', ...st, threshold: rngThresholds(rng) }).pct;
    const bE = burst(duel, { mode: 'expected', burn: true }).pct;
    const e = ex[d === 0 ? 'd0' : 'd2'];
    e.tExpMin = Math.min(e.tExpMin, tFast); e.tExpMax = Math.max(e.tExpMax, tSlow);
    e.tRealMin = Math.min(e.tRealMin, T); e.tRealMax = Math.max(e.tRealMax, T);
    e.burstExp = Math.max(e.burstExp, bE); e.burstReal = Math.max(e.burstReal, b);
    const B = boundsFor(d);
    const what = `L${La}→L${Lt} ${weapon.base}/${weapon.material}/${weapon.rune}${duel.shooterLow ? '(low)' : ''}`;
    if (tFast < B.tMin) violations.push({ what, value: tFast, kind: 'tExpMin' });
    if (tSlow > B.tMax) violations.push({ what, value: tSlow, kind: 'tExpMax' });
    if (!realizedTOk(T, B, weapon.interval)) violations.push({ what, value: T, kind: 'tReal' });
    if (bE > B.burstExp) violations.push({ what, value: bE, kind: 'burstExp' });
    if (b > B.burstWorst) violations.push({ what, value: b, kind: 'burstReal' });
  }
  return { n, violations, extremes: ex };
}
