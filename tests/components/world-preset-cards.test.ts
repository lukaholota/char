import { describe, expect, it } from "vitest";
import { listPresetCards } from "@/components/games/world3d/editor/preset-cards";
import { placeAssembly } from "@/rules/world3d/edit/presets";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";

const wall = (id: string, group: string, x: number, y: number, width: number, height = 3000): WorldNode =>
  ({ id, kind: "wall", at: [x, y, 0], yaw: 0, size: [width, height, 250], material: "timber", openings: [], group });
const roof = (id: string, group: string, y: number): WorldNode => ({ id, kind: "roof", at: [0, y, 0], yaw: 0, size: [6000, 2000, 6000], material: "shingle", shape: "gable", group });
const prop = (id: string, group: string, x: number, model = "bed"): WorldNode => ({ id, kind: "prop", model: model as never, at: [x, 0, 0], yaw: 0, scale: 1, group });

describe("картки заготовок сцени", () => {
  it("замість «Будівля 2» каже, що це, якого розміру й що всередині", () => {
    const [card] = listPresetCards([wall("a", "Будівля 2", 0, 0, 6000), wall("b", "Будівля 2", 0, 3000, 6000), roof("r", "Будівля 2", 6000), prop("p", "Будівля 2", 0), prop("q", "Будівля 2", 1000)]);
    expect(card).toMatchObject({ group: "Будівля 2", title: "Будинок", note: "6 × 1 м · 2 поверхи · ліжко ×2" });
  });

  it("високу вузьку будівлю зве вежею, а стіни без даху — стінами", () => {
    const tower = [0, 3000, 6000].map((y) => wall(`t${y}`, "Будівля", 0, y, 3000));
    expect(listPresetCards([...tower, roof("r", "Будівля", 9000)].map((node) => (node.kind === "roof" ? { ...node, size: [3000, 2000, 3000] } : node)))[0].title).toBe("Вежа");
    expect(listPresetCards([wall("a", "Будівля 3", 0, 0, 6000)])[0].title).toBe("Стіни без даху");
  });

  it("назву майстра з номером не чіпає", () => {
    expect(listPresetCards([prop("p", "Камера 2", 0)])[0]).toMatchObject({ title: "Камера 2", note: "ліжко" });
  });

  it("однакові копії показує одним рядком", () => {
    const cards = listPresetCards([wall("a", "Будівля 1", 0, 0, 4000), prop("p", "Будівля 1", 500), wall("b", "Будівля 2", 20_000, 0, 4000), prop("q", "Будівля 2", 20_500)]);
    expect(cards).toHaveLength(1);
    expect(cards[0].note).toContain("копій: 2");
  });

  it("копії з бібліотеки, поставлені двічі, теж один рядок із назвою без номера", () => {
    const ground = buildWorldFromTemplate("empty");
    const tower = LIBRARY_ASSEMBLIES.find(({ id }) => id === "tower")!;
    let serial = 0;
    const makeId = (kind: string) => `${kind}-${(serial += 1)}`;
    const first = placeAssembly(ground, tower.build(), [0, 0, 0], makeId).put!;
    const second = placeAssembly({ ...ground, nodes: [...ground.nodes, ...first] }, tower.build(), [15_000, 0, 0], makeId).put!;
    const cards = listPresetCards([...first, ...second]);
    expect(cards.map(({ title }) => title)).toEqual(["Вежа"]);
    expect(cards[0].note).toContain("копій: 2");
  });
});
