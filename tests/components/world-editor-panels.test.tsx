// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { findActorBody } from "@/rules/world3d/actor-body";
import type { AssetNode, PropNode, SlabNode, TerrainNode, WallNode, WorldDocument, WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { MM_PER_FOOT, type Vec3Mm } from "@/rules/world3d/units";
import { prepareEditorBench, press } from "./world-editor-bench";

const { openEditor } = prepareEditorBench();
const buildWall = (id: string, z: number, patch: Partial<WallNode> = {}): WallNode => ({ id, kind: "wall", at: [0, 0, z], yaw: 0, size: [6000, 3000, 300], material: "timber", openings: [], ...patch });
const table: PropNode = { id: "table", kind: "prop", at: [3000, 0, 3000], yaw: 0, model: "table", scale: 1 };
const barrel: PropNode = { id: "barrel", kind: "prop", at: [-3000, 0, 3000], yaw: 45, model: "barrel", scale: 1, tint: 0x7a4a2a };
const slab: SlabNode = { id: "slab", kind: "slab", at: [0, 1500, 4000], yaw: 0, size: [4000, 300, 2000], material: "slate", holes: [] };

const toSpot = (editor: WorldEditor, point: Vec3Mm) => editor.eye.toScreen(point) ?? { x: 0, y: 0 };
const findPointer = (editor: WorldEditor) => vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
const tap = (editor: WorldEditor, point: Vec3Mm) => act(() => void findPointer(editor).tap(toSpot(editor, point)));
const pressKey = (editor: WorldEditor, code: string) => act(() => void findPointer(editor).press(code, new KeyboardEvent("keydown", { code })));
const type = (label: string, text: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value: text } });
  fireEvent.blur(field);
};
const readShown = (editor: WorldEditor) => vi.mocked(editor.session.showPreview).mock.lastCall?.[0] as WorldDocument;
const find = <Node extends WorldNode>(editor: WorldEditor, { id }: Node) => editor.findNode(id) as Node;

async function openWith(...put: WorldNode[]) {
  const editor = await openEditor();
  act(() => void editor.commit("Корчма", { put }));
  return editor;
}

beforeEach(() => vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} }));

describe("полиці предметів", () => {
  // Пошук за роллю обходить сотні карток полиці й на завантаженій машині триває десятки секунд.
  const listShelf = () => [...document.querySelectorAll<HTMLButtonElement>("li button")].map(({ title }) => title);
  const pressIcon = (label: string) => fireEvent.click(screen.getByLabelText(label));
  const pressText = (text: string) => fireEvent.click(screen.getByText(text));
  const openProps = async (userId = 7) => {
    const editor = await openEditor(undefined, userId);
    act(() => editor.chooseTool("prop"));
    return editor;
  };
  const choose = (title: string) => fireEvent.click(screen.getByTitle(title));

  it("нещодавні йдуть від останнього без повторів і переживають перезахід", async () => {
    await openProps();
    pressIcon("Нещодавні");
    expect(screen.getByText("Тут зʼявляться предмети, які ви ставили.")).toBeTruthy();
    pressIcon("Нещодавні");
    const [first, second, third] = listShelf();
    for (const title of [first, second, third, first]) choose(title);
    pressIcon("Нещодавні");
    expect(listShelf()).toEqual([first, third, second]);
    cleanup();
    await openProps();
    pressIcon("Нещодавні");
    expect(listShelf()).toEqual([first, third, second]);
  });

  it("памʼятає не більше дванадцяти нещодавніх", async () => {
    await openProps();
    const titles = listShelf().slice(0, 14);
    titles.forEach(choose);
    pressIcon("Нещодавні");
    expect(listShelf()).toEqual(titles.slice(2).reverse());
  });

  it("улюблене додають і прибирають, а чужої полиці інший майстер не бачить", async () => {
    await openProps();
    pressIcon("Улюблені");
    expect(screen.getByText("Виберіть предмет і натисніть «До улюблених».")).toBeTruthy();
    pressIcon("Улюблені");
    const [, title] = listShelf();
    choose(title);
    pressText(`До улюблених: ${title}`);
    pressIcon("Улюблені");
    expect(listShelf()).toEqual([title]);
    cleanup();
    await openProps(8);
    pressIcon("Улюблені");
    expect(listShelf()).toEqual([]);
    cleanup();
    await openProps();
    pressIcon("Улюблені");
    choose(title);
    pressText(`Прибрати з улюблених: ${title}`);
    expect(listShelf()).toEqual([]);
  });
});

describe("лінійка", () => {
  const openRuler = async () => {
    const editor = await openEditor();
    act(() => { editor.setOptions("measure", { mode: "ruler" }); editor.chooseTool("measure"); });
    return editor;
  };

  it("показує відстань між двома точками, а третій дотик починає новий замір", async () => {
    const editor = await openRuler();
    tap(editor, [-1524, 0, 0]);
    expect(editor.state.reading).toBeNull();
    tap(editor, [1524, 0, 0]);
    expect(screen.getByText("10 фт: по землі 10 фт, по висоті 0 фт")).toBeTruthy();
    tap(editor, [0, 0, 1524]);
    expect(editor.state.reading).toBeNull();
    tap(editor, [0, 0, 3048]);
    expect(editor.state.reading).toBe("5 фт: по землі 5 фт, по висоті 0 фт");
  });

  it("окремо рахує висоту й землю", async () => {
    const editor = await openRuler();
    act(() => void editor.commit("Плита", { put: [{ ...slab, at: [0, 1219, 0], size: [2000, 305, 2000] }] }));
    tap(editor, [1524 * 2, 0, 0]);
    tap(editor, [0, 1219, 0]);
    const [, away, flat, high] = /^(.+) фт: по землі (.+) фт, по висоті (.+) фт$/.exec(editor.state.reading ?? "") ?? [];
    expect([flat, high]).toEqual(["10", "4"]);
    expect(Number(away.replace(",", "."))).toBeCloseTo(Math.hypot(10, 4), 0);
  });
});

describe("спробувати як гравець", () => {
  it("ховає таємне, не дає правити й повертає все до редактора", async () => {
    const editor = await openWith(table, { ...barrel, isSecret: true });
    const isShown = ({ id }: WorldNode) => readShown(editor).nodes.some((node) => node.id === id);
    expect([isShown(table), isShown(barrel)]).toEqual([true, true]);
    press("Як гравець");
    expect([isShown(table), isShown(barrel)]).toEqual([true, false]);
    expect(screen.queryByRole("toolbar", { name: "Інструменти" })).toBeNull();
    const before = editor.document;
    act(() => { editor.commit("Рух", { put: [{ ...table, at: [0, 0, 0] }] }); editor.undo(); });
    pressKey(editor, "KeyI");
    expect([editor.document, editor.state.isSampling]).toEqual([before, false]);
    press("До редактора");
    expect([isShown(barrel), editor.state.tool]).toEqual([true, "select"]);
  });

  it("шлях сценою каже, чи дійде гравець", async () => {
    const editor = await openEditor();
    press("Як гравець");
    tap(editor, [-1524, 0, 0]);
    tap(editor, [1524, 0, 0]);
    expect(screen.getByRole("status").textContent).toMatch(/^Дійде: шлях 10/);
  });
});

describe("піпетка", () => {
  it("без вибраного бере стіну в інструмент «Стіна» разом із розмірами й оздобою", async () => {
    const editor = await openWith(buildWall("sample", 0, { material: "ashlar", trim: "stone", size: [6000, 4000, 500] }));
    act(() => editor.chooseTool("prop"));
    press("Взяти з наявного");
    tap(editor, [0, 2000, 250]);
    expect([editor.state.tool, editor.state.isSampling]).toEqual(["wall", false]);
    expect(editor.state.options.wall).toMatchObject({ height: 4000, thickness: 500, material: "ashlar", trim: "stone" });
  });

  it("предмет приходить з моделлю й кольором", async () => {
    const editor = await openWith(barrel);
    act(() => editor.chooseTool("light"));
    pressKey(editor, "KeyI");
    tap(editor, [-3000, 500, 3000]);
    expect([editor.state.tool, editor.state.options.prop]).toEqual(["prop", expect.objectContaining({ model: "barrel", tint: barrel.tint })]);
  });

  it("інструменту в руках чужа річ дає лише матеріал, а кімната лишається кімнатою", async () => {
    const editor = await openWith(slab, buildWall("sample", 0, { material: "brick" }));
    act(() => editor.chooseTool("stairs"));
    press("Взяти з наявного");
    tap(editor, [0, 1500, 4000]);
    expect([editor.state.tool, editor.state.options.stairs.material]).toEqual(["stairs", "slate"]);
    act(() => editor.chooseTool("room"));
    for (const point of [[0, 1500, 4000], [0, 2500, 150]] satisfies Vec3Mm[]) {
      press("Взяти з наявного");
      tap(editor, point);
    }
    expect([editor.state.tool, editor.state.options.room.floor, editor.state.options.wall.material]).toEqual(["room", "slate", "brick"]);
  });

  it("вибране стає схожим на зразок одним кроком, а місце, розмір і отвори лишаються", async () => {
    const openings: WallNode["openings"] = [{ id: "door", kind: "door", at: 0, width: 1200, height: 2100, sill: 0 }];
    const plain = [buildWall("one", -4000, { openings }), buildWall("two", -6000)];
    const editor = await openWith(...plain, buildWall("sample", 0, { material: "ashlar", trim: "stone", size: [6000, 2000, 300] }));
    act(() => { editor.chooseTool("select"); editor.select(["one", "two"]); });
    press("Як інше");
    tap(editor, [0, 1000, 150]);
    expect(plain.map((wall) => find(editor, wall))).toEqual(plain.map((wall) => ({ ...wall, material: "ashlar", trim: "stone" })));
    expect(editor.state.selection).toEqual(["one", "two"]);
    act(() => editor.undo());
    expect(plain.map((wall) => find(editor, wall))).toEqual(plain);
  });

  it("каже, коли передати нічого, і коли натиснули повз", async () => {
    const editor = await openWith(table, buildWall("sample", 0));
    act(() => { editor.chooseTool("select"); editor.select(["table"]); });
    press("Як інше");
    tap(editor, [0, 2000, 150]);
    expect([editor.state.notice?.text, find(editor, table)]).toEqual([expect.stringContaining("не має чого передати"), table]);
    press("Як інше");
    act(() => void findPointer(editor).tap({ x: 450, y: -4000 }));
    expect([editor.state.isSampling, editor.state.notice?.isError]).toEqual([true, true]);
  });

  it("Escape і «Скасувати» кладуть піпетку й лишають інструмент і останній крок", async () => {
    const editor = await openWith(table);
    act(() => editor.chooseTool("wall"));
    for (const drop of [() => pressKey(editor, "Escape"), () => act(() => editor.undo())]) {
      press("Взяти з наявного");
      expect(screen.getByRole("button", { name: "Не брати" })).toBeTruthy();
      drop();
      expect([editor.state.isSampling, editor.state.tool, find(editor, table)]).toEqual([false, "wall", table]);
    }
  });
});

describe("висота землі числом", () => {
  const listHeights = (editor: WorldEditor) => new Set(editor.document.nodes.filter((node): node is TerrainNode => node.kind === "terrain").flatMap(({ heights }) => heights));
  const stroke = (editor: WorldEditor) => act(() => {
    findPointer(editor).dragStart(toSpot(editor, [0, 0, 0]));
    findPointer(editor).dragEnd(toSpot(editor, [0, 0, 0]));
  });

  it("мазок одразу ставить землю рівно на введену висоту", async () => {
    const editor = await openEditor();
    act(() => { editor.chooseTool("terrain"); editor.setOptions("terrain", { mode: "flatten", strength: 0.05, hardness: 1 }); });
    fireEvent.click(screen.getByRole("switch", { name: "Задати висоту числом" }));
    type("Висота землі", "-10");
    stroke(editor);
    expect(Math.min(...listHeights(editor))).toBe(Math.round(-10 * MM_PER_FOOT));
    act(() => editor.undo());
    expect([...listHeights(editor)]).toEqual([0]);
  });

  it("висоту беруть і з місця: з настилу, а не з землі під ним", async () => {
    const editor = await openWith(slab);
    act(() => editor.chooseTool("terrain"));
    press("Взяти висоту з місця");
    tap(editor, [0, 1500, 4000]);
    const { mode, level } = editor.state.options.terrain;
    expect([editor.state.tool, mode]).toEqual(["terrain", "flatten"]);
    expect(Math.abs((level ?? 0) - slab.at[1])).toBeLessThan(5);
  });
});

describe("спільні розміри кількох стін", () => {
  const door: WallNode["openings"][number] = { id: "door", kind: "door", at: 0, width: 1200, height: 2100, sill: 0 };
  const walls = [buildWall("one", -4000, { openings: [door] }), buildWall("two", -6000, { size: [3000, 4000, 300], trim: "stone" })];
  const openWalls = async () => {
    const editor = await openWith(...walls);
    act(() => { editor.chooseTool("select"); editor.select(["one", "two"]); });
    return editor;
  };
  const listSizes = (editor: WorldEditor) => walls.map((wall) => find(editor, wall).size);

  it("різне показує як «Різні», однакове — числом, а нове ставить усім одним кроком без довжини", async () => {
    const editor = await openWalls();
    const [height, thickness] = [screen.getByLabelText("Висота"), screen.getByLabelText("Товщина")] as HTMLInputElement[];
    expect([height.value, height.placeholder, thickness.value]).toEqual(["", "Різні", "0,98"]);
    expect(screen.queryByLabelText("Довжина")).toBeNull();
    expect(height.closest("details")).toBeNull();
    type("Висота", "15");
    expect(listSizes(editor)).toEqual([[6000, 4572, 300], [3000, 4572, 300]]);
    act(() => editor.undo());
    expect(listSizes(editor)).toEqual(walls.map(({ size }) => size));
  });

  it("нижча стіна притискає двері до свого верху, а «Скасувати» повертає і стіни, і двері", async () => {
    const editor = await openWalls();
    const readDoor = () => find(editor, walls[0]).openings[0].height;
    type("Висота", "5");
    expect([listSizes(editor), readDoor()]).toEqual([[[6000, 1524, 300], [3000, 1524, 300]], 1524]);
    act(() => editor.undo());
    expect([listSizes(editor), readDoor()]).toEqual([walls.map(({ size }) => size), 2100]);
  });

  it("двері: стулки, петлі й бік вибирають у панелі, а «Скасувати» повертає по одному", async () => {
    const editor = await openWith(walls[0]);
    act(() => { editor.chooseTool("select"); editor.select(["one"], "door"); });
    const pick = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    const readDoor = () => find(editor, walls[0]).openings[0];
    pick("Петлі", "right");
    pick("Відчиняються", "in");
    expect(readDoor()).toEqual({ ...door, hinge: "right", swing: "in" });
    pick("Стулки", "2");
    expect(readDoor()).toEqual({ ...door, swing: "in", leaves: 2 });
    expect(screen.queryByLabelText("Петлі")).toBeNull();
    act(() => editor.undo());
    expect(readDoor()).toEqual({ ...door, hinge: "right", swing: "in" });
    pick("Петлі", "auto");
    pick("Відчиняються", "auto");
    expect(readDoor()).toEqual(door);
  });

  it("«ліворуч» — те, що ліворуч бачить майстер, а поворот камери на інший бік міняє слова, не двері", async () => {
    vi.useFakeTimers({ toFake: ["setInterval", "clearInterval"] });
    const editor = await openWith({ ...walls[0], openings: [{ ...door, hinge: "left" }] });
    act(() => { editor.chooseTool("select"); editor.select(["one"], "door"); });
    const readHinge = () => screen.getByLabelText<HTMLSelectElement>("Петлі").selectedOptions[0].textContent;
    expect(readHinge()).toBe("Ліворуч від вас");
    const { camera } = editor.session.stage.rig;
    camera.position.z *= -1;
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    act(() => void vi.advanceTimersByTime(300));
    expect(readHinge()).toBe("Праворуч від вас");
    expect(find(editor, walls[0]).openings[0].hinge).toBe("left");
    vi.useRealTimers();
  });

  it("попереджає, у що впреться відчинена стулка, і мовчить, коли місця досить", async () => {
    const editor = await openWith(walls[0], { ...barrel, at: [-door.width, 0, walls[0].at[2] + 500] });
    act(() => { editor.chooseTool("select"); editor.select(["one"], "door"); });
    const pick = (label: string, value: string) => fireEvent.change(screen.getByLabelText(label), { target: { value } });
    expect(screen.queryByText(/стулка впреться/)).toBeNull();
    pick("Петлі", "left"); pick("Відчиняються", "out");
    expect(screen.getByText("Відчинена стулка впреться: Бочка.")).toBeTruthy();
    pick("Відчиняються", "in");
    expect(screen.queryByText(/стулка впреться/)).toBeNull();
  });

  it("оздобу міняє всім, а «Різні» зникає", async () => {
    const editor = await openWalls();
    const trim = screen.getByLabelText<HTMLSelectElement>("Оздоба");
    expect(trim.selectedOptions[0].textContent).toBe("Різні");
    fireEvent.change(trim, { target: { value: "none" } });
    expect(walls.map((wall) => "trim" in find(editor, wall))).toEqual([false, false]);
    expect(within(trim).queryByText("Різні")).toBeNull();
  });
});

describe("світло в руках", () => {
  it("нове джерело приходить зі своїм кольором і силою, а сяйву лишається вибране", async () => {
    const editor = await openEditor();
    act(() => editor.chooseTool("light"));
    const pickSource = (style: string) => fireEvent.change(screen.getByLabelText("Джерело"), { target: { value: style } });
    pickSource("bare");
    fireEvent.click(screen.getByRole("radio", { name: "Отруйне" }));
    type("Яскравість", "200");
    pickSource("torch");
    expect(editor.state.options.light).toEqual({ style: "torch", color: 0xffa24d, power: 70, reach: 9144 });
    fireEvent.click(screen.getByRole("radio", { name: "Криваве" }));
    pickSource("bare");
    expect(editor.state.options.light).toEqual({ style: "bare", color: 0xff5a4a, power: 70, reach: 9144 });
  });
});

it("власній моделі дозволяють прохід, і «Скасувати» його забирає", async () => {
  const model: AssetNode = { id: "own", kind: "asset", assetId: 7, version: 1, at: [0, 0, 0], yaw: 0, size: [2000, 2000, 1000], scale: 3 };
  const editor = await openWith(model);
  act(() => { editor.chooseTool("select"); editor.select(["own"]); });
  const toggle = screen.getByRole("switch", { name: "Крізь модель можна пройти" });
  const read = () => [toggle.getAttribute("aria-checked"), find(editor, model).isPassable, buildWorldSpace(editor.document.nodes).isBodyClear([2500, 0, 0], findActorBody("MEDIUM"))];
  expect(read()).toEqual(["false", undefined, false]);
  expect(screen.getByText(/^Зараз модель — суцільна коробка/)).toBeTruthy();
  fireEvent.click(toggle);
  expect(read()).toEqual(["true", true, true]);
  expect([screen.queryByText(/суцільна коробка/), !!screen.getByText(/^Перепони немає/)]).toEqual([null, true]);
  act(() => void editor.undo());
  expect(read()).toEqual(["false", undefined, false]);
  fireEvent.click(toggle);
  fireEvent.click(toggle);
  expect("isPassable" in find(editor, model)).toBe(false);
});
