import { Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { readGround } from "@/components/games/world3d/build-terrain";
import { dressCaves, LOOSE_HEIGHT } from "@/components/games/world3d/draw-cave-dressing";
import { drawWornStep } from "@/components/games/world3d/draw-rock-steps";
import { createDice, MeshWriter, type PlacedModel } from "@/components/games/world3d/mesh-writer";
import { cutCave } from "@/rules/world3d/edit/cave";
import { applyEdits, type MakeId } from "@/rules/world3d/edit/document";
import { EMPTY_RUNTIME, type LightNode, type StairsNode, type TerrainPaint, type WallNode, type WorldDocument } from "@/rules/world3d/nodes";
import { findActorBody } from "@/rules/world3d/actor-body";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildSaltWorld } from "@/rules/world3d/templates/salt";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { rotateFlat } from "@/rules/world3d/units";
import { CAVE_LIFE, findCaveLife } from "@/components/games/world3d/grow-cave-life";
import { openWholePack } from "./open-packs";

const pack = openWholePack("public/world3d/structures", "cave");
const dress = ({ nodes }: Pick<WorldDocument, "nodes">, isLight = false) => dressCaves(nodes, readGround(nodes), isLight, (name) => pack.get(name) ?? null);

/// Печера з інструмента «Печера»: рівне поле, одна зала, жодного предмета.
function cutBareCave(paint: TerrainPaint = "gravel"): WorldDocument {
  let next = 0;
  const makeId = ((kind: string) => `gm-${kind}-${(next += 1)}`) as MakeId;
  const field: WorldDocument = {
    settings: { hour: 12, weather: "clear", windPercent: 0, isUnderground: true, ground: "rock", levels: [{ id: "one", name: "Печера", fromMm: -1500, toMm: 8000 }] },
    nodes: buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [1, 1], side: 32, cell: 1000, findHeight: () => 0, findPaint: () => "grass" }),
  };
  const edits = cutCave(field.nodes, { shape: { x: 0, z: 0, rx: 9000, rz: 7000 }, floor: 0, paint }, makeId);
  if (typeof edits === "string") throw new Error(edits);
  return applyEdits(field, edits);
}

const WORLDS = [["соляна печера", buildSaltWorld()], ["печера з інструмента", cutBareCave()], ["печера з мохом", cutBareCave("moss")]] as const;
const findSpot = ({ place }: PlacedModel) => new Vector3().setFromMatrixPosition(place);
const findTop = ({ model, place }: PlacedModel) => {
  const [half, middle] = [model.size.clone().multiplyScalar(0.5), model.middle];
  const corners = [-1, 1].flatMap((x) => [-1, 1].flatMap((y) => [-1, 1].map((z) => middle.clone().add(new Vector3(x, y, z).multiply(half)).applyMatrix4(place).y)));
  return Math.max(...corners);
};

describe.each(WORLDS)("низ стін, %s", (_name, world) => {
  const ground = readGround(world.nodes);
  const placed = dress(world);

  it("не лишається голим, а в легкому профілі каменів менше", () => {
    expect(placed.length).toBeGreaterThan(80);
    expect(placed.length).toBeLessThan(900);
    const light = dress(world, true);
    expect(light.length).toBeGreaterThan(20);
    expect(light.length).toBeLessThan(placed.length * 0.7);
  });
  it("складений зі скінченних чисел і щоразу той самий", () => {
    expect(placed.flatMap(({ place }) => place.elements).every(Number.isFinite)).toBe(true);
    expect(dress(world).map(({ place }) => place.elements)).toEqual(placed.map(({ place }) => place.elements));
  });
  it("на рівній підлозі, де ходять, нічого вищого за сходинку", () => {
    const space = buildWorldSpace(world.nodes, EMPTY_RUNTIME);
    const tall = placed.filter((stone) => {
      const at = findSpot(stone);
      const floor = ground.findHeight(at.x, at.z)!;
      return findTop(stone) - floor > LOOSE_HEIGHT + 0.05 && space.isBodyClear([Math.round(at.x * 1000), Math.round(floor * 1000), Math.round(at.z * 1000)], findActorBody("MEDIUM")) && isLevelAround(at.x, at.z);
    });
    expect(tall.map((stone) => findSpot(stone).toArray().map((value) => value.toFixed(1)).join())).toEqual([]);
  });
  const isLevelAround = (x: number, z: number) => [[0.5, 0], [-0.5, 0], [0, 0.5], [0, -0.5]].every(([dx, dz]) => Math.abs(ground.findHeight(x + dx, z + dz)! - ground.findHeight(x, z)!) < 0.25);
});

describe("уламки біля скельної арки", () => {
  const world = buildSaltWorld();
  const arch = world.nodes.find(({ id }) => id === "salt-arch") as WallNode;
  const readLocal = (stone: PlacedModel) => { const at = findSpot(stone); return rotateFlat(at.x * 1000 - arch.at[0], at.z * 1000 - arch.at[2], -arch.yaw); };
  const fallen = dress(world).filter((stone) => { const { x, z } = readLocal(stone); return Math.abs(x) < arch.size[0] / 2 && Math.abs(Math.abs(z) - arch.size[2] / 2) < 1; });

  it("лежать обабіч і спираються на неї, а прохід лишається чистим", () => {
    expect(fallen.length).toBeGreaterThan(8);
    expect(new Set(fallen.map((stone) => Math.sign(readLocal(stone).z))).size).toBe(2);
    const { at, width } = arch.openings[0];
    expect(fallen.filter((stone) => Math.abs(readLocal(stone).x - at) < width / 2 + 250)).toEqual([]);
  });
});

describe("уламки біля сходів", () => {
  const stairs: StairsNode = { id: "gm-stairs", kind: "stairs", at: [0, 0, 0], yaw: 30, size: [2200, 2600, 4000], material: "rock", turn: "none", isSolid: true };
  const findBeside = (world: WorldDocument) => {
    const without = new Set(dress(world).map(({ place }) => place.elements.join()));
    return dress({ nodes: [...world.nodes, stairs] }).filter(({ place }) => !without.has(place.elements.join()));
  };

  it("лежать обабіч маршу й не виходять на сходинки", () => {
    const beside = findBeside(cutBareCave());
    expect(beside.length).toBeGreaterThan(3);
    const sides = beside.map((stone) => { const at = findSpot(stone); return rotateFlat(at.x * 1000, at.z * 1000, -stairs.yaw).x; });
    expect(new Set(sides.map(Math.sign)).size).toBe(2);
    expect(sides.every((x) => Math.abs(Math.abs(x) - stairs.size[0] / 2) < 1)).toBe(true);
  });
  it("просто неба їх немає", () => {
    const world = cutBareCave();
    const open = { ...world, nodes: world.nodes.map((node) => (node.kind === "roof" ? { ...node, at: [node.at[0] + 60_000, node.at[1], node.at[2]] as [number, number, number] } : node)) };
    expect(findBeside(open)).toEqual([]);
  });
});

describe("живий ґрунт у печері", () => {
  const listLife = (world: WorldDocument) => dress(world).filter(({ model }) => CAVE_LIFE.some((name) => findCaveLife(name) === model));

  it("дає гриби й корені, а голий камінь — ні", () => {
    expect(listLife(cutBareCave("moss")).length).toBeGreaterThan(10);
    expect(listLife(cutBareCave("earth")).length).toBeGreaterThan(10);
    expect(listLife(cutBareCave("gravel"))).toEqual([]);
  });
  it.each(CAVE_LIFE)("%s: скінченні числа, нижче за сходинку, одна й та сама модель", (name) => {
    const { size, levels } = findCaveLife(name);
    expect(findCaveLife(name)).toBe(findCaveLife(name));
    expect(size.toArray().every((value) => Number.isFinite(value) && value > 0)).toBe(true);
    const triangles = levels.map((level) => (level?.getIndex()?.count ?? 0) / 3);
    expect(triangles[2]).toBeGreaterThan(0);
    expect(triangles[2]).toBeLessThan(2500);
    if (name === "mushrooms") expect(size.y).toBeLessThan(LOOSE_HEIGHT + 0.05);
  });
});

describe("камені самі не лізуть", () => {
  it("туди, де немає склепіння", () => {
    const world = cutBareCave();
    expect(dress({ nodes: world.nodes.filter(({ kind }) => kind !== "roof") })).toEqual([]);
  });
  it("на стіл, сходи й під стіну, які поставив майстер", () => {
    const world = cutBareCave();
    const block = { id: "gm-block", kind: "block", at: [0, 0, 0], yaw: 30, size: [6000, 2000, 5000], material: "rock" } as const;
    const inside = dress({ nodes: [...world.nodes, block as never] }).map(findSpot).filter(({ x, z }) => Math.hypot(x, z) < 2.4);
    expect(inside).toEqual([]);
  });
  it("і одна правка не пересіває решти печери", () => {
    const world = cutBareCave();
    const crate = { id: "gm-crate", kind: "prop", model: "crate", at: [6000, 0, 0], yaw: 0, scale: 1 } as const;
    const read = (nodes: WorldDocument["nodes"]) => dress({ nodes }).filter((stone) => findSpot(stone).x < 3).map(({ place }) => place.elements);
    expect(read([...world.nodes, crate])).toEqual(read(world.nodes));
  });
});

/// Нога йде по правилах рівним схилом: стерта сходинка не може ні стирчати над ним, ні провалюватися.
describe("витесана сходинка", () => {
  it.each([false, true])("лишається у своїх межах і стирається менше ніж на долоню, легкий профіль: %s", (isLight) => {
    const step = { width: 3, base: 0, below: 0.4, top: 0.6, front: -0.2, back: 0.2, isLast: true };
    for (let seed = 1; seed <= 40; seed += 1) {
      const writer = new MeshWriter(isLight);
      drawWornStep(writer, step, [0.5, 0.5, 0.5], createDice(seed));
      const spots = [...writer.build().getAttribute("position").array];
      expect(spots.every(Number.isFinite)).toBe(true);
      const find = (axis: number) => spots.filter((_, index) => index % 3 === axis);
      expect([Math.max(...find(1)) < step.top + 0.03, Math.min(...find(1)) >= step.base, Math.max(...find(0).map(Math.abs)) <= step.width / 2 + 1e-6]).toEqual([true, true, true]);
      expect([Math.min(...find(2)) >= step.front - 1e-6, Math.max(...find(2)) <= step.back + 1e-6]).toEqual([true, true]);
    }
  });
});

describe("кристал при самій підлозі", () => {
  it("не дістає від камінчиків довкола чорних язиків на стіні, а далі тіні лишаються", () => {
    const world = cutBareCave();
    const glow: LightNode = { id: "glow", kind: "light", at: [6000, 200, 0], yaw: 0, style: "crystal", color: 0x7fd4e8, power: 1, reach: 9000 };
    const placed = dress({ nodes: [...world.nodes, glow] });
    const spot = new Vector3(6, 0.2, 0);
    const [near, far] = [placed.filter((stone) => findSpot(stone).distanceTo(spot) < 5), placed.filter((stone) => findSpot(stone).distanceTo(spot) > 7)];
    expect(near.length).toBeGreaterThan(5);
    expect(near.every(({ isFlush }) => isFlush)).toBe(true);
    expect(far.some(({ isFlush }) => !isFlush)).toBe(true);
    const raised = dress({ nodes: [...world.nodes, { ...glow, at: [6000, 2500, 0] }] });
    expect(raised.every(({ isFlush }) => !isFlush)).toBe(true);
  });
});
