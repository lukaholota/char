import type { WorldNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";

const BUILT = new Set(["wall", "slab", "stairs", "prop", "block", "roof", "bridge"]);

export type Look = { yaw?: number; pitch?: number; zoom?: number; isOpened?: true; upstairs?: number; spot?: { target: Vec3Mm; radius: number } };
export type Frame = { target: Vec3Mm; floor: Vec3Mm | null; radius: number; yaw: number; pitch: number };

/// Де звичайний кадр нічого не показує; isOpened — зазирнути всередину без даху.
const LOOKS: Record<string, Look> = {
  "library-cathedral": { isOpened: true, upstairs: 4600, yaw: 1.05, pitch: 0.8 },
  "library-crypt": { isOpened: true, pitch: 0.95 },
  "library-smithy": { isOpened: true, yaw: -0.35, pitch: 0.75 },
  "library-porch": { pitch: 0.55 },
  "map-bridge": { zoom: 1.6, yaw: -0.75, pitch: 0.55 },
  "map-druid": { zoom: 1.25, pitch: 0.5 },
  "map-empty": { pitch: 0.3, spot: { target: [0, 0, 0], radius: 9000 } },
  "map-salt": { isOpened: true, yaw: 0.5, pitch: 0.7, spot: { target: [-3000, 0, 2500], radius: 8000 } },
  "set-hall": { isOpened: true, pitch: 0.95 },
};

/// Кадр за тим, що поставлено: земля, зони й світло розмір не задають.
export function findFrame(key: string, nodes: readonly WorldNode[]): Frame {
  const { yaw = -0.55, pitch = 0.62, zoom = 1, isOpened, upstairs = 0, spot } = LOOKS[key] ?? {};
  const floor = isOpened ? findRoomFloor(nodes, upstairs) : null;
  if (spot) return { ...spot, floor, yaw, pitch };
  const corners = nodes.filter((node) => BUILT.has(node.kind) && !("group" in node && node.group === "Ліс")).flatMap(listCorners);
  const [xs, ys, zs] = [0, 1, 2].map((axis) => corners.map((corner) => corner[axis]));
  const middle = (values: number[]) => (Math.min(...values) + Math.max(...values)) / 2;
  const span = (values: number[]) => Math.max(...values) - Math.min(...values);
  const target: Vec3Mm = [middle(xs), Math.max(0, middle(ys)) * 0.6, middle(zs)];
  const radius = Math.max(2400, Math.hypot(span(xs), span(zs)) * 0.37, span(ys) * 0.62) / zoom;
  return { target, floor, radius, yaw, pitch };
}

function listCorners(node: WorldNode): Vec3Mm[] {
  const [x, y, z] = node.at;
  const size = "size" in node ? node.size : null;
  const scale = node.kind === "prop" ? node.scale ?? 1 : 1;
  const half = size ? Math.max(size[0], node.kind === "wall" ? size[2] : size[2]) / 2 : 1000 * scale;
  const height = size ? size[1] : 1600 * scale;
  const turn = (node.yaw * Math.PI) / 180;
  const [dx, dz] = node.kind === "wall" ? [Math.abs(Math.cos(turn)) * half, Math.abs(Math.sin(turn)) * half] : [half, half];
  return [[x - dx, y, z - dz], [x + dx, y + height, z + dz]];
}

function findRoomFloor(nodes: readonly WorldNode[], upstairs: number): Vec3Mm | null {
  const zone = nodes.find((node) => node.kind === "zone" && node.use === "interior");
  return zone ? [zone.at[0], Math.max(0, zone.at[1]) + 600 + upstairs, zone.at[2]] : null;
}
