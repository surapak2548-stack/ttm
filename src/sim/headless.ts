// headless runner: บอต-vs-บอต ไม่มี DOM/renderer (G86 S5, G91 ข้อ 4) — ใช้วัดสมดุลและ T_ปฏิบัติ

import { deriveWeapon, type CoreRune, type Material, type WeaponBase } from '../data/combat';
import { Bot } from './bot';
import { newMatch, step, type Loadout, type MatchState } from './match';
import { standardCombatant } from './stats';

export interface MatchResult {
  seed: number; winner: number | -1; seconds: number; capped: boolean;
  acc: [number, number]; // อัตราโดนต่อการลั่นไก
  dealt: [number, number]; triggers: [number, number]; rolls: [number, number]; dodged: [number, number];
}

/** ยังไม่มีหมอก (M3) → ตัดที่ hard cap 5:30 แล้วตัดสินด้วย HP% */
export const HARD_CAP = 330;

export function standardLoadout(level: number, base: WeaponBase, material: Material = 'raw', rune: CoreRune = 'none'): Loadout {
  const w = deriveWeapon(base, material, rune);
  return { c: standardCombatant(level, w.power), weapon: w };
}

export function runMatch(seed: number, a: Loadout, b: Loadout, sA: number, sB: number, onTick?: (m: MatchState) => void): MatchResult {
  const m = newMatch(seed, a, b);
  const bots = [new Bot(0, sA, seed), new Bot(1, sB, seed)];
  const maxTicks = HARD_CAP * 60;
  while (!m.over && m.tick < maxTicks) {
    step(m, [bots[0]!.think(m), bots[1]!.think(m)]);
    onTick?.(m);
  }
  const [f0, f1] = m.fighters;
  let winner = m.winner;
  const capped = !m.over;
  if (capped) {
    const d = f0.hp / f0.hpMax - f1.hp / f1.hpMax;
    winner = Math.abs(d) < 0.01 ? -1 : d > 0 ? 0 : 1;
  }
  const acc = (f: typeof f0) => (f.stats.triggers ? f.stats.hits / f.stats.triggers : 0);
  return {
    seed, winner: winner!, seconds: m.t, capped,
    acc: [acc(f0), acc(f1)], dealt: [f0.stats.dealt, f1.stats.dealt], triggers: [f0.stats.triggers, f1.stats.triggers],
    rolls: [f0.stats.rolls, f1.stats.rolls], dodged: [f0.stats.dodged, f1.stats.dodged],
  };
}

export function summarize(rs: MatchResult[]) {
  const secs = rs.map((r) => r.seconds).sort((a, b) => a - b);
  const q = (p: number) => secs[Math.min(secs.length - 1, Math.floor(p * secs.length))]!;
  const wins0 = rs.filter((r) => r.winner === 0).length, wins1 = rs.filter((r) => r.winner === 1).length;
  const acc0 = rs.reduce((s, r) => s + r.acc[0], 0) / rs.length, acc1 = rs.reduce((s, r) => s + r.acc[1], 0) / rs.length;
  return { n: rs.length, win0: wins0 / rs.length, win1: wins1 / rs.length, draws: (rs.length - wins0 - wins1) / rs.length, median: q(0.5), p90: q(0.9), capped: rs.filter((r) => r.capped).length, acc0, acc1 };
}
