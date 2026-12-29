import type { BufferGeometry } from "three";
import { finishSteps, type Steps } from "@/rules/world3d/movement/steps";
import { findNoise } from "@/rules/world3d/templates/terrain";
import { buildCorners, type Corner, type Ground } from "./build-terrain";
import { findRim, placeFar, type Rim } from "./far-river";
import { FIELDS, isPlain, isStubble, listGroves, listHedgeSpots } from "./far-fields";
import { createDice, MeshWriter, type Tint } from "./mesh-writer";
import { findLayerIndex } from "./surface-layers";
import { findRamp, isByYard, sinkLand, type Yard } from "./yards";

/// Перше кільце лежить під краєм карти: крок полотна там дрібніший, і між ними світилася б щілина.
const RINGS = [-0.5, 0, 3, 7, 13, 22, 36, 60, 100, 160, 240];
const RIM_STEP = 2;
/// Менший розрив з рельєфом ховає перше кільце.
const RIM_GAP = 0.02;
const RIDGE_FROM = 90;
/// Три плани лісу: ближній із прогалинами, середній вищий, дальній блідий. Рваний верх кожного читається крізь свій шар серпанку.
const TREELINES = [{ far: 66, gap: -0.05, tall: 0.75, pale: 0 }, { far: 125, gap: -0.32, tall: 1.15, pale: 0.25 }, { far: 205, gap: -0.6, tall: 1.75, pale: 0.55 }];
const HAZE: Tint = [0.42, 0.5, 0.55];
const TREELINE_STEP = 6;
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
const LEAFY: FarTree = { left: 0.75, high: 8.6, wide: 6.4, deep: 1.9, tint: [0.13, 0.17, 0.07] };
/// Одна картка дає три силуети: кулясту липу, стрункий граб і розлогий дуб із короткою ніжкою.
const LEAFY_SHAPES: readonly FarTree[] = [LEAFY, { ...LEAFY, high: 11.4, wide: 5.2, deep: 2.6 }, { ...LEAFY, high: 8, wide: 8, deep: 1.9, tint: [0.15, 0.165, 0.075] }];
/// Кущ — крона того самого дерева, стовбур якої сховано в землі.
const BUSH: FarTree = { left: 0.75, high: 4.4, wide: 4.8, deep: 2.1, tint: [0.15, 0.22, 0.08] };
/// Хвойний ліс не з одного дерева: сизі, темні й вигорілі ялини стоять упереміш.
const FIR_TINTS: readonly Tint[] = [FIR.tint, [0.5, 0.62, 0.56], [0.98, 0.94, 0.7]];
const AUTUMN_TINTS: readonly Tint[] = [[0.38, 0.155, 0.055], [0.42, 0.25, 0.08], LEAFY.tint];

const HEDGE_STEP = 1.5;
const GROVE = { trees: 22, reach: 10 };

export { findRim };

/// Далина за краєм карти продовжує крайові висоти, тож річка й пагорби не обриваються в порожнечу.
export const buildOutskirts = (ground: Ground) => finishSteps(layOutskirts(ground));

export function* layOutskirts(ground: Ground): Steps<BufferGeometry | null> {
  const rings = yield* layRings(ground, ground.yards.length > 0);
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
  yield;
  for (const gap of listRimGaps(ground, rings[RINGS.indexOf(0)])) {
    const start = corners.length;
    corners.push(...gap);
    for (let index = 2; index < gap.length; index += 1) triangles.push(start, start + index - 1, start + index);
  }
  yield;
  return buildCorners(corners, triangles);
}

/// Ліс на обрії: дерева стоять парами одинарних карток навхрест, тож одне з двох завжди видно спереду. Схрещені картки одного дерева тінь у кутках креслила темною смугою вздовж стовбура.
export const buildFarWoods = (ground: Ground) => finishSteps(layFarWoods(ground));

export function* layFarWoods(ground: Ground): Steps<BufferGeometry | null> {
  const rings = yield* layRings(ground);
  if (!rings || !ground.map || !WOODED.includes(ground.map.beyond)) return null;
  const isAutumn = ground.map.beyond === findLayerIndex("autumn");
  /// Довкола лісової мапи ліс зімкнений: між стовбурами не видно неба.
  const isForest = isAutumn || ground.map.beyond === findLayerIndex("moss");
  const isFirry = (x: number, z: number, wobble: number) => findNoise(x - 70, z + 410, 38) + wobble <= 0.12;
  const [writer, dice, count] = [new MeshWriter(), createDice(4099), rings[0].length];
  for (let ring = WOODS_FROM; ring < rings.length - 1; ring += 1)
    for (let index = 0; index < count; index += 1) {
      if (index % 16 === 0) yield;
      if (ground.map.readTraits(rings[0][index].x, rings[0][index].z).damp > 0.2) continue;
      const next = (index + 1) % count;
      const quad = [rings[ring][index], rings[ring][next], rings[ring + 1][index], rings[ring + 1][next]] as const;
      for (let left = findArea(quad) / (ring < DENSE_FROM ? TREE_AREA : TREE_AREA * 2.5) + dice.roll() - 0.5; left > 0; left -= 1) {
        const [x, y, z] = findInside(quad, dice.roll(), dice.roll());
        if (isByYard(ground.yards, x, z, WOODS_CLEARANCE)) continue;
        const at = [x, sinkLand(ground.yards, { x, z, y, edge: y, far: RINGS[ring] }), z] as const;
        const crowd = findNoise(at[0] + 300, at[2] - 120, 46) + findNoise(at[0], at[2], 13) * 0.75;
        const isPloughed = ground.map.isFarmed && ring < DENSE_FROM && isStubble(x, z);
        /// Кубик кидаємо й для пропущеного дерева: перший дах на карті не пересаджує весь ліс.
        const plant = (shape: FarTree, turn: number, size: number, tone: number) => { if (!isPloughed) putTree(writer, shape, at, turn, size, tone); };
        const [luck, edge] = [dice.roll(), isForest ? -0.45 : ring < DENSE_FROM ? 0.5 : 0.28];
        const findTint = (own: Tint) => (isAutumn ? AUTUMN_TINTS[Math.floor(dice.roll() * AUTUMN_TINTS.length)] : own);
        if (crowd < edge && luck > 0.012) {
          if (luck < (crowd > edge - 0.3 ? 0.4 : 0.02)) plant({ ...BUSH, tint: findTint(BUSH.tint) }, dice.roll() * Math.PI, dice.between(0.4, 1), dice.between(0.75, 1.1));
          continue;
        }
        const isLeafy = !isFirry(at[0], at[2], dice.between(-0.3, 0.3));
        const leafy = LEAFY_SHAPES[Math.floor(dice.roll() * LEAFY_SHAPES.length)];
        const tree = isLeafy ? { ...leafy, tint: findTint(leafy.tint) } : { ...FIR, tint: FIR_TINTS[Math.floor(dice.roll() * FIR_TINTS.length)], slim: dice.between(0.72, 1.15) };
        plant(tree, dice.roll() * Math.PI, (isLeafy ? dice.between(0.6, 1.15) : dice.between(0.4, 1.05)) + findNoise(at[0] + 60, at[2], 24) * 0.4, dice.between(0.7, 1.2));
      }
    }
  if (isPlain(ground.map.beyond)) { yield; putFields(writer, ground); }
  yield* putTreelines(writer, ground, rings[0].map(({ x, z }) => [x, z] as const), isFirry, isAutumn);
  yield;
  return writer.build();
}

/// Листяні гайки посеред луки, а вздовж ораних меж — живоплоти: кущі різного зросту з прогалинами й поодинокими деревами.
function putFields(writer: MeshWriter, ground: Ground) {
  const dice = createDice(6131);
  const put = (shape: FarTree, x: number, z: number, size: number) => {
    const rim = findRim(ground.edge!, x, z);
    const [turn, tone] = [dice.roll() * Math.PI, dice.between(0.75, 1.1)];
    if (rim.far < FIELDS.from || rim.far > FIELDS.to || ground.map!.readTraits(rim.x, rim.z).damp > 0.2 || isByYard(ground.yards, x, z, WOODS_CLEARANCE)) return;
    putTree(writer, shape, [x, findRimHeight(ground, x, z, rim), z], turn, size, tone);
  };
  const pickLeafy = () => LEAFY_SHAPES[Math.floor(dice.roll() * LEAFY_SHAPES.length)];
  for (const [x, z] of listGroves(ground.edge!))
    for (let left = GROVE.trees; left > 0; left -= 1) {
      const [turn, out] = [dice.roll() * 6.283, Math.sqrt(dice.roll())];
      const [atX, atZ] = [x + Math.cos(turn) * out * GROVE.reach * 1.4, z + Math.sin(turn) * out * GROVE.reach];
      put(pickLeafy(), atX, atZ, dice.between(0.75, 1.1) * (1.1 - out * 0.4));
      if (out > 0.75) put(BUSH, atX + 1.5, atZ - 1.5, dice.between(0.4, 0.7));
    }
  if (!ground.map!.isFarmed) return;
  for (const [x, z] of listHedgeSpots(ground.edge!, HEDGE_STEP)) {
    const [aside, beside, luck, lush] = [dice.between(-1.5, 1.5), dice.between(-1.5, 1.5), dice.roll(), findNoise(x + 40, z - 90, 8)];
    if (lush < -0.3 || luck > 0.8) continue;
    if (luck < 0.04) put(pickLeafy(), x + aside, z + beside, dice.between(0.6, 0.95));
    else put(BUSH, x + aside, z + beside, dice.between(0.6, 1.05) + Math.max(0, lush) * 0.45);
  }
}

/// Дерева в смузі торкаються кронами й різняться висотою вдвічі: обрій зубчастий, а не округлий.
function* putTreelines(writer: MeshWriter, ground: Ground, rim: readonly Spot[], isFirry: (x: number, z: number, wobble: number) => boolean, isAutumn: boolean): Steps<void> {
  const dice = createDice(7919);
  const { minX, minZ, maxX, maxZ } = ground.edge!;
  const [centerX, centerZ] = [(minX + maxX) / 2, (minZ + maxZ) / 2];
  for (const { far, gap, tall, pale } of TREELINES) {
    const reach = [1 + (far * 2) / (maxX - minX), 1 + (far * 2) / (maxZ - minZ)] as const;
    const every = Math.max(1, Math.round(TREELINE_STEP / (RIM_STEP * Math.max(...reach))));
    const copies = Math.max(1, Math.round((RIM_STEP * Math.max(...reach)) / TREELINE_STEP));
    for (let index = 0; index < rim.length; index += every) {
      yield;
      for (let copy = 0; copy < copies; copy += 1) {
        const [from, to] = [rim[index], rim[(index + 1) % rim.length]];
        const share = (copy + dice.between(0.1, 0.9)) / copies;
        const spot = [from[0] + (to[0] - from[0]) * share, from[1] + (to[1] - from[1]) * share] as const;
        const wander = findNoise(spot[0] * reach[0] - 20, spot[1] * reach[1], 40) * 0.12 + dice.between(-0.02, 0.02);
        const [x, z] = [centerX + (spot[0] - centerX) * (reach[0] + wander), centerZ + (spot[1] - centerZ) * (reach[1] + wander)];
        const foot = findRim(ground.edge!, x, z);
        if (ground.map!.readTraits(foot.x, foot.z).damp > 0.2 || isByYard(ground.yards, x, z, WOODS_CLEARANCE * Math.max(1, tall))) continue;
        if (findNoise(x - 35, z + 80, 15) < gap) continue;
        const y = findRimHeight(ground, x, z, foot);
        const [isFir, tone] = [isFirry(x, z, dice.between(-0.55, 0.55)), dice.between(0.8, 1.1)];
        const tree = isFir ? { ...FIR, tint: FIR_TINTS[Math.floor(dice.roll() * 2)], slim: dice.between(0.7, 1) } : LEAFY_SHAPES[Math.floor(dice.roll() * LEAFY_SHAPES.length)];
        const tint = isAutumn && !isFir ? AUTUMN_TINTS[Math.floor(dice.roll() * AUTUMN_TINTS.length)] : tree.tint;
        const hazy = [0, 1, 2].map((channel) => tint[channel] * (1 - pale) + HAZE[channel] * pale) as unknown as Tint;
        putTree(writer, { ...tree, tint: hazy }, [x, y, z], dice.roll() * Math.PI, tall * dice.between(0.5, 1.15) * (1 + findNoise(x + 9, z - 60, 9) * 0.5), tone);
      }
    }
  }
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

function* layRings(ground: Ground, hasYards = false): Steps<Corner[][] | null> {
  if (!ground.edge) return null;
  const { minX, minZ, maxX, maxZ } = ground.edge;
  const [width, depth] = [maxX - minX, maxZ - minZ];
  const rim: Spot[] = [];
  for (let x = 0; x < width; x += RIM_STEP) rim.push([minX + x, minZ]);
  for (let z = 0; z < depth; z += RIM_STEP) rim.push([maxX, minZ + z]);
  for (let x = width; x > 0; x -= RIM_STEP) rim.push([minX + x, maxZ]);
  for (let z = depth; z > 0; z -= RIM_STEP) rim.push([minX, minZ + z]);
  /// Річка тече далі долиною до обрію, а не впирається в пагорб.
  const valleys = rim.map(([x, z]) => 1 - (ground.map?.readTraits(x, z).damp ?? 0));
  const fars = hasYards ? addYardRings(ground.yards) : RINGS;
  const rings: Corner[][] = [];
  for (const far of fars) {
    yield;
    rings.push(rim.map((spot, index): Corner => {
      const { x, z } = placeFar(ground.edge!, ...spot, far);
      const edge = findEdgeHeight(ground, spot);
      if (far < 0) return { x, z, y: (ground.findHeight(x, z) ?? edge) - 0.08, normal: [0, 1, 0] };
      const findWild = (ring: number) => {
        const place = placeFar(ground.edge!, ...spot, ring);
        return edge + findRise(place.x, place.z, ring) * valleys[index];
      };
      /// Доданий ряд лежить на прямій між своїми сусідами: без споруди далина та сама.
      const next = RINGS.findIndex((ring) => ring >= far);
      const share = (far - RINGS[next - 1]) / (RINGS[next] - RINGS[next - 1]);
      const y = share === 1 ? findWild(far) : findWild(RINGS[next - 1]) * (1 - share) + findWild(RINGS[next]) * share;
      return { x, z, y: hasYards ? sinkLand(ground.yards, { x, z, far, y, edge }) : y, normal: [0, 1, 0] };
    }));
  }
  for (const [at, ring] of rings.entries()) {
    yield;
    ring.forEach((corner, index) => { ring[index] = { ...corner, normal: findRingNormal(rings, at, index) }; });
  }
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

/// Де плитку на краю прибрано, далина лежить на нулі, і рослини стоять на ній так само.
export function findRimHeight(ground: Ground, x: number, z: number, rim: Rim): number {
  const { minX, minZ, maxX, maxZ } = ground.edge!;
  const [edgeX, edgeZ] = [Math.min(maxX - 0.01, Math.max(minX + 0.01, rim.x)), Math.min(maxZ - 0.01, Math.max(minZ + 0.01, rim.z))];
  const height = findEdgeHeight(ground, [rim.x, rim.z]);
  const y = height + findRise(x, z, rim.far) * (1 - ground.map!.readTraits(edgeX, edgeZ).damp);
  return sinkLand(ground.yards, { x, z, y, edge: height, far: rim.far });
}

/// Ближні пагорби пологі, а за ними встає вище друге пасмо: шари далини видно крізь серпанок.
function findRise(x: number, z: number, far: number): number {
  const share = Math.min(1, far / 60);
  const wave = Math.sin(x * 0.043 + 1.7) * Math.cos(z * 0.037 - 0.6) + Math.sin(x * 0.019 - z * 0.023) * 1.3 + Math.sin(x * 0.11 + z * 0.083) * 0.22;
  const ridge = Math.max(0, far - RIDGE_FROM) / (RINGS[RINGS.length - 1] - RIDGE_FROM);
  const peak = 1 - Math.abs(findNoise(x, z, 34)) * 2;
  return share * (wave * 3.2 + share * 5) + ridge * (11 + findNoise(x, z, 62) * 12 + peak * 9 + findNoise(x + 90, z, 11) * 3.5);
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
