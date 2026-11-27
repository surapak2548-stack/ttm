// สถานะรูนระหว่างแมตช์จริง (ใช้ใน sim หลัก M2)
import { RUNES } from '../data/combat';

/**
 * ตัวนับเสียงสะท้อน (G98 ข้อ 6): ทุก hit ที่ 4 ×1.2 · รีเซ็ตเมื่อไม่โดน 3.5 วิ
 * นาฬิกา "ไม่โดน" หยุดเดินระหว่างรีโหลด (decisions.md D6) → ลูกซองแม็ก 4 ที่ยิงโดนต่อเนื่องไม่ถูกรีเซ็ตเพราะรีโหลด
 */
export class EchoCounter {
  count = 0;
  private idle = 0;
  /** dt ของ tick, reloading = กำลังรีโหลดอยู่ */
  tick(dt: number, reloading: boolean): void {
    if (reloading) return;
    this.idle += dt;
    if (this.idle > RUNES.echo.resetAfter) this.count = 0;
  }
  /** เรียกเมื่อกระสุนโดน คืนตัวคูณของ hit นี้ */
  hit(): number {
    this.idle = 0;
    this.count++;
    if (this.count >= RUNES.echo.every) {
      this.count = 0;
      return RUNES.echo.mul;
    }
    return 1;
  }
  /** สถานะ "รูนพร้อม" ที่ใช้ในนิยาม T_ทฤษฎี/burst */
  primeReady(): void {
    this.count = RUNES.echo.every - 1;
    this.idle = 0;
  }
}
