import type { PropNode, PropTilt, WorldNode } from "../nodes";
import { findPropSize } from "../prop-size";
import type { PropModel } from "../props";
import type { WorldSpace } from "../space";
import { findPropReach, findSlopeTilt, listTiltedCorners, setTilt } from "../tilt";
import { placeLocal, rotateFlat, type Vec3Mm } from "../units";
import { turnNodes } from "./transform";

export type TurnAxis = "x" | "y" | "z";
type Space = Pick<WorldSpace, "listAllSurfaces">;

const LEAST_PROBE_MM = 300;
/// Крутіше за це поруч уже не схил, а край: стіна, сходинка чи урвище.
const STEEPEST = 1.7;
/// Два боки точки, що так розходяться, лежать на різних площинах.
const LEAST_BREAK = 0.6;

/// Нахил крутить форму навколо опори, а її найнижча точка лишається на тій самій висоті.
export function tiltOnFloor(node: PropNode, tilt: PropTilt): PropNode {
  const size = findPropSize(node);
  const tilted = setTilt(node, tilt);
  const lift = findPropReach(size, node.tilt).y[0] - findPropReach(size, tilted.tilt).y[0];
  return { ...tilted, at: [node.at[0], Math.round(node.at[1] + lift), node.at[2]] };
}

export function turnAroundAxis(nodes: readonly WorldNode[], pivot: Vec3Mm, axis: TurnAxis, degrees: number): WorldNode[] {
  if (axis === "y") return turnNodes(nodes, pivot, degrees);
  return nodes.flatMap((node) => {
    if (node.kind !== "prop") return [];
    const { pitch, roll } = node.tilt ?? { pitch: 0, roll: 0 };
    return [tiltOnFloor(node, axis === "x" ? { pitch: pitch + degrees, roll } : { pitch, roll: roll + degrees })];
  });
}

/// Нормаль поверхні в осях самого предмета, виміряна на його ширині й довжині: дрібна купина колоди не перекине.
export function findSurfaceNormal(space: Space, node: PropNode): Vec3Mm {
  const [width, , depth] = findPropSize(node);
  const [alongX, alongZ] = [findIncline(space, node, [1, 0], width / 2), findIncline(space, node, [0, 1], depth / 2)];
  const length = Math.hypot(alongX, 1, alongZ);
  return [-alongX / length, 1 / length, -alongZ / length];
}

function findIncline(space: Space, { at, yaw }: PropNode, [x, z]: [number, number], halfMm: number): number {
  const probe = Math.max(LEAST_PROBE_MM, halfMm);
  const findRise = (side: 1 | -1): number | null => {
    const point = placeLocal(at, yaw, [x * probe * side, 0, z * probe * side]);
    const rises = space.listAllSurfaces(point[0], point[2]).map((surface) => surface.y - at[1]).filter((rise) => Math.abs(rise) <= probe * STEEPEST);
    return rises.length ? (rises.reduce((best, rise) => (Math.abs(rise) < Math.abs(best) ? rise : best)) / probe) * side : null;
  };
  const [ahead, behind] = [findRise(1), findRise(-1)];
  if (ahead === null || behind === null) return ahead ?? behind ?? 0;
  if (Math.abs(ahead - behind) <= LEAST_BREAK) return (ahead + behind) / 2;
  return Math.abs(ahead) < Math.abs(behind) ? ahead : behind;
}

export function layOnSlope(space: Space, node: PropNode): PropNode {
  const seated = node.tilt ? sinkToSurface(space, node) : node;
  return setTilt(seated, findSlopeTilt(findSurfaceNormal(space, seated)));
}

/// Опора вже нахиленого предмета піднята над поверхнею; закопане лишається закопаним.
function sinkToSurface(space: Space, node: PropNode): PropNode {
  const [x, base, z] = node.at;
  const reach = Math.max(...findPropSize(node));
  const tops = space.listAllSurfaces(x, z).map(({ y }) => y).filter((y) => y < base && y >= base - reach);
  return tops.length ? { ...node, at: [x, Math.round(Math.max(...tops)), z] } : node;
}

/// Плавучі речі та осадка кожної, мм.
const DRAUGHTS_MM: ReadonlyMap<string, number> = new Map<PropModel, number>([["rowboat", 100]]);

/// Плавучу річ вода піднімає з дна. Де мілко чи сухо, вертає той самий предмет.
export function floatOnWater(space: Pick<WorldSpace, "findWaterTop">, node: PropNode): PropNode {
  const draught = DRAUGHTS_MM.get(node.model);
  const top = draught === undefined ? null : space.findWaterTop(node.at);
  if (draught === undefined || top === null) return node;
  const [x, bed, z] = node.at;
  const afloat = Math.round(top - draught * node.scale);
  return afloat > bed ? { ...node, at: [x, afloat, z] } : node;
}

/// Опору нахиленого предмета піднімають так, щоб найнижчий кут торкався поверхні, а не тонув у ній.
export function standOnSurface(space: Space, node: PropNode): PropNode {
  if (!node.tilt) return node;
  const [x, y, z] = findSurfaceNormal(space, node);
  const depths = listTiltedCorners(findPropSize(node), node.tilt).map((corner) => (corner[0] * x + corner[1] * y + corner[2] * z) / y);
  return { ...node, at: [node.at[0], Math.round(node.at[1] - Math.min(...depths)), node.at[2]] };
}

/// Напрям «свій» — від повороту самого вузла; висота в обох осях та сама.
export function turnShift([x, y, z]: Vec3Mm, yaw: number): Vec3Mm {
  const flat = rotateFlat(x, z, yaw);
  return [flat.x, y, flat.z];
}
