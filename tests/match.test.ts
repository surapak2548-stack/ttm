// M2: sim ของแมตช์ — กำหนดผลได้, ดาเมจตรงกับสูตรสมดุล, กลิ้งอมตะ, สกิล, จบแมตช์
import { DT, IDLE, ROLL, newMatch, step, type Cmd, type MatchState } from '../src/sim/match';
import { runMatch, standardLoadout } from '../src/sim/headless';
import { timeToKill } from '../src/sim/balance';
import { realizedTOk, BOUNDS } from '../src/sim/envelope';
import { deriveWeapon } from '../src/data/combat';
import type { Obstacle } from '../src/scene/map';

const L = 10;
const open: Obstacle[] = []; // สนามโล่งสำหรับเทสต์
const aimAt = (m: MatchState, from: 0 | 1): Cmd => {
  const a = m.fighters[from], b = m.fighters[1 - from]!;
  return { ...IDLE, aimX: b.x - a.x, aimY: b.y - a.y, fire: true };
};

describe('sim แมตช์', () => {
  it('กำหนดผลได้: seed เดียวกัน ผลเหมือนกันทุกครั้ง', () => {
    const a = runMatch(42, standardLoadout(L, 'pistol'), standardLoadout(L, 'staff'), 0.5, 0.5);
    const b = runMatch(42, standardLoadout(L, 'pistol'), standardLoadout(L, 'staff'), 0.5, 0.5);
    expect(b).toEqual(a);
  });

  it.each(['pistol', 'staff', 'shotgun'] as const)('ยิงโดนทุกนัดที่ระยะประชิด: เวลาฆ่า %s ตรงกับ T_ทฤษฎี (± D4)', (w) => {
    const lo = standardLoadout(L, w);
    const m = newMatch(7, lo, standardLoadout(L, 'pistol'), { a: { x: 20, y: 40 }, b: { x: 21.6, y: 40 } }, open);
    while (!m.over && m.t < 30) step(m, [aimAt(m, 0), IDLE]);
    expect(m.winner).toBe(0);
    const T = timeToKill({ shooter: lo.c, target: m.fighters[1].c, weapon: lo.weapon, shooterLow: false }, { mode: 'expected', burn: false }).T;
    expect(realizedTOk(m.t, { tMin: T, tMax: T }, lo.weapon.interval)).toBe(true);
  });

  it('กลิ้ง: อมตะช่วง 0.04–0.22 วิ กระสุนทะลุผ่าน และใช้ stamina 30', () => {
    const m = newMatch(3, standardLoadout(L, 'pistol'), standardLoadout(L, 'pistol'), { a: { x: 20, y: 40 }, b: { x: 26, y: 40 } }, open);
    // บอต B ยิงนัดเดียว แล้ว A กลิ้งให้ช่วงอมตะตรงกับตอนกระสุนถึง
    step(m, [IDLE, aimAt(m, 1)]);
    const travel = (6 - 1.25) / 30; // เวลาที่กระสุนบินถึงขอบตัว A
    const rollAt = Math.round((travel - 0.1) / DT);
    for (let i = 1; i < rollAt; i++) step(m, [IDLE, IDLE]);
    step(m, [{ ...IDLE, mx: 1, my: 0, roll: true }, IDLE]); // กลิ้งเข้าหากระสุน
    expect(m.fighters[0].st).toBe(100 - ROLL.stamina);
    for (let i = 0; i < 40; i++) step(m, [IDLE, IDLE]);
    expect(m.fighters[0].hp).toBe(m.fighters[0].hpMax);
    expect(m.fighters[0].stats.dodged).toBeGreaterThan(0);
  });

  it('ลูกไฟ: windup 0.3 วิ ใช้มานา 20 คูลดาวน์ 4 วิ และทิ้งพื้นไฟ', () => {
    const m = newMatch(5, standardLoadout(L, 'staff'), standardLoadout(L, 'pistol'), { a: { x: 20, y: 40 }, b: { x: 26, y: 40 } }, open);
    step(m, [{ ...aimAt(m, 0), fire: false, skill: 0 }, IDLE]);
    expect(m.fighters[0].mp).toBeCloseTo(m.fighters[0].mpMax - 20, 5); // มานาเต็มอยู่แล้ว
    expect(m.telegraphs.length).toBe(1);
    for (let i = 0; i < 60; i++) step(m, [IDLE, IDLE]);
    expect(m.fighters[1].hp).toBeLessThan(m.fighters[1].hpMax);
    expect(m.fighters[0].skillCd[0]).toBeGreaterThan(2.5);
  });

  it('คลื่นกระแทก: ผลักเป้าออก 3 เซลล์', () => {
    const m = newMatch(5, standardLoadout(L, 'staff'), standardLoadout(L, 'pistol'), { a: { x: 20, y: 40 }, b: { x: 22, y: 40 } }, open);
    step(m, [{ ...aimAt(m, 0), fire: false, skill: 1 }, IDLE]);
    for (let i = 0; i < 40; i++) step(m, [IDLE, IDLE]);
    expect(m.fighters[1].x).toBeGreaterThan(24.5);
    expect(m.fighters[1].hp).toBeLessThan(m.fighters[1].hpMax);
  });

  it('ระหว่างกลิ้ง/ร่าย ปืนหยุดยิง', () => {
    const m = newMatch(9, standardLoadout(L, 'pistol'), standardLoadout(L, 'pistol'), { a: { x: 20, y: 40 }, b: { x: 30, y: 40 } }, open);
    step(m, [{ ...aimAt(m, 0), roll: true, mx: 0, my: 1 }, IDLE]);
    const trg = m.fighters[0].stats.triggers;
    for (let i = 0; i < 15; i++) step(m, [aimAt(m, 0), IDLE]);
    expect(m.fighters[0].stats.triggers).toBe(trg);
  });

  it('วิ่งใช้ stamina 12/วิ และหมดแล้วกลับเป็นเดิน', () => {
    const m = newMatch(1, standardLoadout(L, 'pistol'), standardLoadout(L, 'pistol'), { a: { x: 5, y: 40 }, b: { x: 50, y: 70 } }, open);
    for (let i = 0; i < 60; i++) step(m, [{ ...IDLE, mx: 1 }, IDLE]);
    expect(m.fighters[0].st).toBeCloseTo(88, 0);
    expect(m.fighters[0].x).toBeCloseTo(13, 0);
  });

  it('สถิติพื้นฐาน: กรอบมาตรฐาน 9–12 วิ ยังเป็นสมอของตัวเลข', () => {
    expect(BOUNDS.stdStd.tMin).toBe(9);
    expect(deriveWeapon('pistol', 'raw', 'none').mag).toBe(10);
  });
});
