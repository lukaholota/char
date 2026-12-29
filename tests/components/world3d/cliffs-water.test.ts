import { describe, expect, it } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { carveCliffs, type Wall } from "@/components/games/world3d/draw-cliffs";
import { finishSteps } from "@/rules/world3d/movement/steps";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";

const { nodes } = buildWorldFromTemplate("mill");
const falls = nodes.filter((node) => node.kind === "water" && node.style === "fall");

/// Брили сцени: стінка, на якій стоїть кожна, і її найвища точка.
function listBlocks(isFlooded: boolean) {
  const ground = readGround(isFlooded ? nodes : nodes.filter(({ kind }) => kind !== "water"));
  const { geometry, blocks } = finishSteps(carveCliffs(ground, ground.terrains, "high"));
  const position = geometry!.getAttribute("position");
  return [...blocks].map(([key, { corners: [from, to] }]) => {
    let top = -Infinity;
    for (let corner = from; corner < to; corner += 1) top = Math.max(top, position.getY(corner));
    return { key, top, wall: JSON.parse(key.slice(key.indexOf("{"))) as Wall };
  });
}

describe("брили біля води", () => {
  const flooded = listBlocks(true);
  const wet = flooded.filter(({ wall }) => wall.water !== undefined);
  const drained = new Map(listBlocks(false).map((block) => [block.key, block]));

  it("жодна намальована брила не ховає верх під водою", () => {
    const drawn = wet.filter(({ top }) => top > -Infinity);
    expect(drawn.length).toBeGreaterThan(50);
    expect(drawn.filter(({ wall, top }) => top < wall.water! + 0.1)).toEqual([]);
  });

  it("без правила такі брили у млині були б", () => {
    const sunken = wet.filter(({ key, wall }) => drained.get(key.replace(/,"water":[-\d.]+/, ""))!.top < wall.water!);
    expect(sunken.length).toBeGreaterThan(50);
  });

  it("брили без води поруч стоять так само, як у сухій сцені", () => {
    const dry = flooded.filter(({ wall }) => wall.water === undefined);
    expect(dry.length).toBeGreaterThan(50);
    expect(dry.filter(({ key, top }) => drained.get(key)?.top !== top)).toEqual([]);
  });

  it("стінка під водоспадом бачить нижню воду, а не потік над собою", () => {
    expect(falls.length).toBeGreaterThan(0);
    for (const { at: [x, y, z], size } of falls) {
      const under = flooded.map(({ wall }) => wall).filter(({ x: atX, z: atZ, out }) => {
        const along = atZ + out[1] * 0.7 - z / 1000;
        return Math.abs(atX + out[0] * 0.7 - x / 1000) < size[0] / 2000 + 2 && along > -1.9 && along < 1;
      });
      expect(under.length).toBeGreaterThan(0);
      expect(under.filter(({ water = -Infinity }) => water > y / 1000 + 0.1)).toEqual([]);
    }
  });
});
