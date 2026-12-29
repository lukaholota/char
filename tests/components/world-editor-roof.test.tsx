// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { VIGNETTE_IDS } from "@/rules/world3d/edit/vignette-sets";
import type { PropModel } from "@/rules/world3d/props";
import type { Vec3Mm } from "@/rules/world3d/units";
import { prepareEditorBench, press } from "./world-editor-bench";

const { openEditor } = prepareEditorBench();
const SLOPE: Vec3Mm = [0, 4000, 1250];

const toSpot = (editor: WorldEditor, point: Vec3Mm) => editor.eye.toScreen(point) ?? { x: 0, y: 0 };
const findPointer = (editor: WorldEditor) => vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
const listProps = (editor: WorldEditor) => editor.document.nodes.filter(({ kind }) => kind === "prop");
const findHeight = (editor: WorldEditor, model: PropModel) => editor.document.nodes.find((node) => node.kind === "prop" && node.model === model)?.at[1];

async function openByRoof() {
  const editor = await openEditor();
  act(() => void editor.commit("Дах", { put: [{ id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [6000, 2000, 5000], material: "thatch", shape: "gable" }] }));
  press("Речі");
  return editor;
}
const place = (editor: WorldEditor, model: PropModel, at: Vec3Mm, isAlt = false) => {
  act(() => editor.setOptions("prop", { model }));
  act(() => editor.tool.tap?.(toSpot(editor, at), { isAlt, isShift: false }));
};

beforeEach(() => vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} }));

describe("річ і дах", () => {
  it("ящик, показаний на схил, стає під дахом, а димар — на схил", async () => {
    const editor = await openByRoof();
    place(editor, "crate", SLOPE);
    place(editor, "village-chimney", SLOPE);
    expect(findHeight(editor, "crate")).toBe(0);
    expect(findHeight(editor, "village-chimney")).toBeGreaterThan(3500);
  });

  it("з Alt ящик лягає просто на схил", async () => {
    const editor = await openByRoof();
    press("Дахи");
    place(editor, "crate", SLOPE, true);
    expect(findHeight(editor, "crate")).toBeGreaterThan(3500);
  });

  it("перетягнутий через дах ящик на нього не вилазить", async () => {
    const editor = await openByRoof();
    place(editor, "crate", [6000, 0, 2000]);
    act(() => { editor.chooseTool("select"); editor.select(listProps(editor).map(({ id }) => id)); });
    act(() => {
      const tool = findPointer(editor);
      tool.dragStart(toSpot(editor, [6000, 300, 2000]));
      tool.dragMove(toSpot(editor, SLOPE));
      tool.dragEnd(toSpot(editor, SLOPE));
    });
    expect(listProps(editor)[0].at[0]).toBeLessThan(3000);
    expect(findHeight(editor, "crate")).toBe(0);
  });

  it("сценка, показана на схил, лягає під дах: усі набори, двадцять зерен", async () => {
    const editor = await openByRoof();
    act(() => editor.chooseTool("stamp"));
    for (const vignette of VIGNETTE_IDS) {
      for (let seed = 0; seed < 20; seed += 1) {
        act(() => editor.setOptions("stamp", { vignette, seed }));
        act(() => editor.tool.tap?.(toSpot(editor, SLOPE), { isAlt: false, isShift: false }));
        const things = listProps(editor);
        expect({ vignette, seed, isSet: things.length > 0, onRoof: things.filter(({ at }) => at[1] > 2500) }).toEqual({ vignette, seed, isSet: true, onRoof: [] });
        act(() => editor.undo());
      }
    }
  });
});
