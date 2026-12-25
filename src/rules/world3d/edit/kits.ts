import type { RoofNode, WallNode, WorldMaterial } from "../nodes";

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
