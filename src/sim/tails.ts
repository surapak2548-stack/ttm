// หางของการแจกแจงจริง: มุมสุดขั้ว × 75 ชุด × seed สุ่มหลายร้อย (RNG ของเกมจริง ไม่ใช่นโยบายเลวร้ายสุด)
import { allCombos, type DerivedWeapon } from '../data/combat';
import { burst, timeToKill, type Duel } from './balance';
import { cornerShooters, cornerTargets } from './builds';
import { boundsFor, realizedTOk } from './envelope';
import { makeRng } from './rng';
import { matchRollState, rngThresholds } from './rolls';
import { standardCombatant } from './stats';

export interface TailResult { tMin: number; tMax: number; burstMax: number; violations: string[]; samples: number }

function sample(d: Duel, seeds: number, seed0: number, acc: TailResult, bounds: { tMin: number; tMax: number; burstWorst: number }, what: string) {
  for (let s = 0; s < seeds; s++) {
    const rng = makeRng(seed0 + s * 7919);
    const st = matchRollState(rng);
    const T = timeToKill(d, { mode: 'realized', ...st, threshold: rngThresholds(rng) }).T;
    const b = burst(d, { mode: 'realized', ...st, threshold: rngThresholds(rng) }).pct;
    acc.samples++;
    if (T < acc.tMin) acc.tMin = T;
    if (T > acc.tMax) acc.tMax = T;
    if (b > acc.burstMax) acc.burstMax = b;
    if (!realizedTOk(T, bounds, d.weapon.interval) || b > bounds.burstWorst)
      acc.violations.push(`${what} seed#${s} T=${T.toFixed(2)} burst=${(b * 100).toFixed(1)}%`);
  }
}

const name = (w: DerivedWeapon) => `${w.base}/${w.material}/${w.rune}`;

export function runTails(seeds = 100, L = 10): Record<'fast' | 'slow' | 'std', TailResult> {
  const mk = (): TailResult => ({ tMin: Infinity, tMax: -Infinity, burstMax: 0, violations: [], samples: 0 });
  const out = { fast: mk(), slow: mk(), std: mk() };
  const combos = allCombos();
  // เร็วสุด: ผู้ยิงทุกมุม สูงกว่า 2 เลเวล → เป้าเปราะ (ไม่มี Def)
  const fragile = cornerTargets(L - 2).filter((t) => t.name.endsWith('/def0'));
  for (const w of combos) for (const s of cornerShooters(L)) for (const t of fragile) for (const low of w.rune === 'rustbite' ? [false, true] : [false])
    sample({ shooter: s.c, target: t.c, weapon: w, shooterLow: low }, seeds, 1, out.fast, boundsFor(-2), `${name(w)} ${s.name}→${t.name}`);
  // ช้าสุด: ผู้ยิงไม่มี Off ต่ำกว่า 2 เลเวล → เป้าทุกมุม
  const weak = cornerShooters(L).filter((s) => s.name.endsWith('/off0'));
  for (const w of combos) for (const s of weak) for (const t of cornerTargets(L + 2))
    sample({ shooter: s.c, target: t.c, weapon: w, shooterLow: false }, seeds, 2, out.slow, boundsFor(2), `${name(w)} ${s.name}→${t.name}`);
  // มาตรฐาน-vs-มาตรฐาน
  const sb = { tMin: 9, tMax: 12, burstWorst: 0.7 };
  for (const w of combos) for (const low of w.rune === 'rustbite' ? [false, true] : [false])
    sample({ shooter: standardCombatant(L, w.power), target: standardCombatant(L, 'Pp'), weapon: w, shooterLow: low }, seeds * 10, 3, out.std,
      low ? { ...sb, tMin: 8 } : sb, `${name(w)}${low ? '(low)' : ''} std→std`);
  return out;
}
