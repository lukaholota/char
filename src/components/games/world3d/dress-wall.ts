import type { BlockNode, WallNode, WallOpening } from "@/rules/world3d/nodes";
import { findStepTop, listWallSteps, type WallStep } from "@/rules/world3d/broken-top";
import { peelPlaster } from "./peel-plaster";
import { findGrowth, findStoneTone, findWear, listClearSpans, type Mason } from "./build-masonry";
import { createDice, hashText, mixTint, type Dice, type MeshWriter } from "./mesh-writer";
import type { SurfaceLayer } from "./surface-layers";
import { isLogWall, type FacadeRow, type WallSite } from "./wall-site";

const M = 0.001;
/// Нижня обвʼязка фахверку лежить уже на камені, а не на землі.
export const FOOT_TOP = 0.36;
const [SUNK, DOOR_GAP] = [0.25, 0.3];
export const isFramed = (node: WallNode) => node.trim === "timber";
export const isStonework = ({ material }: Pick<WallNode, "material">) => material === "fieldstone" || material === "ashlar" || material === "brick";

type Block = { x: number; y: number; z: number; yaw: number; wide: number; high: number; proud: number; layer?: SurfaceLayer; shade?: number };
type StoneLayer = Omit<Mason, "node"> & { node: Pick<WallNode, "size" | "material"> };
type Side = Mason & { row: FacadeRow; steps: readonly WallStep[]; spots: readonly number[] };

/// Кожна оздоба кидає власні кості: додана латка не зсуває каменів, що вже лежать.
export const branch = (mason: Mason, name: string): Mason => ({ ...mason, dice: createDice(hashText(`${mason.node.id}:${name}`)) });

/// Стіна з редактора — рівна коробка. Тут їй дають цоколь, поділ на прясла, латки й нерівний верх.
export function dressWall(mason: Mason, { facade, isBareTop, isFooted, ends }: WallSite) {
  const { node } = mason;
  const steps = listWallSteps(node);
  if (isBareTop && node.trim !== "stone" && node.top !== "crenels" && node.top !== "broken") layCapStones(branch(mason, "caps"), ends.map((end) => (typeof end === "object" ? end.reach * M : 0)));
  for (const row of facade?.rows ?? []) {
    const spots = findBays(node, row);
    const side = (name: string): Side => ({ ...branch(mason, `${name}${row.side}`), row, steps, spots });
    if (facade!.isUpper) layStoreyLine(side("storey"));
    else if (node.trim !== "stone" && !isFooted) layFoot(side("foot"));
    if (isStonework(node) && !isFramed(node) && node.top !== "broken") layCourses(side("courses"));
    if (isLogWall(node)) layClamps(side("clamps"));
    else if (isStonework(node) && node.size[1] > 2200 && !isFramed(node)) layPilasters(side("pilasters"), facade!.isUpper);
    layPatches(side("patches"), facade!.isUpper);
  }
}

/// Прясла по 2–4 м. Місце опори, якій заважає проріз, лишається порожнім: рівний крок виказав би машину.
function findBays({ id, size, openings }: WallNode, { from, to, side }: FacadeRow): number[] {
  const count = Math.round((to - from) / 3000);
  const dice = createDice(hashText(`${id}:bays${side}`));
  return Array.from({ length: Math.max(0, count - 1) }, (_, index) => from + ((to - from) * (index + 1 + dice.between(-0.12, 0.12))) / count)
    .filter((x) => Math.abs(x) < size[0] / 2 - 700 && !openings.some(({ at, width }) => Math.abs(x - at) < width / 2 + 550)).map((x) => x * M);
}

export const faceOf = ({ node, row }: Pick<Side, "node" | "row">) => ({ z: (row.side * node.size[2] * M) / 2, yaw: row.side > 0 ? 0 : Math.PI });

/// Тесаний брус із нерівними ребрами: перед, фаска по колу й боки, що йдуть у мур.
export function layBlock(mason: StoneLayer, { x, y, z, yaw, wide, high, proud, layer = "hewn", shade = 1 }: Block) {
  const { writer, node, dice, isGrounded } = mason;
  const isHewn = layer === "hewn";
  const bevel = Math.min(0.045, proud * 0.55, high * 0.2);
  const chip = () => dice.between(0, bevel * 1.3);
  const corners = [[-1, 0], [1, 0], [1, 1], [-1, 1]] as const;
  const edge = corners.map(([side, up]) => [(side * wide) / 2, up ? high - dice.between(0, high * 0.07) : 0, proud - bevel] as const);
  const rim = edge.map(([across, up], index) => [across - corners[index][0] * (bevel + chip()), up + (corners[index][1] ? -1 : 1) * (bevel + chip()), proud + dice.between(-0.3, 0.3) * bevel] as const);
  const back = edge.map(([across, up]) => [across, up, -0.03] as const);
  const [shiftU, shiftV] = [dice.roll() * 5, dice.roll() * 5];
  const wear = mixTint(findWear(Math.max(0, y) + high / 2), shade * dice.between(0.86, 1.12));
  const tone = isHewn ? findStoneTone(node.material) : wear;
  const growth = findGrowth(mason) * findDampAt(node, isGrounded, x, y);
  writer.use({ layer, tint: isHewn ? [tone[0] * wear[0], tone[1] * wear[1], tone[2] * wear[2]] : wear, moss: growth });
  writer.at(x, y, z, () => {
    const map = (points: readonly (readonly [number, number, number])[], byDepth = 0) => points.map(([across, up, out]): [number, number] => [across + shiftU + out * byDepth, up + shiftV + out]);
    writer.quad(rim[0], rim[1], rim[2], rim[3], { uvs: map(rim) });
    for (let index = 0; index < 4; index += 1) {
      const next = (index + 1) % 4;
      const out = ([[0, -1], [1, 0], [0, 1], [-1, 0]] as const)[index];
      const slope = [out[0] * 0.75, out[1] * 0.75, 0.66] as const;
      const [bevelled, sides] = [[edge[index], edge[next], rim[next], rim[index]], [back[index], back[next], edge[next], edge[index]]] as const;
      writer.quad(...bevelled, { normals: [slope, slope, [0, 0, 1], [0, 0, 1]], uvs: map(bevelled) });
      writer.quad(...sides, { uvs: map(sides, out[0] ? 1 : 0) });
    }
  }, yaw);
}

const findDampAt = (node: StoneLayer["node"], isGrounded: boolean, x: number, y: number) => (isGrounded ? 0.12 + 0.7 * Math.max(0, 1 - Math.max(0, y) / 0.9) + 0.25 * Math.max(0, 1 - ((node.size[0] * M) / 2 - Math.abs(x)) / 0.7) : 0.12);

export function layRow(dice: Dice, from: number, to: number, [least, most]: readonly [number, number], lay: (x: number, wide: number) => void) {
  for (let at = from; at < to - 0.05; ) {
    const wide = Math.min(to - at, dice.between(least, most));
    const last = to - at - wide < least * 0.7 ? to - at : wide;
    lay(at + last / 2, last);
    at += last;
  }
}

/// Цоколь: ряд валунуватих каменів різного зросту, на опуклих рогах — по одному більшому, біля дверей — прохід.
function layFoot(side: Side) {
  const { writer, node, dice, row } = side;
  const face = faceOf(side);
  const proud = isFramed(node) ? 0.12 : isLogWall(node) ? 0.1 : 0.075;
  const lay = (place: Pick<Block, "x" | "z" | "yaw">, wide: number) => layBlock(side, { ...place, wide, y: -SUNK, high: SUNK + dice.between(0.24, 0.46), proud: proud + dice.between(-0.015, 0.03) });
  const layAlong = (from: number, to: number, place: (at: number) => Pick<Block, "x" | "z" | "yaw">) => (isFramed(node) ? layFootRows(side, from, to, place) : layRow(dice, from, to, [0.3, 0.66], (at, wide) => lay(place(at), wide)));
  for (const [from, to] of listClearSpans(node.openings, row.from * M, row.to * M, FOOT_TOP, DOOR_GAP)) layAlong(from, to, (x) => ({ x, ...face }));
  for (const tip of row.tips) if (row.side > 0) layAlong((-node.size[2] * M) / 2 - 0.05, (node.size[2] * M) / 2 + 0.05, (z) => ({ x: tip * (node.size[0] * M) / 2, z, yaw: (tip * Math.PI) / 2 }));
  for (const corner of row.corners) {
    const [half, high] = [0.24, SUNK + dice.between(0.44, 0.52)];
    pickRock(side, 0.2);
    writer.at(corner * M - Math.sign(corner) * (half - proud - 0.05), high / 2 - SUNK, face.z - row.side * (half - proud - 0.05), () => writer.box([0, 0, 0], [half * 2, high, half * 2], 0.045), dice.between(-0.07, 0.07));
  }
}

const FOOT_SEAM = 0.12;
/// Під фахверком камінь лежить двома рядами врозбіг: де-не-де він виступає, а де-не-де випав.
function layFootRows(side: Side, from: number, to: number, place: (at: number) => Pick<Block, "x" | "z" | "yaw">) {
  const { writer, dice } = side;
  const widths = writer.isLight ? [0.4, 0.95] as const : [0.2, 0.74] as const;
  const readProud = () => 0.115 + dice.between(-0.02, 0.02) + (dice.roll() < 0.14 ? 0.05 : 0);
  layRow(dice, from, to, widths, (at, wide) => layBlock(side, { ...place(at), wide, y: -SUNK, high: SUNK + FOOT_SEAM + dice.between(-0.04, 0.07), proud: readProud() + 0.02, shade: 0.92 }));
  layRow(dice, from, to, widths, (at, wide) => {
    if (dice.roll() < 0.07) return;
    layBlock(side, { ...place(at), wide, y: FOOT_SEAM - 0.05, high: FOOT_TOP - FOOT_SEAM + 0.05 + dice.between(-0.01, 0.08), proud: readProud() });
  });
}

/// Верх брили лишається рівним: на ньому стоїть стіна або нога.
const [LOW_BLOCK, LONG_BLOCK, COURSE] = [0.95, 0.9, 0.27];
export const isFooting = ({ shape, material, size }: BlockNode) => shape === "box" && (material === "fieldstone" || material === "ashlar") && size[1] * M <= LOW_BLOCK && Math.max(size[0], size[2]) * M >= LONG_BLOCK;

/// Довга низька брила — це мур, а не бетонна смуга: два верхні ряди видно тесаним каменем.
export function layFooting(writer: MeshWriter, node: BlockNode, dice: Dice) {
  const [width, height, depth] = node.size.map((size) => size * M);
  const mason: StoneLayer = { writer, node, dice, isGrounded: true, openSides: [1, -1] };
  const rows = Math.max(1, Math.min(2, Math.round(height / COURSE)));
  const course = Math.min(height / rows, COURSE);
  for (const [long, out, yaw] of [[width, depth, 0], [width, depth, Math.PI], [depth, width, Math.PI / 2], [depth, width, -Math.PI / 2]]) {
    for (let row = 1; row <= rows; row += 1) {
      layRow(dice, -long / 2, long / 2, writer.isLight ? [0.5, 0.95] : [0.26, 0.7], (at, wide) =>
        layBlock(mason, { x: Math.cos(yaw) * at + (Math.sin(yaw) * out) / 2, z: (Math.cos(yaw) * out) / 2 - Math.sin(yaw) * at, y: height - course * row, yaw, wide, high: course, proud: dice.between(0.035, 0.07), shade: row > 1 ? 0.9 : 1 }));
    }
  }
}

export const pickRock = (mason: Mason, y: number) => {
  const { writer, node, dice, isGrounded } = mason;
  const wear = findWear(y);
  const tone = mixTint(findStoneTone(node.material), dice.between(0.88, 1.1));
  writer.use({ layer: "hewn", tint: [tone[0] * wear[0], tone[1] * wear[1], tone[2] * wear[2]], moss: findGrowth(mason) * (isGrounded ? 0.6 : 0.2) });
};

/// Межа поверхів: у муру — карниз, у дереві — торці балок перекриття.
function layStoreyLine(side: Side) {
  const { writer, node, dice, row } = side;
  const face = faceOf(side);
  if (isStonework(node) && !isFramed(node)) return layRow(dice, row.from * M - 0.03, row.to * M + 0.03, [0.55, 0.95], (x, wide) => layBlock(side, { x, ...face, y: -0.1, wide, high: 0.19, proud: 0.09 + dice.between(-0.008, 0.012), shade: 1.05 }));
  for (let x = row.from * M + 0.12; x < row.to * M - 0.06; x += dice.between(0.55, 1.05)) {
    const [reach, wide] = [dice.between(0.08, 0.27), dice.between(0.14, 0.2)];
    writer.use({ layer: "darkwood", tint: mixTint([1.12, 1.06, 1], dice.between(0.72, 1.15)) });
    writer.at(x, -0.13 + dice.between(-0.02, 0.015), face.z + row.side * (reach / 2), () => writer.box([0, 0, 0], [wide, wide + 0.03, reach + 0.1], 0.02), dice.between(-0.06, 0.06), 0, dice.between(-0.05, 0.05));
  }
}

/// Високий мур ділять пояси, а під зубцями лежить ряд кронштейнів.
function layCourses(side: Side) {
  const { node, dice, row } = side;
  const [high, face] = [node.size[1] * M, faceOf(side)];
  const [from, to] = [row.from * M - 0.03, row.to * M + 0.03];
  const lay = (y: number, proud: number) => {
    const crossed = node.openings.filter(({ sill, height }) => (sill - 350) * M < y && y < (sill + height + 450) * M);
    for (const [left, right] of listClearSpans(crossed, from, to, Infinity, 0.3)) layRow(dice, left, right, [0.5, 0.95], (x, wide) => layBlock(side, { x, ...face, y, wide, high: 0.17, proud: proud + dice.between(-0.01, 0.012), shade: 1.06 }));
  };
  const crown = node.top === "crenels" && high > 2.6 ? high - 0.4 : Infinity;
  for (let y = 2.95; y < Math.min(high - 1.3, crown - 1.2); y += 2.9) lay(y, 0.08);
  if (crown === Infinity) return;
  lay(crown, 0.22);
  layRow(dice, from + 0.05, to - 0.05, [0.6, 0.68], (x) => layBlock(side, { x, ...face, y: crown - 0.27, wide: 0.24, high: 0.28, proud: 0.17 }));
}

/// Опора з каменів уперемішку: довгий, короткий; угорі вона тоншає.
function layPilasters(side: Side, isUpper: boolean) {
  const { writer, node, dice, steps, spots } = side;
  for (const x of spots) {
    const top = Math.min(...[-0.35, 0.35].map((reach) => findStepTop(steps, (x + reach) / M) * M)) - (node.top === "broken" ? 0 : 0.28);
    const [bottom, face] = [isUpper ? 0.08 : -SUNK, faceOf(side)];
    /// Під дахом опора кінчається ширшим каменем, на який лягає балка; у руїни його вже нема.
    const head = node.top === "broken" ? 0 : 0.2;
    for (let y = bottom, index = 0; y < top - head - 0.01; index += 1) {
      const rest = top - head - y;
      const high = rest < 0.42 ? rest : Math.min(rest - 0.18, dice.between(0.2, 0.5));
      const isFoot = index === 0 && !isUpper;
      layBlock(side, { x: x + dice.between(-0.05, 0.05), ...face, y, high: high + 0.004, wide: isFoot ? 0.78 : dice.between(0.36, 0.5) + (index % 2 ? 0 : 0.2), proud: (isFoot ? 0.14 : 0.08) + dice.between(-0.02, 0.02) });
      y += high;
    }
    if (head) layBlock(side, { x, ...face, y: top - head, high: head, wide: dice.between(0.72, 0.84), proud: 0.15 });
    writer.at(x, 0, face.z, () => writer.lid(0, 0.05, 0.5, 0.14, bottom, top), face.yaw);
  }
}

/// Стяжки: зруб довший за колоду тримають парні стояки, стягнуті болтами.
function layClamps(side: Side) {
  const { writer, node, dice, row, steps, spots } = side;
  for (const x of spots) {
    const top = findStepTop(steps, x / M) * M - dice.between(0.08, 0.2);
    const z = faceOf(side).z + row.side * 0.045;
    writer.use({ layer: "darkwood", tint: mixTint([1.1, 1.05, 1], dice.between(0.85, 1.1)) });
    writer.beam([x, 0, z], [x + dice.between(-0.03, 0.03), top, z], 0.2, 0.13, 0.02);
    writer.use({ layer: "hewn", tint: [0.17, 0.17, 0.18] });
    for (const share of [0.28, 0.72]) writer.box([x, top * share, z + row.side * 0.075], [0.09, 0.09, 0.03], 0.012);
  }
}

/// Сліди лагодження: цегла в мурі, облуплений тинк, дошки на зрубі. Лише там, де стіна вільна.
function layPatches(side: Side, isUpper: boolean) {
  const { node, dice, row, steps, spots } = side;
  const count = Math.min(2, Math.round((node.size[0] * M) / 6 + dice.between(0, 0.9)));
  const taken: number[] = [...spots];
  for (let index = 0; index < count; index += 1) {
    const half = dice.between(0.45, 0.8);
    const x = dice.between(row.from * M + 0.9, row.to * M - 0.9);
    const high = dice.between(0.6, 1.15);
    const y = dice.between(0.55, Math.max(0.6, findStepTop(steps, x / M) * M - high - 0.5));
    if (taken.some((other) => Math.abs(other - x) < half + 0.4) || node.openings.some((opening) => isOver(opening, x, half))) continue;
    taken.push(x);
    if (isLogWall(node)) { if (node.top !== "broken") nailBoards(side, x, y, half); }
    else if (node.material === "plaster") peelAtJoint(side, x, half, high / 2, isUpper);
    else layPatch(side, x, y, half, high);
  }
}

/// Тиньк відпадає там, де мокне: над каменем, на розі або під верхньою балкою. Плями посеред рівної стіни немає.
function peelAtJoint(side: Side, x: number, half: number, high: number, isUpper: boolean) {
  const { node, dice, row, steps } = side;
  const top = findStepTop(steps, x / M) * M;
  const low = isUpper || !isFramed(node) ? 0 : FOOT_TOP - 0.06;
  const joint = dice.roll();
  const corner = joint < 0.3 && row.tips.length ? row.tips[0] * (node.size[0] * M) / 2 : null;
  const y = joint < 0.75 ? low + high * dice.between(0.1, 0.4) : top - high * dice.between(0.1, 0.45);
  peelPlaster(side, { from: row.from * M, to: row.to * M, low, top, x: corner ?? x, y, half, high, ...faceOf(side) });
}

export const isOver = ({ at, width }: WallOpening, x: number, half: number) => Math.abs(at * M - x) < half + (width * M) / 2 + 0.35;

/// Латка йде щербатими рядами: рівний прямокутник читався б наліпкою.
function layPatch(side: Side, x: number, y: number, half: number, high: number) {
  const { node, dice } = side;
  const rows = Math.max(3, Math.round(high / 0.2));
  for (let index = 0; index < rows; index += 1) {
    const swell = Math.sin(((index + 0.7) / (rows + 0.4)) * Math.PI) ** 0.5;
    const [from, to] = [-half * swell * dice.between(0.7, 1.05), half * swell * dice.between(0.7, 1.05)];
    const line = { ...faceOf(side), y: y + (high * index) / rows, high: high / rows };
    if (node.material !== "brick") layRow(dice, x + from, x + to, [0.2, 0.34], (at, wide) => layBlock(side, { ...line, x: at, wide, proud: 0.045 + dice.between(-0.004, 0.012), layer: "brick", shade: 0.95 }));
    else layRow(dice, x + from, x + to, [0.3, 0.5], (at, wide) => layBlock(side, { ...line, x: at, wide, proud: 0.04 + dice.between(-0.006, 0.012) }));
  }
}

function nailBoards(side: Side, x: number, y: number, half: number) {
  const { writer, dice, row } = side;
  const z = faceOf(side).z + row.side * 0.02;
  for (let index = 0; index < 3; index += 1) {
    writer.use({ layer: "timber", tint: mixTint([0.92, 0.9, 0.86], dice.between(0.72, 1.05)) });
    writer.at(x + dice.between(-0.08, 0.08), y + index * 0.24, z, () => writer.box([0, 0, 0], [half * 2 * dice.between(0.85, 1.1), 0.2, 0.04], 0.008), 0, 0, dice.between(-0.05, 0.05));
  }
}

/// Накривне каміння вільної стіни: різного зросту, з навісом, тож верх не рівна лінія.
function layCapStones(mason: Mason, reach: readonly number[]) {
  const { writer, node, dice } = mason;
  const [half, top, deep] = [(node.size[0] * M) / 2, node.size[1] * M, node.size[2] * M];
  layRow(dice, -half - reach[0] - 0.05, half + reach[1] + 0.05, [0.35, 0.8], (x, wide) => {
    const high = dice.between(0.1, 0.24);
    pickRock(mason, top);
    writer.at(x, top + high / 2 - 0.02, dice.between(-0.02, 0.02), () => writer.box([0, 0, 0], [wide - 0.012, high, deep + dice.between(0.05, 0.13)], 0.035), dice.between(-0.03, 0.03));
  });
}
