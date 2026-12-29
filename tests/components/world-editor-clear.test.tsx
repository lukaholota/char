// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor, within } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import type { WallNode, WorldNode } from "@/rules/world3d/nodes";
import { countKind, prepareEditorBench, press } from "./world-editor-bench";

const { openEditor } = prepareEditorBench();
const MAIN = ["Кімната", "Стіна", "Двері", "Вікно", "Дах"];

const buildWall = (id: string, x: number, z: number, yaw = 0, patch: Partial<WallNode> = {}): WallNode => ({ id, kind: "wall", at: [x, 0, z], yaw, size: [6000, 3000, 300], material: "fieldstone", openings: [], ...patch });
/// Чотири окремі стіни, складені в замкнений квадрат.
const CONTOUR = [buildWall("north", 0, -3000), buildWall("south", 0, 3000), buildWall("west", -3000, 0, 90), buildWall("east", 3000, 0, 90)];

const findBar = () => screen.queryByRole("toolbar", { name: "Що додати до стіни" });
const pressInBar = (name: string) => fireEvent.click(within(findBar()!).getByRole("button", { name }));
const findWall = (editor: WorldEditor, id: string) => editor.document.nodes.find((node): node is WallNode => node.id === id && node.kind === "wall")!;

async function openWithSelected(walls: WorldNode[], id = walls[0].id) {
  const editor = await openEditor();
  act(() => {
    void editor.commit("Стіни", { put: walls });
    editor.chooseTool("select");
    editor.select([id]);
  });
  return editor;
}

afterEach(() => vi.restoreAllMocks());
beforeEach(() => vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} }));

describe("редактор без інструкції", () => {
  it("пʼять головних кнопок видно одразу, а порожня нова сцена починається з «Кімнати»", async () => {
    /// Без ширини рамки редактор у jsdom не починає роботу.
    vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(1440);
    const editor = await openEditor();
    const tools = within(screen.getByRole("toolbar", { name: "Інструменти" }));
    for (const name of MAIN) expect(tools.getByRole("button", { name })).toBeTruthy();
    await waitFor(() => expect(editor.state.tool).toBe("room"));
    expect(tools.getByRole("button", { name: "Кімната" }).getAttribute("aria-pressed")).toBe("true");
  });

  it.each([["Двері", "door"], ["Вікно", "window"]])("«%s» зі смужки ріже отвір саме у вибраній стіні", async (name, kind) => {
    const editor = await openWithSelected([buildWall("one", 0, 0), buildWall("two", 0, 5000)], "two");
    for (const action of ["Двері", "Вікно", "Дах"]) expect(within(findBar()!).getByRole("button", { name: action })).toBeTruthy();
    pressInBar(name);
    expect(findWall(editor, "two").openings).toMatchObject([{ kind }]);
    expect(findWall(editor, "one").openings).toEqual([]);
  });

  it("двері зі смужки стають там, де торкнулися стіни, а не посередині", async () => {
    const editor = await openWithSelected([buildWall("one", 0, 0)]);
    act(() => editor.store.setState({ touched: { id: "one", point: [1800, 1000, 150] } }));
    pressInBar("Двері");
    expect(Math.abs(findWall(editor, "one").openings[0].at - 1800)).toBeLessThan(400);
  });

  it("замкнений контур стає будівлею лише після «Даху», і це один крок скасування", async () => {
    const editor = await openWithSelected(CONTOUR);
    const before = editor.document.nodes;
    expect(countKind(editor, "roof")).toBe(0);
    expect(CONTOUR.map(({ id }) => findWall(editor, id).group)).toEqual([undefined, undefined, undefined, undefined]);

    pressInBar("Дах");
    expect(countKind(editor, "roof")).toBe(1);
    const groups = new Set(CONTOUR.map(({ id }) => findWall(editor, id).group));
    expect(groups.size).toBe(1);
    expect([...groups][0]).toBeTruthy();

    press(/^Скасувати/);
    expect(editor.document.nodes).toEqual(before);
  });

  it("незамкнені стіни дах не накриває й нічого не змінює", async () => {
    const editor = await openWithSelected(CONTOUR.slice(0, 2));
    const before = editor.document.nodes;
    pressInBar("Дах");
    expect(editor.document.nodes).toEqual(before);
  });

  it.each([["поручнях", { top: "rail" }], ["замкненій стіні", { isLocked: true }]] as const)("на %s смужки немає", async (_, patch) => {
    await openWithSelected([buildWall("one", 0, 0, 0, patch)]);
    expect(findBar()).toBeNull();
  });

  it("«Видалити» стоїть окремо праворуч від звичайних дій", async () => {
    await openWithSelected([buildWall("one", 0, 0)]);
    const remove = screen.getByRole("button", { name: "Видалити" });
    const row = remove.closest(".ml-auto")!;
    expect(row).toBeTruthy();
    expect(row.parentElement!.lastElementChild).toBe(row);
    expect(screen.getByRole("button", { name: "Копія" }).closest(".ml-auto")).toBeNull();
  });
});
