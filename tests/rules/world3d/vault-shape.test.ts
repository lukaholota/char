import { describe, expect, it } from "vitest";
import { findVaultHeight } from "@/rules/world3d/vault-shape";

const vault = { size: [20_000, 2500, 12_000] as [number, number, number] };

describe("низ склепіння", () => {
  it("найвищий посередині й сходить до нуля на краях і поза ними", () => {
    expect(findVaultHeight(vault, 0, 0)).toBe(2500);
    for (const [x, z] of [[10_000, 0], [-10_000, 3000], [0, 6000], [2000, -6000], [15_000, 0]]) expect(findVaultHeight(vault, x, z)).toBe(0);
  });

  it("симетричний і від середини до краю лише спадає", () => {
    const heights = [0, 2000, 4000, 6000, 8000, 10_000].map((x) => findVaultHeight(vault, x, 1000));
    expect(heights).toEqual([...heights].sort((a, b) => b - a));
    expect(findVaultHeight(vault, -4000, -1000)).toBe(findVaultHeight(vault, 4000, 1000));
  });
});
