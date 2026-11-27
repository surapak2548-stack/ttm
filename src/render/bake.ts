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
  // วัสดุตัวละคร (ฉบับละเอียด): สีต่างกันชัดให้อ่านรูปร่างออกแม้ตัวเล็ก
  coat: 12, mantle: 13, shirt: 14, scarf: 15, leather: 16, hair: 17, trousers: 18, olive: 19, mask: 20, brass: 21, glove: 22, hat: 23,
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
/** กริดตัวละคร: x ∈ [-2.88, 2.88] (ปืนชี้ข้างยาว ~2.4), y จาก +1.0 ขึ้นไปถึง −7.0 (ลบ = ขึ้นบนจอ) · ไมโครเซลล์ละเอียดขึ้น ~1.8× จากรุ่นแรก */
export const CHAR_GRID: Grid = { x0: -2.88, y0: 1.0, cols: 49, rows: 51, pw: 0.12, ph: 0.16 };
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
function legs(a: Acc, p: V3, ps: Pose, o: { hipY: number; hipX: number; r: number; mat: Mat; boot: Mat; bootTop: number }) {
  const s = ps.swing * ps.stride, b = ps.bob;
  for (const side of [-1, 1]) {
    const sw = side < 0 ? s : -s;
    const lift = Math.max(0, side < 0 ? ps.swing : -ps.swing) * 0.12;
    const x = side * o.hipX;
    const hip: V3 = [x, o.hipY + b, 0];
    const ankle: V3 = [x + side * 0.01, 0.14 + lift, sw + 0.01];
    const knee: V3 = [x + side * 0.015, (hip[1] + ankle[1]) / 2 + 0.03, sw * 0.5 + 0.05 + lift * 0.7];
    a.addS(capsule(p, hip, knee, o.r), o.mat, 0.03);
    a.addS(capsule(p, knee, ankle, o.r * 0.85), o.mat, 0.02);
    a.addS(cone(p, [ankle[0], 0.09 + lift, ankle[2]], [ankle[0], o.bootTop + lift, ankle[2] - 0.01], o.r * 0.95, o.r * 1.05), o.boot, 0.02);
    a.addS(box(p, [ankle[0], 0.05 + lift, ankle[2] + 0.065], [0.06, 0.05, 0.12], 0.04), o.boot, 0.03);
  }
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

/** ผู้ถือตะเกียง: ผู้เฝ้าสุสานถือปืนพก — หมวกปีกกว้างเชิดหน้า ผมเงิน ผ้าพันคอมัสตาร์ด
 *  เสื้อโค้ตยาวสีแดงเลือดหมูเปิดหน้า + ผ้าคลุมไหล่ เสื้อเชิ้ตครีม เข็มขัดหนัง ตะเกียงที่เอวซ้าย บูตหนัง */
export const lanternBearer: Model<Pose> = (p0, ps) => {
  const { p, div } = posed(p0, ps, 0.8);
  const a = new Acc();
  const b = ps.bob, s = ps.swing * ps.stride;
  legs(a, p, ps, { hipY: 0.92, hipX: 0.1, r: 0.075, mat: MAT.trousers, boot: MAT.leather, bootTop: 0.36 });
  // ลำตัว: เสื้อเชิ้ตครีม + สะโพก
  a.addS(ellipsoid(p, [0, 1.22 + b, 0], [0.165, 0.3, 0.12]), MAT.shirt, 0.04);
  a.addS(ellipsoid(p, [0, 0.94 + b, 0], [0.15, 0.12, 0.11]), MAT.trousers, 0.04);
  a.add(cylY(p, [0, 0.97 + b, 0], 0.158, 0.03, 0.01), MAT.leather);
  a.add(box(p, [0, 0.97 + b, 0.15], [0.035, 0.03, 0.016], 0.008), MAT.brass);
  // เสื้อโค้ตยาว (ชายแกว่งตามก้าว) + ผ้าคลุมไหล่
  a.add(coatShell(p, [0, 1.47 + b, -0.01], [0, 0.42, -0.03], 0.2, 0.34, 0.035, 0.1, -s * 0.35), MAT.coat);
  a.addS(ellipsoid(p, [0, 1.42 + b, -0.02], [0.29, 0.12, 0.2]), MAT.mantle, 0.03);
  // คอ + ผ้าพันคอ (ชายผ้าห้อยหน้า แกว่งตามก้าว)
  a.addS(capsule(p, [0, 1.48 + b, 0], [0, 1.6 + b, 0.01], 0.055), MAT.skin, 0.02);
  a.addS(ellipsoid(p, [0, 1.535 + b, 0.02], [0.13, 0.055, 0.12]), MAT.scarf, 0.03);
  a.add(capsule(p, [0.06, 1.5 + b, 0.12], [0.09 + s * 0.15, 1.3 + b, 0.16], 0.035), MAT.scarf);
  // หัว: หน้า + จมูก + ผมเงินประบ่า
  const hb = 1.69 + b;
  a.addS(ellipsoid(p, [0, hb, 0.01], [0.105, 0.125, 0.115]), MAT.skin, 0.02);
  a.add(sphere(p, [0, hb - 0.015, 0.125], 0.022), MAT.skin);
  a.addS(ellipsoid(p, [0, hb + 0.025, -0.035], [0.118, 0.12, 0.11]), MAT.hair, 0.02);
  a.addS(ellipsoid(p, [0, hb - 0.12, -0.075], [0.115, 0.11, 0.06]), MAT.hair, 0.03);
  // หมวกปีกกว้าง เชิดด้านหน้าขึ้น + แถบหมวก
  const hp = rotX(p, -0.32, [0, hb + 0.12, -0.02]);
  a.add(cylY(hp, [0, hb + 0.12, -0.02], 0.185, 0.011, 0.01), MAT.hat);
  a.addS(cylY(hp, [0, hb + 0.19, -0.025], 0.105, 0.07, 0.04), MAT.hat, 0.025);
  a.add(cylY(hp, [0, hb + 0.145, -0.025], 0.111, 0.02), MAT.scarf);
  // แขนซ้าย: แกว่งตามก้าว / ยกไปหน้าตอนร่าย
  const c = ps.cast, sa = s * 0.6;
  arm(a, p, [-0.24, 1.4 + b, -0.01], [-0.29, 1.15 + b + c * 0.22, -0.02 - sa + c * 0.2], [-0.29, 0.93 + b + c * 0.55, 0.04 - sa * 1.4 + c * 0.38], MAT.coat, MAT.leather);
  if (c > 0.6) a.add(sphere(p, [-0.29, 0.98 + b + c * 0.55, 0.17 + c * 0.38], 0.11 * c), MAT.glow);
  // แขนขวา: ถือปืนพกชี้หน้า
  const hand: V3 = [0.22, 1.13 + b - ps.recoil * 0.1, 0.34];
  arm(a, p, [0.24, 1.4 + b, -0.01], [0.29, 1.2 + b, 0.13], hand, MAT.coat, MAT.leather);
  pistol(a, p, hand);
  lantern(a, p, [-0.31, 0.78 + b, 0.13]);
  a.d /= div;
  return a;
};

/** หุ่นหน้ากากกันแก๊ส: ผอมสูง เสื้อกันฝนยางสีเขียวขี้ม้ายาวคลุมเข่า ฮู้ด หน้ากากยางเทาเข้ม
 *  เลนส์ตากลมเรืองฟ้าซีด กระบอกกรองที่ปาก สายยางไปถังทองเหลืองที่หลัง ถุงมือยางเหลือง บูตยาง */
export const gasmask: Model<Pose> = (p0, ps) => {
  const { p, div } = posed(p0, ps, 0.9);
  const a = new Acc();
  const b = ps.bob, s = ps.swing * ps.stride * 1.1;
  legs(a, p, { ...ps, stride: ps.stride * 1.1 }, { hipY: 1.0, hipX: 0.095, r: 0.07, mat: MAT.olive, boot: MAT.mask, bootTop: 0.46 });
  a.addS(ellipsoid(p, [0, 1.32 + b, 0], [0.16, 0.33, 0.12]), MAT.olive, 0.04);
  a.add(coatShell(p, [0, 1.6 + b, -0.01], [0, 0.6, -0.02], 0.19, 0.3, 0.03, 0.06, -s * 0.3), MAT.olive);
  // เข็มขัด + กระเป๋าคู่
  a.add(cylY(p, [0, 1.05 + b, 0], 0.2, 0.03, 0.01), MAT.leather);
  a.add(box(p, [-0.12, 1.0 + b, 0.15], [0.045, 0.055, 0.03], 0.012), MAT.leather);
  a.add(box(p, [0.12, 1.0 + b, 0.15], [0.045, 0.055, 0.03], 0.012), MAT.leather);
  // ไหล่บุ + ถังอากาศที่หลัง
  a.addS(ellipsoid(p, [0, 1.58 + b, -0.01], [0.25, 0.09, 0.17]), MAT.olive, 0.03);
  a.add(cylY(p, [0, 1.36 + b, -0.21], 0.085, 0.2, 0.06), MAT.brass);
  a.add(cylY(p, [0, 1.6 + b, -0.21], 0.03, 0.04, 0.01), MAT.metal);
  // ฮู้ด + หน้ากาก + เลนส์ + กระบอกกรอง + สายยาง
  const hb = 1.83 + b;
  a.addS(ellipsoid(p, [0, hb + 0.02, -0.025], [0.135, 0.15, 0.14]), MAT.olive, 0.02);
  a.addS(ellipsoid(p, [0, hb - 0.02, 0.05], [0.11, 0.12, 0.1]), MAT.mask, 0.02);
  a.add(sphere(p, [-0.05, hb + 0.02, 0.135], 0.036), MAT.glass);
  a.add(sphere(p, [0.05, hb + 0.02, 0.135], 0.036), MAT.glass);
  a.add(capsule(p, [0, hb - 0.08, 0.12], [0, hb - 0.13, 0.2], 0.045), MAT.metal);
  a.add(capsule(p, [0, hb - 0.125, 0.19], [0, hb - 0.14, 0.225], 0.05), MAT.brass);
  a.add(capsule(p, [0.04, hb - 0.12, 0.1], [0.17, 1.5 + b, -0.1], 0.024), MAT.mask);
  a.add(capsule(p, [0.17, 1.5 + b, -0.1], [0.08, 1.52 + b, -0.2], 0.024), MAT.mask);
  // แขน: ถุงมือยางเหลือง
  const c = ps.cast, sa = s * 0.6;
  arm(a, p, [-0.23, 1.55 + b, -0.01], [-0.27, 1.28 + b + c * 0.22, -0.02 - sa + c * 0.2], [-0.27, 1.03 + b + c * 0.55, 0.04 - sa * 1.4 + c * 0.38], MAT.olive, MAT.glove, 0.055);
  if (c > 0.6) a.add(sphere(p, [-0.27, 1.08 + b + c * 0.55, 0.17 + c * 0.38], 0.11 * c), MAT.glow);
  const hand: V3 = [0.21, 1.25 + b - ps.recoil * 0.1, 0.34];
  arm(a, p, [0.23, 1.55 + b, -0.01], [0.28, 1.33 + b, 0.13], hand, MAT.olive, MAT.glove, 0.055);
  pistol(a, p, hand);
  a.d /= div;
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
