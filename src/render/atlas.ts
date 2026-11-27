// Glyph atlas R8 1024×1024 — วาดด้วย Canvas2D ตอนโหลด (ช่องละ 64×96 px, 16×10 ช่อง)

export const ATLAS_SIZE = 1024;
export const CELL_W = 64;
export const CELL_H = 96;
export const COLS = 16;

/** ลำดับความหนาแน่น 10 ระดับ (มืด → สว่าง) สำหรับลงเงาด้วยตัวอักษร */
export const RAMP = [' ', '.', ',', ':', ';', '-', '=', '+', '*', '#', '%', '@'];
/** กลิฟเส้นหญ้าตามมุม */
/** ramp ของตัวละคร (เรียงตามพื้นที่หมึก): เห็นเป็นตัวอักษรชัด ไม่ใช่บล็อกสี */
export const CHAR_RAMP = ['.', ':', '-', '=', '+', '*', 'o', 'e', 'a', '%', '#', '&', '@'];
export const GRASS = ['|', '/', '\\', '(', ')', 'ı', 'l', '`', ',', "'", '·', '*'];
export const GROUND = ['.', ',', '`', "'", ':', '·', '_', '~'];
export const SOLID = ['∩', '▓', '▒', '░', '█', '†', '╫', '┼', '║', '^', '▲', '≡', 'o', 'Ψ', 'Y', '│', '╤', '[', ']', '▄', '▀'];
/** ช่องพิเศษ: วงเบลอสำหรับเงา (ไม่ใช่ตัวอักษร) */
export const BLOB = '\u0000blob';
/** ช่องพิเศษ: สี่เหลี่ยมทึบเต็มช่อง (ฉากหลังทึบใต้ตัวละคร) */
export const FULL = '\u0000full';

/** ตัวเลขดาเมจ + กลิฟกระสุน/เขตเตือน */
export const FX = ['0', '1', '2', '3', '4', '5', '6', '7', '8', '9', '>', '•', '◦', '!', 'x', '^', 'v', '<'];
const ALL = [...new Set([...RAMP, ...GRASS, ...GROUND, ...SOLID, ...FX, ...CHAR_RAMP, 'A', 'B', 'C', BLOB, FULL])];

export interface Atlas {
  canvas: HTMLCanvasElement;
  index: Map<string, number>;
  id(ch: string): number;
}

export function buildAtlas(fontFamily: string): Atlas {
  const c = document.createElement('canvas');
  c.width = ATLAS_SIZE;
  c.height = ATLAS_SIZE;
  const g = c.getContext('2d')!;
  g.fillStyle = '#000';
  g.fillRect(0, 0, ATLAS_SIZE, ATLAS_SIZE);
  g.fillStyle = '#fff';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  g.font = `${Math.round(CELL_H * 0.78)}px ${fontFamily}`;
  const index = new Map<string, number>();
  ALL.forEach((ch, i) => {
    const x = (i % COLS) * CELL_W;
    const y = Math.floor(i / COLS) * CELL_H;
    index.set(ch, i);
    if (ch === BLOB) {
      const grd = g.createRadialGradient(x + CELL_W / 2, y + CELL_H / 2, 0, x + CELL_W / 2, y + CELL_H / 2, CELL_W / 2);
      grd.addColorStop(0, 'rgba(255,255,255,1)');
      grd.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = grd;
      g.fillRect(x, y, CELL_W, CELL_H);
      g.fillStyle = '#fff';
      return;
    }
    if (ch === FULL) { g.fillRect(x, y, CELL_W, CELL_H); return; }
    g.save();
    g.beginPath();
    g.rect(x, y, CELL_W, CELL_H);
    g.clip();
    g.fillText(ch, x + CELL_W / 2, y + CELL_H / 2 + 2);
    g.restore();
  });
  return { canvas: c, index, id: (ch) => index.get(ch) ?? 0 };
}

export function uploadAtlas(gl: WebGL2RenderingContext, a: Atlas): WebGLTexture {
  const t = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, t);
  gl.pixelStorei(gl.UNPACK_PREMULTIPLY_ALPHA_WEBGL, false);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.R8, gl.RED, gl.UNSIGNED_BYTE, a.canvas);
  gl.generateMipmap(gl.TEXTURE_2D);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR_MIPMAP_LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, gl.CLAMP_TO_EDGE);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, gl.CLAMP_TO_EDGE);
  return t;
}
