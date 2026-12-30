// @vitest-environment jsdom
import { act, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { ConfirmDialogHost } from "@/components/ui/confirm-dialog";
import { SAVE_LIMITS } from "@/rules/world3d/edit/saves";
import type { WorldNode } from "@/rules/world3d/nodes";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { prepareEditorBench, press } from "./world-editor-bench";

const EXIT: WorldNode = { id: "way-out", kind: "zone", use: "exit", name: "Стежка до лісу", at: [6000, 0, 0], yaw: 0, size: [2000, 2600, 2000] };
const buildBlock = (id: string, at: [number, number, number]): WorldNode => ({ id, kind: "block", at, yaw: 0, size: [5000, 3000, 5000], material: "ashlar", shape: "box" });
const empty = buildWorldFromTemplate("empty");
const bench = prepareEditorBench({ ...empty, nodes: [...empty.nodes, EXIT] });

/// Шляхи рахуються шматками між кадрами: на зайнятій машині це секунди.
const SLOW = { timeout: 25_000 };

async function openPublishing() {
  const editor = await bench.openEditor();
  render(<ConfirmDialogHost />);
  press(/Публікація/);
  await screen.findByText("Збережені версії");
  return editor;
}
const typeName = (value: string) => fireEvent.change(screen.getByLabelText("Назва збереження"), { target: { value } });
const answer = async (name: string) => { const dialog = await screen.findByRole("dialog"); await act(async () => { fireEvent.click(within(dialog).getByRole("button", { name })); }); };

it("чернетку з назвою зберігають, порівнюють і повертають одним кроком, який можна скасувати", async () => {
  const editor = await openPublishing();
  const before = structuredClone(editor.document);
  await screen.findByLabelText("Назва збереження");
  typeName("  Перед перебудовою вежі ");
  await act(async () => { press("Зберегти"); });
  const row = await screen.findByRole("button", { name: /^Перед перебудовою вежі/ });
  expect(screen.getByLabelText<HTMLInputElement>("Назва збереження").value).toBe("");

  act(() => void editor.commit("Брила", { put: [buildBlock("tower", [-9000, 0, 0])] }));
  const after = structuredClone(editor.document);
  fireEvent.click(row);
  const item = row.closest("li")!;
  expect(await within(item).findByText("Додано")).toBeTruthy();

  fireEvent.click(within(item).getByRole("button", { name: "Повернути" }));
  await answer("Повернути");
  await waitFor(() => expect(editor.document).toEqual(before));
  expect(within(item).getByText("Чернетка точно така сама.")).toBeTruthy();
  expect(editor.state.undo).toBe("Перед перебудовою вежі");
  act(() => editor.undo());
  expect(editor.document).toEqual(after);
});

it("натиснутий рядок різниці веде камеру до вузла, а набрана назва й відкрите порівняння лишаються", async () => {
  bench.server.keepSave("Учора");
  const editor = await openPublishing();
  act(() => void editor.commit("Брила", { put: [buildBlock("tower", [-9000, 0, 0])] }));
  await screen.findByLabelText("Назва збереження");
  typeName("Нова назва");
  fireEvent.click(await screen.findByRole("button", { name: /^Учора/ }));
  await screen.findByText("Що відтоді змінилося в чернетці");
  fireEvent.click(screen.getAllByRole("button", { name: /^Додано/ })[0]);
  expect(editor.session.navigator.lookAt).toHaveBeenCalled();
  expect(editor.state.selection).toEqual(["tower"]);
  expect(screen.getByLabelText<HTMLInputElement>("Назва збереження").value).toBe("Нова назва");
  expect(screen.getByText("Що відтоді змінилося в чернетці")).toBeTruthy();
});

it("у вузькій панелі кнопка переходить під поле, і назву видно цілою", async () => {
  await openPublishing();
  const field = await screen.findByLabelText("Назва збереження");
  expect([...field.closest("form")!.classList]).toContain("flex-wrap");
  expect([...field.classList]).toContain("basis-56");
});

it("видаляють лише після підтвердження", async () => {
  bench.server.keepSave("Учора");
  await openPublishing();
  fireEvent.click(await screen.findByRole("button", { name: /^Учора/ }));
  press("Видалити збереження");
  await answer("Скасувати");
  expect(bench.server.saves).toHaveLength(1);
  press("Видалити збереження");
  await answer("Видалити");
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Учора/ })).toBeNull());
  expect(bench.server.saves).toHaveLength(0);
});

it("на межі каже, що робити, замість поля з назвою", async () => {
  for (let index = 0; index < SAVE_LIMITS.perWorld; index += 1) bench.server.keepSave(`Збереження ${index}`);
  await openPublishing();
  expect(await screen.findByText(/Тут уже 12 збережень/)).toBeTruthy();
  expect(screen.queryByLabelText("Назва збереження")).toBeNull();
});

it("без таблиці збережень решта панелі працює, а список можна спробувати ще раз", async () => {
  bench.server.isSaveTableMissing = true;
  const editor = await openPublishing();
  expect(await screen.findByText(/Список збережень зараз не відкрився/)).toBeTruthy();
  act(() => void editor.commit("Брила", { put: [buildBlock("tower", [-9000, 0, 0])] }));
  await act(async () => { press("Опублікувати"); });
  await waitFor(() => expect(bench.server.published.nodes.some(({ id }) => id === "tower")).toBe(true));
  bench.server.isSaveTableMissing = false;
  press("Спробувати ще раз");
  expect(await screen.findByLabelText("Назва збереження")).toBeTruthy();
});

it.each([
  [2, "Опубліковано. Гравці вже бачать новий світ."],
  [1, "Опубліковано. Гравці ще не на цій сцені — покажіть її, коли будете готові."],
])("після публікації каже правду про гравця на сцені %i", async (playerScene, message) => {
  const editor = await openPublishing();
  const view = { ...editor.session.context.readView(), members: [{ role: "PLAYER", sceneId: playerScene }] };
  Object.assign(editor.session.context, { readView: () => view });
  const notify = vi.spyOn(editor, "notify");
  act(() => void editor.commit("Брила", { put: [buildBlock("tower", [-9000, 0, 0])] }));
  await act(async () => { press("Опублікувати"); });
  await waitFor(() => expect(notify).toHaveBeenCalledWith(message));
});

it("перед публікацією каже, який шлях зникне, і веде до нього", async () => {
  const editor = await openPublishing();
  expect(screen.queryByText("Шляхи")).toBeNull();
  act(() => void editor.commit("Брила", { put: [buildBlock("rockfall", EXIT.at)] }));
  fireEvent.click(await screen.findByRole("button", { name: "Шлях від входу до «Стежка до лісу» зникне" }, SLOW));
  expect(editor.session.navigator.lookAt).toHaveBeenLastCalledWith(EXIT.at, expect.anything());
  act(() => editor.undo());
  act(() => void editor.commit("Брила", { put: [buildBlock("aside", [-9000, 0, 0])] }));
  expect(await screen.findByText("Усі шляхи лишаються.", {}, SLOW)).toBeTruthy();
}, 60_000);
