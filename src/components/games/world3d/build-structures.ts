import { buildOpeningKey, isHatchOpen, isOpeningPassable, type BlockNode, type HatchNode, type LadderNode, type SlabNode, type StairsNode, type WallNode, type WallOpening, type WorldMaterial, type WorldRuntime } from "@/rules/world3d/nodes";
import { buildStairParts, splitRectByHoles, splitWallByOpenings } from "@/rules/world3d/solids";
import { toRadians } from "@/rules/world3d/units";
import type { DoorSwing, WallSwings } from "./door-swing";
import { clearFrames, findMoss, findWear, frameOpening, layMasonry, laySill, pickHewn, type Mason } from "./build-masonry";
import { layLogPatch, layLogs } from "./build-logs";
import { drawRockArch, isRockArch } from "./draw-rock-arch";
import { drawIvy } from "./draw-trees";
import { createDice, hashText, mixTint, WHITE, type Dice, type Look, type MeshWriter, type Tint } from "./mesh-writer";
import { isMetal, WOODS, type SurfaceLayer } from "./surface-layers";
import { isLogWall, type WallSite } from "./wall-site";

export const M = 0.001;
export const isWooden = (material: WorldMaterial) => WOODS.includes(material);
export const varyTint = (dice: Dice, spread = 0.12): Tint => { const tone = dice.between(1 - spread, 1 + spread); return [tone * dice.between(0.98, 1.02), tone, tone * dice.between(0.96, 1.02)]; };

export function drawSlab(writer: MeshWriter, node: SlabNode) {
  const [width, thickness, depth] = node.size.map((size) => size * M);
  if (node.isRound && !node.holes.length) {
    writer.use({ layer: node.material });
    writer.lathe([[0, -thickness], [width / 2, -thickness], [width / 2, -0.03], [width / 2 - 0.03, 0], [0, 0]], 40);
    return;
  }
  const rects = splitRectByHoles(node.size[0], node.size[2], node.holes);
  const dice = createDice(hashText(node.id));
  for (const rect of rects) {
    const [x, z, w, d] = [rect.x * M, rect.z * M, rect.w * M, rect.d * M];
    writer.use({ layer: node.material });
    writer.box([x, -thickness / 2, z], [w, thickness, d], 0);
  }
  for (const hole of node.holes) drawHoleFrame(writer, hole.x * M, hole.z * M, hole.w * M, hole.d * M, thickness, isWooden(node.material) ? "darkwood" : node.material);
  if (!isWooden(node.material)) return;
  writer.use({ layer: "darkwood", tint: varyTint(dice) });
  const count = Math.max(2, Math.round(depth / 1.15));
  for (let index = 0; index <= count; index += 1) {
    const z = -depth / 2 + 0.12 + ((depth - 0.24) * index) / count;
    for (const span of splitRectByHoles(node.size[0], node.size[2], node.holes).filter((rect) => Math.abs(z / M - rect.z) < rect.d / 2)) writer.box([span.x * M, -thickness - 0.1, z], [span.w * M, 0.22, 0.17], 0.02);
  }
}

function drawHoleFrame(writer: MeshWriter, x: number, z: number, w: number, d: number, thickness: number, layer: SurfaceLayer) {
  writer.use({ layer });
  const [high, wide] = [thickness + 0.1, 0.14];
  for (const side of [-1, 1]) {
    writer.box([x, 0.02 - high / 2, z + side * (d / 2 + wide / 2 - 0.05)], [w + wide, high, wide], 0.02);
    writer.box([x + side * (w / 2 + wide / 2 - 0.05), 0.02 - high / 2, z], [wide, high, d], 0.02);
  }
}

export function drawWall(writer: MeshWriter, node: WallNode, runtime: WorldRuntime, findPart: (key: string) => number, site: WallSite, swings: WallSwings) {
  const { ivySides, openSides } = site;
  if (node.top === "rail") return drawBalustrade(writer, node);
  writer.hasLids = true;
  if (isRockArch(node)) return drawRockArch(writer, node);
  const [length, height, thickness] = node.size.map((size) => size * M);
  const dice = createDice(hashText(node.id));
  const mason = { writer, node, dice, isGrounded: ivySides.length > 0, openSides };
  if (isLogWall(node)) layLogs(writer, node, site.ends);
  else for (const piece of splitWallByOpenings(clearFrames(node))) drawWallPiece(writer, node, piece.x * M, piece.width * M, piece.bottom * M, piece.top * M, thickness, dice, ivySides.length > 0, openSides);
  if (node.gable && !isLogWall(node)) drawGable(writer, node, length, height, thickness);
  if (node.trim === "timber") drawTimberFrame(writer, node, length, height, thickness, dice);
  layMasonry(mason, site);
  const ivy = createDice(hashText(`${node.id}:ivy`));
  if (ivySides.length && ivy.roll() < 0.4) drawIvy(writer, ivy, length, height, thickness, node.openings.map((opening) => [(opening.at - opening.width / 2) * M - 0.5, (opening.at + opening.width / 2) * M + 0.5]), ivySides);
  node.openings.forEach((opening) => {
    /// Власний випадок: сусідні камені не міняються, коли цей проріз відчинено.
    const setter = { ...mason, dice: createDice(hashText(`${node.id}:${opening.id}`)) };
    if (!opening.isSecret) writer.part = findPart(buildOpeningKey(node.id, opening.id));
    const isOpen = isOpeningPassable(node, opening, runtime);
    if (hasStoneFrame(node, opening, runtime)) frameOpening(setter, opening);
    writer.at(opening.at * M, opening.sill * M, 0, () => drawOpening(setter, opening, isOpen, thickness, swings.get(opening.id) ?? OUTWARD));
  });
}

const hasStoneFrame = (node: WallNode, opening: WallOpening, runtime: WorldRuntime) => !hasWoodenFrames(node) && !(opening.isSecret && !isOpeningPassable(node, opening, runtime));
const hasWoodenFrames = (node: WallNode) => node.trim === "timber" || isLogWall(node);
/// Чи кладе стіна камені з пакета: лише тоді пакет вантажать і перемальовують її, коли він приїде.
export const hasHewnStone = (node: WallNode, runtime: WorldRuntime) => !isRockArch(node) && (node.trim === "stone" || node.top === "crenels" || node.openings.some((opening) => hasStoneFrame(node, opening, runtime)));

const ROUGH: readonly SurfaceLayer[] = ["fieldstone", "rock", "salt"];
/// Груба кладка ледь хвилюється: рівна площина мур не нагадує.
function drawWallPiece(writer: MeshWriter, node: WallNode, x: number, width: number, bottom: number, top: number, thickness: number, dice: Dice, isGrounded: boolean, openSides: readonly number[]) {
  const isRough = ROUGH.includes(node.material);
  const isMossy = !isWooden(node.material) && node.material !== "plaster";
  writer.use({ layer: node.material });
  const columns = Math.max(1, Math.round(width / (isRough ? 0.55 : 0.8)));
  const layers = Math.max(1, Math.round((top - bottom) / 0.55));
  const levels = isRough ? Array.from({ length: layers + 1 }, (_, index) => bottom + ((top - bottom) * index) / layers) : [bottom, ...[0.25, 0.8].filter((y) => y > bottom + 0.05 && y < top - 0.05), top];
  const rows = levels.length - 1;
  const swell = Array.from({ length: (columns + 1) * (rows + 1) * 2 }, () => (isRough ? dice.between(-0.012, 0.045) : 0));
  const place = (column: number, row: number, side: number): [number, number, number] => {
    const isRim = column === 0 || row === 0 || column === columns || row === rows;
    return [x - width / 2 + (width * column) / columns, levels[row], side * (thickness / 2 + (isRim ? 0 : swell[(row * (columns + 1) + column) * 2 + (side > 0 ? 1 : 0)]))];
  };
  for (let row = 0; row < rows; row += 1) {
    const [low, high] = [findWear(levels[row]), findWear(levels[row + 1])];
    const tints = [low, low, high, high];
    const readMoss = (side: number, column: number, y: number) => (isMossy && openSides.includes(side) ? findMoss(isGrounded, node.size[0] * M / 2 - Math.abs(x - width / 2 + (width * column) / columns), y) : 0);
    for (let column = 0; column < columns; column += 1) {
      writer.quad(place(column, row, 1), place(column + 1, row, 1), place(column + 1, row + 1, 1), place(column, row + 1, 1), { tints, moss: [readMoss(1, column, levels[row]), readMoss(1, column + 1, levels[row]), readMoss(1, column + 1, levels[row + 1]), readMoss(1, column, levels[row + 1])] });
      writer.quad(place(column + 1, row, -1), place(column, row, -1), place(column, row + 1, -1), place(column + 1, row + 1, -1), { tints, moss: [readMoss(-1, column + 1, levels[row]), readMoss(-1, column, levels[row]), readMoss(-1, column, levels[row + 1]), readMoss(-1, column + 1, levels[row + 1])] });
    }
  }
  const [left, right, half] = [x - width / 2, x + width / 2, thickness / 2];
  writer.lid(x, 0, width, thickness, bottom, top);
  if (node.trim === "stone") pickHewn(writer, node, bottom);
  writer.quad([right, bottom, half], [right, bottom, -half], [right, top, -half], [right, top, half]);
  writer.quad([left, bottom, -half], [left, bottom, half], [left, top, half], [left, top, -half]);
  writer.quad([left, top, half], [right, top, half], [right, top, -half], [left, top, -half]);
  writer.quad([left, bottom, -half], [right, bottom, -half], [right, bottom, half], [left, bottom, half]);
}

function drawGable(writer: MeshWriter, node: WallNode, length: number, height: number, thickness: number) {
  const peak = height + node.gable! * M;
  const half = thickness / 2;
  writer.use({ layer: node.material });
  writer.triangle([-length / 2, height, half], [length / 2, height, half], [0, peak, half]);
  writer.triangle([length / 2, height, -half], [-length / 2, height, -half], [0, peak, -half]);
  writer.quad([length / 2, height, half], [length / 2, height, -half], [0, peak, -half], [0, peak, half]);
  writer.quad([-length / 2, height, -half], [-length / 2, height, half], [0, peak, half], [0, peak, -half]);
  if (node.trim !== "timber") return;
  writer.use({ layer: "darkwood" });
  for (const side of [half + 0.03, -half - 0.03]) {
    writer.beam([0, height, side], [0, peak - 0.1, side], 0.2, 0.09);
    for (const [share, way] of [[0.5, 1], [0.5, -1]] as const) writer.beam([(way * length * share) / 2, height, side], [(way * length * share) / 2, height + (peak - height) * (1 - share) - 0.08, side], 0.17, 0.08);
    writer.beam([-length * 0.33, height + (peak - height) * 0.34, side], [length * 0.33, height + (peak - height) * 0.34, side], 0.09, 0.17);
    for (const way of [1, -1]) writer.beam([0, height + 0.15, side], [way * length * 0.24, height + (peak - height) * 0.33, side], 0.08, 0.15);
  }
}

function drawTimberFrame(writer: MeshWriter, node: WallNode, length: number, height: number, thickness: number, dice: Dice) {
  const half = thickness / 2;
  const posts = new Set<number>([-length / 2 + 0.12, length / 2 - 0.12]);
  for (const opening of node.openings) for (const side of [-1, 1]) posts.add(opening.at * M + side * (opening.width * M / 2 + 0.1));
  const sorted = [...posts].sort((a, b) => a - b);
  for (let index = 1; index < sorted.length; index += 1) {
    const gap = sorted[index] - sorted[index - 1];
    const isOpening = node.openings.some((opening) => Math.abs(opening.at * M - (sorted[index] + sorted[index - 1]) / 2) < opening.width * M / 2);
    if (!isOpening && gap > 2.1) for (let step = 1; step < Math.round(gap / 1.5); step += 1) posts.add(sorted[index - 1] + (gap * step) / Math.round(gap / 1.5));
  }
  const spots = [...posts].sort((a, b) => a - b);
  for (const side of [half + 0.025, -half - 0.025]) {
    for (const x of spots) {
      writer.use({ layer: "darkwood", tint: varyTint(dice) });
      writer.beam([x, 0, side], [x, height, side], 0.19, 0.09, 0.015);
    }
    writer.use({ layer: "darkwood", tint: varyTint(dice) });
    writer.box([0, 0.11, side * 1.02], [length, 0.22, 0.11], 0.02);
    writer.box([0, height - 0.1, side * 1.02], [length, 0.2, 0.11], 0.02);
    for (let index = 1; index < spots.length; index += 1) {
      const [left, right] = [spots[index - 1], spots[index]];
      const isFree = !node.openings.some((opening) => opening.at * M + opening.width * M / 2 > left + 0.05 && opening.at * M - opening.width * M / 2 < right - 0.05);
      if (!isFree || right - left < 0.7) continue;
      writer.use({ layer: "darkwood", tint: varyTint(dice) });
      const rises = index % 2 === 0;
      writer.beam([left, rises ? 0.2 : height - 0.2, side], [right, rises ? height - 0.2 : 0.2, side], 0.075, 0.15, 0.012);
    }
  }
}

function drawBalustrade(writer: MeshWriter, node: WallNode) {
  const [length, height] = node.size.map((size) => size * M);
  writer.use({ layer: "darkwood" });
  writer.box([0, height - 0.05, 0], [length, 0.1, 0.13], 0.025);
  writer.box([0, 0.12, 0], [length, 0.08, 0.09], 0.02);
  const posts = Math.max(1, Math.round(length / 1.6));
  for (let index = 0; index <= posts; index += 1) writer.box([-length / 2 + (length * index) / posts, height / 2 + 0.03, 0], [0.13, height + 0.06, 0.13], 0.02);
  const slats = Math.round(length / 0.2);
  writer.use({ layer: "timber" });
  for (let index = 1; index < slats; index += 1) writer.at(-length / 2 + (length * index) / slats, 0.14, 0, () => writer.lathe([[0.02, 0], [0.032, 0.12], [0.018, 0.3], [0.03, 0.48], [0.02, height - 0.24]], 5));
}

/// Нижче підвіконня лягло б в одну площину з верхом муру, і вони миготіли б смугами.
const WINDOW_SILL_RISE = 0.012;
/// Коване залізо вкрите темною окалиною: металевий шар на сонці біліє, мов вапно.
const FITTINGS: Look = { layer: "hewn", tint: [0.17, 0.17, 0.18] };

/// Петлі зліва: відчинене полотно повертається довкола ребра, а не щезає.
function drawOpening(mason: Mason, opening: WallOpening, isOpen: boolean, thickness: number, swing: DoorSwing) {
  const { writer, node, dice } = mason;
  const [w, h] = [opening.width * M, opening.height * M];
  if (opening.isSecret && !isOpen) {
    if (isLogWall(node)) return writer.at(-opening.at * M, -opening.sill * M, 0, () => layLogPatch(writer, node, { x: opening.at, width: opening.width, bottom: opening.sill, top: opening.sill + opening.height }));
    writer.use({ layer: node.material });
    writer.box([0, h / 2, 0], [w, h, thickness], 0);
    return;
  }
  if (hasWoodenFrames(node)) drawTimberFraming(writer, opening, thickness, dice);
  if (opening.kind === "window") {
    if (!hasWoodenFrames(node)) writer.at(-opening.at * M, -opening.sill * M, 0, () => laySill(mason, opening, swing.face));
    drawWindowPane(writer, w, h, isOpen, (hashText(buildOpeningKey(node.id, opening.id)) % 997) / 997);
    drawShutters(writer, w, h, thickness, swing.face, dice);
    return;
  }
  if (opening.sill < 50) {
    writer.use({ layer: "slate" });
    writer.box([0, 0.005, 0], [w, 0.03, thickness + 0.16], 0.01);
  }
  if (opening.kind === "door") drawDoorLeaf(writer, buildOpeningKey(node.id, opening.id), w, h, thickness, swing, isOpen, dice);
}

function drawTimberFraming(writer: MeshWriter, { kind, width, height }: WallOpening, thickness: number, dice: Dice) {
  const [w, h, wide, deep] = [width * M, height * M, 0.12, thickness + 0.12];
  writer.use({ layer: "darkwood", tint: varyTint(dice, 0.1) });
  writer.box([0, h + wide / 2 - 0.02, 0], [w + wide * 2.4, wide, deep], 0.025);
  for (const side of [-1, 1]) writer.box([side * (w / 2 + wide / 2 - 0.03), h / 2, 0], [wide, h, deep], 0.025);
  if (kind === "window") writer.box([0, WINDOW_SILL_RISE - 0.05, 0], [w + 0.35, 0.1, thickness + 0.28], 0.025);
}

/// Колір скла несе не фарбу, а місце на шибці й власну вдачу вікна: усе інше робить шейдер. Кодування кольору — корінь із чверті.
const placeOnPane = (across: number, up: number, mood: number): Tint => [4 * across ** 2, 4 * up ** 2, 4 * mood ** 2];

function drawWindowPane(writer: MeshWriter, w: number, h: number, isOpen: boolean, mood: number) {
  const drawSash = (width: number) => {
    writer.use({ layer: "darkwood" });
    for (const side of [-1, 1]) {
      writer.box([side * (width / 2 - 0.025), h / 2, 0], [0.05, h, 0.06], 0.01);
      writer.box([0, h / 2 + side * (h / 2 - 0.025), 0], [width, 0.05, 0.06], 0.01);
    }
    writer.box([0, h * 0.55, 0], [width, 0.03, 0.045], 0.006);
    writer.use({ layer: "glass", glow: 1 });
    const x = width / 2 - 0.04;
    for (const side of [-1, 1]) {
      const z = side * 0.006;
      writer.quad([-x * side, 0.04, z], [x * side, 0.04, z], [x * side, h - 0.04, z], [-x * side, h - 0.04, z], { tints: [placeOnPane(0, 0, mood), placeOnPane(1, 0, mood), placeOnPane(1, 1, mood), placeOnPane(0, 1, mood)] });
    }
  };
  for (const side of [-1, 1]) writer.at(side * (w / 2), 0, 0, () => writer.at(-side * (w / 4), 0, 0, () => drawSash(w / 2)), isOpen ? side * 1.9 : 0);
}

function drawShutters(writer: MeshWriter, w: number, h: number, thickness: number, face: number, dice: Dice) {
  for (const side of [-1, 1])
    writer.at(side * (w / 2 + 0.14), 0, face * (thickness / 2 + 0.11), () => {
      writer.use({ layer: "planks", tint: mixTint([0.55, 0.62, 0.6], dice.between(0.85, 1.1)) });
      writer.box([side * w * 0.24, h / 2, 0], [w * 0.47, h, 0.04], 0.01);
      writer.use(FITTINGS);
      for (const y of [0.2, 0.8]) writer.box([side * w * 0.2, h * y, face * 0.026], [w * 0.4, 0.05, 0.012], 0);
    }, side * face * -dice.between(0.05, 0.3));
}

const OUTWARD: DoorSwing = { face: 1, hinges: [-1] };
const DOOR_HINGE = { out: 0.04, back: 0.09, turn: toRadians(175) };

/// Завіси винесено за грань стіни: зачинене полотно стоїть у прорізі, відчинене лягає на мур, минаючи наличник і цоколь.
function drawDoorLeaf(frame: MeshWriter, key: string, w: number, h: number, thickness: number, { face, hinges }: DoorSwing, isOpen: boolean, dice: Dice) {
  const leafWidth = w / hinges.length + 0.02;
  hinges.forEach((side, leaf) => {
    frame.leaf(`${key}:${leaf}`, side * (w / 2 + 0.02), 0, face * (thickness / 2 + DOOR_HINGE.out), "y", isOpen ? side * face * DOOR_HINGE.turn : 0, (writer) => {
      const middle = -face * DOOR_HINGE.back;
      const boards = Math.max(3, Math.round(leafWidth / 0.21));
      for (let index = 0; index < boards; index += 1) {
        writer.use({ layer: "darkwood", tint: mixTint([1.5, 1.4, 1.3], dice.between(0.85, 1.15)) });
        writer.at(-side * ((leafWidth * (index + 0.5)) / boards), h / 2, middle + dice.between(-0.004, 0.004), () => writer.box([0, 0, 0], [leafWidth / boards - 0.006, h - 0.03, 0.06], 0.008));
      }
      writer.use(FITTINGS);
      for (const y of [0.16, 0.5, 0.84]) for (const way of [-1, 1]) writer.box([-side * leafWidth * 0.42, h * y, middle + way * 0.04], [leafWidth * 0.8, 0.07, 0.016], 0.004);
      for (const way of [-1, 1]) writer.at(-side * (leafWidth - 0.14), h * 0.46, middle + way * 0.075, () => writer.lathe([[0.02, -0.07], [0.034, -0.04], [0.034, 0.04], [0.02, 0.07]], 6));
    });
  });
}

export function drawStairs(writer: MeshWriter, node: StairsNode) {
  const { flights, landing } = buildStairParts(node);
  const dice = createDice(hashText(node.id));
  for (const flight of flights) {
    const [width, rise, run] = [flight.width * M, flight.rise * M, flight.run * M];
    const steps = Math.max(2, Math.round(rise / 0.19));
    writer.at(flight.from[0] * M, flight.from[1] * M, flight.from[2] * M, () => {
      for (let step = 0; step < steps; step += 1) {
        const [y, z] = [(rise * (step + 1)) / steps, (run * (step + 0.5)) / steps];
        writer.use({ layer: node.material, tint: varyTint(dice) });
        if (node.isSolid) writer.box([0, (y - flight.from[1] * M) / 2, z], [width, y + flight.from[1] * M, run / steps + 0.01], 0.015);
        else writer.box([0, y - 0.03, z], [width - 0.06, 0.06, run / steps + 0.04], 0.012);
      }
      if (!node.isSolid) {
        writer.use({ layer: "darkwood" });
        for (const side of [-1, 1]) writer.beam([side * (width / 2 - 0.04), -0.02, 0], [side * (width / 2 - 0.04), rise - 0.1, run], 0.08, 0.3);
      }
      if (node.rail) drawStairRail(writer, width, rise, run, steps);
    }, toRadians(flight.yaw));
  }
  if (!landing) return;
  const [x, y, z] = landing.center.map((value) => value * M);
  const side = landing.side * M;
  writer.use({ layer: node.material });
  if (node.isSolid) return writer.box([x, y / 2, z], [side, y, side], 0.02);
  writer.box([x, y - 0.04, z], [side, 0.08, side], 0.015);
  writer.use({ layer: "darkwood" });
  for (const [dx, dz] of [[-1, -1], [1, -1], [1, 1], [-1, 1]]) writer.box([x + dx * (side / 2 - 0.08), y / 2, z + dz * (side / 2 - 0.08)], [0.14, y, 0.14], 0.02);
}

function drawStairRail(writer: MeshWriter, width: number, rise: number, run: number, steps: number) {
  for (const side of [-1, 1]) {
    writer.use({ layer: "darkwood" });
    writer.beam([side * (width / 2 - 0.04), 0.95, 0.05], [side * (width / 2 - 0.04), rise + 0.95, run], 0.08, 0.08);
    for (let step = 0; step <= steps; step += 2) writer.box([side * (width / 2 - 0.04), (rise * step) / steps + 0.47, (run * step) / steps], [0.045, 0.96, 0.045], 0.008);
  }
}

export function drawLadder(writer: MeshWriter, node: LadderNode) {
  const [width, height] = [node.size[0] * M, node.size[1] * M];
  writer.use({ layer: "darkwood", tint: [1.3, 1.25, 1.2] });
  for (const side of [-1, 1]) writer.beam([side * (width / 2 - 0.04), 0, 0.1], [side * (width / 2 - 0.05), height + 0.9, -0.12], 0.075, 0.09);
  writer.use({ layer: "timber" });
  for (let y = 0.25; y < height + 0.7; y += 0.3) writer.tube([[-width / 2 + 0.03, y, 0.1 - (y / (height + 0.9)) * 0.22], [width / 2 - 0.03, y, 0.1 - (y / (height + 0.9)) * 0.22]], [0.024], 6);
}

export function drawHatch(frame: MeshWriter, node: HatchNode, runtime: WorldRuntime) {
  const [width, thickness, depth] = node.size.map((size) => size * M);
  const isOpen = isHatchOpen(node, runtime);
  frame.leaf(node.id, -width / 2, 0, 0, "z", isOpen ? 1.85 : 0, (writer) => {
    const boards = 6;
    for (let index = 0; index < boards; index += 1) {
      writer.use({ layer: node.material, tint: mixTint(WHITE, 0.9 + (index % 3) * 0.12) });
      writer.box([width / 2, -thickness / 2 + 0.01, -depth / 2 + (depth * (index + 0.5)) / boards], [width - 0.02, thickness * 0.8, depth / boards - 0.008], 0.01);
    }
    writer.use(FITTINGS);
    for (const side of [-0.3, 0.3]) writer.box([width * 0.45, 0.012, depth * side], [width * 0.85, 0.014, 0.07], 0);
    writer.at(width * 0.86, 0.03, 0, () => writer.tube(Array.from({ length: 9 }, (_, index) => [Math.cos((index / 8) * 6.283) * 0.07, 0, Math.sin((index / 8) * 6.283) * 0.07] as const), [0.012], 5));
  });
}

export function drawBlock(writer: MeshWriter, node: BlockNode) {
  const [width, height, depth] = node.size.map((size) => size * M);
  const dice = createDice(hashText(node.id));
  writer.use({ layer: node.material, tint: varyTint(dice, 0.06), moss: isWooden(node.material) || isMetal(node.material) ? 0 : 0.35 });
  if (node.shape === "box") return writer.box([0, height / 2, 0], [width, height, depth], Math.min(0.05, width * 0.08));
  if (node.shape === "round") return writer.lathe([[0, 0], [width / 2 + 0.02, 0], [width / 2 + 0.02, 0.12], [width / 2, 0.16], [width / 2 - 0.01, height - 0.04], [width / 2 - 0.05, height], [0, height]], 24);
  if (node.shape === "cone") return writer.lathe([[0, 0], [width / 2, 0], [width / 3.1, height * 0.38], [width / 7, height * 0.78], [0.01, height]], 14, { wobble: (angle, y) => 1 + Math.sin(angle * 3 + y * 5) * 0.09 });
  if (node.shape === "rock") return writer.boulder([0, height * 0.42, 0], [width, height * 1.18, depth], dice, 3);
  const [x, z] = [width / 2, depth / 2];
  writer.quad([-x, 0, -z], [-x, height, z], [x, height, z], [x, 0, -z]);
  writer.quad([-x, 0, z], [x, 0, z], [x, height, z], [-x, height, z]);
  writer.triangle([x, 0, z], [x, 0, -z], [x, height, z]);
  writer.triangle([-x, 0, -z], [-x, 0, z], [-x, height, z]);
}
