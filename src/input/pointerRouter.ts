// ลำดับ pointer ของผังปุ่ม iPhone/iPad (G98 ข้อ 7, ผังตาม G91 ข้อ 6)
// กติกา:
//  1) ทดสอบชนตามลำดับ: ปุ่มกลิ้ง > ปุ่มสกิล > ปุ่มไอเทม > แผ่นเล็ง > จอยเดิน (ปุ่มชนะโซนที่ซ้อน)
//  2) pointer เป็นของตัวควบคุมที่มันเริ่มต้น จนกว่าจะยกนิ้ว ตัวอื่นไม่รับ
//  3) จอยเดินและแผ่นเล็งรับได้ทีละ 1 นิ้ว นิ้วที่สองในโซนเดียวกันถูกเมิน
//  4) ปุ่มกลิ้งกลิ้งทันทีตอน touch-down · ถ้าลากต่อเข้าโซนแผ่นเล็งภายใน 400 ms และแผ่นเล็งว่าง
//     แผ่นเล็งรับนิ้วนั้นต่อเป็นการเล็งใหม่
// ทั้งหมดเป็นฟังก์ชันล้วน (ไม่แตะ DOM) พิกัดเป็น มม. จากมุมล่างซ้ายของพื้นที่ปลอดภัย

export interface Circle { x: number; y: number; r: number }
export interface Rect { x0: number; y0: number; x1: number; y1: number }

export interface Layout {
  move: Rect;
  aim: Rect;
  roll: Circle; // รัศมีพื้นที่สัมผัส (รวมเผื่อ)
  skills: Circle[];
  items: Circle[];
  rollHandoffMs: number;
}

export const IPHONE_LAYOUT: Layout = {
  move: { x0: 0, y0: 0, x1: 28, y1: 30 },
  aim: { x0: 44, y0: 0, x1: 65.1, y1: 30 },
  roll: { x: 36, y: 13, r: 10 }, // Ø14 + เผื่อ 3 มม. รอบวง = Ø20
  skills: [
    { x: 44.1, y: 38, r: 5.5 }, { x: 57.6, y: 38, r: 5.5 },
    { x: 44.1, y: 51.5, r: 5.5 }, { x: 57.6, y: 51.5, r: 5.5 },
  ],
  items: [{ x: 8, y: 42, r: 5 }, { x: 20, y: 42, r: 5 }],
  rollHandoffMs: 400,
};

export function scaleLayout(l: Layout, k: number): Layout {
  const c = (o: Circle): Circle => ({ x: o.x * k, y: o.y * k, r: o.r * k });
  const r = (o: Rect): Rect => ({ x0: o.x0 * k, y0: o.y0 * k, x1: o.x1 * k, y1: o.y1 * k });
  return { ...l, move: r(l.move), aim: r(l.aim), roll: c(l.roll), skills: l.skills.map(c), items: l.items.map(c) };
}

export type Owner =
  | { kind: 'move' } | { kind: 'aim' } | { kind: 'roll' }
  | { kind: 'skill'; i: number } | { kind: 'item'; i: number } | { kind: 'none' };

export type InputEvent =
  | { type: 'moveStart' | 'moveDrag' | 'moveEnd'; x: number; y: number }
  | { type: 'aimStart' | 'aimDrag' | 'aimEnd'; x: number; y: number }
  | { type: 'roll' }
  | { type: 'skillDown' | 'skillDrag' | 'skillUp'; i: number; x: number; y: number }
  | { type: 'item'; i: number };

const inRect = (r: Rect, x: number, y: number) => x >= r.x0 && x <= r.x1 && y >= r.y0 && y <= r.y1;
const inCircle = (c: Circle, x: number, y: number) => (x - c.x) ** 2 + (y - c.y) ** 2 <= c.r * c.r;

export function hitTest(l: Layout, x: number, y: number): Owner {
  if (inCircle(l.roll, x, y)) return { kind: 'roll' };
  for (let i = 0; i < l.skills.length; i++) if (inCircle(l.skills[i]!, x, y)) return { kind: 'skill', i };
  for (let i = 0; i < l.items.length; i++) if (inCircle(l.items[i]!, x, y)) return { kind: 'item', i };
  if (inRect(l.aim, x, y)) return { kind: 'aim' };
  if (inRect(l.move, x, y)) return { kind: 'move' };
  return { kind: 'none' };
}

interface Track { owner: Owner; downAt: number }

export class PointerRouter {
  private tracks = new Map<number, Track>();
  constructor(public layout: Layout) {}

  private busy(kind: 'move' | 'aim'): boolean {
    for (const t of this.tracks.values()) if (t.owner.kind === kind) return true;
    return false;
  }

  ownerOf(id: number): Owner | undefined {
    return this.tracks.get(id)?.owner;
  }

  down(id: number, x: number, y: number, tMs: number): InputEvent[] {
    let owner = hitTest(this.layout, x, y);
    if ((owner.kind === 'move' || owner.kind === 'aim') && this.busy(owner.kind)) owner = { kind: 'none' };
    this.tracks.set(id, { owner, downAt: tMs });
    switch (owner.kind) {
      case 'move': return [{ type: 'moveStart', x, y }];
      case 'aim': return [{ type: 'aimStart', x, y }];
      case 'roll': return [{ type: 'roll' }];
      case 'skill': return [{ type: 'skillDown', i: owner.i, x, y }];
      case 'item': return [{ type: 'item', i: owner.i }];
      default: return [];
    }
  }

  move(id: number, x: number, y: number, tMs: number): InputEvent[] {
    const tr = this.tracks.get(id);
    if (!tr) return [];
    const o = tr.owner;
    if (o.kind === 'roll') {
      if (tMs - tr.downAt <= this.layout.rollHandoffMs && inRect(this.layout.aim, x, y) && !this.busy('aim')) {
        tr.owner = { kind: 'aim' };
        return [{ type: 'aimStart', x, y }];
      }
      return [];
    }
    if (o.kind === 'move') return [{ type: 'moveDrag', x, y }];
    if (o.kind === 'aim') return [{ type: 'aimDrag', x, y }];
    if (o.kind === 'skill') return [{ type: 'skillDrag', i: o.i, x, y }];
    return [];
  }

  up(id: number, x: number, y: number): InputEvent[] {
    const tr = this.tracks.get(id);
    if (!tr) return [];
    this.tracks.delete(id);
    const o = tr.owner;
    if (o.kind === 'move') return [{ type: 'moveEnd', x, y }];
    if (o.kind === 'aim') return [{ type: 'aimEnd', x, y }];
    if (o.kind === 'skill') return [{ type: 'skillUp', i: o.i, x, y }];
    return [];
  }

  cancelAll(): InputEvent[] {
    const out: InputEvent[] = [];
    for (const id of [...this.tracks.keys()]) out.push(...this.up(id, 0, 0));
    return out;
  }
}
