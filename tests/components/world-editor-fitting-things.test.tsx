// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import { removeSelected } from "@/components/games/world3d/editor/editor-actions";
import { removeLevel } from "@/components/games/world3d/editor/editor-removal";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import type { PropNode, TerrainNode, WorldNode } from "@/rules/world3d/nodes";
import type { PropModel } from "@/rules/world3d/props";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import type { Vec3Mm } from "@/rules/world3d/units";
import { prepareEditorBench, press, coverWithRoof } from "./world-editor-bench";

const { openEditor } = prepareEditorBench();
const ROOF: WorldNode = { id: "roof", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [6000, 2000, 5000], material: "thatch", shape: "gable", group: "Дім" };
const SURFACE = -1000;
/// Берег, а від x = 3000 — русло.
const buildRiverside = (isLocked = false): WorldNode[] => [
  ...buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [1, 1], side: 32, cell: 1000, findHeight: (x) => (x >= 3000 ? -2500 : 0), findPaint: () => "grass" }).map((tile): TerrainNode => (isLocked ? { ...tile, isLocked } : tile)),
  { id: "river", kind: "water", at: [0, SURFACE, 0], yaw: 0, size: [32_000, 3000, 32_000], style: "river" },
];

async function openWith(nodes: WorldNode[]) {
  const editor = await openEditor();
  act(() => void editor.commit("Місце", { put: nodes, remove: editor.document.nodes.map(({ id }) => id).filter((id) => !nodes.some((node) => node.id === id)) }));
  press("Речі");
  return editor;
}
const place = (editor: WorldEditor, model: PropModel, at: Vec3Mm, isAlt = false) => {
  act(() => editor.setOptions("prop", { model }));
  act(() => editor.tool.tap?.(editor.eye.toScreen(at) ?? { x: 0, y: 0 }, { isAlt, isShift: false }));
};
const listThings = ({ document }: WorldEditor, model: PropModel) => document.nodes.filter((node): node is PropNode => node.kind === "prop" && node.model === model);
const findThingAt = (editor: WorldEditor, model: PropModel, x: number) => listThings(editor, model).find(({ at }) => Math.abs(at[0] - x) < 500)!;
const readGround = ({ document }: WorldEditor, x: number) => findGroundHeight(document.nodes.filter((node): node is TerrainNode => node.kind === "terrain"), x, 0);

beforeEach(() => vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} }));

describe("колесо млина", () => {
  it("біля річки сідає у воду й прокопує рукав, а один крок назад прибирає все", async () => {
    const editor = await openWith(buildRiverside());
    place(editor, "millWheel", [1000, 0, 0]);
    expect(listThings(editor, "millWheel")[0].at[1]).toBe(SURFACE - 700);
    expect(readGround(editor, 1000)).toBeLessThan(SURFACE - 700);
    act(() => void editor.undo());
    expect([listThings(editor, "millWheel").length, readGround(editor, 1000)]).toEqual([0, 0]);
  });

  it("на замкненій землі стоїть у воді без рукава, а з Alt — рівно де поставили", async () => {
    const editor = await openWith(buildRiverside(true));
    place(editor, "millWheel", [1000, 0, 0]);
    expect([listThings(editor, "millWheel")[0].at[1], readGround(editor, 1000)]).toEqual([SURFACE - 700, 0]);
    place(editor, "millWheel", [-1000, 0, 0], true);
    expect(findThingAt(editor, "millWheel", -1000).at[1]).toBe(0);
  });
});

describe("вогнище під дахом", () => {
  it("отримує димар тим самим кроком", async () => {
    const editor = await openWith([...buildRiverside(), ROOF]);
    place(editor, "hearth", [-1000, 0, 0]);
    const [chimney] = listThings(editor, "village-chimney");
    expect(chimney).toMatchObject({ yaw: 0, group: "Дім" });
    expect(chimney.at[1]).toBeGreaterThan(3500);
    act(() => void editor.undo());
    expect([listThings(editor, "hearth"), listThings(editor, "village-chimney")]).toEqual([[], []]);
  });

  it("просто неба димаря не має", async () => {
    const editor = await openWith(buildRiverside());
    place(editor, "hearth", [-1000, 0, 0]);
    expect([listThings(editor, "hearth").length, listThings(editor, "village-chimney").length]).toEqual([1, 0]);
  });
});

describe("димар і зміна даху", () => {
  /// Кімната з вогнищем, накрита кнопкою, і рука майстра: зсув димаря після того.
  async function openHouse(shift?: Vec3Mm) {
    const editor = await openEditor();
    press("Кімната");
    press("Поставити в центрі екрана");
    const [x, y, z] = editor.document.nodes.find((node) => node.kind === "slab")!.at;
    act(() => void editor.commit("Вогнище", { put: [{ id: "hearth", kind: "prop", model: "hearth", at: [x + 700, y, z + 500], yaw: 0, scale: 1 }] }));
    coverWithRoof();
    const [chimney] = listThings(editor, "village-chimney");
    if (shift) act(() => void editor.commit("Зсув", { put: [{ ...chimney, at: chimney.at.map((value, axis) => value + shift[axis]) as Vec3Mm }] }));
    return { editor, chimney: listThings(editor, "village-chimney")[0], before: editor.document };
  }
  const coverSteeper = (editor: WorldEditor) => {
    act(() => editor.setOptions("building", { rise: editor.state.options.building.rise + 1500 }));
    coverWithRoof();
  };
  const removeRoof = (editor: WorldEditor) => act(() => { editor.select(editor.document.nodes.flatMap(({ kind, id }) => (kind === "roof" ? [id] : []))); removeSelected(editor); });
  const BY_HAND: [string, Vec3Mm][] = [["убік", [400, 0, 0]], ["угору", [0, 50, 0]]];

  it("новий дах пересаджує димар, а один крок назад повертає обидва", async () => {
    const { editor, chimney, before } = await openHouse();
    coverSteeper(editor);
    const moved = listThings(editor, "village-chimney");
    expect(moved.map(({ id }) => id)).toEqual([chimney.id]);
    expect(moved[0].at[1]).toBeGreaterThan(chimney.at[1] + 200);
    act(() => void editor.undo());
    expect(editor.document).toEqual(before);
  });

  it("знятий дах забирає димар без питань, а один крок назад повертає обидва", async () => {
    const { editor, before } = await openHouse();
    removeRoof(editor);
    expect(editor.document.nodes.some(({ kind }) => kind === "roof")).toBe(false);
    expect(listThings(editor, "village-chimney")).toEqual([]);
    act(() => void editor.undo());
    expect(editor.document).toEqual(before);
  });

  it("видалення даху з вогнищем і всього дому теж не лишає димаря", async () => {
    const { editor, before } = await openHouse();
    for (const kinds of [["roof", "prop"], ["roof", "prop", "wall", "slab"]]) {
      act(() => { editor.select(before.nodes.flatMap(({ kind, id, ...node }) => (kinds.includes(kind) && !("model" in node && node.model === "village-chimney") ? [id] : []))); removeSelected(editor); });
      const { removal } = editor.state;
      if (removal) { expect(new Set(removal.ids).size).toBe(removal.ids.length); press("Видалити разом"); }
      expect(editor.document.nodes.some(({ kind }) => kind === "roof" || kind === "prop")).toBe(false);
      act(() => void editor.undo());
      expect(editor.document).toEqual(before);
    }
  });

  it("поверх зникає разом із дахом і димарем", async () => {
    const { editor, before } = await openHouse();
    act(() => editor.chooseTool("select"));
    act(() => removeLevel(editor, before.settings.levels[0]));
    const { removal } = editor.state;
    expect(new Set(removal!.ids).size).toBe(removal!.ids.length);
    press("Видалити разом");
    expect(listThings(editor, "village-chimney")).toEqual([]);
    act(() => void editor.undo());
    expect(editor.document).toEqual(before);
  });

  it.each(BY_HAND)("посунутий майстром %s лишається на місці", async (_, shift) => {
    const { editor, chimney } = await openHouse(shift);
    coverSteeper(editor);
    expect(listThings(editor, "village-chimney")).toEqual([chimney]);
    act(() => void editor.undo());
    removeRoof(editor);
    expect(listThings(editor, "village-chimney")).toEqual([chimney]);
  });
});

describe("дошка оголошень", () => {
  const ENTRANCE: WorldNode = { id: "in", kind: "zone", at: [-1000, 0, 9000], yaw: 0, size: [4000, 3000, 4000], use: "entrance", name: "Вхід" };
  it("стає лицем до входу, а повернута майстром лишається, як повернули", async () => {
    const editor = await openWith([...buildRiverside(), ENTRANCE]);
    place(editor, "noticeBoard", [-1000, 0, 0]);
    expect(listThings(editor, "noticeBoard")[0].yaw).toBe(180);
    act(() => void editor.tool.press?.(new KeyboardEvent("keydown", { code: "KeyR" })));
    const turned = listThings(editor, "noticeBoard").length;
    place(editor, "noticeBoard", [-5000, 0, 0]);
    expect(turned).toBe(1);
    expect(findThingAt(editor, "noticeBoard", -5000).yaw).not.toBe(180);
  });

  it("стає лицем до входу й після того, як майстер повернув іншу річ", async () => {
    const editor = await openWith([...buildRiverside(), ENTRANCE]);
    place(editor, "bench", [-5000, 0, 0]);
    act(() => void editor.tool.press?.(new KeyboardEvent("keydown", { code: "KeyR" })));
    place(editor, "noticeBoard", [-1000, 0, 0]);
    expect(listThings(editor, "noticeBoard")[0].yaw).toBe(180);
  });

  it("без входу дивиться, куди й решта речей", async () => {
    const editor = await openWith(buildRiverside());
    place(editor, "noticeBoard", [-1000, 0, 0]);
    expect(listThings(editor, "noticeBoard")[0].yaw).toBe(0);
  });
});
