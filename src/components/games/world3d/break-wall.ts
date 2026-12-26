import { Matrix4, Vector3 } from "three";
import { listWallSteps, type WallStep } from "@/rules/world3d/broken-top";
import { findWear, type Mason } from "./build-masonry";
import { branch, faceOf, isFramed, isOver, isStonework, layRow, pickRock } from "./dress-wall";
import { mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";
import { CLAY, crumblePlaster, peelPlaster } from "./peel-plaster";
import { isLogWall, type FacadeRow, type WallSite } from "./wall-site";

const M = 0.001;
type Point = readonly [x: number, y: number, z: number];
type Side = Mason & { row: FacadeRow };

/// Руїна: розхитаний верх, облуплений тиньк і те, що вже лежить під стіною.
export function breakWall(mason: Mason, { facade }: WallSite) {
  const { node } = mason;
  const steps = listWallSteps(node);
  layBrokenTop(branch(mason, "rubble"), steps);
  if (node.material === "plaster") for (const side of [1, -1]) peelSide({ ...branch(mason, `peel${side}`), row: { side, from: -node.size[0] / 2, to: node.size[0] / 2, corners: [], tips: [] } }, steps);
  if (!facade || facade.isUpper) return;
  for (const row of facade.rows) {
    const side = { ...branch(mason, `fallen${row.side}`), row };
    layClods(side);
    if (isFramed(node) || isLogWall(node)) layFallenBeams(side);
  }
}

function layBrokenTop(mason: Mason, steps: readonly WallStep[]) {
  if (isLogWall(mason.node)) return;
  if (isStonework(mason.node)) return layRubble(mason, steps);
  layWattle(mason, steps);
  layClay(mason, steps);
}

/// Щабель руїни вкриває розхитане каміння: рівного зрізу не лишається.
function layRubble(mason: Mason, steps: readonly WallStep[]) {
  const { writer, node, dice } = mason;
  const deep = node.size[2] * M;
  for (const { from, to, top } of steps)
    layRow(dice, from * M + 0.03, to * M - 0.03, [0.28, 0.6], (x, wide) => {
      if (dice.roll() < 0.18) return;
      const [high, thick] = [dice.between(0.09, 0.27), deep * dice.between(0.55, 1.02)];
      pickRock(mason, top * M);
      writer.at(x, top * M + high / 2 - 0.03, ((deep - thick) / 2) * dice.between(-1, 1), () => writer.box([0, 0, 0], [wide - 0.02, high, thick], 0.04), dice.between(-0.12, 0.12), dice.between(-0.06, 0.06), dice.between(-0.1, 0.1));
    });
}

const pickStick = (writer: MeshWriter, dice: Dice) => writer.use({ layer: "darkwood", tint: mixTint([1.3, 1.2, 1.05], dice.between(0.65, 1.15)) });

/// Лоза стирчить жмутами, різної довжини й похилена; решту зламано врівень із глиною.
function layWattle({ writer, node, dice }: Mason, steps: readonly WallStep[]) {
  const deep = node.size[2] * M;
  steps.forEach(({ from, to, top }, index) => {
    for (let at = from * M + dice.between(0.08, 0.5); at < to * M - 0.08; at += dice.between(0.55, 1.5)) {
      const [lean, z] = [dice.between(-0.4, 0.4), dice.between(-0.2, 0.2) * deep];
      const longest = dice.between(0.16, 0.55);
      for (let stick = 2 + Math.floor(dice.roll() * 3); stick > 0; stick -= 1) {
        const [x, high] = [at + stick * dice.between(0.04, 0.09), longest * dice.between(0.25, 1)];
        const [tilt, out] = [(lean + dice.between(-0.15, 0.15)) * high, dice.between(-0.12, 0.12) * high];
        pickStick(writer, dice);
        writer.tube([[x, top * M - 0.06, z], [x + tilt * 0.35, top * M + high * 0.55, z + out * 0.4], [x + tilt, top * M + high, z + out]], [0.024, 0.02, 0.009], 5, { capStart: false });
      }
    }
    const next = steps[index + 1];
    if (next) layTornWeave(writer, dice, { x: to * M, low: Math.min(top, next.top) * M, high: Math.max(top, next.top) * M, way: top > next.top ? 1 : -1 });
  });
}

/// На зламі щабля видно поперечні пруті плетива.
function layTornWeave(writer: MeshWriter, dice: Dice, { x, low, high, way }: { x: number; low: number; high: number; way: number }) {
  for (let y = low + dice.between(0.08, 0.2); y < high - 0.05; y += dice.between(0.09, 0.26)) {
    const [reach, sag, z] = [dice.between(0.06, 0.4), dice.between(0, 0.09), dice.between(-0.05, 0.05)];
    pickStick(writer, dice);
    writer.tube([[x - way * 0.03, y, z], [x + way * reach, y - sag, z + dice.between(-0.05, 0.05)]], [0.018, 0.008], 4, { capStart: false });
  }
}

/// Глина кришиться грудками різного зросту, тож білого рівного краю немає.
function layClay({ writer, node, dice }: Mason, steps: readonly WallStep[]) {
  const deep = node.size[2] * M;
  for (const { from, to, top } of steps)
    layRow(dice, from * M, to * M, [0.22, 0.6], (x, wide) => {
      const high = dice.between(0.08, 0.34) * (dice.roll() < 0.25 ? 0.4 : 1);
      writer.use({ layer: "earth", tint: mixTint(CLAY, dice.between(0.62, 0.95)) });
      writer.boulder([x, top * M, dice.between(-0.03, 0.03)], [wide * 1.25, high, deep * dice.between(0.9, 1.12)], dice, 1, true);
    });
}

/// Найбільше обсипається під верхом і над землею.
function peelSide(side: Side, steps: readonly WallStep[]) {
  const { node, dice } = side;
  const face = faceOf(side);
  steps.forEach(({ from, to, top }, index) => {
    const findRoom = (x: number) => Math.min(top * 0.6, ...node.openings.filter(({ at, width }) => Math.abs(at * M - x) < (width * M) / 2 + 0.25).map(({ sill, height }) => top - sill - height)) * M - 0.03;
    const isLower = (other: WallStep | undefined) => !other || other.top < top;
    crumblePlaster(side, { from: from * M, to: to * M, top: top * M, lowEnds: [isLower(steps[index - 1]), isLower(steps[index + 1])], findRoom, ...face });
  });
  const [from, to] = [side.row.from * M, side.row.to * M];
  for (let x = from + dice.between(0.8, 2.6); x < to - 0.6; x += dice.between(2.2, 4.6)) {
    const [half, high] = [dice.between(0.35, 0.95), dice.between(0.22, 0.5)];
    const top = Math.min(...steps.filter(({ from, to }) => to * M > x - half && from * M < x + half).map((step) => step.top)) * M;
    const highest = top - high - 0.8;
    if (highest < 0.35 + high || node.openings.some((opening) => isOver(opening, x, half))) continue;
    peelPlaster(side, { from, to, low: 0, top, x, y: dice.between(0.35 + high, highest), half, high, ...face });
  }
}

/// Те, що впало з верху: дрібне, до чверті метра, тож ні ході, ні оку не заважає.
function layClods(side: Side) {
  const { writer, node, dice, row } = side;
  if (isLogWall(node)) return;
  const face = faceOf(side);
  for (let x = row.from * M + 0.3; x < row.to * M; x += dice.between(0.4, 1.3)) {
    if (node.openings.some((opening) => isOver(opening, x, 0.15))) continue;
    const size = dice.between(0.16, 0.42);
    if (isStonework(node)) pickRock(side, 0.1);
    else writer.use({ layer: dice.roll() < 0.3 ? "plaster" : "earth", tint: mixTint(CLAY, dice.between(0.5, 0.78)) });
    writer.boulder([x, size * 0.12, face.z + row.side * (0.12 + dice.roll() ** 1.6 * 1.1)], [size * dice.between(1, 1.4), size * 0.75, size], dice, 1, true);
  }
}

/// Один-два бруси лежать під стіною: через них переступають, тож вони нижчі за чверть метра.
function layFallenBeams(side: Side) {
  const { writer, node, dice, row } = side;
  const face = faceOf(side);
  const [least, most] = [row.from * M + 0.5, row.to * M - 0.5];
  for (let left = 1 + Math.round(dice.roll()); left > 0; left -= 1) {
    const half = dice.between(0.7, 1.25);
    const x = dice.between(least + half, most - half);
    if (most - least < half * 2 || node.openings.some((opening) => isOver(opening, x, half))) continue;
    const [z, turn] = [face.z + row.side * dice.between(0.55, 1.15), dice.between(-0.22, 0.22)];
    const thick = isLogWall(node) ? 0.24 : 0.17;
    const [across, along] = [Math.cos(turn) * half, Math.sin(turn) * half];
    const wear = mixTint(findWear(0.1), dice.between(0.8, 1.05));
    snapBeam(writer, dice, wear, [x - across, thick * 0.36, z - along], [x + across, thick * dice.between(0.36, 0.7), z + along], thick, thick * 0.85, true);
  }
}

/// Брус, зламаний навскіс: один бік довший, а всередині — світліша тріска.
export function snapBeam(writer: MeshWriter, dice: Dice, tint: Tint, from: Point, to: Point, wide: number, high: number, isSnappedTwice = false) {
  const start = new Vector3(...from);
  const way = new Vector3(...to).sub(start);
  const place = new Matrix4().makeRotationY(Math.atan2(way.x, way.z)).multiply(new Matrix4().makeRotationX(-Math.atan2(way.y, Math.hypot(way.x, way.z)))).setPosition(start);
  const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]] as const;
  const tear = () => { const [slope, twist] = [dice.between(0.6, 1.5) * (dice.roll() < 0.5 ? 1 : -1), dice.between(-0.7, 0.7)]; return corners.map(([x, y]) => (x * slope * wide + y * twist * high) / 2 + dice.between(-0.02, 0.02)); };
  const [near, far, shift] = [isSnappedTwice ? tear() : [0, 0, 0, 0], tear(), dice.roll() * 5];
  const length = way.length();
  const spot = (index: number, isFar: boolean): [number, number, number] => [(corners[index % 4][0] * wide) / 2, (corners[index % 4][1] * high) / 2, isFar ? length + far[index % 4] : near[index % 4]];
  writer.within(place, () => {
    writer.use({ layer: "darkwood", tint });
    for (let index = 0; index < 4; index += 1) {
      const [a, b, c, d] = [spot(index, false), spot(index + 1, false), spot(index + 1, true), spot(index, true)];
      const lane = shift + index * 0.23;
      writer.quad(a, b, c, d, { uvs: [[a[2] + shift, lane], [b[2] + shift, lane + 0.18], [c[2] + shift, lane + 0.18], [d[2] + shift, lane]] });
    }
    writer.use({ layer: "timber", tint: mixTint(tint, 0.95) });
    const tip = (isFar: boolean): Point => [dice.between(-0.2, 0.2) * wide, dice.between(-0.2, 0.2) * high, (isFar ? length : 0) + (isFar ? 1 : -1) * dice.between(-0.05, 0.12)];
    const [end, root] = [tip(true), tip(false)];
    for (let index = 0; index < 4; index += 1) {
      writer.triangle(end, spot(index, true), spot(index + 1, true));
      if (isSnappedTwice) writer.triangle(root, spot(index + 1, false), spot(index, false));
    }
  });
}

export function drawBrokenPost(writer: MeshWriter, dice: Dice, x: number, side: number, top: number) {
  const lean = dice.between(-0.05, 0.05);
  snapBeam(writer, dice, pickWeathered(dice), [x, 0, side], [x + lean, top + dice.between(-0.05, 0.34), side], 0.19, 0.09);
}

type Bay = { left: number; right: number; side: number; rises: boolean };
/// Розкіс тримається на стіні: над нижчим щаблем його вже зламано.
export function drawBrokenBrace(writer: MeshWriter, dice: Dice, steps: readonly WallStep[], { left, right, side, rises }: Bay) {
  const top = Math.min(...steps.filter(({ from, to }) => to * M > left && from * M < right).map((step) => step.top)) * M;
  const [foot, head] = rises ? [left, right] : [right, left];
  const share = dice.roll() < 0.6 ? dice.between(0.35, 0.75) : 0.97;
  snapBeam(writer, dice, pickWeathered(dice), [foot, 0.2, side], [foot + (head - foot) * share, 0.2 + (top - 0.4) * share, side], 0.075, 0.15);
}

const pickWeathered = (dice: Dice) => mixTint([0.98, 1, 1], dice.between(0.78, 1.12));
