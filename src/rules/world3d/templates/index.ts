import { DEFAULT_WORLD_SETTINGS, type WorldDocument } from "../nodes";
import type { WorldTemplate } from "../template-names";
import { buildMillWorld } from "./mill";
import { buildDragonWorld } from "./mountain";
import { buildSaltWorld } from "./salt";
import { buildBridgeWorld, buildCathedralWorld, buildDruidWorld } from "./scene-maps";
import { buildTerrainTiles } from "./terrain";

const TEMPLATE_BUILDERS: Record<WorldTemplate, () => WorldDocument> = { mill: buildMillWorld, salt: buildSaltWorld, empty: buildEmptyWorld, bridge: buildBridgeWorld, cathedral: buildCathedralWorld, druid: buildDruidWorld, dragon: buildDragonWorld };

export const buildWorldFromTemplate = (template: WorldTemplate): WorldDocument => TEMPLATE_BUILDERS[template]();

function buildEmptyWorld(): WorldDocument {
  const terrain = buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [2, 2], side: 32, cell: 1000, findHeight: () => 0, findPaint: () => "grass" });
  return {
    settings: DEFAULT_WORLD_SETTINGS,
    nodes: [...terrain, { id: "zone-entrance", kind: "zone", at: [0, -500, 12_000], yaw: 0, size: [6000, 3000, 6000], use: "entrance", name: "Вхід" }],
  };
}
