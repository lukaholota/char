// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import type { WorldNode } from "@/rules/world3d/nodes";
import { WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import type { Vec3Mm } from "@/rules/world3d/units";
import { prepareEditorBench, press } from "./world-editor-bench";

const { openEditor } = prepareEditorBench();
const TOP = WORLD_PROPS.table.size[1];

const toSpot = (editor: WorldEditor, point: Vec3Mm) => editor.eye.toScreen(point) ?? { x: 0, y: 0 };
const findPointer = (editor: WorldEditor) => vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
const tap = (editor: WorldEditor, point: Vec3Mm) => act(() => void findPointer(editor).tap(toSpot(editor, point)));
const drag = (editor: WorldEditor, from: Vec3Mm, to: Vec3Mm) => act(() => {
  findPointer(editor).dragStart(toSpot(editor, from));
  findPointer(editor).dragMove(toSpot(editor, to));
  findPointer(editor).dragEnd(toSpot(editor, to));
});
const findProp = (editor: WorldEditor, model: PropModel) => editor.document.nodes.find((node) => node.kind === "prop" && node.model === model);

async function openByTable() {
  const editor = await openEditor();
  act(() => void editor.commit("Стіл", { put: [{ id: "table", kind: "prop", model: "table", at: [0, 0, 0], yaw: 0, scale: 1 }] }));
  press("Речі");
  return editor;
}
const place = (editor: WorldEditor, model: PropModel, at: Vec3Mm) => {
  act(() => editor.setOptions("prop", { model }));
  tap(editor, at);
};

beforeEach(() => vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} }));

describe("дрібне стає на стіл", () => {
  it.each(["jug", "candlestick"] as const)("%s — туди, куди показали, на рівень стільниці", async (model) => {
    const editor = await openByTable();
    place(editor, model, [330, TOP, 140]);
    expect(findProp(editor, model)?.at).toEqual([expect.closeTo(330, -1), TOP, expect.closeTo(140, -1)]);
  });

  it("свічник на столі світить зі столу", async () => {
    const editor = await openByTable();
    place(editor, "candlestick", [0, TOP, 0]);
    expect(editor.document.nodes.find(({ kind }) => kind === "light")?.at[1]).toBeGreaterThan(TOP + 200);
  });

  it("стілець і діжка на стіл не лізуть, а глек повз стіл стоїть на підлозі", async () => {
    const editor = await openByTable();
    place(editor, "chair", [0, TOP, 0]);
    place(editor, "barrel", [300, TOP, 0]);
    place(editor, "jug", [4000, 0, 2000]);
    expect(["chair", "barrel", "jug"].map((model) => findProp(editor, model as PropModel)?.at[1])).toEqual([0, 0, 0]);
  });

  it("глек перетягується з підлоги на стіл і назад", async () => {
    const editor = await openByTable();
    place(editor, "jug", [4000, 0, 2000]);
    act(() => { editor.chooseTool("select"); editor.select([findProp(editor, "jug")?.id ?? ""]); });
    drag(editor, [4000, 120, 2000], [0, TOP, 0]);
    expect(findProp(editor, "jug")?.at[1]).toBe(TOP);
    const [x, y, z] = findProp(editor, "jug")?.at ?? [0, 0, 0];
    drag(editor, [x, y + 120, z], [-4000, 0, 2000]);
    expect(findProp(editor, "jug")?.at[1]).toBe(0);
  });

  it("здалеку глек береться за нього самого, а за ручку над ним — підіймається", async () => {
    const editor = await openByTable();
    place(editor, "jug", [4000, 0, 2000]);
    act(() => { editor.chooseTool("select"); editor.select([findProp(editor, "jug")?.id ?? ""]); });
    drag(editor, [4000, 120, 2000], [5500, 120, 2000]);
    const [x, y, z] = findProp(editor, "jug")?.at ?? [0, 0, 0];
    expect([Math.abs(x - 5500) < 400, y, Math.abs(z - 2000) < 400]).toEqual([true, 0, true]);
    const lifted = WORLD_PROPS.jug.size[1] + 700;
    drag(editor, [x, lifted, z], [x, lifted + 1000, z]);
    expect(findProp(editor, "jug")?.at[1]).toBeGreaterThan(700);
  });
});

describe("вузька опора під ногами", () => {
  const beam: WorldNode = { id: "beam", kind: "block", shape: "box", at: [0, 2700, 0], yaw: 0, size: [300, 250, 9000], material: "timber" };
  const crate: WorldNode = { id: "crate", kind: "block", shape: "box", at: [4000, 0, 0], yaw: 0, size: [2000, 800, 2000], material: "timber" };

  it.each([["roundTable", 0], ["stool", 0], ["jug", 2950]] as const)("%s над балкою стає на %i мм", async (model, floor) => {
    const editor = await openEditor();
    act(() => void editor.commit("Балка", { put: [beam] }));
    press("Речі");
    place(editor, model, [0, 2950, 0]);
    expect(findProp(editor, model)?.at[1]).toBe(floor);
  });

  it("стіл, протягнутий під балкою, лишається на підлозі", async () => {
    const editor = await openEditor();
    act(() => void editor.commit("Балка", { put: [beam] }));
    press("Речі");
    place(editor, "roundTable", [4000, 0, 0]);
    act(() => { editor.chooseTool("select"); editor.select([findProp(editor, "roundTable")?.id ?? ""]); });
    drag(editor, [4000, 700, 0], [0, 2950, 0]);
    const at = findProp(editor, "roundTable")?.at;
    expect([at?.[1], (at?.[0] ?? 9999) < 3000]).toEqual([0, true]);
  });

  it("на широкий поміст стіл і сценка стають, а на балку сценка не лізе", async () => {
    const editor = await openEditor();
    act(() => void editor.commit("Поміст", { put: [beam, crate] }));
    press("Речі");
    place(editor, "roundTable", [4000, 800, 0]);
    expect(findProp(editor, "roundTable")?.at[1]).toBe(800);
    press("Заготовки");
    press(/^Колода й дрова/);
    tap(editor, [0, 2950, 0]);
    expect(editor.document.nodes.flatMap((node) => (node.kind === "prop" && node.group === "Колода й дрова" ? [node.at[1]] : [])).every((y) => y < 500)).toBe(true);
    expect(editor.document.nodes.some((node) => node.kind === "prop" && node.group === "Колода й дрова")).toBe(true);
  }, 20_000);
});
