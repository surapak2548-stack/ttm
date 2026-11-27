// ทอง / XP / ดรอป — เขียนใหม่ด้วย q(L) แทน g(L) ที่ยกเลิกแล้ว (G98 ข้อ 6, G97 ข้อ 5)
// ร้านค้าเป็น v1.1 แต่ตารางราคาต้องมีเพราะการขายของ = 25% ของราคา

import { MAX_PLAYER_LEVEL, q, type Rarity } from './stats';

export const XP = {
  finish: 100, // แมตช์ ≥ 20 วิ
  win: 150,
  perfMax: 60,
  minMatchSeconds: 20,
} as const;

/** XP ที่ต้องใช้จาก L → L+1 */
export function xpNext(level: number): number {
  return 300 + 60 * (level - 1);
}

export function xpTotalTo(level: number): number {
  let s = 0;
  for (let l = 1; l < level; l++) s += xpNext(l);
  return s;
}

/** ตัวคูณรางวัลตามส่วนต่างชั้น d = ชั้น − L (กันฟาร์ม d ≤ −3 → ×0.25) */
export function rewardMul(d: number, perStep: number): number {
  if (d <= -3) return 0.25;
  return 1 + perStep * Math.min(d, 2);
}

export function matchXp(opts: { win: boolean; perf: number; d: number; seconds: number }): number {
  if (opts.seconds < XP.minMatchSeconds) return 0;
  const base = XP.finish + (opts.win ? XP.win : 0) + Math.min(XP.perfMax, Math.max(0, opts.perf));
  return Math.round(base * rewardMul(opts.d, 0.15));
}

export const GOLD = {
  win: 80,
  lose: 35,
  /** ตีวัสดุ/รูนใหม่ต่อครั้ง */
  reforge: 30,
  /** หลอมให้ทันเลเวล ต่อชิ้น ต่อ 1 เลเวลที่ต่าง (G96 เดิม 25 → 8 เพื่อไม่กินรายได้เกือบหมด; เทสต์ ≤40%) */
  catchUpPerLevel: 8,
} as const;

export function matchGold(opts: { win: boolean; level: number; d: number; seconds: number }): number {
  if (opts.seconds < XP.minMatchSeconds) return 0;
  return Math.round((opts.win ? GOLD.win : GOLD.lose) * q(opts.level) * rewardMul(opts.d, 0.2));
}

/** ราคาอ้างอิง (ร้าน v1.1) และราคาขาย 25% */
export const PRICE: Record<Rarity, number> = { scrap: 40, fine: 120, waxed: 400, cursed: 800 };
export function sellPrice(r: Rarity, iL: number): number {
  return Math.round(PRICE[r] * 0.25 * q(iL));
}

export function reforgeCost(level: number): number {
  return Math.round(GOLD.reforge * q(level));
}

export function catchUpCost(iL: number, level: number): number {
  if (iL >= level) return 0;
  return Math.round(GOLD.catchUpPerLevel * q(level) * (level - iL));
}

// ---------- ดรอป ----------

export const DROP_WEIGHTS: Record<Rarity, number> = { scrap: 55, fine: 30, waxed: 12, cursed: 3 };
export const PITY_LIMIT = 12; // ไม่ได้ฉาบเทียนขึ้นไป 12 ชิ้นติด → ชิ้นถัดไปรับประกันฉาบเทียน

export function dropWeights(d: number): Record<Rarity, number> {
  const shift = Math.max(0, Math.min(2, d)) * 3;
  return { scrap: DROP_WEIGHTS.scrap - shift, fine: DROP_WEIGHTS.fine, waxed: DROP_WEIGHTS.waxed + shift, cursed: DROP_WEIGHTS.cursed };
}

export function dropCount(win: boolean, seconds: number): number {
  if (seconds < XP.minMatchSeconds) return 0;
  return win ? 2 : 1;
}

export class PityCounter {
  constructor(public sinceGood = 0) {}
  pick(roll: number, d: number): Rarity {
    if (this.sinceGood >= PITY_LIMIT) {
      this.sinceGood = 0;
      return 'waxed';
    }
    const w = dropWeights(d);
    const total = w.scrap + w.fine + w.waxed + w.cursed;
    let x = roll * total;
    let r: Rarity = 'cursed';
    for (const k of ['scrap', 'fine', 'waxed', 'cursed'] as Rarity[]) {
      if (x < w[k]) { r = k; break; }
      x -= w[k];
    }
    this.sinceGood = r === 'waxed' || r === 'cursed' ? 0 : this.sinceGood + 1;
    return r;
  }
}

/** รายได้ทองคาดหวังต่อ 1 เลเวล (ใช้ในเทสต์และหน้าอธิบาย) */
export function expectedGoldPerLevel(level: number, winRate = 0.5, perf = 30): number {
  const xpPerMatch = XP.finish + winRate * XP.win + perf;
  const matches = xpNext(level) / xpPerMatch;
  const gold = winRate * GOLD.win * q(level) + (1 - winRate) * GOLD.lose * q(level);
  const drops = winRate * 2 + (1 - winRate) * 1;
  const w = DROP_WEIGHTS;
  const tot = w.scrap + w.fine + w.waxed + w.cursed;
  const scrapSales = drops * (w.scrap / tot) * sellPrice('scrap', level);
  return matches * (gold + scrapSales);
}

export { MAX_PLAYER_LEVEL };
