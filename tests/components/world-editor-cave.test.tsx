// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { findGroundHeight, sculptTerrain } from "@/rules/world3d/edit/terrain-brush";
import type { TerrainNode } from "@/rules/world3d/nodes";
import { buildWorldSpace, SWIM_DEPTH_MM } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import type { Vec3Mm } from "@/rules/world3d/units";
import { countKind, prepareEditorBench, press } from "./world-editor-bench";

const plain = buildWorldFromTemplate("empty");
const bench = prepareEditorBench({ ...plain, settings: { ...plain.settings, isUnderground: true } });
const { openEditor } = bench;

beforeEach(() => vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} }));

const listLand = (editor: WorldEditor) => editor.document.nodes.filter((node): node is TerrainNode => node.kind === "terrain");
const readFloor = (editor: WorldEditor, x: number, z: number) => findGroundHeight(listLand(editor), x, z) ?? NaN;
const toSpot = (editor: WorldEditor, point: Vec3Mm) => editor.eye.toScreen(point) ?? { x: 0, y: 0 };
/// Редактор віддає сцені свій обробник миші, пальця й клавіш; далі тест діє як полотно.
const findPointer = (editor: WorldEditor) => vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
const tap = (editor: WorldEditor, point: Vec3Mm) => act(() => void findPointer(editor).tap(toSpot(editor, point)));
const drag = (editor: WorldEditor, from: Vec3Mm, to: Vec3Mm) => act(() => {
  findPointer(editor).dragStart(toSpot(editor, from));
  findPointer(editor).dragMove(toSpot(editor, to));
  findPointer(editor).dragEnd(toSpot(editor, to));
});
const type = (editor: WorldEditor, code: string) => act(() => void findPointer(editor).press(code, new KeyboardEvent("keydown", { code })));
const pick = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
const listVaults = (editor: WorldEditor) => editor.document.nodes.filter((node) => node.kind === "roof");

async function openCave() {
  const editor = await openEditor();
  press("Печера");
  return editor;
}

/// Майже згори: навскісний промінь упирається в гребінь скелі перед залою, а не в підлогу.
const lookDown = ({ session }: WorldEditor) => {
  const { camera } = session.stage.rig;
  camera.position.set(0, 40, 8);
  camera.lookAt(0, 0, 0);
  camera.updateMatrixWorld();
};

describe("інструмент «Печера»", () => {
  it("нова зала вже підсвічена обраним, одне скасування прибирає й світло, а прибране повтор не вертає", async () => {
    const editor = await openCave();
    const before = structuredClone(editor.document);
    const listGlow = () => editor.document.nodes.filter(({ group }) => group?.startsWith("Світло печери"));
    tap(editor, [0, 0, 0]);
    expect(new Set(listGlow().map((node) => (node.kind === "prop" ? node.model : node.kind)))).toEqual(new Set(["crystalCluster", "mushrooms", "light"]));
    act(() => void editor.commit("Прибрати", { remove: listGlow().map(({ id }) => id) }));
    tap(editor, [0, 0, 0]);
    expect(listGlow()).toEqual([]);
    press(/^Скасувати/);
    press(/^Скасувати/);
    expect(editor.document).toEqual(before);
    pick("Гриби");
    tap(editor, [0, 0, 0]);
    expect(listGlow().some((node) => node.kind === "prop" && node.model === "mushrooms")).toBe(true);
    press(/^Скасувати/);
    pick("Без світла");
    tap(editor, [0, 0, 0]);
    expect(countKind(editor, "roof")).toBe(1);
    expect(listGlow()).toEqual([]);
  });

  it("одне скасування прибирає хід разом із його кристалами", async () => {
    const editor = await openCave();
    drag(editor, [-14_000, 0, -10_000], [2000, 0, 10_000]);
    const hall = structuredClone(editor.document);
    pick("Хід");
    drag(editor, [-2000, 0, 0], [20_000, 0, 0]);
    expect(countKind(editor, "roof")).toBe(2);
    const known = new Set(hall.nodes.map(({ id }) => id));
    expect(editor.document.nodes.flatMap((node) => (node.kind === "light" && !known.has(node.id) ? [node.power] : []))).toEqual([40, 40]);
    press(/^Скасувати/);
    expect(editor.document).toEqual(hall);
  });

  it("дотик прорізає залу зі склепінням, а одне скасування повертає рівне поле", async () => {
    const editor = await openCave();
    const before = structuredClone(editor.document);
    tap(editor, [0, 0, 0]);
    expect(Math.abs(readFloor(editor, 0, 0))).toBeLessThan(100);
    expect(readFloor(editor, 20_000, 20_000)).toBeGreaterThan(6000);
    expect(countKind(editor, "roof")).toBe(1);
    press(/^Скасувати/);
    expect(editor.document).toEqual(before);
    expect(editor.state.undo).toBeNull();
  });

  it("протяг задає залу від краю до краю", async () => {
    const editor = await openCave();
    drag(editor, [-8000, 0, -3000], [8000, 0, 3000]);
    const [{ at, size }] = listVaults(editor);
    expect(Math.hypot(at[0], at[2])).toBeLessThan(400);
    expect(size[0]).toBeGreaterThan(size[2] * 1.5);
    expect(Math.abs(readFloor(editor, 4000, 0))).toBeLessThan(100);
    expect(readFloor(editor, 7000, 0)).toBeLessThan(700);
  });

  it("хід іде протягом, точками до «Готово» та клавішами; Backspace прибирає точку, Escape — увесь хід", async () => {
    const editor = await openCave();
    pick("Хід");
    drag(editor, [-8000, 0, 0], [0, 0, 0]);
    expect(countKind(editor, "roof")).toBe(1);
    tap(editor, [0, 0, 0]);
    tap(editor, [8000, 0, 0]);
    press("Готово");
    expect(Math.abs(readFloor(editor, 8000, 0))).toBeLessThan(100);
    const roofs = countKind(editor, "roof");
    tap(editor, [0, 0, 0]);
    tap(editor, [0, 0, 8000]);
    tap(editor, [8000, 0, 8000]);
    type(editor, "Backspace");
    type(editor, "Enter");
    expect(Math.abs(readFloor(editor, 0, 7000))).toBeLessThan(100);
    expect(readFloor(editor, 8000, 8000)).toBeGreaterThan(6000);
    expect(countKind(editor, "roof")).toBe(roofs + 1);
    const done = editor.document;
    tap(editor, [0, 0, 0]);
    tap(editor, [0, 0, -8000]);
    type(editor, "Escape");
    type(editor, "Enter");
    expect(editor.document).toBe(done);
  });

  it("усе те саме робиться кнопками, без полотна", async () => {
    const editor = await openCave();
    press("Поставити в центрі екрана");
    pick("Хід");
    press("Додати ділянку");
    press("Готово");
    expect(countKind(editor, "roof")).toBe(2);
  });

  it("повтор і замала зала нічого не міняють, а майстер бачить чому", async () => {
    const editor = await openCave();
    press("Поставити в центрі екрана");
    const done = editor.document;
    press("Поставити в центрі екрана");
    expect(screen.getByText(/Тут уже прорізано/)).toBeTruthy();
    drag(editor, [10_000, 0, 0], [10_600, 0, 600]);
    expect(screen.getByText(/Замало для зали/)).toBeTruthy();
    expect(editor.document).toBe(done);
  });

  it("хід, якого не вийшло прорізати, лишається намальованим: досить змінити глибину", async () => {
    const editor = await openCave();
    drag(editor, [-14_000, 0, -10_000], [2000, 0, 10_000]);
    pick("Хід");
    act(() => editor.setOptions("cave", { floor: -9000 }));
    drag(editor, [-6000, 0, -6000], [10_000, -9000, -6000]);
    expect(screen.getByText(/закрутим/)).toBeTruthy();
    expect(countKind(editor, "roof")).toBe(1);
    act(() => editor.setOptions("cave", { floor: -1000 }));
    press("Готово");
    expect(countKind(editor, "roof")).toBe(2);
  });

  it("після відмови новий протяг починає інший хід", async () => {
    const editor = await openCave();
    drag(editor, [-14_000, 0, -10_000], [2000, 0, 10_000]);
    pick("Хід");
    act(() => editor.setOptions("cave", { floor: -9000 }));
    drag(editor, [-6000, 0, -6000], [10_000, -9000, -6000]);
    act(() => editor.setOptions("cave", { floor: 0 }));
    drag(editor, [-6000, 0, 6000], [14_000, 0, 6000]);
    expect(countKind(editor, "roof")).toBe(2);
    expect(readFloor(editor, 13_000, 6000)).toBeLessThan(300);
    expect(readFloor(editor, 9000, -6000)).toBeGreaterThan(6000);
  });

  it("протяг після дотиків продовжує той самий хід, навіть коли той починався з відмови", async () => {
    const editor = await openCave();
    drag(editor, [-14_000, 0, -10_000], [2000, 0, 10_000]);
    pick("Хід");
    act(() => editor.setOptions("cave", { floor: -9000 }));
    drag(editor, [-6000, 0, 6000], [10_000, -9000, 6000]);
    expect(screen.getByText(/закрутим/)).toBeTruthy();
    act(() => editor.setOptions("cave", { floor: 0 }));
    tap(editor, [14_000, 0, 12_000]);
    drag(editor, [16_000, 0, 12_000], [20_000, 0, 12_000]);
    press("Готово");
    for (const [x, z] of [[8000, 6000], [14_000, 12_000], [19_000, 12_000]]) expect(readFloor(editor, x, z)).toBeLessThan(300);
  });

  it("пензель розсипає сталагміти по залі, а в домі посеред неї — ні", async () => {
    vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
    const editor = await openCave();
    lookDown(editor);
    tap(editor, [0, 0, 0]);
    press("Рослини");
    act(() => editor.setOptions("plants", { mode: "plant", models: ["stalagmite"], radius: 3000, density: 20 }));
    tap(editor, [0, 0, 0]);
    const listGrown = () => editor.document.nodes.filter((node) => node.kind === "prop" && node.model === "stalagmite");
    const grown = listGrown();
    expect(grown.length).toBeGreaterThan(2);
    for (const { at } of grown) expect(Math.abs(at[1])).toBeLessThan(300);
    press(/^Скасувати/);
    act(() => void editor.commit("Дім", { put: editor.document.nodes.map((node) => (node.kind === "zone" && node.use === "interior" ? { ...node, group: "Дім" } : node)) }));
    expect(editor.state.undo).toBe("Дім");
    tap(editor, [0, 0, 0]);
    expect(listGrown()).toEqual([]);
  });

  it("сходи й драбина стають у залі, хоч поверху над нею немає", async () => {
    const editor = await openCave();
    lookDown(editor);
    tap(editor, [0, 0, 0]);
    press("Сходи");
    tap(editor, [0, 0, 0]);
    act(() => editor.setOptions("stairs", { kind: "ladder" }));
    tap(editor, [3000, 0, 3000]);
    expect([countKind(editor, "stairs"), countKind(editor, "ladder")]).toEqual([1, 1]);
  });

  it.each([false, true])("сходи під поверненим перекриттям стають уздовж нього, Alt: %s", async (isAlt) => {
    const editor = await openCave();
    lookDown(editor);
    tap(editor, [0, 0, 0]);
    const buildDeck = (id: string, y: number) => ({ id, kind: "slab" as const, at: [0, y, 0] as const, yaw: 30, size: [14_000, 100, 14_000] as const, material: "planks" as const, holes: [] });
    act(() => void editor.commit("Поміст", { put: [buildDeck("floor", 100), buildDeck("deck", 3100)] }));
    press("Сходи");
    act(() => editor.tool.tap?.(toSpot(editor, [0, 0, 0]), { isAlt, isShift: false }));
    expect(editor.document.nodes.find((node) => node.kind === "stairs")?.yaw).toBe(30);
  });

  it("стіна впоперек ходу сягає підлоги, хоч дотик влучив у скелю; на настилі вона стоїть на настилі", async () => {
    const editor = await openCave();
    lookDown(editor);
    pick("Хід");
    drag(editor, [0, 0, -6000], [0, 0, 6000]);
    const place = (from: Vec3Mm, to: Vec3Mm) => {
      const before = new Set(editor.document.nodes.map(({ id }) => id));
      press("Стіна");
      drag(editor, from, to);
      return editor.document.nodes.find(({ id, kind }) => kind === "wall" && !before.has(id))?.at[1];
    };
    const crest = readFloor(editor, -3000, 0);
    expect(crest).toBeGreaterThan(500);
    expect(Math.abs(place([-3000, crest, 0], [3000, crest, 0]) ?? NaN)).toBeLessThan(100);
    act(() => void editor.commit("Настил", { put: [{ id: "deck", kind: "slab", at: [0, 1000, 4000], yaw: 0, size: [3000, 200, 2000], material: "planks", holes: [] }] }));
    expect(place([-1000, 1000, 4000], [1000, 1000, 4000])).toBe(1000);
  });

  it("просто неба печера лягає під землю окремим шаром, а саму землю не чіпає", async () => {
    const editor = await openCave();
    act(() => void editor.commit("Небо", { settings: { ...editor.document.settings, isUnderground: false } }));
    expect(screen.getByText(/Печера під горою/)).toBeTruthy();
    const land = editor.document.nodes.filter(({ kind }) => kind === "terrain");
    tap(editor, [0, 0, 0]);
    expect(editor.document.nodes.filter(({ kind }) => kind === "terrain")).toEqual(land);
    expect(editor.document.nodes.some(({ kind }) => kind === "hollow")).toBe(true);
    expect(editor.state.notice?.text).toMatch(/замало землі/);
  });
});

describe("вигляд під землею", () => {
  const readLight = ({ session: { stage } }: WorldEditor) => ({ deep: stage.shared.uDeep.value, air: stage.scene.environmentIntensity });
  const GAME = { deep: 0.055, air: 0.3 };
  const listShown = (editor: WorldEditor, kind: string) => vi.mocked(editor.session.showPreview).mock.lastCall?.[0]?.nodes.filter((node) => node.kind === kind).length;
  const look = (editor: WorldEditor, cameraMode: "free" | "top" | "eyes") => act(() => editor.session.context.hud.setState({ cameraMode }));

  it("робоче світло є лише під час правки: не в перегляді гравця, не з очей героя й не після закриття", async () => {
    const editor = await openEditor();
    const work = readLight(editor);
    expect(work.deep).toBe(1);
    expect(work.air).toBeGreaterThan(GAME.air * 3);
    look(editor, "eyes");
    expect(readLight(editor)).toEqual(GAME);
    look(editor, "free");
    expect(readLight(editor)).toEqual(work);
    act(() => editor.rehearse(true));
    expect(readLight(editor)).toEqual(GAME);
    act(() => editor.rehearse(false));
    act(() => editor.dispose());
    expect(readLight(editor)).toEqual(GAME);
  });

  it("слабшає, коли розставляють лампи, іде за новою погодою й нічого не міняє у світі", async () => {
    const editor = await openEditor();
    const [before, bright] = [editor.document, readLight(editor).air];
    act(() => editor.chooseTool("light"));
    expect(readLight(editor).air).toBeLessThan(bright);
    expect(readLight(editor).air).toBeGreaterThan(GAME.air);
    editor.session.stage.scene.environmentIntensity = 0.6;
    act(() => editor.chooseTool("select"));
    expect(readLight(editor).air).toBeCloseTo(bright * 2);
    act(() => editor.dispose());
    expect(readLight(editor).air).toBe(0.6);
    expect(editor.document).toBe(before);
    expect(bench.server.settings).toEqual(before.settings);
  });

  it("склепіння не закриває прорізаного, але гравець і герой мають стелю, і в чернетці вона є", async () => {
    const editor = await openCave();
    tap(editor, [0, 0, 0]);
    expect(countKind(editor, "roof")).toBe(1);
    expect(listShown(editor, "roof")).toBe(0);
    expect(listShown(editor, "terrain")).toBe(countKind(editor, "terrain"));
    look(editor, "eyes");
    expect(listShown(editor, "roof")).toBe(1);
    look(editor, "free");
    expect(listShown(editor, "roof")).toBe(0);
    act(() => editor.rehearse(true));
    expect(listShown(editor, "roof")).toBe(1);
  });

  it.each(["still", "marsh", "lava", "river"] as const)("вода «%s» у залі: посередині пливуть, а роги закриває берег, навіть нижчий", async (style) => {
    const editor = await openCave();
    drag(editor, [-10_000, 0, -8000], [10_000, 0, 8000]);
    act(() => void editor.commit("Яма", { put: sculptTerrain(listLand(editor), "lower", { center: [5500, 0, 4000], radius: 2500, hardness: 0.5, strength: 900 }) }));
    expect(readFloor(editor, 5000, 4000)).toBeLessThan(-700);
    press("Рідина");
    act(() => editor.setOptions("water", { style }));
    drag(editor, [-6000, 0, -4500], [6000, 0, 4500]);
    const [water] = editor.document.nodes.filter((node) => node.kind === "water");
    const { at: [x, top, z], size: [width, , depth] } = water;
    expect(buildWorldSpace(editor.document.nodes).findSurfaceNear([x, top, z], 3000)).toMatchObject({ y: top - SWIM_DEPTH_MM, isDeep: true });
    const corners = [-1, 1].flatMap((side) => [-0.98, -0.9, -0.8].flatMap((share) => [readFloor(editor, x + (width / 2) * share * side, z + (depth / 2) * share), readFloor(editor, x + (width / 2) * share * side, z - (depth / 2) * share)]));
    expect(Math.min(...corners)).toBeGreaterThan(top);
  });

  it("дах будівлі в печері лишається на видноті", async () => {
    const editor = await openCave();
    tap(editor, [0, 0, 0]);
    const [ceiling] = listVaults(editor);
    act(() => void editor.commit("Каплиця", { put: [{ ...ceiling, id: "chapel", group: "chapel" }] }));
    expect(listShown(editor, "roof")).toBe(1);
  });

  it("згори скелю видно цілою, навскіс ближчий бік зрізано", async () => {
    const editor = await openEditor();
    const { cutaway } = editor.session.stage;
    expect(cutaway.isWhole).toBe(false);
    look(editor, "top");
    expect(cutaway.isWhole).toBe(true);
    act(() => editor.rehearse(true));
    expect(cutaway.isWhole).toBe(false);
  });
});
