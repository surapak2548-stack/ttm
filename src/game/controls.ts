// ปุ่มควบคุมบนจอ (G91 ข้อ 6 + D9) — DOM บางๆ ทับ canvas, ตรรกะลำดับ pointer อยู่ใน PointerRouter (ทดสอบแล้ว)
// จอยเดินลอยฝั่งซ้าย (ลากสั้นเดิน ลากยาววิ่ง) · แผ่นเล็ง/ยิงฝั่งขวา · ปุ่มกลิ้ง · สกิล 2×2 · ไอเทม 2

import { IPHONE_LAYOUT, PointerRouter, scaleLayout, type InputEvent, type Layout } from '../input/pointerRouter';
import { CSS_PX_PER_MM, type DeviceClass } from '../sim/units';
import type { Cmd } from '../sim/match';
import type { WeaponBase } from '../data/combat';

/** ชื่อสกิลตามธีมอาวุธ (กลไกเดียวกัน: ช่อง 1 = ลูกระเบิดไฟพุ่งไกล, ช่อง 2 = แรงระเบิดรอบตัว) */
export function skillNames(w: WeaponBase): [string, string] {
  return w === 'staff' ? ['ลูกไฟ', 'คลื่น'] : ['ระเบิด\nเพลิง', 'แรง\nกระแทก'];
}

export interface ControlState {
  move: { x: number; y: number }; // −1..1 (y ลง)
  aim: { x: number; y: number } | null; // ทิศเล็งปัจจุบัน (ขณะลากแผ่นเล็ง)
  lastAim: { x: number; y: number; t: number };
  firing: boolean;
  rollQueued: boolean;
  skillQueued: -1 | 0 | 1;
  skillAim: { x: number; y: number } | null;
  potionQueued: boolean;
  /** กำลังยิงจากการแตะ (ยังไม่ได้ลากเล็ง) → ใช้ทิศเล็งล่าสุดหรือทางที่หัน */
  tapFire: boolean;
  misPress: number; touches: number;
}

const JOY_R = 12; // มม.
const AIM_R = 10;
const AIM_DEAD = 0.1;

export class TouchControls {
  root: HTMLDivElement;
  router: PointerRouter;
  state: ControlState = { move: { x: 0, y: 0 }, aim: null, lastAim: { x: 0, y: -1, t: -99 }, firing: false, rollQueued: false, skillQueued: -1, skillAim: null, potionQueued: false, tapFire: false, misPress: 0, touches: 0 };
  private pxmm: number;
  private layout: Layout;
  private joyOrigin: { x: number; y: number } | null = null;
  private aimOrigin: { x: number; y: number } | null = null;
  private skillStart: { i: number; x: number; y: number; dragged: boolean } | null = null;
  private els: Record<string, HTMLDivElement> = {};
  private safe = { l: 0, b: 0 };
  cooldowns: [number, number] = [0, 0];
  skillReady: [boolean, boolean] = [true, true];
  potions = 1;
  now = 0;

  constructor(parent: HTMLElement, device: DeviceClass, private weapon: WeaponBase = 'pistol') {
    this.pxmm = CSS_PX_PER_MM[device];
    this.layout = device === 'tablet' ? scaleLayout(IPHONE_LAYOUT, 1.2) : IPHONE_LAYOUT;
    this.router = new PointerRouter(this.layout);
    this.root = document.createElement('div');
    this.root.id = 'controls';
    // ครอบเฉพาะโซนควบคุมด้านล่าง (~60 มม.) เพื่อไม่บังปุ่ม LAB/เมนูด้านบน · ลากเล็งเกินขอบได้ด้วย pointer capture
    this.root.style.cssText = `position:fixed;left:0;right:0;bottom:0;height:calc(${62 * this.pxmm}px + env(safe-area-inset-bottom));touch-action:none;z-index:2;pointer-events:auto`;  // #hud ปิด pointer-events ไว้ ต้องเปิดคืนที่นี่ (บั๊ก build 5: แตะปุ่มไม่ได้เลย)
    parent.append(this.root);
    const probe = document.createElement('div');
    probe.style.cssText = 'position:fixed;left:0;bottom:0;padding-left:env(safe-area-inset-left);padding-bottom:env(safe-area-inset-bottom);visibility:hidden';
    document.body.append(probe);
    const cs = getComputedStyle(probe);
    this.safe = { l: parseFloat(cs.paddingLeft) || 0, b: parseFloat(cs.paddingBottom) || 0 };
    probe.remove();
    this.build();
    this.root.addEventListener('pointerdown', (e) => this.onDown(e));
    this.root.addEventListener('pointermove', (e) => this.onMove(e));
    this.root.addEventListener('pointerup', (e) => this.onUp(e));
    this.root.addEventListener('pointercancel', (e) => this.onUp(e));
  }

  private mm(e: PointerEvent) {
    return { x: (e.clientX - this.safe.l) / this.pxmm, y: (innerHeight - this.safe.b - e.clientY) / this.pxmm };
  }
  /** ตำแหน่งในกล่อง root (ซึ่งอยู่ด้านล่างจอ) */
  private rootTop() {
    return innerHeight - this.root.getBoundingClientRect().height;
  }
  private px(xmm: number, ymm: number) {
    return { left: this.safe.l + xmm * this.pxmm, top: innerHeight - this.safe.b - ymm * this.pxmm - this.rootTop() };
  }

  private circle(name: string, x: number, y: number, r: number, label: string, cls = '') {
    const d = document.createElement('div');
    const p = this.px(x, y);
    const size = r * 2 * this.pxmm;
    d.className = `ctl ${cls}`;
    d.style.cssText = `position:absolute;left:${p.left - size / 2}px;top:${p.top - size / 2}px;width:${size}px;height:${size}px;border-radius:50%;display:flex;align-items:center;justify-content:center;pointer-events:none;font-size:${Math.max(10, size * 0.28)}px`;
    d.textContent = label;
    this.root.append(d);
    this.els[name] = d;
    return d;
  }

  private build() {
    const L = this.layout;
    this.circle('roll', L.roll.x, L.roll.y, L.roll.r * 0.7, 'กลิ้ง', 'roll');
    const names = [...skillNames(this.weapon), 'Lv5', 'Lv9'];
    L.skills.forEach((s, i) => this.circle(`skill${i}`, s.x, s.y, s.r, names[i]!, i < 2 ? 'skill' : 'skill locked'));
    this.circle('item0', L.items[0]!.x, L.items[0]!.y, L.items[0]!.r, 'ยา', 'item');
    this.circle('item1', L.items[1]!.x, L.items[1]!.y, L.items[1]!.r, 'Lv6', 'item locked');
    // จุดพักที่มองเห็นตลอด บอกว่าแตะตรงไหน (จอยจริงเกิดตรงที่นิ้วแตะในโซนซ้าย)
    const mz = L.move, az = L.aim;
    this.circle('joyRest', (mz.x0 + mz.x1) / 2, 15, JOY_R, 'ลากเพื่อเดิน\nลากยาว = วิ่ง', 'rest');
    this.circle('aimRest', 55, 15, AIM_R, 'ยิง\nแตะ/ลากเล็ง', 'rest aimrest');
    void az;
    this.circle('joyBase', 0, 0, JOY_R, '', 'joy').style.display = 'none';
    this.circle('joyKnob', 0, 0, 4, '', 'knob').style.display = 'none';
    this.circle('aimBase', 0, 0, AIM_R, '', 'aim').style.display = 'none';
    this.circle('aimKnob', 0, 0, 3.5, '', 'knob aimknob').style.display = 'none';
  }

  private place(name: string, xmm: number, ymm: number) {
    const el = this.els[name]!;
    const p = this.px(xmm, ymm);
    const size = parseFloat(el.style.width);
    el.style.left = `${p.left - size / 2}px`;
    el.style.top = `${p.top - size / 2}px`;
    el.style.display = 'flex';
  }

  private onDown(e: PointerEvent) {
    e.preventDefault();
    try { this.root.setPointerCapture(e.pointerId); } catch { /* pointer ที่จับไม่ได้ (เช่น จำลอง) ไม่ควรทำให้ปุ่มเสีย */ }
    const p = this.mm(e);
    this.state.touches++;
    this.handle(this.router.down(e.pointerId, p.x, p.y, e.timeStamp), p);
    if (this.router.ownerOf(e.pointerId)?.kind === 'none' && p.y < 57) this.state.misPress++;
  }
  private onMove(e: PointerEvent) {
    const p = this.mm(e);
    this.handle(this.router.move(e.pointerId, p.x, p.y, e.timeStamp), p);
  }
  private onUp(e: PointerEvent) {
    const p = this.mm(e);
    this.handle(this.router.up(e.pointerId, p.x, p.y), p);
  }

  private handle(evs: InputEvent[], p: { x: number; y: number }) {
    const S = this.state;
    for (const ev of evs) {
      switch (ev.type) {
        case 'moveStart': {
          // ฐานจอยถูกบีบให้วงอยู่ในโซน
          const z = this.layout.move;
          const ox = Math.min(Math.max(ev.x, z.x0 + JOY_R * 0.5), z.x1), oy = Math.min(Math.max(ev.y, z.y0 + JOY_R * 0.5), z.y1);
          this.joyOrigin = { x: ox, y: oy };
          this.place('joyBase', ox, oy); this.place('joyKnob', ox, oy);
          this.els.joyRest!.style.display = 'none';
          this.setMove(ev.x, ev.y);
          break;
        }
        case 'moveDrag': this.setMove(ev.x, ev.y); break;
        case 'moveEnd':
          this.joyOrigin = null; S.move = { x: 0, y: 0 };
          this.els.joyBase!.style.display = 'none'; this.els.joyKnob!.style.display = 'none';
          this.els.joyRest!.style.display = 'flex';
          break;
        case 'aimStart':
          this.aimOrigin = { x: ev.x, y: ev.y };
          this.place('aimBase', ev.x, ev.y); this.place('aimKnob', ev.x, ev.y);
          this.els.aimRest!.style.display = 'none';
          // แตะ = ยิงทันทีไปทางเล็งล่าสุด (หรือทางที่หัน) · ลากเพื่อเปลี่ยนทิศ
          S.aim = null; S.firing = true; S.tapFire = true;
          break;
        case 'aimDrag': this.setAim(ev.x, ev.y); break;
        case 'aimEnd':
          this.aimOrigin = null; S.aim = null; S.firing = false; S.tapFire = false;
          this.els.aimBase!.style.display = 'none'; this.els.aimKnob!.style.display = 'none';
          this.els.aimRest!.style.display = 'flex';
          break;
        case 'roll': S.rollQueued = true; this.pulse('roll'); break;
        case 'skillDown':
          if (ev.i < 2) this.skillStart = { i: ev.i, x: ev.x, y: ev.y, dragged: false };
          break;
        case 'skillDrag':
          if (this.skillStart && Math.hypot(ev.x - this.skillStart.x, ev.y - this.skillStart.y) > 3) this.skillStart.dragged = true;
          if (this.skillStart?.dragged) S.skillAim = { x: ev.x - this.skillStart.x, y: -(ev.y - this.skillStart.y) };
          break;
        case 'skillUp': {
          const st = this.skillStart;
          this.skillStart = null;
          if (!st || st.i > 1) break;
          const back = Math.hypot(ev.x - st.x, ev.y - st.y) < 3;
          if (st.dragged && back) { S.skillAim = null; break; } // ลากกลับกลางปุ่ม = ยกเลิก
          S.skillQueued = st.i as 0 | 1;
          this.pulse(`skill${st.i}`);
          break;
        }
        case 'item': if (ev.i === 0) { S.potionQueued = true; this.pulse('item0'); } break;
      }
    }
    void p;
  }

  private setMove(x: number, y: number) {
    const o = this.joyOrigin!;
    let dx = (x - o.x) / JOY_R, dy = -(y - o.y) / JOY_R;
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    const mag = Math.hypot(dx, dy);
    this.state.move = mag < 0.08 ? { x: 0, y: 0 } : { x: dx, y: dy };
    this.place('joyKnob', o.x + dx * JOY_R, o.y - dy * JOY_R);
    this.els.joyBase!.classList.toggle('running', mag >= 0.75);
  }

  private setAim(x: number, y: number) {
    const o = this.aimOrigin!;
    let dx = (x - o.x) / AIM_R, dy = -(y - o.y) / AIM_R;
    const l = Math.hypot(dx, dy);
    if (l > 1) { dx /= l; dy /= l; }
    this.place('aimKnob', o.x + dx * AIM_R, o.y - dy * AIM_R);
    if (Math.hypot(dx, dy) > AIM_DEAD) {
      this.state.aim = { x: dx, y: dy };
      this.state.firing = true;
      this.state.tapFire = false;
      this.state.lastAim = { x: dx, y: dy, t: this.now };
    } else if (!this.state.tapFire) this.state.firing = false;
  }

  private pulse(name: string) {
    const el = this.els[name];
    if (!el) return;
    el.classList.remove('pulse');
    void el.offsetWidth;
    el.classList.add('pulse');
  }

  /** แปลงสถานะเป็นคำสั่ง sim หนึ่ง tick แล้วล้างคิวปุ่มกดครั้งเดียว */
  toCmd(): Cmd {
    const S = this.state;
    const recent = this.now - S.lastAim.t <= 0.6;
    const aim = S.aim ?? (recent ? S.lastAim : null);
    const skillDir = S.skillAim ?? aim;
    const c: Cmd = {
      mx: S.move.x, my: S.move.y,
      aimX: (S.skillQueued >= 0 ? skillDir?.x : aim?.x) ?? 0, aimY: (S.skillQueued >= 0 ? skillDir?.y : aim?.y) ?? 0,
      fire: S.firing, roll: S.rollQueued, skill: S.skillQueued, potion: S.potionQueued,
    };
    S.rollQueued = false; S.skillQueued = -1; S.potionQueued = false;
    if (c.skill >= 0) S.skillAim = null;
    return c;
  }

  /** อัปเดตหน้าตาปุ่ม (คูลดาวน์/มานา/ยา) */
  paint() {
    for (const i of [0, 1] as const) {
      const el = this.els[`skill${i}`]!;
      const cd = Math.max(0, this.cooldowns[i]);
      el.style.setProperty('--cd', `${cd > 0 ? Math.min(1, cd / (i === 0 ? 4 : 6)) * 360 : 0}deg`);
      el.classList.toggle('nomana', !this.skillReady[i]);
    }
    this.els.item0!.textContent = this.potions > 0 ? `ยา ${this.potions}` : 'ยา 0';
    this.els.item0!.classList.toggle('empty', this.potions <= 0);
  }

  destroy() { this.root.remove(); }
}
