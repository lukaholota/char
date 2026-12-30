import { findHazard, type Hazard, type LightNode, type WaterNode, type WorldNode } from "./nodes";
import { placeLocal } from "./units";

type Glow = Pick<LightNode, "style" | "color" | "power" | "reach">;

const GLOWS: Record<Hazard, Glow> = {
  lava: { style: "hearth", color: 0xff6a1e, power: 115, reach: 11_000 },
  acid: { style: "bare", color: 0x8fe83c, power: 80, reach: 9000 },
};
const SPACING_MM = 5000;
const MOST_ALONG = 4;
const RISE_MM = 1500;

/// Світло сцени: поставлене майстром і те, яким самі світяться лава й кислота. Друге не вузол світу: його не вибрати й не вимкнути.
export const listLightSources = (nodes: readonly WorldNode[]): LightNode[] => nodes.flatMap((node) => (node.kind === "light" ? [node] : node.kind === "water" ? buildPoolGlows(node) : []));

function buildPoolGlows({ id, at, yaw, size, style, level }: WaterNode): LightNode[] {
  const hazard = findHazard(style);
  if (!hazard) return [];
  const [across, along] = [listOffsets(size[0]), listOffsets(size[2])];
  return across.flatMap((x, column) => along.map((z, row): LightNode => ({ id: `${id}:glow${column}-${row}`, kind: "light", at: placeLocal(at, yaw, [x, RISE_MM, z]), yaw: 0, ...GLOWS[hazard], ...(level && { level }) })));
}

/// shortcut: не більше чотирьох вогнів на бік, тож у широкому озері між ними тьмяніше; більше — коли такі озера зʼявляться.
function listOffsets(length: number): number[] {
  const count = Math.min(MOST_ALONG, Math.max(1, Math.round(length / SPACING_MM)));
  return Array.from({ length: count }, (_, part) => Math.round(((part + 0.5) / count - 0.5) * length));
}
