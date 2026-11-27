// ดูแมตช์เดียวทีละวินาที: npx vite-node tools/match-trace.ts shotgun pistol [seed]
import { runMatch, standardLoadout } from '../src/sim/headless';
import type { WeaponBase } from '../src/data/combat';

const a = (process.argv[2] ?? 'shotgun') as WeaponBase, b = (process.argv[3] ?? 'pistol') as WeaponBase;
const seed = Number(process.argv[4] ?? 9000);
const r = runMatch(seed, standardLoadout(10, a), standardLoadout(10, b), 0.5, 0.5, (m) => {
  if (m.tick % 60 !== 0) return;
  const [f0, f1] = m.fighters;
  const d = Math.hypot(f0.x - f1.x, f0.y - f1.y);
  console.log(`${m.t.toFixed(0).padStart(3)}s d=${d.toFixed(1).padStart(5)} A(${f0.x.toFixed(1)},${f0.y.toFixed(1)}) hp ${f0.hp.toFixed(0)} st ${f0.st.toFixed(0)} ammo ${f0.ammo} trg ${f0.stats.triggers} hit ${f0.stats.hits} | B(${f1.x.toFixed(1)},${f1.y.toFixed(1)}) hp ${f1.hp.toFixed(0)} trg ${f1.stats.triggers} hit ${f1.stats.hits}`);
});
console.log(r);
