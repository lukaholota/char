import { describe, expect, it } from "vitest";
import { applyEdits, applyStep, buildStep, reverseStep } from "@/rules/world3d/edit/document";
import { dropLostLinks, followLinks } from "@/rules/world3d/edit/follow-links";
import { removeOpening } from "@/rules/world3d/edit/openings";
import type { PropNode, WallOpening, WorldNode, ZoneNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { buildCrate, buildDocument, buildTestWall } from "./helpers";

const buildZone = (id: string, target?: ZoneNode["target"]): ZoneNode => ({ id, kind: "zone", at: [0, 0, 0], yaw: 0, size: [1000, 1000, 1000], use: target && "scene" in target ? "exit" : "portal", ...(target && { target }) });
const buildLever = (id: string, pulls: string[]): PropNode => ({ id, kind: "prop", at: [0, 0, 0], yaw: 0, model: "barrel", scale: 1, pulls });
const lamp: WorldNode = { id: "lamp", kind: "light", at: [0, 0, 0], yaw: 0, style: "torch", color: 0, power: 1, reach: 1000 };
const door: WallOpening = { id: "door", kind: "door", at: 0, width: 1200, height: 2200, sill: 0 };
const wall = buildTestWall("wall", { openings: [door, { ...door, id: "window", kind: "window", at: 2000 }] });
const world = buildDocument([buildZone("altar"), buildZone("exit", { scene: 5 }), lamp, buildLever("lever", ["wall:door", "lamp", "wall:window"]), buildZone("mirror", { zone: "altar" }), wall]);
const read = (edits: Parameters<typeof followLinks>[1]) => {
  const { nodes } = applyEdits(world, followLinks(world.nodes, edits));
  return { mirror: nodes.find(({ id }) => id === "mirror") as ZoneNode, lever: nodes.find(({ id }) => id === "lever") as PropNode, nodes };
};

describe("посилання на прибране", () => {
  it("зникають у тому самому кроці й повертаються разом із ним", () => {
    const step = buildStep(world, "Видалення", followLinks(world.nodes, { remove: ["altar", "wall"] }))!;
    const after = applyStep(world, step);
    expect(after.nodes.map(({ id }) => id)).toEqual(["exit", "lamp", "lever", "mirror"]);
    expect(after.nodes.find(({ id }) => id === "mirror")).toEqual(buildZone("mirror"));
    expect(after.nodes.find(({ id }) => id === "lever")).toMatchObject({ pulls: ["lamp"] });
    expect(after.nodes.map(parseWorldNode)).toEqual(after.nodes);
    expect(applyStep(after, reverseStep(step))).toEqual(world);
  });

  it("одні двері, прибрані чи зроблені аркою, не чіпають решти стіни", () => {
    expect(read({ put: [removeOpening(wall, "door")] }).lever.pulls).toEqual(["lamp", "wall:window"]);
    expect(read({ put: [{ ...wall, openings: [{ ...door, kind: "arch" }, wall.openings[1]] }] }).lever.pulls).toEqual(["lamp", "wall:window"]);
  });

  it("важіль без жодної речі лишається важелем", () => {
    expect(read({ remove: ["wall", "lamp"] }).lever.pulls).toEqual([]);
  });

  it("правка того ж вузла в тому ж кроці не губиться, а прибраний не воскресає", () => {
    expect(read({ remove: ["altar"], put: [{ ...buildZone("mirror", { zone: "altar" }), name: "Дзеркало" }] }).mirror).toEqual({ ...buildZone("mirror"), name: "Дзеркало" });
    expect(read({ remove: ["altar", "mirror"] }).mirror).toBeUndefined();
  });

  it("де нічого не зникло, правка та сама, навіть коли ціль зламалася раніше", () => {
    const nodes = [...world.nodes, buildZone("torn", { zone: "nowhere" })];
    for (const edits of [{ put: [{ ...wall, yaw: 90 }] }, { remove: ["lever"] }, { put: [buildCrate("new")] }, {}]) expect(followLinks(nodes, edits)).toBe(edits);
    const { put } = followLinks(nodes, { remove: ["altar"] });
    expect(put?.map(({ id }) => id)).toEqual(["mirror"]);
  });
});

describe("заготовка в іншому світі", () => {
  const copies = [buildZone("a", { zone: "b" }), buildZone("b", { zone: "altar" }), buildLever("c", ["wall:door", "lamp"]), buildZone("d", { scene: 5 }), buildZone("e", { scene: 9 }), lamp];

  it("тримає звʼязки набору й відомі сцени, решту прибирає й називає, у кого", () => {
    const { put, cleared } = dropLostLinks(copies, [], [5]);
    expect(put).toEqual([copies[0], buildZone("b"), buildLever("c", ["lamp"]), copies[3], { ...buildZone("e"), use: "exit" }, lamp]);
    expect(cleared.map(({ id }) => id)).toEqual(["b", "c", "e"]);
  });

  it("у своєму світі не міняє нічого", () => {
    const { put, cleared } = dropLostLinks(copies, world.nodes, [5, 9]);
    expect(put).toEqual(copies);
    expect(cleared).toEqual([]);
  });
});
