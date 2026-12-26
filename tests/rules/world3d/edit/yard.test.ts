import { describe, expect, it } from "vitest";
import { findGap, findNodeBox, isPointInBox } from "@/rules/world3d/edit/node-box";
import { findAwayFromOutline } from "@/rules/world3d/edit/terrain-brush";
import { readCell } from "@/rules/world3d/edit/trim";
import { dressYard, listFootprint, listOuterWalls, YARD_NAME } from "@/rules/world3d/edit/yard";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findWorldPath } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { PropNode, TerrainNode, TerrainPaint, WallNode, WorldNode, ZoneNode } from "@/rules/world3d/nodes";
import { findPropSpec } from "@/rules/world3d/props";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { buildTestSlab, buildTestWall, createIds } from "./helpers";

type FindPaint = (x: number, z: number) => TerrainPaint;
const buildLand = (findPaint: FindPaint = () => "grass", findHeight: (x: number, z: number) => number = () => 0) => buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [4, 4], side: 16, cell: 1000, findHeight, findPaint });
const buildSide = (id: string, patch: Partial<WallNode>) => buildTestWall(id, { size: [8000, 3000, 300], group: "Хата", ...patch });
const door = { id: "d", kind: "door" as const, at: 0, width: 1200, height: 2200, sill: 0 };
const windowAt = (at: number) => ({ id: `w${at}`, kind: "window" as const, at, width: 1200, height: 1200, sill: 900 });
const house: WorldNode[] = [
  buildSide("front", { openings: [door, windowAt(-2800), windowAt(2800)] }), buildSide("back", { at: [0, 0, -6000] }),
  buildSide("left", { at: [-4000, 0, -3000], yaw: 90, size: [6000, 3000, 300], openings: [windowAt(0)] }), buildSide("right", { at: [4000, 0, -3000], yaw: 90, size: [6000, 3000, 300] }),
  buildTestSlab("floor", { at: [0, 60, -3000], size: [8000, 200, 6000], group: "Хата" }),
];
const dressAll = (seed: number, extra: WorldNode[] = [], land: TerrainNode[] = buildLand(), home = house) => dressYard([...land, ...home, ...extra], "Хата", seed, createIds());
const dress = (...input: Parameters<typeof dressAll>) => dressAll(...input).yard;
const listSpots = (nodes: readonly PropNode[]) => nodes.flatMap((node) => listFootprint(findNodeBox(node)));
const listModels = (nodes: readonly PropNode[]) => [...new Set(nodes.map(({ model }) => model))].sort();
const isFence = ({ model }: PropNode) => ["fence", "poleFence"].includes(model);
const listThings = (yard: readonly PropNode[]) => yard.filter((node) => !isFence(node) && !["wicketGate", "gardenBed"].includes(node.model));
const findGate = (yard: readonly PropNode[]) => { const gates = yard.filter(({ model }) => model === "wicketGate"); expect(gates).toHaveLength(1); return gates[0]; };
/// Найменше створіння з двору на волю: крізь хвіртку і коли хвіртку забито.
function listWaysOut(nodes: readonly WorldNode[], yard: readonly PropNode[], goal: [number, number, number]) {
  const gate = findGate(yard);
  const from: [number, number, number] = [gate.at[0], 0, gate.at[2] - 900];
  const canGo = (all: readonly WorldNode[]) => findWorldPath(buildWorldSpace(all), { from, goal, body: findActorBody("TINY"), mode: "walk" }).ok;
  return { open: canGo([...nodes, ...yard]), shut: canGo([...nodes, ...yard.map((node) => (node === gate ? { ...node, model: "fence" } : node))]) };
}
const CLOSED = { open: true, shut: false };
/// Наскільки загорожа відступає від дому: спереду і збоку.
const findReach = (yard: readonly PropNode[]) => { const fence = yard.filter(isFence); return [Math.max(...fence.map(({ at }) => at[2])), Math.max(...fence.map(({ at }) => Math.abs(at[0]) - 4000))]; };
const SEEDS = [0, 1, 2, 3, 4, 5];

describe("замкнений двір довкола хати", () => {
  it.each(SEEDS)("seed %i: з двору виходять лише крізь хвіртку, а тин стоїть за 3–6 м від стін", (seed) => {
    const yard = dress(seed);
    expect(listWaysOut([...buildLand(), ...house], yard, [0, 0, 16_000])).toEqual(CLOSED);
    for (const away of findReach(yard)) { expect(away).toBeGreaterThanOrEqual(3000); expect(away).toBeLessThanOrEqual(6000); }
  });

  it.each(SEEDS)("seed %i: пʼять–девʼять речей лежать купками біля дверей і під стіною", (seed) => {
    const things = listThings(dress(seed));
    expect(things.length).toBeGreaterThanOrEqual(5);
    expect(things.length).toBeLessThanOrEqual(9);
    const walls = house.filter(({ kind }) => kind === "wall").map(findNodeBox);
    for (const { at: [x, , z], id } of things) {
      expect(walls.some((box) => isPointInBox(box, x, z, 2500))).toBe(true);
      expect(things.some((other) => other.id !== id && Math.hypot(other.at[0] - x, other.at[2] - z) < 3000)).toBe(true);
    }
  });

  it.each(SEEDS)("seed %i: речі стоять на землі своєї групи й не залазять одна в одну чи в дім", (seed) => {
    const yard = dress(seed);
    for (const node of yard) {
      expect([node.group, node.name, node.at[1]]).toEqual(["Хата", YARD_NAME, 0]);
      const others = [...house, ...yard.filter((other) => other !== node && !(isFence(node) && isFence(other)))].map(findNodeBox);
      expect(listFootprint(findNodeBox(node)).filter(([x, z]) => others.some((box) => isPointInBox(box, x, z, -90)))).toEqual([]);
    }
  });

  it("дрова не стоять у бочці: сорок дворів поспіль речі не заходять одна в одну", () => {
    for (let seed = 0; seed < 40; seed += 1) {
      const boxes = listThings(dress(seed)).map(findNodeBox);
      boxes.forEach((box, index) => boxes.slice(index + 1).forEach((other) => expect(findGap(box, other)).toBeGreaterThanOrEqual(0)));
    }
  }, 20_000);

  it("сусідні двори різні, а те саме зерно дає той самий", () => {
    expect(new Set([0, 1, 2].map((seed) => listModels(dress(seed)).join())).size).toBe(3);
    expect(dress(0)).not.toEqual(dress(3));
    expect(dress(4)).toEqual(dress(4));
  });

  it("перед дверима вільно, а високе не затуляє вікон", () => {
    for (const seed of SEEDS) {
      const yard = dress(seed);
      const things = yard.filter((node) => !isFence(node) && node.model !== "wicketGate");
      expect(listSpots(things).filter(([x, z]) => Math.abs(x) < 700 && z > 0 && z < 2000)).toEqual([]);
      const tall = things.filter(({ model }) => (findPropSpec(model)?.size[1] ?? 0) > 900);
      expect(listSpots(tall).filter(([x, z]) => z > 0 && z < 1500 && Math.abs(Math.abs(x) - 2800) < 600)).toEqual([]);
    }
  });
});

describe("двір, якому тісно", () => {
  const findPlace = (kind: "вулиця" | "вода" | "сусід"): { land: TerrainNode[]; extra: WorldNode[]; isTaken: (x: number, z: number) => boolean } => {
    if (kind === "вулиця") { const isTaken = (_: number, z: number) => z > 3200 && z < 7200; return { land: buildLand((x, z) => (isTaken(x, z) ? "earth" : "grass")), extra: [], isTaken }; }
    if (kind === "вода") {
      /// Мілина: самим схилом берег двору не зупинить.
      const land = buildLand(undefined, (x) => (x > 7500 ? -300 : 0));
      return { land, extra: [{ id: "pond", kind: "water", at: [12_000, -100, -3000], yaw: 0, size: [10_000, 600, 40_000], style: "still" }], isTaken: (x, z) => x > 7000 && (readCell(land, x, z)?.height ?? 0) < -100 };
    }
    return { land: buildLand(), extra: [buildTestWall("near", { at: [-8000, 0, -3000], yaw: 90, size: [9000, 3000, 300] })], isTaken: (x) => x > -8150 && x < -7850 };
  };

  it.each(["вулиця", "вода", "сусід"] as const)("%s поруч: двір коротшає, а не рветься", (kind) => {
    const { land, extra, isTaken } = findPlace(kind);
    for (const seed of SEEDS) {
      const { trails, yard } = dressAll(seed, extra, land);
      expect(listWaysOut([...land.map((tile) => trails.find(({ id }) => id === tile.id) ?? tile), ...house, ...extra], yard, [0, 0, 16_000])).toEqual(CLOSED);
      expect(listSpots(yard.filter(isFence)).filter(([x, z]) => isTaken(x, z))).toEqual([]);
      expect(listThings(yard).length).toBeGreaterThanOrEqual(5);
    }
  });

  it("вулиця під самим порогом чи круча довкола — без тину, а не його уламки", () => {
    const street = buildLand((_, z) => (z > 1200 ? "earth" : "grass"));
    for (const seed of SEEDS) for (const land of [street, buildLand(undefined, (x) => x * 0.8)]) expect(dress(seed, [], land).filter((node) => isFence(node) || node.model === "wicketGate")).toEqual([]);
  });

  it("чужої криниці й витоптаного не займає", () => {
    const land = buildLand((x) => (Math.abs(x - 6500) < 1000 ? "earth" : "grass"));
    const well: PropNode = { id: "well", kind: "prop", model: "well", at: [-3000, 0, 4300], yaw: 0, scale: 1 };
    for (const seed of SEEDS) {
      const spots = listSpots(dress(seed, [well], land));
      expect(spots.filter(([x, z]) => readCell(land, x, z)?.paint === "earth")).toEqual([]);
      expect(spots.filter(([x, z]) => isPointInBox(findNodeBox(well), x, z))).toEqual([]);
    }
  });

  it("на снігу, де стежка не лягає, речі під крилом хати не стають між дверима й хвірткою", () => {
    const wing: WorldNode[] = [buildSide("wing", { at: [1600, 0, 2000], yaw: 90, size: [4000, 3000, 300] }), buildSide("end", { at: [2800, 0, 4000], size: [2400, 3000, 300] }), buildSide("far", { at: [4000, 0, 2000], yaw: 90, size: [4000, 3000, 300] }), buildTestSlab("wing-floor", { at: [2800, 60, 2000], size: [2400, 200, 4000], group: "Хата" })];
    const snow = buildLand(() => "snow");
    for (const seed of SEEDS) {
      const yard = dress(seed, wing, snow);
      const [gateX, , gateZ] = findGate(yard).at;
      expect(listSpots(listThings(yard)).filter(([x, z]) => findAwayFromOutline([[0, 0], [gateX, gateZ]], x, z) < 750)).toEqual([]);
    }
  });

  it("стежку від других дверей речі не займають", () => {
    const land = buildLand((_, z) => (Math.abs(z) > 14_000 ? "earth" : "grass"));
    const home = house.map((node) => (node.id === "back" && node.kind === "wall" ? { ...node, openings: [{ ...door, id: "yard-door" }] } : node));
    for (const seed of SEEDS) {
      const { trails, yard } = dressAll(seed, [], land, home);
      expect(trails.length).toBeGreaterThan(0);
      expect(listSpots(listThings(yard)).filter(([x, z]) => readCell(trails, x, z)?.isTrodden)).toEqual([]);
    }
  });

  it("повторний двір знову замкнений, і хвіртка стоїть на вже протоптаній стежці", () => {
    const street = buildLand((_, z) => (z > 10_000 && z < 14_000 ? "earth" : "grass"));
    const { trails } = dressAll(0, [], street);
    const land = street.map((tile) => trails.find(({ id }) => id === tile.id) ?? tile);
    for (const seed of SEEDS) {
      const yard = dress(seed, [], land);
      expect(listWaysOut([...land, ...house], yard, [0, 0, 16_000])).toEqual(CLOSED);
      const [x, , z] = findGate(yard).at;
      expect([-600, 0, 600].some((step) => readCell(land, x + step, z)?.isTrodden)).toBe(true);
    }
  });

  it("без дверей чи без землі двору немає", () => {
    expect(dress(0, [], buildLand(), house.map((node) => (node.kind === "wall" ? { ...node, openings: [] } : node)))).toEqual([]);
    expect(dressYard(house, "Хата", 0, createIds()).yard).toEqual([]);
    expect(dressYard(buildLand(), "Хата", 0, createIds())).toEqual({ trails: [], yard: [] });
  });

  it("зовнішній бік стіни знаходить і без підлоги, а перегородку між кімнатами пропускає", () => {
    const zone: ZoneNode = { id: "zone", kind: "zone", at: [0, 0, -3000], yaw: 0, size: [8000, 3000, 6000], use: "interior", group: "Хата" };
    const inner = buildSide("inner", { at: [0, 0, -3000] });
    const walls = listOuterWalls([...house.filter(({ kind }) => kind === "wall"), zone, inner], "Хата");
    expect(walls.map(({ wall, yaw, turn }) => [wall.id, yaw, turn])).toEqual([["front", 0, 1], ["back", 180, -1], ["left", 270, -1], ["right", 90, 1]]);
  });
});
