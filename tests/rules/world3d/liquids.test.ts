import { describe, expect, it } from "vitest";
import { findActorBody } from "@/rules/world3d/actor-body";
import type { WaterNode, WaterStyle, WorldNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { findWorldPath } from "@/rules/world3d/path";
import { planPath } from "@/rules/world3d/path-plan";
import { listLightSources } from "@/rules/world3d/pool-glows";
import { listShiningLamps } from "@/rules/world3d/sight/light";
import { buildWorldSpace } from "@/rules/world3d/space";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";

const HERO = findActorBody("MEDIUM");
const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [30_000, 300, 30_000], material: "planks", holes: [] };
const pool = (style: WaterStyle, size: [number, number, number] = [4000, 300, 4000]): WaterNode => ({ id: "pool", kind: "water", style, at: [0, 100, 0], yaw: 0, size });

describe("лава й кислота", () => {
  it.each(["river", "still", "marsh", "lava", "acid", "fall"] as const)("мапа з «%s» лишається чинною", (style) => {
    expect(parseWorldNode(pool(style))).not.toBeNull();
  });

  it.each(["lava", "acid"] as const)("%s навіть по кісточки — важка й небезпечна, і на плитах теж", (style) => {
    const space = buildWorldSpace([floor, pool(style)]);
    expect(space.findSurfaceNear([0, 0, 0])).toMatchObject({ isDifficult: true, hazard: style });
    expect(space.findSurfaceNear([6000, 0, 0])).toMatchObject({ isDifficult: false });
    expect(space.findSurfaceNear([6000, 0, 0])?.hazard).toBeUndefined();
  });

  it("вода такої мілини нікому не шкодить", () => {
    expect(buildWorldSpace([floor, pool("still")]).findSurfaceNear([0, 0, 0])).toMatchObject({ isDifficult: false });
  });

  it("кроки шляху крізь калюжу позначені небезпечними", () => {
    const space = buildWorldSpace([floor, pool("lava", [30_000, 300, 4000])]);
    const found = findWorldPath(space, { from: [0, 0, -5000], goal: [0, 0, 5000], body: HERO, mode: "walk" });
    if (!found.ok) throw new Error(found.reason);
    const { steps } = planPath(space, found.path, HERO, null);
    expect(steps.some(({ hazard }) => hazard === "lava")).toBe(true);
    expect(steps.at(-1)?.hazard).toBeUndefined();
  });

  it("світяться самі й освітлюють довкола, а вода — ні", () => {
    expect(listLightSources([pool("still"), floor])).toEqual([]);
    const lava = listLightSources([pool("lava")]);
    expect(lava).toHaveLength(1);
    expect(parseWorldNode({ ...lava[0], id: "glow" })).not.toBeNull();
    expect(listLightSources([pool("acid")])[0].color).not.toBe(lava[0].color);
    expect(listShiningLamps({ nodes: [pool("lava")] }, EMPTY_RUNTIME)).toHaveLength(1);
  });

  it("велике озеро світиться в кількох місцях, і жодне не виходить за його межі", () => {
    const glows = listLightSources([pool("lava", [40_000, 300, 12_000])]);
    expect(glows).toHaveLength(8);
    expect(new Set(glows.map(({ id }) => id)).size).toBe(8);
    expect(glows.every(({ at: [x, , z] }) => Math.abs(x) < 20_000 && Math.abs(z) < 6000)).toBe(true);
  });
});
