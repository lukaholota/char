import { describe, expect, it } from "vitest";
import { readCell } from "@/rules/world3d/edit/trim";
import { VIGNETTE_IDS, VIGNETTES, type Vignette } from "@/rules/world3d/edit/vignette-sets";
import { buildVignette, drawTrace, type VignettePlan } from "@/rules/world3d/edit/vignettes";
import { DIFFICULT_PAINTS, type PropNode, type TerrainNode, type WorldNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { WORLD_PROPS } from "@/rules/world3d/props";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { rotateFlat } from "@/rules/world3d/units";
import { buildTestSlab, buildTestWall, createIds } from "./helpers";

const buildLand = (findHeight: (x: number) => number = () => 0) => buildTerrainTiles({ corner: [-8000, 0, -8000], tiles: [1, 1], side: 16, cell: 1000, findHeight, findPaint: () => "grass" });
const place = (patch: Partial<VignettePlan> = {}) => buildVignette({ vignette: VIGNETTES.camp, seed: 0, at: [0, 0, 0], yaw: 0, nodes: buildLand(), marks: { group: "Стоянка" }, ...patch }, createIds());
const listProps = (nodes: readonly WorldNode[]) => nodes.filter((node): node is PropNode => node.kind === "prop");
const SETS: [string, Vignette][] = VIGNETTE_IDS.map((id) => [id, VIGNETTES[id]]);

describe.each(SETS)("набір «%s»", (_, vignette) => {
  it("щонайменше три різні склади, і кожен проходить перевірку світу", () => {
    expect(vignette.variants.length).toBeGreaterThanOrEqual(3);
    vignette.variants.forEach((variant, seed) => {
      const nodes = place({ vignette, seed });
      expect(listProps(nodes)).toHaveLength(variant.parts.length);
      for (const node of nodes) expect(parseWorldNode(node)).toEqual(node);
    });
  });
  it("слід не робить землю важкопрохідною", () => {
    for (const { trace } of vignette.variants) if (trace) expect(DIFFICULT_PAINTS.includes(trace.paint)).toBe(false);
  });
  it("тверді речі не стоять одна в одній", () => {
    vignette.variants.forEach(({ parts }) => {
      const solid = parts.filter(({ model, above }) => !above && WORLD_PROPS[model].body !== "none").map(({ model, at, scale = 1 }) => ({ model, at, radius: Math.min(WORLD_PROPS[model].size[0], WORLD_PROPS[model].size[2]) * scale / 2 }));
      solid.forEach((left, index) => solid.slice(index + 1).forEach((right) => {
        expect(Math.hypot(left.at[0] - right.at[0], left.at[1] - right.at[1]), `${left.model} і ${right.model}`).toBeGreaterThan((left.radius + right.radius) * 0.9);
      }));
    });
  });
});

describe("поставлена сценка", () => {
  it("стільці коло столу дивляться на стіл", () => {
    for (const { parts } of VIGNETTES.setTable.variants) for (const { model, at: [x, z], yaw } of parts) {
      if (model !== "chair") continue;
      const front = rotateFlat(0, -1, yaw);
      expect((front.x * -x + front.z * -z) / Math.hypot(x, z)).toBeGreaterThan(0.9);
    }
  });
  it("те саме зерно дає те саме, сусіднє — інший склад", () => {
    expect(place()).toEqual(place());
    expect(listProps(place({ seed: 1 })).map(({ model }) => model)).not.toEqual(listProps(place()).map(({ model }) => model));
  });
  it("поворот повертає всю групу довкола точки", () => {
    const [straight, turned] = [listProps(place()), listProps(place({ yaw: 90 }))];
    turned.forEach(({ at }, index) => expect(Math.hypot(at[0] - straight[index].at[2], at[2] + straight[index].at[0])).toBeLessThan(3));
  });
  it("кожна річ стоїть на землі під собою, а на підлозі — на її рівні", () => {
    for (const { at } of listProps(place({ nodes: buildLand((x) => x / 10) }))) expect(Math.abs(at[1] - at[0] / 10)).toBeLessThan(3);
    const floor = buildTestSlab("floor", { at: [0, 3000, 0], size: [16000, 240, 16000] });
    for (const { at } of listProps(place({ at: [0, 3000, 0], nodes: [...buildLand(), floor] }))) expect(at[1]).toBe(3000);
    const low = buildTestSlab("low", { at: [0, 60, 0], size: [16000, 240, 16000] });
    for (const { at } of listProps(place({ at: [0, 60, 0], nodes: [...buildLand(), low] }))) expect(at[1]).toBe(60);
  });
  it("вогнище світить, а в групі всі речі", () => {
    const nodes = place();
    expect(nodes.some(({ kind }) => kind === "light")).toBe(true);
    for (const { group } of listProps(nodes)) expect(group).toBe("Стоянка");
  });
  it("річ, яка потрапила б у стіну чи воду, не ставиться", () => {
    const wall = buildTestWall("w", { at: [-2000, 0, -1500], size: [3000, 3000, 3000] });
    const models = (nodes: WorldNode[]) => listProps(place({ nodes: [...buildLand(), ...nodes] })).map(({ model }) => model);
    expect(models([wall])).not.toContain("tent");
    expect(models([wall])).toContain("campfire");
    expect(models([{ id: "pond", kind: "water", style: "still", at: [0, 0, 0], yaw: 0, size: [16000, 1000, 16000] }])).toEqual([]);
  });
  it("камінь сценки не лягає впритул до стіни, решта може тулитися", () => {
    const only = (model: "stones" | "crate") => ({ ...VIGNETTES.camp, variants: [{ parts: [{ model, at: [0, 0] as const, yaw: 0 }] }] });
    const wall = buildTestWall("w", { at: [0, 0, 1400], size: [6000, 3000, 300] });
    expect(listProps(place({ vignette: only("stones"), nodes: [...buildLand(), wall] }))).toEqual([]);
    expect(listProps(place({ vignette: only("crate"), nodes: [...buildLand(), wall] }))).toHaveLength(1);
  });
});

describe("слід сценки", () => {
  const land = buildLand();
  const draw = (tiles: readonly TerrainNode[], y = 0) => drawTrace(tiles, VIGNETTES.camp, 0, [0, y, 0]);
  it("під стоянкою витоптано, далі трава", () => {
    const next = draw(land);
    expect([readCell(next, 500, 500)!.paint, readCell(next, 4500, 4500)!.paint]).toEqual(["earth", "grass"]);
  });
  it("колія тягнеться смугою від сценки й повертається разом із нею", () => {
    const cart = { ...VIGNETTES.camp, variants: [{ parts: [], trace: { paint: "earth", radius: 1400, track: [0, 8000] } as const }] };
    const readTrack = (yaw: number) => {
      const next = drawTrace(land, cart, 0, [0, 0, 0], yaw);
      return [readCell(next, 500, 6500)!.paint, readCell(next, 6500, 500)!.paint, readCell(next, 500, -3500)!.paint];
    };
    expect(readTrack(0)).toEqual(["earth", "grass", "grass"]);
    expect(readTrack(90)).toEqual(["grass", "earth", "grass"]);
  });
  it("на підлозі, поза землею й без сліду в наборі не малює", () => {
    expect(draw(land, 3000)).toEqual([]);
    expect(draw([])).toEqual([]);
    expect(drawTrace(land, { ...VIGNETTES.camp, variants: [{ parts: [] }] }, 0, [0, 0, 0])).toEqual([]);
  });
});
