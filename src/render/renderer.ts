// Renderer WebGL2 ของหน้าทดสอบ M0 — ลำดับวาดตาม G89 ก.5 (≤10 draw call, ไม่มี post-process)

import { buildAtlas, uploadAtlas, type Atlas } from './atlas';
import { program, r8Target, uniforms, type LogFn, type Target } from './gl';
import { GLYPH_FS, GLYPH_VS, GRASS_VS, QUAD_VS, SHADOW_FS, SHADOW_VS, TRAMPLE_FS } from './shaders';

export const GLYPH_FLOATS = 10; // x y w h glyph lit r g b a
export const SHADOW_FLOATS = 4; // x y r s
export const TRAMPLE_W = 112;
export const TRAMPLE_H = 160;

export interface Light { x: number; y: number; r: number; i: number; col: [number, number, number] }

export interface FrameParams {
  cam: { x: number; y: number };
  pxPerUnit: { x: number; y: number };
  time: number;
  wind: number;
  ambient: [number, number, number];
  lights: Light[];
  shadowsOn: boolean;
  /** จำนวน sim tick ในเฟรมนี้ (ใช้หักรอยเหยียบ) */
  ticks: number;
  stamps: { x: number; y: number; r: number; s: number }[];
  updateTrample: boolean;
  ground: GlyphBatch;
  world: GlyphBatch; // ที่กำบัง + สไปรต์ เรียงตาม y แล้ว
  particles: GlyphBatch;
  shadows: { data: Float32Array; count: number };
  grassSize: [number, number];
  clear?: [number, number, number];
}

export interface GlyphBatch { data: Float32Array; count: number }

export interface Stats { drawCalls: number; instances: number }

export class Renderer {
  readonly atlas: Atlas;
  private atlasTex: WebGLTexture;
  private glyphP: WebGLProgram; private glyphU: Record<string, WebGLUniformLocation>;
  private grassP: WebGLProgram; private grassU: Record<string, WebGLUniformLocation>;
  private shadowP: WebGLProgram; private shadowU: Record<string, WebGLUniformLocation>;
  private trampleP: WebGLProgram; private trampleU: Record<string, WebGLUniformLocation>;
  private glyphVAO: WebGLVertexArrayObject; private glyphBuf: WebGLBuffer;
  private grassVAO: WebGLVertexArrayObject; private grassBuf: WebGLBuffer; private grassCount = 0;
  private shadowVAO: WebGLVertexArrayObject; private shadowBuf: WebGLBuffer;
  private emptyVAO: WebGLVertexArrayObject;
  private trample: [Target, Target]; private trampleCur = 0;
  private shadowT!: Target; private shadowScale = 0.25;
  private grassGlyphs: Float32Array;
  stats: Stats = { drawCalls: 0, instances: 0 };

  constructor(private gl: WebGL2RenderingContext, font: string, private log: LogFn) {
    this.atlas = buildAtlas(font);
    this.atlasTex = uploadAtlas(gl, this.atlas);
    this.glyphP = program(gl, GLYPH_VS, GLYPH_FS, 'glyph', log); this.glyphU = uniforms(gl, this.glyphP);
    this.grassP = program(gl, GRASS_VS, GLYPH_FS, 'grass', log); this.grassU = uniforms(gl, this.grassP);
    this.shadowP = program(gl, SHADOW_VS, SHADOW_FS, 'shadow', log); this.shadowU = uniforms(gl, this.shadowP);
    this.trampleP = program(gl, QUAD_VS, TRAMPLE_FS, 'trample', log); this.trampleU = uniforms(gl, this.trampleP);
    const g = (c: string) => this.atlas.id(c);
    this.grassGlyphs = new Float32Array([g('|'), g('/'), g('\\'), g('-'), g('~'), g('`'), g("'"), g('·')]);

    // VAO กลิฟทั่วไป
    this.glyphBuf = gl.createBuffer()!;
    this.glyphVAO = gl.createVertexArray()!;
    gl.bindVertexArray(this.glyphVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glyphBuf);
    const S = GLYPH_FLOATS * 4;
    this.attr(this.glyphP, 'aPos', 2, S, 0);
    this.attr(this.glyphP, 'aSize', 2, S, 8);
    this.attr(this.glyphP, 'aGlyph', 1, S, 16);
    this.attr(this.glyphP, 'aLit', 1, S, 20);
    this.attr(this.glyphP, 'aColor', 4, S, 24);

    // VAO หญ้า (16 ไบต์ต่อ instance)
    this.grassBuf = gl.createBuffer()!;
    this.grassVAO = gl.createVertexArray()!;
    gl.bindVertexArray(this.grassVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.grassBuf);
    const lr = gl.getAttribLocation(this.grassP, 'aRoot');
    gl.enableVertexAttribArray(lr); gl.vertexAttribPointer(lr, 2, gl.FLOAT, false, 16, 0); gl.vertexAttribDivisor(lr, 1);
    const lp = gl.getAttribLocation(this.grassP, 'aP');
    gl.enableVertexAttribArray(lp); gl.vertexAttribIPointer(lp, 4, gl.UNSIGNED_BYTE, 16, 8); gl.vertexAttribDivisor(lp, 1);
    const lc = gl.getAttribLocation(this.grassP, 'aColor');
    gl.enableVertexAttribArray(lc); gl.vertexAttribPointer(lc, 4, gl.UNSIGNED_BYTE, true, 16, 12); gl.vertexAttribDivisor(lc, 1);

    // VAO เงา
    this.shadowBuf = gl.createBuffer()!;
    this.shadowVAO = gl.createVertexArray()!;
    gl.bindVertexArray(this.shadowVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowBuf);
    this.attr(this.shadowP, 'aPos', 2, 16, 0);
    this.attr(this.shadowP, 'aR', 1, 16, 8);
    this.attr(this.shadowP, 'aS', 1, 16, 12);

    this.emptyVAO = gl.createVertexArray()!;
    gl.bindVertexArray(null);

    this.trample = [r8Target(gl, TRAMPLE_W, TRAMPLE_H, gl.LINEAR), r8Target(gl, TRAMPLE_W, TRAMPLE_H, gl.LINEAR)];
    this.resizeShadow(this.shadowScale);
  }

  private attr(p: WebGLProgram, name: string, size: number, stride: number, offset: number) {
    const gl = this.gl;
    const loc = gl.getAttribLocation(p, name);
    if (loc < 0) return;
    gl.enableVertexAttribArray(loc);
    gl.vertexAttribPointer(loc, size, gl.FLOAT, false, stride, offset);
    gl.vertexAttribDivisor(loc, 1);
  }

  resizeShadow(scale: number) {
    const gl = this.gl;
    this.shadowScale = scale;
    if (this.shadowT) { gl.deleteTexture(this.shadowT.tex); gl.deleteFramebuffer(this.shadowT.fbo); }
    const w = Math.max(1, Math.round(gl.drawingBufferWidth * scale));
    const h = Math.max(1, Math.round(gl.drawingBufferHeight * scale));
    this.shadowT = r8Target(gl, w, h, gl.LINEAR);
  }

  setGrass(data: ArrayBuffer, count: number) {
    const gl = this.gl;
    gl.bindBuffer(gl.ARRAY_BUFFER, this.grassBuf);
    gl.bufferData(gl.ARRAY_BUFFER, data, gl.STATIC_DRAW);
    this.grassCount = count;
  }

  /** อ่านค่ารอยเหยียบกลับ (ใช้ทดสอบว่าหายเป็น 0) */
  readTrample(): Uint8Array {
    const gl = this.gl;
    const t = this.trample[this.trampleCur]!;
    gl.bindFramebuffer(gl.FRAMEBUFFER, t.fbo);
    const px = new Uint8Array(TRAMPLE_W * TRAMPLE_H * 4);
    gl.readPixels(0, 0, TRAMPLE_W, TRAMPLE_H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    return px;
  }

  private common(u: Record<string, WebGLUniformLocation>, f: FrameParams, view: [number, number]) {
    const gl = this.gl;
    gl.uniform2f(u.uCam!, f.cam.x, f.cam.y);
    gl.uniform2f(u.uPx!, f.pxPerUnit.x, f.pxPerUnit.y);
    gl.uniform2f(u.uView!, view[0], view[1]);
    if (u.uAmbient) gl.uniform3f(u.uAmbient, ...f.ambient);
    if (u.uLights) {
      const n = Math.min(16, f.lights.length);
      const L = new Float32Array(64), C = new Float32Array(48);
      for (let i = 0; i < n; i++) {
        const l = f.lights[i]!;
        L.set([l.x, l.y, l.r, l.i], i * 4);
        C.set(l.col, i * 3);
      }
      gl.uniform4fv(u.uLights, L);
      gl.uniform3fv(u.uLightCol!, C);
      gl.uniform1i(u.uNumLights!, n);
    }
    if (u.uShadow) {
      gl.activeTexture(gl.TEXTURE1);
      gl.bindTexture(gl.TEXTURE_2D, this.shadowT.tex);
      gl.uniform1i(u.uShadow, 1);
      gl.uniform1f(u.uShadowOn!, f.shadowsOn ? 1 : 0);
    }
    if (u.uAtlas) {
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, this.atlasTex);
      gl.uniform1i(u.uAtlas, 0);
    }
  }

  private drawGlyphs(b: GlyphBatch) {
    if (!b.count) return;
    const gl = this.gl;
    gl.bindVertexArray(this.glyphVAO);
    gl.bindBuffer(gl.ARRAY_BUFFER, this.glyphBuf);
    gl.bufferData(gl.ARRAY_BUFFER, b.data.subarray(0, b.count * GLYPH_FLOATS), gl.STREAM_DRAW);
    gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, b.count);
    this.stats.drawCalls++;
    this.stats.instances += b.count;
  }

  frame(f: FrameParams) {
    const gl = this.gl;
    this.stats = { drawCalls: 0, instances: 0 };
    const W = gl.drawingBufferWidth, H = gl.drawingBufferHeight;
    if (Math.round(W * this.shadowScale) !== this.shadowT.w || Math.round(H * this.shadowScale) !== this.shadowT.h) this.resizeShadow(this.shadowScale);

    // 1) รอยเหยียบ
    if (f.updateTrample) {
      const src = this.trample[this.trampleCur]!, dst = this.trample[1 - this.trampleCur]!;
      gl.bindFramebuffer(gl.FRAMEBUFFER, dst.fbo);
      gl.viewport(0, 0, TRAMPLE_W, TRAMPLE_H);
      gl.disable(gl.BLEND);
      gl.useProgram(this.trampleP);
      gl.activeTexture(gl.TEXTURE0);
      gl.bindTexture(gl.TEXTURE_2D, src.tex);
      gl.uniform1i(this.trampleU.uPrev!, 0);
      gl.uniform1f(this.trampleU.uDecay!, (3 * f.ticks) / 255);
      gl.uniform2f(this.trampleU.uField!, 56, 80);
      const S = new Float32Array(64);
      const n = Math.min(16, f.stamps.length);
      for (let i = 0; i < n; i++) { const s = f.stamps[i]!; S.set([s.x, s.y, s.r, s.s], i * 4); }
      gl.uniform4fv(this.trampleU.uStamps!, S);
      gl.uniform1i(this.trampleU.uNumStamps!, n);
      gl.bindVertexArray(this.emptyVAO);
      gl.drawArrays(gl.TRIANGLES, 0, 3);
      this.stats.drawCalls++;
      this.trampleCur = 1 - this.trampleCur;
    }

    // 2) shadow mask (1/4 จอ) ด้วย blend MAX
    gl.bindFramebuffer(gl.FRAMEBUFFER, this.shadowT.fbo);
    gl.viewport(0, 0, this.shadowT.w, this.shadowT.h);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (f.shadowsOn && f.shadows.count) {
      gl.enable(gl.BLEND);
      gl.blendEquation(gl.MAX);
      gl.blendFunc(gl.ONE, gl.ONE);
      gl.useProgram(this.shadowP);
      this.common(this.shadowU, f, [W, H]);
      gl.bindVertexArray(this.shadowVAO);
      gl.bindBuffer(gl.ARRAY_BUFFER, this.shadowBuf);
      gl.bufferData(gl.ARRAY_BUFFER, f.shadows.data.subarray(0, f.shadows.count * SHADOW_FLOATS), gl.STREAM_DRAW);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, f.shadows.count);
      this.stats.drawCalls++;
      this.stats.instances += f.shadows.count;
      gl.blendEquation(gl.FUNC_ADD);
    }

    // 3) จอหลัก
    gl.bindFramebuffer(gl.FRAMEBUFFER, null);
    gl.viewport(0, 0, W, H);
    gl.clearColor(f.clear?.[0] ?? 0.027, f.clear?.[1] ?? 0.035, f.clear?.[2] ?? 0.05, 1);
    gl.clear(gl.COLOR_BUFFER_BIT);
    gl.enable(gl.BLEND);
    gl.blendFunc(gl.ONE, gl.ONE_MINUS_SRC_ALPHA);

    gl.useProgram(this.glyphP);
    this.common(this.glyphU, f, [W, H]);
    this.drawGlyphs(f.ground);

    gl.useProgram(this.grassP);
    this.common(this.grassU, f, [W, H]);
    gl.activeTexture(gl.TEXTURE2);
    gl.bindTexture(gl.TEXTURE_2D, this.trample[this.trampleCur]!.tex);
    gl.uniform1i(this.grassU.uTrample!, 2);
    gl.uniform1f(this.grassU.uTime!, f.time);
    gl.uniform1f(this.grassU.uWind!, f.wind);
    gl.uniform2f(this.grassU.uField!, 56, 80);
    gl.uniform1fv(this.grassU.uGlyph!, this.grassGlyphs);
    gl.uniform2f(this.grassU.uSize!, f.grassSize[0], f.grassSize[1]);
    if (this.grassCount) {
      gl.bindVertexArray(this.grassVAO);
      gl.drawArraysInstanced(gl.TRIANGLE_STRIP, 0, 4, this.grassCount);
      this.stats.drawCalls++;
      this.stats.instances += this.grassCount;
    }

    gl.useProgram(this.glyphP);
    this.drawGlyphs(f.world);
    gl.blendFunc(gl.ONE, gl.ONE);
    this.drawGlyphs(f.particles);
    gl.bindVertexArray(null);
  }
}
