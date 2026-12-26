import type { WallNode } from "@/rules/world3d/nodes";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { findCross, pickTint, subtract, type Triple } from "./draw-vault";
import type { MeshWriter } from "./mesh-writer";
import { readLedge } from "./rock-beds";

const M = 0.001;
/// Тонша стіна зі скелі — це мур із прорізом: на брилу в неї не стане товщі.
const LEAST_DEPTH_MM = 800;
const LEAST_CROWN_MM = 500;
const DEEPEST_CARVE = 0.42;
const [TOP_DROP, SADDLE] = [0.45, 0.35];
/// Перемичка тонша за опори, а краї опор звужуються до схилу: згори це дві брили, що зрослися, а не плита.
const [CROWN_SLIM, END_SLIM] = [0.45, 0.42];
/// Боки не прямовисні: опори звужуються догори й мають виступи та западини завширшки з людину.
const [LEAN, SWELL] = [0.22, 0.42];
/// Ребро проходу гостріше за зовнішнє.
const PASSAGE_ROUND = 0.55;
const [LID_BAND, LID_STEP] = [0.4, 0.35];
/// На висоті, меншій за цю, камінь розширюється до підошви: під вивітреною опорою світилася б щілина.
const FOOT = 1.3;
/// Крок по висоті та проміжні точки поперечника: [уздовж скелі, крізь товщу].
const DETAIL = { high: { step: 0.17, across: 10, through: 3 }, light: { step: 0.34, across: 5, through: 1 } } as const;

type Flat = readonly [number, number];
type Rib = { inner: Flat; outer: Flat };
type Arch = { left: number; right: number; top: number; center: number; half: number; spring: number; rise: number; depth: number };

/// Природна арка: скельна стіна з одним прорізом від самої землі.
export const isRockArch = ({ material, trim, top, gable, size, openings }: WallNode) =>
  material === "rock" && (trim ?? "none") === "none" && (top ?? "flat") === "flat" && !gable && size[2] >= LEAST_DEPTH_MM &&
  openings.length === 1 && openings[0].kind === "arch" && openings[0].sill === 0 && size[1] - openings[0].height >= LEAST_CROWN_MM;

/// Тіло для правил — прямокутник із прорізом. Камінь лише відступає від його граней усередину: прохід не вужчий, а невидимої стіни не видно.
export function drawRockArch(writer: MeshWriter, node: WallNode) {
  const arch = readArch(node);
  const { step, across, through } = DETAIL[writer.isLight ? "light" : "high"];
  const ribs = listRibs(arch, step, (x) => (findNoise(node.at[0] + x / M, node.at[2], 1300) * 0.5 + 0.5) * TOP_DROP + ease(1 - Math.abs(x - arch.center) / (arch.half * 1.7)) * SADDLE);
  const round = Math.min(0.4, arch.depth * 0.28, ...ribs.map(({ inner, outer }) => Math.hypot(outer[0] - inner[0], outer[1] - inner[1]) / 3));
  const findStrata = readStrata(node, arch.depth);
  const findCarve = (spot: Triple) => findStrata(spot) * findWear(arch, spot);
  const findShare = (x: number, y: number, z: number) => findSlimness(arch, x) * (1 - LEAN * ease(y / arch.top)) * (1 - SWELL * ease(findNoise(node.at[0] + x / M, node.at[2] + Math.sign(z) * 9000, 1700) + 0.5) * findRoughness(arch, x));
  const rings = ribs.map((rib) => {
    const spare = Math.min(1, Math.hypot(rib.outer[0] - rib.inner[0], rib.outer[1] - rib.inner[1]) / 1.6);
    return listSection(rib, arch.depth, round, across, through).map(({ spot, out }) => {
      const carve = findCarve(spot) * spare;
      const [x, y, z] = spot.map((value, axis) => value - out[axis] * carve);
      return [x, y, z * findShare(x, y, z)] satisfies Triple;
    });
  });
  writer.use({ layer: "rock" });
  drawSkin(writer, rings, (x, y) => pickTint(findLevel(node, x, y)));
  layLids(writer, arch, findCarve, findShare, round);
}

const ease = (value: number) => { const share = Math.min(1, Math.max(0, value)); return share * share * (3 - 2 * share); };

/// Край проходу до висоти руки обтертий: правила знають його прямим, і смолоскип на ньому має торкатися каменю.
const findWear = ({ center, half }: Arch, [x, y]: Triple) => 0.3 + 0.7 * Math.max(ease((Math.abs(x - center) - half - 0.3) / 1.2), ease((y - 2.2) / 1.2));
const findRoughness = ({ center, half }: Arch, x: number) => (Math.abs(x - center) > half ? ease((Math.abs(x - center) - half) / 1.2) : 0.4);

function findSlimness({ left, right, center, half }: Arch, x: number) {
  const side = x < center ? center - half - left : right - center - half;
  const away = Math.abs(x - center) - half;
  return away < 0 ? 1 - CROWN_SLIM * ease(-away / half) : 1 - END_SLIM * ease((away / side) * 2 - 1);
}

function readArch({ size, openings: [opening] }: WallNode): Arch {
  const [length, top, depth] = size.map((value) => value * M);
  const half = (opening.width * M) / 2;
  const spring = opening.height * M;
  return { left: -length / 2, right: length / 2, top, center: opening.at * M, half, spring, rise: Math.min(half * 0.42, (top - spring) * 0.4), depth };
}

/// Ребра йдуть від підніжжя правої опори через верх до підніжжя лівої; внутрішня дуга охоплює весь прямокутник прорізу.
function listRibs({ left, right, top, center, half, spring, rise }: Arch, step: number, findDrop: (x: number) => number): Rib[] {
  const steps = Math.ceil(spring / step);
  const count = Math.ceil((half * 2 + rise * 2) / step);
  return findRoofLine(left, right, top, steps * 2 + count).map(([x, y], index, { length }): Rib => {
    const climb = Math.min(index, length - 1 - index) / steps;
    const turn = Math.min(1, Math.max(0, (index - steps) / count)) * Math.PI;
    return { inner: [center + Math.cos(turn) * half, climb < 1 ? spring * climb : spring + Math.sin(turn) * rise], outer: [x, y - findDrop(x) * ease((y - spring) / (top - spring))] };
  });
}

const [ROOF_SAMPLES, SQUARENESS] = [400, 3];
/// Обрис брили — горб від підошви до підошви, поділений на рівні за довжиною відрізки.
function findRoofLine(left: number, right: number, top: number, count: number): Flat[] {
  const [middle, wide] = [(left + right) / 2, (right - left) / 2];
  const samples = Array.from({ length: ROOF_SAMPLES + 1 }, (_, index): Flat => {
    const turn = (index / ROOF_SAMPLES) * Math.PI;
    const [cos, sin] = [Math.cos(turn), Math.sin(turn)];
    const reach = ((Math.abs(cos) / wide) ** SQUARENESS + (sin / top) ** SQUARENESS) ** (-1 / SQUARENESS);
    return [middle + cos * reach, sin * reach];
  });
  const lengths = samples.reduce<number[]>((sums, spot, index) => [...sums, index ? sums[index - 1] + Math.hypot(spot[0] - samples[index - 1][0], spot[1] - samples[index - 1][1]) : 0], []);
  return Array.from({ length: count + 1 }, (_, index) => samples[Math.max(0, lengths.findIndex((length) => length >= (lengths[ROOF_SAMPLES] * index) / count - 1e-6))]);
}

/// Поперечник опори: прямокутник із заокругленими ребрами. out — куди від каменю.
function listSection({ inner, outer }: Rib, depth: number, round: number, across: number, through: number) {
  const wide = Math.hypot(outer[0] - inner[0], outer[1] - inner[1]);
  const way = [(outer[0] - inner[0]) / wide, (outer[1] - inner[1]) / wide];
  const edgeRound = round * PASSAGE_ROUND;
  const corners = [[wide - round, depth / 2 - round, 0, round], [edgeRound, depth / 2 - edgeRound, 1, edgeRound], [edgeRound, edgeRound - depth / 2, 2, edgeRound], [wide - round, round - depth / 2, 3, round]] as const;
  const edge = corners.flatMap(([away, z, quarter, bow], index) => {
    const bend = [0, 1, 2].map((part) => ((quarter + part / 2) * Math.PI) / 2).map((turn) => ({ away: away + Math.cos(turn) * bow, z: z + Math.sin(turn) * bow, turn }));
    const [last, [nextAway, nextZ, , nextBow]] = [bend[2], corners[(index + 1) % 4]];
    const between = index % 2 ? through : across;
    const next = { away: nextAway + Math.cos(last.turn) * nextBow, z: nextZ + Math.sin(last.turn) * nextBow };
    return [...bend, ...Array.from({ length: between }, (_, part) => {
      const share = (part + 1) / (between + 1);
      return { away: last.away + (next.away - last.away) * share, z: last.z + (next.z - last.z) * share, turn: last.turn };
    })];
  });
  return edge.reverse().map(({ away, z, turn }) => ({
    spot: [inner[0] + way[0] * away, inner[1] + way[1] * away, z] as Triple,
    out: [way[0] * Math.cos(turn), way[1] * Math.cos(turn), Math.sin(turn)] as Triple,
  }));
}

const findLevel = (node: WallNode, x: number, y: number) => y + node.at[1] * M + findNoise(node.at[0] + x / M, node.at[2], 4300) * 0.7;

/// Мʼякі пласти вивітрені глибше за тверді: полички йдуть крізь обидві опори й перемичку на одному рівні.
function readStrata(node: WallNode, depth: number) {
  const strength = Math.min(1, depth / 1.4);
  const findSoftness = (layer: number) => Math.abs(Math.sin(layer * 12.9898 + node.at[0]) * 43758.5453) % 1;
  return ([x, y, z]: Triple) => {
    const { bed, above, thick } = readLedge(findLevel(node, x, y));
    const ledge = Math.min(1, Math.max(0, (above / thick - 0.6) / 0.4));
    const soft = findSoftness(bed) * (1 - ledge) + findSoftness(bed + 1) * ledge;
    /// Дрібні щербини тримають поверхню, а великі западини ламають рівну грань опори.
    const chips = findNoise(node.at[0] + x * 1000 + y * 1300, node.at[2] + z * 1000 - y * 800, 520);
    const hollows = findNoise(node.at[0] - z * 1000, x * 1000 + y * 400, 1500);
    return Math.min(DEEPEST_CARVE, Math.max(0, 0.05 + soft * 0.24 + chips * 0.07 + hollows * 0.17)) * strength * (0.25 + 0.75 * Math.min(1, y / FOOT));
  };
}

function drawSkin(writer: MeshWriter, rings: readonly Triple[][], findTint: (x: number, y: number) => ReturnType<typeof pickTint>) {
  const girth = rings[0].length;
  const around = (side: number) => (side + girth) % girth;
  const normals = rings.map((ring, row) => ring.map((_, side) =>
    findCross(subtract(ring[around(side + 1)], ring[around(side - 1)]), subtract(rings[Math.min(rings.length - 1, row + 1)][side], rings[Math.max(0, row - 1)][side]))));
  const runs = rings.map(() => new Array<number>(girth).fill(0));
  for (let row = 1; row < rings.length; row += 1) for (let side = 0; side < girth; side += 1) runs[row][side] = runs[row - 1][side] + Math.hypot(...subtract(rings[row][side], rings[row - 1][side]));
  for (let row = 0; row + 1 < rings.length; row += 1) for (let side = 0; side < girth; side += 1) {
    const corners = [[row, side], [row, around(side + 1)], [row + 1, around(side + 1)], [row + 1, side]] as const;
    const read = <T>(find: (row: number, side: number) => T) => corners.map(([line, at]) => find(line, at)) as [T, T, T, T];
    const isFace = read((line, at) => Math.abs(normals[line][at][2])).reduce((sum, value) => sum + value) > 2.6;
    writer.quad(...read((line, at) => rings[line][at]), {
      normals: read((line, at) => normals[line][at]),
      uvs: read((line, at): [number, number] => (isFace ? [rings[line][at][0], rings[line][at][1]] : [rings[line][at][2], runs[line][at]])),
      tints: read((line, at) => findTint(rings[line][at][0], rings[line][at][1])),
    });
  }
}

/// Кришка зрізу своя на кожну смугу висоти й повторює обрис каменю. Темна, як зріз сусідньої скелі: світла плита посеред печери читалася б бетоном.
function layLids(writer: MeshWriter, arch: Arch, findCarve: (spot: Triple) => number, findShare: (x: number, y: number, z: number) => number, round: number) {
  if (!writer.hasLids) return;
  const { right, top, center, half, spring, rise, depth } = arch;
  writer.use({ layer: "rock", glow: 0.5 });
  const count = Math.ceil(top / LID_BAND);
  for (let band = 0; band < count; band += 1) {
    const [bottom, ceiling] = [(top * band) / count, (top * (band + 1)) / count];
    const middle = (bottom + ceiling) / 2;
    const reach = right * (1 - (middle / top) ** SQUARENESS) ** (1 / SQUARENESS);
    const above = (middle - spring) / rise;
    const gap = above <= 0 ? half : above < 1 ? half * Math.sqrt(1 - above ** 2) : 0;
    for (const [from, to] of gap ? [[-reach, center - gap], [center + gap, reach]] : [[-reach, reach]]) {
      const [start, end] = [from + findCarve([from, middle, 0]), to - findCarve([to, middle, 0])];
      if (end - start < round) continue;
      const steps = Math.ceil((end - start) / LID_STEP);
      const slices = Array.from({ length: steps + 1 }, (_, index) => {
        const x = start + ((end - start) * index) / steps;
        const corner = Math.max(0, round - (Math.min(index, steps - index) * (end - start)) / steps);
        const deep = depth / 2 - round + Math.sqrt(round ** 2 - corner ** 2);
        return [1, -1].map((side): Triple => [x, bottom, side * (deep - findCarve([x, middle, (side * depth) / 2])) * findShare(x, middle, side)]);
      });
      const sway = Array.from({ length: 4 }, () => bottom - ceiling);
      for (let index = 0; index < steps; index += 1) writer.quad(slices[index][0], slices[index + 1][0], slices[index + 1][1], slices[index][1], { sway });
    }
  }
}
