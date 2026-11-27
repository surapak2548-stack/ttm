// รัน property test เต็ม: npx vite-node tools/property.ts [จำนวน=1000000]
import { runProperty } from '../src/sim/property';

const n = Number(process.argv[2] ?? 1_000_000);
const t0 = Date.now();
const r = runProperty(n);
console.log(`n=${n} (${((Date.now() - t0) / 1000).toFixed(1)} s) violations=${r.violations.length}`);
for (const k of ['d0', 'd2'] as const) {
  const e = r.extremes[k];
  console.log(`${k}: T คาดหวัง ${e.tExpMin.toFixed(3)}–${e.tExpMax.toFixed(3)} · T จริง ${e.tRealMin.toFixed(3)}–${e.tRealMax.toFixed(3)} · burst คาดหวัง ${(e.burstExp * 100).toFixed(1)}% · burst จริง ${(e.burstReal * 100).toFixed(1)}%`);
}
for (const v of r.violations.slice(0, 20)) console.log('  ✗', v.kind, v.what, v.value.toFixed(3));
process.exit(r.violations.length ? 1 : 0);
