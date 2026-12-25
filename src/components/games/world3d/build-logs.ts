import { splitWallByOpenings, type WallPiece } from "@/rules/world3d/solids";
import type { WallNode } from "@/rules/world3d/nodes";
import { createDice, hashText, mixTint, type MeshWriter, type Tint } from "./mesh-writer";
import type { WallEnd } from "./wall-site";

const M = 0.001;
const COURSE = 0.28;
/// Паз між колодами: яка частка товщини лишається там, де вони лежать одна на одній.
const GROOVE = 0.45;
const GROOVE_ANGLE = Math.acos(GROOVE);
const OVERHANG = 0.2;
const RING_WOOD: Tint = [1.45, 1.22, 0.95];

type LogWall = Pick<WallNode, "id" | "yaw" | "size">;
type Log = { middle: number; bottom: number; top: number; tone: Tint; swell: number; taper: number; shift: number };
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
export function layLogs(writer: MeshWriter, node: WallNode, ends: readonly [WallEnd, WallEnd]) {
  const wall = node.size[1] * M;
  const gable = (node.gable ?? 0) * M;
  const logs = listLogs(node, gable);
  const pieces = splitWallByOpenings(node);
  logs.forEach((log) => pieces.forEach((piece) => layLogPiece(writer, node, log, piece, ends)));
  for (const { x, width, bottom, top } of pieces) writer.lid(x * M, 0, width * M, node.size[2] * M * 0.96, bottom * M, top * M);
  if (gable) logs.filter(({ top }) => top > wall).forEach((log) => layGableLog(writer, node, log, wall, gable));
  ends.forEach((end, index) => layLogEnds(writer, node, logs.filter(({ bottom }) => bottom < wall - 0.05), end, index ? 1 : -1));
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
  if (Math.abs(top - node.size[1] * M) > 0.002 || node.gable) return;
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

function sweepLog(writer: MeshWriter, { tone, taper, shift }: Log, bends: readonly Bend[], length: number, findSpan: (y: number) => readonly number[]) {
  writer.use({ layer: "timber" });
  for (const side of [1, -1]) for (let at = 1; at < bends.length; at += 1) {
    const [low, high] = [bends[at - 1], bends[at]];
    const corners = [[low, 0], [low, 1], [high, 1], [high, 0]].map(([bend, tip]) => ({ bend: bend as Bend, x: findSpan((bend as Bend).y)[side > 0 ? (tip as number) : 1 - (tip as number)] }));
    const [a, b, c, d] = corners.map(({ bend, x }): [number, number, number] => [x, bend.y, side * bend.depth * (1 + (taper * x) / length)]);
    const [na, nb, nc, nd] = corners.map(({ bend }): [number, number, number] => [0, bend.normal[0], side * bend.normal[1]]);
    writer.quad(a, b, c, d, { normals: [na, nb, nc, nd], uvs: corners.map(({ bend, x }) => [x + shift, bend.along + shift * 1.7 + side * 0.4]), tints: corners.map(({ bend }) => mixTint(tone, bend.shade)) });
  }
}

function layLogEnds(writer: MeshWriter, node: WallNode, logs: readonly Log[], end: WallEnd, side: 1 | -1) {
  if (end === "joined") return;
  const [half, thick] = [node.size[0] * M / 2, node.size[2] * M / 2];
  const from = half + findNotch(end);
  const isCorner = typeof end === "object";
  const dice = createDice(hashText(`${node.id}:${side}:ends`));
  const reach = isCorner ? half + end.reach * M + OVERHANG : half + 0.02;
  logs.forEach((log) => layLogTip(writer, log, side, isCorner ? from : half - 0.12, reach + dice.between(-0.035, 0.035), thick * log.swell * 0.97));
  if (isCorner) return writer.lid(side * (from + reach) / 2, 0, reach - from, thick * 1.8, 0, node.size[1] * M);
  /// Вільний торець: у пази між колами не має бути видно порожнечі.
  writer.use({ layer: "darkwood", tint: [0.5, 0.5, 0.5] });
  const [deep, high] = [thick * GROOVE * 1.15, node.size[1] * M];
  writer.quad([side * half, 0, side * deep], [side * half, 0, -side * deep], [side * half, high, -side * deep], [side * half, high, side * deep]);
}

function layLogTip(writer: MeshWriter, { middle, bottom, top, tone, shift }: Log, side: 1 | -1, from: number, to: number, radius: number) {
  const steps = writer.isLight ? 8 : 12;
  const tall = findHalfHeight(top, bottom, middle);
  const rim = Array.from({ length: steps + 1 }, (_, step) => {
    const angle = ((step + 0.5) / steps) * Math.PI * 2;
    return { y: Math.min(top, Math.max(bottom, middle + Math.sin(angle) * tall)), z: Math.cos(angle) * radius, normal: [0, Math.sin(angle), Math.cos(angle)] as [number, number, number], along: angle * radius };
  });
  for (let step = 0; step < steps; step += 1) {
    const [near, far] = side > 0 ? [rim[step + 1], rim[step]] : [rim[step], rim[step + 1]];
    writer.use({ layer: "timber", tint: mixTint(tone, 0.8) });
    writer.quad([side * from, near.y, near.z], [side * from, far.y, far.z], [side * to, far.y, far.z], [side * to, near.y, near.z], { normals: [near.normal, far.normal, far.normal, near.normal], uvs: [[from + shift, near.along], [from + shift, far.along], [to + shift, far.along], [to + shift, near.along]] });
    writer.use({ layer: "timber", tint: RING_WOOD });
    /// Волокна на торці лягають довкола серцевини: виходять річні кільця.
    writer.triangle([side * to, middle, 0], [side * to, near.y, near.z], [side * to, far.y, far.z], [[shift + near.along * 0.2, shift], [shift + near.along * 0.2, shift + radius * 2.4], [shift + far.along * 0.2, shift + radius * 2.4]]);
  }
}
