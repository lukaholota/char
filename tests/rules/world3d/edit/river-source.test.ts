import { describe, expect, it } from "vitest";
import { digCourse, planRiver } from "@/rules/world3d/edit/river-course";
import { dressRiverSource, listOwnSource } from "@/rules/world3d/edit/river-source";
import { findRiverBanks } from "@/rules/world3d/edit/riverbed";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import type { PropNode, TerrainPaint, WaterNode, WorldNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

const buildLand = (paint: TerrainPaint = "grass") => buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [4, 4], side: 16, cell: 1000, findHeight: () => 0, findPaint: () => paint });
const flat = buildLand();

function dress(from: [number, number], to: [number, number], { land = flat, waters = [], standing = [], isUnderground = false }: { land?: typeof flat; waters?: WaterNode[]; standing?: WorldNode[]; isUnderground?: boolean } = {}) {
  const course = planRiver(land, waters, { from, to, y: 0, above: 300, deep: 1200, isUneven: true });
  const changed = digCourse(land, course);
  const dug = land.map((tile) => changed.find(({ id }) => id === tile.id) ?? tile);
  let count = 0;
  return { course, dug, props: dressRiverSource(dug, standing, course, isUnderground, () => `prop-${(count += 1)}`, { group: "Річка" }) };
}

describe("витік річки", () => {
  it("вода починається під валуном, а довкола — каміння й очерет на землі", () => {
    const { course: { reaches: [first] }, dug, props } = dress([-2000, -20000], [3000, 20000]);
    const [lid] = props;
    const [left, right] = findRiverBanks(first, -18500);
    expect(lid.model).toBe("boulder");
    expect(Math.abs(lid.at[2] + 18800)).toBeLessThan(700);
    expect(lid.at[0]).toBeGreaterThan(left - 300);
    expect(lid.at[0]).toBeLessThan(right + 300);
    expect(new Set(props.map(({ model }) => model))).toEqual(new Set(["boulder", "stones", "reeds"]));
    for (const { at: [x, y, z], model } of props) {
      const ground = findGroundHeight(dug, x, z) ?? NaN;
      expect(y).toBeLessThan(ground);
      expect(ground - y).toBeLessThan(500);
      if (model === "reeds") expect(ground).toBeGreaterThanOrEqual(first.surface - 400);
    }
  });
  it("лежить там, звідки тече вода, куди б її не вели", () => {
    const isNear = ([a, b]: [[number, number], [number, number]], axis: 0 | 2, head: number) => dress(a, b).props.every(({ at }) => Math.abs(at[axis] - head) < 7000);
    expect(isNear([[-2000, -20000], [3000, 20000]], 2, -20000)).toBe(true);
    expect(isNear([[-2000, 20000], [3000, -20000]], 2, 20000)).toBe(true);
    expect(isNear([[-20000, -2000], [20000, 3000]], 0, -20000)).toBe(true);
    expect(isNear([[20000, -2000], [-20000, 3000]], 0, 20000)).toBe(true);
  });
  it("та сама лінія дає ті самі камені", () => {
    expect(dress([-2000, -20000], [3000, 20000]).props).toEqual(dress([-2000, -20000], [3000, 20000]).props);
  });
  it("річка з-за краю світу чи з озера витоку не має", () => {
    const lake: WaterNode = { id: "lake", kind: "water", at: [0, 100, -20000], yaw: 0, size: [12000, 1500, 8000], style: "still" };
    expect(dress([-2000, -31900], [3000, 20000]).props).toEqual([]);
    expect(dress([-2000, -20000], [3000, 20000], { waters: [lake] }).props).toEqual([]);
  });
  it("у печері й на снігу — лише каміння", () => {
    for (const { props } of [dress([-2000, -20000], [3000, 20000], { isUnderground: true }), dress([-2000, -20000], [3000, 20000], { land: buildLand("snow") })]) {
      expect(props.length).toBeGreaterThan(2);
      expect(props.some(({ model }) => model === "reeds")).toBe(false);
    }
  });
  it("не лягає впритул до стіни", () => {
    const all = dress([-2000, -20000], [3000, 20000]).props;
    const wall: WorldNode = { id: "wall", kind: "wall", at: [all[1].at[0], 0, all[1].at[2]], yaw: 0, size: [300, 3000, 600], material: "timber", openings: [] };
    const { props } = dress([-2000, -20000], [3000, 20000], { standing: [wall] });
    expect(props.length).toBeLessThan(all.length);
    for (const { at } of props) expect(Math.hypot(at[0] - wall.at[0], at[2] - wall.at[2])).toBeGreaterThan(1200);
  });
  it("не лягає на чужу річ", () => {
    const [lid] = dress([-2000, -20000], [3000, 20000]).props;
    const { props } = dress([-2000, -20000], [3000, 20000], { standing: [{ ...lid, id: "mine" }] });
    expect(props.length).toBeGreaterThan(5);
    for (const { at } of props) expect(Math.hypot(at[0] - lid.at[0], at[2] - lid.at[2])).toBeGreaterThanOrEqual(900);
  });
});

describe("витік, якого майстер не чіпав", () => {
  const { props } = dress([-2000, -20000], [3000, 20000]);
  const buildWater = (id: string, extra: Partial<WaterNode> = {}): WaterNode => ({ id, kind: "water", at: [0, -300, 0], yaw: 0, size: [5000, 1200, 40000], style: "river", group: "Річка", ...extra });
  const list = (nodes: readonly WorldNode[], gone = ["river"]) => listOwnSource(nodes, gone).map(({ id }) => id);
  const all = props.map(({ id }) => id);

  it("іде весь, щойно прибрали останню воду своєї річки", () => {
    const far = buildWater("far", { at: [0, -900, 30000] });
    expect(list([buildWater("river"), ...props])).toEqual(all);
    expect(list([buildWater("river"), far, ...props])).toEqual([]);
    expect(list([buildWater("river"), far, ...props], ["river", "far"])).toEqual(all);
  });
  it("не йде з чужою річкою, з річкою без групи й без жодної річки", () => {
    const own = buildWater("own");
    expect(list([own, buildWater("river", { group: "Річка 2" }), ...props])).toEqual([]);
    expect(list([own, buildWater("river", { group: undefined }), ...props])).toEqual([]);
    expect(list([own, ...props], [all[0]])).toEqual([]);
  });

  const [first] = props;
  const [x, y, z] = first.at;
  it.each<[string, Partial<PropNode>]>([
    ["пересунутий", { at: [x + 762, y, z] }], ["піднятий", { at: [x, y + 152, z] }], ["повернутий", { yaw: (first.yaw + 15) % 360 }], ["збільшений", { scale: first.scale + 0.1 }],
    ["підмінений іншою моделлю", { model: "stalagmite" }], ["нахилений", { tilt: { pitch: 10, roll: 0 } }], ["названий", { name: "Вівтар" }], ["замкнений", { isLocked: true }],
    ["перенесений до іншої групи", { group: "Мої камені" }], ["схований від гравців", { isSecret: true }],
  ])("%s камінь лишається", (_, change) => {
    expect(list([buildWater("river"), { ...first, ...change }, ...props.slice(1)])).toEqual(all.slice(1));
  });
  it("річку, сховану разом із каменями, прибирають теж разом", () => {
    const hidden = props.map((prop) => ({ ...prop, isSecret: true as const }));
    expect(list([buildWater("river", { isSecret: true }), ...hidden])).toEqual(all);
  });
});
