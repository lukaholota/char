// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor/world-editor";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { placeLocal } from "@/rules/world3d/units";
import { prepareEditorBench, coverWithRoof } from "./world-editor-bench";

const bench = prepareEditorBench();
const press = (text: string) => fireEvent.click(screen.getByText(text, { selector: "button, button *" }));
const pressIcon = (label: string) => fireEvent.click(screen.getByLabelText(label));
const pressKey = (editor: WorldEditor, code: string) => act(() => void (vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>).press(code, new KeyboardEvent("keydown", { code })));
const openTree = () => fireEvent.click(screen.getByRole("radio", { name: "Сцена" }));
const openBranch = (group: string) => pressIcon(`Розгорнути «${group}»`);

/// Те, що справді пішло на сцену, а не те, що редактор про себе думає.
const listShown = (editor: WorldEditor) => vi.mocked(editor.session.showPreview).mock.lastCall?.[0]?.nodes ?? [];
const findUpperWalls = (editor: WorldEditor) => editor.document.nodes.filter((node) => node.kind === "wall" && node.at[1] >= 3000);

async function openTwoFloors(): Promise<WorldEditor> {
  const editor = await bench.openEditor();
  press("Кімната");
  press("Поставити в центрі екрана");
  press("Будівля");
  press("Додати поверх");
  coverWithRoof();
  act(() => editor.chooseTool("select"));
  openTree();
  return editor;
}

it("поверх лишається на екрані сам, а кнопка на видноті повертає решту", async () => {
  const editor = await openTwoFloors();
  const [ground, upper] = editor.document.settings.levels;
  const before = editor.document;
  pressIcon(`Показати лише: ${upper.name}`);
  const shown = listShown(editor);
  expect(shown.length).toBeGreaterThan(4);
  expect(shown.some((node) => node.kind === "terrain" || node.level === ground.id)).toBe(false);
  expect(findUpperWalls(editor).every((wall) => shown.includes(wall))).toBe(true);
  expect(screen.getByText(`Показано лише: ${upper.name}`)).toBeTruthy();
  press("Показати все");
  expect(listShown(editor)).toEqual(before.nodes);
  expect(editor.document).toBe(before);
});

it("Escape спершу знімає вибір, далі показує все", async () => {
  const editor = await openTwoFloors();
  const wall = findUpperWalls(editor)[0];
  act(() => editor.select([wall.id]));
  fireEvent.click(screen.getByRole("radio", { name: "Вибране" }));
  pressIcon("Лише це");
  expect(listShown(editor)).toEqual([wall]);
  pressKey(editor, "Escape");
  expect(editor.state.selection.length).toBe(0);
  expect(listShown(editor)).toEqual([wall]);
  pressKey(editor, "Escape");
  expect(listShown(editor).length).toBe(editor.document.nodes.length);
});

it("будівля в дереві лишається сама; поставлене після того видно, а сховане в ній повертається", async () => {
  const editor = await openTwoFloors();
  const house = findUpperWalls(editor)[0].group ?? "";
  act(() => editor.changeShown({ hidden: new Set(editor.document.nodes.map(({ id }) => id)) }));
  openBranch(house);
  pressIcon(`Показати лише: ${house}`);
  expect(listShown(editor).length).toBeGreaterThan(0);
  expect(listShown(editor).every((node) => node.group === house)).toBe(true);
  const [wall] = findUpperWalls(editor);
  act(() => void editor.commit("Скриня", { put: [{ id: "new-chest", kind: "prop", model: "chest", scale: 1, at: placeLocal(wall.at, 0, [0, 0, 2000]), yaw: 0 }] }));
  expect(listShown(editor).some(({ id }) => id === "new-chest")).toBe(true);
  pressIcon(`Показати все, а не лише: ${house}`);
  expect(editor.state.isolation).toBeNull();
});

it("піктограма «лише це» стоїть поруч з оком, маскою й замком і не змінює жодного з них", async () => {
  const editor = await openTwoFloors();
  const house = findUpperWalls(editor)[0].group ?? "";
  openBranch(house);
  const row = screen.getByLabelText(`Показати лише: ${house}`).closest("div");
  const names = within(row as HTMLElement).getAllByRole("button").map((button) => button.getAttribute("aria-label") ?? "");
  expect(new Set(names).size).toBe(names.length);
  pressIcon(`Показати лише: ${house}`);
  expect(editor.state.hidden.size).toBe(0);
  expect(editor.document.nodes.some((node) => node.isLocked || node.isSecret)).toBe(false);
});
