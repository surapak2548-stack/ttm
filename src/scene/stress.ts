// ฉากทดสอบ M0/M1: หญ้าระดับสูง + ตัวละครสไปรต์อบ 2 ตัววิ่งแหวกหญ้า + ที่กำบังลงเงา + particle + เงา + แสงจุด
// ใช้ทั้งเป็นฉากเครียดของด่าน A (G89 ก.6) และฉากดูลุคของด่าน B (palette 2 ชุด)

import { ANIMS, MAT, animOffset, cellScreen, type Anim, type Frame } from '../render/bake';
import { GLYPH_FLOATS, SHADOW_FLOATS, type FrameParams, type GlyphBatch, type Light, type Renderer } from '../render/renderer';
import { FULL, RAMP } from '../render/atlas';
import { backingColor, charGlyph, shadeMicro } from '../render/charShade';
import { luminance01 } from '../debug/contrast';
import type { SpriteEntry } from '../render/spriteBin';
import { charKey, propKey } from '../render/spriteSet';
import type { CharDef } from '../render/roster';
import { makeRng } from '../sim/rng';
import { MAP_H, MAP_W, parseMap, type MapData, type Obstacle } from './map';
import { PALETTES, moonDir, shadowVec, type Palette, type RGB } from './palette';

export type Tier = 'high' | 'medium' | 'low';
export interface TierSpec { blades: number; particles: number; dprCap: number; trampleEvery: number; fullShadows: boolean }
export const TIERS: Record<Tier, TierSpec> = {
  high: { blades: 2, particles: 1500, dprCap: 3, trampleEvery: 1, fullShadows: true },
  medium: { blades: 1.3, particles: 800, dprCap: 3, trampleEvery: 1, fullShadows: true },
  low: { blades: 0.7, particles: 400, dprCap: 2, trampleEvery: 2, fullShadows: false },
};

interface Actor {
  /** ชื่อตัวละครที่แสดงใน HUD */
  name: string;
  x: number; y: number; vx: number; vy: number; face: number;
  sprite: SpriteEntry; light: { kind: 'lantern' | 'lens'; r: number; i: number };
  anim: Anim; animT: number;
  visible: boolean; flash: number;
  /** ค่าเฉลี่ยความสว่างของสีกลิฟตัวละครในเฟรมล่าสุด (ใช้วัด contrast ด่าน B) */
  glyphLum: number;
  pathT: number; pathA: number; pathB: number; controlled: boolean; tx: number; ty: number;
}

interface Prop { o: Obstacle; ax: number; ay: number; sort: number; sprite: SpriteEntry }

/** กล่องกลิฟใหญ่กว่าระยะห่างเล็กน้อย ให้ผิวดูแน่นแบบลงเงาด้วยความหนาแน่นตัวอักษร */
const GLYPH_OVERLAP = 1.35;
/** ตัวละคร: ตัวอักษรเต็มช่องพอดี (เห็นเป็นตัวอักษรแยกกัน มีช่องมืดคั่นแบบงานอ้างอิง) บนฉากหลังเกือบดำ */
const CHAR_GLYPH = 1.12;
const BACK_W = 1.3, BACK_H = 1.18;

const SHOWCASE: Anim[] = ['idle', 'walk', 'run', 'roll', 'cast', 'hit', 'death'];

export class StressScene {
  map: MapData;
  tier: Tier = 'high';
  palette: Palette = PALETTES.moon;
  time = 0;
  ticks = 0;
  wind = 1;
  shadowsOn = true;
  particlesOn = true;
  frozen = false;
  /** ชั้นเสริมของโหมดเล่นจริง (กระสุน เขตเตือน ตัวเลขดาเมจ) */
  overlay: { lights(): Light[]; stamps(): { x: number; y: number; r: number; s: number }[]; draw(s: StressScene): void } | null = null;
  showcase = false;
  private showT = 0;
  actors: Actor[];
  props: Prop[];
  private ground!: GlyphBatch;
  private world: GlyphBatch = { data: new Float32Array(40000 * GLYPH_FLOATS), count: 0 };
  private parts: GlyphBatch = { data: new Float32Array(2400 * GLYPH_FLOATS), count: 0 };
  private shadows = { data: new Float32Array(14000 * SHADOW_FLOATS), count: 0 };
  private propGlyphs!: GlyphBatch; private propSpans: { sort: number; start: number; count: number }[] = [];
  private staticShadows!: { data: Float32Array; count: number };
  private pState: Float32Array;
  grassCount = 0;
  private G: (c: string) => number;
  private tmpA: number[] = [0, 0, 0];
  private tmpB: number[] = [0, 0, 0];

  constructor(private r: Renderer, private sprites: Map<string, SpriteEntry>, chars: [CharDef, CharDef]) {
    this.G = (c) => r.atlas.id(c);
    this.map = parseMap();
    const get = (k: string) => { const s = sprites.get(k); if (!s) throw new Error(`ไม่มีสไปรต์ ${k} ใน sprites.bin`); return s; };
    const mkActor = (x: number, y: number, d: CharDef, pathT: number, a: number, b: number): Actor =>
      ({ name: d.name, x, y, vx: 0, vy: 0, face: 0, sprite: get(charKey(d.id)), light: d.light, anim: 'idle', animT: 0, glyphLum: 0, visible: true, flash: 0, pathT, pathA: a, pathB: b, controlled: false, tx: 0, ty: 0 });
    this.actors = [
      mkActor(this.map.spawnP.x, this.map.spawnP.y, chars[0], 0, 0.11, 0.07),
      mkActor(this.map.spawnB.x, this.map.spawnB.y, chars[1], 2.1, 0.09, 0.13),
    ];
    this.props = this.map.obstacles.map((o, i) => ({ o, ax: o.x + o.w / 2, ay: o.y + o.h / 2, sort: o.y + o.h, sprite: get(propKey(o, i)) }));
    this.pState = new Float32Array(2400 * 6);
    this.setPalette('moon');
    this.setTier('high');
  }

  /** เปลี่ยนตัวละครของ actor (ต้องมีสไปรต์ char:<id> ใน map แล้ว — โหลดด้วย loadChar ก่อน) */
  setActorChar(i: number, d: CharDef, sprite: SpriteEntry) {
    const a = this.actors[i]!;
    this.sprites.set(charKey(d.id), sprite);
    a.sprite = sprite; a.light = d.light; a.name = d.name;
  }

  setPalette(id: Palette['id']) {
    this.palette = PALETTES[id];
    this.ground = this.buildGround();
    this.buildProps();
    if (this.grassCount) this.buildGrass(TIERS[this.tier].blades);
  }

  setTier(t: Tier) {
    this.tier = t;
    this.buildGrass(TIERS[t].blades);
    const rng = makeRng(99);
    for (let i = 0; i < 2400; i++) {
      this.pState.set([rng.range(0, MAP_W), rng.range(0, MAP_H), rng.range(-0.3, 0.3), rng.range(-0.5, -0.1), rng.range(0, 6.28), rng.int(3)], i * 6);
    }
  }

  private blocked(x: number, y: number, pad = 0): Obstacle | null {
    for (const o of this.map.obstacles) if (x > o.x - pad && x < o.x + o.w + pad && y > o.y - pad && y < o.y + o.h + pad) return o;
    return null;
  }

  /** หญ้าเส้นใยแบบ seeded: เส้นละ 2–4 กลิฟ (หญ้ารก 4–5) ทิศเป็นกระแสต่อเนื่อง */
  buildGrass(bladesPerCell: number) {
    const rng = makeRng(1234);
    const MAX = 44000;
    const buf = new ArrayBuffer(MAX * 16);
    const f32 = new Float32Array(buf);
    const u8 = new Uint8Array(buf);
    const P = this.palette;
    let n = 0;
    const push = (x: number, y: number, seg: number, len: number, lean: number, ph: number, c: number[]) => {
      if (n >= MAX) return;
      f32[n * 4] = x; f32[n * 4 + 1] = y;
      const o = n * 16 + 8;
      u8[o] = seg; u8[o + 1] = len; u8[o + 2] = lean; u8[o + 3] = ph;
      u8[o + 4] = c[0]!; u8[o + 5] = c[1]!; u8[o + 6] = c[2]!; u8[o + 7] = c[3]!;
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
        const flow = 0.75 * Math.sin(x * 0.09 + y * 0.13) + 0.45 * Math.sin(y * 0.21 - x * 0.07 + 1.3) + (rng.next() - 0.5) * 0.35;
        const lean = Math.max(0, Math.min(255, Math.floor(128 + (flow / 1.4) * 127)));
        const g = rng.next();
        const c = P.grassDark.map((d, k) => Math.round(Math.min(1, (d + (P.grassLight[k]! - d) * g) * 2.6) * 255));
        for (let s = 0; s < len; s++) push(x, y, s, len, lean, rng.int(256), [...c, 240]);
      }
      if (rng.next() < 1 / 6) push(cx + rng.next(), cy + rng.next(), 255, 1, 128, rng.int(256), [200, 215, 235, 200]);
    }
    this.grassCount = n;
    this.r.setGrass(buf.slice(0, n * 16), n);
  }

  /** วาดกลิฟเพิ่ม (ใช้โดย overlay ของโหมดเล่น) */
  addGlyph(layer: 'world' | 'parts', x: number, y: number, w: number, h: number, ch: string, lit: number, c: [number, number, number, number]) {
    this.glyph(layer === 'world' ? this.world : this.parts, x, y, w, h, this.G(ch), lit, c);
  }

  private glyph(b: GlyphBatch, x: number, y: number, w: number, h: number, g: number, lit: number, c: [number, number, number, number]) {
    const o = b.count * GLYPH_FLOATS;
    if (o + GLYPH_FLOATS > b.data.length) return;
    b.data[o] = x; b.data[o + 1] = y; b.data[o + 2] = w; b.data[o + 3] = h; b.data[o + 4] = g; b.data[o + 5] = lit;
    // ชั้น parts วาดแบบบวกแสง (ONE, ONE): shader คูณสีด้วยความทึบของกลิฟ × alpha
    // ถ้า alpha = 0 กลิฟจะหายทั้งตัว (บั๊กเดิม: กระสุน/ละออง/ตัวเลขดาเมจไม่เคยถูกวาด) → บังคับ 1
    b.data[o + 6] = c[0]; b.data[o + 7] = c[1]; b.data[o + 8] = c[2]; b.data[o + 9] = b === this.parts ? 1 : c[3];
    b.count++;
  }

  /** พื้นหยาบ: กล่อง 1 × 1.615 หน่วย (= 26×42 px บน iPhone 16) เป็นภาพล้วน (decisions D8) */
  private buildGround(): GlyphBatch {
    const rng = makeRng(77);
    const rows = Math.ceil(MAP_H / 1.615);
    const b = { data: new Float32Array(MAP_W * rows * GLYPH_FLOATS), count: 0 };
    const gl = ['.', ',', '`', "'", ':', '·', '_', '~'];
    const gc = this.palette.ground;
    for (let r = 0; r < rows; r++) for (let c = 0; c < MAP_W; c++) {
      if (rng.next() < 0.45) continue;
      const v = 0.8 + rng.next() * 0.6;
      this.glyph(b, c + 0.5, r * 1.615 + 0.8, 0.9, 1.4, this.G(gl[rng.int(gl.length)]!), 1, [gc[0] * v * 1.6, gc[1] * v * 1.6, gc[2] * v * 1.6, 1]);
    }
    return b;
  }

  /** ลงแสงจันทร์ต่อไมโครเซลล์ → ความหนาแน่นตัวอักษร + สี (แสงจุดคูณเพิ่มใน shader) */
  private shade(nx: number, ny: number, nz: number, base: RGB, boost = 0): { g: number; col: [number, number, number, number] } {
    const md = moonDir(this.palette);
    const ndl = Math.max(0, nx * md.x + ny * md.y + nz * md.z);
    const L = Math.min(1, 0.32 + ndl * 0.75 + boost);
    const g = this.G(RAMP[Math.min(RAMP.length - 1, 2 + Math.floor(L * (RAMP.length - 2.01)))]!);
    const k = 0.45 + ndl * 0.7 + boost;
    return { g, col: [base[0] * k, base[1] * k, base[2] * k, 1] };
  }

  /** ที่กำบัง: ลงแสงจันทร์ครั้งเดียวต่อ palette · เงาคงที่จากความสูงของไมโครเซลล์ */
  private buildProps() {
    const P = this.palette;
    const sv = shadowVec(P);
    const b: GlyphBatch = { data: new Float32Array(20000 * GLYPH_FLOATS), count: 0 };
    const sh = { data: new Float32Array(10000 * SHADOW_FLOATS), count: 0 };
    this.propSpans = [];
    for (const pr of [...this.props].sort((a, c) => a.sort - c.sort)) {
      const start = b.count;
      const cells = pr.sprite.dirs[0]![0]!;
      for (const c of cells) {
        const { sx, sy } = cellScreen(pr.sprite.grid, c.ix, c.iy);
        if (c.mat === MAT.glow) {
          const gc = pr.o.kind === 'lamp' ? P.sodium : [0.85, 0.92, 1] as RGB;
          this.glyph(b, pr.ax + sx, pr.ay + sy, pr.sprite.grid.pw * GLYPH_OVERLAP, pr.sprite.grid.ph * GLYPH_OVERLAP, this.G('@'), 0, [gc[0], gc[1], gc[2], 1]);
          continue;
        }
        const s = this.shade(c.nx, c.ny, c.nz, P.mats[c.mat] ?? [0.5, 0.5, 0.5]);
        this.glyph(b, pr.ax + sx, pr.ay + sy, pr.sprite.grid.pw * GLYPH_OVERLAP, pr.sprite.grid.ph * GLYPH_OVERLAP, s.g, 2, s.col);
        if (c.h > 0.25 && (c.ix + c.iy) % 2 === 0) {
          const o = sh.count * SHADOW_FLOATS;
          if (o + 4 <= sh.data.length) { sh.data.set([pr.ax + c.gx + sv.x * c.h, pr.ay + c.gz + sv.y * c.h, 0.42, 0.9], o); sh.count++; }
        }
      }
      this.propSpans.push({ sort: pr.sort, start, count: b.count - start });
    }
    this.propGlyphs = b;
    this.staticShadows = sh;
  }

  setTarget(i: number, x: number, y: number, on: boolean) {
    const a = this.actors[i]!;
    a.controlled = on; a.tx = x; a.ty = y;
  }

  /** โหมดเล่น: ตัวละครถูกขับโดย sim ของแมตช์ ฉากเดินแค่เวลา (ลม/particle/รอยเหยียบ) */
  advance(dt: number, ticks: number) {
    this.time += dt;
    this.ticks += ticks;
  }

  /** sim 60 Hz คงที่ */
  step(dt: number) {
    this.time += dt;
    this.ticks++;
    if (this.showcase) { this.stepShowcase(dt); return; }
    if (this.frozen) { for (const a of this.actors) { a.vx = 0; a.vy = 0; a.animT += dt; a.anim = 'idle'; } return; }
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
      const next: Anim = sp > 6.2 ? 'run' : sp > 0.5 ? 'walk' : 'idle';
      if (next !== a.anim) { a.anim = next; a.animT = 0; }
      a.animT += dt;
      if (sp > 0.5) a.face = ((Math.round(Math.atan2(-a.vx, a.vy) / (Math.PI / 4)) % 8) + 8) % 8;
    }
  }

  /** ด่าน B: ยืนนิ่ง หมุนทีละทิศ และเล่นทุกท่า */
  private stepShowcase(dt: number) {
    this.showT += dt;
    const k = Math.floor(this.showT / 1.6);
    const anim = SHOWCASE[k % SHOWCASE.length]!;
    for (const a of this.actors) {
      a.vx = 0; a.vy = 0;
      if (a.anim !== anim) { a.anim = anim; a.animT = 0; }
      a.animT += dt;
      a.face = Math.floor(k / SHOWCASE.length) % 8;
    }
  }

  /** กรอบลำตัวจริงของเฟรมปัจจุบัน (หน่วยโลก) ใช้วัด contrast ด่าน B */
  bodyBox(i: number) {
    const a = this.actors[i]!;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const c of this.frameOf(a)) {
      const { sx, sy } = cellScreen(a.sprite.grid, c.ix, c.iy);
      x0 = Math.min(x0, sx); x1 = Math.max(x1, sx); y0 = Math.min(y0, sy); y1 = Math.max(y1, sy);
    }
    const sw = (x1 - x0) * 0.15, sh = (y1 - y0) * 0.08;
    return { x0: a.x + x0 + sw, y0: a.y + y0 + sh, x1: a.x + x1 - sw, y1: a.y + y1 - sh };
  }

  private frameOf(a: Actor): Frame {
    const A = ANIMS[a.anim];
    let i = Math.floor(a.animT * A.fps);
    i = A.loop ? i % A.frames : Math.min(A.frames - 1, i);
    return a.sprite.dirs[a.face]![animOffset(a.anim) + i]!;
  }

  frameParams(cam: { x: number; y: number }, pxPerUnit: { x: number; y: number }, viewUnits: { w: number; h: number }, frameTicks: number): FrameParams {
    const T = TIERS[this.tier];
    const P = this.palette;
    const lights: Light[] = [];
    for (const l of this.map.lamps) {
      const fl = 0.85 + 0.15 * Math.sin(this.time * 13 + l.x) * Math.sin(this.time * 3.1 + l.y);
      lights.push({ x: l.x + 0.6, y: l.y + 0.3, r: 10, i: 1.1 * fl, col: P.sodium });
    }
    for (const o of this.map.obstacles) if (o.kind === 'hearse') lights.push({ x: o.x + 0.2, y: o.y + o.h + 0.6, r: 5, i: 0.45 + 0.3 * (Math.sin(this.time * 7) > 0.6 ? 1 : 0), col: [0.8, 0.9, 1] });
    for (const a of this.actors) lights.push({ x: a.x - 0.9, y: a.y + 0.2, r: a.light.r, i: a.light.i, col: a.light.kind === 'lantern' ? P.lantern : P.lens });
    if (this.overlay) lights.push(...this.overlay.lights());

    // world: ที่กำบัง + ตัวละคร เรียงตามขอบล่าง (y)
    this.world.count = 0;
    this.shadows.data.set(this.staticShadows.data.subarray(0, this.staticShadows.count * SHADOW_FLOATS));
    this.shadows.count = this.staticShadows.count;
    const actors = [...this.actors].sort((p, q) => p.y - q.y);
    let ai = 0;
    for (const span of this.propSpans) {
      while (ai < actors.length && actors[ai]!.y < span.sort) this.drawActor(actors[ai++]!, lights, T.fullShadows);
      this.world.data.set(this.propGlyphs.data.subarray(span.start * GLYPH_FLOATS, (span.start + span.count) * GLYPH_FLOATS), this.world.count * GLYPH_FLOATS);
      this.world.count += span.count;
    }
    while (ai < actors.length) this.drawActor(actors[ai++]!, lights, T.fullShadows);

    // particle + หมอกต่ำ
    this.parts.count = 0;
    this.overlay?.draw(this);
    const x0 = cam.x - viewUnits.w / 2, y0 = cam.y - viewUnits.h / 2;
    const wrap = (v: number, a: number, w: number) => a + ((((v - a) % w) + w) % w);
    if (this.particlesOn) {
      const gs = [this.G('·'), this.G('.'), this.G('*')];
      for (let i = 0; i < T.particles; i++) {
        const p = i * 6, s = this.pState;
        const x = wrap(s[p]! + s[p + 2]! * this.time + Math.sin(this.time * 0.6 + s[p + 4]!) * 0.6, x0, viewUnits.w);
        const y = wrap(s[p + 1]! + s[p + 3]! * this.time, y0, viewUnits.h);
        const tw = 0.4 + 0.6 * Math.max(0, Math.sin(this.time * 2 + s[p + 4]! * 3));
        const warm = i % 7 === 0;
        const c = warm ? [0.55, 0.32, 0.12] : P.dust;
        this.glyph(this.parts, x, y, 0.35, 0.5, gs[s[p + 5]!]!, 0, [c[0]! * tw, c[1]! * tw, c[2]! * tw, 0]);
      }
    }
    if (P.fog) {
      const g = this.G('░');
      for (let i = 0; i < 260; i++) {
        const s = this.pState, p = i * 6;
        const x = wrap(s[p]! * 1.7 + this.time * (0.25 + (i % 5) * 0.05), x0, viewUnits.w);
        const y = wrap(s[p + 1]! * 1.3, y0, viewUnits.h);
        const a = P.fog.alpha * (0.5 + 0.5 * Math.sin(this.time * 0.3 + i));
        this.glyph(this.parts, x, y, 2.2, 1.4, g, 0, [P.fog.col[0] * a, P.fog.col[1] * a, P.fog.col[2] * a, 0]);
      }
    }

    const stamps = this.actors.filter((a) => a.visible).map((a) => ({ x: a.x, y: a.y, r: 1.0, s: Math.hypot(a.vx, a.vy) > 0.5 ? 1 : 0.6 }));
    if (this.overlay) stamps.push(...this.overlay.stamps());
    return {
      cam, pxPerUnit, time: this.time, wind: this.wind, ambient: P.ambient, lights, shadowsOn: this.shadowsOn,
      ticks: frameTicks * T.trampleEvery, stamps, updateTrample: T.trampleEvery === 1 || this.ticks % T.trampleEvery === 0,
      ground: this.ground, world: this.world, particles: this.parts, shadows: this.shadows, grassSize: [0.42, 0.62], clear: P.clear,
    };
  }

  /** ลงแสงต่อไมโครเซลล์: ambient + จันทร์ (n·L) + แสงจุด → เลือกกลิฟจาก ramp ความหนาแน่น */
  private drawActor(a: Actor, lights: Light[], fullShadow: boolean) {
    if (!a.visible) return;
    const P = this.palette;
    const sv = shadowVec(P);
    const md = moonDir(P);
    const cells = this.frameOf(a);
    const emiss = a.light.kind === 'lantern' ? P.lantern : P.lens;
    this.glyph(this.world, a.x, a.y + 0.05, 1.2, 0.8, this.G('·'), 2, [0.25, 0.25, 0.25, 0.5]); // วงฐานบอกฮิตบ็อกซ์
    const sh = this.shadows;
    const pushShadow = (x: number, y: number, r: number, s: number) => {
      const o = sh.count * SHADOW_FLOATS;
      if (o + 4 > sh.data.length) return;
      sh.data[o] = x; sh.data[o + 1] = y; sh.data[o + 2] = r; sh.data[o + 3] = s; sh.count++;
    };
    pushShadow(a.x, a.y, 0.9, 1);
    // ชั้น 1: ฉากหลังทึบเกือบดำ ใหญ่กว่าไมโครเซลล์ → บังหญ้าที่อยู่หลังตัว + เกิดเส้นขอบเข้มรอบตัว (อ่านรูปร่างออกแบบงานอ้างอิง)
    const G = a.sprite.grid, full = this.G(FULL), bk = this.tmpA;
    for (const c of cells) {
      const { sx, sy } = cellScreen(G, c.ix, c.iy);
      backingColor(P.mats[c.mat] ?? [0.5, 0.5, 0.5], bk);
      this.glyph(this.world, a.x + sx, a.y + sy, G.pw * BACK_W, G.ph * BACK_H, full, 0, [bk[0]!, bk[1]!, bk[2]!, 1]);
    }
    // ชั้น 2: ไมโครกลิฟลงแสง — สีคงเฉดวัสดุ, ความหนาแน่นตัวอักษรตามความสว่าง
    const env = { moon: md, moonCol: P.moonCol, ambient: P.ambient };
    const col = this.tmpB;
    let lumSum = 0, lumN = 0;
    for (const c of cells) {
      const { sx, sy } = cellScreen(G, c.ix, c.iy);
      const wx = a.x + c.gx, wy = a.y + c.gz;
      if (c.mat === MAT.glow || c.mat === MAT.glass) {
        const e = c.mat === MAT.glass ? P.lens : emiss;
        this.glyph(this.world, a.x + sx, a.y + sy, G.pw * GLYPH_OVERLAP, G.ph * GLYPH_OVERLAP, this.G(c.mat === MAT.glass ? '@' : '#'), 0, [Math.min(1, e[0] * 1.3), Math.min(1, e[1] * 1.3), Math.min(1, e[2] * 1.3), 1]);
        continue;
      }
      const L = shadeMicro(c, P.mats[c.mat] ?? [0.5, 0.5, 0.5], env, lights, wx, wy, col);
      const g = this.G(charGlyph(L));
      const fl = a.flash > 0 ? 0.55 : 0; // แฟลชตอนโดนยิง
      const cc: [number, number, number, number] = [Math.min(1, col[0]! + fl), Math.min(1, col[1]! + fl * 0.45), Math.min(1, col[2]! + fl * 0.35), 1];
      this.glyph(this.world, a.x + sx, a.y + sy, G.pw * CHAR_GLYPH, G.ph * CHAR_GLYPH, g, 0, cc);
      lumSum += luminance01(cc[0], cc[1], cc[2]); lumN++;
      if (fullShadow && c.h > 0.2 && (c.ix + c.iy) % 2 === 0) pushShadow(wx + sv.x * c.h, wy + sv.y * c.h, 0.3, 0.85);
    }
    a.glyphLum = lumN ? lumSum / lumN : 0;
    if (!fullShadow) pushShadow(a.x + sv.x * 1.6, a.y + sv.y * 1.6, 1.4, 0.8);
  }
}
