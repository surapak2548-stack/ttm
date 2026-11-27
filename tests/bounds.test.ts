// G98 ข้อ 1–3: กรอบ T และเพดาน burst ไล่ทุกคู่ "ผู้ยิงมุมสุดขั้ว × เป้ามุมสุดขั้ว" × 75 ชุด × d ∈ {−2..2}
import { allCombos } from '../src/data/combat';
import { burst, timeToKill } from '../src/sim/balance';
import { cornerShooters, cornerTargets } from '../src/sim/builds';
import { BOUNDS, boundsFor } from '../src/sim/envelope';
import { ACC0_MAX, THRESHOLD_MIN, constThreshold } from '../src/sim/rolls';
import { runTails } from '../src/sim/tails';
import { standardCombatant } from '../src/sim/stats';

const L = 10;
const combos = allCombos();

describe('ค่าคาดหวัง (นิยาม T_ทฤษฎี) อยู่ในกรอบทุกมุม — เข้มงวด', () => {
  it.each([-2, -1, 0, 1, 2])('d = %i', (d) => {
    const B = boundsFor(d);
    const bad: string[] = [];
    for (const w of combos) for (const s of cornerShooters(L)) for (const t of cornerTargets(L + d))
      for (const low of w.rune === 'rustbite' ? [false, true] : [false]) {
        const duel = { shooter: s.c, target: t.c, weapon: w, shooterLow: low };
        const fast = timeToKill(duel, { mode: 'expected', burn: true }).T;
        const slow = timeToKill(duel, { mode: 'expected', burn: false }).T;
        const bE = burst(duel, { mode: 'expected', burn: true }).pct;
        if (fast < B.tMin || slow > B.tMax || bE > B.burstExp)
          bad.push(`${w.base}/${w.material}/${w.rune} ${s.name}→${t.name} T ${fast.toFixed(2)}–${slow.toFixed(2)} burst ${(bE * 100).toFixed(1)}%`);
      }
    expect(bad.slice(0, 5)).toEqual([]);
  });

  it('มาตรฐาน-vs-มาตรฐาน: T 9–12 วิ (ฟื้นตัว ≥ 8) · burst คาดหวัง ≤ 60%', () => {
    for (const w of combos) for (const low of w.rune === 'rustbite' ? [false, true] : [false]) {
      const duel = { shooter: standardCombatant(L, w.power), target: standardCombatant(L, 'Pp'), weapon: w, shooterLow: low };
      const fast = timeToKill(duel, { mode: 'expected', burn: true }).T;
      const slow = timeToKill(duel, { mode: 'expected', burn: false }).T;
      expect(fast).toBeGreaterThanOrEqual(low ? BOUNDS.stdStd.tMinRecovery : BOUNDS.stdStd.tMin);
      expect(slow).toBeLessThanOrEqual(BOUNDS.stdStd.tMax);
      expect(burst(duel, { mode: 'expected', burn: true }).pct).toBeLessThanOrEqual(BOUNDS.stdStd.burstExp);
    }
  });
});

describe('burst เลวร้ายสุด (acc0 = 0.5, เกณฑ์คริต่ำสุดทุกครั้ง, ไม่เฉียด, ทุกเฟส r) ใต้เพดาน', () => {
  const worstScenarios = Array.from({ length: 24 }, (_, i) => ({
    mode: 'realized' as const, acc0: ACC0_MAX, grazeAcc0: 0, rPhase: i / 24, threshold: constThreshold(THRESHOLD_MIN),
  }));
  it.each([-2, 0, 2])('d = %i', (d) => {
    const B = boundsFor(d);
    let worst = 0, what = '';
    for (const w of combos) for (const s of cornerShooters(L)) for (const t of cornerTargets(L + d).filter((x) => /def0|Vit12/.test(x.name))) {
      const duel = { shooter: s.c, target: t.c, weapon: w, shooterLow: false };
      for (const sc of worstScenarios) {
        const b = burst(duel, sc).pct;
        if (b > worst) { worst = b; what = `${w.base}/${w.material}/${w.rune} ${s.name}→${t.name}`; }
      }
    }
    expect({ worst: +(worst * 100).toFixed(1), what }).toEqual({ worst: expect.any(Number), what: expect.any(String) });
    expect(worst).toBeLessThanOrEqual(B.burstWorst);
  });

  it('มาตรฐาน-vs-มาตรฐาน ≤ 70%', () => {
    for (const w of combos) {
      const duel = { shooter: standardCombatant(L, w.power), target: standardCombatant(L, 'Pp'), weapon: w, shooterLow: false };
      for (const sc of worstScenarios) expect(burst(duel, sc).pct).toBeLessThanOrEqual(BOUNDS.stdStd.burstWorst);
    }
  });
});

describe('ลำดับจริงจาก RNG ของเกม ที่มุมสุดขั้ว (D4: T คลาดได้ ≤ max(1 นัด, 15%))', () => {
  it('30 seed ต่อคู่ ไม่มีชุดหลุด', () => {
    const r = runTails(30);
    expect(r.fast.violations.slice(0, 5)).toEqual([]);
    expect(r.slow.violations.slice(0, 5)).toEqual([]);
    expect(r.std.violations.slice(0, 5)).toEqual([]);
  });
});
