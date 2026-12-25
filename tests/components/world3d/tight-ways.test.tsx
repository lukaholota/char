import { describe, expect, it } from "vitest";
import type { ActorCrew, CrewActor } from "@/components/games/world3d/actors/actor-crew";
import { planMove } from "@/components/games/world3d/session/world-planner";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findWorldPath } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import { TIGHT_NODES, TIGHT_WAYS, type TightWay } from "../../fixtures/world3d/tight-ways";

const space = buildWorldSpace(TIGHT_NODES);
const crew = { list: () => [] } as unknown as ActorCrew;
const buildActor = ({ from, size }: TightWay) => ({ key: "hero:1", person: { name: "Мара", conditions: [], isDown: false }, view: { at: from, size, mode: "walk", revision: 1, isFoe: false } }) as unknown as CrewActor;

describe("вузькі, низькі й круті місця", () => {
  it.each(TIGHT_WAYS)("$name", (way) => {
    const outcome = planMove(space, crew, buildActor(way), way.goal, null);
    expect(outcome.ok ? outcome.move.mode : null).toBe(way.mode);
    const onFoot = findWorldPath(space, { from: way.from, goal: way.goal, body: findActorBody(way.size), mode: "walk" });
    expect(onFoot.ok).toBe(way.mode === "walk");
  }, 30_000);
});
