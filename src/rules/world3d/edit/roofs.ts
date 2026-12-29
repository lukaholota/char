import type { BlockNode, RoofNode, WallNode, WorldMaterial, WorldNode } from "../nodes";
import { placeLocal, rotateFlat, roundVec, type Vec3Mm } from "../units";
import { findTopWalls, growZone, isInterior, isLeanTo, isRoofEnd, listGroup, ROOF_END, topOf, ZONE_BELOW_MM } from "./building";
import { listChimneyRoofs, moveChimneys, raiseChimneys } from "./chimney";
import { joinEdits, type MakeId, type NodeEdits } from "./document";
import { planRoof, type RoofLayout, type RoofPart } from "./roof-plan";
import { findWallEnds } from "./snap";
import { moveWallEnd } from "./walls";

/// Від площини схилу до споду намальованих дощок, упоперек схилу. Трохи менше за справжні 115 мм: дошки тонуть у стіні, і щілини нема.
const ROOF_BODY_MM = 100;
const LEAST_GABLE_MM = 100;
/// Стіна під торцем може бути на товщину сусідніх довша чи коротша за проліт.
const END_GAP_MM = 700;
const HIP_TUCK_MM = 50;
const LEAST_SHIFT_MM = 20;
/// Край крила ховається в товщі головного фронтону й не пробиває його лицьового боку.
const GABLE_TUCK_MM = 200;

export type RoofPlan = { shape: RoofNode["shape"]; material: WorldMaterial; rise: number; overhang: number };
/// Дахи однаково круті, тож у крила підйом менший: slope — підйом на міліметр від звису до хребта, thickness — товща даху по вертикалі.
type RoofSet = RoofPlan & { group: string; top: number; drop: number; slope: number; thickness: number; layout: RoofLayout };

const VAULT_MATERIALS: readonly WorldMaterial[] = ["fieldstone", "ashlar", "cobble", "slate", "brick", "plaster", "rock", "ice", "salt", "crystal"];
/// Склепіння буває лише камʼяне: з іншим матеріалом воно стає чотирисхилим дахом.
export const fitRoofShape = (shape: RoofNode["shape"], material: WorldMaterial): RoofNode["shape"] => (shape === "vault" && !VAULT_MATERIALS.includes(material) ? "hip" : shape);

/// Дах самого дому: навіс при стіні не рахується, а з крил більша головна частина.
export function findHouseRoof(nodes: readonly WorldNode[], group: string | null): RoofNode | null {
  const roofs = nodes.filter((node): node is RoofNode => node.kind === "roof" && node.group === group && !isLeanTo(node));
  return roofs.sort((one, other) => other.size[0] * other.size[2] - one.size[0] * one.size[2])[0] ?? null;
}

const NEEDS_BOX: readonly RoofNode["shape"][] = ["shed", "vault"];
const NOT_BOX = "Односхилий дах і склепіння лягають лише на прямокутний план. Для цього дому візьміть двосхилий чи чотирисхилий або зробіть замість нього дві прямокутні будівлі поруч.";
const NOT_CAVE = "Склепіння — камʼяна стеля печери чи підземелля, на деревʼяних і тинькованих стінах воно не тримається. Змініть матеріал стін або візьміть інший дах.";

/// Чому над цією будівлею такого даху не буде; null — можна класти.
export function findRoofTrouble(nodes: readonly WorldNode[], group: string, shape: RoofNode["shape"]): string | null {
  const walls = findTopWalls(nodes, group);
  if (!walls.length) return "Дах тримається на стінах, а в цієї будівлі їх немає.";
  const layout = planRoof(walls);
  if (!layout) return "Контур заскладний для одного даху. Розділіть будівлю на простіші частини й накрийте кожну окремо.";
  if (NEEDS_BOX.includes(shape) && layout.parts.length > 1) return NOT_BOX;
  return shape === "vault" && walls.some(({ material }) => material === "plaster" || !VAULT_MATERIALS.includes(material)) ? NOT_CAVE : null;
}

/// Дах сідає на верхні стіни й повторює їхній контур, а торці під ним закриваються.
export function buildRoofOver(nodes: readonly WorldNode[], group: string, wish: RoofPlan, makeId: MakeId): NodeEdits | null {
  /// Край склепіння лежить на стіні, тож звису немає: з ним між стіною й дахом світилася б щілина. Хвилю краю доводить до стіни сам малюнок (draw-vault).
  const plan = wish.shape === "vault" ? { ...wish, overhang: 0 } : wish;
  if (findRoofTrouble(nodes, group, plan.shape)) return null;
  const found = findTopWalls(nodes, group);
  const layout = planRoof(found)!;
  const walls = plan.shape === "gable" ? centerEnds(found, layout) : found;
  const span = layout.parts[0].span;
  const slope = plan.rise / (plan.shape === "shed" ? span + plan.overhang * 2 : span / 2 + plan.overhang);
  const thickness = Math.round(ROOF_BODY_MM * Math.hypot(1, slope));
  const set: RoofSet = { ...plan, group, layout, slope, thickness, top: topOf(walls[0]), drop: Math.max(0, Math.round(slope * plan.overhang - thickness)) };
  const roofs = layout.parts.map((part) => buildRoof(set, part, makeId));
  const inner = layout.parts.flatMap((part, index) => { const reach = findInnerReach(set, part); return reach === null ? [] : [splitWing(set, part, roofs, index, reach, makeId)]; });
  const longest = walls.reduce((best, wall) => (wall.size[0] > best.size[0] ? wall : best));
  const { ends, blocks } = plan.shape === "gable" ? closeGables(set, walls, roofs, longest, makeId) : { ends: [], blocks: plan.shape === "shed" ? closeShed(set, roofs[0], longest, makeId) : [] };
  const bare = walls.filter((wall) => (wall.gable || !nodes.includes(wall)) && !ends.some(({ id }) => id === wall.id)).map(({ gable: _, ...wall }) => wall);
  const old = listGroup(nodes, group).filter((node) => (node.kind === "roof" || isRoofEnd(node)) && !isLeanTo(node) && [roofs[0].at[1], set.top].some((y) => Math.abs(node.at[1] - y) < 2000));
  const zones = listGroup(nodes, group).filter(isInterior).map((zone) => growZone(zone, zone.at[1] + ZONE_BELOW_MM, roofs[0].at[1] + plan.rise));
  const [before, after] = [old, [...roofs, ...inner]].map(listChimneyRoofs);
  /// Димар зʼявляється лише з першим дахом: прибраний майстром не повертається.
  const chimneys = old.length ? moveChimneys(nodes, before, after) : { put: raiseChimneys(nodes, nodes, after, makeId), remove: [] };
  return { put: [...roofs, ...inner, ...ends, ...bare, ...blocks, ...zones, ...chimneys.put], remove: [...old.map(({ id }) => id), ...chimneys.remove] };
}

function buildRoof({ layout, shape, material, overhang, slope, rise, top, drop, group }: RoofSet, part: RoofPart, makeId: MakeId): RoofNode {
  /// Вальмове крило заходить за головний хребет: інакше його внутрішній схил лишив би западину.
  const inner = shape === "hip" ? part.span / 2 + overhang - HIP_TUCK_MM : 0;
  const [before, after] = part.open.map((isOpen) => (isOpen ? overhang : inner));
  const shift = (after - before) / 2;
  const at = placeInPlan(layout, part, shift, 0);
  const isMain = part === layout.parts[0];
  return {
    id: makeId("roof"), kind: "roof", at: roundVec([at[0], top - drop, at[1]]), yaw: findRidgeYaw(layout, part),
    size: [Math.round(part.length + before + after), isMain ? rise : Math.round(slope * (part.span / 2 + overhang)), Math.round(part.span + overhang * 2)], material, shape, name: isMain ? "Дах" : "Дах крила", group,
  };
}

/// Крило врівень із торцем головної частини: над головним дахом його звис вилазив би з фронтону. null — звису ніщо не заважає.
function findInnerReach({ layout, shape, overhang }: RoofSet, part: RoofPart): number | null {
  const [main] = layout.parts;
  if (shape !== "gable" || part.isAlongX === main.isAlongX) return null;
  const aside = main.isAlongX ? part.x - main.x : part.z - main.z;
  const reach = main.length / 2 - Math.abs(aside) - part.span / 2 - GABLE_TUCK_MM;
  return reach < overhang ? reach : null;
}

/// Те саме крило двома шматками з одного схилу: зовнішній спиняється на стіні головної частини, внутрішній, вужчий, іде до її хребта.
function splitWing(set: RoofSet, part: RoofPart, roofs: RoofNode[], index: number, reach: number, makeId: MakeId): RoofNode {
  const { layout, overhang, slope } = set;
  const [whole, inside] = [roofs[index], layout.parts[0].span / 2];
  const out = part.open[0] ? -1 : 1;
  const place = (along: number, y: number): Vec3Mm => { const [x, z] = placeInPlan(layout, part, along, 0); return roundVec([x, y, z]); };
  roofs[index] = { ...whole, at: place((out * (inside + overhang)) / 2, whole.at[1]), size: [Math.round(whole.size[0] - inside), whole.size[1], whole.size[2]] };
  return {
    ...whole, id: makeId("roof"), at: place((out * (inside - part.length)) / 2, whole.at[1] + slope * (overhang - reach)),
    size: roundVec([inside, slope * (part.span / 2 + reach), part.span + reach * 2]),
  };
}

/// along — уздовж хребта від середини частини, across — упоперек.
function placeInPlan({ origin, yaw }: RoofLayout, { x, z, isAlongX }: RoofPart, along: number, across: number): [x: number, z: number] {
  const flat = rotateFlat(x + (isAlongX ? along : across), z + (isAlongX ? across : along), yaw);
  return [origin[0] + flat.x, origin[1] + flat.z];
}

type Closing = { ends: WallNode[]; blocks: BlockNode[] };

/// Де під торцем стоїть своя стіна — фронтон її, а де стіна довша за проліт або її немає — трикутник із двох клинів.
function closeGables(set: RoofSet, walls: readonly WallNode[], roofs: readonly RoofNode[], style: WallNode, makeId: MakeId): Closing {
  const closing: Closing = { ends: [], blocks: [] };
  const { layout } = set;
  if (!layout.hasEnds) return { ends: walls.filter((wall) => isAcross(wall, roofs[0].yaw) && Math.abs(wall.size[0] - layout.parts[0].span) < END_GAP_MM).map((wall) => ({ ...wall, gable: findGable(set, roofs[0]) })).filter(({ gable }) => gable > LEAST_GABLE_MM), blocks: [] };
  layout.parts.forEach((part, index) => {
    const gable = findGable(set, roofs[index]);
    if (gable <= LEAST_GABLE_MM) return;
    for (const side of [0, 1] as const) {
      if (!part.open[side]) continue;
      const wall = findEndWall(walls, layout, part, side);
      if (wall) closing.ends.push({ ...wall, gable });
      else closing.blocks.push(...buildGableBlocks(set, part, (side ? 1 : -1) * ((part.length - style.size[2]) / 2), gable, style, makeId));
    }
  });
  return closing;
}

function findEndWall(walls: readonly WallNode[], layout: RoofLayout, part: RoofPart, side: 0 | 1): WallNode | undefined {
  const [x, z] = placeInPlan(layout, part, (side ? 1 : -1) * (part.length / 2), 0);
  return walls.find((known) => isAcross(known, findRidgeYaw(layout, part)) && Math.abs(known.size[0] - part.span) < END_GAP_MM && Math.hypot(known.at[0] - x, known.at[2] - z) < END_GAP_MM);
}

/// На розі довша лише одна зі стін, тож середина торця зсунута з-під хребта, і фронтон товстої стіни пробивав би один зі схилів. Торець забирає собі обидва роги, а сусідня стіна впирається в нього.
function centerEnds(walls: readonly WallNode[], layout: RoofLayout): WallNode[] {
  if (!layout.hasEnds) return [...walls];
  const centered = new Map(walls.map((wall) => [wall.id, wall]));
  for (const part of layout.parts) for (const side of [0, 1] as const) {
    const wall = part.open[side] ? findEndWall([...centered.values()], layout, part, side) : undefined;
    if (!wall) continue;
    const ridge = placeInPlan(layout, part, 0, 0);
    const shift = Math.round(rotateFlat(ridge[0] - wall.at[0], ridge[1] - wall.at[2], -wall.yaw).x);
    if (Math.abs(shift) < LEAST_SHIFT_MM) continue;
    const end = shift > 0 ? 1 : 0;
    const corner = roundVec(placeLocal(wall.at, wall.yaw, [Math.sign(shift) * (wall.size[0] / 2 + Math.abs(shift) * 2), 0, 0]));
    const longer = moveWallEnd(wall, end, corner);
    const shorter = longer && pullBack([...centered.values()].filter((other) => isAcross(other, wall.yaw)), corner, wall.size[2]);
    if (longer && shorter) [longer, shorter].forEach((moved) => centered.set(moved.id, moved));
  }
  return [...centered.values()];
}

/// Стіна, що виходила на цей ріг, відступає від нього на товщину торця.
function pullBack(walls: readonly WallNode[], corner: Vec3Mm, thickness: number): WallNode | null {
  for (const wall of walls) for (const end of [0, 1] as const) {
    const tip = findWallEnds(wall)[end];
    if (Math.hypot(tip[0] - corner[0], tip[2] - corner[2]) < Math.hypot(wall.size[2], thickness) / 2 + 20) return moveWallEnd(wall, end, roundVec(placeLocal(wall.at, wall.yaw, [(end ? 1 : -1) * (wall.size[0] / 2 - thickness), 0, 0])));
  }
  return null;
}

const findRidgeYaw = ({ yaw }: RoofLayout, { isAlongX }: RoofPart) => yaw + (isAlongX ? 0 : 90);
const findGable = ({ drop, thickness }: RoofSet, roof: RoofNode) => roof.size[1] - drop - thickness;
const isParallel = (yaw: number, ridgeYaw: number) => Math.abs(Math.sin(((yaw - ridgeYaw) * Math.PI) / 180)) < 0.1;
const isAcross = (wall: WallNode, ridgeYaw: number) => Math.abs(Math.cos(((wall.yaw - ridgeYaw) * Math.PI) / 180)) < 0.1;

function buildGableBlocks({ layout, top, group }: RoofSet, part: RoofPart, along: number, gable: number, { size: [, , thickness], material }: WallNode, makeId: MakeId): BlockNode[] {
  const ridgeYaw = findRidgeYaw(layout, part);
  const [x, z] = placeInPlan(layout, part, along, 0);
  return [0, 180].map((turn): BlockNode => ({
    id: makeId("block"), kind: "block", shape: "wedge", material, name: ROOF_END, group, yaw: ridgeYaw + turn,
    size: roundVec([thickness, gable, part.span / 2]), at: roundVec(placeLocal([x, top, z], ridgeYaw + turn, [0, 0, -part.span / 4])),
  }));
}

/// Під односхилим дахом лишаються відкритими високий бік і два клини: їх добудовано матеріалом стін.
function closeShed({ layout, top, rise, overhang, drop, thickness: cover }: RoofSet, roof: RoofNode, { size: [, , thickness], material }: WallNode, makeId: MakeId): BlockNode[] {
  const { length, span } = layout.parts[0];
  const high = Math.round((rise * (overhang + span)) / (span + overhang * 2)) - drop - cover;
  if (high < LEAST_GABLE_MM) return [];
  const depth = span - thickness;
  const place = (shape: BlockNode["shape"], x: number, z: number, size: Vec3Mm): BlockNode => ({
    id: makeId("block"), kind: "block", shape, material, name: ROOF_END, group: roof.group, yaw: roof.yaw, size: roundVec(size), at: roundVec(placeLocal([roof.at[0], top, roof.at[2]], roof.yaw, [x, 0, z])),
  });
  const side = (length - thickness) / 2;
  return [
    place("box", 0, depth / 2, [length, high, thickness]),
    ...[-side, side].map((x) => place("wedge", x, -thickness / 2, [thickness, (high * depth) / span, depth])),
  ];
}

/// Форму чи висоту даху змінили — решта дахів будівлі й фронтони йдуть за ним; дах зняли — його фронтони теж. Текст — чому так не можна.
export function followRoof(nodes: readonly WorldNode[], edits: NodeEdits, makeId: MakeId): NodeEdits | string {
  const known = new Map(nodes.map((node) => [node.id, node]));
  const changed = (edits.put ?? []).filter((node): node is RoofNode => {
    const before = known.get(node.id);
    return node.kind === "roof" && before?.kind === "roof" && (before.shape !== node.shape || before.size[1] !== node.size[1]) && before.size[0] === node.size[0] && before.size[2] === node.size[2];
  });
  const rebuilt = changed.length === 1 ? rebuildRoof(nodes, changed[0], makeId) : null;
  return typeof rebuilt === "string" ? rebuilt : rebuilt ? joinEdits(edits, rebuilt) : dropBareGables(nodes, edits);
}

/// Фронтон без даху — зубець над стіною. Чіпаємо лише ті, що тримав знятий дах і не тримає жоден наявний.
function dropBareGables(nodes: readonly WorldNode[], edits: NodeEdits): NodeEdits {
  const gone = new Set(edits.remove);
  const isRoof = (node: WorldNode): node is RoofNode => node.kind === "roof";
  const removed = nodes.filter(isRoof).filter(({ id, group }) => group && gone.has(id));
  if (!removed.length) return edits;
  const put = new Map((edits.put ?? []).map((node) => [node.id, node]));
  const rest = [...nodes.filter(({ id }) => !put.has(id)), ...put.values()].filter(({ id }) => !gone.has(id));
  const roofs = rest.filter(isRoof);
  const bare = rest.filter((node) => !node.isLocked && removed.some((roof) => isUnderRidge(node, roof)) && !roofs.some((roof) => isUnderRidge(node, roof)));
  return joinEdits(edits, { put: bare.flatMap((node) => { if (node.kind !== "wall") return []; const { gable: _, ...wall } = node; return [wall]; }), remove: bare.filter(isRoofEnd).map(({ id }) => id) });
}

function isUnderRidge(end: WorldNode, { group, at, size, yaw }: RoofNode): boolean {
  if (end.group !== group || !(end.kind === "wall" ? end.gable && isAcross(end, yaw) : isRoofEnd(end) && isParallel(end.yaw, yaw))) return false;
  const top = end.kind === "wall" ? topOf(end) : end.at[1];
  const { x, z } = rotateFlat(end.at[0] - at[0], end.at[2] - at[2], -yaw);
  return Math.abs(top - at[1]) < 2000 && Math.abs(x) < size[0] / 2 + 50 && Math.abs(z) < size[2] / 2 + 50;
}

/// null — дах не лежить над стінами будівлі або його міряли руками: такий лишаємо, як є.
function rebuildRoof(nodes: readonly WorldNode[], roof: RoofNode, makeId: MakeId): NodeEdits | string | null {
  const walls = roof.group && !isLeanTo(roof) ? findTopWalls(nodes, roof.group) : [];
  const layout = walls.length ? planRoof(walls) : null;
  if (!roof.group || !layout) return null;
  const away = (part: RoofPart, { at, yaw } = roof) => {
    const [x, z] = placeInPlan(layout, part, 0, 0);
    const ridgeYaw = findRidgeYaw(layout, part);
    const flat = rotateFlat(at[0] - x, at[2] - z, -ridgeYaw);
    return isParallel(yaw, ridgeYaw) ? Math.hypot(Math.max(0, Math.abs(flat.x) - part.length / 2), flat.z) : Infinity;
  };
  const index = layout.parts.reduce((best, part, next) => (away(part) < away(layout.parts[best]) ? next : best), 0);
  const part = layout.parts[index];
  /// Внутрішній шматок крила вужчий за проліт, а звис видно на зовнішньому.
  const across = Math.max(...listGroup(nodes, roof.group).map((node) => (node.kind === "roof" && away(part, node) < 50 ? node.size[2] : 0)), roof.size[2]);
  const overhang = Math.round((across - part.span) / 2);
  if (overhang < 0 || overhang > 3000 || away(part) > across || Math.abs(topOf(walls[0]) - roof.at[1]) > 2000) return null;
  const trouble = findRoofTrouble(nodes, roof.group, roof.shape);
  if (trouble) return trouble;
  const rise = Math.round((roof.size[1] * (layout.parts[0].span + overhang * 2)) / roof.size[2]);
  const { put = [], remove = [] } = buildRoofOver(nodes, roof.group, { shape: roof.shape, material: roof.material, rise, overhang }, makeId)!;
  const move = ({ at }: WorldNode) => Math.hypot(at[0] - roof.at[0], at[2] - roof.at[2]);
  const same = put.filter((node) => node.kind === "roof" && isParallel(node.yaw, roof.yaw)).sort((one, other) => move(one) - move(other))[0];
  return { put: put.map((node) => (node === same ? { ...node, id: roof.id } : node)), remove: remove.filter((id) => id !== roof.id) };
}
