// @vitest-environment jsdom
import { act } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import { removeSelected } from "@/components/games/world3d/editor/editor-actions";
import { listFramePosts, POST_PROUD_MM } from "@/components/games/world3d/wall-site";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import type { LightNode, PropNode, SlabNode, WallNode, WorldNode } from "@/rules/world3d/nodes";
import { WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import { placeLocal, type Vec3Mm } from "@/rules/world3d/units";
import { prepareEditorBench } from "./world-editor-bench";

const { openEditor } = prepareEditorBench();
const FACE = -2850;
const TABLE_TOP = WORLD_PROPS.table.size[1];
const wall: WallNode = {
  id: "wall", kind: "wall", at: [0, 0, -3000], yaw: 0, size: [9000, 3000, 300], material: "timber", group: "Корчма",
  openings: [{ id: "window", kind: "window", at: 1500, width: 1200, height: 1200, sill: 900 }],
};
const slab: SlabNode = { id: "slab", kind: "slab", at: [0, 3300, 0], yaw: 0, size: [9000, 300, 9000], material: "timber", holes: [] };
const beam: WorldNode = { id: "beam", kind: "block", shape: "box", at: [0, 3000, 0], yaw: 0, size: [300, 250, 9000], material: "timber" };

const toSpot = (editor: WorldEditor, point: Vec3Mm) => editor.eye.toScreen(point) ?? { x: 0, y: 0 };
const findPointer = (editor: WorldEditor) => vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
const tap = (editor: WorldEditor, point: Vec3Mm) => act(() => void findPointer(editor).tap(toSpot(editor, point)));
const drag = (editor: WorldEditor, from: Vec3Mm, to: Vec3Mm) => act(() => {
  findPointer(editor).dragStart(toSpot(editor, from));
  findPointer(editor).dragMove(toSpot(editor, to));
  findPointer(editor).dragEnd(toSpot(editor, to));
});
const lookFrom = (editor: WorldEditor, [x, y, z]: Vec3Mm, [tx, ty, tz]: Vec3Mm) => {
  const { camera } = editor.session.stage.rig;
  camera.position.set(x / 1000, y / 1000, z / 1000);
  camera.lookAt(tx / 1000, ty / 1000, tz / 1000);
  camera.updateMatrixWorld();
};

async function openWith(...put: WorldNode[]) {
  const editor = await openEditor();
  act(() => void editor.commit("Корчма", { put }));
  return editor;
}
const findNew = (editor: WorldEditor, kind: WorldNode["kind"], known: readonly string[] = ["table"]) => editor.document.nodes.find((node) => node.kind === kind && !known.includes(node.id));
function hangProp(editor: WorldEditor, model: PropModel, point: Vec3Mm) {
  act(() => { editor.chooseTool("prop"); editor.setOptions("prop", { model }); });
  tap(editor, point);
  return findNew(editor, "prop") as PropNode;
}
function hangLight(editor: WorldEditor, style: LightNode["style"], point: Vec3Mm) {
  act(() => { editor.chooseTool("light"); editor.setOptions("light", { style }); });
  tap(editor, point);
  return findNew(editor, "light") as LightNode;
}

beforeEach(() => vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} }));

describe("річ на стіні", () => {
  it.each([["wallShelf", 91], ["dryHerbs", 76], ["tankardSign", 450], ["wallShield", 50], ["wallTrophy", 220]] as const)("%s притуляється спиною до стіни там, куди показали, і належить будинку", async (model, back) => {
    const editor = await openWith(wall);
    const { at, yaw, group } = hangProp(editor, model, [-2000, 1700, FACE]);
    const [, high] = WORLD_PROPS[model].size;
    expect(placeLocal(at, yaw, [0, 0, back])[2]).toBeCloseTo(FACE, -1);
    expect([Math.abs(at[0] + 2000) < 200, Math.abs(at[1] + high / 2 - 1700) < 100, group]).toEqual([true, true, "Корчма"]);
  });

  it("з другого боку стіни річ дивиться в другий бік", async () => {
    const editor = await openWith(wall);
    lookFrom(editor, [0, 8000, -15_000], [0, 1000, -3000]);
    const { at, yaw } = hangProp(editor, "wallShelf", [-2000, 1700, -3150]);
    expect([placeLocal(at, yaw, [0, 0, 91])[2], at[2] < -3150]).toEqual([expect.closeTo(-3150, -1), true]);
  });

  it("вікна полиця не затуляє", async () => {
    const editor = await openWith(wall);
    const { at } = hangProp(editor, "wallShelf", [2250, 1500, FACE]);
    expect(Math.abs(at[0] - 1500)).toBeGreaterThanOrEqual((1200 + WORLD_PROPS.wallShelf.size[0]) / 2);
  });

  it("вивіска над вікном висить", async () => {
    const above = hangProp(await openWith(wall), "tankardSign", [1500, 2600, FACE]);
    expect([Math.abs(above.at[0] - 1500) < 200, above.at[1] >= 2100]).toEqual([true, true]);
  });

  it("за край стіни не виходить", async () => {
    const { at } = hangProp(await openWith(wall), "wallShelf", [-4400, 2900, FACE]);
    expect([at[0] - WORLD_PROPS.wallShelf.size[0] / 2 >= -4500, at[1] + WORLD_PROPS.wallShelf.size[1] <= 3000]).toEqual([true, true]);
  });

  it("на стіну, нижчу за себе, не чіпляється", async () => {
    const low = await openWith({ ...wall, size: [9000, WORLD_PROPS.wallShelf.size[1] - 50, 300], openings: [] });
    expect(hangProp(low, "wallShelf", [-2000, 200, FACE]).yaw).toBe(0);
  });

  it("її тягнуть стіною, а повз стіну вона лишається де була", async () => {
    const editor = await openWith(wall);
    const { id, at: [x, y, z] } = hangProp(editor, "dryHerbs", [-2000, 1700, FACE]);
    act(() => { editor.chooseTool("select"); editor.select([id]); });
    drag(editor, [x, y + 300, z], [-3500, 2200, FACE]);
    const moved = editor.findNode(id);
    expect([Math.abs((moved?.at[0] ?? 0) + 3500) < 200, (moved?.at[1] ?? 0) > y, moved?.at[2]]).toEqual([true, true, z]);
    drag(editor, [moved?.at[0] ?? 0, (moved?.at[1] ?? 0) + 300, z], [-3500, 0, 3000]);
    expect(editor.findNode(id)?.at).toEqual(moved?.at);
  });
});

describe("річ на фахверку", () => {
  const framed: WallNode = { ...wall, material: "plaster", trim: "timber" };
  /// Стійки: −4380, −2653, −927, коло вікна 800 і 2200, край 4380.
  const POSTS = listFramePosts(framed);
  /// Половина кроку сітки.
  const GRID_SLACK_MM = 191;

  it.each([["wallShield", 50], ["wallTrophy", 220], ["wallShelf", 91]] as const)("%s прибито до найближчої стійки, поверх неї", async (model, back) => {
    const { at, yaw } = hangProp(await openWith(framed), model, [-2200, 1700, FACE]);
    expect(Math.min(...POSTS.map((post) => Math.abs(post - at[0])))).toBeLessThan(2);
    expect(Math.abs(at[0] + 2200)).toBeLessThanOrEqual(600);
    expect(placeLocal(at, yaw, [0, 0, back])[2]).toBeCloseTo(FACE + POST_PROUD_MM, -1);
  });

  it("ліхтар висить на стійці разом із гаком", async () => {
    const editor = await openWith(framed);
    const light = hangLight(editor, "lantern", [-2200, 1900, FACE]);
    expect(Math.min(...POSTS.map((post) => Math.abs(post - light.at[0])))).toBeLessThan(2);
    expect(findNew(editor, "prop")?.at).toEqual([light.at[0], light.at[1] + 360, light.at[2]]);
  });

  it("далеко від стійок щит лишається там, куди показали", async () => {
    const between = (POSTS[1] + POSTS[2]) / 2;
    expect(hangProp(await openWith(framed), "wallShield", [between, 1700, FACE]).at[0]).toSatisfy((x: number) => Math.abs(x - between) < GRID_SLACK_MM && POSTS.every((post) => Math.abs(post - x) > 500));
  });

  it("на стіні без каркаса щит лишається там, куди показали", async () => {
    expect(Math.abs(hangProp(await openWith(wall), "wallShield", [-2200, 1700, FACE]).at[0] + 2200)).toBeLessThan(GRID_SLACK_MM);
  });

  it("на стійку коло вікна широка полиця не лізе, бо затулила б вікно", async () => {
    const { at } = hangProp(await openWith(framed), "wallShelf", [600, 1500, FACE]);
    expect(1500 - at[0]).toBeGreaterThanOrEqual((1200 + WORLD_PROPS.wallShelf.size[0]) / 2);
  });

  it("трави висять між стійками, де показали", async () => {
    expect(Math.abs(hangProp(await openWith(framed), "dryHerbs", [-2200, 1700, FACE]).at[0] + 2200)).toBeLessThan(100);
  });
});

describe("світло не висить у повітрі", () => {
  it.each([["lantern", 350], ["torch", 130]] as const)("%s чіпляється за стіну впритул", async (style, back) => {
    const { at, yaw } = hangLight(await openWith(wall), style, [-2000, 1900, FACE]);
    expect(placeLocal(at, yaw, [0, 0, back])[2]).toBeCloseTo(FACE, -1);
    expect(Math.abs(at[1] - 1900)).toBeLessThan(400);
  });

  it("на стіні ліхтар висить на гаку, їде з ним і зникає одним «Скасувати»", async () => {
    const editor = await openWith(wall);
    const light = hangLight(editor, "lantern", [-2000, 1900, FACE]);
    const hook = findNew(editor, "prop") as PropNode;
    expect([hook.model, hook.yaw, hook.group]).toEqual(["lanternHook", light.yaw, "Корчма"]);
    expect(hook.at).toEqual([light.at[0], light.at[1] + 360, light.at[2]]);
    act(() => { editor.chooseTool("select"); editor.select([light.id]); });
    drag(editor, light.at, [-3500, 1900, FACE]);
    const [movedLight, movedHook] = [editor.findNode(light.id), editor.findNode(hook.id)];
    expect([movedLight?.at[0] === light.at[0], movedHook?.at]).toEqual([false, [movedLight?.at[0], (movedLight?.at[1] ?? 0) + 360, movedLight?.at[2]]]);
    act(() => { editor.undo(); editor.undo(); });
    expect([editor.findNode(light.id), editor.findNode(hook.id)]).toEqual([null, null]);
  });

  it("«Змінити щойно поставлене» вибирає сам ліхтар без гака", async () => {
    const editor = await openWith(wall);
    const light = hangLight(editor, "lantern", [-2000, 1900, FACE]);
    act(() => editor.selectPlaced());
    expect(editor.state.selection).toEqual([light.id]);
  });

  it("ліхтар видаляють разом із гаком, і повертаються вони одним «Скасувати»", async () => {
    const editor = await openWith(wall);
    const light = hangLight(editor, "lantern", [-2000, 1900, FACE]);
    const hook = findNew(editor, "prop") as PropNode;
    act(() => { editor.chooseTool("select"); editor.select([light.id]); });
    await act(() => removeSelected(editor));
    expect([editor.findNode(light.id), editor.findNode(hook.id)]).toEqual([null, null]);
    act(() => editor.undo());
    expect([editor.findNode(light.id)?.id, editor.findNode(hook.id)?.id]).toEqual([light.id, hook.id]);
  });

  it("ліхтар просто неба стоїть на землі", async () => {
    expect(hangLight(await openWith(wall), "lantern", [3000, 0, 3000]).at[1]).toBe(170);
  });

  it("на столі ліхтар стоїть на стільниці, навіть під балкою", async () => {
    const editor = await openWith({ id: "table", kind: "prop", model: "table", at: [0, 0, 0], yaw: 0, scale: 1 }, beam);
    lookFrom(editor, [3000, 2500, 4000], [0, 700, 0]);
    expect(hangLight(editor, "lantern", [300, TABLE_TOP, 100]).at[1]).toBe(TABLE_TOP + 170);
  });

  it("під деревʼяною стелею ліхтар висить на балці, люстра — теж", async () => {
    const editor = await openWith(slab);
    lookFrom(editor, [0, 1600, 4000], [0, 0, 0]);
    expect(hangLight(editor, "lantern", [500, 0, 500]).at[1]).toBe(3000 - 220 - 360);
    expect(hangProp(editor, "chandelier", [-500, 0, 500]).at[1]).toBe(3000 - 220 - WORLD_PROPS.chandelier.size[1]);
  });

  it("у прорізі стелі ліхтар не висить", async () => {
    const open = await openWith({ ...slab, holes: [{ x: 500, z: 500, w: 3000, d: 3000 }] });
    lookFrom(open, [0, 1600, 4000], [0, 0, 0]);
    expect(hangLight(open, "lantern", [500, 0, 500]).at[1]).toBe(170);
  });

  it.each([["підлогу поруч", [400, 0, 1000]], ["саму балку", [0, 3250, 1000]]] as const)("показали на %s — ліхтар висить під серединою балки", async (_, point) => {
    const { at } = hangLight(await openWith(beam), "lantern", point);
    expect([at[0], at[1]]).toEqual([0, 3000 - 360]);
  });
});
