import { splitWallByOpenings, type WallPiece } from "@/rules/world3d/solids";
import { findStepTop, listWallSteps, type WallStep } from "@/rules/world3d/broken-top";
import type { WallNode } from "@/rules/world3d/nodes";
import { createDice, hashText, mixTint, type Dice, type MeshWriter, type Tint } from "./mesh-writer";
import type { WallEnd, WallSite } from "./wall-site";

const M = 0.001;
const COURSE = 0.28;
/// Паз між колодами: яка частка товщини лишається там, де вони лежать одна на одній.
const GROOVE = 0.45;
const GROOVE_ANGLE = Math.acos(GROOVE);
const OVERHANG = 0.2;
const RING_WOOD: Tint = [1.45, 1.22, 0.95];

type LogWall = Pick<WallNode, "id" | "yaw" | "size">;
type Log = { middle: number; bottom: number; top: number; tone: Tint; swell: number; taper: number; shift: number; wear?: LogWear };
/// Руїна сіра від дощу, темна й мохната знизу. openSides — боки під небом.
type LogWear = { openSides: readonly number[] };
type Bend = { y: number; depth: number; normal: readonly [y: number, z: number]; shade: number; along: number };

/// Сусідні стіни рубають зі зсувом на пів колоди. Зсув бере напрям стіни, тож на розі він завжди різний.
const isRaised = (yaw: number) => ((Math.round(yaw) % 180) + 180) % 180 >= 90;

export function listLogs({ id, yaw, size }: LogWall, peak = 0): Log[] {
  const height = size[1] * M;
  const course = height / Math.max(1, Math.round(height / COURSE));
  const start = isRaised(yaw) ? -course / 2 : 0;
  const dice = createDice(hashText(`${id}:logs`));
  const logs: Log[] = [];
  for (let low = start; low < height + peak - 0.01; low += course)
    logs.push({ middle: low + course / 2, bottom: Math.max(0, low), top: Math.min(height + peak, low + course), tone: mixTint([1, dice.between(0.94, 1), dice.between(0.84, 0.98)], dice.between(0.78, 1.06)), swell: dice.between(0.9, 1), taper: dice.between(-0.09, 0.09), shift: dice.roll() * 5 });
  return logs;
}

/// Стіна з круглих колод: видно лише боки, пази й випуски з кільцями, схованих граней немає.
export function layLogs(writer: MeshWriter, node: WallNode, { ends, openSides }: Pick<WallSite, "ends" | "openSides">) {
  const wall = node.size[1] * M;
  const gable = (node.gable ?? 0) * M;
  const wear = node.top === "broken" ? { openSides } : undefined;
  const logs = listLogs(node, gable).map((log) => ({ ...log, wear }));
  const pieces = splitWallByOpenings(node);
  logs.forEach((log) => pieces.forEach((piece) => layLogPiece(writer, node, log, piece, ends)));
  for (const { x, width, bottom, top } of pieces) writer.lid(x * M, 0, width * M, node.size[2] * M * 0.96, bottom * M, top * M);
  if (gable) logs.filter(({ top }) => top > wall).forEach((log) => layGableLog(writer, node, log, wall, gable));
  const steps = listWallSteps(node);
  ends.forEach((end, index) => layLogEnds(writer, node, logs, findStepTop(steps, (index ? 1 : -1) * node.size[0] / 2) * M, end, index ? 1 : -1));
  steps.slice(1).forEach((step, index) => layBrokenLogs(writer, node, logs, steps[index], step));
  if (wear) layLooseLog(writer, node, steps, logs[0]);
}

/// Зламані колоди стирчать над нижчим щаблем, кожна на свою довжину.
function layBrokenLogs(writer: MeshWriter, node: WallNode, logs: readonly Log[], left: WallStep, right: WallStep) {
  const [side, low, high] = left.top > right.top ? [1, right.top, left.top] as const : [-1, left.top, right.top] as const;
  const dice = createDice(hashText(`${node.id}:${right.from}:broken`));
  for (const log of logs.filter(({ bottom, top }) => top > low * M + 0.03 && bottom < high * M - 0.03)) {
    const whole = { ...log, bottom: Math.max(log.bottom, low * M), top: Math.min(log.top, high * M) };
    /// Колода, що лежить на щаблі, тримається довша; решту видно короткими обламками.
    const longest = log.middle - low * M < 0.3 ? 0.95 : 0.42;
    layLogTip(writer, whole, side, side * right.from * M - 0.02, side * right.from * M + 0.05 + longest * dice.roll() ** 1.4, (node.size[2] * M / 2) * log.swell * 0.97, dice);
  }
}

/// Одна колода зʼїхала: лежить упоперек свого місця, і кінець звисає за стіну.
function layLooseLog(writer: MeshWriter, node: WallNode, steps: readonly WallStep[], log: Log) {
  const dice = createDice(hashText(`${node.id}:loose`));
  const highest = Math.max(...steps.map(({ top }) => top));
  const bed = steps.filter(({ top }) => top < highest).sort((left, right) => right.to - right.from - (left.to - left.from))[0];
  if (!bed) return;
  const [half, radius] = [Math.min(1.1, Math.max(0.5, ((bed.to - bed.from) / 2) * M)), (node.size[2] * M) / 2 * 0.8];
  const lying = { ...log, middle: 0, bottom: -radius, top: radius, tone: mixTint(log.tone, 0.95) };
  writer.at(((bed.from + bed.to) / 2) * M, bed.top * M + radius * 1.05, 0, () => { for (const side of [1, -1] as const) layLogTip(writer, lying, side, -0.01, half * dice.between(0.85, 1.05), radius, dice); }, dice.between(0.14, 0.26) * (dice.roll() < 0.5 ? 1 : -1), 0, dice.between(-0.09, 0.09));
}

/// Таємні двері мають лишатися тими самими колодами, що й стіна довкола.
export function layLogPatch(writer: MeshWriter, node: WallNode, patch: WallPiece) {
  listLogs(node).forEach((log) => layLogPiece(writer, node, log, patch, ["joined", "joined"]));
}

function layLogPiece(writer: MeshWriter, node: WallNode, log: Log, piece: WallPiece, ends: readonly [WallEnd, WallEnd]) {
  const [bottom, top] = [Math.max(log.bottom, piece.bottom * M), Math.min(log.top, piece.top * M)];
  if (top - bottom < 0.002) return;
  const [left, right] = [-1, 1].map((side, index) => {
    const edge = (piece.x + (side * piece.width) / 2) * M;
    const isTip = Math.abs(edge - side * node.size[0] * M / 2) < 0.002;
    return isTip ? edge + side * findNotch(ends[index]) : edge;
  });
  const bends = bendLog(log, node.size[2] * M / 2, bottom, top, writer.isLight);
  sweepLog(writer, log, bends, node.size[0] * M, () => [left, right]);
  const last = bends[bends.length - 1];
  if (Math.abs(top - findStepTop(listWallSteps(node), piece.x) * M) > 0.002 || node.gable) return;
  writer.quad([left, top, last.depth], [right, top, last.depth], [right, top, -last.depth], [left, top, -last.depth]);
}

/// Колода доходить до осі сусідньої стіни: далі вона вже лежить у чужому пазі й видна звідусіль.
const findNotch = (end: WallEnd) => (typeof end === "object" ? (end.reach - end.width / 2) * M : 0);

function layGableLog(writer: MeshWriter, node: WallNode, log: Log, wall: number, gable: number) {
  const half = node.size[0] * M / 2;
  const reachAt = (y: number) => half * Math.max(0, 1 - (y - wall) / gable);
  sweepLog(writer, log, bendLog(log, node.size[2] * M / 2, Math.max(log.bottom, wall), log.top, writer.isLight), half * 2, (y) => [-reachAt(y), reachAt(y)]);
}

function bendLog({ middle, bottom: low, top: high, swell }: Log, thick: number, bottom: number, top: number, isLight: boolean): Bend[] {
  const tall = findHalfHeight(high, low, middle) / Math.sin(GROOVE_ANGLE);
  const [from, to] = [bottom, top].map((y) => Math.asin(Math.min(1, Math.max(-1, (y - middle) / tall))));
  const steps = Math.max(1, Math.round(((to - from) / (GROOVE_ANGLE * 2)) * (isLight ? 3 : 6)));
  return Array.from({ length: steps + 1 }, (_, step) => {
    const angle = from + ((to - from) * step) / steps;
    const bulge = Math.max(0, (Math.cos(angle) - GROOVE) / (1 - GROOVE));
    return { y: middle + Math.sin(angle) * tall, depth: thick * (GROOVE + (swell - GROOVE) * bulge), normal: [Math.sin(angle), Math.cos(angle)], shade: 0.34 + 0.66 * Math.min(1, bulge * 1.9), along: angle * thick };
  });
}

/// Крайні колоди обрізано знизу чи згори, але кривина в них та сама, що й у цілих.
const findHalfHeight = (high: number, low: number, middle: number) => Math.max(high - middle, middle - low);

const readDamp = (y: number) => Math.max(0, 1 - Math.max(0, y) / 0.95);
const weather = (tone: Tint, y: number): Tint => { const grey = (tone[0] + tone[1] + tone[2]) / 3; return [0.8, 0.94, 1.12].map((cool, index) => (tone[index] * 0.2 + grey * 0.8) * cool * (0.86 - 0.42 * readDamp(y))) as unknown as Tint; };

function sweepLog(writer: MeshWriter, { tone, taper, shift, wear }: Log, bends: readonly Bend[], length: number, findSpan: (y: number) => readonly number[]) {
  writer.use({ layer: "timber" });
  for (const side of [1, -1]) for (let at = 1; at < bends.length; at += 1) {
    const [low, high] = [bends[at - 1], bends[at]];
    const corners = [[low, 0], [low, 1], [high, 1], [high, 0]].map(([bend, tip]) => ({ bend: bend as Bend, x: findSpan((bend as Bend).y)[side > 0 ? (tip as number) : 1 - (tip as number)] }));
    const [a, b, c, d] = corners.map(({ bend, x }): [number, number, number] => [x, bend.y, side * bend.depth * (1 + (taper * x) / length)]);
    const [na, nb, nc, nd] = corners.map(({ bend }): [number, number, number] => [0, bend.normal[0], side * bend.normal[1]]);
    writer.quad(a, b, c, d, { normals: [na, nb, nc, nd], uvs: corners.map(({ bend, x }) => [x + shift, bend.along + shift * 1.7 + side * 0.4]), tints: corners.map(({ bend }) => mixTint(wear ? weather(tone, bend.y) : tone, bend.shade)), moss: wear?.openSides.includes(side) ? corners.map(({ bend }) => 0.03 + 0.6 * readDamp(bend.y)) : undefined });
  }
}

function layLogEnds(writer: MeshWriter, node: WallNode, logs: readonly Log[], high: number, end: WallEnd, side: 1 | -1) {
  if (end === "joined") return;
  const [half, thick] = [node.size[0] * M / 2, node.size[2] * M / 2];
  const from = half + findNotch(end);
  const isCorner = typeof end === "object";
  const dice = createDice(hashText(`${node.id}:${side}:ends`));
  const reach = isCorner ? half + end.reach * M + OVERHANG : half + 0.02;
  logs.filter(({ bottom }) => bottom < high - 0.05).forEach((log) => layLogTip(writer, log, side, isCorner ? from : half - 0.12, reach + dice.between(-0.035, 0.035), thick * log.swell * 0.97));
  if (isCorner) return writer.lid(side * (from + reach) / 2, 0, reach - from, thick * 1.8, 0, high);
  /// Вільний торець: у пази між колами не має бути видно порожнечі.
  writer.use({ layer: "darkwood", tint: [0.5, 0.5, 0.5] });
  const deep = thick * GROOVE * 1.15;
  writer.quad([side * half, 0, side * deep], [side * half, 0, -side * deep], [side * half, high, -side * deep], [side * half, high, side * deep]);
}

/// torn — кости злому: кінець навскіс і з тріскою, а не спиляний.
function layLogTip(writer: MeshWriter, { middle, bottom, top, tone, shift, wear }: Log, side: 1 | -1, from: number, to: number, radius: number, torn?: Dice) {
  const steps = writer.isLight ? 8 : 12;
  const tall = findHalfHeight(top, bottom, middle);
  const [lean, slant] = torn ? [torn.roll() * Math.PI * 2, torn.between(0.05, 0.22)] : [0, 0];
  const tears = Array.from({ length: steps }, () => (torn ? torn.between(-0.05, 0.05) : 0));
  const [wood, core] = [wear ? weather(tone, middle) : mixTint(tone, 0.8), wear ? weather(RING_WOOD, middle + 0.4) : RING_WOOD];
  const rim = Array.from({ length: steps + 1 }, (_, step) => {
    const angle = ((step + 0.5) / steps) * Math.PI * 2;
    return { y: Math.min(top, Math.max(bottom, middle + Math.sin(angle) * tall)), z: Math.cos(angle) * radius, normal: [0, Math.sin(angle), Math.cos(angle)] as [number, number, number], along: angle * radius, to: Math.max(from, to + Math.sin(angle + lean) * slant + tears[step % steps]) };
  });
  for (let step = 0; step < steps; step += 1) {
    const [near, far] = side > 0 ? [rim[step + 1], rim[step]] : [rim[step], rim[step + 1]];
    writer.use({ layer: "timber", tint: wood });
    writer.quad([side * from, near.y, near.z], [side * from, far.y, far.z], [side * far.to, far.y, far.z], [side * near.to, near.y, near.z], { normals: [near.normal, far.normal, far.normal, near.normal], uvs: [[from + shift, near.along], [from + shift, far.along], [to + shift, far.along], [to + shift, near.along]] });
    writer.use({ layer: "timber", tint: core });
    /// Волокна на торці лягають довкола серцевини: виходять річні кільця.
    writer.triangle([side * to, middle, 0], [side * near.to, near.y, near.z], [side * far.to, far.y, far.z], [[shift + near.along * 0.2, shift], [shift + near.along * 0.2, shift + radius * 2.4], [shift + far.along * 0.2, shift + radius * 2.4]]);
  }
}
