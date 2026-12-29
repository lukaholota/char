import { listPropFlames } from "@/rules/world3d/prop-lights";
import type { Season } from "./draw-trees";
import { mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";
import type { SurfaceLayer } from "./surface-layers";

export type Draw = (writer: MeshWriter, dice: Dice, tint: Tint | null, season: Season, scale?: number) => void;
export type Spot = readonly [number, number, number];

export const wood = (writer: MeshWriter, dice: Dice, layer: SurfaceLayer = "timber", by = 1) => { const tone = by * dice.between(0.86, 1.14); writer.use({ layer, tint: [tone, tone * 0.98, tone * 0.95] }); };
export const CLAY: Tint = [0.72, 0.38, 0.22];
/// Коване залізо темне, як у моделях паків: без барви шар на сонці бузковий.
export const iron = (writer: MeshWriter) => writer.use({ layer: "iron", tint: [0.36, 0.34, 0.32] });
/// Камені однієї породи різняться світлістю, не кольором.
export const pickStoneTint = (dice: Dice): Tint => mixTint([1, 0.97, 0.92], dice.between(0.78, 1.1));
export const ring = (x: number, y: number, z: number, radius: number, axis: "x" | "y" | "z" = "y", steps = 16): Spot[] =>
  Array.from({ length: steps + 1 }, (_, index) => { const [s, c] = [Math.sin((index / steps) * 6.2832) * radius, Math.cos((index / steps) * 6.2832) * radius]; return axis === "y" ? [x + s, y, z + c] : axis === "x" ? [x, y + s, z + c] : [x + s, y + c, z]; });
export const hoop = (writer: MeshWriter, points: Spot[], thick: number, sides = 6) => writer.tube(points, [thick], sides, { capStart: false, capEnd: false });
export const legs = (writer: MeshWriter, x: number, z: number, high: number, thick: number) => { for (const [sx, sz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) writer.box([sx * x, high / 2, sz * z], [thick, high, thick]); };

export function boards(writer: MeshWriter, dice: Dice, center: Spot, size: Spot, count: number, layer: SurfaceLayer = "timber", by = 1) {
  for (let index = 0; index < count; index += 1) {
    wood(writer, dice, layer, by);
    writer.box([center[0], center[1] + dice.between(-0.003, 0.003), center[2] - size[2] / 2 + (size[2] * (index + 0.5)) / count], [size[0] - dice.between(0, 0.02), size[1], size[2] / count - 0.006], 0.008);
  }
}

/// Язики сходяться досередини й кручені: низькі руді зовні, високі світлі в осерді.
export function drawFlame(writer: MeshWriter, dice: Dice, size: number) {
  for (let tongue = 0; tongue < 15; tongue += 1) {
    const heat = tongue < 6 ? 0 : tongue < 11 ? 0.5 : 1;
    const [angle, reach, high] = [tongue * 2.4 + dice.between(-0.4, 0.4), [0.36, 0.22, 0.09][heat * 2] * dice.between(0.8, 1.15), [0.55, 0.8, 1][heat * 2] * dice.between(0.7, 1.2)];
    writer.use({ layer: "wax", tint: ([[1.9, 0.36, 0.04], [2.5, 0.85, 0.12], [2.9, 1.9, 0.7]] as const)[heat * 2], glow: 1 });
    const [shares, radii, sides] = [[0, 0.15, 0.35, 0.6, 0.82, 1], [0.03, 0.06, 0.054, 0.034, 0.015, 0.001], writer.isLight ? 4 : 6];
    drawSheet(writer, sides, 5, (side, row) => {
      const [share, around] = [shares[row], (side / sides) * 6.2832];
      const [turn, out] = [angle + Math.sin(share * 5 + angle) * 0.7, reach * (1 - share * 0.55)];
      return [(Math.sin(turn) * out + Math.sin(around) * radii[row]) * size, share * high * size, (Math.cos(turn) * out - Math.cos(around) * radii[row]) * size];
    }, ([x, y]) => [x, y], (_, row) => ({ sway: shares[row] ** 1.5 * size }));
  }
}

/// М'яка річ із тканини: пругка посередині, підгорнута по краях, із нерівними складками.
export function drawCushion(writer: MeshWriter, dice: Dice, center: Spot, [wide, high, long]: Spot, folds = 0.12) {
  const [columns, rows, shift] = [12, Math.max(8, Math.round(long * 11)), dice.roll() * 6];
  const rise = (share: number) => Math.max(0, 1 - Math.abs(share) ** 5) ** 0.45;
  const spot = (column: number, row: number): Spot => {
    const [u, v] = [(column / columns) * 2 - 1, (row / rows) * 2 - 1];
    const crease = Math.sin(v * long * 4.2 + u * 1.9 + shift) * 0.55 + Math.sin(v * long * 9.1 - u * 3.4 + shift * 2) * 0.45;
    return [center[0] + (u * wide) / 2, center[1] + high * rise(u) * rise(v) * (1 - folds + crease * folds), center[2] + (v * long) / 2];
  };
  drawSheet(writer, columns, rows, spot, ([x, , z]) => [x, z]);
}

/// Гладке полотно за сіткою точок: стовпці й рядки йдуть так, щоб лице дивилося вгору чи назовні. findLook — власний відтінок чи гойдання точки.
export function drawSheet(writer: MeshWriter, columns: number, rows: number, findSpot: (column: number, row: number) => Spot, findUv: (spot: Spot, column: number) => [number, number], findLook?: (column: number, row: number) => { tint?: Tint; sway?: number }) {
  const lean = (column: number, row: number): Spot => {
    const [left, right, back, front] = [findSpot(Math.max(0, column - 1), row), findSpot(Math.min(columns, column + 1), row), findSpot(column, Math.max(0, row - 1)), findSpot(column, Math.min(rows, row + 1))];
    const normal = writer.findNormal([0, 0, 0], subtract(front, back), subtract(right, left));
    /// Ряд, стягнутий у точку, напрямку не має: беремо його із сусіднього ряду, бо нульова нормаль у шейдері — NaN.
    return normal.some(Boolean) ? normal : lean(column, row > rows / 2 ? row - 1 : row + 1);
  };
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
    const corners = [[column, row], [column, row + 1], [column + 1, row + 1], [column + 1, row]] as const;
    const [a, b, c, d] = corners.map(([x, z]) => findSpot(x, z));
    const [na, nb, nc, nd] = corners.map(([x, z]) => lean(x, z));
    const looks = findLook && corners.map(([x, z]) => findLook(x, z));
    writer.quad(a, b, c, d, { normals: [na, nb, nc, nd], uvs: [a, b, c, d].map((spot, index) => findUv(spot, corners[index][0])), tints: looks?.flatMap(({ tint }) => (tint ? [tint] : [])), sway: looks?.flatMap(({ sway }) => (sway === undefined ? [] : [sway])) });
  }
}
const subtract = (from: Spot, by: Spot): Spot => [from[0] - by[0], from[1] - by[1], from[2] - by[2]];

/// Стояча вода в кориті, колодязі чи відрі: посередині відсвічує небом, край під стінкою темний.
export function drawPool(writer: MeshWriter, level: number, findEdge: (angle: number) => readonly [number, number], tints = POOL_TINTS) {
  const [sides, shares] = [writer.isLight ? 16 : 24, [1, 0.9, 0]];
  writer.use({ layer: "wax" });
  drawSheet(writer, sides, shares.length - 1, (side, ring) => { const [x, z] = findEdge((-side / sides) * 6.2832); return [x * shares[ring], level, z * shares[ring]]; }, ([x, , z]) => [x, z], (_, ring) => ({ tint: tints[ring] }));
}
/// Від стінки до середини; той самий ряд у scripts/world3d/decor/parts.py.
const POOL_TINTS: readonly Tint[] = [[0.018, 0.027, 0.03], [0.045, 0.064, 0.07], [0.075, 0.102, 0.108]];

/// Пасмо сіна лежить на схилі стогу: гостре вгорі, розтріпане на два хвости внизу.
export function drawTuft(writer: MeshWriter, dice: Dice, from: Spot, to: Spot) {
  const [angle, half, tone] = [Math.atan2(to[0], to[2]), dice.between(0.04, 0.17), dice.between(0.8, 1.2)];
  const lift = (spot: Spot, across: number, out: number): Spot => [spot[0] + Math.cos(angle) * across + Math.sin(angle) * out, spot[1] + out * 0.5, spot[2] - Math.sin(angle) * across + Math.cos(angle) * out];
  const middle = lift([(from[0] + to[0]) / 2, (from[1] + to[1]) / 2, (from[2] + to[2]) / 2], 0, 0.08);
  const [left, right] = [-1, 1].map((side) => lift(from, side * half, -0.02));
  const [leftTail, rightTail] = [-1, 1].map((side) => lift(to, side * half * dice.between(0.3, 1.9), dice.between(0.02, 0.17)));
  writer.use({ layer: "thatch", tint: [1.1 * tone, tone, 0.8 * tone] });
  writer.triangle(left, middle, right);
  writer.triangle(left, leftTail, middle);
  writer.triangle(right, middle, rightTail);
}

export function drawStraws(writer: MeshWriter, dice: Dice, count: number, findSpot: (angle: number, share: number) => Spot) {
  for (let straw = 0; straw < count; straw += 1) {
    const [x, y, z] = findSpot(dice.between(0, 6.283), dice.roll());
    const [dx, dz] = [dice.between(-0.13, 0.13), dice.between(-0.13, 0.13)];
    writer.use({ layer: "thatch", tint: [1.3, 1.2, 0.95] });
    writer.tube([[x - dx, y - 0.05, z - dz], [x + dx, y + dice.between(0, 0.09), z + dz]], [0.008, 0.004], 3, { capStart: false, capEnd: false });
  }
}

export function drawLogs(writer: MeshWriter, dice: Dice, reach: number, thick: number) {
  for (let log = 0; log < 5; log += 1) {
    const angle = (log / 5) * 6.283;
    writer.use({ layer: "bark", tint: [0.32, 0.27, 0.24] });
    writer.tube([[Math.sin(angle) * reach, thick, Math.cos(angle) * reach], [Math.sin(angle) * -reach * 0.15, reach * 0.42, Math.cos(angle) * -reach * 0.15]], [thick, thick * 0.8], 7);
  }
  void dice;
}

export function drawBarrel(writer: MeshWriter, dice: Dice, high = 0.95, wide = 0.35) {
  const staves = 14;
  const bulge = (share: number) => wide * (0.84 + 0.16 * Math.sin(share * Math.PI));
  for (let stave = 0; stave < staves; stave += 1) {
    wood(writer, dice, "timber", 0.95);
    const [from, to] = [(stave / staves) * 6.2832 + 0.008, ((stave + 1) / staves) * 6.2832 - 0.008];
    for (let step = 0; step < 6; step += 1) {
      const [low, top] = [step / 6, (step + 1) / 6];
      const spot = (angle: number, share: number): Spot => [Math.sin(angle) * bulge(share), share * high, Math.cos(angle) * bulge(share)];
      const turn = (from + to) / 2;
      const normal: Spot = [Math.sin(turn), 0, Math.cos(turn)];
      writer.quad(spot(from, low), spot(to, low), spot(to, top), spot(from, top), { normals: [normal, normal, normal, normal], uvs: [[from * wide, low * high], [to * wide, low * high], [to * wide, top * high], [from * wide, top * high]] });
    }
  }
  wood(writer, dice, "timber", 0.8);
  writer.lathe([[bulge(1) - 0.01, high - 0.05], [0, high - 0.045]], 14);
  iron(writer);
  for (const share of [0.09, 0.28, 0.72, 0.91]) writer.lathe([[bulge(share) + 0.002, share * high - 0.025], [bulge(share) + 0.012, share * high - 0.02], [bulge(share) + 0.012, share * high + 0.02], [bulge(share) + 0.002, share * high + 0.025]], 20);
}

const JARS: readonly Tint[] = [[0.3, 0.13, 0.07], [0.27, 0.21, 0.15], [0.45, 0.4, 0.3], [0.09, 0.16, 0.11], [0.2, 0.1, 0.06]];
export function drawShelves(writer: MeshWriter, dice: Dice, width: number, high: number, deep: number, rows: number) {
  wood(writer, dice, "darkwood", 1.3);
  for (const side of [-1, 1]) writer.box([side * (width / 2 - 0.03), high / 2, 0], [0.06, high, deep]);
  writer.box([0, high / 2, deep / 2 - 0.02], [width - 0.1, high - 0.02, 0.03], 0);
  for (let row = 0; row <= rows; row += 1) {
    const y = 0.08 + (row * (high - 0.2)) / rows;
    wood(writer, dice, "darkwood", 1.4);
    writer.box([0, y, 0], [width - 0.1, 0.04, deep - 0.04]);
    if (row === rows) continue;
    let x = -width / 2 + 0.1;
    while (x < width / 2 - 0.14) {
      if (dice.roll() < 0.14) { x += dice.between(0.06, 0.18); continue; }
      const wide = dice.between(0.05, 0.09);
      writer.use({ layer: "wax", tint: JARS[Math.floor(dice.roll() * JARS.length)] });
      writer.at(x + wide, y + 0.02, dice.between(-0.05, 0.03), () => writer.lathe([[wide * 0.6, 0], [wide, 0.05], [wide * 0.92, 0.16], [wide * 0.4, 0.2], [wide * 0.5, 0.24], [0, 0.24]], 10));
      x += wide * 2 + 0.04;
    }
  }
  /// Верхню дошку вишкрібають, тому вона світла: згори від полиці видно лише її.
  writer.use({ layer: "timber", tint: mixTint([2.3, 2.75, 3.05], dice.between(0.93, 1.07)) });
  writer.box([0, high - 0.03, -0.02], [width + 0.06, 0.07, deep + 0.05]);
}

export function drawWheel(writer: MeshWriter, dice: Dice, radius: number, spokes: number, thick: number) {
  /// Економна якість лишає половину граней обода.
  const faces = writer.isLight ? 36 : 24;
  wood(writer, dice, "timber", 0.8);
  hoop(writer, ring(0, 0, 0, radius - thick / 2, "x", faces), thick / 2);
  iron(writer);
  hoop(writer, ring(0, 0, 0, radius, "x", faces), thick * 0.2, 5);
  wood(writer, dice, "darkwood");
  writer.tube([[-thick * 1.6, 0, 0], [thick * 1.6, 0, 0]], [thick * 1.15], 10);
  for (let spoke = 0; spoke < spokes; spoke += 1) { const angle = (spoke / spokes) * 6.283; writer.beam([0, 0, 0], [0, Math.sin(angle) * (radius - thick * 0.6), Math.cos(angle) * (radius - thick * 0.6)], thick * 0.55, thick * 0.55); }
}

export function drawCandles(writer: MeshWriter, dice: Dice, spots: readonly Spot[]) {
  for (const [x, y, z] of spots) writer.at(x, y, z, () => {
    const high = dice.between(0.09, 0.19);
    writer.use({ layer: "wax", tint: [1.5, 1.35, 1] });
    writer.lathe([[0.034, 0], [0.028, 0.02], [0.027, high], [0.02, high + 0.004], [0, high - 0.004]], 10);
    writer.at(0, high + 0.012, 0, () => drawCandleFlame(writer, 0.06));
  });
}

export function drawCandleFlame(writer: MeshWriter, high: number) {
  for (const [radius, share, tint] of [[0.15, 1, [2.6, 1, 0.16]], [0.094, 0.65, [3.2, 2.2, 0.9]]] as const) {
    writer.use({ layer: "wax", tint, glow: 1, sway: 0.04 });
    writer.lathe(([[0, 0], [0.72, 0.12], [1, 0.28], [0.74, 0.55], [0.3, 0.82], [0, 1]] as const).map(([out, up]) => [out * radius * high, up * share * high] as const), 7);
  }
}

const BONFIRE_MM = 200;
export function drawPropFlames(writer: MeshWriter, model: string, dice: Dice) {
  for (const { at: [x, y, z], high } of listPropFlames(model)) writer.at(x / 1000, y / 1000, z / 1000, () => (high > BONFIRE_MM ? drawFlame(writer, dice, high / 1000) : drawCandleFlame(writer, high / 1000)));
}
