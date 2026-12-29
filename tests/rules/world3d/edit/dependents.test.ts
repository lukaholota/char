import { describe, expect, it } from "vitest";
import { listAllDependents, listBareRoofs, listDependents, listLevelNodes, moveToSupport } from "@/rules/world3d/edit/dependents";
import type { WorldDocument, WorldLevel, WorldNode } from "@/rules/world3d/nodes";
import { WORLD_PROPS } from "@/rules/world3d/props";
import { buildCrate, buildDocument, buildTestSlab, buildTestWall } from "./helpers";

const FLOOR = 3300;
const TABLE = WORLD_PROPS.table.size[1];
const LEVELS: WorldLevel[] = [{ id: "low", name: "Перший", fromMm: -300, toMm: 3000 }, { id: "up", name: "Другий", fromMm: 3000, toMm: 6300 }];
const buildThing = (id: string, model: "table" | "bottles" | "crate", y: number, patch: Partial<WorldNode> = {}): WorldNode => ({ ...buildCrate(id, [0, y, 0]), model, ...patch }) as WorldNode;

/// Перекриття на стінах: на ньому стіл зі свічкою, під ним долівка, поруч сходи нагору.
const buildLoft = (extra: WorldNode[] = []): WorldDocument => ({
  settings: { ...buildDocument().settings, levels: LEVELS },
  nodes: [
    buildTestSlab("ground", { size: [20_000, 240, 20_000] }), buildTestSlab("loft", { at: [0, FLOOR, 0], level: "up" }),
    buildThing("table", "table", FLOOR, { level: "up" }), buildThing("candle", "bottles", FLOOR + TABLE, { level: "up" }),
    { id: "steps", kind: "stairs", at: [0, 0, 3000], yaw: 0, size: [1200, FLOOR, 4000], material: "planks", turn: "none", level: "low" } as WorldNode,
    ...extra,
  ],
});
const listIds = (nodes: readonly WorldNode[]) => nodes.map(({ id }) => id).sort();
const listHeights = (nodes: readonly WorldNode[]) => Object.fromEntries(nodes.map(({ id, at }) => [id, at[1]]));

describe("що лишиться без опори", () => {
  it("разом зі столом названо й те, що на столі, а сходи й істот — окремо", () => {
    const found = listDependents(buildLoft(), ["loft"], [{ name: "Мірка", at: [500, FLOOR, 500] }, { name: "Далекий", at: [0, 0, 0] }]);
    expect([listIds(found.standing), listIds(found.carried.get("table") ?? []), listIds(found.stairs), found.creatures]).toEqual([["table"], ["candle"], ["steps"], ["Мірка"]]);
    expect(listIds(listAllDependents(found))).toEqual(["candle", "steps", "table"]);
  });
  it("стіл — теж опора: перед його видаленням видно, що стоїть зверху", () => {
    expect(listIds(listDependents(buildLoft(), ["table"]).standing)).toEqual(["candle"]);
    expect(listAllDependents(listDependents(buildLoft(), ["candle"]))).toEqual([]);
  });
  it("стіна над стіною тримається на ній, а без неї — на перекритті", () => {
    const upper = buildTestWall("upper", { at: [0, FLOOR, 2500] });
    const lower = buildTestWall("lower", { at: [0, 0, 2500] });
    expect(listIds(listDependents(buildLoft([upper, lower]), ["loft"]).standing)).toEqual(["table"]);
    expect(listIds(listDependents(buildLoft([upper]), ["loft"]).standing)).toEqual(["table", "upper"]);
  });
  it("підвішене на поверсі лічиться раз, навіть якщо воно вже чиєсь", () => {
    const world = buildLoft();
    const found = listDependents(world, ["loft"], [], world.nodes.filter(({ id }) => id === "candle" || id === "table"));
    expect(listIds(listAllDependents(found))).toEqual(["candle", "steps", "table"]);
  });
});

describe("дах без стін", () => {
  const roof = { id: "roof", kind: "roof", at: [0, 2800, 0], yaw: 0, size: [8000, 2500, 8000], material: "shingle", shape: "gable", group: "Хата" } as WorldNode;
  const walls = [-3000, 3000].map((z, index) => buildTestWall(`wall-${index}`, { at: [0, 0, z], group: "Хата" }));
  const block = (id: string, at: [number, number, number], group = "Хата") => ({ id, kind: "block", at, yaw: 0, size: [300, 250, 6000], material: "planks", shape: "box", group }) as WorldNode;
  const house = [...walls, roof, block("beam", [1000, 2700, 0]), block("bench", [0, 0, 0]), block("near", [9000, 2700, 0]), block("alien", [0, 2700, 0], "Інша"),
    { ...buildCrate("chimney", [500, 4000, 0]), model: "village-chimney", group: "Хата" } as WorldNode, { ...buildCrate("crate", [0, 4000, 0]), group: "Хата" }];
  it("поки є хоч одна стіна, дах лишається; без останньої йде з балками й димарем", () => {
    expect(listBareRoofs(house, ["wall-0"])).toEqual([]);
    expect(listIds(listBareRoofs(house, ["wall-0", "wall-1"]))).toEqual(["beam", "chimney", "roof"]);
    expect(listIds(listBareRoofs(house, ["wall-0", "wall-1", "roof"]))).toEqual([]);
  });
  it("дах, що ні на яких стінах не лежав, не чіпаємо", () => {
    expect(listBareRoofs([...walls, { ...roof, at: [0, 9000, 0] }], ["wall-0", "wall-1"])).toEqual([]);
    expect(listBareRoofs(house, ["bench"])).toEqual([]);
  });
});

describe("перенесення на іншу опору", () => {
  it("стіл стає на долівку, свічка їде з ним на стільниці, поверх речей стає той, де вони опинились", () => {
    const world = buildLoft();
    const { put, left } = moveToSupport(world, ["loft"], listDependents(world, ["loft"]));
    expect(listHeights(put)).toEqual({ table: 0, candle: TABLE });
    expect(put.map(({ level }) => level)).toEqual(["low", "low"]);
    expect(left).toEqual([]);
  });
  it("під чим порожньо — лишається й названо, а що має другу опору — не рухається", () => {
    const away = { ...buildCrate("away", [30_000, FLOOR, 0]), level: "up" };
    const world = buildLoft([buildTestSlab("wing", { at: [30_000, FLOOR, 0] }), away]);
    const moved = moveToSupport(world, ["wing"], listDependents(world, ["wing"]));
    expect([moved.put, listIds(moved.left)]).toEqual([[], ["away"]]);
    const twin = buildLoft([buildTestSlab("twin", { at: [0, FLOOR, 0] })]);
    expect(moveToSupport(twin, ["loft"], listDependents(twin, ["loft"]))).toEqual({ put: [], left: [] });
  });
  it("нижче всіх поверхів мітка зникає зовсім", () => {
    const world = buildLoft();
    const bare = { ...world, settings: { ...world.settings, levels: LEVELS.slice(1) } };
    const { put } = moveToSupport(bare, ["loft"], listDependents(bare, ["loft"]));
    expect(put.every((node) => !("level" in node))).toBe(true);
  });
});

it("річ належить поверхові за міткою, без неї чи з мертвою — за висотою; земля спільна", () => {
  const world = buildLoft([{ ...buildCrate("dead", [0, FLOOR, 0]), level: "gone" }, buildCrate("free", [0, 0, 0]), { ...buildCrate("tagged", [0, 0, 0]), level: "up" }, { id: "land", kind: "terrain", at: [0, 0, 0], yaw: 0, cell: 1000, columns: 2, rows: 2, heights: [0, 0, 0, 0], paint: "0000" }]);
  expect(listIds(listLevelNodes(world, LEVELS[0]))).toEqual(["free", "ground", "steps"]);
  expect(listIds(listLevelNodes(world, LEVELS[1]))).toEqual(["candle", "dead", "loft", "table", "tagged"]);
});
