// @vitest-environment jsdom
import { act, fireEvent, screen, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor/world-editor";
import { buildTestSlab } from "../rules/world3d/edit/helpers";
import { prepareEditorBench } from "./world-editor-bench";

const bench = prepareEditorBench();
const ROOMS = [10, 2, 18, 1];
/// Документ стоїть за id, тож перша кімната тут остання: інакше пошук нічого не доводить.
const idRoom = (number: number) => `ceiling-${100 - number}`;
const nameRoom = (number: number) => `Стеля: кімната ${number}`;
const findTree = () => within(screen.getByRole("complementary", { name: "Панель редактора" }));
const findRow = (name: string) => findTree().getByRole("button", { name: new RegExp(`^${name}(,|$)`) });
const listRows = () => findTree().getAllByRole("button", { name: /: кімната \d+/ }).map((row) => row.textContent);
const findNode = (editor: WorldEditor, id: string) => editor.document.nodes.find((node) => node.id === id);

async function openTree(): Promise<WorldEditor> {
  const editor = await bench.openEditor();
  act(() => {
    void editor.commit("Стелі", { put: ROOMS.map((number) => buildTestSlab(idRoom(number), { name: nameRoom(number), group: "Стелі підземелля", at: [number * 1000, 3000, 0] })) });
    editor.chooseTool("select");
    editor.select([]);
  });
  fireEvent.click(screen.getByRole("radio", { name: "Сцена" }));
  return editor;
}

it("дії має лише вибраний рядок: вони йдуть одразу за назвою й працюють", async () => {
  const editor = await openTree();
  fireEvent.click(findTree().getByRole("button", { name: "Розгорнути «Стелі підземелля»" }));
  expect(findTree().queryByRole("group", { name: /^Дії: Стеля/ })).toBeNull();
  const row = findRow(nameRoom(1));
  fireEvent.click(row);
  expect(findTree().getAllByRole("group", { name: /^Дії: Стеля/ })).toHaveLength(1);
  const actions = within(findTree().getByRole("group", { name: `Дії: ${nameRoom(1)}` })).getAllByRole("button");
  expect(actions).toHaveLength(3);
  expect(actions.every((button) => button.tabIndex === 0)).toBe(true);
  const order = findTree().getAllByRole("button");
  expect(order[order.indexOf(row) + 1]).toBe(actions[0]);
  for (const action of [...actions].reverse()) fireEvent.click(screen.getByLabelText(action.getAttribute("aria-label") ?? ""));
  expect(editor.state.hidden.has(idRoom(1))).toBe(true);
  expect(findNode(editor, idRoom(1))).toMatchObject({ isLocked: true, isSecret: true });
  expect(findNode(editor, idRoom(10))?.isLocked).toBeFalsy();
});

it("ввімкнений стан видно й чути на рядку, коли дії вже згорнуто", async () => {
  const editor = await openTree();
  fireEvent.click(findTree().getByRole("button", { name: "Розгорнути «Стелі підземелля»" }));
  fireEvent.click(findRow(nameRoom(2)));
  fireEvent.click(screen.getByLabelText(`Замкнути від змін: ${nameRoom(2)}`));
  act(() => editor.select([]));
  expect(findRow(nameRoom(2)).textContent).toBe(`${nameRoom(2)}, замкнено`);
  expect(findRow(nameRoom(1)).textContent).toBe(nameRoom(1));
});

it("вибрана група показує дії групи, а не кожного її вузла", async () => {
  const editor = await openTree();
  fireEvent.click(findTree().getByRole("button", { name: "Розгорнути «Стелі підземелля»" }));
  fireEvent.click(findTree().getByRole("button", { name: /^Стелі підземелля/ }));
  expect(editor.state.selection).toHaveLength(ROOMS.length);
  expect(findTree().getAllByRole("group").map((group) => group.getAttribute("aria-label"))).toEqual(["Дії: Стелі підземелля"]);
});

it("землі немає в списку обʼєктів, але пошук її знаходить", async () => {
  await openTree();
  const loose = findTree().queryByRole("button", { name: "Розгорнути «Без групи»" });
  if (loose) fireEvent.click(loose);
  expect(findTree().queryAllByRole("button", { name: /^Земля/ })).toHaveLength(0);
  fireEvent.change(screen.getByLabelText("Знайти в сцені"), { target: { value: "земля" } });
  expect(await findTree().findAllByRole("button", { name: /^Земля/ })).not.toHaveLength(0);
});

it("«кімната 1» стоїть перед рештою збігів, решта — за назвою", async () => {
  const editor = await openTree();
  act(() => void editor.commit("Балка", { put: [buildTestSlab("beam", { name: "Балка: кімната 10", group: "Стелі підземелля", at: [0, 3000, 0] })] }));
  fireEvent.change(screen.getByLabelText("Знайти в сцені"), { target: { value: "кімната 1" } });
  expect(await screen.findByText(nameRoom(18))).toBeTruthy();
  expect(listRows()).toEqual([nameRoom(1), "Балка: кімната 10", nameRoom(10), nameRoom(18)]);
});

it("вибір рядка чи групи догортає панель до їхніх дій, але не під час подвійного натискання", async () => {
  await openTree();
  const shown: (string | null)[] = [];
  Element.prototype.scrollIntoView = function () { shown.push(this.getAttribute("aria-label")); };
  fireEvent.click(findTree().getByRole("button", { name: "Розгорнути «Стелі підземелля»" }));
  vi.useFakeTimers();
  try {
    fireEvent.click(findRow(nameRoom(1)));
    vi.advanceTimersByTime(300);
    expect(shown).toEqual([]);
    vi.advanceTimersByTime(200);
    expect(shown).toEqual([`Дії: ${nameRoom(1)}`]);
    fireEvent.click(findTree().getByRole("button", { name: /^Стелі підземелля/ }));
    vi.advanceTimersByTime(500);
    expect(shown.at(-1)).toBe("Дії: Стелі підземелля");
  } finally {
    vi.useRealTimers();
    Reflect.deleteProperty(Element.prototype, "scrollIntoView");
  }
});
