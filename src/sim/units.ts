// หน่วยโลก ↔ พิกเซล (G98 ข้อ 7 / G92 ข้อ 5)
// การตัดสินใจ: sim ใช้หน่วยโลกที่ "จัตุรัส" — 1 หน่วย = 1 เซลล์ของผังสนาม = cellW พิกเซลทั้งสองแกน
// ชั้นตัวอักษรพื้นหยาบใช้กล่อง cellW × cellH (26×42 บน iPhone 16) เป็นภาพล้วน ไม่ใช่กริดชน
// ผลคือ ทิศที่ลากบนจอ = ทิศในโลก, วงกลมฮิตบ็อกซ์ดูกลมจริง, ระยะเท่ากันทุกทิศ

export type DeviceClass = 'phone' | 'tablet';

export const VISIBLE_COLS: Record<DeviceClass, number> = { phone: 44, tablet: 52 };
export const CELL_ASPECT = 1.6;

export interface View {
  /** พิกเซลอุปกรณ์ต่อ 1 หน่วยโลก แกน x และ y */
  sx: number;
  sy: number;
  /** ขนาดกล่องตัวอักษรพื้นหยาบ (พิกเซลอุปกรณ์) */
  cellW: number;
  cellH: number;
  dpr: number;
}

export function makeView(viewportDevicePxW: number, device: DeviceClass, dpr: number, isotropic = true): View {
  const cellW = Math.floor(viewportDevicePxW / VISIBLE_COLS[device]);
  const cellH = Math.round(cellW * CELL_ASPECT);
  return { sx: cellW, sy: isotropic ? cellW : cellH, cellW, cellH, dpr };
}

export interface Vec { x: number; y: number }

export function worldToScreen(p: Vec, cam: Vec, v: View): Vec {
  return { x: (p.x - cam.x) * v.sx, y: (p.y - cam.y) * v.sy };
}

export function screenToWorld(p: Vec, cam: Vec, v: View): Vec {
  return { x: p.x / v.sx + cam.x, y: p.y / v.sy + cam.y };
}

/** เวกเตอร์ลากบนจอ (CSS px) → ทิศหนึ่งหน่วยในโลก ที่เมื่อวาดกลับแล้วชี้ทิศเดิมบนจอ */
export function aimToWorld(dxCss: number, dyCss: number, v: View): Vec {
  const x = (dxCss * v.dpr) / v.sx;
  const y = (dyCss * v.dpr) / v.sy;
  const len = Math.hypot(x, y);
  return len === 0 ? { x: 0, y: 0 } : { x: x / len, y: y / len };
}

/** แถว/คอลัมน์ของกล่องตัวอักษรพื้นหยาบที่จุดโลก p ตกอยู่ */
export function groundGlyphCell(p: Vec, v: View): { col: number; row: number } {
  return { col: Math.floor((p.x * v.sx) / v.cellW), row: Math.floor((p.y * v.sy) / v.cellH) };
}

/** มม. → CSS px (iPhone 16 ≈ 6.04 CSS px/มม., iPad Air ≈ 5.2) */
export const CSS_PX_PER_MM: Record<DeviceClass, number> = { phone: 6.04, tablet: 5.2 };
export function mm(v: number, device: DeviceClass): number {
  return v * CSS_PX_PER_MM[device];
}
