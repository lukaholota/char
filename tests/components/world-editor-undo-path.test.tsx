// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { findActorBody } from "@/rules/world3d/actor-body";
import { isTree } from "@/rules/world3d/edit/scatter";
import { moveNodes } from "@/rules/world3d/edit/transform";
import { EMPTY_RUNTIME, type PropNode } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";
import { prepareEditorBench } from "./world-editor-bench";

const bench = prepareEditorBench();
const findPointer = (editor: WorldEditor) => vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
const drag = (editor: WorldEditor, from: Vec3Mm, to: Vec3Mm) => act(() => {
  const spot = (point: Vec3Mm) => editor.eye.toScreen(point) ?? { x: 0, y: 0 };
  findPointer(editor).dragStart(spot(from));
  findPointer(editor).dragMove(spot(to));
  findPointer(editor).dragEnd(spot(to));
});

describe("скасування мазка рельєфу", () => {
  const findPath = (editor: WorldEditor) => findWorldPath(buildWorldSpace(editor.document.nodes, EMPTY_RUNTIME), { from: [0, 0, 5000], goal: [0, 0, -5000], body: findActorBody("MEDIUM"), mode: "walk" });

  it.each(["raise", "lower"] as const)("мазок «%s» забирає прямий шлях, скасування повертає той самий, повтор забирає знову", async (mode) => {
    const editor = await bench.openBare();
    const before = findPath(editor);
    expect(before).toMatchObject({ ok: true, path: { lengthMm: 10_000 } });
    act(() => { editor.chooseTool("terrain"); editor.setOptions("terrain", { mode, radius: 2000, hardness: 0.9, strength: 1 }); });
    for (let stroke = 0; stroke < 4; stroke += 1) drag(editor, [-7000, 0, 0], [7000, 0, 0]);
    const blocked = findPath(editor);
    expect(blocked.ok && blocked.path.lengthMm < 11_000).toBe(false);
    act(() => { while (editor.state.undo) editor.undo(); });
    expect(findPath(editor)).toEqual(before);
    act(() => { while (editor.state.redo) editor.redo(); });
    expect(findPath(editor)).toEqual(blocked);
  }, 60_000);
});

describe("гай на пів сотні дерев", () => {
  const listTrees = (editor: WorldEditor) => editor.document.nodes.filter((node): node is PropNode => node.kind === "prop" && isTree(node.model));
  const describeTrees = (editor: WorldEditor) => listTrees(editor).map(({ model, at, yaw, scale }) => [model, ...at, yaw, scale].join(" ")).sort();
  const plant = (editor: WorldEditor, seed = 5) => {
    act(() => { editor.chooseTool("plants"); editor.setOptions("plants", { mode: "plant", models: ["oak", "birch", "pine"], radius: 5000, density: 40, seed }); });
    drag(editor, [-13_000, 0, -4000], [13_000, 0, -4000]);
  };

  it("розсіяний гай їде групою без зміни взаємних місць, стирається частково й повертається весь", async () => {
    const editor = await bench.openBare();
    plant(editor);
    const planted = describeTrees(editor);
    expect(planted.length).toBeGreaterThanOrEqual(50);
    expect(new Set(listTrees(editor).map(({ group }) => group)).size).toBe(1);

    const grove = listTrees(editor);
    act(() => { editor.commit("Переміщення", { put: moveNodes(grove, [1000, 0, 3000]) }); });
    const spots = new Map(listTrees(editor).map(({ id, at }) => [id, at]));
    expect(grove.every(({ id, at: [x, , z] }) => spots.get(id)?.[0] === x + 1000 && spots.get(id)?.[2] === z + 3000)).toBe(true);
    const moved = describeTrees(editor);

    act(() => editor.setOptions("plants", { mode: "erase", radius: 2500 }));
    drag(editor, [-1000, 0, -1000], [1000, 0, -1000]);
    const left = describeTrees(editor);
    expect(left.length).toBeGreaterThan(0);
    expect(left.length).toBeLessThan(moved.length);
    expect(left.every((tree) => moved.includes(tree))).toBe(true);

    act(() => editor.undo());
    expect(describeTrees(editor)).toEqual(moved);
    act(() => editor.undo());
    expect(describeTrees(editor)).toEqual(planted);
  }, 60_000);

  it("те саме зерно саджає той самий гай, інше — інший", async () => {
    const plantAgain = async (seed: number) => {
      const editor = await bench.openBare();
      plant(editor, seed);
      const trees = describeTrees(editor);
      act(() => editor.undo());
      expect(describeTrees(editor)).toEqual([]);
      return trees;
    };
    const first = await plantAgain(5);
    expect(await plantAgain(5)).toEqual(first);
    expect(await plantAgain(6)).not.toEqual(first);
  }, 60_000);
});
