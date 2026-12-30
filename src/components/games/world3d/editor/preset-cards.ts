import { findBounds, type Bounds } from "@/rules/world3d/edit/node-box";
import { listPresets } from "@/rules/world3d/edit/presets";
import { VIGNETTE_IDS, VIGNETTES } from "@/rules/world3d/edit/vignette-sets";
import type { WorldNode } from "@/rules/world3d/nodes";
import { isPropModel, WORLD_PROPS } from "@/rules/world3d/props";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";
import { countThings, countWords } from "./editor-names";

const BUILT_STEM = "Будівля";
/// Ці назви сайт дає сам, тож номер після них нічого не каже. Номери в назвах майстра лишаються.
const OWN_STEMS = new Set<string>([BUILT_STEM, "Стіл", "Хата", ...VIGNETTE_IDS.map((id) => VIGNETTES[id].name), ...LIBRARY_ASSEMBLIES.map(({ name }) => name)]);
const STOREY_STEP_MM = 2000;
const NAMED_THINGS = 3;

export type PresetCard = { group: string; title: string; note: string; nodes: readonly WorldNode[]; key: string };

/// Однакові копії — це одна заготовка, тож у списку їх не повторено.
export function listPresetCards(nodes: readonly WorldNode[]): PresetCard[] {
  const members = new Map<string, WorldNode[]>(listPresets(nodes).map(({ group }) => [group, []]));
  for (const node of nodes) if (node.group) members.get(node.group)!.push(node);
  const cards = new Map<string, PresetCard & { copies: number }>();
  for (const [group, own] of members) {
    const key = describeShape(own);
    const known = cards.get(key);
    if (known) known.copies += 1;
    else cards.set(key, { group, title: nameGroup(group, own), note: describeContents(own), nodes: own, key, copies: 1 });
  }
  return [...cards.values()].map(({ copies, ...card }) => (copies > 1 ? { ...card, note: `${card.note} · копій: ${copies}` } : card));
}

export function nameGroup(group: string, nodes: readonly WorldNode[]): string {
  const stem = group.replace(/ \d+$/, "");
  if (!OWN_STEMS.has(stem)) return group;
  return stem === BUILT_STEM ? nameBuilding(nodes) : stem;
}

export function describeContents(nodes: readonly WorldNode[]): string {
  const walls = listWalls(nodes);
  const parts = [describeFootprint(findBounds(walls)), describeStoreys(walls), listMainThings(nodes)].filter(Boolean);
  return parts.length ? parts.join(" · ") : countThings(nodes.length);
}

const listWalls = (nodes: readonly WorldNode[]) => nodes.filter((node) => node.kind === "wall" && node.top !== "rail");

function nameBuilding(nodes: readonly WorldNode[]): string {
  const shell = nodes.filter(({ kind }) => kind === "wall" || kind === "roof");
  const bounds = findBounds(shell);
  if (!bounds) return "Речі";
  const [width, height, depth] = [0, 1, 2].map((axis) => bounds.max[axis] - bounds.min[axis]);
  if (!shell.some(({ kind }) => kind === "roof")) return "Стіни без даху";
  return height > 1.4 * Math.max(width, depth) ? "Вежа" : "Будинок";
}

function describeFootprint(bounds: Bounds | null): string {
  if (!bounds) return "";
  const [width, depth] = [0, 2].map((axis) => Math.max(1, Math.round((bounds.max[axis] - bounds.min[axis]) / 1000)));
  return `${width} × ${depth} м`;
}

function describeStoreys(walls: readonly WorldNode[]): string {
  const bases = walls.map(({ at }) => at[1]).sort((a, b) => a - b);
  const count = bases.filter((base, order) => order === 0 || base - bases[order - 1] >= STOREY_STEP_MM).length;
  return count > 1 ? countWords(count, "поверх", "поверхи", "поверхів") : "";
}

function listMainThings(nodes: readonly WorldNode[]): string {
  const counts = new Map<string, number>();
  for (const node of nodes) {
    if (node.kind !== "prop" || !isPropModel(node.model)) continue;
    const name = WORLD_PROPS[node.model].name.toLocaleLowerCase("uk");
    counts.set(name, (counts.get(name) ?? 0) + 1);
  }
  return [...counts].sort((a, b) => b[1] - a[1]).slice(0, NAMED_THINGS).map(([name, count]) => (count > 1 ? `${name} ×${count}` : name)).join(", ");
}

/// Те саме без ідентифікаторів і місця: копія, поставлена деінде, дає той самий рядок.
function describeShape(nodes: readonly WorldNode[]): string {
  const ids = new Set(nodes.map(({ id }) => id));
  const origin = [0, 1, 2].map((axis) => Math.min(...nodes.map(({ at }) => at[axis])));
  const shaped = nodes.map((node) => ({ ...node, at: node.at.map((value, axis) => value - origin[axis]) }));
  return JSON.stringify(shaped, (name, value) => (name === "id" || name === "group" || ids.has(value) ? undefined : value));
}
