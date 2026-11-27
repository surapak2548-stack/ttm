// ที่กำบังของสนาม 'สุสานหญ้ากลืน' เป็นโมเดล SDF (หน่วยโลก, จุดยึด = มุมซ้ายบนของ footprint)
// อบมุมเดียว (กล้องคงที่) ด้วยภาพฉาย oblique เดียวกับตัวละคร

import { H_SCALE, MAT, bakeView, box, capsule, cone, sphere, type Frame, type Grid, type Mat, type V3 } from './bake';
import type { Kind } from '../scene/map';

type Sdf = (p: V3) => { d: number; mat: Mat };
const mk = (parts: [number, Mat][]) => { let d = 1e9, mat: Mat = 0; for (const [x, m] of parts) if (x < d) { d = x; mat = m; } return { d, mat }; };

/** สร้าง SDF ของ prop ตามชนิด ขนาด footprint (w × h เซลล์) จุด (0,0,0) = กลาง footprint บนพื้น */
export function propSdf(kind: Kind, w: number, h: number, seed: number): Sdf {
  const hw = w / 2, hh = h / 2;
  const jitter = (n: number) => Math.sin(seed * 12.9898 + n * 78.233) * 0.5;
  switch (kind) {
    case 'stone': // ศิลาหลุมศพหัวโค้ง เอียงเล็กน้อย มีกากบาทนูนและมอส
      return (p) => {
        const lean = jitter(1) * 0.15;
        const q: V3 = [p[0] - lean * p[1], p[1], p[2]];
        const slab = box(q, [0, 0.55, 0], [0.62, 0.55, 0.16], 0.03);
        const arch = Math.max(capsule(q, [0, 1.05, -0.3], [0, 1.05, 0.3], 0.62), Math.abs(q[2]) - 0.16, 1.05 - q[1]);
        const stone = Math.min(slab, arch);
        const cross = Math.min(box(q, [0, 1.0, 0.17], [0.05, 0.28, 0.03]), box(q, [0, 1.12, 0.17], [0.18, 0.05, 0.03]));
        const base = box(p, [0, 0.06, 0.05], [0.8, 0.06, 0.32], 0.02);
        const moss = box(p, [jitter(2) * 0.4, 0.15, 0.1], [0.3, 0.1, 0.25], 0.08);
        return mk([[stone, MAT.stone], [cross, MAT.stone], [base, MAT.stone], [Math.max(moss, stone - 0.04), MAT.moss]]);
      };
    case 'crypt': // ห้องเก็บศพ: ฐาน ผนัง หลังคาจั่ว ประตูเหล็ก เสาข้าง
      return (p) => {
        const walls = box(p, [0, 1.3, 0], [hw - 0.3, 1.3, hh - 0.4], 0.05);
        const roofY = 2.6 + (hh - 0.2 - Math.abs(p[2])) * 0.45;
        const roof = Math.max(box(p, [0, 2.9, 0], [hw - 0.1, 0.75, hh - 0.2]), p[1] - roofY);
        const door = box(p, [0, 0.85, hh - 0.38], [0.6, 0.85, 0.05]);
        const pillars = Math.min(capsule(p, [-1.1, 0, hh - 0.25], [-1.1, 2.4, hh - 0.25], 0.16), capsule(p, [1.1, 0, hh - 0.25], [1.1, 2.4, hh - 0.25], 0.16));
        const base = box(p, [0, 0.12, 0], [hw, 0.12, hh], 0.03);
        return mk([[walls, MAT.stone], [roof, MAT.stone], [door, MAT.rust], [pillars, MAT.stone], [base, MAT.stone]]);
      };
    case 'angel': // รูปปั้นเทวดาหัวหัก บนแท่น ปีกกาง
      return (p) => {
        const plinth = box(p, [0, 0.45, 0], [hw - 0.4, 0.45, hh - 0.4], 0.05);
        const body = cone(p, [0, 0.9, 0], [0, 2.1, 0], 0.55, 0.32);
        const neck = capsule(p, [0, 2.1, 0], [0.05, 2.3, 0.02], 0.12); // หัวหัก
        const wingL = box([p[0] + 0.75, p[1] - 1.9, p[2] + 0.25], [0, 0, 0], [0.55, 0.45, 0.06], 0.05);
        const wingR = box([p[0] - 0.75, p[1] - 1.9, p[2] + 0.25], [0, 0, 0], [0.55, 0.45, 0.06], 0.05);
        const arm = capsule(p, [0.3, 1.9, 0.1], [0.45, 1.5, 0.4], 0.09);
        return mk([[plinth, MAT.stone], [body, MAT.bone], [neck, MAT.bone], [wingL, MAT.bone], [wingR, MAT.bone], [arm, MAT.bone]]);
      };
    case 'tree': // ต้นไม้ตาย: ลำต้นบิด กิ่งแตก
      return (p) => {
        const trunk = cone(p, [0, 0, 0], [0.2, 3.2, -0.1], 0.5, 0.18);
        const b1 = capsule(p, [0.1, 2.0, 0], [-1.3, 3.4, 0.2], 0.1);
        const b2 = capsule(p, [0.15, 2.6, 0], [1.4, 3.9, -0.2], 0.09);
        const b3 = capsule(p, [-0.7, 2.8, 0.1], [-1.0, 4.1, 0.3], 0.06);
        const b4 = capsule(p, [0.9, 3.4, -0.1], [1.0, 4.4, 0.1], 0.05);
        const roots = Math.min(capsule(p, [0, 0.15, 0], [0.8, 0, 0.5], 0.12), capsule(p, [0, 0.15, 0], [-0.7, 0, 0.6], 0.12));
        return mk([[trunk, MAT.wood], [b1, MAT.wood], [b2, MAT.wood], [b3, MAT.wood], [b4, MAT.wood], [roots, MAT.wood]]);
      };
    case 'lamp': // เสาไฟถนนโซเดียม
      return (p) => {
        const post = capsule(p, [0, 0, 0], [0, 4.2, 0], 0.08);
        const arm = capsule(p, [0, 4.2, 0], [0.55, 4.35, 0.1], 0.05);
        const head = box(p, [0.65, 4.3, 0.1], [0.2, 0.07, 0.12], 0.03);
        const bulb = sphere(p, [0.65, 4.2, 0.1], 0.08);
        const base = box(p, [0, 0.1, 0], [0.18, 0.1, 0.18], 0.02);
        return mk([[post, MAT.metal], [arm, MAT.metal], [head, MAT.metal], [bulb, MAT.glow], [base, MAT.metal]]);
      };
    case 'hearse': // รถขนศพพลิกคว่ำ (ล้อชี้ขึ้น) ไฟหน้าค้าง
      return (p) => {
        const body = box(p, [0, 0.65, 0], [hw - 0.1, 0.6, hh - 0.25], 0.12);
        const cabin = box(p, [-hw + 1.1, 0.35, 0], [0.9, 0.35, hh - 0.35], 0.1);
        const wheels = Math.min(
          capsule(p, [-hw + 0.9, 1.35, -hh + 0.3], [-hw + 0.9, 1.35, hh - 0.3], 0.3),
          capsule(p, [hw - 0.9, 1.35, -hh + 0.3], [hw - 0.9, 1.35, hh - 0.3], 0.3),
        );
        const windows = box(p, [0.4, 0.75, hh - 0.24], [1.1, 0.22, 0.02]);
        const light = sphere(p, [-hw + 0.1, 0.5, hh - 0.45], 0.12);
        return mk([[body, MAT.metal], [cabin, MAT.metal], [wheels, MAT.rubber], [windows, MAT.glass], [light, MAT.glow]]);
      };
    case 'fence': // รั้วเหล็กดัดหัก: ซี่ตั้ง ราวบน-ล่าง บางช่วงหัก
      return (p) => {
        const x = p[0];
        const cell = Math.round(x / 0.4) * 0.4;
        const broken = Math.sin(cell * 7.1 + seed) > 0.55;
        const bar = broken ? 1e9 : capsule(p, [cell, 0, 0], [cell, 1.4, 0], 0.035);
        const rail = Math.min(capsule(p, [-hw + 0.1, 1.25, 0], [hw - 0.1 - (seed % 3) * 0.6, 1.25, 0], 0.03), capsule(p, [-hw + 0.1, 0.25, 0], [hw - 0.1, 0.25, 0], 0.03));
        const spikes = broken ? 1e9 : cone(p, [cell, 1.4, 0], [cell, 1.6, 0], 0.05, 0.005);
        return mk([[bar, MAT.rust], [rail, MAT.rust], [spikes, MAT.rust]]);
      };
    case 'wall': // กำแพงหินสุสาน
      return (p) => {
        const wall = box(p, [0, 0.8, 0], [hw, 0.8, hh], 0.04);
        const cap = box(p, [0, 1.65, 0], [hw + 0.05, 0.08, hh + 0.05], 0.03);
        return mk([[wall, MAT.stone], [cap, MAT.stone]]);
      };
  }
}

export const PROP_HEIGHT: Record<Kind, number> = { wall: 1.75, stone: 1.7, crypt: 3.9, fence: 1.6, hearse: 1.8, tree: 4.5, lamp: 4.5, angel: 2.4 };

/** กริดของ prop: ครอบ footprint + ความสูงที่ยกขึ้นบนจอ (ตำแหน่งจอเทียบกลาง footprint) */
export function propGrid(kind: Kind, w: number, h: number): Grid {
  const m = kind === 'tree' ? 1.6 : 0.4;
  const pw = kind === 'wall' ? 0.33 : 0.22, ph = kind === 'wall' ? 0.45 : 0.3;
  const top = h / 2 + PROP_HEIGHT[kind] * H_SCALE + m;
  return {
    x0: -w / 2 - m + pw / 2,
    y0: h / 2 + 0.3,
    cols: Math.ceil((w + 2 * m) / pw),
    rows: Math.ceil((top + h / 2 + 0.3) / ph),
    pw, ph,
  };
}

export function bakeProp(kind: Kind, w: number, h: number, seed: number): { grid: Grid; cells: Frame } {
  const grid = propGrid(kind, w, h);
  return { grid, cells: bakeView(propSdf(kind, w, h, seed), grid, 1, PROP_HEIGHT[kind] + 1) };
}
