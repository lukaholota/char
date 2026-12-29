import type { RoofNode, WallNode, WorldMaterial, WorldNode } from "../nodes";
import { fitRoofShape } from "./roofs";

/// Набір архітектури — узгоджені матеріали для всіх інструментів будівництва одразу.
export type ArchitectureKit = {
  name: string;
  wall: { material: WorldMaterial; trim: NonNullable<WallNode["trim"]>; thickness: number };
  floor: WorldMaterial;
  storey: WorldMaterial;
  roof: { shape: RoofNode["shape"]; material: WorldMaterial };
  stairs: WorldMaterial;
};

export const ARCHITECTURE_KITS = {
  timbered: { name: "Фахверк", wall: { material: "plaster", trim: "timber", thickness: 305 }, floor: "planks", storey: "planks", roof: { shape: "gable", material: "shingle" }, stairs: "timber" },
  stone: { name: "Камінь", wall: { material: "ashlar", trim: "stone", thickness: 457 }, floor: "slate", storey: "planks", roof: { shape: "hip", material: "slate" }, stairs: "ashlar" },
  log: { name: "Зруб", wall: { material: "timber", trim: "none", thickness: 305 }, floor: "planks", storey: "planks", roof: { shape: "gable", material: "thatch" }, stairs: "timber" },
} as const satisfies Record<string, ArchitectureKit>;
export type ArchitectureKitId = keyof typeof ARCHITECTURE_KITS;
export const ARCHITECTURE_KIT_IDS = Object.keys(ARCHITECTURE_KITS) as ArchitectureKitId[];

/// Готова будівля в іншому наборі: міняються лише матеріали. Погріб під виїмкою й замкнене лишаються, як були.
export function dressBuilding(nodes: readonly WorldNode[], group: string, id: ArchitectureKitId): WorldNode[] {
  const kit = ARCHITECTURE_KITS[id];
  const own = nodes.filter((node) => node.group === group);
  const cellarTop = Math.max(-Infinity, ...own.flatMap((node) => (node.kind === "cut" ? [node.at[1] + node.size[1] / 2] : [])));
  const parts = own.filter((node) => !node.isLocked && node.at[1] > cellarTop);
  const ground = Math.min(...parts.flatMap((node) => (node.kind === "slab" ? [node.at[1]] : [])));
  return parts.flatMap((node): WorldNode[] => {
    if (node.kind === "wall" && node.top !== "rail") return [{ ...node, material: kit.wall.material, trim: kit.wall.trim }];
    if (node.kind === "slab") return [{ ...node, material: node.at[1] === ground ? kit.floor : kit.storey }];
    if (node.kind === "stairs") return [{ ...node, material: kit.stairs }];
    if (node.kind === "roof") return [{ ...node, material: kit.roof.material, shape: fitRoofShape(node.shape, kit.roof.material) }];
    return [];
  });
}
