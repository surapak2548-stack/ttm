// ไฟล์สไปรต์ที่อบแล้ว (public/sprites.bin) — 9 ไบต์ต่อไมโครเซลล์
// header: 'TTMS' u32, version u16, entries u16
// entry: nameLen u8, name, x0 f32, y0 f32, cols u16, rows u16, pw f32, ph f32, dirs u8, frames u16, แล้ว (dirs×frames) × [count u16, cells…]
// cell: ix u8, iy u8, gx i8 (/24), gz i8 (/24), h u8 (/36), nx i8, ny i8, nz i8 (/127), mat u8

import type { Frame, Grid, Mat } from './bake';

export interface SpriteEntry { name: string; grid: Grid; dirs: Frame[][] }
const MAGIC = 0x534d5454; // 'TTMS'
const VERSION = 2;
const GQ = 24, HQ = 36, NQ = 127;
const q8 = (v: number, s: number) => Math.max(-127, Math.min(127, Math.round(v * s)));
const qu8 = (v: number, s: number) => Math.max(0, Math.min(255, Math.round(v * s)));

export function encodeSprites(entries: SpriteEntry[]): Uint8Array {
  let size = 8;
  const names = entries.map((e) => new TextEncoder().encode(e.name));
  entries.forEach((e, i) => {
    size += 1 + names[i]!.length + 4 + 4 + 2 + 2 + 4 + 4 + 1 + 2;
    for (const d of e.dirs) for (const f of d) size += 2 + f.length * 9;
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
        dv.setUint8(o++, c.ix); dv.setUint8(o++, c.iy);
        dv.setInt8(o++, q8(c.gx, GQ)); dv.setInt8(o++, q8(c.gz, GQ)); dv.setUint8(o++, qu8(c.h, HQ));
        dv.setInt8(o++, q8(c.nx, NQ)); dv.setInt8(o++, q8(c.ny, NQ)); dv.setInt8(o++, q8(c.nz, NQ));
        dv.setUint8(o++, c.mat);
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
          cells[c] = {
            ix: dv.getUint8(o), iy: dv.getUint8(o + 1),
            gx: dv.getInt8(o + 2) / GQ, gz: dv.getInt8(o + 3) / GQ, h: dv.getUint8(o + 4) / HQ,
            nx: dv.getInt8(o + 5) / NQ, ny: dv.getInt8(o + 6) / NQ, nz: dv.getInt8(o + 7) / NQ,
            mat: dv.getUint8(o + 8) as Mat,
          };
          o += 9;
        }
        frames.push(cells);
      }
      dirs.push(frames);
    }
    out.set(name, { name, grid, dirs });
  }
  return out;
}
