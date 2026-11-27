// ลงแสงไมโครเซลล์ของตัวละคร (ฟังก์ชันล้วน ใช้ทั้งตอนรันและเครื่องมือพรีวิว tools/sprite-png.ts)
// เป้า: อ่านรูปร่างออกแบบงานอ้างอิงที่ผู้ใช้ส่งมา — สีวัสดุยังคงเฉด (ไม่ขาวโพลน), ด้านสว่าง/มืดชัด, ขอบหลังสว่าง (rim)

import { H_SCALE, type MicroCell } from './bake';

export type RGB = [number, number, number];
export interface ShadeEnv { moon: { x: number; y: number; z: number }; moonCol: RGB; ambient: RGB }
export interface PointLight { x: number; y: number; r: number; i: number; col: RGB }

const N0 = Math.hypot(1, H_SCALE);
/** ทิศจากผิวไปหากล้อง (กล้องมองลงมาตามทิศ (0, −1, −H)) */
const VY = 1 / N0, VZ = H_SCALE / N0;

/**
 * คืนความสว่างเพื่อเลือกตัวอักษร (0..1) และเขียนสีลง out[0..2]
 * wx/wy = ตำแหน่งบนพื้นโลกของไมโครเซลล์ (ใช้กับแสงจุด)
 */
export function shadeMicro(c: MicroCell, albedo: RGB, env: ShadeEnv, lights: readonly PointLight[], wx: number, wy: number, out: number[]): number {
  const m = env.moon;
  const ndl = c.nx * m.x + c.ny * m.y + c.nz * m.z;
  const key = Math.max(0, (ndl + 0.25) / 1.25); // wrap diffuse: ด้านข้างไม่ดำสนิท
  const hemi = 0.24 + 0.2 * c.ny;                // ฟ้าส่องบน > ด้านล่าง
  const ndv = Math.max(0, c.ny * VY + c.nz * VZ);
  const rim = (1 - ndv) ** 3 * 0.55;              // ขอบที่หันออกจากกล้อง → เส้นขอบสว่าง แยกตัวออกจากหญ้า
  let lr = env.ambient[0] * hemi + env.moonCol[0] * key * 1.15;
  let lg = env.ambient[1] * hemi + env.moonCol[1] * key * 1.15;
  let lb = env.ambient[2] * hemi + env.moonCol[2] * key * 1.15;
  for (const l of lights) {
    const dx = l.x - wx, dy = l.y - wy, dz = 1.2 - c.h;
    const d = Math.hypot(dx, dy, dz);
    if (d > l.r) continue;
    const f = (1 - d / l.r) ** 2 * l.i * Math.max(0.2, (c.nx * dx + c.ny * dz + c.nz * dy) / (d || 1));
    lr += l.col[0] * f; lg += l.col[1] * f; lb += l.col[2] * f;
  }
  let r = albedo[0] * lr * 1.3 + env.moonCol[0] * rim * 0.5;
  let g = albedo[1] * lg * 1.3 + env.moonCol[1] * rim * 0.5;
  let b = albedo[2] * lb * 1.3 + env.moonCol[2] * rim * 0.5;
  // เกิน 1 → หารด้วยช่องที่สว่างสุด (คงเฉดสี ไม่กลายเป็นขาว)
  const mx = Math.max(r, g, b);
  if (mx > 1) { r /= mx; g /= mx; b /= mx; }
  out[0] = r; out[1] = g; out[2] = b;
  const lum = 0.2126 * r + 0.7152 * g + 0.0722 * b;
  return Math.min(1, 0.22 + lum * 1.25);
}

/** สีพื้นหลังทึบใต้ตัวละคร (บังหญ้าด้านหลัง + เป็นเส้นขอบเข้ม): เกือบดำ อมสีวัสดุนิดหน่อย */
export function backingColor(albedo: RGB, out: number[]) {
  out[0] = 0.018 + albedo[0] * 0.05; out[1] = 0.02 + albedo[1] * 0.05; out[2] = 0.026 + albedo[2] * 0.05;
}
