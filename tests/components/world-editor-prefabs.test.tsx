// @vitest-environment jsdom
import { act, fireEvent, render, screen } from "@testing-library/react";
import { expect, it } from "vitest";
import { ConfirmDialogHost } from "@/components/ui/confirm-dialog";
import type { WorldEditor } from "@/components/games/world3d/editor/world-editor";
import { PREFAB_CONFLICT, prepareEditorBench } from "./world-editor-bench";

const bench = prepareEditorBench();
const FORM = "Змінити заготовку «Кут»";
/// Пошук за текстом, бо пошук за роллю обходить усю панель і на завантаженій машині довший за межу тесту.
const press = (text: string) => fireEvent.click(screen.getByText(text, { selector: "button, button *" }));

async function openWithPrefab(): Promise<WorldEditor> {
  bench.server.prefabs.set(1, { id: 1, name: "Кут", revision: 4, nodeCount: 1, updatedAt: "2026-12-24T00:00:00.000Z", nodes: bench.server.published.nodes.slice(0, 1) });
  const editor = await bench.openEditor();
  render(<ConfirmDialogHost />);
  press("Кімната");
  press("Поставити в центрі екрана");
  return editor;
}

async function openForm(editor: WorldEditor, kind?: "wall") {
  act(() => editor.chooseTool("select"));
  act(() => editor.select(editor.document.nodes.filter((node) => node.kind === kind).map(({ id }) => id)));
  press("Заготовки");
  fireEvent.click(await screen.findByLabelText(FORM));
}

async function rename(name: string) {
  const field = screen.getByLabelText("Перейменувати");
  fireEvent.change(field, { target: { value: name } });
  await act(async () => { fireEvent.blur(field); });
}

it("нова назва лишає вміст заготовки, а друга правка поспіль не впирається в стару ревізію", async () => {
  const editor = await openWithPrefab();
  await openForm(editor);
  await rename("Куток ковалівни");
  expect(bench.server.prefabs.get(1)).toMatchObject({ name: "Куток ковалівни", revision: 5, nodeCount: 1 });
  fireEvent.click(await screen.findByLabelText("Змінити заготовку «Куток ковалівни»"));
  await rename("Кузня");
  expect(bench.server.prefabs.get(1)).toMatchObject({ name: "Кузня", revision: 6 });
});

it("вибране у сцені стає новим вмістом лише після згоди", async () => {
  const editor = await openWithPrefab();
  await openForm(editor, "wall");
  press("Замінити вибраним: 4 обʼєкти");
  await act(async () => press("Скасувати"));
  expect(bench.server.prefabs.get(1)).toMatchObject({ revision: 4, nodeCount: 1 });
  press("Замінити вибраним: 4 обʼєкти");
  await act(async () => press("Замінити"));
  const saved = bench.server.prefabs.get(1);
  expect(saved).toMatchObject({ name: "Кут", revision: 5, nodeCount: 4 });
  expect(saved?.nodes.every(({ kind }) => kind === "wall")).toBe(true);
});

it("без вибраного замінити не можна, а панель каже, що зробити", async () => {
  await openForm(await openWithPrefab());
  expect(screen.getByText("Замінити вибраним").closest("button")).toHaveProperty("disabled", true);
  expect(screen.getByText(/^Спершу виберіть речі у сцені/)).toBeTruthy();
});

it("змінену деінде заготовку не перезаписує, а показує чому й перечитує список", async () => {
  const editor = await openWithPrefab();
  await openForm(editor, "wall");
  const other = bench.server.prefabs.get(1);
  if (other) bench.server.prefabs.set(1, { ...other, name: "Ріг", revision: 9 });
  press("Замінити вибраним: 4 обʼєкти");
  await act(async () => press("Замінити"));
  expect(editor.state.notice).toEqual({ text: PREFAB_CONFLICT, isError: true });
  expect(bench.server.prefabs.get(1)).toMatchObject({ name: "Ріг", revision: 9, nodeCount: 1 });
  expect(await screen.findByLabelText("Змінити заготовку «Ріг»")).toBeTruthy();
});
