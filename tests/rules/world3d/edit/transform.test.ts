import { describe, expect, it } from "vitest";
import { isSameValue } from "@/rules/world3d/edit/document";
import { findBounds, findNodeBox, findPivot, isPointInBox } from "@/rules/world3d/edit/node-box";
import { clampScale, clampSize, SIZE_TOPS, type SizedNode } from "@/rules/world3d/edit/sizes";
import { alignNodes, cleanYaw, duplicateNodes, groupNodes, moveNodes, nameNextGroup, resizeNode, scaleNodes, setNodeField, spreadNodes, turnNodes } from "@/rules/world3d/edit/transform";
import type { SlabNode, WallNode, WorldNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import { buildCrate, buildTestSlab, buildTestWall, createIds } from "./helpers";

const door = { id: "d", kind: "door" as const, at: 1000, width: 1200, height: 2200, sill: 0 };
const terrain: WorldNode = { id: "t", kind: "terrain", at: [0, 0, 0], yaw: 0, cell: 1000, columns: 1, rows: 1, heights: [0, 5, -7, 3], paint: "a" };

describe("перетворення вузлів", () => {
  it("рух цілими міліметрами", () => expect(moveNodes([buildCrate("a")], [1.4, 2.6, -1])[0].at).toEqual([1, 3, -1]));

  it("повний оберт повертає на місце, рельєф не крутиться", () => {
    const start = [buildCrate("a", [1000, 0, 0]), buildCrate("b", [0, 0, 2000]), terrain];
    let turned = start;
    for (let count = 0; count < 4; count += 1) turned = turnNodes(turned, [0, 0, 0], 90);
    expect(isSameValue(turned, start.slice(0, 2))).toBe(true);
    expect(turnNodes([start[1]], [0, 0, 0], 90)[0]).toMatchObject({ at: [2000, 0, 0], yaw: 90 });
    expect(cleanYaw(-90)).toBe(270);
    expect(cleanYaw(360)).toBe(0);
  });

  it("масштаб чіпає розмір, отвори, діри й тримає межі", () => {
    const [wall, slab, crate, bridge, lamp] = scaleNodes([
      buildTestWall("w", { openings: [door], gable: 1000 }), buildTestSlab("s", { holes: [{ x: 100, z: 0, w: 1000, d: 1000 }] }), buildCrate("c", [1000, 0, 0]),
      { id: "b", kind: "bridge", at: [0, 0, 0], yaw: 0, size: [2000, 200, 5000], style: "planks", rise: 300, drop: 100 },
      { id: "l", kind: "light", at: [500, 0, 0], yaw: 0, style: "lantern", color: 0, power: 1, reach: 900 },
    ], [0, 0, 0], 2);
    expect(wall).toMatchObject({ size: [12_000, 6000, 800], gable: 2000, openings: [{ at: 2000, width: 2400 }] });
    expect(slab).toMatchObject({ holes: [{ x: 200, w: 2000 }] });
    expect(crate).toMatchObject({ scale: 2, at: [2000, 0, 0] });
    expect(bridge).toMatchObject({ rise: 600, drop: 200 });
    expect(lamp.at).toEqual([1000, 0, 0]);
    expect(clampScale(99)).toBe(5);
  });

  it("ручка тягне один бік, другий стоїть", () => {
    const wall = resizeNode(buildTestWall("w", { openings: [door] }), 0, 8000, 1) as WallNode;
    expect(wall.at).toEqual([1000, 0, 0]);
    expect(wall.openings[0].at).toBe(0);
    const slab = resizeNode(buildTestSlab("s", { yaw: 90, holes: [{ x: 0, z: 0, w: 100, d: 100 }] }), 2, 8000, -1) as SlabNode;
    expect(isSameValue(slab.at, [-1000, 0, 0])).toBe(true);
    expect(slab.holes[0].z).toBe(1000);
    expect((resizeNode(buildTestSlab("s", { holes: [{ x: 0, z: 0, w: 100, d: 100 }] }), 0, 9000, 1) as SlabNode).holes[0].x).toBe(-500);
    expect((resizeNode(buildTestWall("w"), 1, 5000) as WallNode).size[1]).toBe(5000);
    expect(resizeNode(buildCrate("a"), 0, 100)).toEqual(buildCrate("a"));
  });

  it("коротша чи нижча стіна посуває й зменшує отвір, а не ховає його за край", () => {
    const window = { id: "o", kind: "window" as const, at: 2300, width: 1200, height: 1500, sill: 1200 };
    const wall = buildTestWall("w", { openings: [window] });
    for (const changed of [resizeNode(wall, 0, 3000, 1), resizeNode(wall, 1, 2000), ...scaleNodes([wall], [0, 0, 0], 0.4)] as WallNode[]) {
      expect(changed.openings).toHaveLength(1);
      expect(parseWorldNode(changed)).toEqual(changed);
    }
    expect((resizeNode(wall, 1, 5000) as WallNode).openings).toEqual([window]);
    expect(parseWorldNode(resizeNode(wall, 0, 300))).toBeNull();
  });

  it("копія отримує нові id, а група — нову назву", () => {
    const copies = duplicateNodes([{ ...buildCrate("a"), group: "Хата" }, { ...buildCrate("b"), group: "Хата" }, buildCrate("c")], [10, 0, 0], createIds(), (group) => `${group} 2`);
    expect(copies.map(({ id, group }) => [id, group])).toEqual([["prop-1", "Хата 2"], ["prop-2", "Хата 2"], ["prop-3", undefined]]);
    expect(duplicateNodes([{ ...buildCrate("a"), group: "Хата" }], [0, 0, 0], createIds())[0].group).toBe("Хата");
    expect(nameNextGroup("Хата 2", new Set(["Хата 2", "Хата 3"]))).toBe("Хата 4");
  });

  it("копія порталу веде до копії, важіль перемикає скопійоване, а решта звʼязків спільна", () => {
    const zone = (id: string, target: string): WorldNode => ({ id, kind: "zone", at: [0, 0, 0], yaw: 0, size: [1000, 1000, 1000], use: "portal", target: { zone: target } });
    const lever: WorldNode = { id: "lever", kind: "prop", at: [0, 0, 0], yaw: 0, model: "barrel", scale: 1, pulls: ["wall:d", "hatch"] };
    const exit: WorldNode = { id: "exit", kind: "zone", at: [0, 0, 0], yaw: 0, size: [1000, 1000, 1000], use: "exit", target: { scene: 5 } };
    const copies = duplicateNodes([zone("a", "b"), zone("b", "far"), lever, buildTestWall("wall", { openings: [door] }), exit], [10, 0, 0], createIds());
    expect(copies[0]).toMatchObject({ target: { zone: copies[1].id } });
    expect(copies[1]).toMatchObject({ target: { zone: "far" } });
    expect(copies[2]).toMatchObject({ pulls: [`${copies[3].id}:d`, "hatch"] });
    expect(copies[4]).toMatchObject({ target: { scene: 5 } });
  });

  it("гвинт лишається круглим, за який бік не тягни", () => {
    const spiral: WorldNode = { id: "s", kind: "stairs", at: [0, 0, 0], yaw: 0, size: [2400, 3000, 2400], turn: "spiralLeft", material: "timber" };
    expect(resizeNode(spiral, 0, 3000)).toMatchObject({ size: [3000, 3000, 3000] });
    expect(resizeNode(spiral, 2, 2000)).toMatchObject({ size: [2000, 3000, 2000] });
    expect(resizeNode(spiral, 1, 4000)).toMatchObject({ size: [2400, 4000, 2400] });
  });

  it("вирівнює й розкладає рівно", () => {
    const row = [buildCrate("a", [0, 0, 0]), buildCrate("b", [1000, 0, 700]), buildCrate("c", [9000, 0, 100])];
    expect(new Set(alignNodes(row, 2, "min").map(({ at }) => at[2])).size).toBe(1);
    expect(alignNodes(row, 0, "max").map(({ at }) => at[0])).toEqual([9000, 9000, 9000]);
    expect(alignNodes(row, 0, "center").map(({ at }) => at[0])).toEqual([4500, 4500, 4500]);
    expect(alignNodes([], 0, "min")).toEqual([]);
    expect(spreadNodes(row, 0).map(({ at }) => at[0])).toEqual([0, 4500, 9000]);
    expect(spreadNodes(row.slice(0, 2), 0)).toEqual(row.slice(0, 2));
  });

  it("порожнє значення прибирає поле", () => {
    expect("name" in setNodeField({ ...buildCrate("a"), name: "Скриня" }, "name", "")).toBe(false);
    expect(setNodeField(buildCrate("a"), "isLocked", true).isLocked).toBe(true);
    expect("group" in groupNodes([{ ...buildCrate("a"), group: "x" }], null)[0]).toBe(false);
    expect(groupNodes([buildCrate("a")], "y")[0].group).toBe("y");
  });
});

describe("коробка вузла", () => {
  it("у кожного вузла млина є скінченна коробка додатного розміру", () => {
    for (const node of buildMillWorld().nodes) {
      const box = findNodeBox(node);
      expect(box.size.every((size) => size >= 0 && Number.isFinite(size)), node.id).toBe(true);
    }
    expect(findNodeBox(terrain).size).toEqual([1000, 12, 1000]);
  });
  it("озеро лежить під своєю поверхнею, а водоспад стоїть над своїм дном", () => {
    const water = (style: "still" | "fall"): WorldNode => ({ id: style, kind: "water", at: [0, 1000, 0], yaw: 0, size: [4000, 3000, 500], style });
    expect(findBounds([water("still")])).toMatchObject({ min: [-2000, -2000, -250], max: [2000, 1000, 250] });
    expect(findBounds([water("fall")])).toMatchObject({ min: [-2000, 1000, -250], max: [2000, 4000, 250] });
  });
  it.each([
    ["none", [1200, 3000, 4000], 0, [-600, 0], [600, 4000]],
    ["none", [1200, 3000, 4000], 90, [0, -600], [4000, 600]],
    ["spiralLeft", [2400, 3000, 2400], 0, [-1200, -1200], [1200, 1200]],
    ["spiralRight", [2400, 3000, 2400], 90, [-1200, -1200], [1200, 1200]],
  ] as const)("рамка сходів %s розміром %j під кутом %i збігається з ними самими", (turn, size, yaw, [left, back], [right, front]) => {
    const bounds = findBounds([{ id: "s", kind: "stairs", at: [5000, 200, 7000], yaw, size, turn, material: "timber" }]);
    expect(bounds?.min.map(Math.round)).toEqual([5000 + left, 200, 7000 + back]);
    expect(bounds?.max.map(Math.round)).toEqual([5000 + right, 3200, 7000 + front]);
  });
  it("межі й центр рахують поворот", () => {
    const bounds = findBounds([buildTestWall("w", { yaw: 90 })])!;
    expect(bounds.max.map(Math.round)).toEqual([200, 3000, 3000]);
    expect(findPivot([buildTestWall("w", { at: [500, 100, 0] })])).toEqual([500, 100, 0]);
    expect(findPivot([])).toEqual([0, 0, 0]);
    expect(isPointInBox(findNodeBox(buildTestWall("w", { yaw: 90 })), 0, 2900)).toBe(true);
    expect(isPointInBox(findNodeBox(buildTestWall("w", { yaw: 90 })), 2900, 0)).toBe(false);
  });
});

describe("межі розмірів", () => {
  const samples: Record<SizedNode["kind"], object> = {
    cut: {}, water: { style: "river" }, slab: { material: "planks", holes: [] }, wall: { material: "planks", openings: [] }, stairs: { material: "planks", turn: "none" }, ladder: { material: "planks" },
    roof: { material: "planks", shape: "hip" }, bridge: { style: "rope", rise: 0 }, block: { material: "planks", shape: "box" }, hatch: { material: "planks" }, zone: { use: "note" }, asset: { assetId: 1, version: 1, scale: 1 },
  };
  it.each(Object.entries(samples) as [SizedNode["kind"], object][])("%s: затиснутий розмір приймає сервер, більший — ні", (kind, fields) => {
    const build = (size: readonly number[]) => ({ id: "x", kind, at: [0, 0, 0], yaw: 0, size: [...size], ...fields });
    const top = SIZE_TOPS[kind];
    expect(parseWorldNode(build(clampSize(kind, [1e9, 1e9, 1e9])))).not.toBeNull();
    expect(parseWorldNode(build(clampSize(kind, [0, 0, 0])))).not.toBeNull();
    for (const axis of [0, 1, 2]) expect(parseWorldNode(build(top.map((value, index) => (index === axis ? value + 1 : value))))).toBeNull();
  });
});
