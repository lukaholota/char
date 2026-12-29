import { EMPTY_RUNTIME, type PropNode, type RoofNode, type WorldNode } from "../nodes";
import { findPropSpec, type PropModel } from "../props";
import { buildWorldSpace, type WorldSpace } from "../space";
import { findFlatDistanceMm, placeLocal, type Vec3Mm } from "../units";
import { ROOF_END } from "./building";
import type { MakeId } from "./document";

const CHIMNEY: PropModel = "village-chimney";
const HALF_MM = findPropSpec(CHIMNEY)!.size[0] / 2;
const FIRES: ReadonlySet<string> = new Set<PropModel>(["hearth", "forge"]);
/// Комин буває й надворі, спиною до вогнища.
const OWN_CHIMNEY_MM = 1600;
/// Поворот дому заокруглює і димар, і вогнище, і дах.
const ROUNDING_MM = 3;

const isChimney = (node: WorldNode): node is PropNode => node.kind === "prop" && node.model === CHIMNEY;
/// Мурований стовп, вищий за дах, — теж комин, а торець даху — ні.
const isStack = (node: WorldNode, fire: Vec3Mm, roofY: number) => node.kind === "block" && node.name !== ROOF_END && findFlatDistanceMm(node.at, fire) < OWN_CHIMNEY_MM && node.at[1] + node.size[1] > roofY;
const isFire = (node: WorldNode): node is PropNode => node.kind === "prop" && FIRES.has(node.model);
/// Склепіння — стеля підземелля, димар над ним стояв би просто в скелі.
export const listChimneyRoofs = (nodes: readonly WorldNode[]) => nodes.filter((node): node is RoofNode => node.kind === "roof" && node.shape !== "vault");

/// Димарі над тими вогнищами, що стоять під цими дахами й свого ще не мають.
/// shortcut: димар не їде за пересунутим вогнищем; потрібно, коли речі дому рухатимуться разом.
export function raiseChimneys(nodes: readonly WorldNode[], fires: readonly WorldNode[], roofs: readonly RoofNode[], makeId: MakeId): PropNode[] {
  const hearths = fires.filter(isFire);
  if (!hearths.length || !roofs.length) return [];
  const space = buildWorldSpace(roofs, EMPTY_RUNTIME);
  const spots = nodes.filter(isChimney).map(({ at }) => at);
  return hearths.flatMap(({ at }): PropNode[] => {
    if (spots.some((spot) => findFlatDistanceMm(spot, at) < OWN_CHIMNEY_MM)) return [];
    const top = findTopSurface(space, at[0], at[2]);
    const roof = top && top.y > at[1] ? roofs.find(({ id }) => id === top.supportId) : undefined;
    if (!top || !roof || nodes.some((node) => isStack(node, at, top.y))) return [];
    const chimney: PropNode = { id: makeId("prop"), kind: "prop", model: CHIMNEY, at: perch(space, at, roof.yaw)!, yaw: roof.yaw, scale: 1, ...(roof.group && { group: roof.group }), ...(roof.level && { level: roof.level }) };
    spots.push(chimney.at);
    return [chimney];
  });
}

/// Димарі самого редактора: рівно над вогнищем і рівно на висоті даху. Решту поставив чи посунув майстер.
export function listOwnChimneys(nodes: readonly WorldNode[], roofs: readonly RoofNode[]): PropNode[] {
  const chimneys = nodes.filter((node): node is PropNode => isChimney(node) && !node.isLocked);
  if (!chimneys.length || !roofs.length) return [];
  const space = buildWorldSpace(roofs, EMPTY_RUNTIME);
  const fires = nodes.filter(isFire);
  return chimneys.filter(({ at, yaw }) => fires.some((fire) => findFlatDistanceMm(fire.at, at) <= ROUNDING_MM) && Math.abs((perch(space, at, yaw)?.[1] ?? Infinity) - at[1]) <= ROUNDING_MM);
}

/// Новий дах: димарі редактора пересідають на нього, а під склепінням зникають.
export function moveChimneys(nodes: readonly WorldNode[], before: readonly RoofNode[], after: readonly RoofNode[]): { put: PropNode[]; remove: string[] } {
  const space = buildWorldSpace(after, EMPTY_RUNTIME);
  const moved = listOwnChimneys(nodes, before).map((chimney) => ({ chimney, at: perch(space, chimney.at, chimney.yaw) }));
  return { put: moved.flatMap(({ chimney, at }) => (at ? [{ ...chimney, at }] : [])), remove: moved.flatMap(({ chimney, at }) => (at ? [] : [chimney.id])) };
}

/// Димарі редактора, що без цих дахів повисли б у повітрі.
export function listBareChimneys(nodes: readonly WorldNode[], ids: readonly string[]): PropNode[] {
  const gone = new Set(ids);
  const roofs = listChimneyRoofs(nodes);
  const rest = roofs.filter(({ id }) => !gone.has(id));
  if (rest.length === roofs.length) return [];
  const held = new Set(listOwnChimneys(nodes, rest));
  return listOwnChimneys(nodes, roofs).filter((chimney) => !held.has(chimney));
}

/// Низ — за найнижчим кутом: інакше з нижнього боку під димарем світилася б щілина.
function perch(space: WorldSpace, at: Vec3Mm, yaw: number): Vec3Mm | null {
  const corners = [[0, 0], [-1, -1], [1, -1], [1, 1], [-1, 1]].flatMap(([x, z]) => {
    const [cornerX, , cornerZ] = placeLocal(at, yaw, [x * HALF_MM, 0, z * HALF_MM]);
    return findTopSurface(space, cornerX, cornerZ)?.y ?? [];
  });
  return corners.length ? [at[0], Math.round(Math.min(...corners)), at[2]] : null;
}

const findTopSurface = (space: WorldSpace, x: number, z: number) =>
  space.listAllSurfaces(x, z).reduce<{ y: number; supportId: string } | null>((best, surface) => (!best || surface.y > best.y ? surface : best), null);
