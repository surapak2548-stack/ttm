// รายชื่อตัวละครที่เลือกเล่นได้ (ออกแบบเองตามแนวภาพที่ผู้ใช้ส่งมา: แฟนตาซีมืดสมจริง ไม่ลอกตัวละครใด)
import { ashSorcerer, greySeer, hoodedHunter, ironWarden, duelist, silverPriestess, wingedPaladin, type Model, type Pose } from './bake';

export interface CharDef {
  id: string;
  name: string;
  model: Model<Pose>;
  /** แสงจุดของตัว: lantern = อุ่น (ตะเกียง/วงแหวน), lens = ฟ้าซีด (ตา/ผลึก) */
  light: { kind: 'lantern' | 'lens'; r: number; i: number };
}

export const ROSTER: CharDef[] = [
  { id: 'warden', name: 'ผู้คุมเหล็ก', model: ironWarden, light: { kind: 'lantern', r: 6, i: 1.1 } },
  { id: 'seer', name: 'ผู้ร่ายคลุมเทา', model: greySeer, light: { kind: 'lens', r: 3.5, i: 0.7 } },
  { id: 'paladin', name: 'ผู้พิทักษ์ปีกขาว', model: wingedPaladin, light: { kind: 'lantern', r: 4.5, i: 0.8 } },
  { id: 'duelist', name: 'มือปืนหมวกขนนก', model: duelist, light: { kind: 'lantern', r: 2.5, i: 0.4 } },
  { id: 'priestess', name: 'นักบวชผมเงิน', model: silverPriestess, light: { kind: 'lens', r: 4.5, i: 0.9 } },
  { id: 'sorcerer', name: 'จอมเวทคลุมดำ', model: ashSorcerer, light: { kind: 'lens', r: 4, i: 0.8 } },
  { id: 'hunter', name: 'ผู้ล่าคลุมฮู้ด', model: hoodedHunter, light: { kind: 'lens', r: 2.5, i: 0.5 } },
];
