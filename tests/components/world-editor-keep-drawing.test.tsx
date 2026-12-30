// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { prepareEditorBench } from "./world-editor-bench";

const bench = prepareEditorBench();

async function openWithTool(tool: "wall" | "room") {
  const editor = await bench.openEditor();
  act(() => editor.chooseTool(tool));
  const pointer = vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
  const tap = (at: [number, number, number]) => act(() => void pointer.tap(editor.eye.toScreen(at)!));
  const listWalls = () => editor.document.nodes.filter((node) => node.kind === "wall");
  return { editor, tap, listWalls };
}

it("перехід на «Вибір» лишає намальовану стіну й одразу вибирає її", async () => {
  const { editor, tap, listWalls } = await openWithTool("wall");
  tap([-3000, 0, 0]);
  tap([3000, 0, 0]);
  act(() => editor.chooseTool("select"));
  expect(listWalls()).toHaveLength(1);
  expect(editor.state.selection).toEqual(listWalls().map((wall) => wall.id));
});

it("перехід на інший інструмент теж лишає стіну, але нічого не вибирає", async () => {
  const { editor, tap, listWalls } = await openWithTool("wall");
  tap([-3000, 0, 0]);
  tap([3000, 0, 0]);
  act(() => editor.chooseTool("block"));
  expect(listWalls()).toHaveLength(1);
  expect(editor.state.selection).toEqual([]);
});

it("висота, змінена під час креслення, дістається стіні", async () => {
  const { editor, tap, listWalls } = await openWithTool("wall");
  tap([-3000, 0, 0]);
  tap([3000, 0, 0]);
  act(() => editor.setOptions("wall", { height: 6096 }));
  act(() => editor.chooseTool("select"));
  expect(listWalls()[0].size[1]).toBe(6096);
});

it("одна точка — ще не стіна, і перемиканню вона не заважає", async () => {
  const { editor, tap, listWalls } = await openWithTool("wall");
  tap([-3000, 0, 0]);
  act(() => editor.chooseTool("select"));
  expect(editor.state.tool).toBe("select");
  expect(listWalls()).toHaveLength(0);
});

it("контур, з якого ще не виходить кімната, не зникає: інструмент лишається й пояснює чому", async () => {
  const { editor, tap, listWalls } = await openWithTool("room");
  act(() => editor.setOptions("room", { shape: "free" }));
  tap([-3000, 0, 0]);
  tap([3000, 0, 0]);
  act(() => editor.chooseTool("select"));
  expect(editor.state.tool).toBe("room");
  expect(editor.tool.isDrawing).toBe(true);
  expect(editor.state.notice?.isError).toBe(true);
});
