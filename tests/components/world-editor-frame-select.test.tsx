// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import type { Vec3Mm } from "@/rules/world3d/units";
import { buildCrate, buildTestWall } from "../rules/world3d/edit/helpers";
import { prepareEditorBench } from "./world-editor-bench";

const bench = prepareEditorBench();
const NODES = [
  buildCrate("near", [-1000, 0, 0]), buildCrate("beside", [1000, 0, 0]), buildCrate("away", [7000, 0, 0]),
  { ...buildCrate("locked", [0, 0, 1000]), isLocked: true as const }, buildCrate("hidden", [0, 0, -1000]), buildTestWall("covered", { at: [0, 3000, 0], size: [1000, 500, 300] }),
];
const FROM: Vec3Mm = [-3000, 0, -4500];
const TO: Vec3Mm = [3000, 0, 3000];
const AMONG_ACTIONS: Record<string, string> = { "Вибирати рамкою": "Обвести", "Додавати до вибраного": "Ще один" };
/// Поки нічого не вибрано, це перемикач; далі — кнопка серед дій з вибраним.
const findToggle = (name: string) => screen.queryByRole("switch", { name }) ?? screen.getByRole("button", { name: AMONG_ACTIONS[name] });
const flip = (name: string) => fireEvent.click(findToggle(name));
const holdShift = (isHeld: boolean) => fireEvent[isHeld ? "keyDown" : "keyUp"](window, { key: "Shift", shiftKey: isHeld });
const drag = (editor: WorldEditor, from = FROM, to = TO) => {
  const pointer = vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
  const [start, end] = [from, to].map((point) => editor.eye.toScreen(point) ?? { x: 0, y: 0 });
  let isTaken = false;
  act(() => {
    isTaken = pointer.dragStart(start);
    pointer.dragMove(end);
    pointer.dragEnd(end);
  });
  return isTaken;
};
const readChosen = (editor: WorldEditor) => [...editor.state.selection].sort();

async function openYard(): Promise<WorldEditor> {
  const editor = await bench.openEditor();
  vi.spyOn(editor.session.stage.cutaway, "findTopLimit").mockImplementation((id) => (id === "covered" ? 2700 : Infinity));
  act(() => {
    void editor.commit("Речі", { put: NODES });
    editor.changeShown({ hidden: new Set(["hidden"]) });
    editor.chooseTool("select");
    editor.select([]);
  });
  return editor;
}

it("рамка бере те, що всередині; сховане, замкнене, зрізане поверхом і землю минає", async () => {
  const editor = await openYard();
  const before = editor.document;
  flip("Вибирати рамкою");
  expect(drag(editor)).toBe(true);
  expect(readChosen(editor)).toEqual(["beside", "near"]);
  expect(findToggle("Вибирати рамкою").getAttribute("aria-pressed")).toBe("false");
  expect(editor.document).toBe(before);
});

it("те саме минула не через місце: відкрите й відімкнене рамка бере", async () => {
  const editor = await openYard();
  vi.mocked(editor.session.stage.cutaway.findTopLimit).mockReturnValue(Infinity);
  act(() => {
    editor.changeShown({ hidden: new Set() });
    void editor.commit("Відімкнути", { put: [buildCrate("locked", [0, 0, 1000])] });
  });
  flip("Вибирати рамкою");
  drag(editor, TO, FROM);
  expect(readChosen(editor)).toEqual(["beside", "covered", "hidden", "locked", "near"]);
});

it("Shift додає до вибраного, перемикач «Додавати» — теж, а проста рамка починає вибір наново", async () => {
  const editor = await openYard();
  act(() => editor.select(["away"]));
  holdShift(true);
  expect(drag(editor)).toBe(true);
  holdShift(false);
  expect(readChosen(editor)).toEqual(["away", "beside", "near"]);
  act(() => editor.select(["away"]));
  flip("Вибирати рамкою");
  drag(editor);
  expect(readChosen(editor)).toEqual(["beside", "near"]);
  act(() => editor.select(["away"]));
  flip("Додавати до вибраного");
  flip("Вибирати рамкою");
  drag(editor);
  expect(readChosen(editor)).toEqual(["away", "beside", "near"]);
});

it("рамка, почата на вибраній речі, вибирає, а не тягне її; без рамки порожнє місце лишається камері", async () => {
  const editor = await openYard();
  const before = editor.document;
  expect(drag(editor)).toBe(false);
  act(() => editor.select(["near"]));
  flip("Вибирати рамкою");
  drag(editor, [-800, 800, 0], [1500, 0, 1500]);
  expect(editor.document).toBe(before);
  expect(readChosen(editor)).toEqual(["beside"]);
});
