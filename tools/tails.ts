// npx vite-node tools/tails.ts [seeds=100]
import { runTails } from '../src/sim/tails';
const seeds = Number(process.argv[2] ?? 100);
const t0 = Date.now();
const r = runTails(seeds);
for (const k of ['fast', 'slow', 'std'] as const) {
  const x = r[k];
  console.log(`${k}: n=${x.samples} T ${x.tMin.toFixed(3)}–${x.tMax.toFixed(3)} burst ${(x.burstMax * 100).toFixed(1)}% violations ${x.violations.length}`);
  const freq = new Map<string, number>();
  for (const v of x.violations) { const key = v.split(' seed#')[0]!.split(' ')[0]!; freq.set(key, (freq.get(key) ?? 0) + 1); }
  console.log('   ', [...freq].sort((a, b) => b[1] - a[1]).slice(0, 8).map(([a, b]) => `${a}:${b}`).join(' '));
  for (const v of x.violations.slice(0, 5)) console.log('   ✗', v);
}
console.log(`(${((Date.now() - t0) / 1000).toFixed(1)} s)`);
