import { Matrix4 } from "three";
import type { RoofNode, WorldMaterial } from "@/rules/world3d/nodes";
import { buildRoofSlopes, listSlopeCorners, type RoofSlope } from "@/rules/world3d/roof-shape";
import { rotateFlat, toRadians } from "@/rules/world3d/units";
import { createRoofBend } from "./bend-roof";
import { M, isWooden, varyTint } from "./build-structures";
import { drawVault, isSeatedOnWalls, type VaultColumn } from "./draw-vault";
import { createDice, hashText, mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";
import type { WallNeighbours } from "./wall-site";

const ROOF_LIFT = 0.02;
/// Схил у метрах: length — від звису до хребта вздовж площини, findEdges — лівий і правий край на цій відстані, notches — зрізані кути звису (end — бік схилу, wide — уздовж звису, deep — углиб схилу).
type Notch = { end: number; wide: number; deep: number };
type Plane = { length: number; findEdges: (z: number) => readonly [left: number, right: number]; notches: readonly Notch[] };

/// isOnWalls — склепіння лежить на мурі; seams — торці двосхилого, що ховаються під сусіднім дахом; corners — кути його звису, нижчі за сусідній дах, reach у міліметрах; joints — де хребет тримають хребти крил і щипці внутрішніх стін.
type RoofCorner = { end: number; side: number; reach: number };
export type RoofSite = { isOnWalls: boolean; seams: readonly number[]; corners: readonly RoofCorner[]; joints: readonly number[]; columns?: readonly VaultColumn[] };
export const findRoofSite = (node: RoofNode, { covers, walls }: WallNeighbours): RoofSite => ({
  isOnWalls: node.shape === "vault" && isSeatedOnWalls(node, walls),
  seams: node.shape === "gable" ? findSeams(node, listGables(node, covers)) : [],
  corners: node.shape === "gable" ? findLowCorners(node, listGables(node, covers)) : [],
  joints: node.shape === "gable" ? [...findJoints(node, listGables(node, covers)), ...findProps(node, walls)] : [],
});
const listGables = (node: RoofNode, covers: WallNeighbours["covers"]) => covers.filter((cover): cover is RoofNode => cover.kind === "roof" && cover.shape === "gable" && cover.id !== node.id);

export function drawRoof(writer: MeshWriter, node: RoofNode, { isOnWalls, seams, corners, joints, columns }: RoofSite = { isOnWalls: false, seams: [], corners: [], joints: [] }) {
  if (node.shape === "vault") return drawVault(writer, node, isOnWalls, columns);
  const dice = createDice(hashText(node.id));
  const slopes = buildRoofSlopes(node);
  const { sag, wave } = createRoofBend(node, joints);
  for (const slope of slopes) drawSlope(writer, node.material, slope, dice, corners, (isCover, draw) => writer.bend(isCover ? wave : sag, draw));
  if (node.shape === "shed") return;
  writer.bend(sag, () => drawTop(writer, node, slopes, dice));
  if (node.shape === "gable") drawGableBeams(writer, node, seams);
}

function drawTop(writer: MeshWriter, node: RoofNode, slopes: readonly RoofSlope[], dice: Dice) {
  const top = slopes.reduce((best, slope) => (slope.halfRidge > best.halfRidge ? slope : best));
  if (top.halfRidge > 0) writer.at(0, top.rise * M, 0, () => drawRidge(writer, node.material, top.halfRidge * M, dice), toRadians(top.yaw));
  if (node.shape === "hip") drawHips(writer, node.material, slopes, dice);
}

function drawSlope(writer: MeshWriter, material: WorldMaterial, { eave, yaw, run, rise, halfEave, halfRidge }: RoofSlope, dice: Dice, corners: readonly RoofCorner[], bend: (isCover: boolean, draw: () => void) => void) {
  const length = Math.hypot(rise, run) * M;
  const turn = yaw === 180 ? -1 : 1;
  const notches = corners.filter(({ side }) => side === -turn).map(({ end, reach }): Notch => ({ end: end * turn, wide: reach * M, deep: (reach / run) * length }));
  const findNotch = (edge: number, z: number) => notches.reduce((most, { end, wide, deep }) => (end === edge ? Math.max(most, wide * (1 - z / deep)) : most), 0);
  const findHalf = (z: number) => Math.max(0, halfEave + ((halfRidge - halfEave) * z) / length) * M;
  const plane: Plane = { length, notches, findEdges: (z) => [findNotch(-1, z) - findHalf(z), findHalf(z) - findNotch(1, z)] };
  const lay = (draw: () => void) => writer.at(eave[0] * M, eave[1] * M, eave[2] * M, () => writer.within(new Matrix4().makeRotationX(-Math.atan2(rise, run)), draw), toRadians(yaw));
  bend(false, () => lay(() => drawRafters(writer, plane, dice)));
  bend(true, () => lay(() => {
    drawDeck(writer, plane, material === "thatch" ? 0 : EAVE_BOARD);
    if (material === "thatch") drawThatch(writer, plane, dice);
    else drawShingles(writer, material, plane, dice);
  }));
}

const STEM: Tint = [1.05, 0.92, 0.72];
const [RIDGE_STEP, RIDGE_BOARD] = [0.62, 0.3];
const [LOST_CAP, SLID_CAP] = [0.16, 0.2];
const PEG_STEP = [0.5, 1.3] as const;
const [LOST_PEG, SINGLE_PEG, ROLL_LAP] = [0.2, 0.22, 0.06];

function drawRidge(writer: MeshWriter, material: WorldMaterial, half: number, dice: Dice) {
  if (material === "thatch") return drawStrawRidge(writer, half, dice);
  const count = Math.max(1, Math.round((half * 2) / RIDGE_STEP));
  const cuts = Array.from({ length: count + 1 }, (_, index) => -half - 0.05 + ((half * 2 + 0.1) * (index + (index && index < count ? dice.between(-0.22, 0.22) : 0))) / count);
  let isBareBefore = true;
  for (let index = 0; index < count; index += 1) {
    const [x, wide, lift] = [(cuts[index] + cuts[index + 1]) / 2, cuts[index + 1] - cuts[index], (index % 2) * 0.014 + dice.between(0, 0.02)];
    /// Одна дошка лягає на ребро другої, тож гребінь товстий і не сходиться в лезо; без пари лишається тільки та, що перекриває ребро.
    const isBare = !isBareBefore && index < count - 1 && dice.roll() < LOST_CAP;
    const bareSide = dice.roll() < 0.5 ? -1 : 1;
    for (const side of [-1, 1]) {
      if (isBare && side === bareSide) continue;
      const slip = dice.roll() < SLID_CAP ? dice.between(0.05, 0.11) * (dice.roll() < 0.5 ? -1 : 1) : dice.between(-0.03, 0.03);
      pickCap(writer, material, dice);
      writer.at(x, 0.05 + lift, 0, () => writer.box([0, side > 0 ? 0.012 : 0, side * (RIDGE_BOARD / 2 - 0.03)], [wide + 0.05, 0.06, RIDGE_BOARD * dice.between(0.86, 1.2)], 0.012), slip, side * 0.62);
    }
    isBareBefore = isBare;
  }
}

const pickCap = (writer: MeshWriter, material: WorldMaterial, dice: Dice) => writer.use(isWooden(material) ? { layer: "darkwood", tint: varyTint(dice, 0.2) } : { layer: "hewn", tint: mixTint([0.6, 0.62, 0.66], dice.between(0.8, 1.2)) });

function drawStrawRidge(writer: MeshWriter, half: number, dice: Dice) {
  const steps = Math.max(2, Math.round((half * 2) / 0.8));
  const spots = Array.from({ length: steps + 1 }, (_, index) => ({ x: -half - 0.05 + ((half * 2 + 0.1) * index) / steps, y: 0.19 + dice.between(-0.035, 0.045), z: dice.between(-0.05, 0.05), radius: dice.between(0.17, 0.245) }));
  writer.use({ layer: "thatch", tint: mixTint(STRAW[0], 1.1) });
  for (let from = 0; from < steps; from += 4) {
    const part = spots.slice(from, from + 5);
    /// Кільця двох частин дивляться в різні боки: без напуску між ними світилася б щілина.
    if (from) part[0] = { ...part[0], x: part[0].x - ROLL_LAP };
    writer.tube(part.map(({ x, y, z }) => [x, y, z] as const), part.map(({ radius }) => radius), 8, { capStart: from === 0, capEnd: from + 4 >= steps });
  }
  for (let x = -half + dice.between(0.25, 0.5); x < half - 0.2; x += dice.between(...PEG_STEP)) if (dice.roll() > LOST_PEG) drawPegs(writer, x, dice);
}

/// Гребінь тримають навхрест покладені жердини: кожну рубали й забивали окремо, частина вже без пари.
function drawPegs(writer: MeshWriter, middle: number, dice: Dice) {
  const [tilt, ways] = [dice.between(-0.16, 0.16), dice.roll() < SINGLE_PEG ? [dice.roll() < 0.5 ? -1 : 1] : [-1, 1]];
  for (const way of ways) for (const side of [-1, 1]) {
    const [foot, top, thick] = [dice.between(0.4, 0.62), dice.between(0.4, 0.53), dice.between(0.038, 0.06)];
    writer.use({ layer: "timber", tint: mixTint(STEM, dice.between(0.5, 0.95)) });
    writer.beam([middle + side * (way * dice.between(0.1, 0.32) + tilt), 0.36 - foot * 0.76, side * foot], [middle - side * 0.05 * way + tilt * 0.3, top, side * -0.06], thick, thick, 0);
  }
}

function drawHips(writer: MeshWriter, material: WorldMaterial, slopes: readonly RoofSlope[], dice: Dice) {
  for (const slope of slopes) {
    const [low, , , high] = listSlopeCorners(slope);
    const lift = material === "thatch" ? 0.2 : 0.05;
    const [from, to] = [low, high].map(([x, y, z]) => [x * M, y * M + lift, z * M] as const);
    const count = Math.max(2, Math.round(Math.hypot(to[0] - from[0], to[1] - from[1], to[2] - from[2]) / RIDGE_STEP));
    const place = (share: number, up = 0) => [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share + up, from[2] + (to[2] - from[2]) * share] as const;
    if (material === "thatch") writer.use({ layer: "thatch", tint: STRAW[1] }).tube([0, 0.25, 0.5, 0.75, 1].map((share) => place(share)), [0.19, 0.22, 0.19, 0.23, 0.2], 8);
    else for (let index = 0; index < count; index += 1) {
      const up = (index % 2) * 0.014 + dice.between(0, 0.02);
      pickCap(writer, material, dice);
      writer.beam(place(index / count - 0.02, up), place((index + 1) / count, up), 0.22 * dice.between(0.88, 1.15), 0.09);
    }
  }
}

const SEAM_DEPTH_MM = 300;
/// Вітрова дошка посеред спільного схилу чи під чужим гребенем зайва.
const findSeams = (node: RoofNode, roofs: readonly RoofNode[]) => [-1, 1].filter((end) => {
  const tip = rotateFlat(end * (node.size[0] / 2 + 50), 0, node.yaw);
  return roofs.some((other) => {
    const { x, z } = rotateFlat(node.at[0] + tip.x - other.at[0], node.at[2] + tip.z - other.at[2], -other.yaw);
    const height = node.at[1] + node.size[1] - SEAM_DEPTH_MM - other.at[1];
    return Math.abs(x) <= other.size[0] / 2 && height >= 0 && height <= other.size[1] * (1 - (Math.abs(z) * 2) / other.size[2]);
  });
});

/// Крило спиняється на стіні, а сусідній дах звисає далі: у цьому розі кут крила нижчий за сусіда й стирчав би з-під нього. Дахи однаково круті, тож межа — діагональ.
const findLowCorners = (node: RoofNode, roofs: readonly RoofNode[]): RoofCorner[] => [-1, 1].flatMap((end) => [-1, 1].flatMap((side) => {
  const tip = rotateFlat((end * node.size[0]) / 2, (side * node.size[2]) / 2, node.yaw);
  const reach = roofs.reduce((most, other) => {
    const { x, z } = rotateFlat(node.at[0] + tip.x - other.at[0], node.at[2] + tip.z - other.at[2], -other.yaw);
    const isLevel = Math.abs(node.at[1] - other.at[1]) < 50 && Math.abs(Math.cos(toRadians(node.yaw - other.yaw))) < 0.1;
    const isUnder = Math.abs(x) <= other.size[0] / 2 + 50 && Math.abs(z) > other.size[2] / 4;
    return isLevel && isUnder ? Math.max(most, other.size[2] / 2 - Math.abs(z)) : most;
  }, 0);
  return reach > 20 ? [{ end, side, reach }] : [];
}));

/// Хребти крил спираються на цей хребет: там він не просідає, інакше чужий гребінь стирчав би над ним.
const findJoints = (node: RoofNode, roofs: readonly RoofNode[]) => roofs.flatMap((other) => [-1, 1].flatMap((end) => {
  const tip = rotateFlat((end * other.size[0]) / 2, 0, other.yaw);
  const { x, z } = rotateFlat(other.at[0] + tip.x - node.at[0], other.at[2] + tip.z - node.at[2], -node.yaw);
  const isAcross = Math.abs(Math.cos(toRadians(node.yaw - other.yaw))) < 0.1 && Math.abs(node.at[1] - other.at[1]) < 50;
  return isAcross && Math.abs(z) < node.size[2] / 2 && Math.abs(x) < node.size[0] / 2 - 300 ? [x] : [];
}));

/// Щипець стіни посеред будинку доходить до самого хребта: просілий дах він би проткнув.
const findProps = (node: RoofNode, walls: WallNeighbours["walls"]) => walls.flatMap((wall) => {
  const { x, z } = rotateFlat(wall.at[0] - node.at[0], wall.at[2] - node.at[2], -node.yaw);
  const isUnder = Math.abs(Math.sin(toRadians(node.yaw - wall.yaw))) > 0.9 && Math.abs(z) < node.size[2] / 2 && Math.abs(x) < node.size[0] / 2 - 300;
  return wall.gable && isUnder && Math.abs(wall.at[1] + wall.size[1] - node.at[1]) < 300 ? [x] : [];
});

/// На дощатому й солом'яному даху вітрові дошки схрещуються над гребенем.
const HORN = 0.34;

function drawGableBeams(writer: MeshWriter, node: RoofNode, seams: readonly number[]) {
  const [width, rise, depth] = node.size.map((size) => size * M);
  const slant = Math.hypot(rise, depth / 2);
  const horn = isWooden(node.material) || node.material === "thatch" ? HORN / slant : 0;
  const dice = createDice(hashText(`${node.id}:barge`));
  for (const end of [-1, 1].filter((side) => !seams.includes(side))) for (const side of [-1, 1]) {
    writer.use({ layer: "darkwood", tint: varyTint(dice) });
    const [x, reach] = [end * (width / 2 + 0.03 + (side > 0 ? 0.075 : 0)), 1 + horn * dice.between(0.8, 1.2)];
    writer.beam([x, -0.1, side * (depth / 2 + 0.03)], [x, (rise - 0.06) * reach, side * (depth / 2) * (1 - reach)], 0.07, 0.3);
  }
}

/// Дошка вздовж звису: край покрівлі товстий і знизу, й з подвірʼя.
const EAVE_BOARD = 0.13;
const DECK_STEP = 1.1;

function drawRafters(writer: MeshWriter, { length, findEdges, notches }: Plane, dice: Dice) {
  const deepest = Math.max(0, ...notches.map(({ deep }) => deep));
  const [half, top] = [findEdges(deepest)[1], findEdges(length)[1]];
  const [width, cut] = [half * 2, half - top];
  const rafters = Math.max(2, Math.round(width / 1.1));
  for (let index = 0; index <= rafters; index += 1) {
    writer.use({ layer: "darkwood", tint: varyTint(dice) });
    const x = -half + 0.1 + ((width - 0.2) * index) / rafters;
    const reach = cut > 0 ? Math.min(length, (length * (half - Math.abs(x))) / cut) : length;
    const from = Math.max(-0.07, ...notches.map(({ end, wide, deep }) => deep * (1 - (half - end * x) / wide)));
    writer.box([x, -0.2, (from + reach) / 2], [0.12, 0.18, reach - from], 0.015);
  }
}

/// Настил із двох смуг: нижня гнеться разом зі звисом, верхня — з хребтом.
function drawDeck(writer: MeshWriter, { length, findEdges, notches }: Plane, board: number) {
  const deepest = Math.max(0, ...notches.map(({ deep }) => deep));
  const levels = [...new Set([0, deepest, Math.max(deepest, Math.min(0.45, length * 0.5)), length])];
  const columns = Math.max(2, Math.round((findEdges(deepest)[1] * 2) / DECK_STEP));
  const place = (z: number, column: number) => { const [left, right] = findEdges(z); return left + ((right - left) * column) / columns; };
  writer.use({ layer: "darkwood" });
  for (let column = 0; column < columns; column += 1) {
    levels.slice(1).forEach((to, index) => {
      const [from, next] = [levels[index], column + 1];
      const [lowLeft, lowRight, topRight, topLeft] = [place(from, column), place(from, next), place(to, next), place(to, column)];
      writer.quad([lowLeft, -0.115, from], [lowRight, -0.115, from], [topRight, -0.115, to], [topLeft, -0.115, to]);
      writer.quad([lowRight, -0.065, from], [lowLeft, -0.065, from], [topLeft, -0.065, to], [topRight, -0.065, to]);
    });
    const [left, right] = [place(0, column), place(0, column + 1)];
    if (board) writer.box([(left + right) / 2, -0.015 - board / 2, -0.02], [right - left + 0.004, board, 0.045], 0);
    else writer.quad([right, -0.115, 0], [left, -0.115, 0], [left, -0.065, 0], [right, -0.065, 0]);
  }
}

/// Вище одиниці — мох покрівлі: шейдер тримає його у швах і під рядами, а не хмарою.
const ROOF_MOSS = 1;

/// Скільки разів на метр ряду: разом око знаходить одну-три вади на пʼять метрів.
const [SLID_TILES, SLID_EAVES] = [0.055, 0.45];
const GAP_AREA = 16;
type Gap = { x: number; z: number; wide: number; deep: number; isPatched: boolean };

/// Ґонт злітає гуртами: біля гребеня й країв. Половину таких місць уже залатали свіжим.
function listGaps({ length: slope, findEdges }: Plane, dice: Dice): Gap[] {
  const [left, right] = findEdges(slope / 2);
  return Array.from({ length: Math.round(((right - left) * slope) / GAP_AREA + dice.between(0.1, 0.8)) }, (_, index) => {
    const z = dice.roll() < 0.5 ? slope - dice.between(0.55, 0.9) : dice.between(0.6, slope - 0.6);
    const [from, to] = findEdges(z);
    const isAtEnd = dice.roll() < 0.4;
    const x = isAtEnd ? (dice.roll() < 0.5 ? from + 0.55 : to - 0.55) : dice.between(from + 0.6, to - 0.6);
    return { x, z, wide: dice.between(0.3, 0.55), deep: dice.between(0.24, 0.42), isPatched: index % 2 === 1 };
  });
}

/// Де ґонту нема, видно світлу лату: темна діра читалася б цяткою.
function drawBareLath(writer: MeshWriter, dice: Dice, x: number, wide: number, z: number, deep: number) {
  writer.use({ layer: "timber", tint: mixTint([1.2, 1.08, 0.92], dice.between(0.72, 0.95)) });
  writer.quad([x + wide, 0.012, z + 0.03], [x, 0.012, z + 0.03], [x, 0.012, z + deep], [x + wide, 0.012, z + deep], { uvs: [[x + wide, z], [x, z], [x, z + deep], [x + wide, z + deep]] });
}

function drawShingles(writer: MeshWriter, material: WorldMaterial, plane: Plane, dice: Dice) {
  const { length: slope, findEdges } = plane;
  const gaps = listGaps(plane, createDice(Math.round(dice.roll() * 1e6)));
  const [rowStep, tileWide] = writer.isLight ? [0.44, 0.52] : [0.31, 0.29];
  const rows = Math.ceil(slope / rowStep);
  const seed = dice.roll() * 9;
  const readMoss = (x: number, z: number) => Math.max(0, Math.sin(x * 1.15 + seed) + Math.sin(z * 1.4 + x * 0.55 + seed * 3) + Math.sin(x * 2.7 - z * 2.2 + seed * 5) * 0.6 - 0.7 + Math.max(0, 1 - z) * 1.1 - z * 0.12) * 0.34;
  for (let row = 0; row < rows; row += 1) {
    const z = row * rowStep - 0.06;
    const [lower, upper] = [findEdges(z), findEdges(z + Math.min(rowStep * 1.35, slope - z))];
    const right = Math.max(lower[1], upper[1]);
    let x = Math.min(lower[0], upper[0]) - dice.between(0, 0.1);
    while (x < right - 0.05) {
      const wide = Math.min(right - x, tileWide * dice.between(0.7, 1.3));
      const fault = dice.roll() / wide;
      const gap = row && row < rows - 1 ? gaps.find((spot) => ((x + wide / 2 - spot.x) / spot.wide) ** 2 + ((z + rowStep / 2 - spot.z) / spot.deep) ** 2 < 1) : undefined;
      if (gap && !gap.isPatched) { drawBareLath(writer, dice, x, wide, z, rowStep); x += wide; continue; }
      const slip = fault < (row ? SLID_TILES : SLID_EAVES) ? dice.between(0.05, 0.12) * (row || dice.roll() < 0.5 ? 1 : -1) : 0;
      const [drop, skew] = [dice.between(-0.03, 0.05) + slip, slip * dice.between(-0.7, 0.7)];
      const length = Math.min(rowStep * 1.35, slope - z);
      const lift = (row ? 0.045 : 0.085) + dice.between(0, 0.022) + Math.abs(slip) * 0.2;
      const tone = gap ? dice.between(1.5, 1.85) : dice.between(0.72, 1.28);
      const base = isWooden(material) ? ([0.72, 0.68, 0.64] as const) : ([0.52, 0.55, 0.6] as const);
      writer.use({ layer: isWooden(material) ? "timber" : "hewn", tint: [base[0] * tone * dice.between(0.96, 1.06), base[1] * tone, base[2] * tone * dice.between(0.92, 1.05)] });
      const [x0, x1, z0, z1] = [x + 0.004, x + wide - 0.004, z - drop, z + length];
      const [c0, d0, a1, b1] = [lower, upper].flatMap(([left, end]) => [x0, x1].map((edge) => Math.min(end + 0.1, Math.max(left - 0.1, edge))));
      const [low, high] = [ROOF_LIFT + lift, ROOF_LIFT - 0.02];
      const [u, v] = [dice.between(0, 8), dice.between(0, 8)];
      const uvs: [number, number][] = [[u, v], [u, v + wide], [u + length, v + wide], [u + length, v]];
      /// Мох рахуємо окремо в кожному розі: так пляма переходить на сусідню ґонтину, а не спиняється на її краю.
      const share = gap ? 0 : dice.between(0.8, 1.15);
      const [zr, zl, thick] = [z0 + skew, z0 - skew, row ? 0.045 : 0.075];
      writer.quad([d0, low, zr], [c0, low, zl], [a1, high, z1], [b1, high, z1], { uvs, moss: ([[d0, 0.3], [c0, 0.3], [a1, 1.7], [b1, 1.7]] as const).map(([at, wet]) => ROOF_MOSS + readMoss(at, z + rowStep / 2) * share * wet) });
      writer.quad([c0, low - thick, zl], [c0, low, zl], [d0, low, zr], [d0, low - thick, zr], { uvs });
      x += wide;
    }
  }
}

const COURSE = 0.42;
/// Свіжі латки, вивітрена солома й темні мокрі смуги.
const STRAW: readonly Tint[] = [[1.16, 0.98, 0.7], [0.96, 0.85, 0.67], [0.72, 0.68, 0.61]];
/// Від'ємний мох соломи — її розпатланість: 0 біля кореня, 1 на кінчику, де матеріал лишає самі довгі соломини.
const FRAYED = [-1, 0, 0, -1] as const;
const EAVE_NORMAL = [0, 0.6, -0.8] as const;
/// Пасма посеред схилу ловлять те саме світло, що й солома довкола: інакше під рядом видно рівну темну лінію.
const LYING_NORMAL = [0, 0.97, -0.24] as const;
type Lip = { x: number; z: number; lift: number; drop: number; out: number; tint: Tint };

/// Пасма звисають через край ряду й ховають рівний зріз під собою.
function hangStraw(writer: MeshWriter, [left, right]: readonly [Lip, Lip], { shift, isEave }: { shift: number; isEave: boolean }) {
  writer.use({ layer: "thatch", tint: left.tint });
  const [root, normal] = isEave ? [0.62, EAVE_NORMAL] : [0.96, LYING_NORMAL];
  writer.quad([left.x, left.lift - left.drop, left.z - left.out], [left.x, left.lift, left.z], [right.x, right.lift, right.z], [right.x, right.lift - right.drop, right.z - right.out], {
    normals: [normal, normal, normal, normal], uvs: [[left.x + shift, 0], [left.x + shift, left.drop + left.out], [right.x + shift, right.drop + right.out], [right.x + shift, 0]], tints: [left.tint, mixTint(left.tint, root), mixTint(right.tint, root), right.tint], moss: FRAYED,
  });
}

const greenStraw = ([red, green, blue]: Tint, moss: number): Tint => {
  const share = Math.min(1, moss * 1.6);
  return [red * (1 - share * 0.45), green * (1 - share * 0.2), blue * (1 - share * 0.4)];
};

/// Солома лежить уступами: кожен ряд накриває попередній товстим рваним краєм.
function drawThatch(writer: MeshWriter, { length: slope, findEdges, notches }: Plane, dice: Dice) {
  const width = findEdges(slope * (notches.length ? 1 : 0))[1] * 2;
  const rows = Math.max(3, Math.round(slope / COURSE));
  const strips = Math.max(4, Math.round(width / (writer.isLight ? 0.62 : 0.36)));
  const seed = dice.roll() * 9;
  const readMoss = (x: number, row: number) => Math.max(0, Math.sin(x * 0.9 + seed) + Math.sin(row * 1.1 + x * 0.4 + seed * 3) - 0.7 + (row < 2 ? 0.4 : 0)) * 0.3;
  /// Рядів рівно стільки, а крок і товщина в кожного свої: однакові хвилі видають машину.
  const starts = Array.from({ length: rows + 1 }, (_, row) => ((row + (row && row < rows ? dice.between(-0.24, 0.24) : 0)) * slope) / rows);
  for (let row = 0; row <= rows; row += 1) {
    const isRidge = row === rows;
    const from = isRidge ? slope - 0.62 : starts[row] - 0.08;
    const to = isRidge ? slope + 0.03 : Math.min(slope, starts[row + 1] + 0.1);
    const ragged = row ? 0.04 : 0.045;
    const [thick, shift] = [isRidge ? 0.3 : row ? 0.25 * dice.between(0.84, 1.2) : 0.31, dice.between(0, 1.8)];
    const ends = Array.from({ length: strips + 1 }, (_, at) => ({ lift: thick + dice.between(-0.022, 0.022), drop: isRidge ? dice.between(-0.02, 0.02) + Math.abs((at % 4) - 2) * 0.045 : dice.between(-ragged, ragged) + Math.sin(at * 0.3 + row * 2.1 + seed) * 0.05 + Math.sin(at * 0.83 + row * 4.7) * 0.03, out: row ? dice.between(0.02, 0.06) : 0.12 }));
    const [low, high] = [findEdges(from), findEdges(to)];
    const place = ([left, right]: readonly [number, number], at: number) => left + ((right - left) * at) / strips;
    for (let strip = 0; strip < strips; strip += 1) {
      const [left, right] = [ends[strip], ends[strip + 1]];
      const [x0, x1, a1, b1] = [place(low, strip), place(low, strip + 1), place(high, strip), place(high, strip + 1)];
      const [z0, z1] = [from - left.drop, from - right.drop];
      const patch = Math.sin(x0 * 0.55 + seed) + Math.sin(row * 0.8 + x0 * 0.23 + seed * 2) + dice.between(-0.7, 0.7);
      const straw = STRAW[isRidge || patch > 0.95 ? 0 : patch > -0.75 ? 1 : 2];
      const tint = mixTint(straw, dice.between(0.9, 1.1) * (isRidge ? 1.04 : 1));
      writer.use({ layer: "thatch", tint });
      const [lip, tucked] = [mixTint(tint, 1.08), mixTint(tint, isRidge ? 0.95 : 0.46)];
      const uvs = [[x1 + shift, z1], [x0 + shift, z0], [a1 + shift, to], [b1 + shift, to]] as [number, number][];
      const rise = isRidge ? 0.27 : 0.14;
      writer.quad([x1, right.lift, z1], [x0, left.lift, z0], [a1, rise, to], [b1, rise, to], { uvs, tints: [lip, lip, tucked, tucked], moss: isRidge ? undefined : [readMoss(x1, row), readMoss(x0, row), readMoss(x0, row + 1), readMoss(x1, row + 1)].map((moss) => ROOF_MOSS + moss) });
      writer.use({ layer: "thatch", tint: mixTint(tint, 0.42) });
      const under = row ? thick - 0.13 : -0.06;
      writer.quad([x0, under, z0 + 0.06], [x0, left.lift, z0], [x1, right.lift, z1], [x1, under, z1 + 0.06], { uvs: [[x0, 0], [x0, 0.16], [x1, 0.16], [x1, 0]] });
      const layers = row ? (writer.isLight ? [] : [0]) : writer.isLight ? [0, 0.17] : [0, 0.11, 0.22];
      layers.forEach((sunk, layer) => {
        const hang = (end: typeof left, x: number, z: number): Lip => ({ x, z: z + layer * 0.02, lift: end.lift - sunk + 0.004, drop: isRidge ? 0.2 : row ? 0.05 + end.out : 0.19, out: end.out, tint: greenStraw(mixTint(tint, 1.1 - layer * 0.16), isRidge ? 0 : readMoss(x, row)) });
        hangStraw(writer, [hang(left, x0, z0), hang(right, x1, z1)], { shift: shift + layer * 0.37, isEave: !row });
      });
    }
  }
  if (findEdges(slope)[1] < width / 2) return;
  for (const side of [-1, 1].filter((edge) => !notches.some(({ end }) => end === edge))) {
    writer.use({ layer: "thatch", tint: STRAW[1] });
    writer.tube([[side * (width / 2 - 0.02), 0.1, -0.16], [side * (width / 2 + 0.03), 0.13, slope * 0.35], [side * (width / 2 - 0.01), 0.12, slope * 0.7], [side * width / 2, 0.14, slope]], [0.19, 0.2, 0.17, 0.19], 7);
  }
}
