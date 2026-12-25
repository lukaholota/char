import type { BufferGeometry } from "three";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { buildCorners, type Corner, type Ground } from "./build-terrain";
import { createDice, MeshWriter, type Tint } from "./mesh-writer";
import { findLayerIndex } from "./surface-layers";
import { findRamp, isByYard, sinkLand, type Yard } from "./yards";

/// Перше кільце лежить під краєм карти: крок полотна там дрібніший, і між ними світилася б щілина.
const RINGS = [-0.5, 0, 3, 7, 13, 22, 36, 60, 100, 160, 240];
const RIM_STEP = 2;
/// Менший розрив з рельєфом ховає перше кільце.
const RIM_GAP = 0.02;
const RIDGE_FROM = 90;
/// Біля споруд за краєм карти кільця частіші: інакше долина під ними була б завширшки з пагорб.
const YARD_STEP = 8;
const YARD_REACH = 32;
/// Крона дерева не заходить у споруду.
const WOODS_CLEARANCE = 6;
/// Ближче картки дерев було б видно як картки.
const WOODS_FROM = RINGS.indexOf(22);
const DENSE_FROM = RINGS.indexOf(60);
const TREE_AREA = 42;
const WOODED: readonly number[] = (["grass", "meadow", "moss", "autumn", "earth", "mud", "snow"] as const).map(findLayerIndex);

/// left — початок силуету в аркуші трав: ялина й листяне дерево стоять там поруч.
type FarTree = { left: number; high: number; wide: number; deep: number; tint: Tint; slim?: number };
const FIR: FarTree = { left: 0.5, high: 11, wide: 5, deep: 0.7, tint: [0.75, 0.8, 0.8] };
const LEAFY: FarTree = { left: 0.75, high: 8.6, wide: 5.6, deep: 0.7, tint: [0.2, 0.28, 0.09] };
/// Одна картка дає три силуети: кулясту липу, стрункий граб і розлогий дуб із короткою ніжкою.
const LEAFY_SHAPES: readonly FarTree[] = [LEAFY, { ...LEAFY, high: 11.4, wide: 4.5 }, { ...LEAFY, high: 8, wide: 7.6, deep: 1.5, tint: [0.23, 0.27, 0.1] }];
/// Кущ — крона того самого дерева, стовбур якої сховано в землі.
const BUSH: FarTree = { left: 0.75, high: 4.4, wide: 4.8, deep: 2.1, tint: [0.15, 0.22, 0.08] };
/// Хвойний ліс не з одного дерева: сизі, темні й вигорілі ялини стоять упереміш.
const FIR_TINTS: readonly Tint[] = [FIR.tint, [0.5, 0.62, 0.56], [0.98, 0.94, 0.7]];
const AUTUMN_TINTS: readonly Tint[] = [[0.7, 0.24, 0.05], [0.8, 0.46, 0.08], LEAFY.tint];

/// Далина за краєм карти продовжує крайові висоти, тож річка й пагорби не обриваються в порожнечу.
export function buildOutskirts(ground: Ground): BufferGeometry | null {
  const rings = layRings(ground, ground.yards.length > 0);
  if (!rings) return null;
  const count = rings[0].length;
  const triangles: number[] = [];
  for (let ring = 1; ring < rings.length; ring += 1)
    for (let index = 0; index < count; index += 1) {
      const next = (index + 1) % count;
      const [a, b, c, d] = [(ring - 1) * count + index, (ring - 1) * count + next, ring * count + next, ring * count + index];
      triangles.push(a, b, c, a, c, d);
    }
  const corners = rings.flat();
  for (const gap of listRimGaps(ground, rings[RINGS.indexOf(0)])) {
    const start = corners.length;
    corners.push(...gap);
    for (let index = 2; index < gap.length; index += 1) triangles.push(start, start + index - 1, start + index);
  }
  return buildCorners(corners, triangles);
}

/// Ліс на обрії: дерева стоять парами одинарних карток навхрест, тож одне з двох завжди видно спереду. Схрещені картки одного дерева тінь у кутках креслила темною смугою вздовж стовбура.
export function buildFarWoods(ground: Ground): BufferGeometry | null {
  const rings = layRings(ground);
  if (!rings || !ground.map || !WOODED.includes(ground.map.beyond)) return null;
  const isAutumn = ground.map.beyond === findLayerIndex("autumn");
  const [writer, dice, count] = [new MeshWriter(), createDice(4099), rings[0].length];
  for (let ring = WOODS_FROM; ring < rings.length - 1; ring += 1)
    for (let index = 0; index < count; index += 1) {
      if (ground.map.readTraits(rings[0][index].x, rings[0][index].z).damp > 0.2) continue;
      const next = (index + 1) % count;
      const quad = [rings[ring][index], rings[ring][next], rings[ring + 1][index], rings[ring + 1][next]] as const;
      for (let left = findArea(quad) / TREE_AREA + dice.roll() - 0.5; left > 0; left -= 1) {
        const [x, y, z] = findInside(quad, dice.roll(), dice.roll());
        if (isByYard(ground.yards, x, z, WOODS_CLEARANCE)) continue;
        const at = [x, sinkLand(ground.yards, { x, z, y, edge: y, far: RINGS[ring] }), z] as const;
        const crowd = findNoise(at[0] + 300, at[2] - 120, 46) + findNoise(at[0], at[2], 13) * 0.75;
        const [luck, edge] = [dice.roll(), ring < DENSE_FROM ? 0.5 : 0.28];
        const findTint = (own: Tint) => (isAutumn ? AUTUMN_TINTS[Math.floor(dice.roll() * AUTUMN_TINTS.length)] : own);
        if (crowd < edge && luck > 0.012) {
          if (luck < (crowd > edge - 0.3 ? 0.4 : 0.02)) putTree(writer, { ...BUSH, tint: findTint(BUSH.tint) }, at, dice.roll() * Math.PI, dice.between(0.4, 1), dice.between(0.75, 1.1));
          continue;
        }
        const isLeafy = findNoise(at[0] - 70, at[2] + 410, 38) + dice.between(-0.3, 0.3) > 0.12;
        const leafy = LEAFY_SHAPES[Math.floor(dice.roll() * LEAFY_SHAPES.length)];
        const tree = isLeafy ? { ...leafy, tint: findTint(leafy.tint) } : { ...FIR, tint: FIR_TINTS[Math.floor(dice.roll() * FIR_TINTS.length)], slim: dice.between(0.72, 1.15) };
        putTree(writer, tree, at, dice.roll() * Math.PI, (isLeafy ? dice.between(0.6, 1.15) : dice.between(0.4, 1.05)) + findNoise(at[0] + 60, at[2], 24) * 0.4, dice.between(0.7, 1.2));
      }
    }
  return writer.build();
}

type Quad = readonly [Corner, Corner, Corner, Corner];

function findArea([a, b, c]: Quad): number {
  return Math.abs((b.x - a.x) * (c.z - a.z) - (b.z - a.z) * (c.x - a.x)) * 1.15;
}

function findInside([a, b, c, d]: Quad, along: number, out: number): [number, number, number] {
  const mix = (key: "x" | "y" | "z") => (a[key] * (1 - along) + b[key] * along) * (1 - out) + (c[key] * (1 - along) + d[key] * along) * out;
  return [mix("x"), mix("y"), mix("z")];
}

function putTree(writer: MeshWriter, { left, high, wide, deep, tint, slim = 1 }: FarTree, [x, y, z]: readonly [number, number, number], turn: number, size: number, tone: number) {
  writer.use({ layer: "cover" });
  const away = wide * size * 0.55;
  for (const [angle, share, startX, startZ] of [[turn, 1, x, z], [turn + Math.PI / 2, 0.8, x + Math.cos(turn) * away, z - Math.sin(turn) * away]]) {
    const [sin, cos] = [Math.sin(angle) * wide * size * share * slim * 0.5, Math.cos(angle) * wide * size * share * slim * 0.5];
    const put = (side: number, up: number) => {
      const shade = tone * (0.55 + up * 0.5) * (1 + side * Math.cos(angle) * 0.22);
      writer.vertex([startX + cos * side, y - deep * size + up * high * size * share, startZ - sin * side], [0, 1, 0], left + 0.005 + (side + 1) * 0.12, 0.505 + up * 0.49, [tint[0] * shade, tint[1] * shade, tint[2] * shade], 0);
    };
    put(-1, 0); put(1, 0); put(1, 1); put(-1, 0); put(1, 1); put(-1, 1);
  }
}

function layRings(ground: Ground, hasYards = false): Corner[][] | null {
  if (!ground.edge) return null;
  const { minX, minZ, maxX, maxZ } = ground.edge;
  const [width, depth, centerX, centerZ] = [maxX - minX, maxZ - minZ, (minX + maxX) / 2, (minZ + maxZ) / 2];
  const rim: Spot[] = [];
  for (let x = 0; x < width; x += RIM_STEP) rim.push([minX + x, minZ]);
  for (let z = 0; z < depth; z += RIM_STEP) rim.push([maxX, minZ + z]);
  for (let x = width; x > 0; x -= RIM_STEP) rim.push([minX + x, maxZ]);
  for (let z = depth; z > 0; z -= RIM_STEP) rim.push([minX, minZ + z]);
  /// Річка тече далі долиною до обрію, а не впирається в пагорб.
  const valleys = rim.map(([x, z]) => 1 - (ground.map?.readTraits(x, z).damp ?? 0));
  const placeFar = ([x, z]: Spot, far: number): Spot => [x + (x - centerX) / (width / 2) * far, z + (z - centerZ) / (depth / 2) * far];
  const fars = hasYards ? addYardRings(ground.yards) : RINGS;
  const rings = fars.map((far) =>
    rim.map((spot, index): Corner => {
      const [x, z] = placeFar(spot, far);
      const edge = findEdgeHeight(ground, spot);
      if (far < 0) return { x, z, y: (ground.findHeight(x, z) ?? edge) - 0.08, normal: [0, 1, 0] };
      const findWild = (ring: number) => edge + findRise(...placeFar(spot, ring), ring) * valleys[index];
      /// Доданий ряд лежить на прямій між своїми сусідами: без споруди далина та сама.
      const next = RINGS.findIndex((ring) => ring >= far);
      const share = (far - RINGS[next - 1]) / (RINGS[next] - RINGS[next - 1]);
      const y = share === 1 ? findWild(far) : findWild(RINGS[next - 1]) * (1 - share) + findWild(RINGS[next]) * share;
      return { x, z, y: hasYards ? sinkLand(ground.yards, { x, z, far, y, edge }) : y, normal: [0, 1, 0] };
    }));
  rings.forEach((ring, at) => ring.forEach((corner, index) => { ring[index] = { ...corner, normal: findRingNormal(rings, at, index) }; }));
  return rings;
}

type Spot = readonly [number, number];

function addYardRings(yards: readonly Yard[]): number[] {
  const last = RINGS[RINGS.length - 1];
  const [from, to] = [Math.max(0, Math.min(...yards.map(({ near }) => near)) - YARD_REACH), Math.min(last, Math.max(...yards.map(({ away }) => away)) + YARD_REACH)];
  const added = Array.from({ length: Math.max(0, Math.ceil((to - from) / YARD_STEP)) }, (_, index) => from + index * YARD_STEP);
  return [...new Set([...RINGS, findRamp(yards), ...added])].sort((left, right) => left - right);
}

/// Урвище на краю карти між двома точками кільця йде повз нього: просвіт закриває стінка по вершинах рельєфу.
function listRimGaps(ground: Ground, rim: readonly Corner[]): Corner[][] {
  const [linesX, linesZ] = ([0, 2] as const).map((axis) => [...new Set(ground.terrains.flatMap(({ at, cell, columns, rows }) => Array.from({ length: (axis ? rows : columns) + 1 }, (_, line) => (at[axis] + line * cell) / 1000)))]);
  return rim.flatMap((from, index) => {
    const to = rim[(index + 1) % rim.length];
    const [alongX, alongZ] = [to.x - from.x, to.z - from.z];
    const spots = (alongX ? linesX.map((x) => ({ x, z: from.z, share: (x - from.x) / alongX })) : linesZ.map((z) => ({ x: from.x, z, share: (z - from.z) / alongZ })))
      .filter(({ share }) => share > 0.001 && share < 0.999)
      .sort((left, right) => left.share - right.share)
      .map((spot) => ({ ...spot, y: findEdgeHeight(ground, [spot.x, spot.z]) }));
    const isOff = spots.some(({ y, share }) => Math.abs(y - from.y * (1 - share) - to.y * share) > RIM_GAP);
    /// Світло на стінці таке саме, як на схилі поруч: своя прямовисна нормаль робила її яскравим клином.
    return isOff ? [[from, ...spots.map(({ x, y, z, share }): Corner => ({ x, y, z, normal: (share < 0.5 ? from : to).normal })), to]] : [];
  });
}

function findEdgeHeight({ edge, findHeight }: Ground, [x, z]: Spot): number {
  const { minX, minZ, maxX, maxZ } = edge!;
  return findHeight(Math.min(maxX - 0.01, Math.max(minX + 0.01, x)), Math.min(maxZ - 0.01, Math.max(minZ + 0.01, z))) ?? 0;
}

export type Rim = { x: number; z: number; far: number };
/// Найближча точка краю карти й відстань до неї; у межах карти far = 0.
export function findRim({ minX, minZ, maxX, maxZ }: NonNullable<Ground["edge"]>, x: number, z: number): Rim {
  const [halfX, halfZ, centerX, centerZ] = [(maxX - minX) / 2, (maxZ - minZ) / 2, (minX + maxX) / 2, (minZ + maxZ) / 2];
  const far = Math.max(0, Math.abs(x - centerX) - halfX, Math.abs(z - centerZ) - halfZ);
  return { x: centerX + (x - centerX) / (1 + far / halfX), z: centerZ + (z - centerZ) / (1 + far / halfZ), far };
}

export function findRimHeight(ground: Ground, x: number, z: number, rim: Rim): number | null {
  const { minX, minZ, maxX, maxZ } = ground.edge!;
  const [edgeX, edgeZ] = [Math.min(maxX - 0.01, Math.max(minX + 0.01, rim.x)), Math.min(maxZ - 0.01, Math.max(minZ + 0.01, rim.z))];
  const height = ground.findHeight(edgeX, edgeZ);
  if (height === null) return null;
  const y = height + findRise(x, z, rim.far) * (1 - ground.map!.readTraits(edgeX, edgeZ).damp);
  return sinkLand(ground.yards, { x, z, y, edge: height, far: rim.far });
}

/// Ближні пагорби пологі, а за ними встає вище друге пасмо: шари далини видно крізь серпанок.
function findRise(x: number, z: number, far: number): number {
  const share = Math.min(1, far / 60);
  const wave = Math.sin(x * 0.043 + 1.7) * Math.cos(z * 0.037 - 0.6) + Math.sin(x * 0.019 - z * 0.023) * 1.3 + Math.sin(x * 0.11 + z * 0.083) * 0.22;
  const ridge = Math.max(0, far - RIDGE_FROM) / (RINGS[RINGS.length - 1] - RIDGE_FROM);
  return share * (wave * 3.2 + share * 5) + ridge * (13 + findNoise(x, z, 62) * 15 + findNoise(x + 90, z, 21) * 4);
}

function findRingNormal(rings: readonly Corner[][], ring: number, index: number): readonly [number, number, number] {
  const count = rings[ring].length;
  const [left, right] = [rings[ring][(index + count - 1) % count], rings[ring][(index + 1) % count]];
  const [near, far] = [rings[Math.max(0, ring - 1)][index], rings[Math.min(rings.length - 1, ring + 1)][index]];
  const [along, out] = [[right.x - left.x, right.y - left.y, right.z - left.z], [far.x - near.x, far.y - near.y, far.z - near.z]];
  const normal = [along[1] * out[2] - along[2] * out[1], along[2] * out[0] - along[0] * out[2], along[0] * out[1] - along[1] * out[0]];
  const length = Math.hypot(...normal) * Math.sign(normal[1]) || 1;
  return [normal[0] / length, normal[1] / length, normal[2] / length];
}
