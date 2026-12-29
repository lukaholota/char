import { describe, expect, it } from "vitest";
import { BRIDGE_OVERLAP_MM, buildBridge } from "@/rules/world3d/edit/bridge";
import { digCourse, planRiver, type RiverCourse } from "@/rules/world3d/edit/river-course";
import { fillRiver, finishRedig } from "@/rules/world3d/edit/river-redig";
import { dressRiverSource } from "@/rules/world3d/edit/river-source";
import { findRiverBanks } from "@/rules/world3d/edit/riverbed";
import { findGroundHeight } from "@/rules/world3d/edit/terrain-brush";
import { readCell } from "@/rules/world3d/edit/trim";
import type { BridgeNode, PropNode, TerrainNode, WaterNode, WorldNode } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";

type Height = (x: number, z: number) => number;
const buildLand = (findHeight: Height) => buildTerrainTiles({ corner: [-32000, 0, -32000], tiles: [4, 4], side: 16, cell: 1000, findHeight, findPaint: () => "grass" });
const flat = buildLand(() => 0);
const gentle: Height = (x) => x * 0.1;
const read = (tiles: readonly TerrainNode[], x: number, z: number) => findGroundHeight(tiles, x, z) ?? NaN;
const merge = (tiles: readonly TerrainNode[], dug: readonly TerrainNode[]) => tiles.map((tile) => dug.find(({ id }) => id === tile.id) ?? tile);
const listLand = (nodes: readonly WorldNode[]) => nodes.filter((node) => node.kind === "terrain");

const lay = ({ reaches, falls, yaw }: RiverCourse, tag: string): WaterNode[] => [
  ...reaches.map(({ center: [x, z], size, surface }, index): WaterNode => ({ id: `${tag}-${index}`, kind: "water", at: [x, surface, z], yaw, size: yaw % 180 ? [size[1], 1200, size[0]] : [size[0], 1200, size[1]], style: "river" })),
  ...falls.map(({ center: [x, z], bottom, width, height }, index): WaterNode => ({ id: `${tag}-fall-${index}`, kind: "water", at: [x, bottom, z], yaw, size: [width, height, 500], style: "fall" })),
];
const plan = (tiles: readonly TerrainNode[], from: [number, number], to: [number, number], y = 0) => planRiver(tiles, [], { from, to, y, above: 300, deep: 1200 });
const dig = (tiles: readonly TerrainNode[], from: [number, number], to: [number, number], y = 0) => {
  const course = plan(tiles, from, to, y);
  return { river: lay(course, "old"), land: merge(tiles, digCourse(tiles, course)) };
};
const listStrip = (from: [number, number], to: [number, number]) => {
  const points: [number, number][] = [];
  for (let x = from[0]; x <= to[0]; x += 1000) for (let z = from[1]; z <= to[1]; z += 1000) points.push([x, z]);
  return points;
};
/// Русло звивається, тож дно шукаємо впоперек усієї смуги.
const readBed = (tiles: readonly TerrainNode[], from: number, to: number) => Math.min(...listStrip([from, 0], [to, 0]).map(([x, z]) => read(tiles, x, z)));
const west = [[-14000, -31900], [-6000, 31900]] as [[number, number], [number, number]];
const layBridge = (from: [number, number, number], to: [number, number, number], extra: Partial<BridgeNode> = {}): BridgeNode => {
  const built = buildBridge({ from, to, width: 1800, style: "planks", rise: 200 }, "bridge");
  if (!built) throw new Error("міст закороткий");
  return { ...built, name: "Старий місток", group: "Дорога", ...extra };
};

describe("засипане русло", () => {
  it("на рівному врівень із берегами, і рінь на ньому знову трава", () => {
    const { river, land } = dig(flat, ...west);
    expect(readBed(land, -14000, -6000)).toBeLessThan(-900);
    const { filled } = fillRiver([...land, ...river], river[0]);
    for (const [x, z] of listStrip([-15000, -31000], [-5000, 31000])) expect(Math.abs(read(filled, x, z))).toBeLessThanOrEqual(1);
    expect(new Set(listStrip([-14500, -30500], [-5500, 30500]).map(([x, z]) => readCell(filled, x, z)?.paint))).toEqual(new Set(["grass"]));
  });

  it("на косогорі повертає схил, а не сходинку", () => {
    const slope = buildLand(gentle);
    const { river, land } = dig(slope, ...west, -1000);
    const { filled } = fillRiver([...land, ...river], river[0]);
    for (const [x, z] of listStrip([-14000, -30000], [-6000, 30000])) expect(Math.abs(read(filled, x, z) - gentle(x, z))).toBeLessThanOrEqual(2);
  });

  it("під урвищем рівняє за нижчим берегом", () => {
    const cliff = buildLand((x) => (x < -15000 ? 9000 : 0));
    const { river, land } = dig(cliff, ...west);
    const { filled } = fillRiver([...land, ...river], river[0]);
    for (const [x, z] of listStrip([-13000, -30000], [-6000, 30000])) expect(Math.abs(read(filled, x, z))).toBeLessThanOrEqual(1);
  });

  it("не чіпає того, що стало вищим за береги, і нічого поза смугою", () => {
    const { river, land } = dig(flat, ...west);
    const island = land.map((tile) => ({ ...tile, heights: [...tile.heights] }));
    const tile = island.find(({ at, cell, columns, rows }) => at[0] <= -10000 && at[0] + columns * cell > -10000 && at[2] <= 5000 && at[2] + rows * cell > 5000);
    if (!tile) throw new Error("немає ділянки");
    const spot = ((5000 - tile.at[2]) / tile.cell) * (tile.columns + 1) + (-10000 - tile.at[0]) / tile.cell;
    tile.heights[spot] = 2500;
    const { filled } = fillRiver([...island, ...river], river[0]);
    expect(read(filled, -10000, 5000)).toBe(read(island, -10000, 5000));
    for (const [x, z] of listStrip([0, -31000], [30000, 31000])) expect(read(filled, x, z)).toBe(read(land, x, z));
    expect(filled.filter((next, index) => next !== island[index]).every(({ at }) => at[0] < 0)).toBe(true);
  });

  it("інша річка, що її перетинає, лишається з водою", () => {
    const first = dig(flat, ...west);
    const other = planRiver(first.land, first.river, { from: [-31900, -3000], to: [31900, 3000], y: 0, above: 300, deep: 1200 });
    const land = merge(first.land, digCourse(first.land, other));
    const crossing = lay(other, "other");
    const { filled, rest, river } = fillRiver([...land, ...first.river, ...crossing], first.river[0]);
    expect([river.length, rest]).toEqual([first.river.length, crossing]);
    for (let x = -14000; x <= -6000; x += 500) expect(read(filled, x, 0)).toBe(read(land, x, 0));
    expect(Math.abs(read(filled, -10000, 20000))).toBeLessThanOrEqual(1);
  });

  it("кінець біля озера не засипає озера", () => {
    const lake: WaterNode = { id: "lake", kind: "water", at: [-10000, -300, 0], yaw: 0, size: [30000, 1500, 12000], style: "still" };
    const { river, land } = dig(flat, [-14000, 0], [-6000, 31900]);
    const { filled } = fillRiver([...land, lake, ...river], river[0]);
    expect(read(filled, -10000, 3000)).toBe(read(land, -10000, 3000));
    expect(Math.abs(read(filled, -10000, 20000))).toBeLessThanOrEqual(1);
  });

  it("на краю світу береться за єдиний берег, а без берегів лишає русло", () => {
    const { river, land } = dig(flat, [-31900, -31900], [-24000, 31900]);
    expect(Math.abs(read(fillRiver([...land, ...river], river[0]).filled, -28000, 0))).toBeLessThanOrEqual(1);
    const wide = dig(flat, [-31900, -31900], [31900, 31900]);
    expect(fillRiver([...wide.land, ...wide.river], wide.river[0]).filled).toEqual(wide.land);
  });

  it("річка з водоспадом прибирається вся, а сусідня така сама лишається", () => {
    const cliff = buildLand((_, z) => (z < -14000 ? 6000 : 0));
    const { river, land } = dig(cliff, [-14000, -31000], [-6000, 25000], 6000);
    const twin: WaterNode = { ...river[0], id: "twin", at: [river[0].at[0] + 20000, river[0].at[1], river[0].at[2]] };
    expect(river.map(({ style }) => style)).toEqual(["river", "river", "fall"]);
    for (const chosen of river.slice(0, 2)) expect(new Set(fillRiver([...land, twin, ...river], chosen).river)).toEqual(new Set(river));
  });

  it("те, що стояло на дні, піднімається разом із ним", () => {
    const { river, land } = dig(flat, ...west);
    const stone: PropNode = { id: "stone", kind: "prop", at: [-10000, read(land, -10000, 0), 0], yaw: 0, model: "boulder", scale: 1 };
    const { moved } = fillRiver([...land, ...river, stone], river[0]);
    expect(moved.map(({ id, at }) => [id, Math.abs(at[1]) <= 1])).toEqual([["stone", true]]);
  });
});

describe("нове русло замість старого", () => {
  const old = dig(flat, ...west);
  const east = (tiles: readonly TerrainNode[], from: [number, number] = [2000, -31900], to: [number, number] = [12000, 31900]) => plan(tiles, from, to);
  const redig = (bridge: BridgeNode, course = east) => {
    const start = fillRiver([...old.land, ...old.river, bridge], old.river[0]);
    const next = course(start.filled);
    return { next, ...finishRedig(start, next, digCourse(start.filled, next)) };
  };
  const straight = layBridge([-15000, 0, 1000], [-5000, 0, 1000]);

  it("старої води немає, старе русло засипане, нове викопане, решту землі не переписано", () => {
    const { put, remove } = redig(straight);
    const land = merge(old.land, listLand(put));
    expect(remove).toEqual(old.river.map(({ id }) => id));
    expect(Math.abs(read(land, -10000, 0))).toBeLessThanOrEqual(1);
    expect(readBed(land, 2000, 12000)).toBeLessThan(-900);
    expect(listLand(put).every((tile) => !old.land.includes(tile))).toBe(true);
  });

  it("міст іде за руслом уздовж власної лінії й стає на обидва береги", () => {
    const { put, left, next } = redig(straight);
    const bridge = put.find((node): node is BridgeNode => node.kind === "bridge");
    const land = merge(old.land, listLand(put));
    expect(left).toEqual([]);
    expect(bridge).toMatchObject({ id: "bridge", name: "Старий місток", group: "Дорога", yaw: straight.yaw, rise: 200, style: "planks" });
    expect(bridge?.at[2]).toBe(1000);
    const half = (bridge?.size[2] ?? 0) / 2 - 250;
    for (const side of [-1, 1]) {
      const x = (bridge?.at[0] ?? 0) + side * half;
      expect(Math.abs(read(land, x, 1000) - (bridge?.at[1] ?? NaN))).toBeLessThanOrEqual(1);
      expect(read(land, x, 1000)).toBeGreaterThan(next.reaches[0].surface);
    }
    expect(read(land, bridge?.at[0] ?? NaN, 1000)).toBeLessThan(-900);
  });

  it("міст, чий кінець сітка зсунула на крутий берег, теж іде за руслом", () => {
    const edge = Array.from({ length: 1000 }, (_, step) => -15000 + step * 10).find((x) => read(old.land, x, 1000) < -200) ?? NaN;
    expect(read(old.land, edge, 1000)).toBeGreaterThan(-300);
    const { put, left } = redig(layBridge([edge, 0, 1000], [-5000, 0, 1000]));
    expect([put.find(({ kind }) => kind === "bridge")?.id, left]).toEqual(["bridge", []]);
  });

  it("поки ведуть лінію, землі не показує, а міст уже на новому місці", () => {
    const start = fillRiver([...old.land, ...old.river, straight], old.river[0]);
    const { put } = finishRedig(start, east(start.filled), null);
    expect(put.map(({ kind }) => kind)).toEqual(["bridge"]);
    expect(put[0].at[0]).toBeGreaterThan(2000);
  });

  it("замкненого, піднятого над берегом і такого, якого нове русло не перетинає, не чіпає", () => {
    const away = (tiles: readonly TerrainNode[]) => plan(tiles, [2000, 10000], [31900, 16000]);
    const cases: [BridgeNode, typeof east][] = [
      [layBridge([-15000, 0, 1000], [-5000, 0, 1000], { isLocked: true }), east],
      [layBridge([-15000, 700, 1000], [-5000, 700, 1000]), east],
      [straight, away],
      [straight, (tiles) => plan(tiles, [-4000, -31900], [31000, 31900])],
    ];
    for (const [bridge, course] of cases) {
      const { put, left } = redig(bridge, course);
      expect([put.some(({ kind }) => kind === "bridge"), left]).toEqual([false, [bridge]]);
    }
  });

  it("міст, що стоїть не над цією річкою або кінцем у воді, не її справа", () => {
    for (const bridge of [layBridge([15000, 0, 1000], [25000, 0, 1000]), layBridge([-10000, 0, 1000], [-5000, 0, 1000])]) {
      const { put, left } = redig(bridge);
      expect([put.some(({ kind }) => kind === "bridge"), left]).toEqual([false, []]);
    }
  });
});

describe("нерівне русло", () => {
  const east = [[4000, -31900], [13000, 31900]] as [[number, number], [number, number]];
  const course = planRiver(flat, [], { from: east[0], to: east[1], y: 0, above: 300, deep: 1200, isUneven: true });
  const marks = Array.from({ length: 41 }, (_, index) => index * 1000 - 20000);
  const findBanks = (z: number) => findRiverBanks(course.reaches[0], z);

  it("міст стає обома кінцями на берегах і в найширшому, і в найвужчому місці", () => {
    const widths = marks.map(findBanks).map(([left, right]) => right - left);
    for (const z of [Math.max(...widths), Math.min(...widths)].map((width) => marks[widths.indexOf(width)])) {
      const { river, land } = dig(flat, ...west);
      const redig = fillRiver([...land, ...river, layBridge([-18000, 0, z], [-2000, 0, z])], river[0]);
      const { put, left } = finishRedig(redig, course, digCourse(redig.filled, course));
      const [bridge] = put.filter((node) => node.kind === "bridge");
      const half = bridge.size[2] / 2 - BRIDGE_OVERLAP_MM;
      const banks = findBanks(z);
      expect(left).toEqual([]);
      /// Старий міст заходив на кожен берег далі за три метри, новий заходить рівно на стільки.
      for (const margin of [banks[0] - bridge.at[0] + half, bridge.at[0] + half - banks[1]]) expect(Math.abs(margin - 3000)).toBeLessThanOrEqual(150);
    }
  });

  it("старий витік іде разом зі старою річкою, а посунутий валун лишається й піднімається з засипаним дном", () => {
    const line = [[-14000, -20000], [-6000, 20000]] as [[number, number], [number, number]];
    const { river: [bare], land } = dig(flat, ...line);
    const water: WaterNode = { ...bare, group: "Річка" };
    let count = 0;
    const [lid, ...stones] = dressRiverSource(land, [], plan(flat, ...line), false, () => `stone-${(count += 1)}`, { group: "Річка" });
    const moved: PropNode = { ...lid, at: [water.at[0], read(land, water.at[0], 0), 0] };
    const redig = fillRiver([...land, water, ...stones, moved], water);
    const { put, remove } = finishRedig(redig, course, digCourse(redig.filled, course));
    expect(stones.length).toBeGreaterThan(3);
    expect(remove).toEqual([water.id, ...stones.map(({ id }) => id)]);
    expect(put.filter(({ kind }) => kind === "prop").map(({ id }) => id)).toEqual([lid.id]);
  });
});
