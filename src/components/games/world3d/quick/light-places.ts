import { isLightOn, type LightNode, type WorldLevel, type WorldNode, type WorldRuntime, type ZoneNode } from "@/rules/world3d/nodes";
import { isInsideVolume } from "@/rules/world3d/space";
import { LIGHT_STYLE_NAMES } from "@/rules/world3d/things";
import type { Vec3Mm } from "@/rules/world3d/units";

export type LightRow = { nodeId: string; name: string; level: string | null; at: Vec3Mm; isOn: boolean };

/// Майстер шукає світло за місцем: спершу будівля чи зона, далі поверх і вид, а однакові нумеруються.
export function listLightPlaces(nodes: readonly WorldNode[], runtime: WorldRuntime, levels: readonly WorldLevel[]) {
  const zones = nodes.filter((node): node is ZoneNode => node.kind === "zone" && !!node.name);
  const places = new Map<string, LightRow[]>();
  for (const node of nodes.filter((node): node is LightNode => node.kind === "light")) {
    const place = node.group ?? zones.find((zone) => isInsideVolume(zone, node.at))?.name ?? "Інше";
    const level = findLevelName(levels, node.at);
    places.set(place, [...(places.get(place) ?? []), { nodeId: node.id, name: node.name ?? LIGHT_STYLE_NAMES[node.style], level, at: node.at, isOn: isLightOn(node, runtime) }]);
  }
  return [...places].sort(([one], [other]) => one.localeCompare(other, "uk")).map(([place, lights]) => ({ place, lights: numberTwins(lights) }));
}

const findLevelName = (levels: readonly WorldLevel[], [, y]: Vec3Mm) =>
  [...levels].sort((one, other) => other.fromMm - one.fromMm).find(({ fromMm }) => y >= fromMm)?.name ?? null;

function numberTwins(lights: readonly LightRow[]): LightRow[] {
  const sorted = [...lights].sort((one, other) => one.at[1] - other.at[1] || one.name.localeCompare(other.name, "uk"));
  const isTwin = (row: LightRow, other: LightRow) => other.name === row.name && other.level === row.level;
  return sorted.map((row, index) => {
    if (sorted.filter((other) => isTwin(row, other)).length === 1) return row;
    return { ...row, name: `${row.name} ${sorted.slice(0, index + 1).filter((other) => isTwin(row, other)).length}` };
  });
}
