import { describe, expect, it } from "vitest";
import { keepBareSkin } from "@/components/games/world3d/hero/tailored-parts";
import type { HeroCore } from "@/components/games/world3d/hero/tailored-parts";

// Смужка з чотирьох трикутників: 012, 123, 234, 345.
const core = { spots: new Float32Array(18), corners: Uint16Array.of(0, 1, 2, 3, 4, 5), index: Uint16Array.of(0, 1, 2, 1, 2, 3, 2, 3, 4, 3, 4, 5) } as unknown as HeroCore;

describe("keepBareSkin", () => {
  it("під головою лишає крайнє кільце шкіри", () => {
    expect([...keepBareSkin(core, [], [0, 1, 2, 3, 4], [])]).toEqual([1, 2, 3, 2, 3, 4, 3, 4, 5]);
  });

  it("під одягом ховає все, що він накрив", () => {
    expect([...keepBareSkin(core, [], [], [[0, 1, 2, 3, 4]])]).toEqual([3, 4, 5]);
  });

  it("на спині під шиєю лишає шкіру, до якої погруддя голови не дістає", () => {
    const rests = [0, 1.45, -0.1, ...Array.from({ length: 5 }, () => [0, 1.6, -0.1]).flat()];
    expect([...keepBareSkin(core, rests, [0, 1, 2, 3, 4, 5], [])]).toEqual([0, 1, 2]);
  });
});
