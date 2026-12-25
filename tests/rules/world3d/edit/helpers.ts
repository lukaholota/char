import { DEFAULT_WORLD_SETTINGS, type SlabNode, type WallNode, type WorldDocument, type WorldNode } from "@/rules/world3d/nodes";
import type { MakeId } from "@/rules/world3d/edit/document";
import type { Vec3Mm } from "@/rules/world3d/units";

export const createIds = (): MakeId => {
  let next = 0;
  return (kind) => `${kind}-${(next += 1)}`;
};
export const buildDocument = (nodes: WorldNode[] = []): WorldDocument => ({ settings: DEFAULT_WORLD_SETTINGS, nodes });
export const buildCrate = (id: string, at: Vec3Mm = [0, 0, 0]): WorldNode => ({ id, kind: "prop", model: "crate", at, yaw: 0, scale: 1 });
export const buildTestWall = (id: string, patch: Partial<WallNode> = {}): WallNode => ({ id, kind: "wall", at: [0, 0, 0], yaw: 0, size: [6000, 3000, 400], material: "fieldstone", openings: [], ...patch });
export const buildTestSlab = (id: string, patch: Partial<SlabNode> = {}): SlabNode => ({ id, kind: "slab", at: [0, 0, 0], yaw: 0, size: [8000, 240, 6000], material: "planks", holes: [], ...patch });
