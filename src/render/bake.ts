// อบสไปรต์ไมโครกลิฟจากโมเดล SDF ที่เขียนเป็นโค้ด (G89 ก.3)
// ยิง ray แบบ orthographic มุมกล้อง 3/4 (ก้ม 50°) → เก็บ normal / ความสูง / วัสดุ ต่อไมโครเซลล์
// ตอนรันจะลงแสงจริงแล้วเลือกตัวอักษรจากความหนาแน่น (ไม่ใช่ภาพวาดตายตัว)
// ฟังก์ชันล้วน ไม่แตะ DOM → ใช้ได้ทั้งใน tools/bake-sprites.ts (ตอน build) และในเทสต์

export const PITCH = (50 * Math.PI) / 180;
/** มาตราส่วนโมเดลตัวละคร (สูง ~2 หน่วยโมเดล) → หน่วยโลก */
export const SPRITE_SCALE = 3.2;
/** ระยะห่างไมโครเซลล์ (หน่วยโลก) แนวนอน/แนวตั้งบนจอ */
export const MICRO_W = 0.32;
export const MICRO_H = 0.44;

/** วัสดุ: สีพื้นอยู่ใน palette ฝั่งรัน */
export const MAT = {
  cloth: 0, skin: 1, metal: 2, glow: 3, rubber: 4, sole: 5, stone: 6, moss: 7, wood: 8, rust: 9, glass: 10, bone: 11,
} as const;
export type Mat = (typeof MAT)[keyof typeof MAT];

export interface MicroCell {
  ix: number; iy: number; // ดัชนีกริดบนจอ
  gx: number; gz: number; h: number; // จุดชน (หน่วยโลก) เทียบจุดเท้า: ระนาบพื้น x,z และความสูง
  nx: number; ny: number; nz: number;
  mat: Mat;
}
export type Frame = MicroCell[];

/** pw/ph = ระยะห่างไมโครเซลล์ (หน่วยโลก) ของสไปรต์นั้น */
export interface Grid { x0: number; y0: number; cols: number; rows: number; pw: number; ph: number }
/** กริดตัวละคร: x ∈ [-2.88, 2.88] (ปืนชี้ข้างยาว ~2.4), y จาก +1.0 ขึ้นไปถึง −6.96 (ลบ = ขึ้นบนจอ) */
export const CHAR_GRID: Grid = { x0: -2.88, y0: 1.0, cols: 37, rows: 38, pw: 0.16, ph: 0.215 };
export const cellScreen = (g: Grid, ix: number, iy: number) => ({ sx: g.x0 + ix * g.pw, sy: g.y0 - iy * g.ph });

// ---------- เวกเตอร์ + SDF ----------
export type V3 = [number, number, number];
const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const len = (a: V3) => Math.sqrt(dot(a, a));
const clamp = (x: number, a: number, b: number) => (x < a ? a : x > b ? b : x);

export function capsule(p: V3, a: V3, b: V3, r: number): number {
  const pa = sub(p, a), ba = sub(b, a);
  const h = clamp(dot(pa, ba) / dot(ba, ba), 0, 1);
  return len([pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h]) - r;
}
/** capsule ที่รัศมีเปลี่ยนจาก ra → rb (ประมาณ) */
export function cone(p: V3, a: V3, b: V3, ra: number, rb: number): number {
  const pa = sub(p, a), ba = sub(b, a);
  const h = clamp(dot(pa, ba) / dot(ba, ba), 0, 1);
  return len([pa[0] - ba[0] * h, pa[1] - ba[1] * h, pa[2] - ba[2] * h]) - (ra + (rb - ra) * h);
}
export function sphere(p: V3, c: V3, r: number) { return len(sub(p, c)) - r; }
export function box(p: V3, c: V3, b: V3, round = 0) {
  const q: V3 = [Math.abs(p[0] - c[0]) - b[0] + round, Math.abs(p[1] - c[1]) - b[1] + round, Math.abs(p[2] - c[2]) - b[2] + round];
  return len([Math.max(q[0], 0), Math.max(q[1], 0), Math.max(q[2], 0)]) + Math.min(Math.max(q[0], Math.max(q[1], q[2])), 0) - round;
}
export function rotX(p: V3, a: number, c: V3 = [0, 0, 0]): V3 {
  const y = p[1] - c[1], z = p[2] - c[2], co = Math.cos(a), s = Math.sin(a);
  return [p[0], c[1] + co * y - s * z, c[2] + s * y + co * z];
}
export function rotY(p: V3, a: number): V3 {
  const c = Math.cos(a), s = Math.sin(a);
  return [c * p[0] - s * p[2], p[1], s * p[0] + c * p[2]];
}

/** ตัวสะสม SDF: เก็บระยะใกล้สุดและวัสดุ */
class Acc {
  d = 1e9; mat: Mat = 0;
  add(d: number, mat: Mat) { if (d < this.d) { this.d = d; this.mat = mat; } }
  cut(d: number) { this.d = Math.max(this.d, -d); }
}
export type Model<P> = (p: V3, pose: P) => { d: number; mat: Mat };

// ---------- ท่าทาง ----------
export interface Pose {
  swing: number;   // แกว่งขา/แขน −1..1
  bob: number;     // ยกตัว
  lean: number;    // เอนตัวไปข้างหน้า (rad)
  crouch: number;  // 0..1 ย่อตัว (กลิ้ง)
  spin: number;    // หมุนตัวรอบแกน x (กลิ้ง)
  cast: number;    // 0..1 ยกแขนร่าย
  recoil: number;  // 0..1 โดนยิง
  fall: number;    // 0..1 ล้มหงาย (ตาย)
  stride: number;  // ความยาวก้าว (เดิน < วิ่ง)
}
const P0: Pose = { swing: 0, bob: 0, lean: 0, crouch: 0, spin: 0, cast: 0, recoil: 0, fall: 0, stride: 0 };

export type Anim = 'idle' | 'walk' | 'run' | 'roll' | 'cast' | 'hit' | 'death';
/** G89 ก.3: ยืน 2, เดิน 6, วิ่ง 6, กลิ้ง 4, ร่าย 3, โดน 1, ตาย 6 = 28 เฟรม */
export const ANIMS: Record<Anim, { frames: number; fps: number; loop: boolean }> = {
  idle: { frames: 2, fps: 1.6, loop: true },
  walk: { frames: 6, fps: 9, loop: true },
  run: { frames: 6, fps: 13, loop: true },
  roll: { frames: 4, fps: 12.5, loop: false },
  cast: { frames: 3, fps: 10, loop: false },
  hit: { frames: 1, fps: 6, loop: false },
  death: { frames: 6, fps: 8, loop: false },
};
export const ANIM_ORDER: Anim[] = ['idle', 'walk', 'run', 'roll', 'cast', 'hit', 'death'];
export const FRAME_COUNT = ANIM_ORDER.reduce((s, a) => s + ANIMS[a].frames, 0);
export function animOffset(a: Anim): number {
  let o = 0;
  for (const k of ANIM_ORDER) { if (k === a) return o; o += ANIMS[k].frames; }
  return o;
}

export function poses(): Pose[] {
  const out: Pose[] = [];
  const cyc = (n: number, f: (t: number) => Partial<Pose>) => { for (let i = 0; i < n; i++) out.push({ ...P0, ...f(i / n) }); };
  cyc(2, (t) => ({ bob: t === 0 ? 0 : -0.02 }));
  cyc(6, (t) => ({ swing: Math.sin(t * Math.PI * 2), bob: Math.abs(Math.cos(t * Math.PI * 2)) * 0.03, stride: 0.2, lean: 0.04 }));
  cyc(6, (t) => ({ swing: Math.sin(t * Math.PI * 2), bob: Math.abs(Math.cos(t * Math.PI * 2)) * 0.07, stride: 0.34, lean: 0.2 }));
  cyc(4, (t) => ({ crouch: 1, spin: t * Math.PI * 2, lean: 0.25 }));
  cyc(3, (t) => ({ cast: (t * 3 + 1) / 3 }));
  cyc(1, () => ({ recoil: 1 }));
  cyc(6, (t) => ({ fall: Math.min(1, ((t * 6 + 1) / 6) * 1.1), recoil: 0.5 }));
  return out;
}

// ---------- ตัวละครต้นฉบับ ----------
/** ผู้ถือตะเกียง: ผู้เฝ้าสุสาน เสื้อคลุมยาวบานปลาย ฮู้ดแหลม ผ้าพันคอ ตะเกียงที่เอว รองเท้าผ้าใบ ปืนพกมือขวา */
export const lanternBearer: Model<Pose> = (p0, ps) => {
  let p = p0;
  let squash = 1;
  if (ps.fall > 0) { squash = 1 + ps.fall * 2.4; p = rotX(p, ps.fall * 0.35); p = [p[0], p[1] * squash, p[2]]; } // ทรุดลงกองกับพื้น
  if (ps.crouch > 0) {
    p = rotX(p, -ps.spin, [0, 0.5, 0]);
    p = [p[0], 0.5 + (p[1] - 0.5) * 2.2, p[2]]; // บีบตัวเป็นก้อน
  }
  if (ps.lean) p = rotX(p, -ps.lean, [0, 0.8, 0]);
  if (ps.recoil) p = rotX(p, ps.recoil * 0.22, [0, 0.8, 0]);
  const a = new Acc();
  const b = ps.bob, s = ps.swing * ps.stride, k = Math.max(0, ps.swing) * 0.12, k2 = Math.max(0, -ps.swing) * 0.12;
  // ขา + รองเท้าผ้าใบ (พื้นรองเท้าสีอ่อน)
  a.add(capsule(p, [-0.15, 0.12 + k, 0.08 + s], [-0.14, 0.72 + b, 0], 0.115), MAT.cloth);
  a.add(capsule(p, [0.15, 0.12 + k2, 0.08 - s], [0.14, 0.72 + b, 0], 0.115), MAT.cloth);
  a.add(box(p, [-0.15, 0.07 + k, 0.13 + s], [0.09, 0.06, 0.17], 0.04), MAT.sole);
  a.add(box(p, [0.15, 0.07 + k2, 0.13 - s], [0.09, 0.06, 0.17], 0.04), MAT.sole);
  // เสื้อคลุมยาวบานปลาย (ชายแกว่งตามก้าว)
  a.add(cone(p, [0, 0.42 + b, -0.04 - s * 0.3], [0, 1.42 + b, 0], 0.4, 0.26), MAT.cloth);
  a.add(capsule(p, [0, 1.15 + b, 0], [0, 1.45 + b, 0], 0.27), MAT.cloth);
  // ผ้าพันคอ
  a.add(capsule(p, [-0.17, 1.52 + b, 0.06], [0.17, 1.52 + b, 0.06], 0.1), MAT.rust);
  // หน้าเว้าในฮู้ด + ฮู้ดแหลม
  a.add(sphere(p, [0, 1.74 + b, 0.07], 0.16), MAT.skin);
  const hood = new Acc();
  hood.add(sphere(p, [0, 1.77 + b, -0.03], 0.25), MAT.cloth);
  hood.add(cone(p, [0, 1.85 + b, -0.12], [0, 2.08 + b, -0.32], 0.17, 0.03), MAT.cloth);
  hood.cut(sphere(p, [0, 1.72 + b, 0.2], 0.15)); // ช่องหน้า
  a.add(hood.d, MAT.cloth);
  // เข็มขัด
  a.add(capsule(p, [-0.33, 0.98 + b, 0], [0.33, 0.98 + b, 0], 0.05), MAT.rust);
  // แขนซ้าย (ร่ายยกขึ้นหน้า) + แขนขวาถือปืนพก
  const castY = 0.95 + ps.cast * 0.55, castZ = ps.cast * 0.38;
  a.add(capsule(p, [-0.36, 1.4 + b, 0], [-0.43, castY + b, 0.05 - s * 0.6 + castZ], 0.095), MAT.cloth);
  a.add(sphere(p, [-0.44, castY - 0.06 + b, 0.07 - s * 0.6 + castZ], 0.075), MAT.skin);
  if (ps.cast > 0.6) a.add(sphere(p, [-0.44, castY + b, 0.2 + castZ], 0.12 * ps.cast), MAT.glow);
  a.add(capsule(p, [0.36, 1.4 + b, 0], [0.3, 1.12 + b - ps.recoil * 0.1, 0.32], 0.095), MAT.cloth);
  a.add(sphere(p, [0.3, 1.1 + b, 0.36], 0.075), MAT.skin);
  a.add(box(p, [0.3, 1.14 + b, 0.56], [0.045, 0.065, 0.19], 0.02), MAT.metal);
  // ตะเกียงที่เอวซ้าย: กรอบโลหะ + แก้วเรืองแสง
  a.add(box(p, [-0.38, 0.84 + b, 0.2], [0.09, 0.012, 0.09]), MAT.metal);
  a.add(box(p, [-0.38, 0.62 + b, 0.2], [0.09, 0.012, 0.09]), MAT.metal);
  a.add(capsule(p, [-0.38, 0.88 + b, 0.2], [-0.38, 0.97 + b, 0.2], 0.018), MAT.metal);
  a.add(box(p, [-0.38, 0.73 + b, 0.2], [0.07, 0.1, 0.07], 0.02), MAT.glow);
  a.d /= squash * (ps.crouch > 0 ? 2.2 : 1); // บีบแกน y ทำให้ SDF ยืด → หารให้ ray ไม่ข้ามผิว
  return a;
};

/** หุ่นหน้ากากกันแก๊ส: ผอมสูง เลนส์ตากลมเรืองฟ้าซีด กระบอกกรองที่ปาก สายยางไปถังหลัง แขนขายาว */
export const gasmask: Model<Pose> = (p0, ps) => {
  let p = p0;
  let squash = 1;
  if (ps.fall > 0) { squash = 1 + ps.fall * 2.4; p = rotX(p, ps.fall * 0.35); p = [p[0], p[1] * squash, p[2]]; } // ทรุดลงกองกับพื้น
  if (ps.crouch > 0) {
    p = rotX(p, -ps.spin, [0, 0.55, 0]);
    p = [p[0], 0.55 + (p[1] - 0.55) * 2.3, p[2]];
  }
  if (ps.lean) p = rotX(p, -ps.lean, [0, 0.9, 0]);
  if (ps.recoil) p = rotX(p, ps.recoil * 0.22, [0, 0.9, 0]);
  const a = new Acc();
  const b = ps.bob, s = ps.swing * ps.stride * 1.1, k = Math.max(0, ps.swing) * 0.14, k2 = Math.max(0, -ps.swing) * 0.14;
  a.add(capsule(p, [-0.12, 0.1 + k, 0.06 + s], [-0.11, 0.95 + b, 0], 0.085), MAT.rubber);
  a.add(capsule(p, [0.12, 0.1 + k2, 0.06 - s], [0.11, 0.95 + b, 0], 0.085), MAT.rubber);
  a.add(box(p, [-0.12, 0.06 + k, 0.1 + s], [0.07, 0.05, 0.14], 0.03), MAT.rubber);
  a.add(box(p, [0.12, 0.06 + k2, 0.1 - s], [0.07, 0.05, 0.14], 0.03), MAT.rubber);
  a.add(cone(p, [0, 0.9 + b, 0], [0, 1.68 + b, 0], 0.22, 0.27), MAT.cloth);
  a.add(box(p, [0, 1.35 + b, -0.3], [0.15, 0.25, 0.09], 0.05), MAT.metal); // ถังหลัง
  a.add(sphere(p, [0, 2.0 + b, 0], 0.21), MAT.rubber);
  a.add(sphere(p, [-0.09, 2.03 + b, 0.17], 0.075), MAT.glass);
  a.add(sphere(p, [0.09, 2.03 + b, 0.17], 0.075), MAT.glass);
  a.add(capsule(p, [0, 1.9 + b, 0.18], [0, 1.85 + b, 0.33], 0.07), MAT.metal); // กระบอกกรอง
  a.add(capsule(p, [0.05, 1.82 + b, 0.3], [0.12, 1.5 + b, -0.3], 0.035), MAT.rubber); // สายยาง
  const castY = 1.0 + ps.cast * 0.55, castZ = ps.cast * 0.38;
  a.add(capsule(p, [-0.3, 1.64 + b, 0], [-0.37, castY + b, 0.05 - s * 0.6 + castZ], 0.07), MAT.rubber);
  if (ps.cast > 0.6) a.add(sphere(p, [-0.37, castY + b, 0.2 + castZ], 0.12 * ps.cast), MAT.glow);
  a.add(capsule(p, [0.3, 1.64 + b, 0], [0.3, 1.27 + b - ps.recoil * 0.1, 0.32], 0.07), MAT.rubber);
  a.add(box(p, [0.3, 1.28 + b, 0.55], [0.045, 0.06, 0.18], 0.02), MAT.metal);
  a.d /= squash * (ps.crouch > 0 ? 2.3 : 1);
  return a;
};

// ---------- ยิง ray ----------
/**
 * ภาพฉายแบบ oblique (decisions.md D12): พื้นไม่ย่อ (ตรงกับหญ้า/ผังแบบ top-down) ความสูงยกขึ้นบนจอ ×H_SCALE
 * จอ: sx = x, sy(ลง) = z − H_SCALE·y  → ray วิ่งทิศ (0, −1, −H_SCALE) เห็นทั้งด้านบนและด้านหน้า
 */
export const H_SCALE = 0.7;
export function bakeView(sdf: (q: V3) => { d: number; mat: Mat }, grid: Grid, scale: number, top = 7): Frame {
  const n0 = Math.hypot(1, H_SCALE);
  const dir: V3 = [0, -1 / n0, -H_SCALE / n0];
  const cells: Frame = [];
  for (let iy = 0; iy < grid.rows; iy++) {
    for (let ix = 0; ix < grid.cols; ix++) {
      const { sx, sy } = cellScreen(grid, ix, iy);
      const o: V3 = [sx / scale, top, sy / scale + H_SCALE * top];
      let t = 0, hit = false, mat: Mat = 0;
      for (let i = 0; i < 96 && t < top * 2.2; i++) {
        const r = sdf([o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t]);
        if (r.d < 0.01) { hit = true; mat = r.mat; break; }
        t += Math.max(r.d, 0.008);
      }
      if (!hit) continue;
      const q: V3 = [o[0] + dir[0] * t, o[1] + dir[1] * t, o[2] + dir[2] * t];
      if (q[1] < -0.02) continue;
      const e = 0.008;
      const n: V3 = [
        sdf([q[0] + e, q[1], q[2]]).d - sdf([q[0] - e, q[1], q[2]]).d,
        sdf([q[0], q[1] + e, q[2]]).d - sdf([q[0], q[1] - e, q[2]]).d,
        sdf([q[0], q[1], q[2] + e]).d - sdf([q[0], q[1], q[2] - e]).d,
      ];
      const nl = len(n) || 1;
      cells.push({ ix, iy, gx: q[0] * scale, gz: q[2] * scale, h: q[1] * scale, nx: n[0] / nl, ny: n[1] / nl, nz: n[2] / nl, mat });
    }
  }
  return cells;
}

/** ทิศ i: 0 = หันลงจอ (ใต้) แล้วหมุนทีละ 45° */
export function bakeCharacter(model: Model<Pose>): Frame[][] {
  const ps = poses();
  const dirs: Frame[][] = [];
  for (let di = 0; di < 8; di++) {
    const yaw = (di * Math.PI) / 4;
    dirs.push(ps.map((pose) => bakeView((q) => model(rotY(q, -yaw), pose), CHAR_GRID, SPRITE_SCALE)));
  }
  return dirs;
}
