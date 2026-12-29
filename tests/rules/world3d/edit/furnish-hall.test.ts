import { describe, expect, it } from "vitest";
import { furnishHall, PASSAGE_MM, WALL_GAP_MM, type HallPlan } from "@/rules/world3d/edit/furnish-hall";
import { findGap, findNodeBox, type NodeBox } from "@/rules/world3d/edit/node-box";
import type { LightNode, PropNode, WorldNode } from "@/rules/world3d/nodes";
import { parseWorldNode } from "@/rules/world3d/parse";
import type { PropModel } from "@/rules/world3d/props";
import { findFlatDistanceMm, placeLocal, type Vec3Mm } from "@/rules/world3d/units";
import { buildTestSlab, buildTestWall, createIds } from "./helpers";

const FLOOR = 60;
const SEEDS = Array.from({ length: 20 }, (_, seed) => seed);
const buildRoom = (width: number, depth: number, yaw = 0): WorldNode[] => {
  const door = { id: "door", kind: "door" as const, at: 0, width: 1200, sill: 0, height: 2200 };
  const sides: [number, number, number, number][] = [[0, -depth / 2, 0, width], [0, depth / 2, 180, width], [-width / 2, 0, 90, depth], [width / 2, 0, 270, depth]];
  const walls = sides.map(([x, z, turn, length], order) => buildTestWall(`wall-${order}`, { at: placeLocal([0, 0, 0], yaw, [x, 0, z]).map(Math.round) as unknown as Vec3Mm, yaw: (turn + yaw) % 360, size: [length + 300, 3000, 300], openings: order === 1 ? [door] : [] }));
  return [buildTestSlab("floor", { at: [0, FLOOR, 0], yaw, size: [width, 240, depth] }), ...walls];
};
const prop = (id: string, model: PropModel, at: Vec3Mm, yaw = 0): PropNode => ({ id, kind: "prop", model, at, yaw, scale: 1 });
const furnish = (nodes: readonly WorldNode[], patch: Partial<HallPlan> = {}) => {
  let named = 0;
  return furnishHall(nodes, { at: [0, FLOOR, 0], seed: 0, nameGroup: (name) => `${name} ${(named += 1)}`, findHook: () => null, ...patch }, createIds());
};
const fill = (nodes: readonly WorldNode[], patch: Partial<HallPlan> = {}) => {
  const hall = furnish(nodes, patch);
  if ("short" in hall) throw new Error(hall.short);
  return hall.nodes;
};
const listModels = (nodes: readonly WorldNode[]) => nodes.flatMap((node) => (node.kind === "prop" ? [node.model] : []));
const listLights = (nodes: readonly WorldNode[]) => nodes.filter((node): node is LightNode => node.kind === "light");
const countTables = (nodes: readonly WorldNode[]) => listModels(nodes).filter((model) => model === "table" || model === "roundTable").length;
/// Меблі на підлозі, вищі за килим, за групами.
const listGroups = (nodes: readonly WorldNode[]) => {
  const groups = new Map<string, NodeBox[]>();
  for (const node of nodes) if (node.kind === "prop" && node.at[1] === FLOOR && findNodeBox(node).size[1] > 150) groups.set(node.group ?? "", [...(groups.get(node.group ?? "") ?? []), findNodeBox(node)]);
  return [...groups.entries()];
};
const listCorners = ({ center, yaw, size: [width, , depth] }: NodeBox) => [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([x, z]) => placeLocal(center, yaw, [(x * width) / 2, 0, (z * depth) / 2]));
const findAway = ([x, , z]: Vec3Mm, a: Vec3Mm, b: Vec3Mm) => {
  const [dx, dz] = [b[0] - a[0], b[2] - a[2]];
  const along = Math.min(1, Math.max(0, ((x - a[0]) * dx + (z - a[2]) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(x - a[0] - along * dx, z - a[2] - along * dz);
};
/// Справжня відстань між боками: по діагоналі вона більша за просвіт уздовж осей.
const measureApart = (a: NodeBox, b: NodeBox) => {
  if (findGap(a, b) <= 0) return findGap(a, b);
  return Math.min(...[[a, b], [b, a]].flatMap(([from, to]) => listCorners(from).flatMap((corner) => listCorners(to).map((side, order, sides) => findAway(corner, side, sides[(order + 1) % 4])))));
};
const findNearest = (left: readonly NodeBox[], right: readonly NodeBox[]) => Math.min(...left.flatMap((a) => right.map((b) => measureApart(a, b))));
const HALL_ROOM = buildRoom(11900, 8800);

describe("наповнена зала", () => {
  it.each([0, 30])("зала 12 × 9 м під кутом %i має 2–3 столи із сидіннями, вогнище й шинквас", (yaw) => {
    let bars = 0;
    for (const seed of SEEDS) {
      const nodes = fill(buildRoom(11900, 8800, yaw), { seed });
      if (listModels(nodes).includes("counter")) bars += 1;
      expect([2, 3]).toContain(countTables(nodes));
      expect(listModels(nodes)).toEqual(expect.arrayContaining(["hearth"]));
      for (const [name, boxes] of listGroups(nodes)) if (name.startsWith("Стіл")) expect(boxes.length).toBeGreaterThanOrEqual(3);
      for (const node of nodes) expect(parseWorldNode(node)).toEqual(node);
    }
    expect(bars).toBeGreaterThan(15);
  });
  it("між гуртами й перед дверима вільно 1,5 м, а стіни ніхто не торкається", () => {
    const door: NodeBox = { center: [0, 0, 4400], size: [1200, 0, 300], yaw: 0 };
    const walls = HALL_ROOM.filter(({ kind }) => kind === "wall").map(findNodeBox);
    for (const seed of SEEDS) {
      const groups = listGroups(fill(HALL_ROOM, { seed }));
      groups.forEach(([name, boxes], order) => {
        for (const [, others] of groups.slice(order + 1)) expect(findNearest(boxes, others)).toBeGreaterThanOrEqual(PASSAGE_MM - 5);
        expect(findNearest(boxes, [door])).toBeGreaterThanOrEqual(PASSAGE_MM - 5);
        expect(findNearest(boxes, walls)).toBeGreaterThanOrEqual(name.startsWith("Стіл") ? WALL_GAP_MM - 5 : -1);
      });
    }
  });
  it.each([[11900, 8800], [14000, 10000]])("у залі %i × %i однаково накритих столів немає", (width, depth) => {
    for (const seed of SEEDS.slice(0, 8)) {
      const groups = new Map<string, PropModel[]>();
      for (const node of fill(buildRoom(width, depth), { seed })) if (node.kind === "prop" && node.group?.startsWith("Стіл")) groups.set(node.group, [...(groups.get(node.group) ?? []), node.model]);
      expect(groups.size).toBeGreaterThan(1);
      expect(new Set([...groups.values()].map((models) => models.filter((model) => model !== "candlestick").sort().join())).size).toBe(groups.size);
    }
  });
  it("те саме зерно з будь-якого місця кімнати дає те саме, інше зерно — іншу розстановку", () => {
    expect(fill(HALL_ROOM, { at: [3100, FLOOR, -2050] })).toEqual(fill(HALL_ROOM));
    expect(fill(HALL_ROOM, { seed: 1 })).not.toEqual(fill(HALL_ROOM));
  });
  it("наявне вогнище й шинквас не дублюються, а меблі ведучого обходяться", () => {
    const own = [prop("own-hearth", "hearth", [5150, FLOOR, -2000], 270), prop("own-counter", "counter", [-3300, FLOOR, -2600]), prop("own-chest", "chest", [500, FLOOR, 500]), prop("own-rug", "rug", [2500, FLOOR, -2000])];
    for (const seed of SEEDS) {
      const nodes = fill([...HALL_ROOM, ...own], { seed });
      expect(listModels(nodes)).not.toContain("hearth");
      expect(listModels(nodes)).not.toContain("counter");
      expect(findNearest(listGroups(nodes).flatMap(([, boxes]) => boxes), own.slice(0, 3).map(findNodeBox))).toBeGreaterThanOrEqual(PASSAGE_MM - 5);
    }
  });
  it("кожен стіл має рівно одне світло, слабше за вогнище вчетверо", () => {
    for (const findHook of [() => null, ([x, y, z]: Vec3Mm): Vec3Mm => [x, y + 2300, z]]) for (const seed of SEEDS) {
      const nodes = fill(HALL_ROOM, { seed, findHook });
      const hearth = listLights(nodes).find(({ style }) => style === "hearth");
      const others = listLights(nodes).filter((light) => light !== hearth);
      expect(others).toHaveLength(countTables(nodes));
      expect(new Set(others.map(({ group }) => group)).size).toBe(others.length);
      for (const { power } of others) expect(power * 4).toBeLessThan(hearth?.power ?? 0);
    }
  });
  it("ліхтар висить на гаку, без гака на столі стоїть свічка, а під горілим світлом нічого не додається", () => {
    const table = fill(buildRoom(6500, 6000), { findHook: ([x, , z]) => [x, 2360, z] });
    expect(listLights(table).map(({ style, at }) => [style, at[1]])).toEqual([["lantern", 2360]]);
    const candle = fill(buildRoom(6500, 6000)).find((node) => node.kind === "prop" && node.model === "candlestick");
    expect(candle?.at[1]).toBeGreaterThan(FLOOR + 600);
    const lamp: LightNode = { id: "lamp", kind: "light", at: [0, 2300, 0], yaw: 0, style: "lantern", color: 0xffffff, power: 60, reach: 9000 };
    expect(listLights(fill([...buildRoom(6500, 6000), lamp]))).toEqual([]);
  });
  it("бійниця меблям не заважає, як і вікно, а крізь арку ходять", () => {
    const pierce = (kind: "window" | "arch", sill: number) => HALL_ROOM.map((node) => (node.kind === "wall" ? { ...node, openings: [...node.openings, ...[-3000, 3000].map((at) => ({ id: `hole-${at}`, kind, at, width: 350, height: 1200, sill }))] } : node));
    const listHalls = (nodes: readonly WorldNode[]) => SEEDS.map((seed) => fill(nodes, { seed }));
    expect(listHalls(pierce("arch", 1200))).toEqual(listHalls(pierce("window", 1200)));
    expect(listHalls(pierce("arch", 0))).not.toEqual(listHalls(pierce("window", 1200)));
  });

  it("вогнище й шинквас стоять спиною до суцільної стіни", () => {
    const nodes = fill(HALL_ROOM);
    const walls = HALL_ROOM.filter(({ kind }) => kind === "wall").map(findNodeBox);
    for (const node of nodes) if (node.kind === "prop" && ["hearth", "kegRack", "cupboard"].includes(node.model)) {
      const behind = placeLocal(node.at, node.yaw, [0, 0, 500]);
      expect(Math.min(...walls.map((wall) => findGap({ center: behind, size: [10, 0, 10], yaw: 0 }, wall)))).toBeLessThan(0);
      expect(findFlatDistanceMm(node.at, [0, 0, 4400])).toBeGreaterThan(3000);
    }
  });
  it.each([[6096, 4572, 1], [8000, 6000, 1], [9000, 7000, 2], [14000, 10000, 3]])("кімната %i × %i без столу не лишається: щонайменше %i", (width, depth, least) => {
    for (const seed of SEEDS.slice(0, 6)) {
      const nodes = fill(buildRoom(width, depth), { seed });
      expect(countTables(nodes)).toBeGreaterThanOrEqual(least);
      expect(listModels(nodes).includes("counter")).toBe(least > 2);
    }
  });
  it.each([[8000, 6000], [6000, 8000], [9000, 7000], [10000, 6000]])("зала %i × %i має щонайменше два гурти столів на будь-якому зерні", (width, depth) => {
    for (const seed of SEEDS) {
      const groups = listGroups(fill(buildRoom(width + 300, depth + 300), { seed }));
      const tables = groups.filter(([name]) => name.startsWith("Стіл")).map(([, boxes]) => boxes);
      expect(tables.length).toBeGreaterThanOrEqual(2);
      expect(findNearest(tables[0], tables[1])).toBeGreaterThanOrEqual(PASSAGE_MM - 5);
    }
  });
  it("сидіння столів не стоять на килимі перед вогнищем", () => {
    for (const seed of SEEDS) {
      const nodes = fill(HALL_ROOM, { seed });
      const rugs = nodes.filter((node) => node.kind === "prop" && node.model === "rug" && node.group?.startsWith("Вогнище")).map(findNodeBox);
      const tables = listGroups(nodes).filter(([name]) => name.startsWith("Стіл")).flatMap(([, boxes]) => boxes);
      expect(rugs.length).toBeGreaterThan(0);
      expect(findNearest(tables, rugs)).toBeGreaterThanOrEqual(600);
    }
  });
  it("поверх лягає в позначки всіх речей", () => {
    for (const node of fill(HALL_ROOM, { level: "level-1" })) expect(node.level).toBe("level-1");
  });
});

describe("коли залу не наповнити", () => {
  it("просто неба, за розірваною стіною й у самій стіні кімнати немає", () => {
    for (const nodes of [[], HALL_ROOM.slice(0, 4)]) expect(furnish(nodes)).toMatchObject({ short: "Тут немає кімнати" });
    expect(furnish(HALL_ROOM, { at: [0, FLOOR, -4400] })).toMatchObject({ short: "Тут немає кімнати" });
  });
  it("у комірчині тісно, а повній залі більше столів не треба", () => {
    expect(furnish(buildRoom(3000, 3000))).toMatchObject({ short: "Тісно для столу" });
    const tables = [[-3500, 2000], [3500, 2000], [0, -2000]].map(([x, z], order) => prop(`table-${order}`, "table", [x, FLOOR, z]));
    const packed = [...HALL_ROOM, ...tables, prop("own-hearth", "hearth", [5150, FLOOR, -2000], 270), prop("own-counter", "counter", [-4000, FLOOR, -2600])];
    expect(furnish(packed)).toMatchObject({ short: "Зала вже повна" });
  });
  it("стіни іншого поверху не рахуються, а проріз у підлозі обходять", () => {
    const upper = HALL_ROOM.map((node) => ({ ...node, id: `up-${node.id}`, at: [node.at[0], node.at[1] + 3000, node.at[2]] as const }));
    expect(furnish(upper)).toMatchObject({ short: "Тут немає кімнати" });
    const hole = { id: "hole", x: 0, z: 0, w: 1500, d: 2500 };
    const nodes = [{ ...HALL_ROOM[0], holes: [hole] } as WorldNode, ...HALL_ROOM.slice(1)];
    for (const seed of SEEDS) expect(findNearest(listGroups(fill(nodes, { seed })).flatMap(([, boxes]) => boxes), [{ center: [0, FLOOR, 0], size: [1500, 0, 2500], yaw: 0 }])).toBeGreaterThanOrEqual(PASSAGE_MM - 5);
  });
});
