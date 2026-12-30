import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { EMPTY_RUNTIME, type WorldDocument } from "@/rules/world3d/nodes";
import { parseWorldNode, parseWorldSettings } from "@/rules/world3d/parse";
import { findWorldPath } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { CATHEDRAL_DAIS_MM, CATHEDRAL_GALLERY_MM } from "@/rules/world3d/templates/cathedral";
import { DRUID_DECK_MM } from "@/rules/world3d/templates/druid";
import { DRAGON_DEPTH_MM } from "@/rules/world3d/templates/mountain";
import type { WorldTemplate } from "@/rules/world3d/template-names";
import type { Vec3Mm } from "@/rules/world3d/units";
import { findBlockedPassages, findCollisions } from "./passages";

const HERO = findActorBody("MEDIUM");
const open = (world: WorldDocument): WorldDocument => ({ ...world, nodes: world.nodes.map((node) => (node.kind === "wall" ? { ...node, openings: node.openings.map((opening) => ({ ...opening, isOpen: true })) } : node)) });

const MAPS: [WorldTemplate, Vec3Mm, [string, Vec3Mm][]][] = [
  ["bridge", [-27_000, 0, -4000], [["по мосту на той берег", [14_000, 0, 1500]], ["на уступ до лучників", [16_000, 2600, -12_000]], ["до покинутого воза", [16_500, 0, 2000]]]],
  ["cathedral", [0, 0, 26_000], [["крізь браму до вівтаря", [2500, CATHEDRAL_DAIS_MM, -13_580]], ["на західну галерею", [-7000, CATHEDRAL_GALLERY_MM, -5080]], ["поміж могили", [-16_000, 0, 6000]]]],
  ["dragon", [0, 0, 30_000], [["ходом у лігво дракона", [-3000, 0, -9000]], ["вниз до скарбниці", [-11_500, DRAGON_DEPTH_MM, -18_500]], ["сходами на вершину", [2000, 13_000, -13_000]], ["до табору", [-3000, 0, 25_000]]]],
  ["druid", [0, 0, 30_000], [["стежкою на настіл дуба", [0, DRUID_DECK_MM, 4500]], ["мостом на дальній настіл", [13_000, DRUID_DECK_MM, -1000]], ["до кола каменів", [-4000, 0, -13_000]], ["до ставка", [10_000, 0, -18_000]]]],
];

describe.each(MAPS)("готова мапа «%s»", (template, entrance, goals) => {
  const world = buildWorldFromTemplate(template);
  const built = world.nodes.filter((node) => !("group" in node && (node.group === "Ліс" || node.group === "Покинутий віз")));

  it("проходить перевірку світу й має власні ідентифікатори", () => {
    expect(world.nodes.filter((node) => !parseWorldNode(node)).map((node) => node.name ?? node.id)).toEqual([]);
    expect(parseWorldSettings(world.settings)).not.toBeNull();
    expect(new Set(world.nodes.map(({ id }) => id)).size).toBe(world.nodes.length);
  });

  /// Розсипаний вантаж воза навмисно лежить купою, а ліс росте впритул.
  it("нічого не заступає проходів і не стирчить одне з одного", () => {
    expect([...findBlockedPassages(built), ...findCollisions(built)]).toEqual([]);
  });

  it.each(goals)("герої доходять: %s", (_, goal) => {
    const found = findWorldPath(buildWorldSpace(open(world).nodes, EMPTY_RUNTIME), { from: entrance, goal, body: HERO, mode: "walk" });
    expect(found.ok, JSON.stringify(found)).toBe(true);
  });
});
