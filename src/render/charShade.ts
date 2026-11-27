// ลงแสงไมโครเซลล์ของตัวละคร (ฟังก์ชันล้วน ใช้ทั้งตอนรันและเครื่องมือพรีวิว tools/sprite-png.ts)
// เป้า: อ่านรูปร่างออกแบบงานอ้างอิงที่ผู้ใช้ส่งมา — สีวัสดุยังคงเฉด (ไม่ขาวโพลน), ด้านสว่าง/มืดชัด, ขอบหลังสว่าง (rim)

import { H_SCALE, MAT, type MicroCell } from './bake';
import { CHAR_RAMP } from './atlas';

export type RGB = [number, number, number];
export interface ShadeEnv { moon: { x: number; y: number; z: number }; moonCol: RGB; ambient: RGB }
export interface PointLight { x: number; y: number; r: number; i: number; col: RGB }

const N0 = Math.hypot(1, H_SCALE);
/** ทิศจากผิวไปหากล้อง (กล้องมองลงมาตามทิศ (0, −1, −H)) */
const VY = 1 / N0, VZ = H_SCALE / N0;
/** สีหม่นแบบงานอ้างอิง: ดึงสีวัสดุเข้าหาเทาตามความสว่างของมันเอง (0 = สีเต็ม, 1 = ขาวดำ) */
export const DESAT = 0.3;
/** ดึงสีแสงจันทร์/ฟ้าเข้าหาเทากลางเฉพาะตัวละคร */
const NEUTRAL = 0.6;
/** เอนทิศแสงหลักของตัวละครเข้าหากล้องเท่าไร */
const KEY_TO_CAM = 1.1;
/** ค่าเปิดรับแสงของตัวละคร (สว่างกว่าฉากให้ตัวเด่น) */
const EXPOSURE = 1.6;
/** ความเงาของวัสดุ (ไฮไลต์จันทร์แบบ Blinn-Phong): เกราะเหล็กเป็นประกายขาว */
const SPEC: Partial<Record<number, number>> = { [MAT.steel]: 0.9, [MAT.metal]: 0.7, [MAT.brass]: 0.55, [MAT.chain]: 0.35, [MAT.gold]: 0.75, [MAT.leather]: 0.12 };

/**
 * คืนความสว่างเพื่อเลือกตัวอักษร (0..1) และเขียนสีลง out[0..2]
 * wx/wy = ตำแหน่งบนพื้นโลกของไมโครเซลล์ (ใช้กับแสงจุด)
 */
export function shadeMicro(c: MicroCell, albedo: RGB, env: ShadeEnv, lights: readonly PointLight[], wx: number, wy: number, out: number[]): number {
  // แสงหลักของตัวละคร = จันทร์เอนมาทางกล้อง (จันทร์อยู่หลังตัวเมื่อหันหน้าลงจอ → ด้านหน้ามืดทั้งตัว อ่านรายละเอียดไม่ออก)
  const mx0 = env.moon.x, my0 = env.moon.y + VY * KEY_TO_CAM, mz0 = env.moon.z + VZ * KEY_TO_CAM, ml = Math.hypot(mx0, my0, mz0) || 1;
  const m = { x: mx0 / ml, y: my0 / ml, z: mz0 / ml };
  // แสงบนตัวละครเป็นกลางขึ้น (ขาว-เทาแบบงานอ้างอิง ไม่ฟ้าจัดตามแสงจันทร์)
  const mm = (env.moonCol[0] + env.moonCol[1] + env.moonCol[2]) / 3, am = (env.ambient[0] + env.ambient[1] + env.ambient[2]) / 3;
  const mc0 = env.moonCol[0] + (mm - env.moonCol[0]) * NEUTRAL, mc1 = env.moonCol[1] + (mm - env.moonCol[1]) * NEUTRAL, mc2 = env.moonCol[2] + (mm - env.moonCol[2]) * NEUTRAL;
  const a0 = env.ambient[0] + (am - env.ambient[0]) * NEUTRAL, a1 = env.ambient[1] + (am - env.ambient[1]) * NEUTRAL, a2 = env.ambient[2] + (am - env.ambient[2]) * NEUTRAL;
  const ndl = c.nx * m.x + c.ny * m.y + c.nz * m.z;
  const key = Math.max(0, (ndl + 0.25) / 1.25); // wrap diffuse: ด้านข้างไม่ดำสนิท
  const hemi = 0.24 + 0.2 * c.ny;                // ฟ้าส่องบน > ด้านล่าง
  const ndv = Math.max(0, c.ny * VY + c.nz * VZ);
  const rim = (1 - ndv) ** 3 * 0.55;              // ขอบที่หันออกจากกล้อง → เส้นขอบสว่าง แยกตัวออกจากหญ้า
  let lr = a0 * hemi + mc0 * key * 1.15;
  let lg = a1 * hemi + mc1 * key * 1.15;
  let lb = a2 * hemi + mc2 * key * 1.15;
  for (const l of lights) {
    const dx = l.x - wx, dy = l.y - wy, dz = 1.2 - c.h;
    const d = Math.hypot(dx, dy, dz);
    if (d > l.r) continue;
    const f = (1 - d / l.r) ** 2 * l.i * Math.max(0.2, (c.nx * dx + c.ny * dz + c.nz * dy) / (d || 1));
    lr += l.col[0] * f; lg += l.col[1] * f; lb += l.col[2] * f;
  }
  const al = 0.2126 * albedo[0] + 0.7152 * albedo[1] + 0.0722 * albedo[2];
  const ar = albedo[0] + (al - albedo[0]) * DESAT, ag = albedo[1] + (al - albedo[1]) * DESAT, ab = albedo[2] + (al - albedo[2]) * DESAT;
  // ไฮไลต์: half vector ระหว่างทิศจันทร์กับทิศกล้อง
  const ks = SPEC[c.mat] ?? 0;
  let sp = 0;
  if (ks > 0 && ndl > 0) {
    const hx = m.x, hy = m.y + VY, hz = m.z + VZ, hl = Math.hypot(hx, hy, hz) || 1;
    sp = ks * Math.max(0, (c.nx * hx + c.ny * hy + c.nz * hz) / hl) ** 18 * 1.6;
  }
  let r = ar * lr * EXPOSURE + mc0 * (rim * 0.5 + sp);
  let g = ag * lg * EXPOSURE + mc1 * (rim * 0.5 + sp);
  let b = ab * lb * EXPOSURE + mc2 * (rim * 0.5 + sp);
  // เกิน 1 → หารด้วยช่องที่สว่างสุด (คงเฉดสี ไม่กลายเป็นขาว)
  const mx = Math.max(r, g, b);
  if (mx > 1) { r /= mx; g /= mx; b /= mx; }
  // เส้นขอบด้านใน: ชิ้นที่อยู่หลังชิ้นอื่น/รอยต่อวัสดุ มืดลง → แยกแขน หมวก ขอบเกราะ ออกจากกัน
  const ek = 1 - 0.62 * (c.e ?? 0);
  r *= ek; g *= ek; b *= ek;
  out[0] = r; out[1] = g; out[2] = b;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return Math.min(1, 0.1 + lum * 1.0);
}

/** สีพื้นหลังทึบใต้ตัวละคร (บังหญ้าด้านหลัง + เป็นเส้นขอบเข้ม): เกือบดำ อมสีวัสดุนิดหน่อย */
export function backingColor(albedo: RGB, out: number[]) {
  out[0] = 0.018 + albedo[0] * 0.05; out[1] = 0.02 + albedo[1] * 0.05; out[2] = 0.026 + albedo[2] * 0.05;
}

/** เลือกตัวอักษรของไมโครเซลล์ตัวละครจากความสว่าง: มืด = ตัวเล็กบาง, สว่าง = ตัวทึบ (@ # %) แบบงานอ้างอิง */
export function charGlyph(L: number): string {
  const t = Math.min(1, Math.max(0, (L - 0.5) * 1.45 + 0.5)); // ยืด contrast: ด้านมืดบาง ด้านสว่างทึบ
  return CHAR_RAMP[Math.max(1, Math.min(CHAR_RAMP.length - 1, Math.round(t * (CHAR_RAMP.length - 1))))]!;
}
