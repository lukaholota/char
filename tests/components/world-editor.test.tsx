// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { expect, it, vi } from "vitest";
import { EditorPanels } from "@/components/games/world3d/editor";
import { duplicateSelected, moveSelected, pasteCopied, removeSelected } from "@/components/games/world3d/editor/editor-actions";
import type { WorldActorView } from "@/rules/world3d/protocol";
import type { Vec3Mm } from "@/rules/world3d/units";
import { countKind, prepareEditorBench, press, coverWithRoof, pickTool } from "./world-editor-bench";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";

const readKeptCopies = () => Array.from({ length: localStorage.length }, (_, index) => localStorage.getItem(localStorage.key(index) ?? "")).join();

const bench = prepareEditorBench();
const { openBare, openEditor } = bench;

function buildHouse() {
  press("Кімната");
  press("Поставити в центрі екрана");
  press("Будівля");
  press("Додати поверх");
  coverWithRoof();
}

it("будує дім кнопками панелі, а скасування повертає світ точно таким, яким він був", async () => {
  const editor = await openEditor();
  const before = structuredClone(editor.document);
  buildHouse();
  expect([countKind(editor, "wall"), countKind(editor, "slab"), countKind(editor, "roof")]).toEqual([8, 2, 1]);
  const after = structuredClone(editor.document);
  while (editor.state.undo) press(/^Скасувати/);
  expect(editor.document).toEqual(before);
  while (editor.state.redo) press(/^Повторити/);
  expect(editor.document).toEqual(after);
}, 40_000);

it("кімната, намальована на рівні вище, стає поверхом будівлі: дах лягає на неї, і кожна дія — один крок скасування", async () => {
  const editor = await openEditor();
  press("Кімната");
  press("Поставити в центрі екрана");
  fireEvent.click(screen.getByRole("radio", { name: "Світ" }));
  press("Додати рівень");
  fireEvent.change(screen.getByLabelText("Поверх"), { target: { value: editor.document.settings.levels.at(-1)?.id } });
  press("Кімната");
  const listGroups = () => new Set(editor.document.nodes.flatMap(({ group }) => (group ? [group] : [])));
  const before = structuredClone(editor.document);
  for (const corner of [[-3048, 3048, -2286], [3048, 3048, 2286]] as const) act(() => editor.tool.tap?.(editor.eye.toScreen(corner) ?? { x: 0, y: 0 }, { isShift: false, isAlt: false }));
  expect([countKind(editor, "wall"), listGroups().size]).toEqual([8, 1]);
  press(/^Скасувати/);
  expect(editor.document).toEqual(before);
  press(/^Повторити/);

  const wallTops = editor.document.nodes.flatMap((node) => (node.kind === "wall" ? [node.at[1] + node.size[1]] : []));
  const upperFloor = Math.max(...editor.document.nodes.flatMap((node) => (node.kind === "wall" ? [node.at[1]] : [])));
  act(() => editor.commit("Старий світ", { put: editor.document.nodes.filter((node) => node.kind !== "zone" && node.kind !== "terrain" && node.at[1] >= upperFloor).map((node) => ({ ...node, group: "Будівля 2" })) }));
  expect(listGroups().size).toBe(2);
  const split = structuredClone(editor.document);
  coverWithRoof();
  const roof = editor.document.nodes.find(({ kind }) => kind === "roof");
  expect(roof?.at[1]).toBeGreaterThan(Math.max(...wallTops) - 700);
  expect(listGroups().size).toBe(1);
  press(/^Скасувати/);
  expect(editor.document).toEqual(split);
}, 40_000);

it("щойно поставлене змінюють однією кнопкою: і нову річ, і новий отвір у старій стіні", async () => {
  const editor = await openEditor();
  const findButton = () => screen.getByRole<HTMLButtonElement>("button", { name: "Змінити щойно поставлене" });
  const tapAt = (at: Vec3Mm) => act(() => editor.tool.tap?.(editor.eye.toScreen(at) ?? { x: 0, y: 0 }, { isShift: false, isAlt: false }));
  press("Блок");
  expect(findButton().disabled).toBe(true);
  press("Поставити в центрі екрана");
  press("Змінити щойно поставлене");
  const [block] = editor.listSelected();
  expect([editor.state.selection.length, block.kind, editor.state.tool]).toEqual([1, "block", "select"]);
  press("Стіна");
  press("Додати відрізок");
  press("Готово");
  const wall = editor.document.nodes.find(({ kind }) => kind === "wall");
  if (wall?.kind !== "wall") throw new Error("Стіна не стала");
  pickTool("Двері");
  tapAt([wall.at[0], wall.at[1] + 1000, wall.at[2]]);
  press("Змінити щойно поставлене");
  const opened = editor.findNode(wall.id);
  expect(opened?.kind === "wall" && opened.openings.map(({ id }) => id)).toEqual([editor.state.openingId]);
  expect(editor.state.selection).toEqual([wall.id]);
  press(/^Скасувати/);
  pickTool("Двері");
  expect(findButton().disabled).toBe(false);
  press(/^Скасувати/);
  expect(findButton().disabled).toBe(true);
}, 40_000);

it("«Поставити в центрі екрана» ставить кімнату в просвіт між панелями, а не під них", async () => {
  const editor = await openEditor();
  const { host } = editor.session.context;
  Object.defineProperties(host, { clientWidth: { value: 900 }, clientHeight: { value: 600 } });
  const workArea = document.createElement("div");
  workArea.getBoundingClientRect = () => new DOMRect(150, 50, 400, 500);
  act(() => editor.startWork(workArea));
  buildHouse();
  const [xs, zs] = [0, 2].map((axis) => editor.document.nodes.filter(({ kind }) => kind === "wall").map(({ at }) => at[axis]));
  const middle = editor.eye.toScreen([(Math.min(...xs) + Math.max(...xs)) / 2, 0, (Math.min(...zs) + Math.max(...zs)) / 2]);
  expect(Math.abs((middle?.x ?? 0) - 350)).toBeLessThan(30);
});

it("на телефоні просвіт міряють, коли панель уже згорнулася, а не під відкритою", async () => {
  vi.spyOn(HTMLElement.prototype, "clientWidth", "get").mockReturnValue(374);
  vi.stubGlobal("getComputedStyle", () => ({ gridTemplateColumns: "374px" }));
  const editor = await openBare();
  const seen: boolean[] = [];
  vi.spyOn(editor, "startWork").mockImplementation(() => { seen.push(document.querySelector("[aria-label='Розгорнути панель']") !== null); });
  render(<EditorPanels editor={editor} isFullscreen={false} onFullscreen={vi.fn()} onClose={vi.fn()} />);
  await vi.waitFor(() => expect(seen).toEqual([true]));
  vi.restoreAllMocks();
});

it("свічник приносить своє світло: разом ставиться, рухається, копіюється й зникає", async () => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  const editor = await openEditor();
  press("Речі");
  act(() => editor.setOptions("prop", { model: "candlestick" }));
  act(() => editor.tool.tap?.(editor.eye.toScreen([0, 0, 0]) ?? { x: 0, y: 0 }, { isShift: false, isAlt: false }));
  expect([countKind(editor, "prop"), countKind(editor, "light")]).toEqual([1, 1]);
  const [prop] = editor.document.nodes.filter(({ kind }) => kind === "prop");
  const findLift = () => { const [stick, light] = ["prop", "light"].map((kind) => editor.document.nodes.find((node) => node.kind === kind)); return light && stick && light.at.map((value, axis) => value - stick.at[axis]); };
  const lift = findLift();
  act(() => { editor.chooseTool("select"); editor.select([prop.id]); });
  act(() => moveSelected(editor, [1000, 0, 500]));
  expect(editor.findNode(prop.id)?.at).not.toEqual(prop.at);
  expect(findLift()).toEqual(lift);
  act(() => duplicateSelected(editor));
  expect([countKind(editor, "prop"), countKind(editor, "light")]).toEqual([2, 2]);
  act(() => editor.select([prop.id]));
  await act(() => removeSelected(editor));
  expect([countKind(editor, "prop"), countKind(editor, "light")]).toEqual([1, 1]);
  for (let step = 0; step < 4; step += 1) act(() => editor.undo());
  expect([countKind(editor, "prop"), countKind(editor, "light")]).toEqual([0, 0]);
});

it("інший предмет береться свого кольору й розміру, а не з попереднього", async () => {
  vi.stubGlobal("IntersectionObserver", class { observe() {} disconnect() {} });
  const editor = await openEditor();
  press("Речі");
  act(() => editor.setOptions("prop", { tint: 0x7d2b2b, scale: 3 }));
  fireEvent.click(screen.getByTitle("Стіл"));
  expect(editor.state.options.prop).toEqual({ model: "table", tint: 0x7d2b2b, scale: 3 });
  fireEvent.click(screen.getByTitle("Лава"));
  expect(editor.state.options.prop).toEqual({ model: "bench", tint: null, scale: 1 });
});

it("згорнута панель лишається згорнутою, коли майстер бере інструмент чи вибирає річ", async () => {
  const editor = await openEditor();
  act(() => editor.store.setState({ panel: null }));
  press("Кімната");
  expect(editor.state.panel).toBeNull();
  act(() => editor.select(["zone-entrance"]));
  expect(editor.state.panel).toBeNull();
});

it("чернетка їде на сервер сама, а гравці бачать її лише після публікації", async () => {
  const editor = await openEditor();
  buildHouse();
  await act(async () => { expect(await editor.sync.flush()).toBe(true); });
  expect(bench.server.nodes.size).toBe(editor.document.nodes.length);
  expect(bench.server.published.nodes.some(({ kind }) => kind === "wall")).toBe(false);
  /// Сигнал про публікацію вже почав читання світу, тож друге повертається одразу, ще без нового світу.
  const { sync } = editor.session;
  const read = sync.refresh;
  vi.spyOn(sync, "refresh").mockImplementation(async () => void setTimeout(() => void read(), 30));
  press(/Публікація/);
  await act(async () => { press("Опублікувати"); });
  await waitFor(() => expect(bench.server.published.nodes.filter(({ kind }) => kind === "wall")).toHaveLength(8));
  expect(await screen.findByText("Чернетка збігається з опублікованим світом.")).toBeTruthy();
});

it("герой опиняється в новій стіні: до нього ведуть, відсувають його й публікують однією дією", async () => {
  const hero: WorldActorView = { key: "hero:1", at: [0, 0, 0], supportId: null, facing: 0, mode: "walk", revision: 1, size: "MEDIUM", canMove: true, isFoe: false, look: null, move: null };
  bench.server.actors = [hero];
  const editor = await openEditor();
  act(() => void editor.commit("Стіна", { put: [{ id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [6000, 3000, 400], material: "fieldstone", openings: [] }] }));
  press(/Публікація/);
  press(/^Фігури на заваді: 1/);
  expect(editor.session.navigator.lookAt).toHaveBeenLastCalledWith([0, 0, 0], expect.anything());
  await act(async () => { press("Відсунути на найближче вільне місце й опублікувати"); });
  await waitFor(() => expect(bench.server.published.nodes.some(({ id }) => id === "wall")).toBe(true));
  await waitFor(() => expect(screen.queryByRole("button", { name: /^Фігури на заваді/ })).toBeNull());
});

it("межа поверхів і стіна, у яку не влазить отвір, — відмова з поясненням, а не правка, яку не прийме сервер", async () => {
  bench.server.settings = { ...bench.server.settings, levels: Array.from({ length: 20 }, (_, index) => ({ id: `l${index}`, name: `${index}`, fromMm: 90_000 + index * 1000, toMm: 91_000 + index * 1000 })) };
  const editor = await openEditor();
  const before = editor.document;
  press("Кімната");
  press("Поставити в центрі екрана");
  expect(screen.getByText(/вже 20 поверхів/)).toBeTruthy();
  const door = { id: "o", kind: "door" as const, at: 0, width: 1200, height: 2200, sill: 0 };
  act(() => void editor.commit("Стіна", { put: [{ id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [600, 3000, 400], material: "fieldstone", openings: [door] }] }));
  expect(screen.getByText(/Отвори не вміщуються/)).toBeTruthy();
  expect(editor.document).toBe(before);
});

it("повернення версії — ще один крок: його скасовують, а попередні кроки лишаються", async () => {
  const editor = await openEditor();
  const before = structuredClone(editor.document);
  buildHouse();
  const house = structuredClone(editor.document);
  const lastStep = editor.state.undo;
  await act(async () => { expect(await editor.sync.restore({ kind: "version", id: 1 }, "Версія 1")).toBeNull(); });
  expect(editor.document).toEqual(before);
  expect(editor.state.undo).toBe("Версія 1");
  act(() => editor.undo());
  expect(editor.document).toEqual(house);
  expect(editor.state.undo).toBe(lastStep);
  await act(async () => { expect(await editor.sync.flush()).toBe(true); });
  expect(bench.server.nodes.size).toBe(house.nodes.length);
});

it("чужу правку того самого обʼєкта не перезаписує мовчки, а питає, чию лишити", async () => {
  const editor = await openEditor();
  const entrance = editor.findNode("zone-entrance")!;
  bench.server.changeByOther({ ...entrance, name: "Брама" });
  await act(async () => {
    editor.commit("Назва", { put: [{ ...entrance, name: "Стежка" }] });
    await editor.sync.flush();
  });
  expect(bench.server.nodes.get(entrance.id)!.doc.name).toBe("Брама");
  const panel = within(await screen.findByRole("complementary", { name: "Панель редактора" }));
  expect(panel.getByText("Розбіжності чернетки")).toBeTruthy();
  await act(async () => {
    fireEvent.click(panel.getByRole("button", { name: "Лишити моє" }));
    await editor.sync.flush();
  });
  expect(bench.server.nodes.get(entrance.id)!.doc.name).toBe("Стежка");
});

it("закритий редактор не повторює відхилену правку без кінця, а лишає її в браузері", async () => {
  const editor = await openEditor();
  const entrance = editor.findNode("zone-entrance")!;
  bench.server.changeByOther({ ...entrance, name: "Брама" });
  act(() => void editor.commit("Назва", { put: [{ ...entrance, name: "Стежка" }] }));
  const send = vi.fn(async (url: string, init?: RequestInit) => {
    if (send.mock.calls.length > 20) throw new Error("Запити не спиняються");
    return new Response(JSON.stringify(bench.server.answer(url, init)));
  });
  vi.stubGlobal("fetch", send);
  editor.sync.stop();
  expect(await editor.sync.flush()).toBe(false);
  expect(send.mock.calls.length).toBeLessThanOrEqual(2);
  expect(readKeptCopies()).toContain("Стежка");
});

it("замкнене не рухається, а незбережене повертається після закриття вкладки", async () => {
  const editor = await openEditor();
  const entrance = editor.findNode("zone-entrance")!;
  act(() => void editor.commit("Замок", { put: [{ ...entrance, isLocked: true }] }));
  act(() => expect(editor.commit("Рух", { put: [{ ...entrance, isLocked: true, at: [0, 0, 0] }] })).toBe(false));
  expect(screen.getByText(/замкнено/)).toBeTruthy();
  window.dispatchEvent(new Event("pagehide"));
  cleanup();
  const next = await openEditor();
  expect(next.findNode(entrance.id)?.isLocked).toBe(true);
});

it("група зі сцени лягає до моїх заготовок і ставиться в іншій сцені", async () => {
  await openEditor();
  buildHouse();
  press("Заготовки");
  await act(async () => press("Зберегти «Будинок» до моїх заготовок"));
  expect(bench.server.prefabs.get(1)).toMatchObject({ name: "Будинок", nodeCount: 11 + 1 });
  cleanup();
  bench.server.nodes.clear();
  localStorage.clear();

  const editor = await openEditor();
  press("Заготовки");
  const mine = within(await screen.findByRole("region", { name: "Мої заготовки" }));
  await act(async () => { fireEvent.click(await mine.findByRole("button", { name: /^Будинок/ })); });
  expect(editor.state.options.stamp).toMatchObject({ name: "«Будинок»", nodes: { length: 12 } });
}, 40_000);

it("скопійоване в тому самому браузері вставляє лише той, хто копіював", async () => {
  const editor = await openEditor();
  buildHouse();
  act(() => editor.select(editor.document.nodes.filter(({ kind }) => kind === "wall").slice(0, 1).map(({ id }) => id)));
  press("Копіювати");
  cleanup();

  const stranger = await openEditor(vi.fn(), 8);
  act(() => pasteCopied(stranger));
  expect(stranger.state.notice?.text).toMatch(/^Ще нічого не скопійовано/);
  expect(stranger.state.tool).toBe("select");
  cleanup();

  const back = await openEditor();
  act(() => pasteCopied(back));
  expect(back.state.options.stamp).toMatchObject({ nodes: { length: 1 } });
});

it("Enter у числовому полі застосовує значення один раз і віддає клавіші світу", async () => {
  const editor = await openEditor();
  act(() => editor.select(["zone-entrance"]));
  const field = screen.getByLabelText("Висота", { exact: true });
  field.focus();
  fireEvent.change(field, { target: { value: "12" } });
  fireEvent.keyDown(field, { key: "Enter" });
  expect(document.activeElement).not.toBe(field);
  press(/^Скасувати/);
  expect(editor.state.undo).toBeNull();
});

it("набір архітектури одним вибором міняє матеріали стін, підлоги, даху й сходів", async () => {
  const editor = await openEditor();
  press("Кімната");
  expect(screen.getByRole("radio", { name: "Фахверк" }).getAttribute("aria-checked")).toBe("true");
  fireEvent.click(screen.getByRole("radio", { name: "Камінь" }));
  expect(editor.state.options).toMatchObject({ wall: { material: "ashlar", trim: "stone", thickness: 457 }, room: { floor: "slate" }, building: { roof: "hip", roofMaterial: "slate" }, stairs: { material: "ashlar" } });
  expect(screen.getByRole("radio", { name: "Камінь" }).getAttribute("aria-checked")).toBe("true");
  act(() => editor.setOptions("wall", { material: "plaster" }));
  expect(screen.getByRole("radio", { name: "Камінь" }).getAttribute("aria-checked")).toBe("false");
});

it("готову будівлю переодягає в інший набір одна кнопка, «Скасувати» повертає все", async () => {
  const editor = await openEditor();
  press("Кімната");
  press("Поставити в центрі екрана");
  press("Будівля");
  press("Додати поверх");
  coverWithRoof();
  pickTool("Будівля");
  const before = editor.document;
  const readLook = () => editor.document.nodes.flatMap((node) => (node.kind === "wall" || node.kind === "roof" ? [node.material] : []));
  fireEvent.click(screen.getByRole("radio", { name: "Камінь" }));
  expect(editor.document).toBe(before);
  press("Переодягнути будівлю");
  expect(new Set(readLook())).toEqual(new Set(["ashlar", "slate"]));
  press(/^Скасувати/);
  expect(editor.document).toEqual(before);
});

it("поле «Форма» показує справжній дах дому: переодягання його не міняє, а інший вибір підписано", async () => {
  const editor = await openEditor();
  buildHouse();
  const readShown = () => (screen.getByLabelText("Форма") as HTMLSelectElement).value;
  const readBuilt = () => editor.document.nodes.flatMap((node) => (node.kind === "roof" ? [node.shape] : []));
  const findNote = () => screen.queryByText(/^Зараз над домом: двосхилий/);
  const dress = () => { pickTool("Будівля"); press("Переодягнути будівлю"); pickTool("Дах"); };
  pickTool("Будівля");
  fireEvent.click(screen.getByRole("radio", { name: "Камінь" }));
  pickTool("Дах");
  expect(readShown()).toBe("gable");
  dress();
  expect([readShown(), readBuilt(), findNote()]).toEqual(["gable", ["gable"], null]);
  fireEvent.change(screen.getByLabelText("Форма"), { target: { value: "hip" } });
  expect([readShown(), readBuilt(), findNote() !== null]).toEqual(["hip", ["gable"], true]);
  dress();
  expect([readShown(), findNote()]).toEqual(["gable", null]);
  fireEvent.change(screen.getByLabelText("Форма"), { target: { value: "hip" } });
  coverWithRoof();
  expect([readShown(), readBuilt(), findNote()]).toEqual(["hip", ["hip"], null]);
  press(/^Скасувати/);
  expect(readShown()).toBe("gable");
  coverWithRoof();
  expect(readBuilt()).toEqual(["gable"]);
});

it("новий дім без даху бере форму з набору, хоч поруч стоїть дім з іншою", async () => {
  const editor = await openEditor();
  buildHouse();
  act(() => editor.commit("Дім поруч", { put: editor.document.nodes.flatMap((node) => (node.kind === "wall" ? [{ ...node, id: `other-${node.id}`, group: "Хата", at: [node.at[0] + 20_000, node.at[1], node.at[2]] as Vec3Mm }] : [])) }));
  pickTool("Будівля");
  fireEvent.click(screen.getByRole("radio", { name: "Камінь" }));
  fireEvent.change(screen.getByLabelText("Будівля"), { target: { value: "Хата" } });
  pickTool("Дах");
  expect((screen.getByLabelText("Форма") as HTMLSelectElement).value).toBe("hip");
});

it("збірка з бібліотеки одразу береться в руку", async () => {
  const editor = await openEditor();
  press("Заготовки");
  const library = within(screen.getByRole("region", { name: "Бібліотека" }));
  const rows = library.getAllByRole("button");
  expect(rows).toHaveLength(LIBRARY_ASSEMBLIES.length);
  LIBRARY_ASSEMBLIES.forEach(({ name, note }, order) => expect(rows[order].textContent).toBe(`${name}${note}`));
  await act(async () => { fireEvent.click(library.getByRole("button", { name: /^Таверна/ })); });
  expect(editor.state.tool).toBe("stamp");
  expect(editor.state.options.stamp?.name).toBe("«Таверна»");
});

it("стіни, замкнуті від руки, накриває «Дах» зі смужки; незамкнений ланцюг будівлею не стає", async () => {
  const editor = await openEditor();
  const drawWalls = (corners: readonly (readonly [number, number])[]) => {
    press("Стіна");
    for (const [x, z] of corners) act(() => editor.tool.tap?.(editor.eye.toScreen([x, 0, z]) ?? { x: 0, y: 0 }, { isShift: false, isAlt: false }));
  };
  drawWalls([[-9000, -3000], [-6000, -3000]]);
  press("Готово");
  pickTool("Дах");
  expect(screen.queryByRole("button", { name: "Накрити дахом" })).toBeNull();
  drawWalls([[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000], [-3000, -3000]]);
  expect([countKind(editor, "zone"), countKind(editor, "roof")]).toEqual([1, 0]);
  const findBar = () => screen.queryByRole("toolbar", { name: "Що додати до стіни" });
  expect(findBar()).toBeNull();
  act(() => {
    editor.chooseTool("select");
    editor.select([editor.document.nodes.find((node) => node.kind === "wall" && node.at[0] > -5000)!.id]);
  });
  fireEvent.click(within(findBar()!).getByRole("button", { name: "Дах" }));
  expect([countKind(editor, "wall"), countKind(editor, "roof")]).toEqual([5, 1]);
});

it("склепіння є лише для каменю, а зміна покрівлі на солому повертає звичайний дах", async () => {
  const editor = await openEditor();
  act(() => editor.commit("Дах", { put: [{ id: "r", kind: "roof", at: [0, 3000, 0], yaw: 0, size: [6000, 2000, 6000], material: "thatch", shape: "hip" }] }));
  act(() => editor.select(["r"]));
  const listShapes = () => within(screen.getByLabelText("Форма")).getAllByRole("option").map(({ textContent }) => textContent);
  press(/^Матеріал/);
  const pickMaterial = (name: string) => fireEvent.click(screen.getByRole("radio", { name }));
  expect(listShapes()).not.toContain("Склепіння");
  pickMaterial("Скеля");
  expect(listShapes()).toContain("Склепіння");
  fireEvent.change(screen.getByLabelText("Форма"), { target: { value: "vault" } });
  expect(editor.document.nodes.find(({ id }) => id === "r")).toMatchObject({ shape: "vault", material: "rock" });
  pickMaterial("Солома");
  expect(editor.document.nodes.find(({ id }) => id === "r")).toMatchObject({ shape: "hip", material: "thatch" });
});
