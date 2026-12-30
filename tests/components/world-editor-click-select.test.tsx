// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { buildCrate } from "../rules/world3d/edit/helpers";
import { prepareEditorBench } from "./world-editor-bench";

const bench = prepareEditorBench();

async function openWithCrate() {
  const editor = await bench.openEditor();
  act(() => void editor.commit("Ящик", { put: [buildCrate("crate", [0, 0, 0])] }));
  const pointer = vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
  const tap = (at: [number, number, number]) => act(() => void pointer.tap(editor.eye.toScreen(at)!));
  return { editor, pointer, tap };
}

it("клік по речі інструментом «Блок» вибирає її, а клік по землі починає блок", async () => {
  const { editor, tap } = await openWithCrate();
  act(() => editor.chooseTool("block"));
  tap([4000, 0, 0]);
  expect(editor.state.tool).toBe("block");
  act(() => void editor.tool.cancel?.());
  tap([0, 300, 0]);
  expect(editor.state.tool).toBe("select");
  expect(editor.state.selection).toEqual(["crate"]);
});

it("другий кут ставиться навіть по речі", async () => {
  const { editor, tap } = await openWithCrate();
  act(() => editor.chooseTool("block"));
  tap([-3000, 0, -3000]);
  tap([0, 300, 0]);
  expect(editor.state.tool).toBe("block");
});

it("H вмикає вибір", async () => {
  const { editor, pointer } = await openWithCrate();
  act(() => editor.chooseTool("wall"));
  act(() => void pointer.press("KeyH", new KeyboardEvent("keydown", { code: "KeyH" })));
  expect(editor.state.tool).toBe("select");
});
