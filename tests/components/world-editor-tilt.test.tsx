// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import { listHandles } from "@/components/games/world3d/editor/tools/handles";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { DEFAULT_WORLD_SETTINGS, findPaintCode, type PropNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildPropLight } from "@/rules/world3d/prop-lights";
import type { Vec3Mm } from "@/rules/world3d/units";
import { buildTestSlab, buildTestWall } from "../rules/world3d/edit/helpers";
import { prepareEditorBench } from "./world-editor-bench";

/// Захід рівний, від нуля на схід земля росте на пів метра з кожним метром.
const HILL: WorldNode = { id: "hill", kind: "terrain", at: [-10_000, 0, -10_000], yaw: 0, cell: 1000, columns: 20, rows: 20, heights: Array.from({ length: 21 * 21 }, (_, index) => Math.max(0, (index % 21) - 10) * 500), paint: findPaintCode("grass").repeat(400) };
const bench = prepareEditorBench({ settings: DEFAULT_WORLD_SETTINGS, nodes: [HILL] });
const buildLog = (patch: Partial<PropNode> = {}): PropNode => ({ id: "log", kind: "prop", model: "log", at: [-4000, 0, 0], yaw: 0, scale: 1, ...patch });

const pressIcon = (label: string) => fireEvent.click(screen.getByLabelText(label));
const flip = (name: string) => fireEvent.click(screen.getByRole("switch", { name }));
const chooseAxis = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const type = (label: string, value: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value } });
  fireEvent.blur(field);
};
const findProp = (editor: WorldEditor, id = "log") => editor.document.nodes.find((node): node is PropNode => node.kind === "prop" && node.id === id);
const findPointer = (editor: WorldEditor) => vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
const toSpot = (editor: WorldEditor, point: Vec3Mm) => editor.eye.toScreen(point) ?? { x: 0, y: 0 };
const drag = (editor: WorldEditor, from: Vec3Mm, to: Vec3Mm, holdKey = () => {}) => act(() => {
  findPointer(editor).dragStart(toSpot(editor, from));
  holdKey();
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
  fireEvent.click(screen.getByRole("radio", { name: "Вибране" }));
  return editor;
}

beforeEach(() => vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} }));

it("нахил набирають числом, а «Скасувати» повертає рівний предмет одним кроком", async () => {
  const editor = await openWith(buildLog());
  type("Нахил уперед-назад, X", "90");
  expect(findProp(editor)).toEqual(buildLog({ at: [-4000, 1400, 0], tilt: { pitch: 90, roll: 0 } }));
  type("Нахил набік, Z", "12,5");
  expect(findProp(editor)?.tilt).toEqual({ pitch: 90, roll: 12.5 });
  act(() => { editor.undo(); editor.undo(); });
  expect(findProp(editor)).toEqual(buildLog());
});

it("кнопки повороту крутять навколо вибраної осі", async () => {
  const editor = await openWith(buildLog());
  chooseAxis("Z набік");
  pressIcon("Повернути ліворуч");
  expect(findProp(editor)).toMatchObject({ yaw: 0, tilt: { pitch: 0, roll: editor.state.yawStep } });
  chooseAxis("Y довкола");
  pressIcon("Повернути ліворуч");
  expect(findProp(editor)).toMatchObject({ yaw: editor.state.yawStep, tilt: { pitch: 0, roll: editor.state.yawStep } });
});

it("стіна серед вибраного лишає тільки вертикальну вісь", async () => {
  const editor = await openWith(buildLog(), buildTestWall("wall", { at: [-4000, 0, -3000] }));
  act(() => editor.setOptions("select", { turnAxis: "x" }));
  expect(screen.queryByRole("radio", { name: "X вперед" })).toBeNull();
  type("Повернути на", "30");
  expect(findProp(editor)?.tilt).toBeUndefined();
  expect(editor.findNode("wall")?.yaw).toBe(30);
});

it.each([["X вперед", "x", { pitch: -45, roll: 0 }], ["Z набік", "z", { pitch: 0, roll: 45 }]])("ручка-важіль «%s»: піднятий на свою довжину край дає 45°", async (name, key, tilt) => {
  const editor = await openWith(buildLog());
  expect(listHandles(editor, editor.listSelected()).some((handle) => handle.key === "turn")).toBe(true);
  chooseAxis(name);
  const lever = listHandles(editor, editor.listSelected()).find((handle) => handle.key === key);
  if (!lever) throw new Error("ручки немає");
  const reach = Math.hypot(lever.at[0] + 4000, lever.at[2]);
  drag(editor, lever.at, [lever.at[0], lever.at[1] + reach, lever.at[2]]);
  expect(findProp(editor)?.tilt).toEqual(tilt);
});

it("зсув числом і стрілкою йде за осями самого предмета, коли їх увімкнено", async () => {
  const editor = await openWith(buildLog({ yaw: 90 }));
  flip("Рухати за осями обʼєкта");
  type("Уздовж Z", "5");
  expect(findProp(editor)?.at).toEqual([-4000 + 1524, 0, 0]);
  flip("Рухати за осями обʼєкта");
  expect(screen.getByLabelText("Схід, X")).toBeTruthy();
});

it("із Shift предмет їде однією своєю віссю", async () => {
  const editor = await openWith(buildLog({ yaw: 45, at: [-6000, 0, 0] }));
  act(() => editor.setOptions("select", { isLocal: true }));
  drag(editor, [-6000, 200, 0], [-4000, 200, 500], () => fireEvent.keyDown(window, { key: "Shift", shiftKey: true }));
  const [x, , z] = findProp(editor)?.at ?? [0, 0, 0];
  expect(x).toBeGreaterThan(-5500);
  expect(Math.abs(Math.abs(x + 6000) - Math.abs(z))).toBeLessThanOrEqual(1);
});

it("колода лягає за схилом: кнопкою, під час перетягування й під час розміщення", async () => {
  const editor = await openWith(buildLog({ at: [4000, 2000, 0], yaw: 90 }));
  pressIcon("За нахилом");
  expect(findProp(editor)?.tilt).toEqual({ pitch: -26.6, roll: 0 });
  act(() => editor.undo());
  expect(findProp(editor)?.tilt).toBeUndefined();

  act(() => editor.store.setState({ isAlongSlope: true }));
  drag(editor, [4000, 2200, 0], [5500, 2950, 0]);
  expect(Math.abs(findProp(editor)?.tilt?.pitch ?? 0)).toBeCloseTo(26.6, 0);

  act(() => { editor.chooseTool("prop"); editor.setOptions("prop", { model: "boulder" }); });
  act(() => void findPointer(editor).tap(toSpot(editor, [4000, 2000, 4000])));
  const boulder = editor.document.nodes.find((node) => node.kind === "prop" && node.model === "boulder") as PropNode;
  expect(Math.hypot(boulder.tilt?.pitch ?? 0, boulder.tilt?.roll ?? 0)).toBeGreaterThan(20);
});

it("на рівному кнопка каже, що нахиляти нічого, і документа не чіпає", async () => {
  const editor = await openWith(buildLog());
  const before = editor.document;
  pressIcon("За нахилом");
  expect(editor.document).toBe(before);
  expect(screen.getByText("Поверхня тут рівна: нахиляти нічого.")).toBeTruthy();
});

it("без прилипання предмет стає рівно туди, куди показали, і схилу не слухається", async () => {
  const editor = await bench.openEditor();
  act(() => { editor.chooseTool("prop"); editor.setOptions("prop", { model: "boulder" }); editor.store.setState({ stepFeet: 5, isAlongSlope: true }); });
  flip("Поки що без прилипання");
  act(() => void findPointer(editor).tap(toSpot(editor, [3700, 1850, 1100])));
  const [boulder] = editor.document.nodes.filter((node): node is PropNode => node.kind === "prop");
  expect(Math.hypot(boulder.at[0] - 3700, boulder.at[2] - 1100)).toBeLessThan(60);
  expect(boulder.tilt).toBeUndefined();
});

it("свічник на схилі нахиляється разом зі своїм світлом", async () => {
  const editor = await bench.openEditor();
  act(() => { editor.chooseTool("prop"); editor.setOptions("prop", { model: "campfire" }); editor.store.setState({ isAlongSlope: true }); });
  act(() => void findPointer(editor).tap(toSpot(editor, [4000, 2000, 1000])));
  const fire = editor.document.nodes.find((node): node is PropNode => node.kind === "prop");
  const light = editor.document.nodes.find(({ kind }) => kind === "light");
  if (!fire || !light) throw new Error("вогнище не поставлено");
  expect(fire.tilt).toBeDefined();
  const wanted = buildPropLight(fire, "light")?.at ?? [0, 0, 0];
  light.at.forEach((value, axis) => expect(Math.abs(value - wanted[axis])).toBeLessThanOrEqual(2));
});

it("похилу підлогу редактор не нахиляє: полів нахилу в плити немає", async () => {
  await openWith(buildTestSlab("floor", { at: [-4000, 100, 0] }));
  expect(screen.queryByLabelText("Нахил набік, Z")).toBeNull();
  expect(screen.queryByLabelText("За нахилом")).toBeNull();
});

const readSlope = (x: number) => Math.max(0, x / 2);

it.each(["barrel", "crate"] as const)("%s на схилі стоїть на землі там, куди його підсунула сітка", async (model) => {
  const editor = await bench.openEditor();
  act(() => { editor.chooseTool("prop"); editor.setOptions("prop", { model }); editor.store.setState({ stepFeet: 5 }); });
  for (const x of [3700, 5400]) act(() => void findPointer(editor).tap(toSpot(editor, [x, readSlope(x), 1100])));
  const placed = editor.document.nodes.filter((node): node is PropNode => node.kind === "prop");
  expect(placed.map(({ at }) => at[0]).sort((left, right) => left - right)).toEqual([3048, 6096]);
  for (const { at } of placed) expect(at[1]).toBeCloseTo(readSlope(at[0]), -1);
});

it.each([["вільно", () => {}], ["уздовж осі", () => fireEvent.keyDown(window, { key: "Shift", shiftKey: true })]] as const)("перетягнута схилом річ не висить і не тоне: %s", async (_, holdKey) => {
  const editor = await openWith(buildLog({ at: [1524, 762, 0], yaw: 90 }));
  act(() => editor.store.setState({ stepFeet: 5 }));
  drag(editor, [1524, 962, 0], [5400, 2900, 700], holdKey);
  const [x, y] = findProp(editor)?.at ?? [0, 0, 0];
  expect(x).toBeGreaterThan(3000);
  expect(y).toBeCloseTo(readSlope(x), -1);
});

it("на підлозі над схилом річ тримається підлоги, а не землі під нею", async () => {
  const editor = await openWith(buildTestSlab("floor", { at: [4000, 4000, 0], size: [4000, 200, 4000] }));
  act(() => { editor.chooseTool("prop"); editor.setOptions("prop", { model: "barrel" }); editor.store.setState({ stepFeet: 5 }); });
  act(() => void findPointer(editor).tap(toSpot(editor, [4100, 4000, 200])));
  expect(editor.document.nodes.find((node) => node.kind === "prop")?.at[1]).toBe(4000);
});
