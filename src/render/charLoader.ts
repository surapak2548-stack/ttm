// โหลดสไปรต์ตัวละครทีละไฟล์ (public/chars/<id>.bin) เฉพาะตัวที่อยู่ในแมตช์ · แคชไว้ในหน่วยความจำ
import { decodeSprites, type SpriteEntry } from './spriteBin';
import { charKey } from './spriteSet';

const cache = new Map<string, Promise<SpriteEntry>>();

export function loadChar(id: string): Promise<SpriteEntry> {
  let p = cache.get(id);
  if (!p) {
    p = fetch(`chars/${id}.bin`)
      .then((r) => { if (!r.ok) throw new Error(`chars/${id}.bin HTTP ${r.status}`); return r.arrayBuffer(); })
      .then((b) => {
        const e = decodeSprites(b).get(charKey(id));
        if (!e) throw new Error(`chars/${id}.bin ไม่มี ${charKey(id)}`);
        return e;
      });
    p.catch(() => cache.delete(id)); // โหลดพลาด → ลองใหม่ได้
    cache.set(id, p);
  }
  return p;
}
