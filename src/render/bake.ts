// อบสไปรต์ไมโครกลิฟจากโมเดล SDF ที่เขียนเป็นโค้ด (G89 ก.3 — ตัวชั่วคราวสำหรับ M0)
// ยิง ray แบบ orthographic มุมกล้อง 3/4 (ก้ม 50°) 8 ทิศ × เฟรมท่าทาง → เก็บ normal/ความสูง/วัสดุต่อไมโครเซลล์
// ตอนรัน (sprites.ts) จะลงแสงจริงแล้วเลือกตัวอักษรจากความหนาแน่น

export const PITCH = (50 * Math.PI) / 180;
/** มาตราส่วนโมเดล → หน่วยโลกบนจอ */
export const SPRITE_SCALE = 3.2;
/** ระยะห่างไมโครเซลล์ (หน่วยโลก) แนวนอน/แนวตั้งบนจอ */
export const MICRO_W = 0.32;
export const MICRO_H = 0.44;

export type Mat = 0 | 1 | 2 | 3 | 4 | 5; // 0 ผ้า 1 ผิว 2 โลหะ 3 เรืองแสง 4 ยาง/หน้ากาก 5 รองเท้า
export interface MicroCell {
  sx: number; sy: number; // ตำแหน่งบนจอ (หน่วยโลก) เทียบจุดเท้า, sy ลบ = ขึ้นบน
  gx: number; gz: number; h: number; // จุดชนในโลก (ระนาบพื้น x,z และความสูง) หลังคูณสเกล
  nx: number; ny: number; nz: number;
  mat: Mat;
}
export type Frame = MicroCell[];
export interface BakedSprite { dirs: Frame[][] } // [ทิศ 0..7][เฟรม]

type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.sqrt(dot(a, a));

function capsule(p: V3, a: V3, b: V3, r: number): number {
  const pa = sub(p, a), ba = sub(b, a);
  const h = Math.max(0, Math.min(1, dot(pa, ba) / dot(ba, ba)));
  return len([pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h]) - r;
}
function sphere(p: V3, c: V3, r: number) { return len(sub(p, c)) - r; }
function box(p: V3, c: V3, b: V3) {
  const q: V3 = [Math.abs(p[0] - c[0]) - b[0], Math.abs(p[1] - c[1]) - b[1], Math.abs(p[2] - c[2]) - b[2]];
  const o: V3 = [Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)];
  return len(o) + Math.min(Math.max(q[0], Math.max(q[1], q[2])), 0);
}

export type Model = (p: V3, phase: number) => { d: number; mat: Mat };

/** ผู้ถือตะเกียง: เสื้อคลุมยาว ฮู้ด ตะเกียงที่เอว ปืนพกมือขวา (โมเดลต้นฉบับ ชั่วคราว) */
export const lanternBearer: Model = (p, ph) => {
  const sw = Math.sin(ph) * 0.22, bob = Math.abs(Math.cos(ph)) * 0.04;
  let best = { d: 1e9, mat: 0 as Mat };
  const add = (d: number, mat: Mat) => { if (d < best.d) best = { d, mat }; };
  add(capsule(p, [-0.16, 0.08, sw], [-0.15, 0.75 + bob, 0], 0.13), 0);
  add(capsule(p, [0.16, 0.08, -sw], [0.15, 0.75 + bob, 0], 0.13), 0);
  add(box(p, [-0.16, 0.06, sw + 0.06], [0.1, 0.06, 0.16]), 5);
  add(box(p, [0.16, 0.06, -sw + 0.06], [0.1, 0.06, 0.16]), 5);
  add(capsule(p, [0, 0.55 + bob, 0], [0, 1.4 + bob, 0], 0.36), 0); // เสื้อคลุม
  add(sphere(p, [0, 1.72 + bob, 0.02], 0.2), 1); // หน้า
  add(sphere(p, [0, 1.78 + bob, -0.05], 0.26), 0); // ฮู้ด
  add(capsule(p, [-0.38, 1.38 + bob, 0], [-0.42, 0.95 + bob, sw * 0.5], 0.1), 0);
  add(capsule(p, [0.38, 1.38 + bob, 0], [0.3, 1.1 + bob, 0.35], 0.1), 0);
  add(box(p, [0.3, 1.12 + bob, 0.62], [0.05, 0.07, 0.2]), 2); // ปืนพก
  add(sphere(p, [-0.34, 0.82 + bob, 0.22], 0.12), 3); // ตะเกียง
  return best;
};

/** หุ่นหน้ากากกันแก๊ส: ผอมสูง เลนส์ตาเรืองฟ้าซีด สายยางห้อย */
export const gasmask: Model = (p, ph) => {
  const sw = Math.sin(ph) * 0.25, bob = Math.abs(Math.cos(ph)) * 0.04;
  let best = { d: 1e9, mat: 0 as Mat };
  const add = (d: number, mat: Mat) => { if (d < best.d) best = { d, mat }; };
  add(capsule(p, [-0.13, 0.08, sw], [-0.12, 0.95 + bob, 0], 0.1), 4);
  add(capsule(p, [0.13, 0.08, -sw], [0.12, 0.95 + bob, 0], 0.1), 4);
  add(capsule(p, [0, 0.9 + bob, 0], [0, 1.65 + bob, 0], 0.27), 0);
  add(sphere(p, [0, 2.0 + bob, 0], 0.22), 4);
  add(sphere(p, [-0.09, 2.02 + bob, 0.18], 0.07), 3);
  add(sphere(p, [0.09, 2.02 + bob, 0.18], 0.07), 3);
  add(capsule(p, [0, 1.9 + bob, 0.2], [0.05, 1.45 + bob, 0.3], 0.05), 4);
  add(capsule(p, [-0.32, 1.62 + bob, 0], [-0.36, 1.05 + bob, -sw * 0.5], 0.08), 4);
  add(capsule(p, [0.32, 1.62 + bob, 0], [0.32, 1.25 + bob, 0.35], 0.08), 4);
  add(box(p, [0.32, 1.25 + bob, 0.6], [0.05, 0.06, 0.18]), 2);
  return best;
};

function rotY(p: V3, a: number): V3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [c * p[0] - s * p[2], p[1], s * p[0] + c * p[2]];
}

/** ทิศ i (0 = หันลงจอ/ใต้, ทวนเข็ม 45° ต่อขั้น) */
export function bake(model: Model, frames: number[]): BakedSprite {
  const dir: V3 = [0, -Math.sin(PITCH), -Math.cos(PITCH)];
  const up: V3 = [0, Math.cos(PITCH), -Math.sin(PITCH)];
  const k = SPRITE_SCALE;
  const dirs: Frame[][] = [];
  for (let di = 0; di < 8; di++) {
    const yaw = (di * Math.PI) / 4;
    const fr: Frame[] = [];
    for (const ph of frames) {
      const cells: MicroCell[] = [];
      const sdf = (q: V3) => model(rotY(q, -yaw), ph);
      for (let sy = 0.7; sy >= -5.0; sy -= MICRO_H) {
        for (let sx = -1.76; sx <= 1.77; sx += MICRO_W) {
          const u = sx / k, v = -sy / k; // ระนาบจอในหน่วยโมเดล
          let o: V3 = [u + up[0] * v - dir[0] * 4, up[1] * v - dir[1] * 4, up[2] * v - dir[2] * 4];
          let t = 0, hit = false, mat: Mat = 0;
          for (let i = 0; i < 64 && t < 9; i++) {
            const q: V3 = [o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t];
            const r = sdf(q);
            if (r.d < 0.012) { hit = true; mat = r.mat; break; }
            t += Math.max(r.d, 0.01);
          }
          if (!hit) continue;
          const q: V3 = [o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t];
          if (q[1] < -0.02) continue;
          const e = 0.01;
          const n: V3 = [
            sdf([q[0] + e, q[1], q[2]]).d - sdf([q[0] - e, q[1], q[2]]).d,
            sdf([q[0], q[1] + e, q[2]]).d - sdf([q[0], q[1] - e, q[2]]).d,
            sdf([q[0], q[1], q[2] + e]).d - sdf([q[0], q[1], q[2] - e]).d,
          ];
          const nl = len(n) || 1;
          cells.push({ sx, sy, gx: q[0] * k, gz: q[2] * k, h: q[1] * k, nx: n[0] / nl, ny: n[1] / nl, nz: n[2] / nl, mat });
        }
      }
      fr.push(cells);
    }
    dirs.push(fr);
  }
  return { dirs };
}

export const RUN_FRAMES = [0, 1, 2, 3, 4, 5].map((i) => (i / 6) * Math.PI * 2);
