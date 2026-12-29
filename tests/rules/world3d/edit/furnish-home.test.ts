import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { listChimneyRoofs, listOwnChimneys } from "@/rules/world3d/edit/chimney";
import { applyEdits } from "@/rules/world3d/edit/document";
import { furnishHome } from "@/rules/world3d/edit/furnish-home";
import { buildHomestead, dressHomestead } from "@/rules/world3d/edit/homestead";
import { findNodeBox } from "@/rules/world3d/edit/node-box";
import { buildOpeningKey, EMPTY_RUNTIME, type PropNode, type WallNode, type WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { placeLocal } from "@/rules/world3d/units";
import { buildDocument, buildTestWall, createIds } from "./helpers";

const TRADE_MARKS = ["fishRack", "dryHerbs", "workbench"] as const;
const land = buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [4, 4], side: 16, cell: 1000, findHeight: () => 0, findPaint: () => "grass" });
const isProp = (node: WorldNode): node is PropNode => node.kind === "prop";
const isWall = (node: WorldNode): node is WallNode => node.kind === "wall";

function settle(seed: number) {
  const before = buildDocument(land);
  const makeId = createIds();
  const home = buildHomestead(before, { seed, at: [0, 0, 0], yaw: 0, group: "Хата" }, makeId);
  if ("short" in home) throw new Error(home.short);
  const { nodes } = applyEdits(applyEdits(before, home.edits), { put: dressHomestead(before, home, makeId) });
  const things = nodes.filter(isProp).filter(({ group, name }) => group === "Хата" && !name);
  return { nodes, things };
}
const findTrade = ({ things }: ReturnType<typeof settle>) => TRADE_MARKS.filter((mark) => things.some(({ model }) => model === mark));

describe("речі господаря в новій хаті", () => {
  it("шістдесят хат: у кожній одне ремесло й постіль, а від дверей до ліжка можна пройти", () => {
    for (let seed = 0; seed < 60; seed += 1) {
      const home = settle(seed);
      const bed = home.things.find(({ model }) => model === "bed");
      expect({ seed, trades: findTrade(home).length, bed: Boolean(bed) }).toEqual({ seed, trades: 1, bed: true });
      const [door] = home.nodes.filter(isWall).flatMap((wall) => wall.openings.filter(({ kind }) => kind === "door").map((opening) => ({ wall, opening })));
      const [x, , z] = placeLocal(door.wall.at, door.wall.yaw, [door.opening.at, 0, 0]);
      const beside = [-1, 1].map((side) => placeLocal(bed!.at, bed!.yaw, [0, 0, side * (findNodeBox(bed!).size[2] / 2 + 700)]));
      const space = buildWorldSpace(home.nodes, { ...EMPTY_RUNTIME, openings: { [buildOpeningKey(door.wall.id, door.opening.id)]: "open" } });
      const isReached = beside.some(([goalX, , goalZ]) => findWorldPath(space, { from: [x, door.wall.at[1] + 60, z - 1200], goal: [goalX, door.wall.at[1] + 60, goalZ], body: findActorBody("MEDIUM"), mode: "walk" }).ok);
      expect({ seed, reached: isReached }).toEqual({ seed, reached: true });
    }
  }, 60_000);

  it("вогнище є в більшості хат кожного плану, і над кожним рівно один димар на даху", () => {
    const warm = [0, 0, 0];
    for (let seed = 0; seed < 30; seed += 1) {
      const { nodes, things } = settle(seed);
      const hearths = things.filter(({ model }) => model === "hearth");
      const chimneys = nodes.filter(isProp).filter(({ model }) => model === "village-chimney");
      expect({ seed, spots: chimneys.map(({ at }) => [at[0], at[2]]) }).toEqual({ seed, spots: hearths.map(({ at }) => [at[0], at[2]]) });
      expect(listOwnChimneys(nodes, listChimneyRoofs(nodes))).toEqual(chimneys);
      expect(chimneys.every(({ group }) => group === "Хата")).toBe(true);
      warm[seed % 3] += hearths.length;
    }
    expect(warm.map((count, plan) => count >= [4, 8, 8][plan])).toEqual([true, true, true]);
  }, 30_000);

  it("сусідні хати різняться, і в кожному плані дому трапляються всі три ремесла", () => {
    const trades = Array.from({ length: 9 }, (_, seed) => findTrade(settle(seed))[0]);
    for (const plan of [0, 1, 2]) expect(new Set([trades[plan], trades[plan + 3], trades[plan + 6]]).size).toBe(3);
    expect(trades.slice(1).every((trade, index) => trade !== trades[index])).toBe(true);
  });

  it("надворі й у тісній коморі не ставить нічого", () => {
    const plan = { at: [0, 0, 0] as [number, number, number], seed: 0, group: "Хата" };
    expect(furnishHome(land, plan, createIds())).toEqual([]);
    const closet = [0, 90, 180, 270].map((yaw, index) => buildTestWall(`w${index}`, { yaw, at: ([[0, 0, -1000], [1000, 0, 0], [0, 0, 1000], [-1000, 0, 0]] as [number, number, number][])[index], size: [2400, 3000, 300] }));
    expect(furnishHome(closet, plan, createIds())).toEqual([]);
  });
});
