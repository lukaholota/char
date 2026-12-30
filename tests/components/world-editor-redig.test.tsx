// @vitest-environment jsdom
import { act, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import { moveSelected, removeSelected } from "@/components/games/world3d/editor/editor-actions";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import type { PropNode, WaterNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";
import { prepareEditorBench, press } from "./world-editor-bench";

const { openEditor } = prepareEditorBench();

const toSpot = (editor: WorldEditor, point: Vec3Mm) => editor.eye.toScreen(point) ?? { x: 0, y: 0 };
const findPointer = (editor: WorldEditor) => vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
const tap = (editor: WorldEditor, point: Vec3Mm) => act(() => void findPointer(editor).tap(toSpot(editor, point)));
const drag = (editor: WorldEditor, from: Vec3Mm, to: Vec3Mm) => act(() => {
  findPointer(editor).dragStart(toSpot(editor, from));
  findPointer(editor).dragMove(toSpot(editor, to));
  findPointer(editor).dragEnd(toSpot(editor, to));
});
const listRivers = (editor: WorldEditor) => editor.document.nodes.filter((node): node is WaterNode => node.kind === "water");
const listSource = (editor: WorldEditor) => editor.document.nodes.filter((node): node is PropNode => node.kind === "prop" && (node.group ?? "").startsWith("Річка"));
const findBridge = (editor: WorldEditor) => editor.document.nodes.find((node) => node.kind === "bridge");
const readGround = (editor: WorldEditor, x: number) => findGroundHeight(editor.document.nodes.filter((node) => node.kind === "terrain"), x, 0) ?? NaN;
/// Русло звивається, тож дно шукаємо впоперек усієї смуги.
const readBed = (editor: WorldEditor, middle: number) => Math.min(...[-1500, -1000, -500, 0, 500, 1000, 1500].map((aside) => readGround(editor, middle + aside)));

/// Кути на сітці 2,5 фута.
const [WEST, EAST] = [[[-6858, 0, -7620], [-3048, 0, 7620]], [[1524, 0, -7620], [5334, 0, 7620]]] as [Vec3Mm, Vec3Mm][];

async function openRiver(change?: (river: WaterNode) => WaterNode) {
  const editor = await openEditor();
  press("Рідина");
  act(() => editor.setOptions("water", { style: "river", isDug: true, depth: 1200, bank: 300 }));
  drag(editor, ...WEST);
  press("Міст");
  tap(editor, [-7200, 0, 0]);
  tap(editor, [-2300, 0, 0]);
  const [river] = listRivers(editor);
  if (change) act(() => void editor.commit("Правка", { put: [change(river)] }));
  act(() => editor.setOptions("water", { depth: 3000, bank: 900, style: "still" }));
  act(() => { editor.chooseTool("select"); editor.select([river.id]); });
  return { editor, river };
}

describe("перекопати русло", () => {
  it("нова лінія замінює стару річку разом із руслом і мостом, і все це один крок", async () => {
    const { editor, river } = await openRiver((node) => ({ ...node, name: "Перевізня", isSecret: true }));
    expect(readBed(editor, -4750)).toBeLessThan(-900);
    const before = structuredClone(editor.document);
    press("Перекопати русло");
    expect(editor.state.hint).toContain("Перекопуєте русло");
    expect(editor.state.options.water).toMatchObject({ style: "river", isDug: true, depth: 1200, bank: 300 });
    drag(editor, ...EAST);
    const [next, ...others] = listRivers(editor);
    expect([others, next.id === river.id]).toEqual([[], false]);
    expect(next).toMatchObject({ name: "Перевізня", isSecret: true, at: [3429, -300, expect.any(Number)] });
    expect(Math.abs(readGround(editor, -4750))).toBeLessThanOrEqual(1);
    expect(readBed(editor, 3500)).toBeLessThan(-900);
    expect(findBridge(editor)?.at[0]).toBeGreaterThan(2500);
    expect([editor.state.undo, editor.state.hint.includes("Перекопуєте")]).toEqual(["Нове русло", false]);
    press(/^Скасувати/);
    expect(editor.document).toEqual(before);
  }, 40_000);

  it("поки ведуть лінію, старої води з витоком уже не видно, а Escape спершу відпускає кут, потім лишає стару річку", async () => {
    const { editor, river } = await openRiver();
    const before = editor.document;
    press("Перекопати русло");
    const show = vi.spyOn(editor, "showGesture");
    act(() => {
      findPointer(editor).dragStart(toSpot(editor, EAST[0]));
      findPointer(editor).dragMove(toSpot(editor, EAST[1]));
    });
    const shown = show.mock.lastCall?.[0];
    expect([shown?.remove, shown?.put?.map(({ kind }) => kind)]).toEqual([[river, ...listSource(editor)].map(({ id }) => id), ["water", "bridge"]]);
    act(() => void editor.tool.cancel?.());
    expect(editor.state.hint).toContain("Перекопуєте русло");
    act(() => void editor.tool.cancel?.());
    expect(editor.state.hint).not.toContain("Перекопуєте русло");
    expect(editor.document).toBe(before);
    drag(editor, ...EAST);
    expect(listRivers(editor)).toHaveLength(2);
  }, 40_000);

  it("звичайна нова річка стару не чіпає, а зміна виду води виходить із перекопування", async () => {
    const { editor } = await openRiver();
    press("Перекопати русло");
    act(() => editor.setOptions("water", { style: "still" }));
    act(() => editor.setOptions("water", { style: "river" }));
    drag(editor, ...EAST);
    expect(listRivers(editor)).toHaveLength(2);
    expect(findBridge(editor)?.at[0]).toBeLessThan(0);
  }, 40_000);

  it("річку, яку встигли змінити, береться перекопати такою, яка вона тепер", async () => {
    const { editor, river } = await openRiver();
    press("Перекопати русло");
    act(() => void editor.commit("Назва", { put: [{ ...river, name: "Тиха" }] }));
    drag(editor, ...EAST);
    expect(listRivers(editor).map(({ name }) => name)).toEqual(["Тиха"]);
  }, 40_000);

  it("річку, яку встигли прибрати, вже не замінює", async () => {
    const { editor, river } = await openRiver();
    press("Перекопати русло");
    act(() => void editor.commit("Без річки", { remove: [river.id] }));
    drag(editor, ...EAST);
    expect(listRivers(editor)).toHaveLength(1);
    expect(readBed(editor, -4750)).toBeLessThan(-900);
  }, 40_000);

  it("міст, який не пішов за руслом, названо, а для ставка й замкненої річки дії немає", async () => {
    const { editor, river } = await openRiver();
    const bridge = findBridge(editor);
    if (!bridge) throw new Error("моста немає");
    act(() => void editor.commit("Замок", { put: [{ ...bridge, isLocked: true }] }));
    act(() => editor.select([river.id]));
    const notify = vi.spyOn(editor, "notify");
    press("Перекопати русло");
    drag(editor, ...EAST);
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("Міст над старим руслом лишився на місці"));
    expect(findBridge(editor)?.at).toEqual(bridge.at);
    const [next] = listRivers(editor);
    act(() => void editor.commit("Ставок", { put: [{ ...next, style: "still" }] }));
    act(() => { editor.chooseTool("select"); editor.select([next.id]); });
    expect(screen.queryByText("Перекопати русло")).toBeNull();
    act(() => void editor.commit("Замкнена річка", { put: [{ ...next, isLocked: true }] }));
    expect(screen.getByText("Перекопати русло").closest("fieldset")?.disabled).toBe(true);
  }, 40_000);
});

describe("витік річки", () => {
  it("ставиться разом із новим руслом одним кроком, а поки ведуть лінію, його ще немає", async () => {
    const editor = await openEditor();
    const before = structuredClone(editor.document);
    press("Рідина");
    act(() => editor.setOptions("water", { style: "river", isDug: true, depth: 1200, bank: 300 }));
    const show = vi.spyOn(editor, "showGesture");
    act(() => {
      findPointer(editor).dragStart(toSpot(editor, WEST[0]));
      findPointer(editor).dragMove(toSpot(editor, WEST[1]));
    });
    expect(show.mock.lastCall?.[0]?.put?.map(({ kind }) => kind)).toEqual(["water"]);
    act(() => findPointer(editor).dragEnd(toSpot(editor, WEST[1])));
    expect(listSource(editor).length).toBeGreaterThan(3);
    expect(listRivers(editor).map(({ group }) => group)).toEqual(["Річка"]);
    for (const { at } of listSource(editor)) expect(at[2]).toBeLessThan(0);
    press(/^Скасувати/);
    expect(editor.document).toEqual(before);
  }, 40_000);

  it("після «Перекопати» старого витоку немає, новий стоїть на початку нового русла", async () => {
    const { editor } = await openRiver();
    const old = listSource(editor).map(({ id }) => id);
    expect(old.length).toBeGreaterThan(3);
    press("Перекопати русло");
    drag(editor, ...EAST);
    const next = listSource(editor);
    expect(next.length).toBeGreaterThan(3);
    expect(next.filter(({ id }) => old.includes(id))).toEqual([]);
    for (const { at } of next) expect(at[0]).toBeGreaterThan(0);
    expect(new Set([...next, ...listRivers(editor)].map(({ group }) => group))).toEqual(new Set(["Річка"]));
  }, 40_000);

  it("перекопана тією самою лінією річка має повний витік: старе каміння новому не заважає", async () => {
    const { editor } = await openRiver();
    const old = listSource(editor);
    press("Перекопати русло");
    drag(editor, ...WEST);
    const next = listSource(editor);
    expect(next.map(({ model }) => model).sort()).toEqual(old.map(({ model }) => model).sort());
    expect(next.filter(({ id }) => old.some((stone) => stone.id === id))).toEqual([]);
  }, 40_000);

  it("«Видалити» й «Перекопати» прибирають незаймане каміння, посунутий валун лишають, а «Скасувати» вертає все", async () => {
    const { editor, river } = await openRiver();
    const [boulder, ...others] = listSource(editor);
    act(() => editor.select([boulder.id]));
    act(() => moveSelected(editor, [-3048, 0, 0]));
    const before = structuredClone(editor.document);
    const findLeft = () => listSource(editor).map(({ id }) => id).filter((id) => [boulder, ...others].some((stone) => stone.id === id));
    act(() => editor.select([river.id]));
    act(() => removeSelected(editor));
    expect([listRivers(editor), listSource(editor).map(({ id }) => id)]).toEqual([[], [boulder.id]]);
    press(/^Скасувати/);
    expect(editor.document).toEqual(before);
    act(() => editor.select([river.id]));
    press("Перекопати русло");
    drag(editor, ...EAST);
    expect(findLeft()).toEqual([boulder.id]);
    expect(listSource(editor).length).toBeGreaterThan(4);
    press(/^Скасувати/);
    expect(editor.document).toEqual(before);
  }, 40_000);

  it("вода без русла витоку не має", async () => {
    const editor = await openEditor();
    press("Рідина");
    act(() => editor.setOptions("water", { style: "river", isDug: false }));
    drag(editor, ...WEST);
    expect([listRivers(editor).length, listSource(editor)]).toEqual([1, []]);
  }, 40_000);

  it("русло з інструмента нерівне: на довгій смузі є місце вдвічі ширше за інше", async () => {
    const editor = await openEditor();
    press("Рідина");
    act(() => editor.setOptions("water", { style: "river", isDug: true, depth: 1200, bank: 300 }));
    drag(editor, [-3048, 0, -13716], [3048, 0, 13716]);
    const tiles = editor.document.nodes.filter((node) => node.kind === "terrain");
    const widths = Array.from({ length: 17 }, (_, index) => index * 1000 - 8000).map((z) => Array.from({ length: 65 }, (_, index) => (findGroundHeight(tiles, index * 100 - 3200, z) ?? 0) < -300).filter(Boolean).length);
    expect(Math.max(...widths) / Math.min(...widths)).toBeGreaterThan(2.3);
  }, 40_000);
});
