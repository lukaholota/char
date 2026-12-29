import { describe, expect, it } from "vitest";
import { convertFlatScene } from "@/rules/world3d/flat-scene/convert-flat-scene";
import type { FlatChoice, FlatScene } from "@/rules/world3d/flat-scene/scene";
import { inspectWorld } from "@/rules/world3d/inspect";
import type { LightNode, SlabNode, WallNode, WorldNode } from "@/rules/world3d/nodes";
import { rotateFlat } from "@/rules/world3d/units";
import { createIds } from "../edit/helpers";
import { buildChoice, buildDrawnWall, buildLight, buildLine, buildScene, INN } from "./helpers";

const convert = (scene: FlatScene, choice: FlatChoice) => {
  const { world, ceilings, todos, leftovers } = convertFlatScene(scene, choice, createIds())!;
  const pick = <Kind extends WorldNode["kind"]>(kind: Kind) => world.nodes.filter((node): node is Extract<WorldNode, { kind: Kind }> => node.kind === kind);
  expect(leftovers.filter((row) => row.includes("не вміщаються"))).toEqual([]);
  expect(inspectWorld(world)).toEqual([]);
  return { ceilings, todos, leftovers, slabs: pick("slab"), lamps: pick("light"), walls: pick("wall"), inside: pick("zone").filter(({ use }) => use === "interior"), rubble: pick("prop") };
};
const placeOnMap = (x: number, y: number) => ({ x: Math.round((x - 0.5) * INN.width), z: Math.round((y - 0.5) * INN.depth) });
const isCovered = (slabs: SlabNode[], x: number, y: number) => {
  const spot = placeOnMap(x, y);
  return slabs.some(({ at, size }) => Math.abs(spot.x - at[0]) <= size[0] / 2 && Math.abs(spot.z - at[2]) <= size[2] / 2);
};
/// До міліметра — похибка заокруглення центрів.
const isOverlapping = (a: SlabNode, b: SlabNode) => [0, 2].every((axis) => Math.abs(a.at[axis] - b.at[axis]) < (a.size[axis] + b.size[axis]) / 2 - 1);
const findSide = ({ at, yaw, size }: WallNode, { at: spot }: LightNode) => rotateFlat(spot[0] - at[0], spot[2] - at[2], -yaw).z / (size[2] / 2);
/// Полумʼя перед стіною, а не в камені: інакше світло падає лише клином.
const isBeforeFace = (wall: WallNode, lamp: LightNode) => { const gap = (Math.abs(findSide(wall, lamp)) - 1) * (wall.size[2] / 2); return gap > 100 && gap < 200; };

/// Зала й комора за стіною; двері між ними.
const buildDark = (patch: Partial<FlatScene> = {}) => buildScene({ lighting: "dark", ...patch });

const cellar = (patch: Partial<FlatScene> = {}) => buildDark({ walls: [
  buildDrawnWall([0.1, 0.2], [0.9, 0.2], [0.9, 0.8], [0.1, 0.8], [0.1, 0.2]),
  buildDrawnWall([0.6, 0.2], [0.6, 0.45]), buildLine("door", [0.6, 0.45], [0.6, 0.55]), buildDrawnWall([0.6, 0.55], [0.6, 0.8]),
], ...patch });
/// Печера з дверима в західній стіні й відкритою на південь пащею.
const cave = (patch: Partial<FlatScene> = {}) => buildScene({ walls: [
  buildDrawnWall([0.6, 0.9], [0.8, 0.8], [0.75, 0.3], [0.5, 0.1], [0.2, 0.2], [0.1, 0.45]), buildLine("door", [0.1, 0.45], [0.1, 0.55]), buildDrawnWall([0.1, 0.55], [0.2, 0.85], [0.35, 0.9]),
], ...patch });
/// Сітка однакових кімнат: 8 у ряд, 5 рядів. Ромб не ділиться на прямокутники рівно, тож плит потребує багато.
const manyRooms = (columns: number, isDiamond = false) => buildScene({
  walls: Array.from({ length: 40 }, (_, index) => {
    const [x, y] = [0.02 + (index % 8) * 0.12, 0.02 + Math.floor(index / 8) * 0.19];
    return isDiamond ? buildDrawnWall([x + 0.05, y], [x + 0.1, y + 0.08], [x + 0.05, y + 0.16], [x, y + 0.08], [x + 0.05, y]) : buildDrawnWall([x, y], [x + 0.1, y], [x + 0.1, y + 0.16], [x, y + 0.16], [x, y]);
  }),
  grid: { columns, offsetX: 0, offsetY: 0, isVisible: true, opacity: 1 },
});

describe("стеля", () => {
  it.each(["dungeon", "cave"] as const)("%s: одна плита над усією обводкою, навіть відкритою назовні, і зона, що ховає її згори", (place) => {
    const { slabs, walls, inside } = convert(cave(), buildChoice(place));
    expect(slabs).toHaveLength(1);
    expect(inside).toHaveLength(1);
    const [{ at, size, material }] = slabs;
    const { height, material: wanted } = buildChoice(place);
    expect([at[1] - size[1], material]).toEqual([height, wanted]);
    for (const wall of walls) for (const side of [1, -1]) {
      const { x, z } = rotateFlat((side * wall.size[0]) / 2, 0, wall.yaw);
      expect(Math.abs(wall.at[0] + x - at[0])).toBeLessThanOrEqual(size[0] / 2 - wall.size[2] / 2);
      expect(Math.abs(wall.at[2] + z - at[2])).toBeLessThanOrEqual(size[2] / 2 - wall.size[2] / 2);
    }
    expect([inside[0].size[0], inside[0].size[2]]).toEqual([size[0], size[2]]);
    expect(inside[0].at[1]).toBeLessThan(0);
    expect(inside[0].at[1] + inside[0].size[1]).toBeGreaterThan(at[1]);
  });

  it("завелику мапу криють рівні плити без щілин", () => {
    const { slabs, inside } = convert(manyRooms(100), buildChoice("dungeon"));
    expect(slabs).toHaveLength(2);
    expect(inside).toHaveLength(2);
    expect(slabs[0].size).toEqual(slabs[1].size);
    expect(Math.abs(slabs[1].at[0] - slabs[0].at[0] - slabs[0].size[0])).toBeLessThanOrEqual(1);
  });

  it("у будівлі накриває лише кімнати, двір лишається просто неба", () => {
    const house = buildDrawnWall([0.1, 0.1], [0.4, 0.1], [0.4, 0.4], [0.1, 0.4], [0.1, 0.1]);
    const barn = buildDrawnWall([0.7, 0.6], [0.9, 0.6], [0.9, 0.9], [0.7, 0.9], [0.7, 0.6]);
    const { slabs } = convert(buildScene({ walls: [house, barn] }), buildChoice("building"));
    expect([isCovered(slabs, 0.25, 0.25), isCovered(slabs, 0.8, 0.75), isCovered(slabs, 0.55, 0.5), isCovered(slabs, 0.25, 0.8)]).toEqual([true, true, false, false]);
  });

  it("у будівлі кожна кімната має власну названу стелю; сусідні не діляться плитами", () => {
    const { slabs, ceilings } = convert(cellar(), buildChoice("building"));
    expect(ceilings).toHaveLength(2);
    expect(ceilings.map(({ x, y }, index) => slabs.filter((slab) => isCovered([slab], x, y)).map(({ name }) => name).concat(`${index + 1}`))).toEqual([["Стеля: кімната 1", "1"], ["Стеля: кімната 2", "2"]]);
    expect([...new Set(slabs.map(({ name }) => name))].sort()).toEqual(["Стеля: кімната 1", "Стеля: кімната 2"]);
    expect(slabs.every(({ name, group }) => name === group)).toBe(true);
    expect(new Set(slabs.map(({ material }) => material))).toEqual(new Set(["planks"]));
    expect(convert(cellar(), buildChoice("dungeon")).slabs.map(({ material }) => material)).toEqual(["ashlar"]);
    const [hall, store] = ["Стеля: кімната 1", "Стеля: кімната 2"].map((name) => slabs.filter((slab) => slab.name === name));
    expect([isCovered(hall, 0.3, 0.5), isCovered(hall, 0.75, 0.5), isCovered(store, 0.75, 0.5), isCovered(store, 0.3, 0.5)]).toEqual([true, false, true, false]);
    expect(convert(cellar(), buildChoice("dungeon")).ceilings).toEqual([]);
  });

  it("кімната із сонцем — двір: вона без стелі, решта з нею", () => {
    const { slabs, ceilings } = convert(cellar({ lights: [buildLight(0.3, 0.5, { sun: "zenith" })] }), buildChoice("building"));
    expect([ceilings.length, isCovered(slabs, 0.3, 0.5), isCovered(slabs, 0.75, 0.5)]).toEqual([1, false, true]);
    expect(slabs.map(({ name }) => name)).toContain("Стеля: кімната 1");
  });

  it("дім без намальованих дверей, відкритий назовні, теж дістає стелю, а вузький проміжок між стінами — ні", () => {
    const open = buildDrawnWall([0.45, 0.8], [0.2, 0.8], [0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.52, 0.8]);
    expect(convert(buildScene({ walls: [open] }), buildChoice("building")).ceilings).toHaveLength(1);
    const lining = buildDrawnWall([0.17, 0.14], [0.83, 0.14], [0.83, 0.86], [0.17, 0.86], [0.17, 0.14]);
    const room = buildDrawnWall([0.2, 0.2], [0.8, 0.2], [0.8, 0.8], [0.2, 0.8], [0.2, 0.2]);
    expect(convert(buildScene({ walls: [lining, room] }), buildChoice("building")).ceilings).toHaveLength(1);
  });

  it("плит у будівлі не більш як сто пʼятдесят, і вони не накладаються", () => {
    const { slabs } = convert(manyRooms(100, true), buildChoice("building"));
    expect(slabs.length).toBeGreaterThan(40);
    expect(slabs.length).toBeLessThanOrEqual(150);
    expect(slabs.some((slab, index) => slabs.slice(index + 1).some((other) => isOverlapping(slab, other)))).toBe(false);
  });

  it("задовгу залу будівлі криють дві плити однієї назви", () => {
    const { slabs, ceilings } = convert(buildScene({ walls: [buildDrawnWall([0.02, 0.4], [0.98, 0.4], [0.98, 0.6], [0.02, 0.6], [0.02, 0.4])], grid: { columns: 100, offsetX: 0, offsetY: 0, isVisible: true, opacity: 1 } }), buildChoice("building"));
    expect([ceilings.length, slabs.map(({ name }) => name)]).toEqual([1, ["Стеля: кімната 1", "Стеля: кімната 1"]]);
  });

  it("надворі, на прохання майстра й без стін її немає", () => {
    for (const { slabs, inside } of [convert(cellar(), buildChoice("outdoors")), convert(cellar(), buildChoice("dungeon", { hasCeiling: false })), convert(buildScene(), buildChoice("dungeon")), convert(buildScene(), buildChoice("building"))]) {
      expect([slabs, inside]).toEqual([[], []]);
    }
  });
});

describe("смолоскипи в кімнатах без світла", () => {
  it.each(["dungeon", "cave", "building"] as const)("%s: висять у кожній кімнаті, обличчям від стіни, далі метра від дверей", (place) => {
    const { lamps, walls } = convert(cellar(), buildChoice(place));
    expect(lamps.every(({ style }) => style === "torch")).toBe(true);
    const border = placeOnMap(0.6, 0).x;
    expect(lamps.some(({ at }) => at[0] < border - 200) && lamps.some(({ at }) => at[0] > border + 200)).toBe(true);
    for (const lamp of lamps) {
      const wall = walls.find((one) => isBeforeFace(one, lamp) && Math.abs(rotateFlat(lamp.at[0] - one.at[0], lamp.at[2] - one.at[2], -one.yaw).x) < one.size[0] / 2)!;
      const back = rotateFlat(0, 1, lamp.yaw - wall.yaw);
      expect(Math.sign(back.z)).toBe(-Math.sign(findSide(wall, lamp)));
      const along = rotateFlat(lamp.at[0] - wall.at[0], lamp.at[2] - wall.at[2], -wall.yaw).x;
      expect(wall.openings.every(({ at, width }) => Math.abs(along - at) > width / 2 + 1000)).toBe(true);
    }
  });

  it("в одній кімнаті стоять не ближче 8 м один від одного", () => {
    const { lamps } = convert(buildDark({ walls: [buildDrawnWall([0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95], [0.05, 0.05])] }), buildChoice("dungeon"));
    expect(lamps.length).toBeGreaterThan(4);
    expect(lamps.every((lamp, index) => lamps.slice(index + 1).every(({ at }) => Math.hypot(at[0] - lamp.at[0], at[2] - lamp.at[2]) >= 8000))).toBe(true);
  });

  it("на стіні між кімнатою й породою висять з боку кімнати: ні вузький проміжок, ні замкнена порожнина світла не мають", () => {
    const [outer, inner] = [[0.05, 0.05, 0.95, 0.95], [0.1, 0.15, 0.6, 0.85]];
    const drawBox = ([left, top, right, bottom]: number[]) => buildDrawnWall([left, top], [right, top], [right, bottom], [left, bottom], [left, top]);
    const { lamps } = convert(buildDark({ walls: [drawBox(outer), drawBox(inner), buildDrawnWall([0.7, 0.05], [0.7, 0.95])], heroes: [{ x: 0.3, y: 0.5 }, { x: 0.8, y: 0.5 }] }), buildChoice("dungeon"));
    const isInside = ({ at }: LightNode, [left, top, right, bottom]: number[]) => {
      const [low, high] = [placeOnMap(left, top), placeOnMap(right, bottom)];
      return at[0] > low.x && at[0] < high.x && at[2] > low.z && at[2] < high.z;
    };
    expect(lamps.length).toBeGreaterThan(3);
    expect(lamps.filter((lamp) => !isInside(lamp, inner) && !isInside(lamp, [0.7, 0.05, 0.95, 0.95]))).toEqual([]);
  });

  it("двері в проміжок не роблять його місцем для смолоскипа: там не розминутися", () => {
    const { lamps } = convert(buildDark({ walls: [
      buildDrawnWall([0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95], [0.05, 0.05]),
      buildDrawnWall([0.1, 0.45], [0.1, 0.15], [0.9, 0.15], [0.9, 0.85], [0.1, 0.85], [0.1, 0.55]), buildLine("door", [0.1, 0.45], [0.1, 0.55]),
    ] }), buildChoice("dungeon"));
    const [low, high] = [placeOnMap(0.1, 0.15), placeOnMap(0.9, 0.85)];
    expect(lamps.length).toBeGreaterThan(3);
    expect(lamps.filter(({ at: [x, , z] }) => x < low.x || x > high.x || z < low.z || z > high.z)).toEqual([]);
  });

  it("порожню кімнату, відкриту назовні, судимо за дверима мапи: з ними вона порода, без них печера", () => {
    const nook = buildDrawnWall([0.28, 0.8], [0.05, 0.8], [0.05, 0.2], [0.55, 0.2], [0.55, 0.8], [0.35, 0.8]);
    const house = buildDrawnWall([0.65, 0.55], [0.65, 0.8], [0.95, 0.8], [0.95, 0.2], [0.65, 0.2], [0.65, 0.45]);
    const hasLight = (way: ReturnType<typeof buildLine> | ReturnType<typeof buildDrawnWall>, heroes: FlatScene["heroes"]) => {
      const { lamps } = convert(buildDark({ walls: [nook, house, way], heroes }), buildChoice("cave"));
      return [lamps.some(({ at }) => at[0] < placeOnMap(0.55, 0).x), lamps.some(({ at }) => at[0] > placeOnMap(0.65, 0).x)];
    };
    const [door, wall] = [buildLine("door", [0.65, 0.45], [0.65, 0.55]), buildDrawnWall([0.65, 0.45], [0.65, 0.55])];
    expect(hasLight(door, [])).toEqual([false, true]);
    expect(hasLight(door, [{ x: 0.3, y: 0.5 }])).toEqual([true, true]);
    expect(hasLight(wall, [{ x: 0.8, y: 0.5 }])).toEqual([true, true]);
  });

  it("порожнину без дверей завбільшки з кімнату названо; щілину, тісний закуток і місце з героєм — ні", () => {
    const house = [buildDrawnWall([0.65, 0.45], [0.65, 0.2], [0.95, 0.2], [0.95, 0.8], [0.65, 0.8], [0.65, 0.55]), buildLine("door", [0.65, 0.45], [0.65, 0.55])];
    /// Мішок, відкритий на південь: ширина й глибина в міліметрах.
    const listRows = (width: number, depth: number, patch: Partial<FlatScene> = {}, choice: Partial<FlatChoice> = {}) => {
      const [left, right, bottom, lip] = [0.05, 0.05 + width / INN.width, 0.1 + depth / INN.depth, width / INN.width / 4];
      const nook = buildDrawnWall([left + lip, bottom], [left, bottom], [left, 0.1], [right, 0.1], [right, bottom], [right - lip, bottom]);
      return convert(buildDark({ walls: [nook, ...house], ...patch }), buildChoice("dungeon", choice)).todos.filter((row) => row.startsWith("Темні місця")).map((row) => row.replace(/ На мапі: .*/, ""));
    };
    const row = "Темні місця без дверей: 1. Якщо це кімнати, додайте там світло в редакторі.";
    expect(listRows(9000, 7000)).toEqual([row]);
    expect(listRows(3300, 3300)).toEqual([row]);
    const sealed = buildDrawnWall([0.05, 0.1], [0.35, 0.1], [0.35, 0.6], [0.05, 0.6], [0.05, 0.1]);
    expect(listRows(0, 0, { walls: [sealed, ...house] })).toEqual([row]);
    const hall = buildDrawnWall([0.05, 0.05], [0.95, 0.05], [0.95, 0.95], [0.05, 0.95], [0.05, 0.05]);
    const closet = buildDrawnWall([0.4, 0.4], [0.6, 0.4], [0.6, 0.6], [0.4, 0.6], [0.4, 0.4]);
    expect(listRows(0, 0, { walls: [hall, closet], heroes: [{ x: 0.2, y: 0.5 }] })).toEqual([row]);
    expect(listRows(1400, 11_000)).toEqual([]);
    expect(listRows(2300, 2300)).toEqual([]);
    expect(listRows(9000, 7000, { heroes: [{ x: 0.15, y: 0.3 }] })).toEqual([]);
    expect(listRows(9000, 7000, { lighting: "off" }, { place: "building", hasCeiling: false })).toEqual([]);
    expect(listRows(9000, 7000, { lights: [buildLight(0.8, 0.5, { isOn: false })] }, { hasTorches: false })).toEqual([]);
  });

  it("місце без стелі названо частиною мапи, однакові полічено, а номер стелі його заступає", () => {
    const buildCell = (x: number, y: number) => buildDrawnWall([x - 0.06, y - 0.12], [x + 0.06, y - 0.12], [x + 0.06, y + 0.12], [x - 0.06, y + 0.12], [x - 0.06, y - 0.12]);
    const cells = [[0.8, 0.85], [0.2, 0.85], [0.25, 0.15], [0.08, 0.15], [0.5, 0.15]].map(([x, y]) => buildCell(x, y));
    const nameDark = (place: FlatChoice["place"]) => convert(buildDark({ walls: cells, heroes: [{ x: 0.2, y: 0.85 }], lights: [buildLight(0.2, 0.85)] }), buildChoice(place, { hasTorches: false })).todos.filter((row) => row.startsWith("Темні місця")).map((row) => row.replace(/^.*редакторі\. /, ""));
    expect(nameDark("dungeon")).toEqual(["На мапі: угорі ліворуч (2), угорі, унизу праворуч."]);
    expect(nameDark("cave")).toEqual(nameDark("dungeon"));
    expect(nameDark("building")).toEqual([expect.stringMatching(/^Номери з назв стель: \d, \d, \d, \d\.$/)]);
  });

  it("висять лише в кімнатах без лампи майстра; вимкнена лампа не рахується, відкрита назовні кімната теж кімната", () => {
    /// Три кімнати поруч із дверима між ними, у першій немає південної стіни.
    const drawRooms = (lights: FlatScene["lights"]) => buildDark({ lights, walls: [
      buildDrawnWall([0.05, 0.8], [0.05, 0.2], [0.95, 0.2], [0.95, 0.8], [0.35, 0.8]), ...[0.35, 0.65].flatMap((x) => [buildDrawnWall([x, 0.2], [x, 0.45]), buildLine("door", [x, 0.45], [x, 0.55]), buildDrawnWall([x, 0.55], [x, 0.8])]),
    ] });
    const count = (lights: FlatScene["lights"], hasTorches: boolean) => {
      const { lamps, todos } = convert(drawRooms(lights), buildChoice("dungeon", { hasTorches }));
      const torches = lamps.filter(({ style }) => style === "torch");
      const [first, second] = [placeOnMap(0.35, 0).x, placeOnMap(0.65, 0).x];
      return { rooms: [torches.some(({ at }) => at[0] < first), torches.some(({ at }) => at[0] > first && at[0] < second), torches.some(({ at }) => at[0] > second)], todos };
    };
    const [open, middle] = [buildLight(0.2, 0.5, { dimFeet: 10 }), buildLight(0.5, 0.5, { dimFeet: 10 })];
    const row = "Кімнати без світла: 2. Додайте світло в редакторі або створіть сцену ще раз зі смолоскипами. На мапі: ліворуч, праворуч.";
    expect(count([middle], false)).toEqual({ rooms: [false, false, false], todos: [row] });
    expect(count([middle], true)).toEqual({ rooms: [true, false, true], todos: [] });
    expect(count([open], true)).toEqual({ rooms: [false, true, true], todos: [] });
    expect(count([middle, { ...open, isOn: false }], true)).toEqual({ rooms: [true, false, true], todos: [] });
  });

  it("разом із лампами майстра їх не більше тридцяти, а кімнати, яким не вистачило, названо", () => {
    const lights = [buildLight(0.35, 0.5)];
    const crowd = convert(cellar({ lights: Array.from({ length: 30 }, () => lights[0]) }), buildChoice("dungeon"));
    expect([crowd.lamps.length, crowd.todos, crowd.leftovers]).toEqual([30, ["Кімнати без світла: 1. Додайте світло в редакторі. На мапі: праворуч."], []]);
    expect(convert(cellar({ lights, lighting: "off" }), buildChoice("building", { hasTorches: false, hasCeiling: false })).todos).toEqual([]);
  });

  it("у будівлі темні кімнати й порожнини названо номерами їхніх стель, задовгий перелік скорочено", () => {
    const choice = { hasTorches: false };
    const { slabs, todos } = convert(cellar({ lights: [buildLight(0.3, 0.5)] }), buildChoice("building", choice));
    const store = slabs.find((slab) => isCovered([slab], 0.75, 0.5))!.name;
    expect(todos).toEqual([`Кімнати без світла: 1. Додайте світло в редакторі або створіть сцену ще раз зі смолоскипами. Номери з назв стель: ${store!.split(" ").pop()}.`]);
    const shed = buildDrawnWall([0.92, 0.2], [0.99, 0.2], [0.99, 0.8], [0.92, 0.8], [0.92, 0.2]);
    const sealed = convert(cellar({ walls: [...cellar().walls, shed] }), buildChoice("building"));
    const name = sealed.slabs.find((slab) => isCovered([slab], 0.955, 0.5))!.name;
    expect(sealed.todos).toEqual([`Темні місця без дверей: 1. Якщо це кімнати, додайте там світло в редакторі. Номери з назв стель: ${name!.split(" ").pop()}.`]);
    const [crowd] = convert({ ...manyRooms(100), lights: [buildLight(0.05, 0.1)], heroes: Array.from({ length: 40 }, (_, index) => ({ x: 0.07 + (index % 8) * 0.12, y: 0.1 + Math.floor(index / 8) * 0.19 })) }, buildChoice("building", choice)).todos;
    const [, total, numbers, rest] = crowd.match(/^Кімнати без світла: (\d+)\..* Номери з назв стель: ([\d, ]+) і ще (\d+)\.$/)!;
    expect(Number(total)).toBeGreaterThanOrEqual(39);
    expect(numbers.split(", ")).toHaveLength(8);
    expect(Number(rest)).toBe(Number(total) - 8);
  });

  it("кімнату із сонцем названо місцем на мапі: стелі, а з нею й номера, у неї немає", () => {
    const { todos } = convert(cellar({ lights: [buildLight(0.3, 0.5, { sun: "zenith" }), buildLight(0.75, 0.5)] }), buildChoice("building", { hasTorches: false }));
    expect(todos).toEqual(["Кімнати без світла: 1. Додайте світло в редакторі або створіть сцену ще раз зі смолоскипами. На мапі: ліворуч."]);
  });

  it("вибір майстра й місце надворі лишають світло як є", () => {
    expect(convert(cellar(), buildChoice("dungeon", { hasTorches: false })).lamps).toEqual([]);
    expect(convert(cellar(), buildChoice("outdoors")).lamps).toEqual([]);
  });

  it("велика мапа не перевищує межі світильників", () => {
    const { lamps, todos } = convert({ ...manyRooms(100), lighting: "dark" }, buildChoice("dungeon"));
    expect(lamps).toHaveLength(30);
    expect(todos).toEqual([expect.stringMatching(/^Кімнати без світла: \d+\. Додайте світло в редакторі\. На мапі: .+\.$/)]);
    expect(convert(cellar(), buildChoice("dungeon")).todos).toEqual([]);
  });

  it("кругла кімната з коротких стін теж має світло, далі метра від дверей у сусідній стіні", () => {
    const count = 14;
    const ring = Array.from({ length: count + 1 }, (_, index): [number, number] => [0.5 + Math.cos((index / count) * 2 * Math.PI) * 0.095, 0.5 + Math.sin((index / count) * 2 * Math.PI) * 0.19]);
    const { lamps, walls } = convert(buildDark({ walls: [buildLine("door", ring[0], ring[1]), buildDrawnWall(...ring.slice(1))] }), buildChoice("dungeon"));
    const doors = walls.flatMap((wall) => wall.openings.map(({ at, width }) => ({ ...rotateFlat(at, 0, wall.yaw), wall, width })));
    expect([walls.every(({ size }) => size[0] < 1400), doors.length, lamps.length > 0]).toEqual([true, 1, true]);
    for (const { at } of lamps) for (const { x, z, wall, width } of doors) expect(Math.hypot(at[0] - wall.at[0] - x, at[2] - wall.at[2] - z)).toBeGreaterThan(width / 2 + 950);
  });
});

describe("осип печери", () => {
  it("лежить під стінами з боку печери, не біля дверей і лише в печері", () => {
    const { rubble } = convert(cave(), buildChoice("cave"));
    expect(rubble.length).toBeGreaterThan(4);
    const door = placeOnMap(0.1, 0.5);
    for (const { at, scale } of rubble) {
      expect(Math.hypot(at[0] - door.x, at[2] - door.z)).toBeGreaterThan(1200);
      expect(at[0] > door.x && at[0] < placeOnMap(0.8, 0).x && scale <= 0.5).toBe(true);
    }
    expect(convert(cave(), buildChoice("dungeon")).rubble).toEqual([]);
  });

  it("велика печера не засипана понад міру", () => {
    const { rubble } = convert(manyRooms(160), buildChoice("cave"));
    expect(rubble.length).toBeGreaterThan(15);
    expect(rubble.length).toBeLessThanOrEqual(40);
  });
});

it("без токенів герої виходять у кімнаті, де є життя, а не в найпросторішій порожнині", () => {
  const { world } = convertFlatScene(buildDark({ walls: [buildDrawnWall([0.05, 0.05], [0.65, 0.05], [0.65, 0.95], [0.05, 0.95], [0.05, 0.05]), buildDrawnWall([0.7, 0.3], [0.95, 0.3], [0.95, 0.7], [0.7, 0.7], [0.7, 0.3])], lights: [buildLight(0.8, 0.5)] }), buildChoice("dungeon"))!;
  expect(world.nodes.find((node) => node.kind === "zone" && node.use === "entrance")!.at[0]).toBeGreaterThan(placeOnMap(0.7, 0).x);
});

it("однакова сцена дає однаковий світ", () => {
  expect(convert(cave(), buildChoice("cave"))).toEqual(convert(cave(), buildChoice("cave")));
});
