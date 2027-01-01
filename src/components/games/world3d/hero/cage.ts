type Links = { ids: Uint16Array; shares: Float32Array };

const keyOf = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512;
const NEAR_RINGS = 4;
/// У метрах зразка: далі від тіла тканина вже висить вільно, тож гладкість і мʼязи не відсувають її ще далі.
const FITTED_GAP = 0.05;
/// Позаду росте лише відступ прилеглих ременів: ширший лишав поділ жакета полицею над сідницями.
const HUGGING_GAP = 0.012;
/// Скільки точок зсуває один крок: перша поява в новому місці клітки рахує її вузли.
const STEP_SPOTS = 32;
const CORNERS = [0, 1, 2, 3, 4, 5, 6, 7].map((corner) => [corner >> 2, (corner >> 1) & 1, corner & 1]);

/// Зв'язки вузлів клітки з точками зразка: однакові для всіх героїв, тож рахуються один раз.
export class CageLinks {
  private readonly guides: number[] = [];
  private readonly rooms = new Map<number, number[]>();
  private readonly known = new Map<number, Links>();

  constructor(readonly rests: ArrayLike<number>, count: number, readonly step: number, private readonly reach: number, spacing: number) {
    const taken = new Set<string>();
    for (let spot = 0; spot < count; spot += 1) {
      const cell = [0, 1, 2].map((axis) => Math.round(rests[spot * 3 + axis] / spacing)).join();
      if (taken.has(cell)) continue;
      taken.add(cell);
      this.guides.push(spot);
      const room = keyOf(Math.floor(rests[spot * 3] / step), Math.floor(rests[spot * 3 + 1] / step), Math.floor(rests[spot * 3 + 2] / step));
      const others = this.rooms.get(room);
      if (others) others.push(spot); else this.rooms.set(room, [spot]);
    }
  }

  find(x: number, y: number, z: number): Links {
    const key = keyOf(x, y, z);
    const known = this.known.get(key);
    if (known) return known;
    const { reach } = this;
    const { guides, far, nearest } = this.collectNear(x, y, z);
    const [ids, shares]: [number[], number[]] = [[], []];
    let total = 0;
    for (let at = 0; at < guides.length; at += 1) {
      if (far[at] > nearest + reach * 2.2) continue;
      const share = Math.exp(-(((far[at] - nearest) / reach) ** 2));
      ids.push(guides[at]);
      shares.push(share);
      total += share;
    }
    const links = { ids: Uint16Array.from(ids), shares: Float32Array.from(shares, (share) => share / total) };
    this.known.set(key, links);
    return links;
  }

  /// Обходить комірки шар за шаром від вузла, доки далі вже не може бути потрібних точок. Далекому вузлу дешевше глянути на всі.
  private collectNear(x: number, y: number, z: number) {
    const { rests, rooms, step, reach } = this;
    const [guides, far]: [number[], number[]] = [[], []];
    let nearest = Infinity;
    const measure = (spots: readonly number[]) => {
      for (const spot of spots) {
        const gap = Math.sqrt((rests[spot * 3] - x * step) ** 2 + (rests[spot * 3 + 1] - y * step) ** 2 + (rests[spot * 3 + 2] - z * step) ** 2);
        if (gap > nearest + reach * 2.2) continue;
        guides.push(spot);
        far.push(gap);
        nearest = Math.min(nearest, gap);
      }
    };
    for (let ring = 0; (ring - 1) * step <= nearest + reach * 2.2; ring += 1) {
      if (ring > NEAR_RINGS) {
        guides.length = far.length = 0;
        measure(this.guides);
        break;
      }
      for (let i = -ring; i <= ring; i += 1) for (let j = -ring; j <= ring; j += 1) {
        const isWall = Math.abs(i) === ring || Math.abs(j) === ring;
        for (let k = -ring; k <= ring; k += isWall ? 1 : ring * 2) measure(rooms.get(keyOf(x + i, y + j, z + k)) ?? []);
      }
    }
    return { guides, far, nearest };
  }
}

/// Клітки голови: ширша — для волосся й уборів, щільна — для брів і вій. Одна пара на файл голови.
export function linkHead(pack: object, plain: ArrayLike<number>) {
  const known = HEAD_LINKS.get(pack);
  if (known) return known;
  const links = { wide: new CageLinks(plain, plain.length / 3, 0.02, 0.014, 0.012), lids: new CageLinks(plain, plain.length / 3, 0.003, 0.0025, 0.001) };
  HEAD_LINKS.set(pack, links);
  return links;
}
const HEAD_LINKS = new WeakMap<object, { wide: CageLinks; lids: CageLinks }>();

/// Зсуває точки речі разом із ділянкою тіла поруч: сусідні точки тканини рухаються разом за будь-якої статури.
export const linkChest = (rests: ArrayLike<number>, count: number) => new CageLinks(rests, count, 0.012, 0.01, 0.008);

export class Cage {
  private readonly moves = new Map<number, readonly [number, number, number]>();

  /// scales — у скільки разів ширше, вище й глибше за зразок тіло: на стільки ж відступають речі, що висять осторонь.
  constructor(private readonly links: CageLinks, private readonly moved: ArrayLike<number>, private readonly scales: readonly number[] = [1, 1, 1]) {}

  push(spots: Float32Array, width = 3): Float32Array {
    const { step } = this.links;
    let corners: (readonly [number, number, number])[] = [];
    let [x, y, z] = [NaN, NaN, NaN];
    for (let at = 0; at < spots.length; at += width) {
      const i = Math.floor(spots[at] / step), j = Math.floor(spots[at + 1] / step), k = Math.floor(spots[at + 2] / step);
      if (i !== x || j !== y || k !== z) {
        [x, y, z] = [i, j, k];
        corners = CORNERS.map(([a, b, c]) => this.findMove(i + a, j + b, k + c));
      }
      const u = spots[at] / step - i, v = spots[at + 1] / step - j, w = spots[at + 2] / step - k;
      let dx = 0, dy = 0, dz = 0;
      for (let corner = 0; corner < 8; corner += 1) {
        const share = (corner & 4 ? u : 1 - u) * (corner & 2 ? v : 1 - v) * (corner & 1 ? w : 1 - w);
        const move = corners[corner];
        dx += move[0] * share;
        dy += move[1] * share;
        dz += move[2] * share;
      }
      spots[at] += dx;
      spots[at + 1] += dy;
      spots[at + 2] += dz;
    }
    return spots;
  }

  *pushSteps(spots: Float32Array, width = 3): Generator<void, void> {
    for (let at = 0; at < spots.length; at += STEP_SPOTS * width) {
      this.push(spots.subarray(at, at + STEP_SPOTS * width), width);
      yield;
    }
  }

  private findMove(x: number, y: number, z: number): readonly [number, number, number] {
    const key = keyOf(x, y, z);
    const known = this.moves.get(key);
    if (known) return known;
    const { links: { rests, step }, moved, scales } = this;
    const { ids, shares } = this.links.find(x, y, z);
    const [rest, now] = [[0, 0, 0], [0, 0, 0]];
    for (let at = 0; at < ids.length; at += 1) for (let axis = 0; axis < 3; axis += 1) {
      rest[axis] += rests[ids[at] * 3 + axis] * shares[at];
      now[axis] += moved[ids[at] * 3 + axis] * shares[at];
    }
    const grown = scales[1];
    const move = [x, y, z].map((node, axis) => {
      const gap = node * step - rest[axis];
      const fitted = Math.max(axis === 2 ? -HUGGING_GAP : -FITTED_GAP, Math.min(FITTED_GAP, gap));
      return now[axis] - rest[axis] + gap * (Math.min(scales[axis], grown) - 1) + fitted * Math.max(0, scales[axis] - grown);
    }) as [number, number, number];
    this.moves.set(key, move);
    return move;
  }
}
