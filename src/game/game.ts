// โหมดเล่น (M2): ดวลบอต หรือ สนามฝึก — sim 60 Hz + บอต + ปุ่มบนจอ/คีย์บอร์ด + ชั้นภาพเสริม + HUD

import { deriveWeapon, type WeaponBase } from '../data/combat';
import { Bot, PracticeTarget } from '../sim/bot';
import { DT, MOVE, newMatch, step, type Cmd, type MatchState } from '../sim/match';
import { standardCombatant } from '../sim/stats';
import type { DeviceClass } from '../sim/units';
import type { StressScene } from '../scene/stress';
import type { Light } from '../render/renderer';
import { TouchControls } from './controls';

export type Mode = 'duel' | 'training';
export interface GameOpts { mode: Mode; weapon: WeaponBase; botWeapon: WeaponBase; s: number; seed: number; level: number }

interface Floater { x: number; y: number; v: number; t0: number; crit: boolean; graze: boolean; mine: boolean }

export class Game {
  m: MatchState;
  controls: TouchControls;
  private bot: Bot | null;
  private target: PracticeTarget | null;
  private acc = 0;
  private floaters: Floater[] = [];
  private keys = new Set<string>();
  private mouse = { x: 0, y: 0, down: false, active: false };
  private hud: HTMLDivElement;
  private trainingEl: HTMLDivElement | null = null;
  private resultShown = false;
  /** สนามฝึก: ด่าน C ข้อ 1 — อัตราโดนต่อระยะ (8/14/20 เซลล์) นับเฉพาะนัดในระยะ */
  training = { buckets: { 8: [0, 0], 14: [0, 0], 20: [0, 0] } as Record<number, [number, number]>, pending: new Map<number, number>(), started: 0 };
  onExit: (() => void) | null = null;

  constructor(private scene: StressScene, private root: HTMLElement, private device: DeviceClass, public opts: GameOpts) {
    const pw = deriveWeapon(opts.weapon, 'raw', 'none');
    const bw = deriveWeapon(opts.botWeapon, 'raw', 'none');
    const spawns = opts.mode === 'training' ? { a: { x: 28, y: 66 }, b: { x: 28, y: 52 } } : undefined;
    this.m = newMatch(opts.seed, { c: standardCombatant(opts.level, pw.power), weapon: pw }, { c: standardCombatant(opts.level, bw.power), weapon: bw }, spawns);
    this.bot = opts.mode === 'duel' ? new Bot(1, opts.s, opts.seed) : null;
    this.target = opts.mode === 'training' ? new PracticeTarget(opts.seed) : null;
    this.controls = new TouchControls(root, device);
    this.hud = document.createElement('div');
    this.hud.id = 'matchHud';
    root.append(this.hud);
    if (opts.mode === 'training') {
      this.trainingEl = document.createElement('div');
      this.trainingEl.className = 'panel';
      this.trainingEl.id = 'training';
      root.append(this.trainingEl);
    }
    scene.overlay = { lights: () => this.lights(), stamps: () => this.stamps(), draw: (s) => this.draw(s) };
    scene.frozen = false;
    scene.showcase = false;
    addEventListener('keydown', this.onKey);
    addEventListener('keyup', this.onKey);
    addEventListener('mousemove', this.onMouse);
    addEventListener('mousedown', this.onMouse);
    addEventListener('mouseup', this.onMouse);
  }

  destroy() {
    this.controls.destroy();
    this.hud.remove();
    this.trainingEl?.remove();
    this.scene.overlay = null;
    this.scene.actors.forEach((a) => { a.visible = true; });
    removeEventListener('keydown', this.onKey);
    removeEventListener('keyup', this.onKey);
    removeEventListener('mousemove', this.onMouse);
    removeEventListener('mousedown', this.onMouse);
    removeEventListener('mouseup', this.onMouse);
  }

  private onKey = (e: KeyboardEvent) => {
    if (e.type === 'keydown') this.keys.add(e.code); else this.keys.delete(e.code);
    if (e.type === 'keydown' && ['Space', 'Digit1', 'Digit2', 'Digit9'].includes(e.code)) {
      const S = this.controls.state;
      if (e.code === 'Space') S.rollQueued = true;
      if (e.code === 'Digit1') S.skillQueued = 0;
      if (e.code === 'Digit2') S.skillQueued = 1;
      if (e.code === 'Digit9') S.potionQueued = true;
    }
  };
  private onMouse = (e: MouseEvent) => {
    if ((e.target as HTMLElement)?.closest?.('.panel')) return;
    this.mouse.x = e.clientX; this.mouse.y = e.clientY; this.mouse.active = true;
    if (e.type === 'mousedown' && e.button === 0) this.mouse.down = true;
    if (e.type === 'mouseup' && e.button === 0) this.mouse.down = false;
  };

  /** คำสั่งผู้เล่น: ปุ่มบนจอ + คีย์บอร์ด/เมาส์ (สำหรับทดสอบบน PC) */
  private playerCmd(camToScreen: (x: number, y: number) => { x: number; y: number }): Cmd {
    const c = this.controls.toCmd();
    const k = this.keys;
    const kx = (k.has('KeyD') ? 1 : 0) - (k.has('KeyA') ? 1 : 0), ky = (k.has('KeyS') ? 1 : 0) - (k.has('KeyW') ? 1 : 0);
    if (kx || ky) {
      const l = Math.hypot(kx, ky);
      const sp = k.has('ShiftLeft') || k.has('ShiftRight') ? 1 : 0.62;
      c.mx = (kx / l) * sp; c.my = (ky / l) * sp;
    }
    if (this.mouse.active && (this.mouse.down || c.skill >= 0)) {
      const p = this.m.fighters[0];
      const sp = camToScreen(p.x, p.y);
      c.aimX = this.mouse.x - sp.x; c.aimY = this.mouse.y - sp.y;
      if (this.mouse.down) c.fire = true;
    }
    return c;
  }

  update(dtMs: number, camToScreen: (x: number, y: number) => { x: number; y: number }): number {
    this.acc += Math.min(dtMs, 100) / 1000;
    let ticks = 0;
    while (this.acc >= DT && ticks < 6) {
      this.acc -= DT;
      ticks++;
      this.controls.now = this.m.t;
      const pc = this.playerCmd(camToScreen);
      const bc = this.bot ? this.bot.think(this.m) : this.target!.think();
      const before = new Set(this.m.projectiles.map((p) => p.trigger));
      step(this.m, [pc, bc]);
      this.collect(before);
      if (this.target && this.m.fighters[1].dead) this.respawnTarget();
      if (this.target && this.m.over) { this.m.over = false; this.m.winner = null; }
    }
    this.sync(dtMs / 1000);
    this.paintHud();
    return ticks;
  }

  private respawnTarget() {
    const f = this.m.fighters[1];
    f.dead = false; f.hp = f.hpMax;
    const p = this.m.fighters[0];
    f.x = Math.max(6, Math.min(50, p.x + (this.m.rng.next() - 0.5) * 16));
    f.y = Math.max(6, Math.min(74, p.y - 10 - this.m.rng.next() * 8));
  }

  private collect(before: Set<number>) {
    for (const e of this.m.events) {
      if (e.kind === 'burn' || e.kind === 'fire') continue;
      this.floaters.push({ x: e.x, y: e.y - 3.2, v: e.dmg, t0: this.m.t, crit: e.crit, graze: e.graze, mine: e.attacker === 0 });
      const a = this.scene.actors[e.target];
      if (a) a.flash = 0.12;
    }
    if (this.floaters.length > 60) this.floaters.splice(0, this.floaters.length - 60);
    if (!this.target) return;
    // สนามฝึก: ผูกการลั่นไกใหม่ของผู้เล่นกับระยะตอนยิง แล้วเช็กว่าโดนหรือไม่จาก m.trig
    const [p, t] = this.m.fighters;
    const d = Math.hypot(p.x - t.x, p.y - t.y);
    for (const pr of this.m.projectiles) {
      if (pr.owner !== 0 || before.has(pr.trigger) || this.training.pending.has(pr.trigger)) continue;
      const b = d >= 5 && d < 11 ? 8 : d >= 11 && d < 17 ? 14 : d >= 17 && d < 23 ? 20 : 0;
      if (b) { this.training.pending.set(pr.trigger, b); this.training.buckets[b]![1]++; }
    }
    for (const [trig, b] of this.training.pending) {
      if (this.m.trig.has(trig)) { this.training.buckets[b]![0]++; this.training.pending.delete(trig); }
      else if (!this.m.projectiles.some((q) => q.trigger === trig)) this.training.pending.delete(trig);
    }
  }

  /** ส่งสถานะ sim ให้ตัวละครในฉาก */
  private sync(dt: number) {
    this.m.fighters.forEach((f, i) => {
      const a = this.scene.actors[i]!;
      a.x = f.x; a.y = f.y; a.vx = f.vx; a.vy = f.vy;
      a.flash = Math.max(0, a.flash - dt);
      const fx = Math.cos(f.face), fy = Math.sin(f.face);
      a.face = ((Math.round(Math.atan2(-fx, fy) / (Math.PI / 4)) % 8) + 8) % 8;
      const sp = Math.hypot(f.vx, f.vy);
      const next = f.dead ? 'death' : f.roll ? 'roll' : f.cast || f.lock > 0.15 ? 'cast' : a.flash > 0 ? 'hit' : sp > MOVE.walk + 0.5 ? 'run' : sp > 0.4 ? 'walk' : 'idle';
      if (next !== a.anim) { a.anim = next; a.animT = 0; }
      a.animT += dt;
    });
  }

  camera(viewH: number): { x: number; y: number } {
    const p = this.m.fighters[0];
    return { x: p.x, y: p.y + viewH * 0.15 }; // ตัวละครอยู่ที่ 35% จากบน (เหนือโซนปุ่ม)
  }

  private lights(): Light[] {
    const out: Light[] = [];
    for (const p of this.m.projectiles) if (p.kind === 'fireball') out.push({ x: p.x, y: p.y, r: 5, i: 1.2, col: [1, 0.55, 0.2] });
    for (const z of this.m.zones) out.push({ x: z.x, y: z.y, r: 3.5, i: 0.6 + 0.2 * Math.sin(this.m.t * 17 + z.x), col: [1, 0.45, 0.15] });
    return out.slice(0, 6);
  }

  private stamps() {
    const out: { x: number; y: number; r: number; s: number }[] = [];
    for (const p of this.m.projectiles) if (out.length < 8) out.push({ x: p.x, y: p.y, r: p.kind === 'fireball' ? 1.2 : 0.4, s: 0.8 });
    for (const g of this.m.telegraphs) if (g.kind === 'shockwave' && this.m.t >= g.t1 - DT * 2) out.push({ x: g.x, y: g.y, r: 3.5, s: 1 });
    return out.slice(0, 12);
  }

  /** กระสุน เขตเตือน (เติมจากขอบเข้ากลางตลอด windup) เส้นเล็ง ตัวเลขดาเมจ */
  private draw(s: StressScene) {
    const m = this.m;
    // เขตเตือน: สีแดงอมส้มสว่างกว่าพื้น (ด่าน B ≥4.5:1)
    for (const g of m.telegraphs) {
      const k = Math.min(1, (m.t - g.t0) / (g.t1 - g.t0));
      if (g.kind === 'shockwave') {
        const n = 28;
        for (let i = 0; i < n; i++) {
          const a = (i / n) * Math.PI * 2;
          for (const rr of [g.r, g.r * (1 - k)]) s.addGlyph('parts', g.x + Math.cos(a) * rr, g.y + Math.sin(a) * rr, 0.5, 0.6, '·', 0, [1, 0.35, 0.2, 0]);
        }
      } else {
        for (let i = 1; i <= 10; i++) {
          if (i / 10 > k + 0.05) break;
          s.addGlyph('parts', g.x + g.dx * i * 0.9, g.y + g.dy * i * 0.9, 0.5, 0.7, '>', 0, [1, 0.45, 0.2, 0]);
        }
      }
    }
    for (const z of m.zones) {
      for (let i = 0; i < 9; i++) {
        const a = i * 0.7 + m.t * 2, rr = z.r * (0.3 + 0.7 * ((i * 37) % 10) / 10);
        s.addGlyph('parts', z.x + Math.cos(a) * rr, z.y + Math.sin(a) * rr, 0.5, 0.7, i % 2 ? '^' : '*', 0, [0.9, 0.4, 0.12, 0]);
      }
    }
    for (const p of m.projectiles) {
      if (p.kind === 'fireball') { s.addGlyph('parts', p.x, p.y, 1.1, 1.3, '@', 0, [1, 0.6, 0.25, 0]); continue; }
      const mine = p.owner === 0;
      if (p.kind === 'pellet') s.addGlyph('parts', p.x, p.y, 0.75, 0.9, '•', 0, mine ? [1, 0.8, 0.4, 0] : [1, 0.45, 0.35, 0]);
      else {
        const staff = this.m.fighters[p.owner]!.weapon.base === 'staff';
        s.addGlyph('parts', p.x, p.y, staff ? 1.4 : 0.95, staff ? 1.6 : 1.1, staff ? 'o' : '•', 0, staff ? [0.7, 0.6, 1, 0] : mine ? [1, 0.95, 0.6, 0] : [1, 0.5, 0.4, 0]);
        // หาง
        const sp = Math.hypot(p.vx, p.vy) || 1;
        for (const k of [0.5, 0.9]) s.addGlyph('parts', p.x - (p.vx / sp) * k, p.y - (p.vy / sp) * k, 0.6, 0.7, '·', 0, staff ? [0.35, 0.3, 0.5, 0] : [0.5, 0.45, 0.3, 0]);
      }
    }
    // เส้นเล็งของผู้เล่น (ยาวเท่าระยะอาวุธ)
    const pf = m.fighters[0];
    const aim = this.controls.state.aim;
    if (aim && !pf.dead) {
      const l = Math.hypot(aim.x, aim.y) || 1;
      for (let d = 1.2; d < pf.range; d += 0.9) s.addGlyph('parts', pf.x + (aim.x / l) * d, pf.y + (aim.y / l) * d, 0.35, 0.45, '·', 0, [0.55, 0.45, 0.35, 0]);
    }
    // ตัวเลขดาเมจ 3 แบบ: ปกติ / คริตัวใหญ่ / เฉียดสีเทา
    for (const f of this.floaters) {
      const age = m.t - f.t0;
      if (age > 0.8) continue;
      const txt = String(Math.max(1, Math.round(f.v)));
      const sz = f.crit ? 0.95 : 0.65;
      const col: [number, number, number, number] = f.graze ? [0.55, 0.55, 0.6, 0] : f.crit ? [1, 0.85, 0.3, 0] : f.mine ? [1, 1, 1, 0] : [1, 0.45, 0.4, 0];
      const a = 1 - age / 0.8;
      for (let i = 0; i < txt.length; i++) s.addGlyph('parts', f.x + (i - (txt.length - 1) / 2) * sz * 0.62, f.y - age * 1.6, sz * 0.7, sz, txt[i]!, 0, [col[0] * a, col[1] * a, col[2] * a, 0]);
    }
    this.floaters = this.floaters.filter((f) => m.t - f.t0 <= 0.8);
  }

  private paintHud() {
    const [p, b] = this.m.fighters;
    const pct = (v: number, mx: number) => `${Math.max(0, Math.min(100, (v / mx) * 100)).toFixed(1)}%`;
    const reload = p.reload >= 0 ? 'รีโหลด…' : `${p.ammo}/${p.weapon.mag}`;
    this.hud.innerHTML =
      `<div class="bars"><div class="row"><span>ผู้ถือตะเกียง</span><span>${Math.ceil(p.hp)}</span></div>` +
      `<div class="bar hp"><i style="width:${pct(p.hp, p.hpMax)}"></i></div><div class="bar mp"><i style="width:${pct(p.mp, p.mpMax)}"></i></div>` +
      `<div class="bar st"><i style="width:${pct(p.st, MOVE.staminaMax)}"></i></div><div class="row"><span>${weaponName(p.weapon.base)}</span><span>${reload}</span></div></div>` +
      `<div class="bars"><div class="row"><span>${this.target ? 'เป้าซ้อม' : 'หุ่นหน้ากาก'}</span><span>${Math.ceil(b.hp)}</span></div>` +
      `<div class="bar hp"><i style="width:${pct(b.hp, b.hpMax)}"></i></div><div class="row"><span>${fmtTime(this.m.t)}</span><span>${this.bot ? `s ${this.opts.s}` : ''}</span></div></div>`;
    const c = this.controls;
    c.cooldowns = [p.skillCd[0], p.skillCd[1]];
    c.skillReady = [p.mp >= 20, p.mp >= 30];
    c.potions = p.potions;
    c.paint();
    if (this.trainingEl) {
      const B = this.training.buckets;
      const r = (k: number) => (B[k]![1] ? `${((B[k]![0] / B[k]![1]) * 100).toFixed(0)}% (${B[k]![0]}/${B[k]![1]})` : '—');
      const all = [8, 14, 20].reduce((a, k) => [a[0]! + B[k]![0], a[1]! + B[k]![1]], [0, 0]);
      const total = all[1] ? (all[0]! / all[1]) * 100 : 0;
      const mis = c.state.touches ? (c.state.misPress / c.state.touches) * 100 : 0;
      this.trainingEl.textContent =
        `สนามฝึก (ด่าน C) · ${fmtTime(this.m.t)} / 10:00\n` +
        `โดนเป้า ระยะ 8: ${r(8)}  14: ${r(14)}  20: ${r(20)}\n` +
        `รวม ${total.toFixed(0)}% (เกณฑ์ ≥40%) · กดพลาด ${mis.toFixed(1)}% (เกณฑ์ <5%)`;
    }
    if (this.m.over && !this.resultShown && !this.target) this.showResult();
  }

  private showResult() {
    this.resultShown = true;
    const w = this.m.winner;
    const p = this.m.fighters[0];
    const el = document.createElement('div');
    el.className = 'panel';
    el.id = 'menu';
    const acc = p.stats.triggers ? ((p.stats.hits / p.stats.triggers) * 100).toFixed(0) : '0';
    el.innerHTML = `<h2>${w === 0 ? 'ชนะ' : w === 1 ? 'แพ้' : 'เสมอ'}</h2>เวลา ${fmtTime(this.m.t)} · ยิงโดน ${acc}% · ดาเมจ ${Math.round(p.stats.dealt)} · กลิ้ง ${p.stats.rolls} · หลบได้ ${p.stats.dodged}<br><br>`;
    const again = document.createElement('button');
    again.textContent = 'กลับเมนู';
    again.className = 'primary';
    again.onclick = () => { el.remove(); this.onExit?.(); };
    el.append(again);
    this.root.append(el);
  }
}

export function weaponName(w: WeaponBase) { return w === 'pistol' ? 'ปืนพก' : w === 'staff' ? 'ไม้เท้าเวท' : 'ลูกซอง'; }
function fmtTime(t: number) { const s = Math.floor(t); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; }
