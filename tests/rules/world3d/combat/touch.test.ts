import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import { canTouchThing } from "@/rules/world3d/combat/touch";
import { EMPTY_RUNTIME, type WorldNode, type WorldRuntime } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { isThingInReach, listWorldThings } from "@/rules/world3d/things";
import type { Vec3Mm } from "@/rules/world3d/units";

const body = findActorBody("MEDIUM");
const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [20_000, 300, 20_000], material: "planks", holes: [] };
const wall: WorldNode = {
  id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [12_000, 3000, 200], material: "planks",
  openings: [{ id: "door", kind: "door", at: 0, width: 1000, height: 2100, sill: 0 }, { id: "window", kind: "window", at: 2500, width: 900, height: 1000, sill: 1000 }],
};
const lamp: WorldNode = { id: "lamp", kind: "light", at: [-3000, 1800, 600], yaw: 0, style: "lantern", color: 0xffffff, power: 60, reach: 9000 };
const hatch: WorldNode = { id: "hatch", kind: "hatch", at: [0, 0, 5000], yaw: 0, size: [1200, 80, 1200], material: "planks" };
const holed: WorldNode = { ...floor, holes: [{ x: 0, z: 5000, w: 1200, d: 1200 }] };

function canTouch(nodes: WorldNode[], key: string, from: Vec3Mm, runtime: WorldRuntime = EMPTY_RUNTIME) {
  const thing = listWorldThings(nodes, runtime).find((candidate) => candidate.key === key)!;
  return canTouchThing(buildWorldSpace(nodes, runtime), nodes, thing, from, body);
}

describe("дотягнутися до речі", () => {
  it("двері й вікно — з обох боків і зачинені, і відчинені", () => {
    for (const z of [900, -900]) for (const state of ["open", "closed"] as const) for (const [key, x] of [["wall:door", 0], ["wall:window", 2500]] as const)
      expect(canTouch([floor, wall], key, [x, 0, z], { ...EMPTY_RUNTIME, openings: { [key]: state } }), `${key} ${state} ${z}`).toBe(true);
  });

  it("далі за руку — ні", () => {
    expect(canTouch([floor, wall], "wall:door", [0, 0, 6000])).toBe(false);
  });

  it("світло за стіною — ні, той самий бік — так, меблі не заважають", () => {
    expect(canTouch([floor, wall, lamp], "lamp", [-3000, 0, 1800])).toBe(true);
    expect(canTouch([floor, wall, lamp], "lamp", [-3000, 0, -900])).toBe(false);
    const hearth: WorldNode = { id: "hearth", kind: "prop", at: [-3000, 0, 600], yaw: 0, model: "hearth", scale: 1 };
    expect(canTouch([floor, wall, lamp, hearth], "lamp", [-3000, 0, 1900])).toBe(true);
  });

  it("чужа стіна між героєм і дверима", () => {
    const partition: WorldNode = { id: "partition", kind: "wall", at: [0, 0, 700], yaw: 0, size: [12_000, 3000, 200], material: "planks", openings: [] };
    expect(canTouch([floor, wall, partition], "wall:door", [0, 0, 1500])).toBe(false);
  });

  it("ляда — згори й знизу; річ поверхом нижче — ні", () => {
    expect(canTouch([holed, hatch], "hatch", [1100, 0, 5000])).toBe(true);
    expect(canTouch([holed, hatch], "hatch", [300, -2300, 5000])).toBe(true);
    const below: WorldNode = { ...lamp, id: "below", at: [3000, -900, -3000] };
    expect(canTouch([holed, below], "below", [3000, 0, -3000])).toBe(false);
  });

  it.each(["mill", "salt"] as const)("у світі «%s» до кожних дверей, ляди й світла можна дотягтися бодай звідкись", (template) => {
    const { nodes } = buildWorldFromTemplate(template);
    const space = buildWorldSpace(nodes, EMPTY_RUNTIME);
    const steps = Array.from({ length: 13 }, (_, index) => (index - 6) * 420);
    const unreachable = listWorldThings(nodes, EMPTY_RUNTIME).filter((thing) => {
      const stands = steps.flatMap((x) => steps.flatMap((z) => space.listSurfaces(thing.at[0] + x, thing.at[2] + z).map(({ y }): Vec3Mm => [thing.at[0] + x, y, thing.at[2] + z])));
      const near = stands.filter((at) => isThingInReach(thing, at) && space.isBodyClear(at, body));
      return near.length > 0 && !near.some((at) => canTouchThing(space, nodes, thing, at, body));
    });
    expect(unreachable.map(({ key }) => key)).toEqual([]);
  });
});
