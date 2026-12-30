import { describe, expect, it } from "vitest";
import { findHoverMm } from "@/rules/world3d/creatures/creature-hover";

describe("findHoverMm", () => {
  it("літуни висять, решта стоїть", () => {
    expect(findHoverMm("beholder")).toBeGreaterThan(0);
    expect(findHoverMm("imp")).toBeGreaterThan(0);
    for (const key of ["wolf", "constructor", "", null, undefined]) expect(findHoverMm(key)).toBeUndefined();
  });
});
