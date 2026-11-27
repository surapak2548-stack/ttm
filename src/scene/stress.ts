// ฉากเครียดของด่าน A (G89 ก.6): หญ้าระดับสูง + 2 ตัวละครวิ่งแหวกหญ้า + particle เต็ม + เงา + แสงจุด

import { MICRO_H, MICRO_W, RUN_FRAMES, bake, gasmask, lanternBearer, type BakedSprite } from '../render/bake';
import { GLYPH_FLOATS, SHADOW_FLOATS, type FrameParams, type GlyphBatch, type Light, type Renderer } from '../render/renderer';
import { RAMP } from '../render/atlas';
import { makeRng } from '../sim/rng';
import { MAP_H, MAP_W, parseMap, type MapData, type Obstacle } from './map';

export type Tier = 'high' | 'medium' | 'low';
export interface TierSpec { blades: number; particles: number; dprCap: number; trampleEvery: number; fullShadows: boolean }
export const TIERS: Record<Tier, TierSpec> = {
  high: { blades: 2, particles: 1500, dprCap: 3, trampleEvery: 1, fullShadows: true },
  medium: { blades: 1.3, particles: 800, dprCap: 3, trampleEvery: 1, fullShadows: true },
  low: { blades: 0.7, particles: 400, dprCap: 2, trampleEvery: 2, fullShadows: false },
};

// palette 'คืนจันทร์ซีด' (G89 ข.3)
const hex = (h: string): [number, number, number] => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const AMBIENT = hex('#9FB4D8').map((c) => c * 1.0) as [number, number, number];
const SODIUM = hex('#FFB347');
const LANTERN = hex('#FF8A3D');
const LENS = hex('#9fd8ff');
/** ทิศเงาจันทร์บนพื้น (แสงจากซ้ายบน elevation 38°) */
const MOON_ELEV = (38 * Math.PI) / 180;
const SHADOW_VEC = { x: 0.62 / Math.tan(MOON_ELEV), y: 0.78 / Math.tan(MOON_ELEV) };
const MOON_DIR = (() => { const x = -0.62 * Math.cos(MOON_ELEV), z = -0.78 * Math.cos(MOON_ELEV), y = Math.sin(MOON_ELEV); return { x, y, z }; })();

interface Actor {
  x: number; y: number; vx: number; vy: number; face: number; phase: number;
  sprite: BakedSprite; light: { col: [number, number, number]; r: number; i: number; dy: number };
  pathT: number; pathA: number; pathB: number; controlled: boolean; tx: number; ty: number;
}

export class StressScene {
  map: MapData;
  tier: Tier = 'high';
  time = 0;
  ticks = 0;
  wind = 1;
  shadowsOn = true;
  particlesOn = true;
  frozen = false;
  actors: Actor[];
  private ground: GlyphBatch;
  private world: GlyphBatch = { data: new Float32Array(16000 * GLYPH_FLOATS), count: 0 };
  private parts: GlyphBatch = { data: new Float32Array(1600 * GLYPH_FLOATS), count: 0 };
  private shadows = { data: new Float32Array(8000 * SHADOW_FLOATS), count: 0 };
  private staticObs: Float32Array; private staticObsCount: number;
  private staticShadows: Float32Array; private staticShadowCount: number;
  private pState: Float32Array; // x y vx vy phase glyph
  grassCount = 0;
  private G: (c: string) => number;

  constructor(private r: Renderer) {
    this.G = (c) => r.atlas.id(c);
    this.map = parseMap();
    const a = bake(lanternBearer, RUN_FRAMES);
    const b = bake(gasmask, RUN_FRAMES);
    this.actors = [
      { x: this.map.spawnP.x, y: this.map.spawnP.y, vx: 0, vy: 0, face: 0, phase: 0, sprite: a, light: { col: LANTERN, r: 6.5, i: 1.25, dy: 0 }, pathT: 0, pathA: 0.11, pathB: 0.07, controlled: false, tx: 0, ty: 0 },
      { x: this.map.spawnB.x, y: this.map.spawnB.y, vx: 0, vy: 0, face: 0, phase: 0, sprite: b, light: { col: LENS, r: 3.5, i: 0.7, dy: -2 }, pathT: 2.1, pathA: 0.09, pathB: 0.13, controlled: false, tx: 0, ty: 0 },
    ];
    this.ground = this.buildGround();
    const so = this.buildObstacles();
    this.staticObs = so.glyphs; this.staticObsCount = so.count;
    this.staticShadows = so.shadows; this.staticShadowCount = so.shadowCount;
    this.pState = new Float32Array(1600 * 6);
    this.setTier('high');
  }

  setTier(t: Tier) {
    this.tier = t;
    this.buildGrass(TIERS[t].blades);
    const rng = makeRng(99);
    for (let i = 0; i < 1600; i++) {
      this.pState.set([rng.range(0, MAP_W), rng.range(0, MAP_H), rng.range(-0.3, 0.3), rng.range(-0.5, -0.1), rng.range(0, 6.28), rng.int(3)], i * 6);
    }
  }

  private blocked(x: number, y: number, pad = 0): Obstacle | null {
    for (const o of this.map.obstacles) if (x > o.x - pad && x < o.x + o.w + pad && y > o.y - pad && y < o.y + o.h + pad) return o;
    return null;
  }

  /** หญ้าเส้นใยแบบ seeded: เส้นละ 2–4 กลิฟ (หญ้ารก 4–5) ≈ 5.5 กลิฟต่อเซลล์ที่ระดับสูง */
  buildGrass(bladesPerCell: number) {
    const rng = makeRng(1234);
    const buf = new ArrayBuffer(40000 * 16);
    const f32 = new Float32Array(buf);
    const u8 = new Uint8Array(buf);
    let n = 0;
    const push = (x: number, y: number, seg: number, len: number, lean: number, ph: number, c: [number, number, number, number]) => {
      if (n >= 40000) return;
      f32[n * 4] = x; f32[n * 4 + 1] = y;
      const o = n * 16 + 8;
      u8[o] = seg; u8[o + 1] = len; u8[o + 2] = lean; u8[o + 3] = ph;
      u8[o + 4] = c[0]; u8[o + 5] = c[1]; u8[o + 6] = c[2]; u8[o + 7] = c[3];
      n++;
    };
    for (let cy = 0; cy < MAP_H; cy++) for (let cx = 0; cx < MAP_W; cx++) {
      const tall = this.map.tallGrass[cy * MAP_W + cx];
      let count = bladesPerCell * (tall ? 1.4 : 1);
      while (count > 0) {
        if (count < 1 && rng.next() > count) break;
        count -= 1;
        const x = cx + rng.next(), y = cy + rng.next();
        if (this.blocked(x, y, 0.1)) continue;
        const len = tall ? 4 + rng.int(2) : 2 + rng.int(3);
        // ทิศหญ้าเป็นกระแสต่อเนื่อง (เหมือนลมพัด/ถูกแหวก) + สุ่มเล็กน้อย; ช่วงมุม ±1.4 rad
        const flow = 0.75 * Math.sin(x * 0.09 + y * 0.13) + 0.45 * Math.sin(y * 0.21 - x * 0.07 + 1.3) + (rng.next() - 0.5) * 0.35;
        const lean = Math.max(0, Math.min(255, Math.floor(128 + (flow / 1.4) * 127)));
        const ph = rng.int(256);
        const g = 0.35 + rng.next() * 0.65;
        // หญ้า #22382A → #5E7F52
        const col: [number, number, number, number] = [Math.round(60 + 90 * g), Math.round(100 + 110 * g), Math.round(70 + 60 * g), 240];
        for (let s = 0; s < len; s++) push(x, y, s, len, lean, ph, col);
      }
      if (rng.next() < 1 / 6) push(cx + rng.next(), cy + rng.next(), 255, 1, 128, rng.int(256), [200, 215, 235, 200]);
    }
    this.grassCount = n;
    this.r.setGrass(buf.slice(0, n * 16), n);
  }

  private glyph(b: { data: Float32Array; count: number }, x: number, y: number, w: number, h: number, g: number, lit: number, c: [number, number, number, number]) {
    const o = b.count * GLYPH_FLOATS;
    if (o + GLYPH_FLOATS > b.data.length) return;
    b.data[o] = x; b.data[o + 1] = y; b.data[o + 2] = w; b.data[o + 3] = h; b.data[o + 4] = g; b.data[o + 5] = lit;
    b.data[o + 6] = c[0]; b.data[o + 7] = c[1]; b.data[o + 8] = c[2]; b.data[o + 9] = c[3];
    b.count++;
  }

  /** พื้นหยาบ: กล่อง 1 × 1.615 หน่วย (= 26×42 px บน iPhone 16) เป็นภาพล้วน (decisions D8) */
  private buildGround(): GlyphBatch {
    const rng = makeRng(77);
    const rows = Math.ceil(MAP_H / 1.615);
    const b = { data: new Float32Array(MAP_W * rows * GLYPH_FLOATS), count: 0 };
    const gl = ['.', ',', '`', "'", ':', '·', '_', '~'];
    for (let r = 0; r < rows; r++) for (let c = 0; c < MAP_W; c++) {
      if (rng.next() < 0.45) continue;
      const g = this.G(gl[rng.int(gl.length)]!);
      const v = 0.12 + rng.next() * 0.1;
      this.glyph(b, c + 0.5, r * 1.615 + 0.8, 0.9, 1.4, g, 1, [v * 1.3, v * 1.1, v * 0.9, 1]);
    }
    return b;
  }

  /** ที่กำบัง: กลิฟหยาบ + หน้าด้านหน้าตามความสูง + เงาคงที่ (อบครั้งเดียวต่อสนาม) */
  private buildObstacles() {
    const glyphs = { data: new Float32Array(15000 * GLYPH_FLOATS), count: 0 };
    const shadows = { data: new Float32Array(7000 * SHADOW_FLOATS), count: 0 };
    const rng = makeRng(5);
    const pick = (o: Obstacle, top: boolean): string => {
      switch (o.kind) {
        case 'wall': return top ? '▀' : '▓';
        case 'stone': return top ? '∩' : rng.next() < 0.15 ? '†' : '▓';
        case 'crypt': return top ? (rng.next() < 0.5 ? '^' : '▲') : rng.next() < 0.2 ? '║' : '▒';
        case 'fence': return rng.next() < 0.3 ? '┼' : '╫';
        case 'hearse': return top ? '▄' : rng.next() < 0.3 ? '≡' : '▒';
        case 'tree': return top ? (rng.next() < 0.5 ? 'Ψ' : 'Y') : '║';
        case 'lamp': return top ? '╤' : '│';
        case 'angel': return top ? '^' : '▓';
      }
    };
    const COL: Record<string, [number, number, number, number]> = {
      wall: [0.42, 0.42, 0.46, 1], stone: [0.62, 0.62, 0.66, 1], crypt: [0.5, 0.48, 0.5, 1], fence: [0.45, 0.42, 0.4, 1],
      hearse: [0.36, 0.36, 0.4, 1], tree: [0.35, 0.3, 0.26, 1], lamp: [0.55, 0.52, 0.45, 1], angel: [0.7, 0.7, 0.72, 1],
    };
    for (const o of this.map.obstacles) {
      const face = Math.min(3.2, o.height * 0.9);
      for (let y = o.y; y < o.y + o.h - 0.01; y += 0.5) for (let x = o.x; x < o.x + o.w - 0.01; x += 0.5) {
        this.glyph(glyphs, x + 0.25, y + 0.25 - face, 0.5, 0.75, this.G(pick(o, true)), 1, COL[o.kind]!);
        // เงาคงที่ตามความสูง (หนึ่งชุดต่อ 1×1 เซลล์)
        if ((x - o.x) % 1 === 0 && (y - o.y) % 1 === 0) {
          const steps = Math.max(1, Math.ceil(o.height / 1.2));
          for (let k = 0; k <= steps; k++) {
            const hh = (o.height * k) / steps;
            const s = shadows.count * SHADOW_FLOATS;
            if (s + 4 <= shadows.data.length) { shadows.data.set([x + 0.5 + SHADOW_VEC.x * hh, y + 0.5 + SHADOW_VEC.y * hh, 0.85, 0.9], s); shadows.count++; }
          }
        }
      }
      // หน้าด้านหน้า (แถวล่างของ footprint ยืดขึ้นตามความสูง)
      const yb = o.y + o.h;
      for (let x = o.x; x < o.x + o.w - 0.01; x += 0.5) for (let fy = 0; fy < face; fy += 0.5) {
        const c = COL[o.kind]!;
        this.glyph(glyphs, x + 0.25, yb - fy - 0.25, 0.5, 0.75, this.G(pick(o, false)), 1, [c[0] * 0.75, c[1] * 0.75, c[2] * 0.75, 1]);
      }
    }
    return { glyphs: glyphs.data, count: glyphs.count, shadows: shadows.data, shadowCount: shadows.count };
  }

  setTarget(i: number, x: number, y: number, on: boolean) {
    const a = this.actors[i]!;
    a.controlled = on; a.tx = x; a.ty = y;
  }

  /** sim 60 Hz คงที่ */
  step(dt: number) {
    this.time += dt;
    this.ticks++;
    if (this.frozen) { for (const a of this.actors) { a.vx = 0; a.vy = 0; } return; }
    for (const a of this.actors) {
      let tx: number, ty: number;
      if (a.controlled) { tx = a.tx; ty = a.ty; }
      else {
        a.pathT += dt;
        tx = 28 + Math.sin(a.pathT * a.pathA * 6.28) * 20;
        ty = 40 + Math.sin(a.pathT * a.pathB * 6.28 + 1) * 31;
      }
      const dx = tx - a.x, dy = ty - a.y, d = Math.hypot(dx, dy);
      const sp = d > 0.3 ? Math.min(8, d * 4) : 0;
      a.vx = d > 0 ? (dx / d) * sp : 0; a.vy = d > 0 ? (dy / d) * sp : 0;
      let nx = a.x + a.vx * dt, ny = a.y + a.vy * dt;
      if (this.blocked(nx, a.y, 0.45)) nx = a.x;
      if (this.blocked(nx, ny, 0.45)) ny = a.y;
      a.x = Math.max(2.5, Math.min(MAP_W - 2.5, nx)); a.y = Math.max(2.5, Math.min(MAP_H - 2.5, ny));
      if (sp > 0.5) {
        a.face = ((Math.round(Math.atan2(-a.vx, a.vy) / (Math.PI / 4)) % 8) + 8) % 8;
        a.phase += dt * sp * 1.6;
      }
    }
  }

  frameParams(cam: { x: number; y: number }, pxPerUnit: { x: number; y: number }, viewUnits: { w: number; h: number }, frameTicks: number): FrameParams {
    const T = TIERS[this.tier];
    // แสงจุด
    const lights: Light[] = [];
    for (const l of this.map.lamps) {
      const fl = 0.85 + 0.15 * Math.sin(this.time * 13 + l.x) * Math.sin(this.time * 3.1 + l.y);
      lights.push({ x: l.x, y: l.y + 1.5, r: 10, i: 1.1 * fl, col: SODIUM });
    }
    for (const o of this.map.obstacles) if (o.kind === 'hearse') lights.push({ x: o.x + 0.5, y: o.y + o.h + 0.5, r: 5, i: 0.5 + 0.3 * (Math.sin(this.time * 7) > 0.6 ? 1 : 0), col: [0.8, 0.9, 1] });
    for (const a of this.actors) lights.push({ x: a.x - 0.6, y: a.y + a.light.dy * 0.2, r: a.light.r, i: a.light.i, col: a.light.col });

    // world batch: ที่กำบัง + สไปรต์ (เรียงตาม y แบบง่าย: ที่กำบังก่อน แล้วสไปรต์)
    this.world.data.set(this.staticObs.subarray(0, this.staticObsCount * GLYPH_FLOATS));
    this.world.count = this.staticObsCount;
    this.shadows.data.set(this.staticShadows.subarray(0, this.staticShadowCount * SHADOW_FLOATS));
    this.shadows.count = this.staticShadowCount;
    const sorted = [...this.actors].sort((p, q) => p.y - q.y);
    for (const a of sorted) this.drawActor(a, lights, T.fullShadows);

    // particle
    this.parts.count = 0;
    if (this.particlesOn) {
      const n = T.particles;
      const gs = [this.G('·'), this.G('.'), this.G('*')];
      const x0 = cam.x - viewUnits.w / 2, y0 = cam.y - viewUnits.h / 2;
      for (let i = 0; i < n; i++) {
        const p = i * 6;
        const s = this.pState;
        let x = s[p]! + s[p + 2]! * this.time + Math.sin(this.time * 0.6 + s[p + 4]!) * 0.6;
        let y = s[p + 1]! + s[p + 3]! * this.time;
        x = x0 + ((((x - x0) % viewUnits.w) + viewUnits.w) % viewUnits.w);
        y = y0 + ((((y - y0) % viewUnits.h) + viewUnits.h) % viewUnits.h);
        const tw = 0.4 + 0.6 * Math.max(0, Math.sin(this.time * 2 + s[p + 4]! * 3));
        const warm = i % 7 === 0;
        this.glyph(this.parts, x, y, 0.35, 0.5, gs[s[p + 5]!]!, 0, warm ? [0.55 * tw, 0.32 * tw, 0.12 * tw, 0] : [0.22 * tw, 0.26 * tw, 0.32 * tw, 0]);
      }
    }

    const stamps = this.actors.map((a) => ({ x: a.x, y: a.y, r: 1.0, s: Math.hypot(a.vx, a.vy) > 0.5 ? 1 : 0.6 }));
    const updateTrample = this.ticks % T.trampleEvery === 0 || T.trampleEvery === 1;
    return {
      cam, pxPerUnit, time: this.time, wind: this.wind, ambient: AMBIENT, lights, shadowsOn: this.shadowsOn,
      ticks: frameTicks * (T.trampleEvery === 1 ? 1 : T.trampleEvery), stamps, updateTrample,
      ground: this.ground, world: this.world, particles: this.parts, shadows: this.shadows, grassSize: [0.42, 0.62],
    };
  }

  /** ลงแสงต่อไมโครเซลล์: ambient + จันทร์ (n·L) + แสงจุด → เลือกกลิฟจาก ramp ความหนาแน่น */
  private drawActor(a: Actor, lights: Light[], fullShadow: boolean) {
    const frames = a.sprite.dirs[a.face]!;
    const moving = Math.hypot(a.vx, a.vy) > 0.5;
    const fi = moving ? Math.floor((a.phase / (Math.PI * 2)) * frames.length) % frames.length : 0;
    const cells = frames[fi]!;
    const MAT: [number, number, number][] = [[0.62, 0.56, 0.5], [0.95, 0.8, 0.68], [0.8, 0.84, 0.9], [1, 1, 1], [0.55, 0.62, 0.58], [0.6, 0.6, 0.64]];
    const emiss = a.light.col;
    // วงฐานบอกฮิตบ็อกซ์ + เงาสัมผัส
    this.glyph(this.world, a.x, a.y + 0.05, 1.2, 0.8, this.G('·'), 2, [0.25, 0.25, 0.25, 0.5]);
    const sh = this.shadows;
    const pushShadow = (x: number, y: number, r: number, s: number) => {
      const o = sh.count * SHADOW_FLOATS;
      if (o + 4 > sh.data.length) return;
      sh.data[o] = x; sh.data[o + 1] = y; sh.data[o + 2] = r; sh.data[o + 3] = s; sh.count++;
    };
    pushShadow(a.x, a.y, 0.9, 1);
    for (const c of cells) {
      const wx = a.x + c.gx, wy = a.y + c.gz;
      const lum = 0.3 + Math.max(0, c.nx * MOON_DIR.x + c.ny * MOON_DIR.y + c.nz * MOON_DIR.z) * 0.75;
      let lr = lum * 0.8, lg = lum * 0.9, lb = lum * 1.1;
      for (const l of lights) {
        const dx = l.x - wx, dy = l.y - wy, dz = 1.2 - c.h;
        const d = Math.hypot(dx, dy, dz);
        if (d > l.r) continue;
        const f = (1 - d / l.r) ** 2 * l.i;
        const ndl = Math.max(0.15, (c.nx * dx + c.ny * dz + c.nz * dy) / (d || 1));
        lr += l.col[0] * f * ndl; lg += l.col[1] * f * ndl; lb += l.col[2] * f * ndl;
      }
      let col: [number, number, number, number];
      let g: number;
      if (c.mat === 3) {
        col = [emiss[0] * 1.2, emiss[1] * 1.2, emiss[2] * 1.2, 1];
        g = this.G('@');
      } else {
        const m = MAT[c.mat]!;
        // ความหนาแน่นตัวอักษรตามความสว่าง (ด้านมืดยังเป็นตัวบางแต่ไม่หายไป)
        const L = Math.min(1, 0.3 + ((lr + lg + lb) / 3) * 0.8);
        g = this.G(RAMP[Math.min(RAMP.length - 1, 2 + Math.floor(L * (RAMP.length - 2.01)))]!);
        col = [Math.min(1, m[0] * (0.7 + lr * 1.2)), Math.min(1, m[1] * (0.7 + lg * 1.2)), Math.min(1, m[2] * (0.7 + lb * 1.2)), 1];
      }
      this.glyph(this.world, a.x + c.sx, a.y + c.sy, MICRO_W * 1.05, MICRO_H * 1.05, g, 0, col);
      if (fullShadow && c.h > 0.2) pushShadow(wx + SHADOW_VEC.x * c.h, wy + SHADOW_VEC.y * c.h, 0.32, 0.85);
    }
    if (!fullShadow) pushShadow(a.x + SHADOW_VEC.x * 1.6, a.y + SHADOW_VEC.y * 1.6, 1.4, 0.8);
  }
}
