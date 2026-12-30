// @vitest-environment jsdom
import { act, fireEvent, render, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import { ConfirmDialogHost } from "@/components/ui/confirm-dialog";
import { listHandles } from "@/components/games/world3d/editor/tools/handles";
import { findWallEnds } from "@/rules/world3d/edit/snap";
import type { WallNode, WorldNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";
import { pickTool, prepareEditorBench, press } from "./world-editor-bench";

const { openEditor } = prepareEditorBench();

const ROOF: WorldNode = { id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [6000, 2000, 5000], material: "thatch", shape: "gable" };
const buildWall = (id: string, x: number, z: number, yaw: number): WallNode => ({ id, kind: "wall", at: [x, 0, z], yaw, size: [6000, 3000, 300], material: "fieldstone", openings: [], group: "Дім" });
const CORNER = [buildWall("north", 0, -3000, 0), buildWall("east", 3000, 0, 90)];

const findButton = (name: string) => screen.getByRole("button", { name });
const isRoofDrawn = (editor: WorldEditor) => vi.mocked(editor.session.showPreview).mock.lastCall![0]!.nodes.some(({ kind }) => kind === "roof");

async function openWith(nodes: WorldNode[]) {
  const editor = await openEditor();
  act(() => void editor.commit("Стіни", { put: nodes }));
  return editor;
}
async function openWithSelected(node: WorldNode, others: WorldNode[] = []) {
  const editor = await openWith([node, ...others]);
  act(() => { editor.chooseTool("select"); editor.select([node.id]); });
  return editor;
}

beforeEach(() => vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} }));

describe("будівля без жодного дому", () => {
  it("веде одразу до «Кімнати»", async () => {
    const editor = await openWith([]);
    pickTool("Будівля");
    press("Поставити кімнату");
    expect(editor.state.tool).toBe("room");
  });
});

describe("дах не ховає роботу", () => {
  it.each(["Речі", "Світло", "Підлога", "Сходи", "Зони"])("з інструментом «%s» даху немає, а чернетка ціла", async (tool) => {
    const editor = await openWith([ROOF]);
    pickTool(tool);
    expect(isRoofDrawn(editor)).toBe(false);
    expect(editor.shownNodes.map(({ id }) => id)).not.toContain("roof");
    expect(editor.document.nodes.map(({ id }) => id)).toContain("roof");
    expect(findButton("Дахи").getAttribute("aria-pressed")).toBe("false");
    pickTool("Вибір");
    expect(isRoofDrawn(editor)).toBe(true);
  });

  it("ручний вибір перебиває автоматичний, доки не змінять інструмент", async () => {
    const editor = await openWith([ROOF]);
    pickTool("Речі");
    press("Дахи");
    expect(isRoofDrawn(editor)).toBe(true);
    pickTool("Речі");
    expect(isRoofDrawn(editor)).toBe(true);
    pickTool("Світло");
    expect(isRoofDrawn(editor)).toBe(false);
    pickTool("Стіна");
    press("Дахи");
    expect(isRoofDrawn(editor)).toBe(false);
    pickTool("Кімната");
    expect(isRoofDrawn(editor)).toBe(true);
  });

  it("із димарем у руці дах лишається, з ящиком знову ховається", async () => {
    const editor = await openWith([ROOF]);
    pickTool("Речі");
    act(() => editor.setOptions("prop", { model: "village-chimney" }));
    expect(isRoofDrawn(editor)).toBe(true);
    act(() => editor.setOptions("prop", { model: "crate" }));
    expect(isRoofDrawn(editor)).toBe(false);
  });

  it("очима гравця дах на місці", async () => {
    const editor = await openWith([ROOF]);
    pickTool("Речі");
    act(() => editor.rehearse(true));
    expect(isRoofDrawn(editor)).toBe(true);
  });
});

describe("телефон", () => {
  it("згорнута панель показує підказку інструмента не більш як двома рядками", async () => {
    const editor = await openEditor();
    pickTool("Стіна");
    press("Згорнути панель");
    const hint = within(screen.getByRole("complementary")).getByText((_, element) => element?.tagName === "P" && element.textContent!.trim() === editor.state.hint);
    expect(hint.className).toContain("line-clamp-2");
  });

  it("після «Дах» стоять Речі, Світло, Ґрунт, Рослини, а на комп’ютері порядок як був", async () => {
    await openEditor();
    const buttons = within(screen.getByRole("toolbar", { name: "Інструменти" })).getAllByRole("button");
    const findOrder = (button: HTMLElement) => Number(/(?:^| )order-(\d)/.exec(button.className)?.[1] ?? 0);
    const onPhone = [...buttons].sort((a, b) => findOrder(a) - findOrder(b)).map(({ textContent }) => textContent);
    expect(onPhone.slice(onPhone.indexOf("Дах"), onPhone.indexOf("Дах") + 5)).toEqual(["Дах", "Речі", "Світло", "Ґрунт", "Рослини"]);
    for (const button of buttons.filter(findOrder)) expect(button.className).toContain("[@container(min-width:40rem)]:order-none");
  });

  it("каталог речей стоїть вище за «Зараз», а підказка стиснута", async () => {
    await openEditor();
    pickTool("Речі");
    expect(screen.getByText("Зараз:", { exact: false }).closest(".order-1")).toBeTruthy();
    expect(screen.getByLabelText("Знайти предмет").closest(".order-1, .order-2")).toBeNull();
    const panel = screen.getByRole("complementary");
    expect(panel.querySelector("p.line-clamp-2")).toBeTruthy();
  });
});

describe("стіна", () => {
  it("довжина й висота відкриті вгорі панелі", async () => {
    await openWithSelected({ ...CORNER[0], openings: [{ id: "door", kind: "door", at: 0, width: 1200, height: 2200, sill: 0 }] });
    const length = screen.getByLabelText("Довжина"), height = screen.getByLabelText("Висота");
    for (const field of [length, height]) expect(field.closest("details")).toBeNull();
    expect(height.compareDocumentPosition(screen.getByText("Двері 1")) & Node.DOCUMENT_POSITION_FOLLOWING).toBeTruthy();
    expect(screen.getByLabelText("Товщина").closest("details")).toBeTruthy();
  });

  it.each([[false, 2], [true, 1]])("кінець стіни в куті (Alt: %s) рухає стін: %i, скасування одне", async (isAlt, moved) => {
    const editor = await openWithSelected(CORNER[0], [CORNER[1]]);
    const before = editor.document.nodes;
    const corner = findWallEnds(CORNER[0])[1];
    const handle = listHandles(editor, [before.find(({ id }) => id === "north")!]).find(({ key }) => key === "end1")!;
    const to: Vec3Mm = [corner[0] + 1524, 0, corner[2]];
    const step = handle.start()!(editor.eye.toScreen(to)!, { isAlt, isShift: false })!;
    expect(step.edits.put).toHaveLength(moved);
    act(() => { void editor.commit("Кінець", step.edits); });
    act(() => editor.undo());
    expect(editor.document.nodes).toEqual(before);
  });
});

describe("підписи", () => {
  const expectCaptioned = (button: HTMLElement) => {
    expect(button.textContent).toBe(button.getAttribute("aria-label"));
    expect(button.className).toContain("h-11");
    expect(button.className).toContain("min-w-11");
  };

  it("значки верхньої смуги мають видимий підпис, рівний назві", async () => {
    await openEditor();
    for (const name of ["Дахи", "Згори", "Як гравець", "Весь екран"]) expectCaptioned(findButton(name));
    for (const name of ["Поверх", "Показ"]) expect(within(screen.getByLabelText(name).parentElement!).getByText(name)).toBeTruthy();
  });

  it("дії з вибраним теж підписані", async () => {
    await openWithSelected(CORNER[0]);
    for (const name of ["Ще один", "Обвести", "Копіювати", "Опустити", "Ближче", "Лише це", "Як інше", "Що під ним", "Вся група"]) {
      const all = screen.getAllByRole("button", { name });
      expectCaptioned(all[0]);
    }
  });
});

describe("публікація й дрібне", () => {
  it("«Опублікувати» закріплена внизу панелі", async () => {
    await openWith([ROOF]);
    press("Публікація");
    const bar = findButton("Опублікувати").parentElement!;
    expect(bar.className).toContain("sticky");
    expect(bar.nextElementSibling).toBeNull();
  });

  it("розкладка рослин названа по-людськи", async () => {
    await openEditor();
    pickTool("Рослини");
    fireEvent.click(screen.getByRole("radio", { name: "Дерева" }));
    expect(screen.getByLabelText("Варіант розкладки")).toBeTruthy();
    expect(findButton("Інший варіант")).toBeTruthy();
  });

  it.each([["crate", 1], ["bush", 0]] as const)("«Це важіль» для %s: %i", async (model, count) => {
    await openWithSelected({ id: "thing", kind: "prop", model, at: [0, 0, 0], yaw: 0, scale: 1 });
    expect(screen.queryAllByRole("switch", { name: "Це важіль" })).toHaveLength(count);
  });
});

describe("неопубліковане", () => {
  it("видно на «Публікації», і вихід перепитує: можна лишитися й опублікувати", async () => {
    const onClose = vi.fn();
    const editor = await openEditor(onClose);
    render(<ConfirmDialogHost />);
    act(() => void editor.commit("Дах", { put: [ROOF] }));
    expect(findButton("Публікація").title).toContain("Неопублікованих змін: 1");
    press("До гри");
    fireEvent.click(await screen.findByRole("button", { name: "До публікації" }));
    await vi.waitFor(() => expect(editor.state.panel).toBe("publish"));
    expect(onClose).not.toHaveBeenCalled();
    press("До гри");
    fireEvent.click(await screen.findByRole("button", { name: "Вийти" }));
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
  });

  it("без змін виходить одразу", async () => {
    const onClose = vi.fn();
    const editor = await openEditor(onClose);
    expect(findButton("Публікація").title).toBe("");
    press("До гри");
    await vi.waitFor(() => expect(onClose).toHaveBeenCalledOnce());
    expect(editor.state.panel).not.toBe("publish");
  });
});

describe("публікація без місця входу", () => {
  it("помилка веде просто в зону «Вхід»", async () => {
    const editor = await openEditor();
    const entrances = editor.document.nodes.filter((node) => node.kind === "zone" && node.use === "entrance");
    act(() => void editor.commit("Без входу", { remove: entrances.map(({ id }) => id) }));
    act(() => editor.setOptions("zone", { use: "note" }));
    press("Публікація");
    fireEvent.click(await screen.findByRole("button", { name: /Позначити вхід/ }));
    expect(editor.state.tool).toBe("zone");
    expect(editor.state.options.zone.use).toBe("entrance");
  });
});
