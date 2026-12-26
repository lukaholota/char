import type { WallNode, WorldDocument, WorldNode } from "../nodes";
import { rotateFlat } from "../units";
import { applyStep, type WorldStep } from "./document";

const HANGING_EAVE_MM = 2000;
const TOUCH_MM = 400;
const PROBES = [-0.45, 0, 0.45];

/// Дах, перекриття чи стіна, що спираються на верх цієї стіни: під ними він має лишатися рівним.
export const listWallLoads = (wall: WallNode, nodes: readonly WorldNode[]): WorldNode[] =>
  nodes.filter((node) => node.id !== wall.id && isOnTop(node, wall.at[1] + wall.size[1]) && PROBES.some((share) => isOverhead(node, wall, share)));

const isRuin = (node: WorldNode): node is WallNode => node.kind === "wall" && node.top === "broken";

/// Чому руїну не можна лишити такою: на ній щось тримається або її щаблі видали б потаємні двері.
export function findRuinTrouble(document: WorldDocument, step: WorldStep): string | null {
  if (!step.changes.some(({ after }) => after && ["wall", "roof", "slab"].includes(after.kind))) return null;
  const { nodes } = applyStep(document, step);
  const touched = new Set(step.changes.map(({ id }) => id));
  for (const wall of nodes.filter(isRuin)) {
    if (touched.has(wall.id) && wall.openings.some(({ isSecret }) => isSecret)) return "Зруйнований верх видав би потаємні двері. Зробіть двері звичайними або лишіть верх рівним.";
    if (listWallLoads(wall, nodes).some(({ id }) => touched.has(wall.id) || touched.has(id))) return "На зруйнованій стіні не втримається дах, перекриття чи стіна. Зробіть її верх рівним або приберіть те, що на ній лежить.";
  }
  return null;
}

function isOnTop(node: WorldNode, top: number): boolean {
  if (node.kind === "roof") return node.at[1] > top - HANGING_EAVE_MM && node.at[1] < top + TOUCH_MM;
  if (node.kind === "slab" || node.kind === "wall") return Math.abs(node.at[1] - top) <= TOUCH_MM;
  return false;
}

function isOverhead(node: WorldNode, { at, size, yaw }: WallNode, share: number): boolean {
  if (node.kind !== "roof" && node.kind !== "slab" && node.kind !== "wall") return false;
  const along = rotateFlat(size[0] * share, 0, yaw);
  const local = rotateFlat(at[0] + along.x - node.at[0], at[2] + along.z - node.at[2], -node.yaw);
  return Math.abs(local.x) <= (node.size[0] + size[2]) / 2 && Math.abs(local.z) <= (node.size[2] + size[2]) / 2;
}
