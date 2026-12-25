import { Matrix4 } from "three";
import type { RoofNode, WorldMaterial } from "@/rules/world3d/nodes";
import { buildRoofSlopes, listSlopeCorners, type RoofSlope } from "@/rules/world3d/roof-shape";
import { rotateFlat, toRadians } from "@/rules/world3d/units";
import { M, isWooden, varyTint } from "./build-structures";
import { drawVault, isSeatedOnWalls } from "./draw-vault";
import { createDice, hashText, mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";
import type { WallNeighbours } from "./wall-site";

const ROOF_LIFT = 0.02;
/// Схил у метрах: length — від звису до хребта вздовж площини, findEdges — лівий і правий край на цій відстані, notches — зрізані кути звису (end — бік схилу, wide — уздовж звису, deep — углиб схилу).
type Notch = { end: number; wide: number; deep: number };
type Plane = { length: number; findEdges: (z: number) => readonly [left: number, right: number]; notches: readonly Notch[] };

/// isOnWalls — склепіння лежить на мурі; seams — торці двосхилого, що ховаються під сусіднім дахом; corners — кути його звису, нижчі за сусідній дах, reach у міліметрах.
type RoofCorner = { end: number; side: number; reach: number };
export type RoofSite = { isOnWalls: boolean; seams: readonly number[]; corners: readonly RoofCorner[] };
export const findRoofSite = (node: RoofNode, { covers, walls }: WallNeighbours): RoofSite => ({
  isOnWalls: node.shape === "vault" && isSeatedOnWalls(node, walls),
  seams: node.shape === "gable" ? findSeams(node, listGables(node, covers)) : [],
  corners: node.shape === "gable" ? findLowCorners(node, listGables(node, covers)) : [],
});
const listGables = (node: RoofNode, covers: WallNeighbours["covers"]) => covers.filter((cover): cover is RoofNode => cover.kind === "roof" && cover.shape === "gable" && cover.id !== node.id);

export function drawRoof(writer: MeshWriter, node: RoofNode, { isOnWalls, seams, corners }: RoofSite = { isOnWalls: false, seams: [], corners: [] }) {
  if (node.shape === "vault") return drawVault(writer, node, isOnWalls);
  const dice = createDice(hashText(node.id));
  const slopes = buildRoofSlopes(node);
  for (const slope of slopes) drawSlope(writer, node.material, slope, dice, corners);
  if (node.shape === "shed") return;
  const top = slopes.reduce((best, slope) => (slope.halfRidge > best.halfRidge ? slope : best));
  if (top.halfRidge > 0) writer.at(0, top.rise * M, 0, () => drawRidge(writer, node.material, top.halfRidge * M), toRadians(top.yaw));
  if (node.shape === "hip") drawHips(writer, node.material, slopes);
  else drawGableBeams(writer, node, seams);
}

function drawSlope(writer: MeshWriter, material: WorldMaterial, { eave, yaw, run, rise, halfEave, halfRidge }: RoofSlope, dice: Dice, corners: readonly RoofCorner[]) {
  const length = Math.hypot(rise, run) * M;
  const turn = yaw === 180 ? -1 : 1;
  const notches = corners.filter(({ side }) => side === -turn).map(({ end, reach }): Notch => ({ end: end * turn, wide: reach * M, deep: (reach / run) * length }));
  const findNotch = (edge: number, z: number) => notches.reduce((most, { end, wide, deep }) => (end === edge ? Math.max(most, wide * (1 - z / deep)) : most), 0);
  const findHalf = (z: number) => Math.max(0, halfEave + ((halfRidge - halfEave) * z) / length) * M;
  const plane: Plane = { length, notches, findEdges: (z) => [findNotch(-1, z) - findHalf(z), findHalf(z) - findNotch(1, z)] };
  writer.at(eave[0] * M, eave[1] * M, eave[2] * M, () => writer.within(new Matrix4().makeRotationX(-Math.atan2(rise, run)), () => {
    drawRoofBody(writer, plane, dice);
    if (material === "thatch") drawThatch(writer, plane, dice);
    else drawShingles(writer, material, plane, dice);
  }), toRadians(yaw));
}

function drawRidge(writer: MeshWriter, material: WorldMaterial, half: number) {
  if (material === "thatch") {
    writer.use({ layer: "thatch", tint: mixTint(STRAW[0], 1.1) });
    writer.tube([[-half - 0.05, 0.2, 0], [half + 0.05, 0.2, 0]], [0.2], 8);
    return;
  }
  writer.use({ layer: "darkwood" });
  for (const side of [-1, 1]) writer.at(0, 0.03, 0, () => writer.box([0, 0, side * 0.12], [half * 2 + 0.05, 0.05, 0.28], 0.01), 0, side * 0.62);
}

function drawHips(writer: MeshWriter, material: WorldMaterial, slopes: readonly RoofSlope[]) {
  for (const slope of slopes) {
    const [low, , , high] = listSlopeCorners(slope);
    const lift = material === "thatch" ? 0.2 : 0.05;
    const [from, to] = [low, high].map(([x, y, z]) => [x * M, y * M + lift, z * M] as const);
    if (material === "thatch") writer.use({ layer: "thatch", tint: STRAW[1] }).tube([from, to], [0.2], 8);
    else writer.use({ layer: "darkwood" }).beam(from, to, 0.2, 0.07);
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

function drawGableBeams(writer: MeshWriter, node: RoofNode, seams: readonly number[]) {
  const [width, rise, depth] = node.size.map((size) => size * M);
  writer.use({ layer: "darkwood" });
  for (const end of [-1, 1].filter((side) => !seams.includes(side))) for (const side of [-1, 1]) writer.beam([end * (width / 2 + 0.03), -0.1, side * (depth / 2 + 0.03)], [end * (width / 2 + 0.03), rise - 0.06, 0], 0.07, 0.3);
}

function drawRoofBody(writer: MeshWriter, { length, findEdges, notches }: Plane, dice: Dice) {
  const deepest = Math.max(0, ...notches.map(({ deep }) => deep));
  const [half, top] = [findEdges(deepest)[1], findEdges(length)[1]];
  const [width, cut] = [half * 2, half - top];
  writer.use({ layer: "darkwood" });
  if (cut > 0 || deepest) for (const [from, to] of deepest ? [[0, deepest], [deepest, length]] : [[0, length]]) drawPlanks(writer, findEdges, from, to);
  else writer.box([0, -0.09, length / 2], [width, 0.05, length], 0);
  const rafters = Math.max(2, Math.round(width / 1.1));
  for (let index = 0; index <= rafters; index += 1) {
    writer.use({ layer: "darkwood", tint: varyTint(dice) });
    const x = -half + 0.1 + ((width - 0.2) * index) / rafters;
    const reach = cut > 0 ? Math.min(length, (length * (half - Math.abs(x))) / cut) : length;
    const from = Math.max(0, ...notches.map(({ end, wide, deep }) => deep * (1 - (half - end * x) / wide)));
    writer.box([x, -0.2, (from + reach) / 2], [0.12, 0.18, reach - from], 0.015);
  }
}

function drawPlanks(writer: MeshWriter, findEdges: Plane["findEdges"], from: number, to: number) {
  const [[lowLeft, lowRight], [topLeft, topRight]] = [findEdges(from), findEdges(to)];
  writer.quad([lowLeft, -0.115, from], [lowRight, -0.115, from], [topRight, -0.115, to], [topLeft, -0.115, to]);
  writer.quad([lowRight, -0.065, from], [lowLeft, -0.065, from], [topLeft, -0.065, to], [topRight, -0.065, to]);
}

/// Вище одиниці — мох покрівлі: шейдер тримає його у швах і під рядами, а не хмарою.
const ROOF_MOSS = 1;

function drawShingles(writer: MeshWriter, material: WorldMaterial, { length: slope, findEdges }: Plane, dice: Dice) {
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
      const drop = dice.between(-0.03, 0.05);
      const length = Math.min(rowStep * 1.35, slope - z);
      const lift = 0.045 + dice.between(0, 0.022);
      const tone = dice.between(0.72, 1.28);
      const base = isWooden(material) ? ([0.72, 0.68, 0.64] as const) : ([0.52, 0.55, 0.6] as const);
      writer.use({ layer: isWooden(material) ? "timber" : "hewn", tint: [base[0] * tone * dice.between(0.96, 1.06), base[1] * tone, base[2] * tone * dice.between(0.92, 1.05)] });
      const [x0, x1, z0, z1] = [x + 0.004, x + wide - 0.004, z - drop, z + length];
      const [c0, d0, a1, b1] = [lower, upper].flatMap(([left, end]) => [x0, x1].map((edge) => Math.min(end + 0.1, Math.max(left - 0.1, edge))));
      const [low, high] = [ROOF_LIFT + lift, ROOF_LIFT - 0.02];
      const [u, v] = [dice.between(0, 8), dice.between(0, 8)];
      const uvs: [number, number][] = [[u, v], [u, v + wide], [u + length, v + wide], [u + length, v]];
      const held = readMoss(x + wide / 2, z + rowStep / 2) * dice.between(0.35, 1.4);
      writer.quad([d0, low, z0], [c0, low, z0], [a1, high, z1], [b1, high, z1], { uvs, moss: [held * 0.1, held * 0.3, held * 1.7, held * 1.4].map((moss) => ROOF_MOSS + moss) });
      writer.quad([c0, low - 0.045, z0], [c0, low, z0], [d0, low, z0], [d0, low - 0.045, z0], { uvs });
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
  for (let row = 0; row <= rows; row += 1) {
    const isRidge = row === rows;
    const from = isRidge ? slope - 0.62 : (slope * row) / rows - 0.08;
    const to = isRidge ? slope + 0.03 : Math.min(slope, (slope * (row + 1)) / rows + 0.1);
    const ragged = row ? 0.04 : 0.045;
    const [thick, shift] = [isRidge ? 0.36 : row ? 0.25 : 0.31, dice.between(0, 1.8)];
    const ends = Array.from({ length: strips + 1 }, (_, at) => ({ lift: thick + dice.between(-0.022, 0.022), drop: isRidge ? dice.between(-0.02, 0.02) + Math.abs((at % 4) - 2) * 0.012 : dice.between(-ragged, ragged) + Math.sin(at * 0.3 + row * 2.1 + seed) * 0.035 + Math.sin(at * 0.8 + row * 4.7) * 0.02, out: row ? dice.between(0.02, 0.06) : 0.12 }));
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
      const rise = isRidge ? 0.3 : 0.14;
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
