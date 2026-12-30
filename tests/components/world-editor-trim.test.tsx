// @vitest-environment jsdom
import { act, fireEvent, screen } from "@testing-library/react";
import { describe, expect, it, vi } from "vitest";
import type { WorldEditor } from "@/components/games/world3d/editor";
import { pasteCopied } from "@/components/games/world3d/editor/editor-actions";
import type { EditorInk } from "@/components/games/world3d/editor/editor-ink";
import type { PointerTool } from "@/components/games/world3d/session/world-extension";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import { readCell } from "@/rules/world3d/edit/trim";
import type { TerrainNode, WallNode } from "@/rules/world3d/nodes";
import type { Vec3Mm } from "@/rules/world3d/units";
import { prepareEditorBench, press, coverWithRoof, pickTool } from "./world-editor-bench";

const { openEditor } = prepareEditorBench();

const listLand = (editor: WorldEditor) => editor.document.nodes.filter((node): node is TerrainNode => node.kind === "terrain");
const listWalls = (editor: WorldEditor) => editor.document.nodes.filter((node): node is WallNode => node.kind === "wall");
const listPaints = (editor: WorldEditor, points: readonly (readonly [number, number])[]) => new Set(points.map(([x, z]) => readCell(listLand(editor), x, z)?.paint));
const toSpot = (editor: WorldEditor, point: Vec3Mm) => editor.eye.toScreen(point) ?? { x: 0, y: 0 };
const findPointer = (editor: WorldEditor) => vi.mocked(editor.session.takeTool).mock.lastCall?.[0] as Required<PointerTool>;
const tap = (editor: WorldEditor, point: Vec3Mm) => act(() => void findPointer(editor).tap(toSpot(editor, point)));
const drag = (editor: WorldEditor, from: Vec3Mm, to: Vec3Mm) => act(() => {
  findPointer(editor).dragStart(toSpot(editor, from));
  findPointer(editor).dragMove(toSpot(editor, to));
  findPointer(editor).dragEnd(toSpot(editor, to));
});
const listDown = (x: number) => Array.from({ length: 13 }, (_, index) => [x, -6500 + index * 1000] as const);

/// Дія лишає по собі рівно один крок, і він повертає світ таким, яким той був.
function expectOneStep(editor: WorldEditor, run: () => void) {
  const before = structuredClone(editor.document);
  run();
  const after = structuredClone(editor.document);
  expect(after).not.toEqual(before);
  press(/^Скасувати/);
  expect(editor.document).toEqual(before);
  press(/^Повторити/);
  expect(editor.document).toEqual(after);
}

describe("інструменти самі доводять роботу до ладу", () => {
  it("сценка стає групою разом зі слідом, а наступна складена інакше", async () => {
    const editor = await openEditor();
    press("Заготовки");
    press(/^Колода й дрова/);
    expect(screen.getByText("«Колода й дрова»")).toBeTruthy();
    expectOneStep(editor, () => tap(editor, [0, 0, 4000]));
    const listModels = (group: string) => editor.document.nodes.flatMap((node) => (node.kind === "prop" && node.group === group ? [node.model] : []));
    expect(listModels("Колода й дрова").length).toBeGreaterThan(3);
    expect(listPaints(editor, [[500, 4500]])).toEqual(new Set(["earth"]));
    tap(editor, [0, 0, -4000]);
    expect(listModels("Колода й дрова 2")).not.toEqual(listModels("Колода й дрова"));
  }, 40_000);

  it("висока круча дістає камінь і уступи, а пологий горбок лишається травою", async () => {
    const editor = await openEditor();
    press("Рельєф");
    act(() => editor.setOptions("terrain", { radius: 4000, hardness: 0.9, strength: 0.4 }));
    tap(editor, [0, 0, 0]);
    expect(new Set(listLand(editor).flatMap(({ paint }) => [...paint])).size).toBe(1);
    act(() => editor.setOptions("terrain", { strength: 1 }));
    expectOneStep(editor, () => drag(editor, [-1500, 0, 0], [1500, 0, 0]));
    const readTop = () => findGroundHeight(listLand(editor), 0, 0) ?? 0;
    expect(readTop()).toBeGreaterThan(2500);
    for (let turn = 0; turn < 3; turn += 1) tap(editor, [0, readTop(), 0]);
    expect(listPaints(editor, Array.from({ length: 12 }, (_, index) => [-6500 + index * 1000, 500] as const)).has("rock")).toBe(true);
  });

  it("намальована одним мазком круча має затоки з обох боків", async () => {
    const editor = await openEditor();
    press("Рельєф");
    act(() => editor.setOptions("terrain", { radius: 4000, hardness: 0.9, strength: 1 }));
    expectOneStep(editor, () => drag(editor, [-9000, 0, 0], [9000, 0, 0]));
    for (const side of [1, -1]) {
      const edges = Array.from({ length: 15 }, (_, column) => Array.from({ length: 41 }, (_, step) => step * 100).find((away) => (findGroundHeight(listLand(editor), (column - 7) * 1000, away * side) ?? 0) < 1500) ?? Infinity);
      expect(Math.max(...edges) - Math.min(...edges)).toBeGreaterThan(1500);
    }
  }, 40_000);

  it("річка тече вздовж довшого боку, має мілини й повертається одним кроком", async () => {
    const editor = await openEditor();
    press("Рідина");
    act(() => editor.setOptions("water", { style: "river", isDug: true, depth: 1500, bank: 600 }));
    expectOneStep(editor, () => drag(editor, [-9000, 0, -4000], [9000, 0, 4000]));
    const river = editor.document.nodes.find((node) => node.kind === "water");
    expect([river?.yaw, river?.at[1]]).toEqual([90, -600]);
    expect(river && river.kind === "water" && river.size[2] > river.size[0]).toBe(true);
    const bed = Array.from({ length: 17 }, (_, x) => Array.from({ length: 8 }, (_, z) => [x * 1000 - 8000, z * 1000 - 3500] as const)).flat();
    expect(Math.min(...bed.map(([x, z]) => findGroundHeight(listLand(editor), x, z) ?? 0))).toBeLessThan(-1900);
    expect(listPaints(editor, bed)).toEqual(new Set(["grass", "gravel", "sand"]));
  });

  it("звивистий струмок показує береги ще до того, як відпустили, і копається там, де їх показав", async () => {
    const editor = await openEditor();
    press("Рідина");
    expect(screen.queryByLabelText("Звивистість")).toBeNull();
    act(() => editor.setOptions("water", { style: "river", isDug: true, depth: 1500, bank: 150 }));
    const field = screen.getByLabelText("Звивистість");
    fireEvent.change(field, { target: { value: "10" } });
    fireEvent.blur(field);
    expect(editor.state.options.water.swing).toBe(3048);
    const listBanks = () => {
      const ink = { box: vi.fn(), label: vi.fn(), line: vi.fn(), handle: vi.fn(), frame: vi.fn(), dot: vi.fn(), ring: vi.fn() };
      editor.tool.draw?.(ink as unknown as EditorInk);
      return ink.line.mock.calls.map(([points]) => points as Vec3Mm[]).filter((points) => points.length > 8);
    };
    const [from, to]: Vec3Mm[] = [[-2000, 0, -7500], [2000, 0, 7500]];
    act(() => {
      findPointer(editor).dragStart(toSpot(editor, from));
      findPointer(editor).dragMove(toSpot(editor, to));
    });
    const [left, right] = listBanks();
    const middles = left.map(([x], index) => (x + right[index][0]) / 2);
    expect(Math.max(...middles) - Math.min(...middles)).toBeGreaterThan(2500);
    expectOneStep(editor, () => act(() => findPointer(editor).dragEnd(toSpot(editor, to))));
    expect(listBanks()).toEqual([]);
    const inside = left.flatMap(([x, , z], index) => (right[index][0] - x > 2500 ? [findGroundHeight(listLand(editor), (x + right[index][0]) / 2, z) ?? 0] : []));
    expect(inside.length).toBeGreaterThan(4);
    for (const height of inside) expect(height).toBeLessThan(-150);
    act(() => editor.setOptions("water", { isDug: false }));
    expect(screen.queryByLabelText("Звивистість")).toBeNull();
  }, 40_000);

  it("ставок, початий із підніжжя стіни, лягає на підлогу, а не на рівень першого кута", async () => {
    const editor = await openEditor();
    act(() => void editor.commit("Підніжжя", { put: listLand(editor).map((tile) => ({ ...tile, heights: tile.heights.map((height, corner) => (tile.at[0] + (corner % (tile.columns + 1)) * tile.cell < -5000 ? 900 : height)) })) }));
    press("Рідина");
    act(() => editor.setOptions("water", { style: "still", isDug: true, depth: 1500, bank: 150 }));
    expectOneStep(editor, () => drag(editor, [-7000, 900, -5000], [7000, 0, 5000]));
    expect(editor.document.nodes.find((node) => node.kind === "water")?.at[1]).toBe(-150);
    expect(findGroundHeight(listLand(editor), 7500, 5500)).toBeLessThanOrEqual(0);
  }, 40_000);

  it("ставок, обведений удруге, не опускає воду й лишається один", async () => {
    const editor = await openEditor();
    press("Рідина");
    act(() => editor.setOptions("water", { style: "still", isDug: true, depth: 1500, bank: 150 }));
    drag(editor, [-7000, 0, -5000], [7000, 0, 5000]);
    expectOneStep(editor, () => drag(editor, [-7100, 0, -5000], [7000, 0, 5100]));
    const waters = editor.document.nodes.flatMap((node) => (node.kind === "water" ? [node.at[1]] : []));
    expect(waters).toEqual([-150]);
  }, 40_000);

  it("замалий для обраної глибини ставок каже справжню, а просторий мовчить", async () => {
    const editor = await openEditor();
    const notify = vi.spyOn(editor, "notify");
    press("Рідина");
    act(() => editor.setOptions("water", { style: "still", isDug: true, depth: 1500, bank: 150 }));
    drag(editor, [-7000, 0, -5000], [7000, 0, 5000]);
    expect(notify).not.toHaveBeenCalledWith(expect.stringContaining("Найглибше місце"));
    press(/^Скасувати/);
    drag(editor, [-2000, 0, -2000], [2000, 0, 1500]);
    expect(notify).toHaveBeenCalledWith(expect.stringMatching(/Найглибше місце — \S*[1-9].*обведіть ширше/));
  });

  it("річка, проведена через урвище, сама стає водоспадом і повертається одним кроком", async () => {
    const editor = await openEditor();
    const before = structuredClone(editor.document);
    act(() => void editor.commit("Плато", { put: listLand(editor).map((tile) => ({ ...tile, heights: tile.heights.map((height, corner) => (tile.at[0] + (corner % (tile.columns + 1)) * tile.cell < -1000 ? 3000 : height)) })) }));
    press("Рідина");
    act(() => editor.setOptions("water", { style: "river", isDug: true, depth: 1500, bank: 600 }));
    expectOneStep(editor, () => drag(editor, [-9000, 3000, -2000], [9000, 0, 2000]));
    const waters = editor.document.nodes.flatMap((node) => (node.kind === "water" ? [[node.style, node.yaw, node.at[1]]] : []));
    expect(waters).toHaveLength(3);
    expect(waters).toEqual(expect.arrayContaining([["river", 90, 2400], ["river", 90, -600], ["fall", 90, -600]]));
    const fall = editor.document.nodes.find((node) => node.kind === "water" && node.style === "fall")!;
    press("Вибір");
    tap(editor, [fall.at[0], fall.at[1] + 1500, fall.at[2]]);
    expect(editor.state.selection).toEqual([fall.id]);
    press("Рідина");
    press(/^Скасувати/);
    press(/^Скасувати/);
    expect(editor.document).toEqual(before);
    act(() => editor.setOptions("water", { isDug: false }));
    drag(editor, [9000, 0, -2000], [-9000, 0, 2000]);
    expect(editor.document.nodes.flatMap((node) => (node.kind === "water" ? [[node.style, node.yaw, node.at[1]]] : []))).toEqual([["river", 270, 60]]);
    expect(listLand(editor)).toEqual(before.nodes.filter(({ kind }) => kind === "terrain"));
  });

  it("«Водоспад» біля річки сам дотягує її до урвища одним кроком, а посеред лугу каже, що робити", async () => {
    const editor = await openEditor();
    const notify = vi.spyOn(editor, "notify");
    const listWaters = () => editor.document.nodes.flatMap((node) => (node.kind === "water" ? [node] : []));
    act(() => void editor.commit("Плато", { put: listLand(editor).map((tile) => ({ ...tile, heights: tile.heights.map((height, corner) => (tile.at[0] + (corner % (tile.columns + 1)) * tile.cell < 1000 ? 6000 : height)) })) }));
    press("Рідина");
    act(() => editor.setOptions("water", { style: "river", isDug: true, depth: 1500, bank: 600 }));
    drag(editor, [-15000, 6000, -2000], [-5000, 6000, 2000]);
    expect(listWaters().map(({ style }) => style)).toEqual(["river"]);
    act(() => editor.setOptions("water", { style: "fall" }));
    expectOneStep(editor, () => drag(editor, [-1000, 6000, -2000], [1000, 6000, 2000]));
    const fall = listWaters().find(({ style }) => style === "fall");
    expect([fall?.yaw, fall && fall.at[1] + fall.size[1]]).toEqual([90, 5400]);
    expect(Math.min(...[-1000, 0, 1000].map((z) => findGroundHeight(listLand(editor), -3000, z) ?? 0))).toBeLessThan(5100);
    expect(notify).not.toHaveBeenCalledWith(expect.stringContaining("Водоспаду тут"));
    press(/^Скасувати/);
    drag(editor, [-14000, 6000, 8000], [-12000, 6000, 12000]);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("мазком «Річка»"));
  });

  it("річка через пагорб лягає по один його бік і каже, як провести її наскрізь; рівна — мовчить", async () => {
    const editor = await openEditor();
    const notify = vi.spyOn(editor, "notify");
    press("Рідина");
    act(() => editor.setOptions("water", { style: "river", isDug: true, depth: 1500, bank: 600 }));
    drag(editor, [-9000, 0, -2000], [9000, 0, 2000]);
    expect(notify).not.toHaveBeenCalledWith(expect.stringContaining("не тече вгору"));
    press(/^Скасувати/);
    act(() => void editor.commit("Пагорб", { put: listLand(editor).map((tile) => ({ ...tile, heights: tile.heights.map((height, corner) => (Math.abs(tile.at[0] + (corner % (tile.columns + 1)) * tile.cell) < 3000 ? 4000 : height)) })) }));
    drag(editor, [-9000, 0, -2000], [9000, 0, 2000]);
    expect(notify).toHaveBeenCalledWith(expect.stringContaining("пензлем «Опустити»"));
    expect(editor.document.nodes.some(({ kind }) => kind === "water")).toBe(true);
  });

  it("кімната надворі дістає бурʼян під стінами, а двері — витоптаний поріг", async () => {
    const editor = await openEditor();
    press("Кімната");
    expectOneStep(editor, () => press("Поставити в центрі екрана"));
    expect(listLand(editor).some(({ growth }) => growth)).toBe(true);
    const front = listWalls(editor).reduce((near, wall) => (wall.at[2] > near.at[2] ? wall : near));
    pickTool("Двері");
    expectOneStep(editor, () => tap(editor, [front.at[0], 1500, front.at[2] + front.size[2] / 2]));
    expect(listWalls(editor).some(({ openings }) => openings.length)).toBe(true);
    expect(readCell(listLand(editor), front.at[0] + 100, front.at[2] + 1300)?.paint).toBe("earth");
  }, 60_000);

  it.each(["проріз дверей", "вставлений дім"])("%s веде стежку до вулиці тим самим кроком", async (way) => {
    const editor = await openEditor();
    const layStreet = () => {
      press("Ґрунт");
      act(() => editor.setOptions("paint", { paint: "earth", radius: 1600 }));
      drag(editor, [-9000, 0, 10_500], [9000, 0, 10_500]);
    };
    const buildRoom = () => { press("Кімната"); press("Поставити в центрі екрана"); };
    const findFront = () => listWalls(editor).reduce((near, wall) => (wall.at[2] > near.at[2] ? wall : near));
    const cutDoor = () => { pickTool("Двері"); tap(editor, [findFront().at[0], 1500, findFront().at[2] + findFront().size[2] / 2]); };
    buildRoom();
    const listRows = () => Array.from({ length: Math.floor((10_500 - findFront().at[2]) / 1000) }, (_, index) => findFront().at[2] + 1000 + index * 1000);
    const columns = Array.from({ length: 13 }, (_, index) => index * 1000 - 6000);
    const listWay = () => listRows().filter((z) => columns.some((x) => readCell(listLand(editor), findFront().at[0] + x, z)?.paint === "earth"));
    if (way === "проріз дверей") {
      layStreet();
      expect(listWay().length).toBeLessThan(4);
      expectOneStep(editor, cutDoor);
    } else {
      cutDoor();
      act(() => editor.select(editor.document.nodes.filter(({ kind }) => kind !== "terrain").map(({ id }) => id)));
      press("Копіювати");
      press(/^Скасувати/);
      press(/^Скасувати/);
      expect(listWalls(editor)).toEqual([]);
      layStreet();
      act(() => pasteCopied(editor));
      expectOneStep(editor, () => tap(editor, [0, 0, 0]));
    }
    expect(listWalls(editor).some(({ openings }) => openings.length)).toBe(true);
    expect(listWay()).toEqual(listRows());
  }, 60_000);

  it("стежка протоптана з голою серединою; пісок лягає рівно, як і лягав", async () => {
    const editor = await openEditor();
    press("Ґрунт");
    act(() => editor.setOptions("paint", { paint: "earth", radius: 1600 }));
    expectOneStep(editor, () => drag(editor, [0, 0, 6000], [0, 0, -6000]));
    expect(listPaints(editor, listDown(100))).toEqual(new Set(["earth"]));
    const growing = listLand(editor).filter(({ growth }) => growth).length;
    expect(growing).toBeGreaterThan(0);
    act(() => editor.setOptions("paint", { paint: "sand" }));
    expectOneStep(editor, () => drag(editor, [8000, 0, 6000], [8000, 0, -6000]));
    expect(listLand(editor).filter(({ growth }) => growth)).toHaveLength(growing);
  });

  it("стіну під дахом зруйнувати не можна, вільну — можна", async () => {
    const editor = await openEditor();
    press("Кімната");
    press("Поставити в центрі екрана");
    coverWithRoof();
    const [wall] = listWalls(editor);
    act(() => expect(editor.commit("Верх", { put: [{ ...wall, top: "broken" }] })).toBe(false));
    expect(screen.getByText(/не втримається/)).toBeTruthy();
    press(/^Скасувати/);
    act(() => expect(editor.commit("Верх", { put: [{ ...wall, top: "broken" }] })).toBe(true));
  });

  it("хата з двором стає одним кроком разом із землею й стежкою, а наступна інша", async () => {
    const editor = await openEditor();
    press("Заготовки");
    press(/^Хата з двором/);
    const listModels = (group: string) => editor.document.nodes.flatMap((node) => (node.group === group ? [node.kind === "prop" ? node.model : node.kind] : []));
    expectOneStep(editor, () => tap(editor, [0, 0, 0]));
    expect(listWalls(editor).some(({ openings }) => openings.some(({ kind }) => kind === "door"))).toBe(true);
    expect(listModels("Хата")).toEqual(expect.arrayContaining(["roof", "slab", "zone", "light", "fence"]));
    expect(listLand(editor).some(({ growth }) => growth)).toBe(true);
    const notify = vi.spyOn(editor, "notify");
    const { length } = editor.document.nodes;
    tap(editor, [0, 0, 0]);
    expect([editor.document.nodes.length, notify.mock.lastCall?.[1]]).toEqual([length, true]);
    press(/^Скасувати/);
    tap(editor, [0, 0, 0]);
    expect(listModels("Хата").sort()).not.toEqual(listModels("Хата 2").sort());
    expect(listWalls(editor).length).toBeGreaterThan(3);
  });

  it("«Наповнити залу» одним кроком ставить столи й світло в кімнаті, а надворі пояснює, що треба", async () => {
    const editor = await openEditor();
    const startHall = () => {
      press("Заготовки");
      press(/^Наповнити залу/);
    };
    const notify = vi.spyOn(editor, "notify");
    const { length } = editor.document.nodes;
    startHall();
    tap(editor, [0, 0, 0]);
    expect(notify).toHaveBeenLastCalledWith(expect.stringMatching(/кімнат/), true);
    expect(editor.document.nodes).toHaveLength(length);
    press("Кімната");
    press("Поставити в центрі екрана");
    startHall();
    const listHall = () => editor.document.nodes.filter(({ group }) => /^(Стіл|Вогнище|Шинквас)/.test(group ?? ""));
    const [x, y, z] = editor.document.nodes.find(({ kind }) => kind === "slab")?.at ?? [0, 0, 0];
    /// Центр підлоги від цього ракурсу затуляє передня стіна.
    expectOneStep(editor, () => tap(editor, [x, y, z - 1200]));
    expect(listHall().some(({ group }) => group === "Стіл")).toBe(true);
    expect(listHall().some(({ kind }) => kind === "light")).toBe(true);
    expect(new Set(listHall().map(({ level }) => level)).size).toBe(1);
  });

  it("«Облаштувати двір» дає готовому дому двір, повтор складає його інакше, а замкнене лишає", async () => {
    const editor = await openEditor();
    press("Кімната");
    press("Поставити в центрі екрана");
    press("Будівля");
    const notify = vi.spyOn(editor, "notify");
    press("Облаштувати двір");
    expect(notify).toHaveBeenLastCalledWith(expect.stringContaining("потрібні двері"), true);
    const front = listWalls(editor).reduce((near, wall) => (wall.at[2] > near.at[2] ? wall : near));
    pickTool("Двері");
    tap(editor, [front.at[0], 1500, front.at[2] + front.size[2] / 2]);
    press("Будівля");
    const listYard = () => editor.document.nodes.filter(({ name }) => name === "Двір");
    expectOneStep(editor, () => press("Облаштувати двір"));
    const [first, ...rest] = listYard();
    expect(rest.length).toBeGreaterThan(2);
    act(() => void editor.commit("Замок", { put: [{ ...first, isLocked: true }] }));
    expectOneStep(editor, () => press("Облаштувати двір"));
    expect(listYard().map(({ id }) => id)).toContain(first.id);
    expect(listYard().filter(({ id }) => rest.some((old) => old.id === id))).toEqual([]);
  }, 40_000);
});
