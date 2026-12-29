// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { expect, it } from "vitest";
import { removeSelected } from "@/components/games/world3d/editor/editor-actions";
import type { WorldEditor } from "@/components/games/world3d/editor/world-editor";
import type { WorldNode } from "@/rules/world3d/nodes";
import { WORLD_PROPS } from "@/rules/world3d/props";
import { prepareEditorBench, coverWithRoof } from "./world-editor-bench";

const bench = prepareEditorBench();
const press = (text: string) => fireEvent.click(screen.getByText(text, { selector: "button, button *" }));
const find = (editor: WorldEditor, id: string) => editor.document.nodes.find((node) => node.id === id);
const TABLE = WORLD_PROPS.table.size[1];

/// Хата на два поверхи; на верхньому стіл із пляшками й підвішений табурет.
async function openFurnished(patch: Partial<WorldNode> = {}): Promise<{ editor: WorldEditor; floor: WorldNode; level: string }> {
  const editor = await bench.openEditor();
  press("Кімната");
  press("Поставити в центрі екрана");
  press("Будівля");
  press("Додати поверх");
  coverWithRoof();
  act(() => editor.chooseTool("select"));
  const level = editor.document.settings.levels[1];
  const floor = editor.document.nodes.find((node) => node.kind === "slab" && node.level === level.id);
  if (!floor) throw new Error("немає перекриття");
  const [x, y, z] = floor.at;
  act(() => void editor.commit("Обстава", { put: [
    { id: "table", kind: "prop", model: "table", scale: 1, at: [x, y, z], yaw: 0, level: level.id, ...patch } as WorldNode,
    { id: "bottles", kind: "prop", model: "bottles", scale: 1, at: [x, y + TABLE, z], yaw: 0, level: level.id },
    { id: "lamp", kind: "prop", model: "stool", scale: 1, at: [x, y + 2000, z + 1000], yaw: 0, level: level.id },
  ] }));
  return { editor, floor, level: level.name };
}

const removeFloorSlab = (editor: WorldEditor, floor: WorldNode) => act(() => { editor.select([floor.id]); removeSelected(editor); });

it("перекриття: список, «Скасувати» нічого не міняє, «Перенести» ставить обставу нижче одним кроком", async () => {
  const { editor, floor } = await openFurnished();
  const before = editor.document;
  removeFloorSlab(editor, floor);
  expect(within(screen.getByLabelText("Що лишиться без опори")).getByText(/Стіл/)).toBeTruthy();
  press("Скасувати");
  expect(editor.document).toBe(before);
  removeFloorSlab(editor, floor);
  press("Перенести на іншу опору");
  expect(find(editor, floor.id)).toBeUndefined();
  const [table, bottles] = [find(editor, "table"), find(editor, "bottles")];
  expect(table?.at[1]).toBeLessThan(floor.at[1] - 2000);
  expect((bottles?.at[1] ?? 0) - (table?.at[1] ?? 0)).toBe(TABLE);
  act(() => editor.undo());
  expect(editor.document).toEqual(before);
});

it("«Видалити разом» прибирає й те, що стояло на столі, і повертає одним кроком", async () => {
  const { editor, floor } = await openFurnished();
  const before = editor.document;
  removeFloorSlab(editor, floor);
  press("Видалити разом");
  expect(["table", "bottles", floor.id].map((id) => find(editor, id))).toEqual([undefined, undefined, undefined]);
  expect(find(editor, "lamp")).toBeTruthy();
  act(() => editor.undo());
  expect(editor.document).toEqual(before);
});

it("поверх цілком зникає зі стінами, дахом і рівнем, а обставу, навіть підвішену, перенесено", async () => {
  const { editor, level } = await openFurnished();
  const before = editor.document;
  const walls = before.nodes.filter(({ kind }) => kind === "wall").length;
  fireEvent.click(screen.getByRole("radio", { name: "Сцена" }));
  fireEvent.click(screen.getByLabelText(`Видалити поверх «${level}»`));
  press("Перенести на іншу опору");
  expect(editor.document.settings.levels.map(({ name }) => name)).not.toContain(level);
  expect(editor.document.nodes.filter(({ kind }) => kind === "wall")).toHaveLength(walls / 2);
  expect(editor.document.nodes.some(({ kind }) => kind === "roof")).toBe(false);
  expect([find(editor, "table")?.at[1], find(editor, "lamp")?.at[1]].every((y) => (y ?? 9999) < 1000)).toBe(true);
  act(() => editor.undo());
  expect(editor.document).toEqual(before);
});

it.each([["Видалити", ["wall", "roof"]], ["Скасувати", []]])("остання стіна забирає дах лише після згоди: %s", async (choice, gone) => {
  const editor = await bench.openEditor();
  press("Кімната");
  press("Поставити в центрі екрана");
  coverWithRoof();
  act(() => editor.chooseTool("select"));
  const before = editor.document;
  act(() => { editor.select(before.nodes.flatMap(({ kind, id }) => (kind === "wall" ? [id] : []))); removeSelected(editor); });
  expect(screen.getByText(/Дах тримався лише на цих стінах/)).toBeTruthy();
  fireEvent.click(within(screen.getByRole("dialog")).getByText(choice));
  const kinds = new Set(editor.document.nodes.map(({ kind }) => kind));
  expect(["wall", "roof"].filter((kind) => !kinds.has(kind as WorldNode["kind"]))).toEqual(gone);
  if (gone.length) act(() => editor.undo());
  expect(editor.document).toEqual(before);
});

it("поверх під дахом: дах не лишається висіти, хоч і лежить вище поверху", async () => {
  const editor = await bench.openEditor();
  press("Кімната");
  press("Поставити в центрі екрана");
  coverWithRoof();
  act(() => editor.chooseTool("select"));
  const [level] = editor.document.settings.levels;
  const roof = editor.document.nodes.find((node) => node.kind === "roof");
  if (!roof) throw new Error("немає даху");
  act(() => void editor.commit("Дах вище", { put: [{ ...roof, at: [roof.at[0], level.toMm + 98, roof.at[2]] }] }));
  fireEvent.click(screen.getByRole("radio", { name: "Сцена" }));
  fireEvent.click(screen.getByLabelText(`Видалити поверх «${level.name}»`));
  fireEvent.click(within(screen.getByRole("dialog")).getByText("Видалити"));
  expect(editor.document.nodes.filter(({ kind }) => kind === "roof" || kind === "wall")).toEqual([]);
});

it("замкнене не зникає й не їде: правку відхилено з поясненням", async () => {
  const { editor, floor } = await openFurnished({ isLocked: true });
  const before = editor.document;
  removeFloorSlab(editor, floor);
  press("Видалити разом");
  expect(editor.document).toBe(before);
  expect(editor.state.notice?.text ?? JSON.stringify(editor.state.notice)).toMatch(/замкнено/);
});

it("без залежних видаляє одразу", async () => {
  const { editor } = await openFurnished();
  act(() => { editor.select(["bottles"]); removeSelected(editor); });
  expect(find(editor, "bottles")).toBeUndefined();
  expect(screen.queryByRole("dialog")).toBeNull();
});
