// สนาม 'สุสานหญ้ากลืน' 56×80 เซลล์ (ผังจาก G89 ข.1: 1 ตัวอักษร = 2×2 เซลล์)

export const MAP_W = 56;
export const MAP_H = 80;

export const MAP_ASCII = [
  '############################',
  '#..........................#',
  '#............B.............#',
  '#..........................#',
  '#....L.....................#',
  '#..........................#',
  '#...n..n..n................#',
  '#.................n..n..n..#',
  '#..........................#',
  '#..........................#',
  '#....n...n.........;;;;;...#',
  '#..................;;;;;...#',
  '#.......FFFFF......;;;;;...#',
  '#..........................#',
  '#..T.......................#',
  '#...............HHH...;;;;.#',
  '#.....................;;;;.#',
  '#..CCCC......!........;;;;.#',
  '#..CCCC....................#',
  '#..CCCC......AA............#',
  '#............AA......CCCC..#',
  '#....................CCCC..#',
  '#.;;;;........!......CCCC..#',
  '#.;;;;.....................#',
  '#.;;;;...HHH...............#',
  '#.......................T..#',
  '#..........................#',
  '#...;;;;;......FFFFF.......#',
  '#...;;;;;..................#',
  '#...;;;;;.........n...n....#',
  '#..........................#',
  '#..........................#',
  '#..n..n..n.................#',
  '#................n..n..n...#',
  '#..........................#',
  '#.....................L....#',
  '#..........................#',
  '#.............P............#',
  '#..........................#',
  '############################',
];

export type Kind = 'wall' | 'stone' | 'crypt' | 'fence' | 'hearse' | 'tree' | 'lamp' | 'angel';
export interface Obstacle { kind: Kind; x: number; y: number; w: number; h: number; height: number }

const HEIGHT: Record<Kind, number> = { wall: 1.6, stone: 1.2, crypt: 3, fence: 1.4, hearse: 1.5, tree: 4, lamp: 4.5, angel: 2.5 };
const KIND: Record<string, Kind> = { '#': 'wall', n: 'stone', C: 'crypt', F: 'fence', H: 'hearse', T: 'tree', L: 'lamp', A: 'angel' };

export interface MapData {
  obstacles: Obstacle[];
  tallGrass: boolean[]; // ต่อเซลล์
  spawnP: { x: number; y: number };
  spawnB: { x: number; y: number };
  lamps: { x: number; y: number }[];
}

export function parseMap(): MapData {
  const obstacles: Obstacle[] = [];
  const tallGrass = new Array<boolean>(MAP_W * MAP_H).fill(false);
  const seen = new Set<string>();
  let spawnP = { x: 28, y: 74 }, spawnB = { x: 27, y: 5 };
  const lamps: { x: number; y: number }[] = [];
  const at = (cx: number, cy: number) => MAP_ASCII[cy]?.[cx] ?? '#';
  for (let cy = 0; cy < MAP_ASCII.length; cy++) {
    for (let cx = 0; cx < 28; cx++) {
      const ch = at(cx, cy);
      if (ch === ';') for (let dy = 0; dy < 2; dy++) for (let dx = 0; dx < 2; dx++) tallGrass[(cy * 2 + dy) * MAP_W + cx * 2 + dx] = true;
      if (ch === 'P') spawnP = { x: cx * 2 + 1, y: cy * 2 + 1 };
      if (ch === 'B') spawnB = { x: cx * 2 + 1, y: cy * 2 + 1 };
      const kind = KIND[ch];
      if (!kind || seen.has(`${cx},${cy}`)) continue;
      if (kind === 'wall') {
        obstacles.push({ kind, x: cx * 2, y: cy * 2, w: 2, h: 2, height: HEIGHT.wall });
        continue;
      }
      // รวมบล็อกตัวอักษรเดียวกันที่ติดกันเป็นชิ้นเดียว
      let w = 1, h = 1;
      while (at(cx + w, cy) === ch) w++;
      while (at(cx, cy + h) === ch) h++;
      for (let dy = 0; dy < h; dy++) for (let dx = 0; dx < w; dx++) seen.add(`${cx + dx},${cy + dy}`);
      if (kind === 'lamp') {
        obstacles.push({ kind, x: cx * 2 + 0.5, y: cy * 2 + 0.5, w: 1, h: 1, height: HEIGHT.lamp });
        lamps.push({ x: cx * 2 + 1, y: cy * 2 + 1 });
      } else if (kind === 'fence') {
        obstacles.push({ kind, x: cx * 2, y: cy * 2 + 0.5, w: w * 2, h: 1, height: HEIGHT.fence });
      } else {
        obstacles.push({ kind, x: cx * 2, y: cy * 2, w: w * 2, h: h * 2, height: HEIGHT[kind] });
      }
    }
  }
  return { obstacles, tallGrass, spawnP, spawnB, lamps };
}
