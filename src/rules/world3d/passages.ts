import { isOpeningPassable, type RectHole, type WorldNode, type WorldRuntime } from "./nodes";
import { placeLocal, type Vec3Mm } from "./units";

/// Отвір, крізь який проходять: at — його середина, yaw — напрямок наскрізь, halfDepth — половина товщини того, що він прорізає.
export type Passage = { at: Vec3Mm; yaw: number; halfDepth: number };

/// Двері, арки й вікна стін; діри плит і вирізи землі, куди заходять сходами, — з обох боків.
export function listPassages(node: WorldNode, runtime: WorldRuntime): Passage[] {
  if (node.kind === "wall")
    return node.openings.filter((opening) => isOpeningPassable(node, opening, runtime)).map(({ at, sill }) => ({ at: placeLocal(node.at, node.yaw, [at, sill, 0]), yaw: node.yaw, halfDepth: node.size[2] / 2 }));
  if (node.kind === "slab") return node.holes.flatMap((hole) => crossHole(node, hole));
  return node.kind === "cut" ? crossHole(node, { x: 0, z: 0, w: node.size[0], d: node.size[2] }) : [];
}

function crossHole({ at, yaw }: { at: Vec3Mm; yaw: number }, { x, z, w, d }: RectHole): Passage[] {
  const middle = placeLocal(at, yaw, [x, 0, z]);
  return [{ at: middle, yaw, halfDepth: d / 2 }, { at: middle, yaw: yaw + 90, halfDepth: w / 2 }];
}

/// Точки осі не рідші за step: від вільного місця перед отвором до вільного місця за ним.
export function listAxisPoints({ at, yaw, halfDepth }: Passage, radius: number, step: number): Vec3Mm[] {
  const reach = halfDepth + radius + step;
  const count = Math.ceil((2 * reach) / step);
  return Array.from({ length: count + 1 }, (_, index) => placeLocal(at, yaw, [0, 0, (index / count) * 2 * reach - reach]));
}

/// Щілина, вужча за крок пошуку, і два місця обабіч неї: без них дорога крізь бійницю губиться поміж місцями сітки.
export type Slit = readonly [Vec3Mm, Vec3Mm];
const SLIT_MM = 1000;
const SLIT_STEP_MM = 500;
const SLIT_CLEAR_MM = 100;

/// Зачинені теж тут: їх відсіює промінь у buildWorldSpace.
export function listSlits(node: WorldNode): Slit[] {
  if (node.kind === "wall")
    return node.openings.flatMap(({ at, sill, width, height }) => {
      const depth = node.size[2] / 2 + SLIT_CLEAR_MM;
      return spreadOver(width, height).map(([across, up]): Slit => [-depth, depth].map((z) => placeLocal(node.at, node.yaw, [at + across, sill + height / 2 + up, z])) as [Vec3Mm, Vec3Mm]);
    });
  if (node.kind !== "slab") return [];
  return node.holes.flatMap(({ x, z, w, d }) => spreadOver(w, d).map(([across, along]): Slit => [SLIT_CLEAR_MM, -node.size[1] - SLIT_CLEAR_MM].map((y) => placeLocal(node.at, node.yaw, [x + across, y, z + along])) as [Vec3Mm, Vec3Mm]));
}

const spreadOver = (width: number, height: number) => (Math.min(width, height) > SLIT_MM ? [] : listShifts(width).flatMap((across) => listShifts(height).map((up) => [across, up] as const)));

function listShifts(length: number): number[] {
  const count = Math.ceil(length / SLIT_STEP_MM);
  return Array.from({ length: count }, (_, index) => ((index + 0.5) / count - 0.5) * length);
}
