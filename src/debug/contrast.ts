// ด่าน B (G89 M1): ตรวจ contrast อัตโนมัติ (decisions.md D13)
// ตัวละครเป็น "ข้อความ" ที่ประกอบจากตัวอักษร จึงวัดแบบ WCAG ของตัวหนังสือ:
//   สีของตัวอักษร (ค่าเฉลี่ยความสว่างของสีกลิฟที่วาดตัวละครในเฟรมนั้น จาก renderer)
//   เทียบสีพื้นหลัง (มัธยฐานพิกเซลจริงในวงรอบตัว ไม่รวมกรอบลำตัว) → ต้อง ≥ 4.5:1
// หญ้าตกแต่ง: เปอร์เซ็นไทล์ 85 เทียบ 15 ของพิกเซลในวงรอบเดียวกัน → 1.6–2.5:1

export const CONTRAST = { character: 4.5, grassMin: 1.6, grassMax: 2.5 } as const;

const lin = (c: number) => { const s = c / 255; return s <= 0.04045 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4; };
export function luminance(r: number, g: number, b: number): number {
  return 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
}
/** ความสว่างของสี 0..1 (สีที่ส่งเข้า shader) */
export function luminance01(r: number, g: number, b: number): number {
  return luminance(Math.min(1, r) * 255, Math.min(1, g) * 255, Math.min(1, b) * 255);
}
export function ratio(a: number, b: number): number {
  const hi = Math.max(a, b), lo = Math.min(a, b);
  return (hi + 0.05) / (lo + 0.05);
}
export function pct(xs: number[], p: number): number {
  if (!xs.length) return 0;
  const s = [...xs].sort((a, b) => a - b);
  return s[Math.min(s.length - 1, Math.floor((p / 100) * s.length))]!;
}

export interface Box { x0: number; y0: number; x1: number; y1: number } // พิกัดภาพ (บนลงล่าง)

/** pixels = RGBA จาก readPixels (แถวล่างก่อน) ของภาพกว้าง w สูง h */
export function sample(pixels: Uint8Array, w: number, h: number, inside: Box, exclude?: Box, step = 2): number[] {
  const out: number[] = [];
  const x0 = Math.max(0, Math.floor(inside.x0)), x1 = Math.min(w - 1, Math.ceil(inside.x1));
  const y0 = Math.max(0, Math.floor(inside.y0)), y1 = Math.min(h - 1, Math.ceil(inside.y1));
  for (let y = y0; y <= y1; y += step) for (let x = x0; x <= x1; x += step) {
    if (exclude && x >= exclude.x0 && x <= exclude.x1 && y >= exclude.y0 && y <= exclude.y1) continue;
    const o = ((h - 1 - y) * w + x) * 4;
    out.push(luminance(pixels[o]!, pixels[o + 1]!, pixels[o + 2]!));
  }
  return out;
}

export interface ContrastResult { name: string; fg: number; bg: number; ratio: number; grass: number; pass: boolean; grassPass: boolean }

export function measure(name: string, glyphLum: number, pixels: Uint8Array, w: number, h: number, body: Box, ring: Box): ContrastResult {
  const ringL = sample(pixels, w, h, ring, body);
  const bgL = pct(ringL, 50);
  const grass = ratio(pct(ringL, 85), pct(ringL, 15));
  const r = ratio(glyphLum, bgL);
  return { name, fg: glyphLum, bg: bgL, ratio: r, grass, pass: r >= CONTRAST.character, grassPass: grass >= CONTRAST.grassMin && grass <= CONTRAST.grassMax };
}
