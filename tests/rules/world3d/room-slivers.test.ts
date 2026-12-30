import { expect, it } from "vitest";

import { buildRoom } from "@/rules/world3d/edit/building";
import { parseWorldNode } from "@/rules/world3d/parse";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";

it("кривий план кімнати не лишає смужок, через які світ відмовляє всій кімнаті", () => {
  let made = 0;
  const outline = [[0, 3048], [-6089, -1538], [5329, 743], [2286, 2290], [5334, -762], [3810, 1524]] as const;
  const edits = buildRoom(buildWorldFromTemplate("empty"), { outline, y: 0, walls: { height: 3048, thickness: 300, material: "brick" }, floor: "planks", name: "Дім", group: "g" }, (kind) => `${kind}-${(made += 1)}`);

  expect(edits.put!.filter((node) => !parseWorldNode(node))).toEqual([]);
});
