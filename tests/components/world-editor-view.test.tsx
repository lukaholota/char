// @vitest-environment jsdom
import { act, fireEvent, screen, waitFor } from "@testing-library/react";
import { beforeEach, expect, it, vi } from "vitest";
import { PROP_DRAWS } from "@/components/games/world3d/draw-props";
import type { InkShapes } from "@/components/games/world3d/editor/editor-ink";
import { openSceneView, VIEW_TONES, type ViewMode } from "@/components/games/world3d/editor/scene-view";
import type { WorldEditor } from "@/components/games/world3d/editor/world-editor";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import type { LightNode, PropNode, WallNode, WorldNode } from "@/rules/world3d/nodes";
import { WORLD_PROPS, type PropModel } from "@/rules/world3d/props";
import { pickTool, prepareEditorBench } from "./world-editor-bench";

const bench = prepareEditorBench();
const pressText = (text: string) => fireEvent.click(screen.getByText(text, { selector: "button, button *" }));
const chooseMode = (mode: ViewMode | "") => fireEvent.change(screen.getByLabelText("Показ"), { target: { value: mode } });

const LAMP: LightNode = { id: "lamp", kind: "light", at: [0, 1500, 0], yaw: 0, style: "lantern", color: 0xffb765, power: 60, reach: 9144 };
/// Стіна за два метри праворуч від лампи, уздовж осі Z.
const WALL: WallNode = { id: "wall", kind: "wall", at: [2000, 0, 0], yaw: 90, size: [6000, 3000, 300], material: "plaster", openings: [] };
const TABLE: PropNode = { id: "table", kind: "prop", model: "table", at: [-3000, 0, 0], yaw: 0, scale: 1 };

async function openAtNight(...nodes: WorldNode[]): Promise<WorldEditor> {
  const editor = await bench.openEditor();
  act(() => void editor.commit("Ніч", { put: nodes, settings: { ...editor.document.settings, hour: 0 } }));
  return editor;
}

/// Те, що лягло б на полотно, коли праця шматками дійшла кінця.
function paint(editor: WorldEditor): InkShapes[] {
  const draw = openSceneView(editor);
  const ink = { shapes: vi.fn(), ring: vi.fn(), line: vi.fn(), label: vi.fn() };
  const wake = vi.spyOn(editor, "wake");
  for (let calls = -1; calls !== wake.mock.calls.length;) {
    calls = wake.mock.calls.length;
    ink.shapes.mockClear();
    draw(ink as never);
  }
  return ink.shapes.mock.calls.map(([shapes]) => shapes);
}
const findTone = (pictures: InkShapes[], x: number, z: number) => pictures.find(({ isFilled, outlines }) => isFilled && outlines.some(([from, , to]) => from[0] <= x && x <= to[0] && from[2] <= z && z <= to[2]))?.color;

beforeEach(() => vi.clearAllMocks());

it("світло: поруч яскраво, далі тьмяно, за стіною й поза межею темно; удень позначок нема", async () => {
  const editor = await openAtNight(LAMP, WALL);
  chooseMode("light");
  const pictures = paint(editor);
  expect(findTone(pictures, 0, 1524)).toBe(VIEW_TONES.lampBright);
  expect(findTone(pictures, -6096, 0)).toBe(VIEW_TONES.lampDim);
  expect(findTone(pictures, 3048, 0)).toBe(VIEW_TONES.dark);
  expect(findTone(pictures, -12_192, 0)).toBe(VIEW_TONES.dark);
  act(() => void editor.commit("День", { settings: { ...editor.document.settings, hour: 12 }, remove: ["lamp", "wall"] }));
  expect(paint(editor).some(({ isFilled }) => isFilled)).toBe(false);
});

it("тверді тіла обведено там, де їх бачить рух, а сховане не обводимо", async () => {
  const editor = await openAtNight(WALL, TABLE);
  chooseMode("solids");
  const countCorners = (id: string) => {
    const [x] = editor.findNodes([id])[0].at;
    return paint(editor).flatMap(({ outlines }) => outlines).filter((outline) => outline.length === 4 && outline.every((corner) => Math.abs(corner[0] - x) < 1000)).length;
  };
  expect(countCorners("wall")).toBeGreaterThanOrEqual(2);
  expect(countCorners("table")).toBeGreaterThanOrEqual(2);
  act(() => editor.changeShown({ hidden: new Set(["table"]) }));
  expect(countCorners("table")).toBe(0);
});

it("видимість: майстер торкається місця, і звідти видно лише до стіни; темнозір відкриває темряву", async () => {
  const editor = await openAtNight(WALL);
  chooseMode("sight");
  expect(paint(editor)).toEqual([]);
  pressText("Вибрати точку, звідки дивитися");
  const pointer = vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
  act(() => void pointer.tap(editor.eye.toScreen([0, 0, 0]) ?? { x: 0, y: 0 }));
  expect(editor.state.lookout.at?.map((value) => Math.abs(value) < 50)).toEqual([true, true, true]);
  expect(editor.state).toMatchObject({ isLooking: false, tool: "select" });
  expect(findTone(paint(editor), -3048, 0)).toBe(VIEW_TONES.dark);
  fireEvent.change(screen.getByLabelText("Темнозір"), { target: { value: "60" } });
  const pictures = paint(editor);
  expect(findTone(pictures, -3048, 0)).toBe(VIEW_TONES.dimlySeen);
  expect(findTone(pictures, 3048, 0)).toBe(VIEW_TONES.dark);
});

it("на телефоні режим згортає нижню панель, а вибір точки лишає від пояснення саму кнопку", async () => {
  const editor = await openAtNight(WALL);
  act(() => editor.store.setState({ panel: "tree" }));
  chooseMode("light");
  expect(editor.state.panel).toBe("tree");
  const width = vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(374);
  const readStyle = vi.spyOn(window, "getComputedStyle").mockReturnValue({ gridTemplateColumns: "374px" } as CSSStyleDeclaration);
  chooseMode("sight");
  [width, readStyle].forEach((spy) => spy.mockRestore());
  expect(editor.state.panel).toBeNull();
  expect(screen.getByText("видно добре")).toBeTruthy();
  pressText("Вибрати точку, звідки дивитися");
  expect([screen.queryByText("видно добре"), screen.queryByLabelText("Темнозір")]).toEqual([null, null]);
  pressText("Не міняти точку");
  expect(screen.getByLabelText("Темнозір")).toBeTruthy();
});

it("замуроване світло — зауваження, натиск на яке вибирає його й веде камеру", async () => {
  const editor = await openAtNight({ ...WALL, size: [6000, 3000, 1200] }, { ...LAMP, at: [2000, 1500, 0], name: "Схованка" });
  chooseMode("light");
  const before = editor.document;
  vi.mocked(editor.session.navigator.lookAt).mockClear();
  pressText("Схованка: стоїть усередині стіни чи речі й нічого не освітлює");
  expect(editor.state.selection).toEqual(["lamp"]);
  expect(editor.session.navigator.lookAt).toHaveBeenCalledOnce();
  expect(editor.document).toBe(before);
});

it("навантаження: числа кадру проти меж і найважче вгорі", async () => {
  const editor = await openAtNight(LAMP, TABLE, { ...TABLE, id: "table-2" }, WALL);
  const weighNodes = vi.fn(() => new Map([["table", 5000], ["table-2", 5000], ["wall", 900]]));
  Object.assign(editor.session.stage, { renderer: { info: { render: { triangles: 700_000, calls: 100 } } }, lamps: { limit: 3 }, quality: "light" });
  Object.assign(editor.session.stage.world, { weighNodes });
  chooseMode("light");
  expect(weighNodes).not.toHaveBeenCalled();
  chooseMode("load");
  const rows = screen.getAllByRole("listitem").map(({ textContent }) => textContent?.replace(/\s/g, " "));
  expect(rows[0]).toBe("Трикутники в кадрі: 700 000 з 500 000");
  expect(screen.getAllByLabelText("Зауваження").length).toBe(1);
  expect(rows.findIndex((row) => row?.startsWith("Стіл × 2: 10 000"))).toBeLessThan(rows.findIndex((row) => row?.startsWith("Стіна × 1: 900")));
  fireEvent.click(screen.getByText(/^Стіл × 2/));
  expect(editor.state.selection).toEqual(["table", "table-2"]);
});

it("відсутні файли питаємо в сервера лише в цьому режимі, один раз на модель", async () => {
  const lost = (Object.keys(WORLD_PROPS) as PropModel[]).find((model) => !PROP_DRAWS[model]);
  const asset = { kind: "asset", assetId: 5, version: 1, size: [1000, 1000, 1000], scale: 1, yaw: 0, name: "Статуя" } as const;
  const editor = await openAtNight({ ...asset, id: "a", at: [0, 0, 0] }, { ...asset, id: "b", at: [3000, 0, 0] }, { ...TABLE, id: "lost", model: lost ?? "" });
  const plain = vi.mocked(fetch).getMockImplementation();
  const asked = vi.fn();
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (init?.method !== "HEAD") return plain?.(url, init) ?? new Response();
    asked(url);
    return new Response(null, { status: 404 });
  });
  chooseMode("solids");
  expect(asked).not.toHaveBeenCalled();
  chooseMode("missing");
  await waitFor(() => expect(screen.getByText("Статуя: файл моделі недоступний")).toBeTruthy());
  expect(asked).toHaveBeenCalledOnce();
  expect(screen.getByText(/модель не завантажилася/)).toBeTruthy();
  pressText("Статуя: файл моделі недоступний");
  expect(editor.state.selection).toEqual(["a", "b"]);
  fireEvent.click(screen.getByLabelText("Звичайний вигляд"));
  expect(editor.state.viewMode).toBeNull();
  expect(screen.queryByText("Статуя: файл моделі недоступний")).toBeNull();
});

it.each([[200, false], [404, true]])("картинку мапи питаємо через сайт, а не в сховища: відповідь %i", async (status, isLost) => {
  const editor = await openAtNight();
  const stored = "https://media.test/maps/1/full.webp", asked = vi.fn();
  Object.assign(editor.session.sync.snapshot, { underlayUrl: stored });
  act(() => void editor.commit("Мапа", { settings: { ...editor.document.settings, underlay: { size: [40_000, 20_000], center: [0, 0], y: 0, shownTo: "all" } } }));
  const plain = vi.mocked(fetch).getMockImplementation();
  vi.mocked(fetch).mockImplementation(async (url, init) => {
    if (`${url}`.startsWith(stored)) throw new TypeError("CORS");
    if (!`${url}`.startsWith("/_next/image?")) return plain?.(url, init) ?? new Response();
    asked(url);
    return new Response(null, { status: init?.method === "HEAD" ? 400 : status });
  });
  chooseMode("missing");
  await waitFor(() => expect(asked).toHaveBeenCalledWith(expect.stringContaining(encodeURIComponent(stored))));
  await waitFor(() => expect(screen.queryByText(/^Картинка мапи на землі недоступна/) !== null).toBe(isLost));
  await act(async () => new Promise((settle) => setTimeout(settle, 0)));
  expect(screen.queryByText(/^Картинка мапи на землі недоступна/) !== null).toBe(isLost);
});

it("«Усі поверхи»: здалеку будинок цілий, зблизька кімната відкрита, а з інструментом даху знов ціла", async () => {
  const editor = await bench.openEditor();
  const { cutaway, shared } = editor.session.stage;
  expect([cutaway.isWhole, shared.uDeep.value]).toEqual([true, expect.any(Number)]);
  act(() => editor.session.context.hud.setState({ isLookingIn: true }));
  expect(cutaway.isWhole).toBe(false);
  pickTool("Дах");
  expect(cutaway.isWhole).toBe(true);
  pickTool("Вибір");
  expect(cutaway.isWhole).toBe(false);
});
