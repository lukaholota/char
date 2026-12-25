import { describe, expect, it } from "vitest";
import type { LightNode, PropNode, WorldNode } from "@/rules/world3d/nodes";
import { addOwnLights, followLights } from "@/rules/world3d/edit/lights";
import { moveNodes, scaleNodes, turnNodes } from "@/rules/world3d/edit/transform";
import { buildPropLight, findOwnLights } from "@/rules/world3d/prop-lights";
import { buildCrate } from "./helpers";

const lamp: PropNode = { id: "lamp", kind: "prop", model: "oilLamp", at: [1000, 800, 2000], yaw: 30, scale: 1, group: "Хата" };
const glow = buildPropLight(lamp, "glow") as LightNode;
const street: LightNode = { ...glow, id: "street", at: [9000, 2100, 0] };
const world: WorldNode[] = [lamp, glow, street, buildCrate("crate")];
const follow = (after: WorldNode[], nodes = world) => followLights(nodes, { put: after }).put ?? [];
const isLitBy = (put: readonly WorldNode[]) => {
  const [prop, ...rest] = put;
  return prop.kind === "prop" && findOwnLights(prop, rest).map(({ id }) => id).join() === "glow" && rest.length === 1;
};

describe("світло йде за своїм предметом", () => {
  it.each([
    ["пересунули", moveNodes([lamp], [3000, 500, -1000])],
    ["повернули", turnNodes([lamp], lamp.at, 90)],
    ["повернули довкола чужої точки", turnNodes([lamp], [0, 0, 0], -45)],
    ["збільшили", scaleNodes([lamp], lamp.at, 2.5)],
  ])("%s", (_, after) => expect(isLitBy(follow(after))).toBe(true));

  it("прибрали предмет — зникло і його світло, а чуже лишилося", () => {
    expect(followLights(world, { remove: ["lamp"] }).remove).toEqual(["lamp", "glow"]);
  });

  it("таємний предмет не видає себе світлом, а знята група знімається з обох", () => {
    const { group: _, ...free } = lamp;
    const [, light] = follow([{ ...free, isSecret: true }]);
    expect(light).toMatchObject({ id: "glow", isSecret: true });
    expect(light).not.toHaveProperty("group");
  });

  it("не чіпає світла, яке рухають разом із предметом, замкнули чи відставили", () => {
    const both = moveNodes([lamp, glow], [500, 0, 0]);
    expect(follow(both)).toEqual(both);
    const moved = moveNodes([lamp], [500, 0, 0]);
    expect(follow(moved, [lamp, { ...glow, isLocked: true }, street])).toEqual(moved);
    expect(follow(moved, [lamp, street])).toEqual(moved);
    expect(followLights(world, { remove: ["crate"] }).remove).toEqual(["crate"]);
  });
});

it("копія свічника бере і його світло, але не двічі", () => {
  expect(addOwnLights(world, [lamp]).map(({ id }) => id)).toEqual(["lamp", "glow"]);
  expect(addOwnLights(world, [lamp, glow])).toHaveLength(2);
});
