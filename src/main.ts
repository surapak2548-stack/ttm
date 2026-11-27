// หน้าทดสอบ M0: renderer WebGL2 (หญ้าตัวอักษร + ลม + รอยเหยียบ + เงา) + เครื่องมือดีบักบน iOS + ด่าน A

import './style.css';
import { Renderer } from './render/renderer';
import { StressScene, TIERS, type Tier } from './scene/stress';
import { AutoTier, FrameStats, GATE, GateRun, looksLikeLowPower, percentile } from './debug/perf';
import { VISIBLE_COLS } from './sim/units';
import { Game, type Mode } from './game/game';
import type { WeaponBase } from './data/combat';
import { decodeSprites, type SpriteEntry } from './render/spriteBin';
import { loadChar } from './render/charLoader';
import { ROSTER, type CharDef } from './render/roster';
import { CONTRAST, measure, type ContrastResult } from './debug/contrast';

declare const __BUILD__: string;
declare const __CHANNEL__: string;

const BUILD = __BUILD__;
const qs = new URLSearchParams(location.search);
const hud = document.getElementById('hud')!;
const canvas = document.getElementById('gl') as HTMLCanvasElement;

// ---------- แผง error ----------
const errors = el('div', 'panel', 'errors');
const errLog: string[] = [];
let lastErr = '';
let lastErrCount = 0;
function logError(msg: string) {
  if (msg === lastErr) {
    lastErrCount++;
    if (lastErrCount > 1 && (lastErrCount & (lastErrCount - 1)) !== 0) return; // ซ้ำ: แสดงที่ 2,4,8,…
    errLog[errLog.length - 1] = `${errLog[errLog.length - 1]!.replace(/ \(×\d+\)$/, '')} (×${lastErrCount})`;
  } else {
    lastErr = msg; lastErrCount = 1;
    errLog.push(`[${new Date().toISOString().slice(11, 19)}] ${msg}`);
    if (errLog.length > 50) errLog.shift();
  }
  errors.textContent = '';
  const copy = button('คัดลอก error ทั้งหมด', () => copyText(`build ${BUILD}\n${navigator.userAgent}\n\n${errLog.join('\n\n')}`));
  const close = button('ปิด', () => errors.classList.remove('open'));
  errors.append(copy, close, document.createTextNode('\n' + errLog.join('\n\n')));
  errors.classList.add('open');
}
window.addEventListener('error', (e) => logError(`${e.message} @ ${e.filename}:${e.lineno}:${e.colno}\n${e.error?.stack ?? ''}`));
window.addEventListener('unhandledrejection', (e) => logError(`unhandledrejection: ${String(e.reason?.stack ?? e.reason)}`));

if (__CHANNEL__ !== 'prod') document.body.append(Object.assign(document.createElement('div'), { className: 'preview-bar' }));
if (qs.get('debug') === '1') {
  const s = document.createElement('script');
  s.src = 'https://cdn.jsdelivr.net/npm/eruda@3.4.1/eruda.min.js';
  s.onload = () => (window as unknown as { eruda: { init(): void } }).eruda.init();
  document.head.append(s);
}

// ---------- WebGL2 ----------
const gl = canvas.getContext('webgl2', { antialias: false, alpha: false, premultipliedAlpha: true, powerPreference: 'high-performance', preserveDrawingBuffer: false });
if (!gl) fatal();
else {
  // ตัวละครเริ่มต้น: ตัวที่ผู้เล่นเลือกไว้ล่าสุด + ตัวถัดไปเป็นบอต (เปลี่ยนได้ตอนเริ่มแมตช์)
  const pc = charDef(localGet('char')), bc = ROSTER.find((d) => d.id !== pc.id)!;
  Promise.all([
    fetch('sprites.bin').then((r) => { if (!r.ok) throw new Error(`sprites.bin HTTP ${r.status}`); return r.arrayBuffer(); }),
    loadChar(pc.id), loadChar(bc.id),
  ])
  .then(([b, ps, bs]) => { const m = decodeSprites(b); m.set(ps.name, ps); m.set(bs.name, bs); boot(gl, m, [pc, bc]); })
  .catch((e) => logError(`โหลดสไปรต์ไม่ได้: ${e}`));
}
function charDef(id: string | null | undefined): CharDef { return ROSTER.find((d) => d.id === id) ?? ROSTER[0]!; }

function fatal() {
  const d = document.createElement('div');
  d.className = 'fatal';
  const info = `เบราว์เซอร์นี้ไม่รองรับ WebGL2 จึงเปิดเกมไม่ได้\n\nbuild: ${BUILD}\nuser agent: ${navigator.userAgent}\n\nบน iPhone/iPad ต้องใช้ iOS 15 ขึ้นไป และเปิด WebGL2 ไว้ (ตั้งค่า > Safari > ขั้นสูง)`;
  d.textContent = info;
  d.append(document.createElement('br'), button('คัดลอกรายละเอียด', () => copyText(info)));
  document.body.append(d);
}

function boot(gl: WebGL2RenderingContext, sprites: Map<string, SpriteEntry>, chars: [CharDef, CharDef]) {
  const FONT = 'ui-monospace, "SF Mono", Menlo, Consolas, monospace';
  let renderer: Renderer;
  let scene: StressScene;
  let running = true;
  let userCap: Tier = (localGet('tierCap') as Tier) || 'high';
  let tierMode: 'auto' | Tier = (localGet('tierMode') as 'auto' | Tier) || 'auto';
  let iso = localGet('iso') !== '0';
  let dprOverride = Number(localGet('dpr') || 0);
  let zoom = Number(qs.get('zoom') || 1);
  const stats = new FrameStats(1000);
  const workStats = new FrameStats(1000);
  let gateWork: number[] = [];
  const auto = new AutoTier(userCap, userCap, tierMode === 'auto');
  let gate: GateRun | null = null;

  function init() {
    renderer = new Renderer(gl, FONT, logError);
    const prevTier = scene?.tier;
    const prevPal = scene?.palette.id ?? ((localGet('palette') as 'moon' | 'dawn') || 'moon');
    scene = new StressScene(renderer, sprites, chars);
    scene.setPalette(prevPal);
    scene.setTier(tierMode === 'auto' ? (prevTier ?? auto.tier) : tierMode);
  }
  try { init(); } catch (e) { logError(String((e as Error).stack ?? e)); return; }
  (window as unknown as { __ttm: unknown }).__ttm = { get scene() { return scene; }, get renderer() { return renderer; }, get camera() { return camera; }, get game() { return game; }, snap() { const p = scene.actors[0]!; camera = { x: p.x, y: p.y }; } };

  // ---------- ขนาด canvas ----------
  const tablet = () => Math.min(innerWidth, innerHeight) >= 700;
  function resize() {
    const cap = dprOverride || TIERS[scene.tier].dprCap;
    const dpr = Math.min(devicePixelRatio || 1, cap);
    const w = Math.round(canvas.clientWidth * dpr), h = Math.round(canvas.clientHeight * dpr);
    if (canvas.width !== w || canvas.height !== h) { canvas.width = w; canvas.height = h; }
  }
  addEventListener('resize', resize);
  resize();

  // ---------- context lost/restored ----------
  canvas.addEventListener('webglcontextlost', (e) => {
    e.preventDefault();
    running = false;
    gate?.markInvalid('WebGL context lost');
    logError('webglcontextlost — หยุดวาด รอ restored');
  });
  canvas.addEventListener('webglcontextrestored', () => {
    try { init(); resize(); running = true; logError('webglcontextrestored — สร้าง atlas/buffer/FBO/shader ใหม่แล้ว'); } catch (e) { logError(String(e)); }
  });

  // ---------- อินพุต (ลากเพื่อพาตัวละครผู้เล่นเดิน) ----------
  let camera = { x: 28, y: 60 };
  const view = () => {
    const px = Math.floor((canvas.width / VISIBLE_COLS[tablet() ? 'tablet' : 'phone']) * zoom);
    return { x: px, y: iso ? px : Math.round(px * 1.6) };
  };
  const toWorld = (cx: number, cy: number) => {
    const v = view();
    const r = canvas.getBoundingClientRect();
    const dpr = canvas.width / r.width;
    return { x: camera.x + ((cx - r.left) * dpr - canvas.width / 2) / v.x, y: camera.y + ((cy - r.top) * dpr - canvas.height / 2) / v.y };
  };
  canvas.addEventListener('pointerdown', (e) => { if (game) return; canvas.setPointerCapture(e.pointerId); const w = toWorld(e.clientX, e.clientY); scene.setTarget(0, w.x, w.y, true); });
  canvas.addEventListener('pointermove', (e) => { if (game) return; if (e.buttons || e.pointerType === 'touch') { const w = toWorld(e.clientX, e.clientY); if (scene.actors[0]!.controlled) scene.setTarget(0, w.x, w.y, true); } });
  const release = () => scene.setTarget(0, 0, 0, false);
  canvas.addEventListener('pointerup', release);
  canvas.addEventListener('pointercancel', release);
  document.addEventListener('touchmove', (e) => e.preventDefault(), { passive: false });

  document.addEventListener('visibilitychange', () => {
    if (document.hidden) gate?.markInvalid('แอปถูกพับ/สลับไปแอปอื่น');
    last = 0;
  });

  // ---------- overlay ----------
  const overlay = el('div', 'panel', 'overlay');
  const text = document.createElement('div');
  const hist = document.createElement('canvas');
  hist.id = 'hist'; hist.width = 180; hist.height = 36;
  overlay.append(text, hist);
  const buttons = el('div', 'panel', 'buttons');
  const gateBtn = button('เริ่มด่าน A (20 นาที)', () => startGate());
  gateBtn.className = 'primary';
  buttons.append(gateBtn, button('LAB', () => lab.classList.toggle('open')), button('ซ่อน/แสดง overlay', () => { overlay.hidden = !overlay.hidden; }));
  const lab = el('div', 'panel', 'lab');
  const gatePanel = el('div', 'panel', 'gate');
  buildLab();

  // ---------- โหมดเล่น (M2) ----------
  let game: Game | null = null;
  const menuSel = { mode: (localGet('mode') as Mode) || 'duel', weapon: (localGet('weapon') as WeaponBase) || 'pistol', s: Number(localGet('botS') || 0.5), char: charDef(localGet('char')).id };
  function showMenu() {
    const m = el('div', 'panel', 'menu');
    const group = (title: string, opts: [string, string | number][], get: () => string | number, set: (v: string) => void) => {
      const h = document.createElement('div'); h.textContent = title;
      const box = document.createElement('div'); box.className = 'opts';
      for (const [label, v] of opts) {
        const b = button(label, () => { set(String(v)); [...box.children].forEach((c) => c.classList.remove('on')); b.classList.add('on'); });
        if (String(get()) === String(v)) b.classList.add('on');
        box.append(b);
      }
      m.append(h, box);
    };
    const t = document.createElement('h2'); t.textContent = 'สุสานหญ้ากลืน · ทดสอบ M2'; m.append(t);
    group('ตัวละคร', ROSTER.map((d) => [d.name, d.id] as [string, string]), () => menuSel.char, (v) => { menuSel.char = v; localSet('char', v); });
    group('โหมด', [['ดวลบอต', 'duel'], ['สนามฝึก (ด่าน C)', 'training']], () => menuSel.mode, (v) => { menuSel.mode = v as Mode; localSet('mode', v); });
    group('อาวุธ', [['ปืนพก', 'pistol'], ['ไม้เท้าเวท', 'staff'], ['ลูกซอง', 'shotgun']], () => menuSel.weapon, (v) => { menuSel.weapon = v as WeaponBase; localSet('weapon', v); });
    group('บอต', [['ง่าย', 0.25], ['กลาง', 0.5], ['ยาก', 0.75]], () => menuSel.s, (v) => { menuSel.s = Number(v); localSet('botS', v); });
    const go = button('เริ่ม', () => {
      go.disabled = true; go.textContent = 'กำลังโหลดตัวละคร…';
      prepareChars().then(() => { m.remove(); startGame(); }).catch((e) => { logError(`โหลดตัวละครไม่ได้: ${e}`); go.disabled = false; go.textContent = 'เริ่ม'; });
    });
    go.className = 'primary';
    const stress = button('ด่าน A (ฉากเครียด)', () => { location.search = '?scene=stress'; });
    const hint = document.createElement('div');
    hint.style.cssText = 'margin-top:8px;color:var(--dim);white-space:normal';
    hint.textContent = `build ${BUILD} · ` + 'จอยซ้าย: ลากสั้นเดิน ลากยาววิ่ง · แผ่นขวา: ลากเล็ง/ยิง · ปุ่มกลิ้ง/สกิล/ยาแยก · PC: WASD+Shift, เมาส์, Space, 1 2, 9';
    m.append(go, stress, hint);
  }
  /** โหลดสไปรต์ตัวผู้เล่น + สุ่มตัวบอต (ไม่ซ้ำกับผู้เล่น) แล้วใส่ให้ actor 0/1 */
  async function prepareChars() {
    const pc = charDef(menuSel.char);
    const others = ROSTER.filter((d) => d.id !== pc.id);
    const bc = others[Math.floor(Math.random() * others.length)]!;
    const [ps, bs] = await Promise.all([loadChar(pc.id), loadChar(bc.id)]);
    chars = [pc, bc];
    scene.setActorChar(0, pc, ps); scene.setActorChar(1, bc, bs);
  }
  function startGame() {
    const W: WeaponBase[] = ['pistol', 'staff', 'shotgun'];
    const seed = Math.floor(Math.random() * 1e9);
    game = new Game(scene, hud, tablet() ? 'tablet' : 'phone', { mode: menuSel.mode, weapon: menuSel.weapon, botWeapon: W[seed % 3]!, s: menuSel.s, seed, level: 10 });
    game.onExit = () => { game?.destroy(); game = null; exitBtn.remove(); statsBtn.remove(); menuToggle.remove(); zoomIn.remove(); zoomOut.remove(); buttons.classList.remove('ingame', 'open'); showMenu(); };
    gateBtn.style.display = 'none';
    buttons.prepend(menuToggle, zoomIn, zoomOut);
    buttons.append(exitBtn);
    if (menuSel.mode === 'training') buttons.append(statsBtn);
    overlay.hidden = true; // ไม่บัง HUD แมตช์ (เปิดได้จากปุ่ม)
    buttons.classList.add('ingame');
    if (!qs.has('zoom')) zoom = playZoom(); // ตัวละครใหญ่ขึ้นในโหมดเล่น (ค่าเริ่ม 2.1 ≈ ตัวสูง 1/5 จอ) · ปรับด้วยปุ่ม +/− หรือล้อเมาส์
  }
  const exitBtn = button('ออกจากแมตช์', () => game?.onExit?.());
  // ในแมตช์ปุ่มด้านบนยุบเหลือปุ่มเดียว (ผู้ใช้: เกะกะ)
  const menuToggle = button('☰', () => buttons.classList.toggle('open'));
  menuToggle.classList.add('menuToggle');
  // ซูมกล้องในแมตช์ (ผู้ใช้ขอ) · ไม่ใช้จีบนิ้ว เพราะสองนิ้วใช้เดิน+เล็งพร้อมกันอยู่แล้ว
  const ZMIN = 1.2, ZMAX = 3.4;
  const playZoom = () => Math.min(ZMAX, Math.max(ZMIN, Number(localGet('zoomPlay')) || 2.1));
  const setZoom = (z: number) => { zoom = Math.min(ZMAX, Math.max(ZMIN, z)); localSet('zoomPlay', zoom.toFixed(2)); };
  const zoomIn = button('+', () => setZoom(zoom * 1.15));
  const zoomOut = button('−', () => setZoom(zoom / 1.15));
  zoomIn.classList.add('menuToggle', 'zoomBtn'); zoomOut.classList.add('menuToggle', 'zoomBtn');
  zoomIn.title = 'ซูมเข้า'; zoomOut.title = 'ซูมออก';
  canvas.addEventListener('wheel', (e) => { if (!game) return; e.preventDefault(); setZoom(zoom * Math.exp(-e.deltaY * 0.0015)); }, { passive: false });
  const statsBtn = button('สถิติด่าน C', () => game?.toggleStats());
  if (qs.get('scene') !== 'stress') { showMenu(); gateBtn.style.display = 'none'; } else gateBtn.style.display = '';

  function startGate() {
    const t = scene.tier;
    tierMode = t; auto.enabled = false;
    gateWork = [];
    gate = new GateRun(qs.has('gateMinutes') ? Number(qs.get('gateMinutes')) * 60_000 : 20 * 60_000, t);
    gatePanel.classList.remove('open');
    gateBtn.textContent = 'กำลังวัดด่าน A…';
    gateBtn.disabled = true;
  }

  function gateReport(g: GateRun): string {
    const w = g.worst;
    const lines = [
      `ด่าน A — ${g.passed ? 'ผ่าน ✅' : 'ไม่ผ่าน ❌'}`,
      `build ${BUILD} · ระดับ ${g.tier} · DPR ${(canvas.width / canvas.clientWidth).toFixed(2)} · canvas ${canvas.width}×${canvas.height}`,
      `เวลา ${(g.elapsedMs / 60000).toFixed(1)} นาที · ${g.blocks.length} ช่วง × 1,000 เฟรม`,
      `แย่สุดต่อช่วง: >20ms ${w.over20} (เกณฑ์ ≤${GATE.over20}) · >33ms ${w.over33} (เกณฑ์ ≤${GATE.over33}) · ช่วงที่ตก ${g.failedBlocks()}`,
      `instance ${renderer.stats.instances} · draw call ${renderer.stats.drawCalls} · หญ้า ${scene.grassCount}`,
      `JS ต่อเฟรม p50 ${percentile(gateWork, 50).toFixed(1)} · p90 ${percentile(gateWork, 90).toFixed(1)} · p99 ${percentile(gateWork, 99).toFixed(1)} ms`,
      g.invalid.length ? `ใช้ไม่ได้เพราะ: ${[...new Set(g.invalid)].join(', ')}` : '',
      'รายนาที (fps / p90 ms):',
      g.minutes.map((m) => `${m.minute}: ${m.fps.toFixed(1)} / ${m.p90.toFixed(1)}`).join('  '),
      navigator.userAgent,
    ];
    return lines.filter(Boolean).join('\n');
  }

  function finishGate(g: GateRun) {
    const rep = gateReport(g);
    gatePanel.textContent = '';
    gatePanel.append(document.createTextNode(rep + '\n\n'), button('คัดลอกผล', () => copyText(rep)), button('ปิด', () => gatePanel.classList.remove('open')));
    gatePanel.classList.add('open');
    gateBtn.textContent = 'เริ่มด่าน A (20 นาที)';
    gateBtn.disabled = false;
    try { localStorage.setItem('ttm-gateA-last', rep); } catch { /* ไม่สำคัญ */ }
    gate = null;
  }

  function buildLab() {
    lab.textContent = '';
    const row = (label: string, input: HTMLElement) => { const l = document.createElement('label'); l.append(label, input); lab.append(l); };
    const sel = document.createElement('select');
    for (const v of ['auto', 'high', 'medium', 'low']) sel.append(new Option(v, v, false, v === tierMode));
    sel.onchange = () => {
      tierMode = sel.value as 'auto' | Tier;
      localSet('tierMode', tierMode);
      auto.enabled = tierMode === 'auto';
      if (tierMode !== 'auto') { scene.setTier(tierMode); resize(); }
    };
    row('ระดับคุณภาพ', sel);
    const cap = document.createElement('select');
    for (const v of ['high', 'medium', 'low']) cap.append(new Option(v, v, false, v === userCap));
    cap.onchange = () => { userCap = cap.value as Tier; auto.cap = userCap; localSet('tierCap', userCap); };
    row('เพดานอัตโนมัติ', cap);
    row('ลม', range(0, 2, 0.05, scene.wind, (v) => (scene.wind = v)));
    row('DPR (0=ตามระดับ)', range(0, 3, 0.5, dprOverride, (v) => { dprOverride = v; localSet('dpr', String(v)); resize(); }));
    row('เงา', check(scene.shadowsOn, (v) => (scene.shadowsOn = v)));
    row('particle', check(scene.particlesOn, (v) => (scene.particlesOn = v)));
    row('หยุดตัวละคร', check(scene.frozen, (v) => (scene.frozen = v)));
    row('ซูมกล้อง (ดูใกล้)', range(1, 3, 0.25, zoom, (v) => { zoom = v; }));
    const pal = document.createElement('select');
    pal.append(new Option('คืนจันทร์ซีด', 'moon', false, scene.palette.id === 'moon'), new Option('รุ่งหมอกควัน', 'dawn', false, scene.palette.id === 'dawn'));
    pal.onchange = () => { scene.setPalette(pal.value as 'moon' | 'dawn'); localSet('palette', pal.value); };
    row('palette', pal);
    row('สาธิตท่าทาง/ทิศ (ด่าน B)', check(scene.showcase, (v) => {
      scene.showcase = v;
      if (v) { scene.actors[0]!.x = 27; scene.actors[0]!.y = 46; scene.actors[1]!.x = 31; scene.actors[1]!.y = 46; snapCamera(); }
    }));
    row('หน่วยจัตุรัส (D8)', check(iso, (v) => { iso = v; localSet('iso', v ? '1' : '0'); }));
    const box = document.createElement('div');
    box.style.cssText = 'display:flex;flex-wrap:wrap;gap:6px;margin-top:6px';
    box.append(
      button('จำลอง context loss', () => {
        const ext = gl.getExtension('WEBGL_lose_context');
        if (!ext) return logError('ไม่มี WEBGL_lose_context');
        ext.loseContext();
        setTimeout(() => ext.restoreContext(), 1200);
      }),
      button('ทดสอบรอยเหยียบหายเป็น 0', () => trampleTest()),
      button('ตรวจ contrast (ด่าน B)', () => { contrastPending = true; }),
      button('อัปเดต/ล้างแคช', () => clearCaches()),
      button('ผลด่าน A ล่าสุด', () => { const r = localGet('ttm-gateA-last'); if (r) { gatePanel.textContent = r; gatePanel.append(button('คัดลอก', () => copyText(r)), button('ปิด', () => gatePanel.classList.remove('open'))); gatePanel.classList.add('open'); } }),
      button('ปิด', () => lab.classList.remove('open')),
    );
    lab.append(box);
  }

  function snapCamera() { const p = scene.actors[0]!; camera = { x: p.x + 2, y: p.y - 1.5 }; }

  /** ด่าน B: อ่านพิกเซลจริงหลังวาด แล้ววัด contrast ตัวละครเทียบหญ้ารอบตัว */
  let contrastPending = false;
  function contrastCheck() {
    const W = canvas.width, H = canvas.height, v = view();
    const px = new Uint8Array(W * H * 4);
    gl.readPixels(0, 0, W, H, gl.RGBA, gl.UNSIGNED_BYTE, px);
    const toPx = (x: number, y: number) => ({ x: (x - camera.x) * v.x + W / 2, y: (y - camera.y) * v.y + H / 2 });
    const res: ContrastResult[] = scene.actors.map((a, i) => {
      const bb = scene.bodyBox(i);
      const b0 = toPx(bb.x0, bb.y0), b1 = toPx(bb.x1, bb.y1);
      const r0 = toPx(a.x - 4.5, a.y - 7), r1 = toPx(a.x + 4.5, a.y + 3);
      return measure(a.name, a.glyphLum, px, W, H, { x0: b0.x, y0: b0.y, x1: b1.x, y1: b1.y }, { x0: r0.x, y0: r0.y, x1: r1.x, y1: r1.y });
    });
    const lines = [
      `ด่าน B — contrast (${scene.palette.name}, ท่า ${scene.actors[0]!.anim})`,
      ...res.map((r) => `${r.pass ? '✅' : '❌'} ${r.name}: ${r.ratio.toFixed(2)}:1 (เกณฑ์ ≥${CONTRAST.character}) · หญ้ารอบตัว ${r.grass.toFixed(2)}:1 ${r.grassPass ? '✅' : '❌'} (เกณฑ์ ${CONTRAST.grassMin}–${CONTRAST.grassMax})`),
      `build ${BUILD}`,
    ];
    const rep = lines.join('\n');
    gatePanel.textContent = '';
    gatePanel.append(document.createTextNode(rep + '\n\n'), button('คัดลอกผล', () => copyText(rep)), button('ปิด', () => gatePanel.classList.remove('open')));
    gatePanel.classList.add('open');
    (window as unknown as { __contrast: unknown }).__contrast = res;
  }

  /** G91 ข้อ 5.1: หลังเหยียบ 1 ครั้งแล้วรอ 90 tick ทุก texel ต้องเป็น 0 */
  let trampleCheck = -1;
  function trampleTest() {
    trampleCheck = scene.ticks + 90; // ระหว่างนี้ไม่ประทับรอยใหม่
  }

  // ---------- loop ----------
  let last = 0;
  let lastWork = 0;
  let acc = 0;
  let lastOverlay = 0;
  const STEP = 1 / 60;
  function frame(t: number) {
    requestAnimationFrame(frame);
    if (!running || gl.isContextLost()) return;
    const dtMs = last ? t - last : 16.7;
    last = t;
    if (dtMs > 250) return; // กลับมาจากพื้นหลัง
    stats.push(dtMs);
    if (gate) {
      gate.push(dtMs, scene.tier);
      if (gate.done) finishGate(gate);
    }
    const nt = auto.push(dtMs, lastWork);
    if (nt && tierMode === 'auto' && !gate) { scene.setTier(nt); resize(); }
    const w0 = performance.now();

    let ticks = 0;
    resize();
    const v = view();
    if (game) {
      const dprNow = canvas.width / canvas.clientWidth;
      const toScreen = (x: number, y: number) => ({ x: ((x - camera.x) * v.x + canvas.width / 2) / dprNow, y: ((y - camera.y) * v.y + canvas.height / 2) / dprNow });
      ticks = game.update(dtMs, toScreen);
      scene.advance(dtMs / 1000, ticks);
      const c = game.camera(canvas.height / v.y);
      camera = { x: camera.x + (c.x - camera.x) * 0.2, y: camera.y + (c.y - camera.y) * 0.2 };
    } else {
      acc += dtMs / 1000;
      while (acc >= STEP && ticks < 8) { scene.step(STEP); acc -= STEP; ticks++; }
      const p = scene.actors[0]!;
      camera = { x: camera.x + (p.x - camera.x) * 0.12, y: camera.y + (p.y - camera.y) * 0.12 };
    }
    const fp = scene.frameParams(camera, v, { w: canvas.width / v.x + 2, h: canvas.height / v.y + 2 }, ticks);
    if (trampleCheck >= 0) fp.stamps = [];
    renderer.frame(fp);
    // เวลา JS ต่อเฟรม (sim + เตรียม buffer + ส่งคำสั่ง GL) — iOS ไม่มี timer query จึงวัด GPU ตรงๆ ไม่ได้
    lastWork = performance.now() - w0;
    workStats.push(lastWork);
    if (gate) gateWork.push(lastWork);
    if (contrastPending) { contrastPending = false; contrastCheck(); }
    if (trampleCheck >= 0 && scene.ticks >= trampleCheck) {
      const px = renderer.readTrample();
      let max = 0;
      for (let i = 0; i < px.length; i += 4) max = Math.max(max, px[i]!);
      logError(`ทดสอบรอยเหยียบ: ค่าสูงสุดหลัง 90 tick = ${max} ${max === 0 ? '✅ หายเป็น 0' : '❌ ยังไม่เป็น 0'}`);
      trampleCheck = -1;
    }

    if (t - lastOverlay > 250 && !overlay.hidden) {
      lastOverlay = t;
      drawOverlay();
    }
  }
  requestAnimationFrame(frame);

  function drawOverlay() {
    const recent = stats.last(180);
    const p50 = percentile(recent, 50), p90 = percentile(recent, 90);
    const fps = recent.length ? (recent.length * 1000) / recent.reduce((a, b) => a + b, 0) : 0;
    const o20 = stats.count(20), o33 = stats.count(33);
    const cls = (bad: boolean, warn: boolean) => (bad ? 'bad' : warn ? 'warn' : 'ok');
    const dpr = (canvas.width / canvas.clientWidth).toFixed(2);
    const lp = looksLikeLowPower(stats.last(240)) ? '\n<span class="warn">≈30fps: Low Power Mode?</span>' : '';
    const g = gate ? `\n<span class="warn">ด่าน A ${(gate.elapsedMs / 60000).toFixed(1)}/${(gate.durationMs / 60000).toFixed(0)} นาที · ${gate.blocks.length} ช่วง · ตก ${gate.failedBlocks()}</span>` : '';
    text.innerHTML =
      `fps <span class="${cls(fps < 50, fps < 58)}">${fps.toFixed(1)}</span>  ms p50 ${p50.toFixed(1)} p90 <span class="${cls(p90 > 20, p90 > 15.5)}">${p90.toFixed(1)}</span>\n` +
      `ใน ${stats.filled} เฟรม: >20ms <span class="${cls(o20 > GATE.over20, o20 > GATE.over20 / 2)}">${o20}</span>  >33ms <span class="${cls(o33 > GATE.over33, o33 > 0)}">${o33}</span>\n` +
      `ระดับ ${scene.tier}${tierMode === 'auto' ? ' (auto)' : ''} · DPR ${dpr} · ${canvas.width}×${canvas.height}\n` +
      `instance ${renderer.stats.instances} · draw ${renderer.stats.drawCalls} · JS p90 ${percentile(workStats.last(180), 90).toFixed(1)} ms\n` +
      `build ${BUILD} · WebGL2` + lp + g;
    const h = hist.getContext('2d')!;
    h.clearRect(0, 0, hist.width, hist.height);
    const bars = stats.last(180).reverse();
    bars.forEach((d, i) => {
      h.fillStyle = d > 33 ? '#ff6b5a' : d > 20 ? '#ffb347' : '#7fd18b';
      const bh = Math.min(hist.height, (d / 40) * hist.height);
      h.fillRect(i, hist.height - bh, 1, bh);
    });
    h.fillStyle = 'rgba(255,255,255,0.25)';
    h.fillRect(0, hist.height - (16.7 / 40) * hist.height, hist.width, 1);
  }
}

// ---------- service worker ----------
if ('serviceWorker' in navigator && location.protocol === 'https:') {
  navigator.serviceWorker.register(`sw.js?v=${encodeURIComponent(BUILD)}`, { updateViaCache: 'none' }).catch((e) => logError(`SW: ${e}`));
  // กลับมาที่แอป (หน้าจอโฮม) → เช็กว่ามี build ใหม่ไหม ถ้ามีให้โหลดใหม่เมื่อยังไม่อยู่ในแมตช์
  document.addEventListener('visibilitychange', () => { if (!document.hidden) checkUpdate(); });
  setTimeout(checkUpdate, 3000);
}
async function checkUpdate() {
  try {
    const html = await fetch(location.pathname, { cache: 'no-store' }).then((r) => r.text());
    const cur = document.querySelector('script[type=module][src]')?.getAttribute('src') ?? '';
    const m = /src="([^"]*index-[^"]+\.js)"/.exec(html);
    if (m && cur && !cur.endsWith(m[1]!.replace(/^\.?\//, '')) && !document.querySelector('#matchHud')) location.reload();
  } catch { /* ออฟไลน์ */ }
}
async function clearCaches() {
  try {
    const regs = (await navigator.serviceWorker?.getRegistrations()) ?? [];
    await Promise.all(regs.map((r) => r.unregister()));
    const keys = await caches.keys();
    await Promise.all(keys.map((k) => caches.delete(k)));
  } catch (e) { logError(String(e)); }
  location.reload();
}

// ---------- ตัวช่วย DOM ----------
function el(tag: string, cls: string, id: string): HTMLElement {
  const e = document.createElement(tag);
  e.className = cls; e.id = id;
  hud.append(e);
  return e;
}
function button(label: string, fn: () => void): HTMLButtonElement {
  const b = document.createElement('button');
  b.textContent = label;
  b.onclick = fn;
  return b;
}
function range(min: number, max: number, step: number, val: number, fn: (v: number) => void): HTMLInputElement {
  const r = Object.assign(document.createElement('input'), { type: 'range', min: String(min), max: String(max), step: String(step), value: String(val) });
  r.oninput = () => fn(Number(r.value));
  return r;
}
function check(val: boolean, fn: (v: boolean) => void): HTMLInputElement {
  const c = Object.assign(document.createElement('input'), { type: 'checkbox', checked: val });
  c.onchange = () => fn(c.checked);
  return c;
}
function copyText(s: string) {
  navigator.clipboard?.writeText(s).catch(() => prompt('คัดลอกข้อความนี้', s));
}
function localGet(k: string): string | null { try { return localStorage.getItem(k); } catch { return null; } }
function localSet(k: string, v: string) { try { localStorage.setItem(k, v); } catch { /* ไม่สำคัญ */ } }
