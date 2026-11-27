// sim ของแมตช์ 1v1 — pure TS, 60 Hz คงที่, seeded, ไม่แตะ DOM (ใช้ทั้งในเกม บอต และ headless)
// ค่าตาม G89 ค/ฉ, G91, G94, G96 และ decisions.md (D1 คริ, D2 ลูกซองต่อเม็ด, D3 ตะกั่ว, D6 Echo)

import { BASE_HP, CRIT_MUL, GRAZE_MUL, MATERIALS, RUNES, SKILLS, STD_NORMALISER, WEAPONS, type DerivedWeapon } from '../data/combat';
import { parseMap, MAP_H, MAP_W, type Obstacle } from '../scene/map';
import { makeRng, type Rng } from './rng';
import { CritRoller, GrazeRoller, RangeSeq, matchRollState, rngThresholds } from './rolls';
import { EchoCounter } from './runes';
import { armorMul, critChance, damageMul, grazeChance, hpMax, mpMax, q, type Combatant } from './stats';

export const DT = 1 / 60;
export const MOVE = {
  walk: 6.0, run: 8.0, walkMax: 0.65, runMin: 0.75,
  staminaMax: 100, runDrain: 12, staminaRegen: 25, regenDelay: 0.5,
  radius: 0.55, runSpreadDeg: 3,
} as const;
export const ROLL = { duration: 0.32, distance: 4.5, iFrom: 0.04, iTo: 0.22, stamina: 30, cooldown: 0.6 } as const;
export const CAST_LOCK = 0.3;
export const MANA_REGEN = 6;
export const POTION = { heal: 30, castTime: 0.8, slow: 0.5 } as const;
export const FIREZONE = { radius: 1.3 } as const;
export const SHOCK = { radius: 3.5, push: 3 } as const;
export const SHOTGUN = { pellets: 6, cone: 18, full: 5, minAt: 10, minMul: 0.4, maxRange: 11, pelletRadius: 0.2 } as const;

export interface Cmd {
  mx: number; my: number; // −1..1 (ความยาว ≤ 1)
  aimX: number; aimY: number; // เวกเตอร์ทิศเล็ง (0,0 = ไม่เล็ง)
  fire: boolean;
  roll: boolean;
  skill: -1 | 0 | 1; // 0 ลูกไฟ, 1 คลื่นกระแทก
  potion: boolean;
}
export const IDLE: Cmd = { mx: 0, my: 0, aimX: 0, aimY: 0, fire: false, roll: false, skill: -1, potion: false };

export interface Loadout { c: Combatant; weapon: DerivedWeapon }

export interface Fighter {
  id: number;
  x: number; y: number; vx: number; vy: number;
  face: number; // มุม (rad) 0 = ขวา, π/2 = ลง
  c: Combatant; weapon: DerivedWeapon;
  speed: number; range: number; spreadDeg: number; projRadius: number;
  hp: number; hpMax: number; mp: number; mpMax: number; st: number;
  ammo: number; cd: number; reload: number; sinceFire: number;
  roll: { t: number; dx: number; dy: number } | null; rollCd: number; lastRollEnd: number;
  cast: { t: number; skill: 0 | 1; dx: number; dy: number } | null; lock: number;
  skillCd: [number, number];
  potionT: number; potions: number;
  sinceStamina: number; running: boolean;
  crit: CritRoller; rseq: RangeSeq; grazes: Map<number, GrazeRoller>; echo: EchoCounter;
  burn: { stacks: number; until: number; dps: number };
  slowUntil: number;
  dead: boolean;
  stats: { triggers: number; hits: number; pellets: number; pelletHits: number; dealt: number; rolls: number; dodged: number; skillHits: number };
}

export interface Projectile {
  id: number; owner: number; kind: 'bullet' | 'pellet' | 'fireball';
  x: number; y: number; vx: number; vy: number; r: number;
  traveled: number; range: number;
  trigger: number; // ลั่นไกครั้งไหน (on-hit ทำงานครั้งเดียวต่อการลั่นไก)
  base: number; // ดาเมจฐานต่อหัวกระสุน ก่อนเกราะเป้า (หาร STD_NORMALISER แล้ว)
  bonus: number; // ตัวคูณรูน (Echo/ม่านควัน) ของนัดนี้
}

export interface Zone { x: number; y: number; r: number; until: number; dps: number; owner: number }
export interface Telegraph { owner: number; kind: 'fireball' | 'shockwave'; x: number; y: number; dx: number; dy: number; r: number; t0: number; t1: number }
export interface HitEvent { t: number; attacker: number; target: number; dmg: number; crit: boolean; graze: boolean; kind: string; x: number; y: number }

export interface MatchState {
  t: number; tick: number;
  fighters: [Fighter, Fighter];
  projectiles: Projectile[];
  zones: Zone[];
  telegraphs: Telegraph[];
  events: HitEvent[]; // เหตุการณ์ใน tick ล่าสุด (สำหรับตัวเลขดาเมจ/เสียง)
  over: boolean; winner: number | -1 | null; // -1 = เสมอ
  rng: Rng;
  obstacles: Obstacle[];
  nextId: number; nextTrigger: number;
  /** การลั่นไกที่โดนแล้ว → ตัวคูณ Echo ของการลั่นไกนั้น (on-hit ทำงานครั้งเดียวต่อการลั่นไก) */
  trig: Map<number, number>;
}

function weaponPhys(w: DerivedWeapon) {
  const b = WEAPONS[w.base], m = MATERIALS[w.material];
  return {
    speed: b.bulletSpeed * m.bulletSpeed,
    range: (w.base === 'shotgun' ? SHOTGUN.maxRange : b.range) * m.range,
    spreadDeg: b.spreadDeg * m.spread,
    projRadius: w.base === 'staff' ? 0.5 : w.base === 'shotgun' ? SHOTGUN.pelletRadius : 0.3,
  };
}

export function makeFighter(id: number, x: number, y: number, lo: Loadout, rng: Rng): Fighter {
  const st = matchRollState(rng);
  const hm = hpMax(lo.c), mm = mpMax(lo.c);
  return {
    id, x, y, vx: 0, vy: 0, face: id === 0 ? -Math.PI / 2 : Math.PI / 2,
    c: lo.c, weapon: lo.weapon, ...weaponPhys(lo.weapon),
    hp: hm, hpMax: hm, mp: mm, mpMax: mm, st: MOVE.staminaMax,
    ammo: lo.weapon.mag, cd: 0, reload: -1, sinceFire: 99,
    roll: null, rollCd: 0, lastRollEnd: -99,
    cast: null, lock: 0, skillCd: [0, 0], potionT: 0, potions: 1,
    sinceStamina: 99, running: false,
    crit: new CritRoller(critChance(lo.c), st.acc0, rngThresholds(rng)),
    rseq: new RangeSeq(st.rPhase), grazes: new Map(), echo: new EchoCounter(),
    burn: { stacks: 0, until: 0, dps: 0 }, slowUntil: 0, dead: false,
    stats: { triggers: 0, hits: 0, pellets: 0, pelletHits: 0, dealt: 0, rolls: 0, dodged: 0, skillHits: 0 },
  };
}

export function newMatch(seed: number, a: Loadout, b: Loadout, spawns?: { a: { x: number; y: number }; b: { x: number; y: number } }, obstacles?: Obstacle[]): MatchState {
  const rng = makeRng(seed);
  const map = parseMap();
  const sa = spawns?.a ?? map.spawnP, sb = spawns?.b ?? map.spawnB;
  return {
    t: 0, tick: 0,
    fighters: [makeFighter(0, sa.x, sa.y, a, rng), makeFighter(1, sb.x, sb.y, b, rng)],
    projectiles: [], zones: [], telegraphs: [], events: [],
    over: false, winner: null, rng, obstacles: obstacles ?? map.obstacles, nextId: 1, nextTrigger: 1, trig: new Map(),
  };
}

// ---------- เรขาคณิต ----------
export function blocksShot(o: Obstacle) { return o.kind !== 'fence'; }

function circleHitsRect(x: number, y: number, r: number, o: Obstacle): boolean {
  const cx = Math.max(o.x, Math.min(x, o.x + o.w)), cy = Math.max(o.y, Math.min(y, o.y + o.h));
  return (x - cx) ** 2 + (y - cy) ** 2 < r * r;
}

export function collide(s: MatchState, x: number, y: number, r: number): boolean {
  if (x < r || y < r || x > MAP_W - r || y > MAP_H - r) return true;
  for (const o of s.obstacles) if (circleHitsRect(x, y, r, o)) return true;
  return false;
}

/** เส้นสายตา: segment ไม่ผ่านสิ่งที่กันกระสุน */
export function lineOfSight(s: MatchState, ax: number, ay: number, bx: number, by: number): boolean {
  const steps = Math.ceil(Math.hypot(bx - ax, by - ay) / 0.35);
  for (let i = 1; i < steps; i++) {
    const x = ax + ((bx - ax) * i) / steps, y = ay + ((by - ay) * i) / steps;
    for (const o of s.obstacles) if (blocksShot(o) && x > o.x && x < o.x + o.w && y > o.y && y < o.y + o.h) return false;
  }
  return true;
}

function moveWithCollision(s: MatchState, f: Fighter, dx: number, dy: number) {
  if (!collide(s, f.x + dx, f.y, MOVE.radius)) f.x += dx;
  if (!collide(s, f.x, f.y + dy, MOVE.radius)) f.y += dy;
}

const norm = (x: number, y: number) => { const l = Math.hypot(x, y); return l > 1e-6 ? { x: x / l, y: y / l, l } : { x: 0, y: 0, l: 0 }; };

export function isInvulnerable(f: Fighter): boolean {
  return !!f.roll && f.roll.t >= ROLL.iFrom && f.roll.t <= ROLL.iTo;
}

function reloadTime(f: Fighter): number {
  let r = f.weapon.reload;
  if (f.weapon.rune === 'rustbite') r *= f.hp / f.hpMax <= RUNES.rustbite.threshold ? RUNES.rustbite.reloadLow : RUNES.rustbite.reloadHigh;
  return r;
}

// ---------- ดาเมจ ----------
function dealDamage(s: MatchState, a: Fighter, t: Fighter, dmg: number, kind: string, crit = false, graze = false) {
  if (t.dead || dmg <= 0) return;
  const d = Math.fround(dmg);
  t.hp -= d;
  a.stats.dealt += d;
  s.events.push({ t: s.t, attacker: a.id, target: t.id, dmg: d, crit, graze, kind, x: t.x, y: t.y });
  if (t.hp <= 1e-4 * q(t.c.level)) { t.hp = 0; t.dead = true; }
}

function grazeOf(a: Fighter, t: Fighter, s: MatchState): GrazeRoller {
  let g = a.grazes.get(t.id);
  if (!g) { g = new GrazeRoller(grazeChance(a.c, t.c), s.rng.next()); a.grazes.set(t.id, g); }
  return g;
}

/** กระสุนโดนเป้า: คริ/เฉียด/r ต่อหัวกระสุน (ลูกซองต่อเม็ด D2) · รูน on-hit ครั้งเดียวต่อการลั่นไก */
function projectileHit(s: MatchState, p: Projectile, t: Fighter) {
  const a = s.fighters[p.owner]!;
  if (p.kind === 'fireball') {
    const dmg = SKILLS.fireball.damage * q(a.c.level) * damageMul(a.c, 'Pm') * armorMul(t.c);
    dealDamage(s, a, t, dmg, 'fireball');
    s.zones.push({ x: p.x, y: p.y, r: FIREZONE.radius, until: s.t + SKILLS.fireball.burnDuration, dps: SKILLS.fireball.burnPerSec * q(a.c.level) * damageMul(a.c, 'Pm') * armorMul(t.c), owner: a.id });
    a.stats.skillHits++;
    return;
  }
  let falloff = 1;
  if (p.kind === 'pellet') {
    falloff = p.traveled <= SHOTGUN.full ? 1 : Math.max(SHOTGUN.minMul, 1 - ((1 - SHOTGUN.minMul) * (p.traveled - SHOTGUN.full)) / (SHOTGUN.minAt - SHOTGUN.full));
    a.stats.pelletHits++;
  }
  // on-hit ครั้งแรกของการลั่นไก: นับ Echo (ทุก hit ที่ 4), ไฟคุไฟ, สถิติ
  let echo = s.trig.get(p.trigger);
  const first = echo === undefined;
  if (first) {
    echo = a.weapon.rune === 'echo' ? a.echo.hit() : 1;
    s.trig.set(p.trigger, echo);
    if (s.trig.size > 256) s.trig.delete(s.trig.keys().next().value!);
  }
  const isCrit = a.crit.roll();
  const isGraze = grazeOf(a, t, s).roll();
  const x = Math.max(isCrit ? CRIT_MUL : 1, p.bonus, echo!);
  const dmg = p.base * armorMul(t.c) * a.rseq.next() * x * (isGraze ? GRAZE_MUL : 1) * falloff;
  dealDamage(s, a, t, dmg, p.kind, isCrit, isGraze);
  if (first) {
    a.stats.hits++;
    if (a.weapon.rune === 'smolder') {
      const dps = RUNES.smolder.burnPerStackPerSec * q(a.c.level) * damageMul(a.c, a.weapon.power) * armorMul(t.c);
      t.burn = { stacks: Math.min(RUNES.smolder.maxStacks, (s.t < t.burn.until ? t.burn.stacks : 0) + 1), until: s.t + RUNES.smolder.duration, dps };
    }
  }
}

function fire(s: MatchState, f: Fighter, dx: number, dy: number) {
  const w = f.weapon;
  const trigger = s.nextTrigger++;
  f.stats.triggers++;
  // ม่านควัน: การลั่นไกแรกภายใน 1.2 วิหลังกลิ้ง (Echo ตัดสินตอนโดนใน projectileHit)
  let bonus = 1;
  if (w.rune === 'veil' && s.t - f.lastRollEnd <= RUNES.veil.window) { bonus = RUNES.veil.mul; f.lastRollEnd = -99; }
  const base = (w.damage * q(f.c.level) * damageMul(f.c, w.power)) / STD_NORMALISER;
  const spread = ((f.spreadDeg + (f.running ? MOVE.runSpreadDeg : 0)) * Math.PI) / 180;
  const ang = Math.atan2(dy, dx);
  const ox = f.x + Math.cos(ang) * 0.7, oy = f.y + Math.sin(ang) * 0.7;
  if (w.base === 'shotgun') {
    const cone = (SHOTGUN.cone * Math.PI) / 180;
    for (let i = 0; i < SHOTGUN.pellets; i++) {
      const a = ang + (i / (SHOTGUN.pellets - 1) - 0.5) * cone + (s.rng.next() - 0.5) * spread;
      s.projectiles.push({ id: s.nextId++, owner: f.id, kind: 'pellet', x: ox, y: oy, vx: Math.cos(a) * f.speed, vy: Math.sin(a) * f.speed, r: f.projRadius, traveled: 0, range: f.range, trigger, base: base / SHOTGUN.pellets, bonus });
      f.stats.pellets++;
    }
  } else {
    // กระจายแบบ Gaussian (Box–Muller จาก RNG ของแมตช์)
    const g = Math.sqrt(-2 * Math.log(Math.max(1e-9, s.rng.next()))) * Math.cos(2 * Math.PI * s.rng.next());
    const a = ang + g * spread;
    s.projectiles.push({ id: s.nextId++, owner: f.id, kind: 'bullet', x: ox, y: oy, vx: Math.cos(a) * f.speed, vy: Math.sin(a) * f.speed, r: f.projRadius, traveled: 0, range: f.range, trigger, base, bonus });
  }
}

// ---------- tick ----------
export function step(s: MatchState, cmds: [Cmd, Cmd]) {
  if (s.over) return;
  s.events = [];
  s.t += DT;
  s.tick++;
  for (const f of s.fighters) if (!f.dead) stepFighter(s, f, cmds[f.id]!);
  stepProjectiles(s);
  // โซนไฟ + ไฟติดตัว
  s.zones = s.zones.filter((z) => z.until > s.t);
  for (const f of s.fighters) {
    if (f.dead) continue;
    for (const z of s.zones) if (z.owner !== f.id && Math.hypot(f.x - z.x, f.y - z.y) < z.r + MOVE.radius) dealDamage(s, s.fighters[z.owner]!, f, z.dps * DT, 'fire');
    if (f.burn.stacks > 0 && s.t < f.burn.until) dealDamage(s, s.fighters[1 - f.id]!, f, f.burn.stacks * f.burn.dps * DT, 'burn');
    else f.burn.stacks = 0;
  }
  s.telegraphs = s.telegraphs.filter((g) => g.t1 > s.t);
  const [a, b] = s.fighters;
  if (a.dead || b.dead) { s.over = true; s.winner = a.dead && b.dead ? -1 : a.dead ? 1 : 0; }
}

function stepFighter(s: MatchState, f: Fighter, c: Cmd) {
  f.rollCd -= DT; f.lock -= DT; f.skillCd[0] -= DT; f.skillCd[1] -= DT; f.sinceFire += DT; f.sinceStamina += DT;
  f.mp = Math.min(f.mpMax, f.mp + MANA_REGEN * DT);
  if (f.cd > 0) f.cd -= DT;
  if (f.weapon.rune === 'echo') f.echo.tick(DT, f.reload >= 0);
  const aim = norm(c.aimX, c.aimY);
  const mv = norm(c.mx, c.my);
  const mag = Math.min(1, mv.l);
  if (aim.l > 0) f.face = Math.atan2(aim.y, aim.x);
  else if (mag > 0.1) f.face = Math.atan2(mv.y, mv.x);

  // ---- กลิ้ง ----
  if (f.roll) {
    f.roll.t += DT;
    const sp = ROLL.distance / ROLL.duration;
    moveWithCollision(s, f, f.roll.dx * sp * DT, f.roll.dy * sp * DT);
    f.vx = f.roll.dx * sp; f.vy = f.roll.dy * sp;
    if (f.roll.t >= ROLL.duration) { f.roll = null; f.rollCd = ROLL.cooldown; f.lastRollEnd = s.t; f.sinceStamina = 0; }
    stepReload(f, c);
    return;
  }
  const rollCost = f.weapon.rune === 'veil' ? RUNES.veil.rollStamina : ROLL.stamina;
  if (c.roll && f.rollCd <= 0 && f.st >= rollCost && !f.cast && f.potionT <= 0) {
    const d = mag > 0.1 ? mv : { x: Math.cos(f.face), y: Math.sin(f.face) };
    f.roll = { t: 0, dx: d.x, dy: d.y };
    f.st -= rollCost; f.sinceStamina = 0; f.stats.rolls++;
    return;
  }

  // ---- ร่ายสกิล ----
  if (f.cast) {
    f.cast.t -= DT;
    if (f.cast.t <= 0) { releaseSkill(s, f, f.cast.skill, f.cast.dx, f.cast.dy); f.cast = null; f.lock = CAST_LOCK; }
  } else if (c.skill !== -1 && f.lock <= 0 && f.potionT <= 0) {
    const k: 0 | 1 = c.skill;
    const sk = k === 0 ? SKILLS.fireball : SKILLS.shockwave;
    if (f.skillCd[k] <= 0 && f.mp >= sk.mana) {
      const d = aim.l > 0 ? aim : { x: Math.cos(f.face), y: Math.sin(f.face) };
      f.mp -= sk.mana; f.skillCd[k] = sk.cooldown;
      f.cast = { t: sk.windup, skill: k, dx: d.x, dy: d.y };
      const r = k === 0 ? 0.6 : SHOCK.radius;
      s.telegraphs.push({ owner: f.id, kind: c.skill === 0 ? 'fireball' : 'shockwave', x: f.x, y: f.y, dx: d.x, dy: d.y, r, t0: s.t, t1: s.t + sk.windup });
    }
  }

  // ---- ยา ----
  if (f.potionT > 0) {
    f.potionT -= DT;
    if (f.potionT <= 0) f.hp = Math.min(f.hpMax, f.hp + POTION.heal * q(f.c.level));
  } else if (c.potion && f.potions > 0 && !f.cast) { f.potions--; f.potionT = POTION.castTime; }

  // ---- เดิน/วิ่ง ----
  const wantRun = mag >= MOVE.runMin && f.st > 0 && !f.cast && f.potionT <= 0;
  f.running = wantRun;
  let speed = wantRun ? MOVE.run : MOVE.walk * Math.min(1, mag / MOVE.walkMax);
  if (mag < 0.08) speed = 0;
  if (f.potionT > 0) speed *= POTION.slow;
  if (s.t < f.slowUntil) speed *= 0.85;
  if (wantRun) { f.st = Math.max(0, f.st - MOVE.runDrain * DT); f.sinceStamina = 0; }
  else if (f.sinceStamina >= MOVE.regenDelay) f.st = Math.min(MOVE.staminaMax, f.st + MOVE.staminaRegen * DT);
  f.vx = mv.x * speed; f.vy = mv.y * speed;
  moveWithCollision(s, f, f.vx * DT, f.vy * DT);

  // ---- ยิง ----
  const canShoot = !f.cast && f.lock <= 0 && f.potionT <= 0;
  if (canShoot && c.fire && aim.l > 0 && f.reload < 0 && f.ammo > 0 && f.cd <= 0) {
    fire(s, f, aim.x, aim.y);
    f.ammo--; f.cd += f.weapon.interval; f.sinceFire = 0;
    if (f.cd < 0) f.cd = f.weapon.interval;
  }
  stepReload(f, c);
}

function stepReload(f: Fighter, c: Cmd) {
  if (f.reload >= 0) {
    f.reload -= DT;
    if (f.reload < 0) { f.ammo = f.weapon.mag; f.reload = -1; }
    return;
  }
  // รีโหลดอัตโนมัติเมื่อหมด (หลังครบ interval) หรือเมื่อไม่ยิง 1.5 วิและเหลือ < 50%
  if ((f.ammo === 0 && f.cd <= 0) || (!c.fire && f.sinceFire >= 1.5 && f.ammo < f.weapon.mag * 0.5)) {
    f.reload = reloadTime(f) + Math.min(0, f.cd);
    f.cd = 0;
  }
}

function releaseSkill(s: MatchState, f: Fighter, skill: 0 | 1, dx: number, dy: number) {
  if (skill === 0) {
    s.projectiles.push({ id: s.nextId++, owner: f.id, kind: 'fireball', x: f.x + dx * 0.8, y: f.y + dy * 0.8, vx: dx * 16, vy: dy * 16, r: 0.6, traveled: 0, range: 16, trigger: s.nextTrigger++, base: 0, bonus: 1 });
    return;
  }
  const t = s.fighters[1 - f.id]!;
  const d = Math.hypot(t.x - f.x, t.y - f.y);
  if (d <= SHOCK.radius + MOVE.radius && !isInvulnerable(t) && !t.dead) {
    dealDamage(s, f, t, SKILLS.shockwave.damage * q(f.c.level) * damageMul(f.c, 'Pm') * armorMul(t.c), 'shockwave');
    f.stats.skillHits++;
    const n = norm(t.x - f.x, t.y - f.y);
    for (let i = 0; i < 12; i++) moveWithCollision(s, t, (n.x * SHOCK.push) / 12, (n.y * SHOCK.push) / 12);
  } else if (d <= SHOCK.radius + MOVE.radius && isInvulnerable(t)) t.stats.dodged++;
}

function stepProjectiles(s: MatchState) {
  const keep: Projectile[] = [];
  for (const p of s.projectiles) {
    const sub = 3; // ซับสเต็ปกันทะลุ
    let alive = true;
    for (let k = 0; k < sub && alive; k++) {
      p.x += (p.vx * DT) / sub; p.y += (p.vy * DT) / sub;
      p.traveled += (Math.hypot(p.vx, p.vy) * DT) / sub;
      if (p.traveled > p.range || p.x < 0 || p.y < 0 || p.x > MAP_W || p.y > MAP_H) { alive = false; break; }
      for (const o of s.obstacles) if (blocksShot(o) && p.x > o.x && p.x < o.x + o.w && p.y > o.y && p.y < o.y + o.h) {
        alive = false;
        if (p.kind === 'fireball') s.zones.push({ x: p.x - p.vx * DT, y: p.y - p.vy * DT, r: FIREZONE.radius, until: s.t + SKILLS.fireball.burnDuration, dps: SKILLS.fireball.burnPerSec * q(s.fighters[p.owner]!.c.level) * damageMul(s.fighters[p.owner]!.c, 'Pm'), owner: p.owner });
        break;
      }
      if (!alive) break;
      for (const t of s.fighters) {
        if (t.id === p.owner || t.dead) continue;
        if (Math.hypot(t.x - p.x, t.y - p.y) < MOVE.radius + p.r) {
          if (isInvulnerable(t)) { t.stats.dodged++; continue; } // กลิ้งผ่าน
          projectileHit(s, p, t);
          alive = false;
          break;
        }
      }
    }
    if (alive) keep.push(p);
  }
  s.projectiles = keep;
}

/** HP สูงสุดของตัวละครพื้นฐานเพื่อแสดงผล */
export const DISPLAY = { BASE_HP };
