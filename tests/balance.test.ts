// เทียบค่าคำนวณมือใน G96/G97 + ตรวจว่า timeline ตรงกับตัวจำลองแบบ tick 60 Hz (headless)
import { deriveWeapon, RUNES, allCombos } from '../src/data/combat';
import { burst, timeToKill, hits, effectiveReload, burnPerStack, type Duel, type Scenario } from '../src/sim/balance';
import { fromGear } from '../src/sim/builds';
import { armorMul, critChance, damageMul, hpMax, q, standardCombatant } from '../src/sim/stats';
import { constThreshold } from '../src/sim/rolls';

const L = 10;
const INT = { str: 0, dex: 0, int: 15 };
const STR = { str: 15, dex: 0, int: 0 };

describe('ตรงกับตัวเลขที่ผู้ตรวจคำนวณมือ (G97)', () => {
  it('เป้า INT ล้วน HP 143.4·q · กระจกปืน G: HP 152.4·q, D 1.056, เกราะ 0 → ×1.033', () => {
    const t = fromGear(L, INT, {});
    expect(hpMax(t) / q(L)).toBeCloseTo(143.4, 6);
    const g = fromGear(L, STR, { Pp: 6, Cr: 6 });
    expect(hpMax(g) / q(L)).toBeCloseTo(152.4, 6);
    expect(damageMul(g, 'Pp')).toBeCloseTo(1.056, 6);
    expect(armorMul(t)).toBeCloseTo(1 / 0.968, 6);
    expect(critChance(g)).toBeCloseTo(0.144, 6);
  });

  it('มาตรฐาน-vs-มาตรฐาน ลูกซองตะกั่ว+ม่านควัน = N5 → 9.16 วิ', () => {
    const a = standardCombatant(L, 'Pp');
    // ใช้ค่าตะกั่วเดิมของ G93 (×1.10 / ×1.15) เพื่อยืนยันว่าสูตรตรงกับการคำนวณมือ
    const old = { ...deriveWeapon('shotgun', 'raw', 'veil'), material: 'lead' as const, damage: 27 * 1.1, interval: 1.6 * 1.15 };
    const d: Duel = { shooter: a, target: a, weapon: old, shooterLow: false };
    const r = timeToKill(d, { mode: 'expected', burn: false });
    expect(r.hits).toBe(5);
    expect(r.T).toBeCloseTo(9.16, 6);
    // ค่าใหม่ (D3: ×1.06 / ×1.10) → N6 = 5×1.76 + 1×1.8 = 10.6 วิ
    const now = timeToKill({ ...d, weapon: deriveWeapon('shotgun', 'lead', 'veil') }, { mode: 'expected', burn: false });
    expect(now.hits).toBe(6);
    expect(now.T).toBeCloseTo(10.6, 6);
  });

  it('เร็วสุด: ลูกซองเถ้า+สนิมกัด (ฟื้นตัว) ผู้ยิงสูงกว่า 2 เลเวล → 7.35 วิ (รีโหลด 0.945)', () => {
    const w = deriveWeapon('shotgun', 'ash', 'rustbite');
    expect(effectiveReload(w, true)).toBeCloseTo(0.945, 9);
    const d: Duel = { shooter: fromGear(L, STR, { Pp: 6, Cr: 6 }), target: fromGear(L - 2, INT, {}), weapon: w, shooterLow: true };
    expect(timeToKill(d, { mode: 'expected', burn: true }).T).toBeCloseTo(7.345, 3);
  });

  it('burst เลวร้ายสุดหลังจำกัด acc0 ≤ 0.5: ผู้ยิง Pp 19.5 → เป้า INT ล้วน (|d|=2) ≈ 72.7% ≤ 82%', () => {
    const d: Duel = {
      shooter: fromGear(L, STR, { Pp: 12 }), target: fromGear(L - 2, INT, {}),
      weapon: deriveWeapon('shotgun', 'lead', 'veil'), shooterLow: false,
    };
    // กรณีเดียวกับผู้ตรวจ: r = 1.15 ทุกนัด ไม่เฉียด → ใช้เฟสที่ทำให้ r สองนัดแรกสูงสุดเท่าที่เป็นไปได้
    let worst = 0;
    for (let p = 0; p < 1; p += 0.01)
      for (const acc0 of [0, 0.25, 0.5]) worst = Math.max(worst, burst(d, { mode: 'realized', acc0, grazeAcc0: 0, rPhase: p, threshold: constThreshold(0.5) }).pct);
    expect(worst).toBeLessThanOrEqual(0.82);
    expect(worst).toBeGreaterThan(0.6);
  });

  it('สกิลไม่คริ ไม่มี r: ลูกไฟ+พื้นไฟ+คลื่น = 21 × D_Pm × q × เกราะ', () => {
    const a = standardCombatant(L, 'Pm');
    const d: Duel = { shooter: a, target: a, weapon: deriveWeapon('staff', 'raw', 'none'), shooterLow: false };
    expect(burst(d, { mode: 'expected', burn: true }).skills / q(L)).toBeCloseTo(21, 9);
  });
});

// ---------- headless: จำลองแบบ tick 60 Hz ไม่ใช้สูตรเวลา ----------
const DT = 1 / 60;
function tickSim(d: Duel, s: Scenario, maxSeconds = 40): number {
  const w = d.weapon;
  const reload = effectiveReload(w, d.shooterLow);
  const hp = hpMax(d.target);
  const gen = hits(d, s); // ใช้ลำดับดาเมจเดียวกัน (คริ/เฉียด/r) แต่จับเวลาด้วยสถานะเครื่อง
  let ammo = w.mag, cooldown = 0, reloading = -1, dealt = 0, t = 0;
  const burn = w.rune === 'smolder' && (s.mode === 'realized' || s.burn);
  let stacks = burn ? 2 : 0, burnLeft = burn ? RUNES.smolder.duration : 0;
  const bps = burn ? burnPerStack(d) : 0;
  for (let tick = 0; t < maxSeconds; tick++, t = tick * DT) {
    if (reloading >= 0) {
      reloading -= DT;
      if (reloading <= 1e-9) { ammo = w.mag; cooldown = reloading; reloading = -1; }
    }
    if (reloading < 0 && cooldown <= 1e-9) {
      if (ammo > 0) {
        const h = gen.next().value!;
        dealt += h.dmg;
        ammo--;
        cooldown += w.interval;
        if (burn) { stacks = Math.min(2, stacks + 1); burnLeft = RUNES.smolder.duration; }
        if (dealt >= hp) return t;
      } else {
        // เริ่มรีโหลด (ยกเศษเวลาที่เกินมาด้วย) — ไฟยังลุกต่อในเฟรมนี้
        reloading = reload + cooldown;
        cooldown = 0;
      }
    }
    if (burn && burnLeft > 0) {
      dealt += stacks * bps * Math.min(DT, burnLeft);
      burnLeft -= DT;
      if (burnLeft <= 0) stacks = 0;
      if (dealt >= hp) return t + DT;
    }
    cooldown -= DT;
  }
  return Infinity;
}

describe('headless tick 60 Hz ตรงกับ timeline (±2 tick) ทุก 75 ชุด', () => {
  it.each(allCombos().map((w) => [`${w.base}/${w.material}/${w.rune}`, w] as const))('%s', (_n, w) => {
    for (const low of [false, true]) {
      const a = standardCombatant(L, w.power);
      const d: Duel = { shooter: a, target: standardCombatant(L, 'Pp'), weapon: w, shooterLow: low };
      for (const s of [
        { mode: 'expected', burn: false } as Scenario,
        { mode: 'realized', acc0: 0.3, grazeAcc0: 0.5, rPhase: 0.2, threshold: constThreshold(1) } as Scenario,
      ]) {
        const exact = timeToKill(d, s).T;
        const ticked = tickSim(d, s);
        expect(Math.abs(exact - ticked)).toBeLessThanOrEqual(2 * DT + 1e-9);
      }
    }
  });
});
