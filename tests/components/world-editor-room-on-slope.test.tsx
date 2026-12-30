// @vitest-environment jsdom
import { describe, expect, it } from "vitest";

import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { prepareEditorBench, press } from "./world-editor-bench";

function buildSlope() {
  const world = buildWorldFromTemplate("empty");
  const nodes = world.nodes.map((node) => (node.kind === "terrain"
    ? { ...node, heights: node.heights.map((_, index) => Math.round((index % (node.columns + 1)) * node.cell * 0.4) - Math.round(node.columns * node.cell * 0.2)) }
    : node));
  return { ...world, nodes };
}

const bench = prepareEditorBench(buildSlope());

describe("кімната на схилі", () => {
  it("вирівнює під собою землю, навіть коли кут стоїть не точно на ній", async () => {
    const editor = await bench.openEditor();
    press("Кімната");
    press("Поставити в центрі екрана");

    const slab = editor.document.nodes.find((node) => node.kind === "slab")!;
    const tiles = editor.document.nodes.filter((node) => node.kind === "terrain");
    const under = [-0.4, 0, 0.4].map((share) => findGroundHeight(tiles, slab.at[0] + slab.size[0] * share, slab.at[2])!);
    expect(Math.max(...under) - Math.min(...under)).toBeLessThan(50);
    expect(Math.max(...under)).toBeLessThan(slab.at[1]);
  });
});
