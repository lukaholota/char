import { expect, it } from "vitest";
import { inspectWorld } from "@/rules/world3d/inspect";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";
import { parseWorldNode, parseWorldSettings } from "@/rules/world3d/parse";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";

it("порожній світ — чинна галявина зі входом, яку одразу можна публікувати", () => {
  const { nodes, settings } = buildWorldFromTemplate("empty");
  expect(nodes.map(({ kind }) => kind)).toEqual(["terrain", "terrain", "terrain", "terrain", "zone"]);
  for (const node of nodes) expect(parseWorldNode(node)).toEqual(node);
  expect(parseWorldSettings(settings)).toEqual(settings);
  expect(inspectWorld({ nodes, settings }, [], EMPTY_RUNTIME).filter(({ level }) => level === "error")).toEqual([]);
});
