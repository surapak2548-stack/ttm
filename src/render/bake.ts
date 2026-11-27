// อบสไปรต์ไมโครกลิฟจากโมเดล SDF ที่เขียนเป็นโค้ด (G89 ก.3)
// ยิง ray แบบ orthographic มุมกล้อง 3/4 (ก้ม 50°) → เก็บ normal / ความสูง / วัสดุ ต่อไมโครเซลล์
// ตอนรันจะลงแสงจริงแล้วเลือกตัวอักษรจากความหนาแน่น (ไม่ใช่ภาพวาดตายตัว)
// ฟังก์ชันล้วน ไม่แตะ DOM → ใช้ได้ทั้งใน tools/bake-sprites.ts (ตอน build) และในเทสต์

export const PITCH = (50 * Math.PI) / 180;
/** มาตราส่วนโมเดลตัวละคร (สูง ~2 หน่วยโมเดล) → หน่วยโลก */
export const SPRITE_SCALE = 3.6;
/** ระยะห่างไมโครเซลล์ (หน่วยโลก) แนวนอน/แนวตั้งบนจอ */
export const MICRO_W = 0.32;
export const MICRO_H = 0.44;

/** วัสดุ: สีพื้นอยู่ใน palette ฝั่งรัน */
export const MAT = {
  cloth: 0, skin: 1, metal: 2, glow: 3, rubber: 4, sole: 5, stone: 6, moss: 7, wood: 8, rust: 9, glass: 10, bone: 11,
  // วัสดุตัวละคร (ฉบับละเอียด): สีต่างกันชัดให้อ่านรูปร่างออกแม้ตัวเล็ก
  coat: 12, mantle: 13, shirt: 14, scarf: 15, leather: 16, hair: 17, trousers: 18, olive: 19, mask: 20, brass: 21, glove: 22, hat: 23,
  // ชุดที่ 3 (นักรบเกราะ/นักเวทคลุม): โลหะเงา, โซ่, ผ้า, ด้านในฮู้ด
  steel: 24, chain: 25, tabard: 26, robe: 27, robeDark: 28, hoodIn: 29, cloak: 30,
  gold: 31, ivory: 32, feather: 33, fur: 34, vest: 35, robeBlack: 36, leatherDark: 37,
} as const;
export type Mat = (typeof MAT)[keyof typeof MAT];

export interface MicroCell {
  ix: number; iy: number; // ดัชนีกริดบนจอ
  gx: number; gz: number; h: number; // จุดชน (หน่วยโลก) เทียบจุดเท้า: ระนาบพื้น x,z และความสูง
  nx: number; ny: number; nz: number;
  mat: Mat;
  /** เส้นขอบด้านใน 0..1 (ชิ้นส่วนซ้อนหน้า-หลัง / รอยต่อวัสดุ) คำนวณด้วย markEdges ไม่ได้เก็บในไฟล์ */
  e?: number;
}
export type Frame = MicroCell[];

/** pw/ph = ระยะห่างไมโครเซลล์ (หน่วยโลก) ของสไปรต์นั้น */
export interface Grid { x0: number; y0: number; cols: number; rows: number; pw: number; ph: number }
/** กริดตัวละคร: x ∈ [-2.88, 2.88] (ปืนชี้ข้างยาว ~2.4), y จาก +1.0 ขึ้นไปถึง −7.0 (ลบ = ขึ้นบนจอ) · ไมโครเซลล์ละเอียดขึ้น ~1.8× จากรุ่นแรก */
export const CHAR_GRID: Grid = { x0: -3.84, y0: 1.3, cols: 65, rows: 56, pw: 0.12, ph: 0.16 };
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
/** ทรงรี (ประมาณ, ใช้ได้กับ ray march) */
export function ellipsoid(p: V3, c: V3, r: V3): number {
  const q: V3 = [(p[0] - c[0]) / r[0], (p[1] - c[1]) / r[1], (p[2] - c[2]) / r[2]];
  const k0 = len(q), k1 = len([q[0] / r[0], q[1] / r[1], q[2] / r[2]]);
  return k1 > 1e-9 ? (k0 * (k0 - 1)) / k1 : -Math.min(r[0], r[1], r[2]);
}
/** ทรงกระบอกตั้ง (แกน y) ขอบมน */
export function cylY(p: V3, c: V3, r: number, hh: number, round = 0): number {
  const dx = Math.hypot(p[0] - c[0], p[2] - c[2]) - r + round, dy = Math.abs(p[1] - c[1]) - hh + round;
  return Math.min(Math.max(dx, dy), 0) + Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) - round;
}
/** smooth min: ต่อชิ้นส่วนให้กลืนกันแบบผิวจริง */
export function smin(a: number, b: number, k: number): number {
  const h = clamp(0.5 + (0.5 * (b - a)) / k, 0, 1);
  return b + (a - b) * h - k * h * (1 - h);
}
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
  /** ต่อแบบกลืน: วัสดุตามชิ้นที่ใกล้กว่า */
  addS(d: number, mat: Mat, k: number) { if (d < this.d) this.mat = mat; this.d = smin(this.d, d, k); }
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

// ---------- ตัวละครต้นฉบับ (ฉบับละเอียด) ----------
// ออกแบบเอง ไม่อิงตัวละครจากเกมอื่น: สัดส่วนคนจริง ~6.5 หัว, วัสดุสีต่างกันชัด, ชิ้นส่วนต่อกันแบบกลืน (smin)

/** แปลงพิกัดตามท่า (ล้ม/กลิ้ง/เอน/สะดุ้ง) → จุดใหม่ + ตัวหารระยะ (บีบแกน y ทำให้ SDF ยืด → หารให้ ray ไม่ข้ามผิว) */
function posed(p0: V3, ps: Pose, pivot: number): { p: V3; div: number } {
  let p = p0, div = 1;
  if (ps.fall > 0) { const sq = 1 + ps.fall * 2.4; p = rotX(p, ps.fall * 0.35); p = [p[0], p[1] * sq, p[2]]; div *= sq; } // ทรุดลงกองกับพื้น
  if (ps.crouch > 0) { p = rotX(p, -ps.spin, [0, 0.5, 0]); p = [p[0], 0.5 + (p[1] - 0.5) * 2.2, p[2]]; div *= 2.2; } // ม้วนตัวเป็นก้อน
  if (ps.lean) p = rotX(p, -ps.lean, [0, pivot, 0]);
  if (ps.recoil) p = rotX(p, ps.recoil * 0.22, [0, pivot, 0]);
  return { p, div };
}

/** ขา 2 ข้าง: ต้นขา–หน้าแข้งงอเข่าไปหน้า + รองเท้าบูตหัวมน */
function legs(a: Acc, p: V3, ps: Pose, o: { hipY: number; hipX: number; r: number; mat: Mat; boot: Mat; bootTop: number }): V3[] {
  const knees: V3[] = [];
  const s = ps.swing * ps.stride, b = ps.bob;
  for (const side of [-1, 1]) {
    const sw = side < 0 ? s : -s;
    const lift = Math.max(0, side < 0 ? ps.swing : -ps.swing) * 0.12;
    const x = side * o.hipX;
    const hip: V3 = [x, o.hipY + b, 0];
    const ankle: V3 = [x + side * 0.01, 0.14 + lift, sw + 0.01];
    const knee: V3 = [x + side * 0.015, (hip[1] + ankle[1]) / 2 + 0.03, sw * 0.5 + 0.05 + lift * 0.7];
    knees.push(knee);
    a.addS(capsule(p, hip, knee, o.r), o.mat, 0.03);
    a.addS(capsule(p, knee, ankle, o.r * 0.85), o.mat, 0.02);
    a.addS(cone(p, [ankle[0], 0.09 + lift, ankle[2]], [ankle[0], o.bootTop + lift, ankle[2] - 0.01], o.r * 0.95, o.r * 1.05), o.boot, 0.02);
    a.addS(box(p, [ankle[0], 0.05 + lift, ankle[2] + 0.065], [0.06, 0.05, 0.12], 0.04), o.boot, 0.03);
  }
  return knees;
}

/** แขน: แขนเสื้อ ไหล่→ศอก→มือ + ถุงมือ/มือ */
function arm(a: Acc, p: V3, sh: V3, el: V3, hand: V3, sleeve: Mat, glove: Mat, r = 0.06) {
  a.addS(capsule(p, sh, el, r), sleeve, 0.03);
  a.addS(capsule(p, el, hand, r * 0.85), sleeve, 0.02);
  const d = sub(hand, el), l = len(d) || 1;
  a.add(sphere(p, [hand[0] + (d[0] / l) * 0.035, hand[1] + (d[1] / l) * 0.035, hand[2] + (d[2] / l) * 0.035], r * 0.85), glove);
}

/** ปืนพกลูกโม่ชี้ไปหน้า (+z) จากมือ */
function pistol(a: Acc, p: V3, h: V3) {
  a.add(box(p, [h[0], h[1] + 0.04, h[2] + 0.15], [0.022, 0.026, 0.13], 0.01), MAT.metal); // ลำกล้อง
  a.add(box(p, [h[0], h[1] + 0.035, h[2] + 0.04], [0.032, 0.042, 0.045], 0.014), MAT.metal); // โม่
  a.add(capsule(p, [h[0], h[1] + 0.01, h[2]], [h[0], h[1] - 0.075, h[2] - 0.045], 0.026), MAT.wood); // ด้ามไม้
}

/** ตะเกียงแขวน: ห่วง + ฝา/ฐานทองเหลือง + แก้วเรืองแสง */
function lantern(a: Acc, p: V3, c: V3) {
  a.add(capsule(p, [c[0], c[1] + 0.2, c[2] - 0.02], [c[0], c[1] + 0.13, c[2]], 0.012), MAT.metal);
  a.add(cylY(p, [c[0], c[1] + 0.11, c[2]], 0.062, 0.016, 0.006), MAT.brass);
  a.add(cylY(p, [c[0], c[1] - 0.09, c[2]], 0.068, 0.018, 0.006), MAT.brass);
  a.add(cylY(p, [c[0], c[1] + 0.01, c[2]], 0.05, 0.09, 0.02), MAT.glow);
}

/** เสื้อโค้ตยาวแบบเปลือกบาง (กลวง) เปิดหน้าเป็นลิ่มกว้างขึ้นเมื่อลงล่าง → เห็นเสื้อ/ขาข้างใน */
function coatShell(p: V3, top: V3, bot: V3, rTop: number, rBot: number, th: number, open: number, hemZ: number): number {
  const FZ = 1.25; // หน้าตัดรี (แบนหน้า-หลัง)
  const pz: V3 = [p[0], p[1], p[2] * FZ];
  const outer = cone(pz, [top[0], top[1], top[2] * FZ], [bot[0], bot[1] - 0.05, (bot[2] + hemZ) * FZ], rTop, rBot) / FZ;
  let d = Math.max(outer, -(outer + th));
  const w = open * clamp((top[1] - 0.18 - p[1]) / (top[1] - bot[1]), 0, 1);
  d = Math.max(d, -Math.max(Math.abs(p[0]) - w, -p[2] - 0.02));
  return Math.max(d, bot[1] - p[1]);
}

const lerp3 = (u: V3, v: V3, t: number): V3 => [u[0] + (v[0] - u[0]) * t, u[1] + (v[1] - u[1]) * t, u[2] + (v[2] - u[2]) * t];

/** ปืนพกหนักลำกล้องยาว + สันเล็งด้านบน (ชี้ +z จากมือ) */
function heavyPistol(a: Acc, p: V3, h: V3) {
  a.add(box(p, [h[0], h[1] + 0.045, h[2] + 0.18], [0.026, 0.03, 0.16], 0.012), MAT.metal);
  a.add(box(p, [h[0], h[1] + 0.08, h[2] + 0.17], [0.01, 0.01, 0.13], 0.004), MAT.steel);
  a.add(box(p, [h[0], h[1] + 0.04, h[2] + 0.03], [0.036, 0.045, 0.05], 0.016), MAT.metal);
  a.add(capsule(p, [h[0], h[1] + 0.01, h[2]], [h[0], h[1] - 0.085, h[2] - 0.05], 0.028), MAT.wood);
}

/** ผู้คุมเหล็ก: นักรบเกราะเหล็กครึ่งตัวถือปืนพกหนัก (ออกแบบเอง)
 *  หมวกเหล็กปิดหน้ามีช่องมองแนวนอน + สันหมวก + พู่สั้นสีแดงหม่น · เกราะอก + บ่าเกราะซ้อน 2 ชั้น
 *  เสื้อเกราะโซ่ใต้เกราะ กระโปรงโซ่ ผ้าคาดหน้า-หลัง ผ้าคลุมหลังสีเทาเข้ม ปลอกแขนเหล็ก ถุงมือหนัง
 *  สนับเข่า + รองเท้าเหล็ก · ตะเกียงเล็กแขวนเอวซ้าย (เป็นแสงจุดของตัว) */
export const ironWarden: Model<Pose> = (p0, ps) => {
  const { p, div } = posed(p0, ps, 0.85);
  const a = new Acc();
  const b = ps.bob, s = ps.swing * ps.stride;
  const knees = legs(a, p, ps, { hipY: 0.92, hipX: 0.105, r: 0.08, mat: MAT.chain, boot: MAT.steel, bootTop: 0.42 });
  for (const k of knees) a.addS(ellipsoid(p, [k[0], k[1], k[2] + 0.05], [0.07, 0.06, 0.05]), MAT.steel, 0.015);
  // ลำตัว: เสื้อโซ่ + เกราะอก (สันกลาง) + เกราะท้อง
  a.addS(ellipsoid(p, [0, 1.2 + b, 0], [0.17, 0.32, 0.125]), MAT.chain, 0.04);
  a.addS(ellipsoid(p, [0, 1.31 + b, 0.02], [0.188, 0.2, 0.138]), MAT.steel, 0.02);
  a.add(capsule(p, [0, 1.44 + b, 0.148], [0, 1.16 + b, 0.142], 0.013), MAT.steel);
  a.addS(ellipsoid(p, [0, 1.1 + b, 0.015], [0.172, 0.075, 0.13]), MAT.steel, 0.015);
  a.add(cylY(p, [0, 1.01 + b, 0], 0.168, 0.028, 0.01), MAT.leather);
  a.add(box(p, [0, 1.01 + b, 0.165], [0.034, 0.03, 0.014], 0.008), MAT.brass);
  // กระโปรงโซ่ + ผ้าคาดหน้า/หลัง (แกว่งตามก้าว)
  a.add(coatShell(p, [0, 1.02 + b, 0], [0, 0.6, 0], 0.17, 0.235, 0.03, 0.04, -s * 0.2), MAT.chain);
  const tf = rotX(p, -0.12 + s * 0.5, [0, 1.0 + b, 0]);
  a.add(box(tf, [0, 0.77 + b, 0.2], [0.075, 0.22, 0.012], 0.01), MAT.tabard);
  const tb = rotX(p, 0.12 + s * 0.5, [0, 1.0 + b, 0]);
  a.add(box(tb, [0, 0.77 + b, -0.2], [0.075, 0.22, 0.012], 0.01), MAT.tabard);
  // ผ้าคลุมหลัง (เฉพาะครึ่งหลัง) จากบ่าถึงน่อง
  a.add(Math.max(coatShell(p, [0, 1.5 + b, -0.03], [0, 0.42, -0.06], 0.22, 0.34, 0.03, 0, -s * 0.4), p[2] + 0.05), MAT.cloak);
  // คอเกราะ + บ่าเกราะซ้อน 2 ชั้น
  a.add(cylY(p, [0, 1.54 + b, 0], 0.088, 0.045, 0.02), MAT.steel);
  for (const sd of [-1, 1]) {
    a.addS(ellipsoid(p, [sd * 0.225, 1.47 + b, -0.005], [0.13, 0.09, 0.145]), MAT.steel, 0.015);
    a.add(ellipsoid(p, [sd * 0.262, 1.385 + b, 0], [0.105, 0.055, 0.125]), MAT.steel);
  }
  // หมวกเหล็กปิดหน้า: โดม + หน้ากากยื่น + ช่องมองมืด + สัน + พู่
  const hb = 1.7 + b;
  a.addS(ellipsoid(p, [0, hb + 0.025, -0.005], [0.128, 0.142, 0.138]), MAT.steel, 0.015);
  a.addS(ellipsoid(p, [0, hb - 0.03, 0.055], [0.108, 0.11, 0.1]), MAT.steel, 0.02);
  a.cut(box(p, [0, hb + 0.012, 0.17], [0.088, 0.013, 0.05]));
  a.add(box(p, [0, hb + 0.012, 0.1], [0.088, 0.013, 0.02]), MAT.hoodIn);
  a.add(capsule(p, [0, hb + 0.165, 0.09], [0, hb + 0.15, -0.13], 0.018), MAT.steel);
  a.addS(ellipsoid(p, [0, hb + 0.2, -0.07], [0.028, 0.05, 0.13]), MAT.tabard, 0.02);
  // แขน: เสื้อโซ่ + ปลอกแขนเหล็ก + สนับศอก + ถุงมือหนัง
  const c = ps.cast, sa = s * 0.6;
  const armor = (sh: V3, el: V3, hd: V3) => {
    arm(a, p, sh, el, hd, MAT.chain, MAT.leather, 0.066);
    a.add(capsule(p, lerp3(el, hd, 0.22), lerp3(el, hd, 0.78), 0.062), MAT.steel);
    a.add(sphere(p, el, 0.06), MAT.steel);
  };
  const lh: V3 = [-0.3, 0.95 + b + c * 0.55, 0.04 - sa * 1.4 + c * 0.38];
  armor([-0.25, 1.42 + b, -0.01], [-0.3, 1.17 + b + c * 0.22, -0.02 - sa + c * 0.2], lh);
  if (c > 0.6) a.add(sphere(p, [lh[0], lh[1] + 0.05, lh[2] + 0.13], 0.11 * c), MAT.glow);
  const hand: V3 = [0.22, 1.14 + b - ps.recoil * 0.1, 0.35];
  armor([0.25, 1.42 + b, -0.01], [0.3, 1.21 + b, 0.13], hand);
  heavyPistol(a, p, hand);
  lantern(a, p, [-0.29, 0.8 + b, 0.1]);
  a.d /= div;
  return a;
};

/** ผู้ร่ายคลุมเทา: นักเวทชุดคลุมยาวถึงพื้น ฮู้ดแหลมด้านหลัง ใบหน้าจมในเงา เห็นแค่ตาเรืองแสงฟ้าซีด
 *  ผ้าคลุมไหล่สีเข้ม เชือกคาดเอว + กระเป๋า + เครื่องรางทองเหลือง แขนเสื้อบานปลาย
 *  ถือปืนพกฝังผลึกเรืองแสงที่ปากลำกล้อง (ออกแบบเอง) */
export const greySeer: Model<Pose> = (p0, ps) => {
  const { p, div } = posed(p0, ps, 0.9);
  const a = new Acc();
  const b = ps.bob, s = ps.swing * ps.stride;
  legs(a, p, ps, { hipY: 0.94, hipX: 0.095, r: 0.07, mat: MAT.trousers, boot: MAT.leather, bootTop: 0.3 });
  // ลำตัว + ชุดคลุมยาว (ชายแกว่ง เปิดหน้าเล็กน้อยให้เห็นเท้าตอนก้าว)
  a.addS(ellipsoid(p, [0, 1.24 + b, 0], [0.165, 0.31, 0.125]), MAT.robe, 0.04);
  a.add(coatShell(p, [0, 1.5 + b, 0], [0, 0.1, -0.01], 0.18, 0.37, 0.035, 0.05, -s * 0.45), MAT.robe);
  // เชือกคาดเอว + ปลายเชือกห้อย + กระเป๋า + เครื่องราง
  a.add(cylY(p, [0, 1.03 + b, 0], 0.172, 0.018, 0.012), MAT.leather);
  a.add(capsule(p, [0.06, 1.02 + b, 0.16], [0.08 + s * 0.12, 0.72 + b, 0.2], 0.016), MAT.leather);
  a.add(box(p, [-0.14, 0.95 + b, 0.13], [0.05, 0.06, 0.035], 0.016), MAT.leather);
  a.add(cylY(rotX(p, Math.PI / 2, [0, 1.3 + b, 0.15]), [0, 1.3 + b, 0.15], 0.035, 0.01, 0.004), MAT.brass);
  // ผ้าคลุมไหล่ + ฮู้ด (ปลายแหลมไปหลัง)
  a.addS(ellipsoid(p, [0, 1.43 + b, -0.01], [0.275, 0.135, 0.205]), MAT.robeDark, 0.03);
  const hb = 1.75 + b;
  a.addS(ellipsoid(p, [0, hb + 0.03, -0.02], [0.142, 0.16, 0.158]), MAT.robeDark, 0.03);
  a.addS(cone(p, [0, hb + 0.09, -0.09], [0, hb + 0.0, -0.27], 0.085, 0.012), MAT.robeDark, 0.03);
  // ช่องเปิดฮู้ด → หน้าในเงา + ตาเรืองแสง
  a.cut(ellipsoid(p, [0, hb - 0.015, 0.13], [0.092, 0.115, 0.08]));
  a.add(ellipsoid(p, [0, hb - 0.02, 0.025], [0.098, 0.115, 0.1]), MAT.hoodIn);
  a.add(sphere(p, [-0.036, hb + 0.0, 0.112], 0.019), MAT.glass);
  a.add(sphere(p, [0.036, hb + 0.0, 0.112], 0.019), MAT.glass);
  // แขนเสื้อบานปลาย + มือ
  const c = ps.cast, sa = s * 0.6;
  const sleeve = (sh: V3, el: V3, hd: V3) => {
    arm(a, p, sh, el, hd, MAT.robe, MAT.skin, 0.058);
    a.add(cone(p, lerp3(el, hd, 0.2), lerp3(el, hd, 0.78), 0.066, 0.098), MAT.robe);
  };
  const lh: V3 = [-0.28, 0.98 + b + c * 0.55, 0.04 - sa * 1.4 + c * 0.38];
  sleeve([-0.24, 1.44 + b, -0.01], [-0.29, 1.19 + b + c * 0.22, -0.02 - sa + c * 0.2], lh);
  if (c > 0.6) a.add(sphere(p, [lh[0], lh[1] + 0.05, lh[2] + 0.13], 0.11 * c), MAT.glow);
  const hand: V3 = [0.21, 1.16 + b - ps.recoil * 0.1, 0.35];
  sleeve([0.24, 1.44 + b, -0.01], [0.29, 1.23 + b, 0.13], hand);
  pistol(a, p, hand);
  a.add(sphere(p, [hand[0], hand[1] + 0.04, hand[2] + 0.3], 0.03), MAT.glass);
  a.d /= div;
  return a;
};

/** วงแหวนแนวนอน (แกน y) */
function torusY(p: V3, c: V3, R: number, r: number) {
  return Math.hypot(Math.hypot(p[0] - c[0], p[2] - c[2]) - R, p[1] - c[1]) - r;
}
/** วงแหวนตั้ง (แกน z) */
function torusZ(p: V3, c: V3, R: number, r: number) {
  return Math.hypot(Math.hypot(p[0] - c[0], p[1] - c[1]) - R, p[2] - c[2]) - r;
}

/** ปืนยาวลำกล้องคู่ + พานท้ายไม้ (ชี้ +z จากมือ) */
function longGun(a: Acc, p: V3, h: V3) {
  for (const dx of [-0.018, 0.018]) a.add(capsule(p, [h[0] + dx, h[1] + 0.05, h[2] + 0.02], [h[0] + dx, h[1] + 0.05, h[2] + 0.42], 0.02), MAT.metal);
  a.add(box(p, [h[0], h[1] + 0.03, h[2] + 0.04], [0.035, 0.04, 0.08], 0.015), MAT.metal);
  a.add(cone(p, [h[0], h[1] + 0.0, h[2] - 0.02], [h[0], h[1] - 0.06, h[2] - 0.24], 0.032, 0.045), MAT.wood);
}

/** ปีกขนนก: กระดูกปีก 3 ข้อ + ขนคลุม + ขนปลาย 7 เส้นห้อยลงและแผ่ออก */
function wing(a: Acc, p: V3, sd: number, b: number) {
  const R: V3 = [sd * 0.12, 1.45 + b, -0.16], E: V3 = [sd * 0.34, 1.74 + b, -0.32], T: V3 = [sd * 0.56, 1.8 + b, -0.44];
  // กล่องครอบคร่าว ๆ: นอกกล่องคืนระยะถึงกล่อง +0.06 (ยังเกิน 0.01 แม้หารด้วยตัวบีบท่าล้ม 3.4 · ray ก้าวเข้ากล่องได้โดยไม่นับขอบกล่องเป็นผิว)
  const bx = sd * p[0];
  if (bx < -0.05 || p[1] < 0.6 + b || p[1] > 2.2 + b || p[2] > 0.05) { a.add(Math.max(-bx - 0.05, 0.6 + b - p[1], p[1] - 2.2 - b, p[2] - 0.05) + 0.06, MAT.feather); return; }
  a.addS(capsule(p, R, E, 0.05), MAT.feather, 0.03);
  a.addS(capsule(p, E, T, 0.04), MAT.feather, 0.03);
  a.addS(ellipsoid(p, lerp3(R, E, 0.6), [0.2, 0.13, 0.06]), MAT.feather, 0.04);
  a.addS(ellipsoid(p, lerp3(E, T, 0.5), [0.16, 0.1, 0.05]), MAT.feather, 0.04);
  for (let i = 0; i < 7; i++) {
    const t = i / 6;
    const o = t < 0.5 ? lerp3(R, E, t * 2) : lerp3(E, T, (t - 0.5) * 2);
    const L = 0.42 + 0.48 * t;
    const tip: V3 = [o[0] + sd * (0.02 + 0.16 * t * t), o[1] - L, o[2] - 0.08];
    a.addS(cone(p, o, tip, 0.055, 0.018), MAT.feather, 0.025);
  }
  a.addS(cone(p, T, [T[0] + sd * 0.1, T[1] - 0.72, T[2] - 0.06], 0.045, 0.015), MAT.feather, 0.02);
}

/** ผู้พิทักษ์ปีกขาว: เกราะขาวขอบทองทั้งตัว ปีกขนนกใหญ่ วงแหวนเรืองแสงเหนือหัว
 *  หมวกปิดหน้าช่องมองรูปตัว T + ปีกเล็กทองข้างหมวก ผ้าคาดหน้ายาวขาวขอบทอง ผ้าคลุมยาวถึงพื้น ถือปืนยาวลำกล้องคู่ */
export const wingedPaladin: Model<Pose> = (p0, ps) => {
  const { p, div } = posed(p0, ps, 0.85);
  const a = new Acc();
  const b = ps.bob, s = ps.swing * ps.stride;
  const knees = legs(a, p, ps, { hipY: 0.92, hipX: 0.105, r: 0.082, mat: MAT.ivory, boot: MAT.ivory, bootTop: 0.44 });
  for (const k of knees) a.addS(ellipsoid(p, [k[0], k[1], k[2] + 0.05], [0.072, 0.065, 0.05]), MAT.gold, 0.015);
  a.addS(ellipsoid(p, [0, 1.2 + b, 0], [0.17, 0.32, 0.125]), MAT.ivory, 0.04);
  a.addS(ellipsoid(p, [0, 1.31 + b, 0.02], [0.19, 0.2, 0.14]), MAT.ivory, 0.02);
  a.add(box(p, [0, 1.33 + b, 0.158], [0.016, 0.075, 0.012], 0.006), MAT.gold);
  a.add(box(p, [0, 1.37 + b, 0.155], [0.06, 0.014, 0.012], 0.006), MAT.gold);
  a.add(cylY(p, [0, 1.06 + b, 0], 0.175, 0.03, 0.012), MAT.gold);
  a.add(coatShell(p, [0, 1.06 + b, 0], [0, 0.66, 0], 0.17, 0.23, 0.03, 0.05, -s * 0.2), MAT.ivory);
  // ผ้าคาดหน้ายาว: ขอบทอง (ชิ้นหลังใหญ่กว่า) + ผืนขาว
  const tf = rotX(p, -0.1 + s * 0.45, [0, 1.04 + b, 0]);
  a.add(box(tf, [0, 0.66 + b, 0.2], [0.1, 0.39, 0.008], 0.008), MAT.gold);
  a.add(box(tf, [0, 0.67 + b, 0.21], [0.082, 0.37, 0.01], 0.008), MAT.ivory);
  // ผ้าคลุมยาวถึงพื้น (ครึ่งหลัง)
  a.add(Math.max(coatShell(p, [0, 1.5 + b, -0.03], [0, 0.1, -0.1], 0.22, 0.4, 0.03, 0, -s * 0.4), p[2] + 0.04), MAT.ivory);
  a.add(cylY(p, [0, 1.54 + b, 0], 0.09, 0.045, 0.02), MAT.gold);
  for (const sd of [-1, 1]) {
    a.add(ellipsoid(p, [sd * 0.235, 1.455 + b, -0.005], [0.145, 0.06, 0.158]), MAT.gold);
    a.addS(ellipsoid(p, [sd * 0.225, 1.48 + b, -0.005], [0.13, 0.088, 0.145]), MAT.ivory, 0.01);
    wing(a, p, sd, b);
  }
  const hb = 1.7 + b;
  a.addS(ellipsoid(p, [0, hb + 0.025, -0.005], [0.128, 0.145, 0.138]), MAT.ivory, 0.015);
  a.addS(ellipsoid(p, [0, hb - 0.03, 0.055], [0.108, 0.11, 0.1]), MAT.ivory, 0.02);
  a.cut(box(p, [0, hb + 0.012, 0.17], [0.085, 0.013, 0.05]));
  a.cut(box(p, [0, hb - 0.04, 0.17], [0.014, 0.06, 0.05]));
  a.add(box(p, [0, hb - 0.01, 0.1], [0.085, 0.07, 0.02]), MAT.hoodIn);
  for (const sd of [-1, 1]) a.add(cone(p, [sd * 0.12, hb + 0.04, -0.02], [sd * 0.19, hb + 0.17, -0.12], 0.03, 0.008), MAT.gold);
  a.add(torusY(p, [0, hb + 0.26, -0.03], 0.12, 0.016), MAT.glow);
  const c = ps.cast, sa = s * 0.6;
  const armor = (sh: V3, el: V3, hd: V3) => {
    arm(a, p, sh, el, hd, MAT.ivory, MAT.ivory, 0.068);
    a.add(sphere(p, el, 0.062), MAT.gold);
  };
  const lh: V3 = [-0.3, 0.95 + b + c * 0.55, 0.04 - sa * 1.4 + c * 0.38];
  armor([-0.25, 1.42 + b, -0.01], [-0.3, 1.17 + b + c * 0.22, -0.02 - sa + c * 0.2], lh);
  if (c > 0.6) a.add(sphere(p, [lh[0], lh[1] + 0.05, lh[2] + 0.13], 0.11 * c), MAT.glow);
  const hand: V3 = [0.22, 1.12 + b - ps.recoil * 0.1, 0.3];
  armor([0.25, 1.42 + b, -0.01], [0.3, 1.2 + b, 0.1], hand);
  longGun(a, p, hand);
  a.d /= div;
  return a;
};

/** มือปืนหมวกปีกกว้าง: หมวกปีกกว้างประดับขนนก ผมยาวมัดหาง เสื้อเชิ้ตขาวแขนพอง เสื้อกั๊กเข้มกระดุมทอง
 *  สายคาดอกเฉียง ผ้าคลุมไหล่ซ้าย ชายเสื้อโค้ตยาวเปิดหน้า บูตหนังสูงพับขอบ ปืนพกในมือ + ปืนสำรองที่เอว */
export const duelist: Model<Pose> = (p0, ps) => {
  const { p, div } = posed(p0, ps, 0.85);
  const a = new Acc();
  const b = ps.bob, s = ps.swing * ps.stride;
  const knees = legs(a, p, ps, { hipY: 0.93, hipX: 0.098, r: 0.07, mat: MAT.trousers, boot: MAT.leather, bootTop: 0.56 });
  for (const k of knees) a.addS(cone(p, [k[0], k[1] - 0.06, k[2] - 0.01], [k[0], k[1] - 0.13, k[2] - 0.02], 0.088, 0.078), MAT.leather, 0.01);
  a.addS(ellipsoid(p, [0, 1.22 + b, 0], [0.16, 0.31, 0.12]), MAT.shirt, 0.04);
  a.addS(ellipsoid(p, [0, 1.2 + b, 0.008], [0.168, 0.25, 0.128]), MAT.vest, 0.01);
  for (let i = 0; i < 4; i++) a.add(sphere(p, [0, 1.36 + b - i * 0.08, 0.138], 0.014), MAT.gold);
  a.add(cylY(p, [0, 1.01 + b, 0], 0.165, 0.028, 0.01), MAT.leather);
  a.add(box(p, [0, 1.01 + b, 0.163], [0.03, 0.028, 0.012], 0.008), MAT.brass);
  a.add(capsule(p, [-0.14, 1.46 + b, 0.11], [0.15, 1.04 + b, 0.135], 0.022), MAT.leather);
  a.add(capsule(p, [-0.14, 1.46 + b, -0.11], [0.15, 1.04 + b, -0.12], 0.022), MAT.leather);
  // ปืนสำรองในซองที่เอวซ้าย
  a.add(box(p, [-0.19, 0.93 + b, 0.06], [0.035, 0.08, 0.04], 0.015), MAT.leather);
  a.add(capsule(p, [-0.19, 1.02 + b, 0.04], [-0.19, 1.08 + b, 0.0], 0.022), MAT.wood);
  a.add(coatShell(p, [0, 1.12 + b, 0], [0, 0.5, -0.02], 0.17, 0.27, 0.025, 0.13, -s * 0.35), MAT.vest);
  // ผ้าคลุมไหล่ซ้าย
  a.add(Math.max(coatShell(p, [0, 1.52 + b, -0.02], [0, 0.98 + b, -0.06], 0.215, 0.3, 0.025, 0, -s * 0.2), p[0] - 0.05), MAT.cloak);
  a.addS(capsule(p, [0, 1.48 + b, 0], [0, 1.6 + b, 0.01], 0.05), MAT.skin, 0.02);
  a.addS(ellipsoid(p, [0, 1.52 + b, 0.03], [0.09, 0.05, 0.09]), MAT.shirt, 0.02);
  const hb = 1.69 + b;
  a.addS(ellipsoid(p, [0, hb, 0.01], [0.1, 0.122, 0.112]), MAT.skin, 0.02);
  a.add(sphere(p, [0, hb - 0.015, 0.12], 0.02), MAT.skin);
  a.addS(ellipsoid(p, [0, hb + 0.03, -0.03], [0.114, 0.115, 0.108]), MAT.hair, 0.02);
  for (const sd of [-1, 1]) a.addS(capsule(p, [sd * 0.085, hb + 0.02, 0.03], [sd * 0.1, hb - 0.12, 0.02], 0.03), MAT.hair, 0.02);
  a.addS(cone(p, [0, hb - 0.02, -0.1], [s * 0.1, hb - 0.42, -0.16], 0.045, 0.025), MAT.hair, 0.02);
  // หมวกปีกกว้างเชิดซ้าย + แถบทอง + ขนนก
  const hp = rotX(p, -0.18, [0, hb + 0.12, -0.02]);
  a.add(cylY(hp, [0, hb + 0.11, -0.02], 0.235, 0.011, 0.01), MAT.hat);
  a.addS(cylY(hp, [0, hb + 0.185, -0.025], 0.11, 0.075, 0.045), MAT.hat, 0.025);
  a.add(cylY(hp, [0, hb + 0.135, -0.025], 0.116, 0.016), MAT.gold);
  a.addS(cone(hp, [0.1, hb + 0.16, 0.0], [0.2, hb + 0.3, -0.22], 0.035, 0.012), MAT.feather, 0.03);
  a.addS(cone(hp, [0.2, hb + 0.3, -0.22], [0.16, hb + 0.24, -0.36], 0.014, 0.006), MAT.feather, 0.02);
  const c = ps.cast, sa = s * 0.6;
  const lh: V3 = [-0.28, 0.94 + b + c * 0.55, 0.04 - sa * 1.4 + c * 0.38];
  arm(a, p, [-0.23, 1.42 + b, -0.01], [-0.28, 1.16 + b + c * 0.22, -0.02 - sa + c * 0.2], lh, MAT.shirt, MAT.leather, 0.07);
  if (c > 0.6) a.add(sphere(p, [lh[0], lh[1] + 0.05, lh[2] + 0.13], 0.11 * c), MAT.glow);
  const hand: V3 = [0.22, 1.14 + b - ps.recoil * 0.1, 0.35];
  arm(a, p, [0.23, 1.42 + b, -0.01], [0.28, 1.21 + b, 0.13], hand, MAT.shirt, MAT.leather, 0.07);
  heavyPistol(a, p, hand);
  a.d /= div;
  return a;
};

/** นักบวชผมยาว: ชุดยาวสีงาช้างบานถึงพื้นขอบทอง ผ้าคลุมไหล่ คอตั้งทอง แขนเสื้อบาน
 *  ผมยาวสีเงินถึงเข่า มงกุฎวงทอง · ถือคทาสูงหัววงแหวนทองฝังผลึกเรืองแสง */
export const silverPriestess: Model<Pose> = (p0, ps) => {
  const { p, div } = posed(p0, ps, 0.9);
  const a = new Acc();
  const b = ps.bob, s = ps.swing * ps.stride;
  legs(a, p, ps, { hipY: 0.92, hipX: 0.09, r: 0.065, mat: MAT.ivory, boot: MAT.ivory, bootTop: 0.25 });
  a.addS(ellipsoid(p, [0, 1.22 + b, 0], [0.15, 0.3, 0.115]), MAT.ivory, 0.04);
  a.add(ellipsoid(p, [0, 1.3 + b, 0.06], [0.06, 0.12, 0.07]), MAT.gold);
  a.add(cylY(p, [0, 1.06 + b, 0], 0.158, 0.022, 0.01), MAT.gold);
  const hem = -s * 0.45;
  a.add(coatShell(p, [0, 1.06 + b, 0], [0, 0.04, 0], 0.16, 0.43, 0.035, 0.03, hem), MAT.ivory);
  a.add(Math.max(coatShell(p, [0, 1.06 + b, 0], [0, 0.04, 0], 0.166, 0.437, 0.045, 0.03, hem), p[1] - 0.17), MAT.gold);
  a.addS(ellipsoid(p, [0, 1.43 + b, -0.01], [0.26, 0.13, 0.2]), MAT.ivory, 0.03);
  a.add(cylY(p, [0, 1.55 + b, -0.01], 0.1, 0.05, 0.02), MAT.gold);
  const hb = 1.71 + b;
  a.addS(capsule(p, [0, 1.5 + b, 0], [0, 1.62 + b, 0.01], 0.045), MAT.skin, 0.02);
  a.addS(ellipsoid(p, [0, hb, 0.01], [0.098, 0.12, 0.108]), MAT.skin, 0.02);
  a.addS(ellipsoid(p, [0, hb + 0.03, -0.03], [0.115, 0.12, 0.112]), MAT.hair, 0.02);
  // ผมยาว: ก้อนหลัง + สายผมสองข้างหน้า + ผมยาวด้านหลังถึงเข่า
  for (const sd of [-1, 1]) {
    a.addS(cone(p, [sd * 0.09, hb, 0.02], [sd * 0.11, 1.28 + b, 0.08], 0.035, 0.025), MAT.hair, 0.02);
    a.addS(cone(p, [sd * 0.08, hb - 0.02, -0.08], [sd * 0.17 + s * 0.06, 0.62, -0.2], 0.075, 0.05), MAT.hair, 0.04);
  }
  a.addS(cone(p, [0, hb - 0.02, -0.1], [s * 0.08, 0.58, -0.22], 0.08, 0.055), MAT.hair, 0.04);
  a.add(torusY(p, [0, hb + 0.08, -0.01], 0.112, 0.012), MAT.gold);
  a.add(cone(p, [0, hb + 0.08, 0.11], [0, hb + 0.17, 0.1], 0.02, 0.006), MAT.gold);
  const c = ps.cast, sa = s * 0.5;
  const sleeve = (sh: V3, el: V3, hd: V3) => {
    arm(a, p, sh, el, hd, MAT.ivory, MAT.skin, 0.055);
    a.add(cone(p, lerp3(el, hd, 0.15), lerp3(el, hd, 0.75), 0.064, 0.11), MAT.ivory);
  };
  const lh: V3 = [-0.28, 0.98 + b + c * 0.55, 0.04 - sa * 1.4 + c * 0.38];
  sleeve([-0.22, 1.44 + b, -0.01], [-0.28, 1.19 + b + c * 0.22, -0.02 - sa + c * 0.2], lh);
  if (c > 0.6) a.add(sphere(p, [lh[0], lh[1] + 0.05, lh[2] + 0.13], 0.11 * c), MAT.glow);
  // คทาตั้งในมือขวา (เอียงไปหน้าตอนโดนยิง)
  const hand: V3 = [0.27, 1.12 + b - ps.recoil * 0.06, 0.12];
  sleeve([0.22, 1.44 + b, -0.01], [0.3, 1.22 + b, 0.04], hand);
  const top: V3 = [0.27, 2.12 + b, 0.1 + ps.recoil * 0.1];
  a.add(capsule(p, [0.27, 0.06 + b, 0.13], top, 0.02), MAT.ivory);
  a.add(sphere(p, [0.27, 1.6 + b, 0.115], 0.03), MAT.gold);
  a.add(torusZ(p, [top[0], top[1] + 0.1, top[2]], 0.09, 0.018), MAT.gold);
  a.add(cone(p, [top[0], top[1] + 0.19, top[2]], [top[0], top[1] + 0.3, top[2]], 0.025, 0.004), MAT.gold);
  a.add(sphere(p, [top[0], top[1] + 0.1, top[2]], 0.045), MAT.glass);
  a.d /= div;
  return a;
};

/** ผู้ล่าคลุมฮู้ด: ผ้าคลุมยาวสีเข้มชายขาดรุ่ย ฮู้ดลึกเห็นแค่คาง เสื้อเกราะโซ่ เชือกคาดเอว
 *  กระบอกลูกธนูที่หลัง บูตพันผ้า · แหวนเรืองแสงที่มือซ้าย ปืนพกในมือขวา */
export const hoodedHunter: Model<Pose> = (p0, ps) => {
  const { p, div } = posed(p0, ps, 0.85);
  const a = new Acc();
  const b = ps.bob, s = ps.swing * ps.stride;
  const knees = legs(a, p, ps, { hipY: 0.93, hipX: 0.1, r: 0.072, mat: MAT.trousers, boot: MAT.leather, bootTop: 0.48 });
  for (const k of knees) for (let i = 0; i < 3; i++) a.add(cylY(p, [k[0], 0.24 + i * 0.09, k[2] - 0.1 + i * 0.05], 0.078, 0.012, 0.005), MAT.robe);
  a.addS(ellipsoid(p, [0, 1.22 + b, 0], [0.165, 0.31, 0.122]), MAT.chain, 0.04);
  a.add(coatShell(p, [0, 1.06 + b, 0], [0, 0.72, 0], 0.165, 0.21, 0.025, 0.05, -s * 0.2), MAT.chain);
  a.add(cylY(p, [0, 1.03 + b, 0], 0.17, 0.02, 0.012), MAT.robe);
  a.add(box(p, [0.12, 0.96 + b, 0.12], [0.045, 0.055, 0.03], 0.015), MAT.leather);
  // ผ้าคลุมยาวเปิดหน้า ชายขาดเป็นแฉก
  const rag = 0.3 + 0.07 * Math.sin(Math.atan2(p[0], p[2]) * 9) + 0.03 * Math.sin(Math.atan2(p[0], p[2]) * 23);
  a.add(Math.max(coatShell(p, [0, 1.52 + b, -0.01], [0, 0.18, -0.06], 0.21, 0.36, 0.03, 0.13, -s * 0.45), rag - p[1]), MAT.cloak);
  // กระบอกลูกธนู
  const q0: V3 = [0.1, 1.12 + b, -0.2], q1: V3 = [-0.06, 1.55 + b, -0.24];
  a.add(capsule(p, q0, q1, 0.05), MAT.leather);
  for (let i = 0; i < 3; i++) a.add(cone(p, [q1[0] + (i - 1) * 0.025, q1[1], q1[2]], [q1[0] - 0.04 + (i - 1) * 0.03, q1[1] + 0.12, q1[2] - 0.01], 0.022, 0.012), MAT.feather);
  a.addS(ellipsoid(p, [0, 1.43 + b, -0.01], [0.27, 0.13, 0.2]), MAT.cloak, 0.03);
  const hb = 1.72 + b;
  a.addS(ellipsoid(p, [0, hb + 0.03, -0.02], [0.14, 0.16, 0.155]), MAT.cloak, 0.03);
  a.addS(cone(p, [0, hb + 0.06, -0.1], [0, hb - 0.12, -0.24], 0.09, 0.03), MAT.cloak, 0.04);
  a.cut(ellipsoid(p, [0, hb - 0.015, 0.13], [0.09, 0.115, 0.08]));
  a.add(ellipsoid(p, [0, hb + 0.01, 0.02], [0.096, 0.1, 0.1]), MAT.hoodIn);
  a.addS(ellipsoid(p, [0, hb - 0.07, 0.045], [0.07, 0.05, 0.07]), MAT.skin, 0.02);
  const c = ps.cast, sa = s * 0.6;
  const lh: V3 = [-0.28, 0.95 + b + c * 0.55, 0.04 - sa * 1.4 + c * 0.38];
  arm(a, p, [-0.23, 1.43 + b, -0.01], [-0.28, 1.17 + b + c * 0.22, -0.02 - sa + c * 0.2], lh, MAT.cloak, MAT.leather, 0.064);
  a.add(sphere(p, [lh[0] + 0.03, lh[1] - 0.02, lh[2] + 0.05], 0.022), MAT.glass);
  if (c > 0.6) a.add(sphere(p, [lh[0], lh[1] + 0.05, lh[2] + 0.13], 0.11 * c), MAT.glow);
  const hand: V3 = [0.21, 1.14 + b - ps.recoil * 0.1, 0.35];
  arm(a, p, [0.23, 1.43 + b, -0.01], [0.28, 1.22 + b, 0.13], hand, MAT.cloak, MAT.leather, 0.064);
  pistol(a, p, hand);
  a.d /= div;
  return a;
};

/** จอมเวทคลุมดำ (จากชีตอ้างอิงที่ผู้ใช้ส่งมา): ฮู้ดแหลมสีถ่าน เห็นหน้าครึ่งล่าง ชุดคลุมยาวชายขาดรุ่ยถึงน่อง
 *  บ่าหนังซ้อนชั้น + ผ้าคลุมไหล่ขาด เหรียญตราบนอก เข็มขัด 2 เส้น + กระเป๋ารอบเอว ผ้าคาดหน้า
 *  เป้สะพายหลังมีม้วนผ้าห่ม ปลอกแขนหนัง กางเกงหนัง บูตพันผ้า · คทาบิดสูงหัวกรงเล็บหุ้มผลึกเรืองแสง */
export const ashSorcerer: Model<Pose> = (p0, ps) => {
  const { p, div } = posed(p0, ps, 0.88);
  const a = new Acc();
  const b = ps.bob, s = ps.swing * ps.stride;
  const knees = legs(a, p, ps, { hipY: 0.93, hipX: 0.102, r: 0.074, mat: MAT.trousers, boot: MAT.leatherDark, bootTop: 0.46 });
  for (const k of knees) for (let i = 0; i < 3; i++) a.add(cylY(p, [k[0], 0.22 + i * 0.085, k[2] - 0.11 + i * 0.05], 0.08, 0.011, 0.005), MAT.leather);
  // ลำตัว + ชุดคลุมยาวเปิดหน้า ชายขาดเป็นแฉก
  a.addS(ellipsoid(p, [0, 1.22 + b, 0], [0.168, 0.31, 0.125]), MAT.robeBlack, 0.04);
  const ang = Math.atan2(p[0], p[2]);
  const rag = 0.34 + 0.08 * Math.sin(ang * 7 + 0.6) + 0.04 * Math.sin(ang * 19);
  a.add(Math.max(coatShell(p, [0, 1.5 + b, -0.01], [0, 0.2, -0.05], 0.2, 0.34, 0.032, 0.11, -s * 0.45), rag - p[1]), MAT.robeBlack);
  // ผ้าคาดหน้าห้อยจากเข็มขัด (ปลายขาด)
  const tf = rotX(p, -0.08 + s * 0.4, [0, 1.0 + b, 0]);
  a.add(Math.max(box(tf, [0, 0.74 + b, 0.17], [0.07, 0.26, 0.01], 0.008), 0.5 + b + 0.04 * Math.sin(p[0] * 60) - tf[1]), MAT.robeBlack);
  // เข็มขัด 2 เส้น (เส้นล่างเอียงลงหน้า) + กระเป๋ารอบเอว
  a.add(cylY(p, [0, 1.05 + b, 0], 0.172, 0.025, 0.01), MAT.leather);
  a.add(cylY(rotX(p, 0.22, [0, 0.98 + b, 0]), [0, 0.97 + b, 0], 0.182, 0.022, 0.01), MAT.leatherDark);
  a.add(box(p, [0, 1.05 + b, 0.172], [0.028, 0.026, 0.012], 0.007), MAT.brass);
  for (const [x, z, w] of [[-0.15, 0.1, 0.05], [0.16, 0.09, 0.045], [-0.19, -0.04, 0.04], [0.2, -0.06, 0.04]] as const)
    a.add(box(p, [x, 0.92 + b, z], [w, 0.06, 0.035], 0.016), MAT.leather);
  // เหรียญตราบนอก 3 อัน
  for (const [x, y, r] of [[-0.075, 1.36, 0.036], [0.075, 1.36, 0.036], [0, 1.22, 0.03]] as const) {
    const z = 0.13 + (y > 1.3 ? 0.005 : 0.0);
    a.add(cylY(rotX(p, Math.PI / 2, [x, y + b, z]), [x, y + b, z], r, 0.008, 0.004), MAT.metal);
    a.add(sphere(p, [x, y + b, z + 0.012], r * 0.35), MAT.brass);
  }
  // บ่าหนังซ้อน 2 ชั้น + ผ้าคลุมไหล่ขาด
  for (const sd of [-1, 1]) {
    a.addS(ellipsoid(p, [sd * 0.215, 1.46 + b, -0.01], [0.125, 0.085, 0.14]), MAT.leatherDark, 0.015);
    a.add(ellipsoid(p, [sd * 0.25, 1.38 + b, 0], [0.1, 0.055, 0.12]), MAT.leatherDark);
  }
  a.add(Math.max(coatShell(p, [0, 1.56 + b, -0.01], [0, 1.2 + b, -0.03], 0.15, 0.3, 0.025, 0, 0), 1.24 + b + 0.05 * Math.sin(ang * 9) - p[1]), MAT.robeBlack);
  // เป้หลัง + ม้วนผ้าห่มด้านบน
  a.add(box(p, [0, 1.27 + b, -0.215], [0.13, 0.16, 0.075], 0.035), MAT.leather);
  a.add(box(p, [0, 1.2 + b, -0.29], [0.08, 0.06, 0.012], 0.01), MAT.leatherDark);
  a.add(capsule(p, [-0.16, 1.47 + b, -0.22], [0.16, 1.47 + b, -0.22], 0.055), MAT.cloth);
  // ฮู้ดแหลม + หน้าครึ่งล่าง (ครึ่งบนจมในเงา)
  const hb = 1.72 + b;
  a.addS(ellipsoid(p, [0, hb + 0.03, -0.02], [0.142, 0.158, 0.155]), MAT.robeBlack, 0.03);
  a.addS(cone(p, [0, hb + 0.1, -0.05], [0, hb + 0.25, -0.12], 0.08, 0.012), MAT.robeBlack, 0.04);
  a.cut(ellipsoid(p, [0, hb - 0.02, 0.135], [0.088, 0.115, 0.08]));
  a.add(ellipsoid(p, [0, hb + 0.02, 0.03], [0.094, 0.1, 0.1]), MAT.hoodIn);
  a.addS(ellipsoid(p, [0, hb - 0.055, 0.045], [0.075, 0.075, 0.075]), MAT.skin, 0.02);
  a.add(sphere(p, [0, hb - 0.03, 0.12], 0.018), MAT.skin);
  // แขน: แขนเสื้อดำ + ปลอกแขนหนัง + มือ
  const c = ps.cast, sa = s * 0.55;
  const limb = (sh: V3, el: V3, hd: V3) => {
    arm(a, p, sh, el, hd, MAT.robeBlack, MAT.skin, 0.064);
    a.add(capsule(p, lerp3(el, hd, 0.25), lerp3(el, hd, 0.8), 0.058), MAT.leatherDark);
  };
  const lh: V3 = [-0.29, 0.96 + b + c * 0.55, 0.04 - sa * 1.4 + c * 0.38];
  limb([-0.24, 1.43 + b, -0.01], [-0.29, 1.18 + b + c * 0.22, -0.02 - sa + c * 0.2], lh);
  if (c > 0.6) a.add(sphere(p, [lh[0], lh[1] + 0.05, lh[2] + 0.13], 0.11 * c), MAT.glow);
  // คทาบิดในมือขวา: ด้ามเกลียว + หัวกรงเล็บ 4 นิ้วหุ้มผลึก
  const hand: V3 = [0.28, 1.12 + b - ps.recoil * 0.06, 0.13];
  limb([0.24, 1.43 + b, -0.01], [0.3, 1.22 + b, 0.05], hand);
  const top: V3 = [0.28, 2.08 + b, 0.11 + ps.recoil * 0.1];
  a.add(capsule(p, [0.28, 0.04 + b, 0.135], top, 0.02), MAT.leatherDark);
  for (let i = 0; i < 8; i++) a.add(sphere(p, lerp3([0.28, 0.2 + b, 0.133], top, i / 8 + 0.06), 0.026), MAT.leatherDark);
  a.add(ellipsoid(p, [top[0], top[1] + 0.13, top[2]], [0.035, 0.085, 0.035]), MAT.glass);
  for (let i = 0; i < 4; i++) {
    const t = (i * Math.PI) / 2 + 0.4, ox = Math.cos(t) * 0.055, oz = Math.sin(t) * 0.055;
    a.add(cone(p, [top[0], top[1], top[2]], [top[0] + ox, top[1] + 0.12, top[2] + oz], 0.016, 0.01), MAT.metal);
    a.add(cone(p, [top[0] + ox, top[1] + 0.12, top[2] + oz], [top[0] + ox * 0.3, top[1] + 0.25, top[2] + oz * 0.3], 0.01, 0.003), MAT.metal);
  }
  a.d /= div;
  return a;
};

// ---------- ยิง ray ----------
/**
 * ภาพฉายแบบ oblique (decisions.md D12): พื้นไม่ย่อ (ตรงกับหญ้า/ผังแบบ top-down) ความสูงยกขึ้นบนจอ ×H_SCALE
 * จอ: sx = x, sy(ลง) = z − H_SCALE·y  → ray วิ่งทิศ (0, −1, −H_SCALE) เห็นทั้งด้านบนและด้านหน้า
 */
export const H_SCALE = 0.6;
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
  return markEdges(cells, grid.cols);
}

/**
 * เส้นขอบด้านใน: เทียบเซลล์ข้างเคียง 4 ทิศบนจอ — ถ้าเพื่อนบ้านอยู่ใกล้กล้องกว่าชัดเจน (แขนบังลำตัว, ปีกหลังตัว)
 * เซลล์ที่อยู่ไกลกว่าได้ e = 1 · ถ้าแค่ต่างวัสดุ (ขอบทองบนเกราะขาว, เข็มขัด) ได้ e = 0.45
 * ความลึกตามแนว ray: ยิ่ง h + H_SCALE·gz มาก ยิ่งใกล้กล้อง
 */
export function markEdges(cells: Frame, cols: number): Frame {
  const idx = new Map<number, MicroCell>();
  for (const c of cells) idx.set(c.iy * cols + c.ix, c);
  for (const c of cells) {
    const k = c.h + H_SCALE * c.gz;
    let e = 0;
    for (const [dx, dy] of [[1, 0], [-1, 0], [0, 1], [0, -1]] as const) {
      const n = idx.get((c.iy + dy) * cols + c.ix + dx);
      if (!n) continue;
      if (n.h + H_SCALE * n.gz - k > 0.32) { e = 1; break; }
      if (n.mat !== c.mat && n.mat > c.mat) e = Math.max(e, 0.45);
    }
    c.e = e;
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
