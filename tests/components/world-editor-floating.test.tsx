// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import { dropSelected, moveSelected, turnSelected } from "@/components/games/world3d/editor/editor-actions";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { DEFAULT_WORLD_SETTINGS, type PropNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import type { Vec3Mm } from "@/rules/world3d/units";
import { prepareEditorBench } from "./world-editor-bench";

const SURFACE = -1000;
const BED = -2500;
const AFLOAT = SURFACE - 100;
/// Берег, а від x = 3000 — русло завглибшки півтора метра.
const RIVERSIDE: WorldNode[] = [
  ...buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [1, 1], side: 32, cell: 1000, findHeight: (x) => (x >= 3000 ? BED : 0), findPaint: () => "grass" }),
  { id: "river", kind: "water", at: [0, SURFACE, 0], yaw: 0, size: [32_000, 3000, 32_000], style: "river" },
];
const bench = prepareEditorBench({ settings: DEFAULT_WORLD_SETTINGS, nodes: RIVERSIDE });
const buildBoat = (at: Vec3Mm, patch: Partial<PropNode> = {}): PropNode => ({ id: "boat", kind: "prop", model: "rowboat", at, yaw: 0, scale: 1, ...patch });
const listBoats = ({ document }: WorldEditor) => document.nodes.filter((node): node is PropNode => node.kind === "prop" && node.model === "rowboat");
const findThing = ({ document }: WorldEditor) => document.nodes.find((node): node is PropNode => node.kind === "prop" && node.id === "boat")!;
const findPointer = (editor: WorldEditor) => vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
const toSpot = (editor: WorldEditor, point: Vec3Mm) => editor.eye.toScreen(point) ?? { x: 0, y: 0 };
const drag = (editor: WorldEditor, from: Vec3Mm, to: Vec3Mm) => act(() => {
  findPointer(editor).dragStart(toSpot(editor, from));
  findPointer(editor).dragMove(toSpot(editor, to));
  findPointer(editor).dragEnd(toSpot(editor, to));
});

async function openWith(...nodes: WorldNode[]): Promise<WorldEditor> {
  const editor = await bench.openEditor();
  act(() => {
    void editor.commit("Речі", { put: nodes });
    editor.chooseTool("select");
    editor.select(nodes.map(({ id }) => id));
  });
  return editor;
}
async function placeBoat(at: Vec3Mm, isAlt = false): Promise<WorldEditor> {
  const editor = await bench.openEditor();
  act(() => { editor.chooseTool("prop"); editor.setOptions("prop", { model: "rowboat" }); });
  act(() => editor.tool.tap?.(toSpot(editor, at), { isAlt, isShift: false }));
  return editor;
}

beforeEach(() => vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} }));

describe("човен на воді", () => {
  it("поставлений у річку пливе, а «Скасувати» прибирає його одним кроком", async () => {
    const editor = await placeBoat([6000, BED, 0]);
    expect(listBoats(editor)[0].at[1]).toBe(AFLOAT);
    act(() => editor.undo());
    expect(listBoats(editor)).toEqual([]);
  });

  it("з Alt лягає рівно там, куди показали, а інша річ і далі стоїть на дні", async () => {
    expect(listBoats(await placeBoat([6000, BED, 0], true))[0].at[1]).toBe(BED);
    const editor = await openWith(buildBoat([-3000, 0, 0], { model: "chest" }));
    drag(editor, [-3000, 100, 0], [6000, BED, 6000]);
    expect(findThing(editor).at[1]).toBe(BED);
  });

  it.each([false, true])("з берега у воду спливає, назад на берег сідає на землю; за нахилом поверхні: %s", async (isAlongSlope) => {
    const editor = await openWith(buildBoat([-3000, 0, 0]));
    act(() => editor.store.setState({ isAlongSlope }));
    drag(editor, [-3000, 0, 0], [6000, BED, 0]);
    const { at, tilt } = findThing(editor);
    expect([at[1], tilt]).toEqual([AFLOAT, undefined]);
    drag(editor, at, [-3000, 0, 0]);
    expect(findThing(editor).at[1]).toBe(0);
    act(() => { editor.undo(); editor.undo(); });
    expect(findThing(editor)).toEqual(buildBoat([-3000, 0, 0]));
  });

  it.each([[true, undefined], [false, { pitch: 12, roll: 0 }]])("нахил берега на воді зникає лише за нахилом поверхні: %s", async (isAlongSlope, tilt) => {
    const editor = await openWith(buildBoat([-3000, 0, 0], { tilt: { pitch: 12, roll: 0 } }));
    act(() => editor.store.setState({ isAlongSlope }));
    drag(editor, [-3000, 0, 0], [6000, BED, 0]);
    expect(findThing(editor)).toMatchObject({ at: [expect.any(Number), AFLOAT, expect.any(Number)] });
    expect(findThing(editor).tilt).toEqual(tilt);
  });

  it("кнопка «На поверхню» піднімає затоплений човен, а той, що пливе, не чіпає", async () => {
    const editor = await openWith(buildBoat([6000, BED, 0]));
    act(() => dropSelected(editor));
    expect(findThing(editor).at[1]).toBe(AFLOAT);
    const before = editor.document;
    act(() => dropSelected(editor));
    expect(editor.document).toBe(before);
  });

  it("поворот і переїзд разом із мостом висоти не міняють", async () => {
    const bridge: WorldNode = { id: "bridge", kind: "bridge", at: [6000, 500, 4000], yaw: 0, size: [2000, 300, 6000], style: "planks", rise: 0 };
    const editor = await openWith(buildBoat([6000, AFLOAT, 0]), bridge);
    act(() => { editor.select(["boat"]); turnSelected(editor, 1, 90); });
    expect(findThing(editor)).toMatchObject({ at: [6000, AFLOAT, 0], yaw: 90 });
    act(() => { editor.select(["boat", "bridge"]); moveSelected(editor, [1000, 0, 0]); });
    expect(findThing(editor).at).toEqual([7000, AFLOAT, 0]);
    expect(editor.document.nodes.find(({ id }) => id === "bridge")?.at).toEqual([7000, 500, 4000]);
  });
});
