// Palette 2 ชุด (G89 ข.3) — เป็น token ทั้งหมด ฉากเปลี่ยนได้โดยไม่แตะโค้ด render

export type RGB = [number, number, number];
const hex = (h: string): RGB => [parseInt(h.slice(1, 3), 16) / 255, parseInt(h.slice(3, 5), 16) / 255, parseInt(h.slice(5, 7), 16) / 255];
const mul = (c: RGB, k: number): RGB => [c[0] * k, c[1] * k, c[2] * k];

export interface Palette {
  id: 'moon' | 'dawn';
  name: string;
  clear: RGB;
  ambient: RGB;
  /** แสงจันทร์: มุมทิศ (rad, 0 = แสงมาจากซ้าย) และมุมเงย */
  moonAz: number;
  moonElev: number;
  moonCol: RGB;
  grassDark: RGB;
  grassLight: RGB;
  ground: RGB;
  sodium: RGB;
  lantern: RGB;
  lens: RGB;
  dust: RGB;
  fog: { col: RGB; alpha: number } | null;
  /** สีวัสดุตามลำดับ MAT ใน bake.ts */
  mats: RGB[];
}

const MATS: RGB[] = [
  hex('#c4b6a6'), // cloth เสื้อคลุม
  hex('#e2c2a6'), // skin
  hex('#aab3bf'), // metal
  hex('#ffffff'), // glow (ใช้สีแสงของเจ้าของ)
  hex('#c8d6cd'), // rubber
  hex('#d8d6cf'), // sole รองเท้าผ้าใบ
  hex('#8f9196'), // stone
  hex('#5f7a4c'), // moss
  hex('#6a5646'), // wood
  hex('#9a5a3c'), // rust
  hex('#9fd8ff'), // glass (เลนส์เรืองแสง)
  hex('#d9d3c4'), // bone
  // ตัวละครฉบับละเอียด (สีวัสดุ = albedo ก่อนลงแสงจันทร์)
  hex('#b4483a'), // coat เสื้อโค้ตแดงเลือดหมู
  hex('#8a3b33'), // mantle ผ้าคลุมไหล่ (เข้มกว่าเสื้อโค้ต)
  hex('#e0cfae'), // shirt เสื้อเชิ้ตครีม
  hex('#e0a83c'), // scarf ผ้าพันคอมัสตาร์ด
  hex('#8a6448'), // leather หนัง (บูต เข็มขัด ถุงมือ)
  hex('#dcd8d2'), // hair ผมสีเงิน
  hex('#62656f'), // trousers กางเกงเทาเข้ม
  hex('#93a05e'), // olive เสื้อกันฝนยางเขียวขี้ม้า
  hex('#545c62'), // mask ยางหน้ากาก/บูตยาง
  hex('#d8aa4c'), // brass ทองเหลือง
  hex('#e2bb3e'), // glove ถุงมือยางเหลือง
  hex('#7b5d45'), // hat หมวกหนัง
  // ชุดตัวละครแนวแฟนตาซีมืด (สีหม่น + ลงแสงจันทร์ด้วย DESAT ใน charShade)
  hex('#b7bec6'), // steel เกราะเหล็กขัด
  hex('#7b8189'), // chain เสื้อเกราะโซ่
  hex('#7d4a44'), // tabard ผ้าคาดแดงหม่น
  hex('#c8c3b8'), // robe ชุดคลุมเทาอ่อน
  hex('#6b6760'), // robeDark ผ้าคลุมไหล่/ฮู้ดเข้ม
  hex('#121114'), // hoodIn เงาในฮู้ด/ช่องมองหมวก
  hex('#62646c'), // cloak ผ้าคลุมหลังเทาเข้ม
  hex('#c9a656'), // gold ขอบทอง
  hex('#e6e2d8'), // ivory เกราะ/ชุดขาว
  hex('#dedbd3'), // feather ขนปีก
  hex('#7a6a55'), // fur ขนสัตว์ที่บ่า
  hex('#3b3f4a'), // vest เสื้อกั๊กหนังเข้ม
  hex('#6e6d72'), // robeBlack ชุดคลุมสีถ่าน (จอมเวท)
  hex('#80684f'), // leatherDark หนังเข้มเก่า
];

export const PALETTES: Record<Palette['id'], Palette> = {
  moon: {
    id: 'moon',
    name: 'คืนจันทร์ซีด',
    clear: hex('#07090d'),
    ambient: mul(hex('#9FB4D8'), 0.95),
    moonAz: (-128 * Math.PI) / 180, // จากซ้ายบน
    moonElev: (38 * Math.PI) / 180,
    moonCol: hex('#9FB4D8'),
    grassDark: hex('#22382A'),
    grassLight: hex('#5E7F52'),
    ground: hex('#2A241E'),
    sodium: hex('#FFB347'),
    lantern: hex('#FF8A3D'),
    lens: hex('#9fd8ff'),
    dust: hex('#3a4252'),
    fog: null,
    mats: MATS,
  },
  dawn: {
    id: 'dawn',
    name: 'รุ่งหมอกควัน',
    clear: hex('#100e14'),
    ambient: mul(hex('#b4a9c4'), 1.05),
    moonAz: (-160 * Math.PI) / 180, // ต่ำทางซ้าย → เงายาว
    moonElev: (17 * Math.PI) / 180,
    moonCol: hex('#d6c3d8'),
    grassDark: hex('#2b3a30'),
    grassLight: hex('#7a8f66'),
    ground: hex('#2e2830'),
    sodium: hex('#ffbe6b'),
    lantern: hex('#ff9a52'),
    lens: hex('#b8e2ff'),
    dust: hex('#4a4552'),
    fog: { col: hex('#8d8199'), alpha: 0.22 },
    mats: MATS,
  },
};

/** ทิศแสงจันทร์ (จากพื้นชี้ไปหาจันทร์) ในพิกัด x ขวา, y ขึ้น, z ลงจอ */
export function moonDir(p: Palette) {
  const c = Math.cos(p.moonElev);
  return { x: Math.cos(p.moonAz) * c, y: Math.sin(p.moonElev), z: Math.sin(p.moonAz) * c };
}
/** ทิศเงาบนพื้นต่อความสูง 1 หน่วย */
export function shadowVec(p: Palette) {
  const d = moonDir(p);
  const k = 1 / Math.tan(p.moonElev);
  const l = Math.hypot(d.x, d.z) || 1;
  return { x: (-d.x / l) * k, y: (-d.z / l) * k };
}
