import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findWorldPath } from "@/rules/world3d/path";
import { EMPTY_RUNTIME, type WorldDocument, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { CATHEDRAL_DAIS_MM, CATHEDRAL_GALLERY_MM } from "@/rules/world3d/templates/cathedral";
import { DRUID_DECK_MM } from "@/rules/world3d/templates/druid";
import { LOOKOUT_MM, RUIN_FLOOR_MM } from "@/rules/world3d/templates/ruins";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";
import { placeAssembly } from "@/rules/world3d/edit/presets";
import { applyEdits } from "@/rules/world3d/edit/document";
import type { Vec3Mm } from "@/rules/world3d/units";
import { createIds } from "./helpers";

const HERO = findActorBody("MEDIUM");
const open = (world: WorldDocument): WorldDocument => ({ ...world, nodes: world.nodes.map((node) => (node.kind === "wall" ? { ...node, openings: node.openings.map((opening) => ({ ...opening, isOpen: true })) } : node)) });
const place = (name: string) => {
  const world = buildWorldFromTemplate("empty");
  return applyEdits(world, placeAssembly(world, LIBRARY_ASSEMBLIES.find((assembly) => assembly.name === name)!.build(), [0, 0, 0], createIds()));
};
const walk = (world: WorldDocument, from: Vec3Mm, goal: Vec3Mm) => findWorldPath(buildWorldSpace(open(world).nodes, EMPTY_RUNTIME), { from, goal, body: HERO, mode: "walk" });

/// Копія стає серединою своїх меж на точку вставки, тож цілі з креслення зсуваємо слідом.
const findShift = (name: string, placed: WorldDocument, model: string) => {
  const find = (nodes: readonly WorldNode[]) => nodes.find((node) => node.kind === "prop" && node.model === model)!.at;
  const drawn = find(LIBRARY_ASSEMBLIES.find((assembly) => assembly.name === name)!.build());
  return (point: Vec3Mm) => find(placed.nodes).map((value, axis) => value - drawn[axis] + point[axis]) as unknown as Vec3Mm;
};

describe("нові заготовки: герої справді туди доходять", () => {
  const cathedral = place("Собор");
  it.each<[string, Vec3Mm]>([
    ["на вівтарне підвищення", [2500, CATHEDRAL_DAIS_MM, -15_500]],
    ["на західну галерею", [-7000, CATHEDRAL_GALLERY_MM, -7000]],
    ["на східну галерею", [7000, CATHEDRAL_GALLERY_MM, -7000]],
    ["на галерею над входом", [0, CATHEDRAL_GALLERY_MM, 13_500]],
  ])("у соборі з-за порога %s", (_, goal) => {
    const found = walk(cathedral, [0, 0, 20_000], goal);
    expect(found.ok, JSON.stringify(found)).toBe(true);
  });

  const tree = place("Дерево друїдів");
  const fromOak = findShift("Дерево друїдів", tree, "oak");
  it.each<[string, Vec3Mm]>([
    ["на настіл дуба", [0, DRUID_DECK_MM, 4500]],
    ["за стовбур, до північних хатинок", [0, DRUID_DECK_MM, -4000]],
    ["у хатинку на настилі", [-3900, DRUID_DECK_MM, -4000]],
    ["мостом на дальній настіл", [13_000, DRUID_DECK_MM, -1000]],
    ["у хатинку внизу", [-11_300, 0, -2700]],
  ])("біля дуба з землі %s", (_, goal) => {
    const found = walk(tree, fromOak([-4000, 0, 14_000]), fromOak(goal));
    expect(found.ok, JSON.stringify(found)).toBe(true);
  });

  const ruin = place("Зруйнована вежа");
  const inRuin = findShift("Зруйнована вежа", ruin, "chest");
  it.each<[string, Vec3Mm, Vec3Mm]>([
    ["з арки по сходах на вцілілий поверх", [0, 0, 7000], [1000, RUIN_FLOOR_MM, -2200]],
    ["крізь пролом усередину", [7000, 0, 300], [1800, 60, -800]],
  ])("у зруйнованій вежі %s", (_, from, goal) => {
    const found = walk(ruin, inRuin(from), inRuin(goal));
    expect(found.ok, JSON.stringify(found)).toBe(true);
  });

  const lair = place("Лігво розбійників");
  const inLair = findShift("Лігво розбійників", lair, "cage");
  it.each<[string, Vec3Mm]>([
    ["крізь браму до клітки", [6600, 0, -4400]],
    ["драбиною на дозорний поміст", [6600, LOOKOUT_MM, 5000]],
    ["лазом за північну стіну", [-3700, 0, -9500]],
  ])("у лігві %s", (_, goal) => {
    const found = walk(lair, inLair([0, 0, 10_500]), inLair(goal));
    expect(found.ok, JSON.stringify(found)).toBe(true);
  });
});
