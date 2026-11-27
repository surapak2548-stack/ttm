// ไฟล์สไปรต์ที่อบแล้ว (public/sprites.bin = ที่กำบัง, public/chars/<id>.bin = ตัวละครละไฟล์) — 6 ไบต์ต่อไมโครเซลล์ (v4)
// header: 'TTMS' u32, version u16, entries u16
// entry: nameLen u8, name, x0 f32, y0 f32, cols u16, rows u16, pw f32, ph f32, dirs u8, frames u16, แล้ว (dirs×frames) × [count u16, cells…]
// cell: ix u8, iy u8, h u8 (/HQ = 28 → สูงได้ถึง 9.1 หน่วยโลก ให้คทา/ปีกไม่ถูกตัด), normal แบบ octahedral 2×u8, mat u8
// gx/gz ไม่ต้องเก็บ: ray ของ bakeView วิ่งในระนาบ x คงที่ → gx = sx และ gz = sy + H_SCALE·h (คำนวณคืนตอนถอด)

import { H_SCALE, cellScreen, markEdges, type Frame, type Grid, type Mat } from './bake';

export interface SpriteEntry { name: string; grid: Grid; dirs: Frame[][] }
const MAGIC = 0x534d5454; // 'TTMS'
const VERSION = 4;
export const HQ = 28;
const qu8 = (v: number, s: number) => Math.max(0, Math.min(255, Math.round(v * s)));
const sgn = (v: number) => (v < 0 ? -1 : 1);
/** normal → octahedral 2 ไบต์ */
function octEnc(x: number, y: number, z: number): [number, number] {
  const l = Math.abs(x) + Math.abs(y) + Math.abs(z) || 1;
  let u = x / l, v = y / l;
  if (z < 0) { const ou = u; u = (1 - Math.abs(v)) * sgn(ou); v = (1 - Math.abs(ou)) * sgn(v); }
  return [qu8(u * 0.5 + 0.5, 255), qu8(v * 0.5 + 0.5, 255)];
}
function octDec(a: number, b: number): [number, number, number] {
  let u = (a / 255) * 2 - 1, v = (b / 255) * 2 - 1;
  const z = 1 - Math.abs(u) - Math.abs(v);
  if (z < 0) { const ou = u; u = (1 - Math.abs(v)) * sgn(ou); v = (1 - Math.abs(ou)) * sgn(v); }
  const l = Math.hypot(u, v, z) || 1;
  return [u / l, v / l, z / l];
}

export function encodeSprites(entries: SpriteEntry[]): Uint8Array {
  let size = 8;
  const names = entries.map((e) => new TextEncoder().encode(e.name));
  entries.forEach((e, i) => {
    size += 1 + names[i]!.length + 4 + 4 + 2 + 2 + 4 + 4 + 1 + 2;
    for (const d of e.dirs) for (const f of d) size += 2 + f.length * 6;
  });
  const buf = new ArrayBuffer(size);
  const dv = new DataView(buf);
  const u8 = new Uint8Array(buf);
  let o = 0;
  dv.setUint32(o, MAGIC, true); o += 4;
  dv.setUint16(o, VERSION, true); o += 2;
  dv.setUint16(o, entries.length, true); o += 2;
  entries.forEach((e, i) => {
    const nm = names[i]!;
    dv.setUint8(o++, nm.length); u8.set(nm, o); o += nm.length;
    dv.setFloat32(o, e.grid.x0, true); o += 4;
    dv.setFloat32(o, e.grid.y0, true); o += 4;
    dv.setUint16(o, e.grid.cols, true); o += 2;
    dv.setUint16(o, e.grid.rows, true); o += 2;
    dv.setFloat32(o, e.grid.pw, true); o += 4;
    dv.setFloat32(o, e.grid.ph, true); o += 4;
    dv.setUint8(o++, e.dirs.length);
    dv.setUint16(o, e.dirs[0]?.length ?? 0, true); o += 2;
    for (const d of e.dirs) for (const f of d) {
      dv.setUint16(o, f.length, true); o += 2;
      for (const c of f) {
        const [na, nb] = octEnc(c.nx, c.ny, c.nz);
        dv.setUint8(o++, c.ix); dv.setUint8(o++, c.iy); dv.setUint8(o++, qu8(c.h, HQ));
        dv.setUint8(o++, na); dv.setUint8(o++, nb); dv.setUint8(o++, c.mat);
      }
    }
  });
  return u8;
}

export function decodeSprites(buf: ArrayBuffer): Map<string, SpriteEntry> {
  const dv = new DataView(buf);
  let o = 0;
  if (dv.getUint32(o, true) !== MAGIC) throw new Error('sprites.bin: magic ไม่ตรง');
  o += 4;
  const ver = dv.getUint16(o, true); o += 2;
  if (ver !== VERSION) throw new Error(`sprites.bin: version ${ver} ไม่รองรับ`);
  const n = dv.getUint16(o, true); o += 2;
  const out = new Map<string, SpriteEntry>();
  const td = new TextDecoder();
  for (let i = 0; i < n; i++) {
    const nl = dv.getUint8(o++);
    const name = td.decode(new Uint8Array(buf, o, nl)); o += nl;
    const grid: Grid = { x0: dv.getFloat32(o, true), y0: dv.getFloat32(o + 4, true), cols: dv.getUint16(o + 8, true), rows: dv.getUint16(o + 10, true), pw: dv.getFloat32(o + 12, true), ph: dv.getFloat32(o + 16, true) };
    o += 20;
    const nd = dv.getUint8(o++);
    const nf = dv.getUint16(o, true); o += 2;
    const dirs: Frame[][] = [];
    for (let d = 0; d < nd; d++) {
      const frames: Frame[] = [];
      for (let f = 0; f < nf; f++) {
        const cnt = dv.getUint16(o, true); o += 2;
        const cells: Frame = new Array(cnt);
        for (let c = 0; c < cnt; c++) {
          const ix = dv.getUint8(o), iy = dv.getUint8(o + 1), h = dv.getUint8(o + 2) / HQ;
          const { sx, sy } = cellScreen(grid, ix, iy);
          const [nx, ny, nz] = octDec(dv.getUint8(o + 3), dv.getUint8(o + 4));
          cells[c] = { ix, iy, gx: sx, gz: sy + H_SCALE * h, h, nx, ny, nz, mat: dv.getUint8(o + 5) as Mat };
          o += 6;
        }
        frames.push(markEdges(cells, grid.cols));
      }
      dirs.push(frames);
    }
    out.set(name, { name, grid, dirs });
  }
  return out;
}
