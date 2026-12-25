import { describe, expect, it } from "vitest";
import { findActorBody, findEyePoint } from "@/rules/world3d/actor-body";

describe("габарит тіла", () => {
  it("росте з розміром, а невідомий розмір вважає середнім", () => {
    const radii = ["TINY", "SMALL", "medium", "LARGE", "HUGE", "GARGANTUAN"].map((size) => findActorBody(size).radius);
    expect(radii).toEqual([...radii].sort((left, right) => left - right));
    for (const size of [null, undefined, "SWARM"]) expect(findActorBody(size)).toEqual(findActorBody("MEDIUM"));
  });

  it("очі нижче за маківку", () => {
    expect(findEyePoint([10, 100, 20], findActorBody("MEDIUM"))).toEqual([10, 1720, 20]);
  });
});
