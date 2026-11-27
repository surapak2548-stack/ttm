# ttm — เกมดวล ASCII (ชื่อชั่วคราว)

เกมดวล 1v1 กับบอต ลุค ASCII ในความมืด ตั้งใจส่งเป็น PWA บน GitHub Pages สำหรับ iPhone 16 และ iPad Air M2

- สเปก: `docs/spec/` (สำเนาจากชีต) · การตัดสินใจที่ทับสเปก: `docs/decisions.md` · แผน: `docs/milestones.md`
- โครง: `src/sim` (pure TS, seeded, ไม่แตะ DOM) · `src/data` (ตัวเลขเกม) · `src/input` · `tests` · `tools`

```
npm test               # unit + property 50k + มุมสุดขั้ว
npm run property       # property test เต็ม 10^6 ตัวอย่าง (~25 วิ)
npm run report         # รายงานกรอบ T/burst ของมุมสุดขั้วทุกคู่ (~70 วิ)
npx vite-node tools/tails.ts 100   # หางของค่าจริงที่มุมสุดขั้ว
```
