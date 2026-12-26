import { describe, expect, it } from "vitest";
import { isTree, listBuildings } from "@/rules/world3d/edit/scatter";
import { findGroundHeight, paintTerrain } from "@/rules/world3d/edit/terrain-brush";
import { findClearingDepth, isTrail, plantThicket, type ThicketPlan } from "@/rules/world3d/edit/thicket";
import type { PropNode, TerrainNode, TerrainPaint } from "@/rules/world3d/nodes";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { buildTestWall, createIds } from "./helpers";

const SEEDS = Array.from({ length: 30 }, (_, index) => index + 1);
const plan: ThicketPlan = { dabs: [[0, 0, 0], [0, 0, 20_000], [0, 0, 40_000]], radius: 6000, density: 12, models: ["oak", "birch", "bush"], seed: 5, group: "Рослини", findGround: () => 0, standing: [] };
const grow = (change: Partial<ThicketPlan> = {}) => plantThicket({ ...plan, ...change }, createIds());
const readSpots = (plants: readonly PropNode[]) => plants.map(({ at, model, scale, yaw }) => [...at, model, scale, yaw].join());
const isYoung = ({ model, scale }: PropNode) => isTree(model) && scale < 0.7;
const isGrown = ({ model, scale }: PropNode) => isTree(model) && scale >= 0.8;
const findAxisAway = ({ at }: PropNode) => Math.hypot(at[0], at[2] - Math.max(0, Math.min(40_000, at[2])));

describe("гущавина під пензлем", () => {
  it("те саме зерно садить той самий ліс, інше — інший", () => {
    expect(grow()).toEqual(grow());
    expect(readSpots(grow())).not.toEqual(readSpots(grow({ seed: 6 })));
  });

  it("довший мазок доростає: гуща, що вже стоїть далеко від його кінця, не рухається", () => {
    const longer = readSpots(grow({ dabs: [...plan.dabs, [0, 0, 60_000]] }));
    const settled = grow().filter(({ at }) => at[2] < 33_000);
    expect(settled.length).toBeGreaterThan(20);
    expect(longer).toEqual(expect.arrayContaining(readSpots(settled)));
  });

  it("густа посередині, а край віддає кущам і молодняку", () => {
    const plants = SEEDS.flatMap((seed) => grow({ seed }));
    const count = (from: number, to: number, isKind: (plant: PropNode) => boolean) => plants.filter((plant) => findAxisAway(plant) >= from && findAxisAway(plant) < to && isKind(plant)).length;
    const isBush = ({ model }: PropNode) => model === "bush";
    expect(count(0, 2500, isGrown)).toBeGreaterThan(5 * count(5000, 6000, isGrown));
    expect(count(4500, 6000, isBush)).toBeGreaterThan(1.3 * count(0, 2500, isBush));
    expect(count(4500, 6000, isYoung)).toBeGreaterThan(3 * count(0, 1500, isYoung));
    expect(plants.every((plant) => findAxisAway(plant) <= 6000)).toBe(true);
  });

  it("скільки просили, стільки приблизно й садить", () => {
    const area = Math.PI * 6 ** 2 + 40 * 12;
    const average = SEEDS.reduce((sum, seed) => sum + grow({ seed }).length, 0) / SEEDS.length;
    expect(average / ((area * plan.density) / 100)).toBeGreaterThan(0.7);
    expect(average / ((area * plan.density) / 100)).toBeLessThan(1.15);
  });

  it("галявини порожні від дерев, 8–12 м між стовбурами, а в малому гаї їх немає", () => {
    const widths = SEEDS.flatMap((seed) => {
      const depths = Array.from({ length: 60 * 60 }, (_, index) => findClearingDepth((index % 60) * 700, Math.floor(index / 60) * 700, seed));
      return depths.filter((depth) => depth > 3900).length ? [Math.max(...depths) * 2] : [];
    });
    expect(Math.min(...widths)).toBeGreaterThan(7500);
    expect(Math.max(...widths)).toBeLessThanOrEqual(12_400);
    const wide = { dabs: [[0, 0, 0]] as const, radius: 25_000 };
    const inClearing = (seed: number, change: Partial<ThicketPlan>) => grow({ seed, ...change }).filter((plant) => isTree(plant.model) && findClearingDepth(plant.at[0], plant.at[2], seed) > 0).length;
    expect(SEEDS.reduce((sum, seed) => sum + inClearing(seed, wide), 0)).toBe(0);
    expect(SEEDS.reduce((sum, seed) => sum + inClearing(seed, { ...wide, radius: 12_000 }), 0)).toBeGreaterThan(40);
  });

  it("стовбури не зростаються ні між собою, ні з тими, що вже стоять", () => {
    const first = grow({ density: 60 });
    const second = grow({ density: 60, seed: 6, standing: first });
    const trees = [...first, ...second].filter(({ model }) => isTree(model));
    expect(second.length).toBeGreaterThan(3);
    trees.forEach(({ at }, index) => trees.slice(index + 1).forEach((other) => expect(Math.hypot(at[0] - other.at[0], at[2] - other.at[2])).toBeGreaterThanOrEqual(1600)));
  });

  it("не росте на урвищі, поза землею й упритул до будинку", () => {
    expect(grow({ findGround: (x) => x * 3 })).toEqual([]);
    expect(grow({ findGround: () => null })).toEqual([]);
    const buildings = listBuildings([buildTestWall("w", { at: [0, 0, 20_000], size: [12_000, 3000, 300] })]);
    const beside = SEEDS.flatMap((seed) => grow({ seed, buildings })).filter((plant) => isGrown(plant) && Math.abs(plant.at[2] - 20_000) < 1900);
    expect(beside).toEqual([]);
  });
});

describe("стежка в гаю", () => {
  const land = (findPaint: (x: number, z: number) => TerrainPaint) => buildTerrainTiles({ corner: [-32_000, 0, -32_000], tiles: [4, 4], side: 16, cell: 1000, findHeight: () => 0, findPaint });
  const plantOn = (tiles: TerrainNode[]) => SEEDS.flatMap((seed) => grow({ seed, density: 30, dabs: [[-20_000, 0, 0], [20_000, 0, 0]], findGround: (x, z) => (isTrail(tiles, x, z) ? null : findGroundHeight(tiles, x, z)) }));

  it.each([["уздовж", [[0, -10_000], [0, 10_000]]], ["навскіс", [[-10_000, -10_000], [10_000, 10_000]]]] as const)("%s протоптану стежку пензель обминає, а дерева ще й відступають", (_, [from, to]) => {
    const steps = Array.from({ length: 41 }, (_, step) => step / 40);
    const tiles = steps.reduce((all, share) => {
      const changed = paintTerrain(all, [from[0] + (to[0] - from[0]) * share, 0, from[1] + (to[1] - from[1]) * share], 1500, "earth");
      return all.map((tile) => changed.find(({ id }) => id === tile.id) ?? tile);
    }, land(() => "grass"));
    const isWorn = (x: number, z: number) => isTrail(tiles, x, z);
    const plants = plantOn(tiles);
    expect([isWorn(0, 0), isWorn(9000, -9000)]).toEqual([true, false]);
    expect(plants.length).toBeGreaterThan(500);
    expect(plants.filter(({ at }) => isWorn(at[0], at[2]))).toEqual([]);
    expect(plants.filter(({ at, model }) => isTree(model) && [[1000, 0], [-1000, 0], [0, 1000], [0, -1000]].some(([dx, dz]) => isWorn(at[0] + dx, at[2] + dz))).length).toBeLessThan(plants.length * 0.01);
  });

  it("поле, усе вкрите землею, — не стежка: там дерева ростуть", () => {
    expect(plantOn(land(() => "earth")).length).toBeGreaterThan(500);
  });
});
