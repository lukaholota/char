import { expect, it } from "vitest";
import { compareWorlds, countChanges } from "@/rules/world3d/edit/compare-worlds";
import { buildCrate, buildDocument } from "./helpers";

const listIds = (nodes: { id: string }[]) => nodes.map(({ id }) => id);

it("розкладає вузли на додані, змінені й прибрані, а незмінені мовчать", () => {
  const before = buildDocument([buildCrate("same"), buildCrate("moved"), buildCrate("gone")]);
  const after = buildDocument([buildCrate("same"), buildCrate("moved", [1000, 0, 0]), buildCrate("new")]);
  const changes = compareWorlds(before, after);
  expect([listIds(changes.added), listIds(changes.changed), listIds(changes.removed), changes.hasSettings]).toEqual([["new"], ["moved"], ["gone"], false]);
  expect(changes.changed[0].at).toEqual([1000, 0, 0]);
});

it("той самий вміст в іншому порядку — не зміна, а інша година — зміна світу", () => {
  const before = buildDocument([buildCrate("a"), buildCrate("b")]);
  const after = { settings: { ...before.settings, hour: 3 }, nodes: structuredClone([before.nodes[1], before.nodes[0]]) };
  expect(compareWorlds(before, after)).toEqual({ added: [], changed: [], removed: [], hasSettings: true });
});

it("рахує кожен змінений вузол і налаштування світу окремо", () => {
  const before = buildDocument([buildCrate("moved"), buildCrate("gone")]);
  const after = { settings: { ...before.settings, hour: 3 }, nodes: [buildCrate("moved", [1000, 0, 0]), buildCrate("new")] };
  expect([countChanges(compareWorlds(before, after)), countChanges(compareWorlds(before, before))]).toEqual([4, 0]);
});
