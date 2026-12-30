// @vitest-environment jsdom
import { act, cleanup, fireEvent, screen, within } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import { copySelected, pasteCopied, removeSelected } from "@/components/games/world3d/editor/editor-actions";
import type { EditorInk } from "@/components/games/world3d/editor/editor-ink";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { findNodeBox } from "@/rules/world3d/edit/node-box";
import { WORLD_LIMITS, type PropNode, type StairsNode, type WallNode, type WorldNode, type ZoneNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { MM_PER_FOOT, type Vec3Mm } from "@/rules/world3d/units";
import { DraftServer, prepareEditorBench, press } from "./world-editor-bench";

const preview = vi.hoisted(() => ({ start: vi.fn(), setVolume: vi.fn(), stop: vi.fn() }));
vi.mock("@/lib/components/game/scene-sounds", async (load) => ({ ...(await load<object>()), startAmbientLayer: preview.start }));

const OWN_KEY = "own:11111111-2222-3333-4444-555555555555";
vi.mock("@/lib/actions/game-user-sounds", () => ({
  listOwnSoundsAction: async () => ({ ok: true, value: [{ key: "own:11111111-2222-3333-4444-555555555555", name: "Дзвони" }] }),
  uploadOwnSoundAction: vi.fn(),
  deleteOwnSoundAction: vi.fn(),
}));

const bench = prepareEditorBench();
const { openEditor } = bench;
const IDS: Record<string, string> = { Дзеркало: "mirror", Вівтар: "altar", Скриня: "chest", "Другий бік": "back", Вихід: "exit", Плита: "plate", Лампа: "lamp" };
const buildZone = (name: string, x: number, patch: Partial<ZoneNode> = {}): ZoneNode => ({ id: IDS[name], kind: "zone", at: [x, -300, 0], yaw: 0, size: [2000, 3000, 2000], use: "portal", name, ...patch });
const buildLamp = (name: string, x: number): WorldNode => ({ id: IDS[name], kind: "light", at: [x, 1500, 4000], yaw: 0, style: "torch", color: 0xffb765, power: 60, reach: 9000, name });
const lever: PropNode = { id: "lever", kind: "prop", at: [3000, 0, 4000], yaw: 0, model: "barrel", scale: 1 };
const wall: WallNode = {
  id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [8000, 3000, 300], material: "timber",
  openings: [{ id: "door", kind: "door", at: -2000, width: 1200, height: 2200, sill: 0 }, { id: "window", kind: "window", at: 1500, width: 1200, height: 1200, sill: 900 }],
};
const stairs: StairsNode = { id: "stairs", kind: "stairs", at: [0, 0, 0], yaw: 0, size: [1200, 3000, 3750], material: "timber", turn: "none", isSolid: true };

const findPointer = (editor: WorldEditor) => vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
const tap = (editor: WorldEditor, point: Vec3Mm) => act(() => void findPointer(editor).tap(editor.eye.toScreen(point) ?? { x: 0, y: 0 }));
const pressKey = (editor: WorldEditor, code: string) => act(() => void findPointer(editor).press(code, new KeyboardEvent("keydown", { code })));
const pick = (label: string, option: string) => {
  const field = screen.getByRole<HTMLSelectElement>("combobox", { name: label });
  fireEvent.change(field, { target: { value: within(field).getByRole<HTMLOptionElement>("option", { name: option }).value } });
};
const readOptions = (label: string) => within(screen.getByRole("combobox", { name: label })).getAllByRole("option").map(({ textContent }) => textContent);
const toggle = (name: string) => fireEvent.click(screen.getByRole("switch", { name }));
const type = (label: string, text: string) => {
  const field = screen.getByLabelText(label);
  fireEvent.change(field, { target: { value: text } });
  fireEvent.blur(field);
};
const choose = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
const find = <Node extends WorldNode>(editor: WorldEditor, { id }: Node) => editor.findNode(id) as Node;
const listZones = (editor: WorldEditor) => editor.document.nodes.filter((node) => node.kind === "zone");

async function openWith(selected: WorldNode, ...others: WorldNode[]) {
  const editor = await openEditor();
  act(() => { editor.commit("Корчма", { put: [selected, ...others] }); editor.select([selected.id]); });
  return editor;
}

beforeEach(() => vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} }));

describe("портал і спуск одним жестом", () => {
  const openZones = async (use: string) => {
    const editor = await openEditor();
    act(() => editor.chooseTool("zone"));
    pick("Зона", use);
    return editor;
  };
  const drawFrom = (editor: WorldEditor) => { tap(editor, [-6000, 0, 0]); tap(editor, [-4000, 0, 2000]); };
  const drawTo = (editor: WorldEditor) => { tap(editor, [4000, 0, 0]); tap(editor, [6000, 0, 2000]); };

  it("портал: перший прямокутник — звідки, другий — куди, і скасовуються обидва разом", async () => {
    const editor = await openZones("Портал");
    type("Назва", "Дзеркало");
    const known = listZones(editor).length;
    drawFrom(editor);
    expect(listZones(editor)).toHaveLength(known);
    expect(screen.getByText(/Тепер обведіть, куди веде/)).toBeTruthy();
    drawTo(editor);
    const [from, to] = editor.findNodes(editor.state.placed) as ZoneNode[];
    const [start, end] = from.target ? [from, to] : [to, from];
    expect(start).toMatchObject({ use: "portal", name: "Дзеркало", target: { zone: end.id } });
    expect(end).toMatchObject({ use: "portal", name: "Дзеркало: другий бік" });
    expect(end.target).toBeUndefined();
    expect(start.at[0]).toBeLessThan(0);
    expect(end.at[0]).toBeGreaterThan(0);
    expect([...editor.state.selection].sort()).toEqual([start.id, end.id].sort());
    act(() => editor.undo());
    expect(listZones(editor)).toHaveLength(known);
  });

  it("спуск веде до місця прибуття, звідки не повертаються", async () => {
    const editor = await openZones("Спуск");
    drawFrom(editor);
    drawTo(editor);
    const placed = editor.findNodes(editor.state.placed) as ZoneNode[];
    expect(placed.map(({ use }) => use).sort()).toEqual(["descent", "note"]);
    expect(placed.find(({ use }) => use === "descent")?.target).toEqual({ zone: placed.find(({ use }) => use === "note")?.id });
  });

  it("Escape спершу прибирає початий кут, потім «звідки»", async () => {
    const editor = await openZones("Портал");
    const known = listZones(editor).length;
    drawFrom(editor);
    tap(editor, [4000, 0, 0]);
    pressKey(editor, "Escape");
    expect(screen.getByText(/Тепер обведіть, куди веде/)).toBeTruthy();
    pressKey(editor, "Escape");
    expect(screen.getByText(/Спершу обведіть, звідки/)).toBeTruthy();
    expect(editor.state.tool).toBe("zone");
    expect(listZones(editor)).toHaveLength(known);
  });

  it("інше призначення посеред жесту забуває «звідки»", async () => {
    const editor = await openZones("Портал");
    drawFrom(editor);
    pick("Зона", "Спуск");
    drawTo(editor);
    expect(editor.state.placed).toHaveLength(0);
    expect(screen.getByText(/Тепер обведіть, куди веде/)).toBeTruthy();
  });

  it("звичайна зона лишається одним прямокутником, а вихід одразу знає свою сцену", async () => {
    const editor = await openZones("Вихід у сцену");
    expect(readOptions("У яку сцену")).toEqual(["Не вказано", "Ліс", "Мапа міста"]);
    pick("У яку сцену", "Мапа міста");
    drawFrom(editor);
    expect(editor.findNodes(editor.state.placed)).toMatchObject([{ use: "exit", target: { scene: 3 } }]);
  });

  it("щойно намальована зона одразу вибрана: видно її межі, поля й маркери, а наступну починають з «Зон»", async () => {
    const editor = await openZones("Вихід у сцену");
    drawFrom(editor);
    const [exit] = editor.findNodes(editor.state.placed);
    expect(editor.state).toMatchObject({ tool: "select", selection: [exit.id] });
    expect(screen.getByRole("combobox", { name: "У яку сцену" })).toBeTruthy();
    const ink = { box: vi.fn(), label: vi.fn(), line: vi.fn(), handle: vi.fn(), frame: vi.fn(), dot: vi.fn() };
    act(() => editor.tool.draw?.(ink as unknown as EditorInk));
    expect(ink.box.mock.calls.map(([box]) => box)).toContainEqual(findNodeBox(exit));
    act(() => editor.undo());
    expect(editor.state.selection).toHaveLength(0);
  });
});

describe("куди веде зона", () => {
  it("ціль вибирають зі списку або вказують на місці", async () => {
    const mirror = buildZone("Дзеркало", -5000);
    const editor = await openWith(mirror, buildZone("Вівтар", 5000), buildZone("Скриня", 0, { use: "note" }));
    pick("Куди веде", "Вівтар");
    expect(find(editor, mirror).target).toEqual({ zone: "altar" });
    press("Вказати зону на місці");
    tap(editor, [0, 0, 0]);
    expect(find(editor, mirror).target).toEqual({ zone: "chest" });
    expect([editor.state.isLinking, editor.state.selection]).toEqual([false, ["mirror"]]);
    pick("Куди веде", "Не вказано");
    expect("target" in find(editor, mirror)).toBe(false);
  });

  it("повз зону — пояснення, Escape — без змін", async () => {
    const mirror = buildZone("Дзеркало", -5000);
    const editor = await openWith(mirror, buildZone("Вівтар", 5000));
    press("Вказати зону на місці");
    for (const missed of [[0, 0, 6000], [-5000, 0, 0]] satisfies Vec3Mm[]) {
      act(() => editor.store.setState({ notice: null }));
      tap(editor, missed);
      expect(editor.state.notice?.text).toMatch(/Тут немає іншої зони/);
      expect(editor.state.isLinking).toBe(true);
    }
    pressKey(editor, "Escape");
    expect(editor.state.isLinking).toBe(false);
    expect(find(editor, mirror)).toEqual(mirror);
  });

  it("портал без цілі каже, куди повертає, а зниклу зону називає", async () => {
    const back = buildZone("Другий бік", 5000);
    const editor = await openWith(back, buildZone("Дзеркало", -5000, { target: { zone: "back" } }));
    expect(readOptions("Куди веде")[0]).toBe("Назад у «Дзеркало»");
    act(() => { editor.commit("Вівтар", { put: [{ ...back, target: { zone: "nowhere" } }] }); });
    expect(screen.getByRole<HTMLSelectElement>("combobox", { name: "Куди веде" }).selectedOptions[0].textContent).toBe("Зони більше немає");
  });

  it("з призначенням зникає ціль чи пастка, які вже не пасують", async () => {
    const zone = buildZone("Дзеркало", -5000, { target: { zone: "altar" } });
    const editor = await openWith(zone, buildZone("Вівтар", 5000));
    pick("Зона", "Спуск");
    expect(find(editor, zone).target).toEqual({ zone: "altar" });
    pick("Зона", "Вихід у сцену");
    expect("target" in find(editor, zone)).toBe(false);
    pick("У яку сцену", "Ліс");
    pick("Зона", "Пастка");
    expect("target" in find(editor, zone)).toBe(false);
    toggle("Завдає шкоди");
    pick("Зона", "Нотатка");
    expect("trap" in find(editor, zone)).toBe(false);
  });

  it("помилка цілі в перевірці ставить камеру на місце", async () => {
    const zone = buildZone("Дзеркало", -5000, { target: { zone: "nowhere" } });
    const editor = await openWith(zone);
    act(() => editor.select([]));
    press("Публікація");
    const lookAt = vi.mocked(editor.session.navigator.lookAt);
    lookAt.mockClear();
    fireEvent.click(screen.getByRole("button", { name: /більше немає/ }));
    expect(editor.state.selection).toEqual(["mirror"]);
    expect(lookAt.mock.lastCall?.[0][0]).toBeLessThan(-3000);
  });
});

describe("зона звуку", () => {
  const noise = buildZone("Дзеркало", -6000, { use: "note" });
  beforeEach(() => {
    vi.clearAllMocks();
    preview.start.mockReturnValue({ setVolume: preview.setVolume, stop: preview.stop });
  });

  it("звук вибирають із бібліотеки столу, і результат приймає сервер", async () => {
    const editor = await openWith(noise);
    pick("Зона", "Звук");
    expect(screen.getByText("Без звуку зона мовчить.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Прослухати" })).toBeNull();
    choose("Таверна");
    expect(find(editor, noise).sound).toEqual({ key: "tavern", volume: 70, reachMm: 6096 });
    const volume = screen.getByRole("slider", { name: "Гучність" });
    fireEvent.change(volume, { target: { value: "40" } });
    fireEvent.pointerUp(volume);
    fireEvent.blur(volume);
    type("Чути за краєм", "10");
    choose("Море");
    expect(find(editor, noise).sound).toEqual({ key: "sea", volume: 40, reachMm: 3048 });
    expect(parseWorldNode(find(editor, noise))).toEqual(find(editor, noise));
    fireEvent.click(await screen.findByRole("button", { name: "Дзвони" }));
    expect(find(editor, noise).sound).toEqual({ key: OWN_KEY, volume: 40, reachMm: 3048 });
    expect(parseWorldNode(find(editor, noise))).toEqual(find(editor, noise));
  });

  it("повторний натиск чи інше призначення прибирає звук", async () => {
    const editor = await openWith({ ...noise, use: "sound", sound: { key: "sea", volume: 40, reachMm: 0 } });
    choose("Море");
    expect(find(editor, noise).sound).toBeUndefined();
    choose("Море");
    pick("Зона", "Відлуння");
    expect(parseWorldNode(find(editor, noise))).toEqual({ ...noise, use: "echo" });
  });

  it("«Прослухати» грає вибраний запис і змовкає сам: кнопкою, зі зміною звуку й коли зону полишено", async () => {
    const editor = await openWith({ ...noise, use: "sound", sound: { key: "cave", volume: 80, reachMm: 0 } });
    const listen = () => fireEvent.click(screen.getByRole("button", { name: "Прослухати" }));
    listen();
    expect(preview.start).toHaveBeenLastCalledWith("cave", expect.any(Number));
    fireEvent.click(screen.getByRole("button", { name: "Зупинити" }));
    expect(preview.stop).toHaveBeenCalledTimes(1);
    listen();
    choose("Дощ");
    expect(preview.stop).toHaveBeenCalledTimes(2);
    listen();
    expect(preview.start).toHaveBeenLastCalledWith("rain", expect.any(Number));
    act(() => editor.select([]));
    expect(preview.stop).toHaveBeenCalledTimes(3);
  });

  it("«Прослухати» змовкає у прихованій вкладці", async () => {
    await openWith({ ...noise, use: "sound", sound: { key: "cave", volume: 80, reachMm: 0 } });
    fireEvent.click(screen.getByRole("button", { name: "Прослухати" }));
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    fireEvent(document, new Event("visibilitychange"));
    hidden.mockRestore();
    expect(preview.stop).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("button", { name: "Прослухати" })).toBeTruthy();
  });
});

describe("пастка", () => {
  it("ряткидок, шкода й стан складаються в те, що прийме сервер", async () => {
    const zone = buildZone("Плита", 0, { use: "trap" });
    const editor = await openWith(zone);
    pick("Ряткидок", "Спритність");
    expect(find(editor, zone).trap).toEqual({ save: "DEX", dc: 13 });
    type("Складність", "15");
    expect(screen.queryByRole("switch", { name: /половина шкоди/ })).toBeNull();
    toggle("Завдає шкоди");
    type("Кубиків", "2");
    pick("Кубик", "к6");
    type("Додати", "3");
    toggle("Вдалий ряткидок — половина шкоди");
    const damage = { count: 2, sides: 6, bonus: 3, type: "PIERCING" };
    expect(find(editor, zone).trap).toEqual({ save: "DEX", dc: 15, damage, isHalfOnSave: true });
    pick("Вид шкоди", "Вогняна");
    expect(find(editor, zone).trap?.damage?.type).toBe("FIRE");
    expect(parseWorldNode(find(editor, zone))).toEqual(find(editor, zone));
    pick("Ряткидок", "Без ряткидка");
    expect(find(editor, zone).trap).toMatchObject({ damage: { ...damage, type: "FIRE" } });
    expect(Object.keys(find(editor, zone).trap ?? {})).toEqual(["damage"]);
    type("Додати", "0");
    expect(find(editor, zone).trap?.damage).not.toHaveProperty("bonus");
  });

  it("шкоду з ряткидком стіл приймає лише з видом, тож «Не вказано» є тільки в давно збереженій пастці", async () => {
    const zone = buildZone("Плита", 0, { use: "trap", trap: { save: "DEX", dc: 14, damage: { count: 3, sides: 8 } } });
    const editor = await openWith(zone);
    expect(readOptions("Вид шкоди")).toContain("Не вказано");
    pick("Вид шкоди", "Колюча");
    expect(find(editor, zone).trap?.damage).toEqual({ count: 3, sides: 8, type: "PIERCING" });
    expect(readOptions("Вид шкоди")).not.toContain("Не вказано");
  });
});

it("колір питаємо в ліжка, а в бочки ні: її барва незмінна", async () => {
  const bed: PropNode = { ...lever, id: "bed", model: "bed" };
  const editor = await openWith(bed, lever);
  const field = () => screen.queryByRole("radiogroup", { name: "Колір" });
  expect(field()).not.toBeNull();
  act(() => editor.select([lever.id]));
  expect(field()).toBeNull();
  act(() => { editor.chooseTool("prop"); editor.setOptions("prop", { model: "bed" }); });
  expect(field()).not.toBeNull();
  act(() => editor.setOptions("prop", { model: "barrel" }));
  expect(field()).toBeNull();
});

describe("важіль", () => {
  const DOOR: Vec3Mm = [-2000, 1100, 150];

  it("дотиками збирає двері, вікно й лампу, а повторний дотик прибирає", async () => {
    const editor = await openWith(lever, wall, buildLamp("Лампа", -4000));
    expect(screen.queryByRole("button", { name: "Вказати, що перемикає" })).toBeNull();
    toggle("Це важіль");
    press("Вказати, що перемикає");
    tap(editor, DOOR);
    tap(editor, [-4000, 1500, 4000]);
    tap(editor, [1500, 1500, 150]);
    expect(find(editor, lever).pulls).toEqual(["wall:door", "lamp", "wall:window"]);
    expect(within(screen.getByRole("list", { name: "Що перемикає" })).getAllByRole("listitem").map(({ textContent }) => textContent)).toEqual(["Двері 1", "Лампа", "Вікно 2"]);
    tap(editor, DOOR);
    expect(find(editor, lever).pulls).toEqual(["lamp", "wall:window"]);
    press("Готово");
    expect([editor.state.isLinking, editor.state.canFinish, editor.state.selection]).toEqual([false, false, ["lever"]]);
    press("Не перемикати: Лампа");
    expect(find(editor, lever).pulls).toEqual(["wall:window"]);
    toggle("Це важіль");
    expect("pulls" in find(editor, lever)).toBe(false);
  });

  it("стіну не перемкнути, а понад межу не додати", async () => {
    const pulls = Array.from({ length: WORLD_LIMITS.pulls }, (_, index) => `lamp${index}`);
    const full = { ...lever, pulls };
    const editor = await openWith(full, wall);
    press("Вказати, що перемикає");
    tap(editor, [3500, 1500, 150]);
    expect(editor.state.notice?.text).toMatch(/Натисніть одне з них/);
    tap(editor, DOOR);
    expect(editor.state.notice?.text).toMatch(/щонайбільше 12/);
    expect(find(editor, full).pulls).toEqual(pulls);
  });

  it("вибір іншого обʼєкта завершує вказування", async () => {
    const editor = await openWith({ ...lever, pulls: [] }, wall);
    press("Вказати, що перемикає");
    act(() => editor.select(["wall"]));
    expect(editor.state.isLinking).toBe(false);
    tap(editor, DOOR);
    expect(find(editor, lever).pulls).toEqual([]);
  });
});

describe("штора й гвинтові сходи", () => {
  it("штору вішають лише на вікно, і разом із нею зникає «запнута»", async () => {
    const editor = await openWith(wall);
    act(() => editor.select(["wall"], "door"));
    expect(screen.queryByRole("switch", { name: "Штора" })).toBeNull();
    act(() => editor.select(["wall"], "window"));
    expect(screen.queryByRole("switch", { name: "Запнута від початку" })).toBeNull();
    toggle("Штора");
    toggle("Запнута від початку");
    expect(find(editor, wall).openings[1]).toMatchObject({ hasCurtain: true, isCurtained: true });
    toggle("Штора");
    expect(find(editor, wall).openings[1]).toEqual(wall.openings[1]);
  });

  it("гвинт міряють діаметром, і назад він стає маршем тієї самої ширини", async () => {
    const editor = await openWith(stairs);
    pick("Поворот маршу", "Гвинтом ліворуч");
    expect(find(editor, stairs).size).toEqual([2400, 3000, 2400]);
    expect(screen.queryByRole("switch", { name: "Суцільні під сходинками" })).toBeNull();
    expect(screen.queryByLabelText(/^Довжина/)).toBeNull();
    type("Діаметр", "9");
    const diameter = Math.round(9 * MM_PER_FOOT);
    expect(find(editor, stairs).size).toEqual([diameter, 3000, diameter]);
    pick("Поворот маршу", "Прямо");
    expect(find(editor, stairs).size[0]).toBe(Math.round(diameter / 2));
  });
});

describe("звʼязки після копії й видалення", () => {
  const SET: WorldNode[] = [
    buildZone("Дзеркало", -5000, { target: { zone: "altar" } }), buildZone("Вихід", -9000, { use: "exit", target: { scene: 3 } }),
    { ...lever, name: "Важіль", pulls: ["lamp", "wall:door"] }, buildLamp("Лампа", -4000),
  ];
  const copySet = async () => {
    const editor = await openWith(buildZone("Вівтар", 5000), wall, ...SET);
    act(() => { editor.select(SET.map(({ id }) => id)); copySelected(editor); });
    return editor;
  };
  const paste = (editor: WorldEditor) => {
    act(() => pasteCopied(editor));
    tap(editor, [0, 0, 8000]);
    const placed = editor.findNodes(editor.state.placed);
    const lamp = placed.find(({ kind }) => kind === "light");
    return { placed: Object.fromEntries(placed.map((node) => [node.name, node])), lampId: lamp?.id };
  };

  it("у тому самому світі посилання назовні лишаються, а всередині набору ведуть до копій", async () => {
    const editor = await copySet();
    const { placed, lampId } = paste(editor);
    expect(lampId).toBeTruthy();
    expect(lampId).not.toBe("lamp");
    expect(placed).toMatchObject({ Дзеркало: { target: { zone: "altar" } }, Вихід: { target: { scene: 3 } }, Важіль: { pulls: [lampId, "wall:door"] } });
    expect(editor.state.notice?.text).not.toMatch(/Ціль не задано/);
  });

  it("в іншому світі посилання назовні прибрано, і редактор каже, кому бракує цілі", async () => {
    const old = await copySet();
    await act(() => old.sync.flush());
    cleanup();
    bench.server = new DraftServer(buildWorldFromTemplate("empty"));
    const editor = await openEditor();
    const { placed, lampId } = paste(editor);
    expect(placed["Дзеркало"]).not.toHaveProperty("target");
    expect(placed).toMatchObject({ Вихід: { target: { scene: 3 } }, Важіль: { pulls: [lampId] } });
    expect(editor.state.notice?.text).toMatch(/Ціль не задано: (Дзеркало, Важіль|Важіль, Дзеркало)\./);
  });

  it("видалена зона й двері забирають посилання тим самим кроком, а скасування повертає все", async () => {
    const editor = await openWith(buildZone("Вівтар", 5000), wall, ...SET);
    const before = editor.document.nodes;
    act(() => { editor.select(["altar", "wall"]); removeSelected(editor); });
    expect(editor.findNode("mirror")).not.toHaveProperty("target");
    expect(editor.findNode("lever")).toMatchObject({ pulls: ["lamp"] });
    act(() => editor.undo());
    expect(editor.document.nodes).toEqual(before);
  });
});
