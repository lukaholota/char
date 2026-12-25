import { findPaint, type TerrainNode, type WaterNode, type WorldMaterial, type WorldNode } from "@/rules/world3d/nodes";
import type { ClipName } from "./sound-catalog";

export type StepSound = Extract<ClipName, `step-${string}`>;

const STEPS_BY_MATERIAL: Record<WorldMaterial, StepSound> = {
  fieldstone: "step-stone", ashlar: "step-stone", cobble: "step-stone", slate: "step-stone", brick: "step-stone", plaster: "step-stone", rock: "step-stone", crystal: "step-stone", glass: "step-stone", ice: "step-stone",
  timber: "step-wood", planks: "step-wood", darkwood: "step-wood", shingle: "step-wood",
  iron: "step-metal", copper: "step-metal",
  gravel: "step-gravel", sand: "step-gravel", salt: "step-gravel", bone: "step-gravel", ash: "step-gravel", snow: "step-gravel",
  thatch: "step-grass", grass: "step-grass", meadow: "step-grass", earth: "step-grass", moss: "step-grass", autumn: "step-grass", cloth: "step-grass",
  mud: "step-puddle",
};
const WATER_REACH_MM = 60;

/// Звук кроку за тим, на чому стоїть стопа. Координати в мм.
export function findStepSound(ground: WorldNode | null, at: { x: number; z: number; y: number }, waterTop: number | null): StepSound {
  if (waterTop !== null && waterTop > at.y + WATER_REACH_MM) return "step-puddle";
  const material = ground ? findGroundMaterial(ground, at) : null;
  return material ? STEPS_BY_MATERIAL[material] : "step-stone";
}

function findGroundMaterial(node: WorldNode, { x, z }: { x: number; z: number }): WorldMaterial | null {
  if (node.kind === "terrain") return findPaintAt(node, x, z);
  if (node.kind === "bridge") return node.style === "stone" ? "cobble" : "planks";
  if (node.kind === "prop") return "planks";
  return "material" in node ? node.material : null;
}

function findPaintAt(node: TerrainNode, x: number, z: number) {
  const clamp = (value: number, count: number) => Math.min(count - 1, Math.max(0, Math.floor(value / node.cell)));
  return findPaint(node.paint[clamp(z - node.at[2], node.rows) * node.columns + clamp(x - node.at[0], node.columns)]);
}

export const isRunningWater = (node: WorldNode): node is WaterNode => node.kind === "water" && (node.style === "river" || node.style === "fall");
