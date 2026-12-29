import { PerspectiveCamera, type PointLight, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { findGroundNormal, readGround } from "@/components/games/world3d/build-terrain";
import type { PackedModel } from "@/components/games/world3d/assets/model-pack";
import { dressCaves, LOOSE_HEIGHT } from "@/components/games/world3d/draw-cave-dressing";
import { drawWornStep } from "@/components/games/world3d/draw-rock-steps";
import { Lamps } from "@/components/games/world3d/lamps";
import { LINING_MARK } from "@/components/games/world3d/rock-cut";
import { createDice, MeshWriter, type PlacedModel } from "@/components/games/world3d/mesh-writer";
import { cutCave } from "@/rules/world3d/edit/cave";
import { CAVE_LIGHT_GROUP } from "@/rules/world3d/edit/cave-lights";
import { applyEdits, type MakeId } from "@/rules/world3d/edit/document";
import { EMPTY_RUNTIME, type BridgeNode, type LightNode, type StairsNode, type TerrainPaint, type WallNode, type WorldDocument } from "@/rules/world3d/nodes";
import { findActorBody } from "@/rules/world3d/actor-body";
import { findBridgeHeight } from "@/rules/world3d/solids";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildSaltWorld } from "@/rules/world3d/templates/salt";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { rotateFlat } from "@/rules/world3d/units";
import { CAVE_LIFE, findCaveLife } from "@/components/games/world3d/grow-cave-life";
import { openWholePack } from "./open-packs";

const pack = openWholePack("public/world3d/structures", "cave");
const dress = ({ nodes }: Pick<WorldDocument, "nodes">, isLight = false) => dressCaves(nodes, readGround(nodes), isLight, (name) => pack.get(name) ?? null);

/// Печера з інструмента «Печера»: рівне поле, одна зала, жодного предмета.
function cutBareCave(paint: TerrainPaint = "gravel", isLit = false): WorldDocument {
  let next = 0;
  const makeId = ((kind: string) => `gm-${kind}-${(next += 1)}`) as MakeId;
  const field: WorldDocument = {
    settings: { hour: 12, weather: "clear", windPercent: 0, isUnderground: true, ground: "rock", levels: [{ id: "one", name: "Печера", fromMm: -1500, toMm: 8000 }] },
    nodes: buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [1, 1], side: 32, cell: 1000, findHeight: () => 0, findPaint: () => "grass" }),
  };
  const edits = cutCave(field.nodes, { shape: { x: 0, z: 0, rx: 9000, rz: 7000 }, floor: 0, paint, ...(isLit && { light: { glow: "crystals", group: CAVE_LIGHT_GROUP } }) }, makeId);
  if (typeof edits === "string") throw new Error(edits);
  return applyEdits(field, edits);
}

const WORLDS = [["соляна печера", buildSaltWorld()], ["печера з інструмента", cutBareCave()], ["печера з мохом", cutBareCave("moss")]] as const;
const MIN_AREA = 1e-6;
const GROUND = -0.001;
/// Що видно крізь модель або вивернуто в ній: діра над землею, нечисло, грань, повернута проти своєї нормалі.
function findHoles({ levels }: PackedModel): string[] {
  return levels.flatMap((level, at) => {
    const [spots, normals, index] = [level!.getAttribute("position"), level!.getAttribute("normal"), level!.getIndex()!];
    const [edges, found] = [new Map<string, { way: number; top: number }>(), [] as string[]];
    let volume = 0;
    for (let first = 0; first < index.count; first += 3) {
      const corners = [0, 1, 2].map((step) => index.getX(first + step));
      const [a, b, c] = corners.map((corner) => new Vector3().fromBufferAttribute(spots, corner));
      const face = b.clone().sub(a).cross(c.clone().sub(a));
      const outward = corners.reduce((sum, corner) => sum.add(new Vector3().fromBufferAttribute(normals, corner)), new Vector3());
      if (![...a, ...b, ...c, ...outward].every(Number.isFinite)) found.push(`рівень ${at}: нечисло`);
      if (face.length() / 2 > MIN_AREA && face.dot(outward) <= 0) found.push(`рівень ${at}: грань усередину`);
      volume += a.dot(b.clone().cross(c)) / 6;
      [[a, b], [b, c], [c, a]].forEach(([from, to]) => {
        const ends = [from, to].map((spot) => spot.toArray().map((value) => Math.round(value * 1000)).join());
        if (ends[0] === ends[1]) return;
        const key = [...ends].sort().join("|");
        edges.set(key, { way: (edges.get(key)?.way ?? 0) + (ends[0] < ends[1] ? 1 : -1), top: Math.max(from.y, to.y) });
      });
    }
    if (!(volume > 0)) found.push(`рівень ${at}: вивернута`);
    const open = [...edges.values()].filter(({ way, top }) => way && top > GROUND).length;
    return open ? [...found, `рівень ${at}: відкритих ребер ${open}`] : found;
  });
}

const ROUND = Array.from({ length: 12 }, (_, index) => (index * Math.PI) / 6);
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
  it("складений із цілих каменів: крізь жоден не видно темряви", () => {
    const stones = new Set([...placed, ...dress(world, true)].map(({ model }) => model).filter((model) => !CAVE_LIFE.some((name) => findCaveLife(name) === model)));
    expect(stones.size).toBeGreaterThan(1);
    expect([...stones].flatMap(findHoles)).toEqual([]);
  });
  it("стоїть при підлозі: жоден сталагміт не висить на стіні", () => {
    const hanging = placed.filter(({ model }) => model === pack.get("stalagmite")).map(findSpot).filter(({ x, y, z }) =>
      y - Math.min(...Array.from({ length: 12 }, (_, turn) => ground.findHeight(x + Math.sin(turn * 0.5236) * 0.95, z + Math.cos(turn * 0.5236) * 0.95) ?? y)) > 0.95);
    expect(hanging).toEqual([]);
  });
  it.each([false, true])("завал стоїть на підлозі, а не висить у товщі стіни, легкий профіль: %s", (isLight) => {
    const heaps = dress(world, isLight).filter(({ model, dry }) => model === pack.get("rockHeap") && dry === LINING_MARK);
    const hanging = heaps.map(findSpot).filter(({ x, y, z }) => {
      const floors = [0.3, 0.6, 0.9, 1.2, 1.5].flatMap((reach) => ROUND.map((turn) => [x + Math.sin(turn) * reach, z + Math.cos(turn) * reach] as const)).filter(([atX, atZ]) => findGroundNormal(ground, atX, atZ)[1] > 0.85).map(([atX, atZ]) => ground.findHeight(atX, atZ) ?? -Infinity);
      return y > Math.max(...floors) + 0.05;
    });
    expect(heaps.length).toBeGreaterThan(3);
    expect(hanging.map(({ x, y, z }) => `${x.toFixed(1)} ${y.toFixed(1)} ${z.toFixed(1)}`)).toEqual([]);
  });
  it.each([false, true])("купа виглядає зі стіни, а не ховається в ній до самих кінчиків, легкий профіль: %s", (isLight) => {
    const heaps = dress(world, isLight).filter(({ model, dry, place }) => model === pack.get("rockHeap") && dry === LINING_MARK && new Vector3().setFromMatrixColumn(place, 1).length() * model.size.y > LOOSE_HEIGHT);
    const buried = heaps.filter(({ model, place }) => {
      const { x, z } = findSpot({ place });
      const reach = (model.size.z / 2) * place.getMaxScaleOnAxis();
      return ROUND.every((turn) => findGroundNormal(ground, x + Math.sin(turn) * reach, z + Math.cos(turn) * reach)[1] <= 0.7);
    });
    expect(heaps.length).toBeGreaterThan(3);
    expect(buried).toHaveLength(0);
  });
  it.each([false, true])("на клітинках, де можна стати, ніщо не підіймається вище за крихту, легкий профіль: %s", (isLight) => {
    const space = buildWorldSpace(world.nodes, EMPTY_RUNTIME);
    const findStep = (x: number, z: number, height: number) => space.listSurfaces(Math.round(x * 1000), Math.round(z * 1000)).find(({ y }) => Math.abs(y - height * 1000) < 700);
    const isByRock = (x: number, z: number, height: number) => [0.12, 0.24, 0.345].some((reach) => ROUND.some((turn) => !findStep(x + Math.sin(turn) * reach, z + Math.cos(turn) * reach, height)));
    const spot = new Vector3();
    const raised = new Set<string>();
    for (const { model, place } of isLight ? dress(world, true) : placed) {
      const spots = model.levels[isLight ? 2 : 1]!.getAttribute("position");
      for (let index = 0; index < spots.count; index += 1) {
        spot.fromBufferAttribute(spots, index).applyMatrix4(place);
        const floor = ground.findHeight(spot.x, spot.z);
        if (floor === null || spot.y - floor <= LOOSE_HEIGHT + 0.01) continue;
        const step = findStep(spot.x, spot.z, floor);
        if (!step || isByRock(spot.x, spot.z, floor) || !space.isBodyClear([Math.round(spot.x * 1000), step.y, Math.round(spot.z * 1000)], findActorBody("MEDIUM"))) continue;
        raised.add(`${spot.x.toFixed(1)}:${spot.z.toFixed(1)}`);
      }
    }
    expect([...raised]).toEqual([]);
  });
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
  it.each(CAVE_LIFE)("%s: скінченні числа, одна й та сама модель", (name) => {
    const { size, levels } = findCaveLife(name);
    expect(findCaveLife(name)).toBe(findCaveLife(name));
    expect(size.toArray().every((value) => Number.isFinite(value) && value > 0)).toBe(true);
    const triangles = levels.map((level) => (level?.getIndex()?.count ?? 0) / 3);
    expect(triangles[2]).toBeGreaterThan(0);
    expect(triangles[2]).toBeLessThan(2500);
    if (name === "mushrooms") expect(size.y).toBeLessThan(0.3);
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

describe("полумʼя", () => {
  it("не має поруч каменя, що кине клин через пів зали, а крихта лишається", () => {
    const world = cutBareCave();
    const loose = dress(world).filter((stone) => findTop(stone) > LOOSE_HEIGHT * 2).map(findSpot);
    const torches = loose.slice(0, 12).map(({ x, z }, index): LightNode => ({ id: `torch-${index}`, kind: "light", at: [Math.round(x * 1000), 1900, Math.round(z * 1000)], yaw: 0, style: "torch", color: 0xff9a4a, power: 40, reach: 9000 }));
    const lit = dress({ nodes: [...world.nodes, ...torches] });
    const near = lit.filter((stone) => torches.some(({ at }) => Math.hypot(findSpot(stone).x - at[0] / 1000, findSpot(stone).z - at[2] / 1000) < 1.2));
    expect(near.every(({ model, place }) => new Vector3().setFromMatrixColumn(place, 1).length() * model.size.y < LOOSE_HEIGHT)).toBe(true);
    expect(lit.length).toBeGreaterThan(dress(world).length / 2);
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

describe("каміння й місток", () => {
  const world = cutBareCave();
  const lay = (y: number, drop = 0): BridgeNode => ({ id: "span", kind: "bridge", at: [0, y, 0], yaw: 25, size: [2400, 140, 20_000], style: "planks", rise: 0, drop });
  const findPiercing = (bridge: BridgeNode, stones: readonly PlacedModel[]) => stones.filter(({ model, place }) => {
    const spots = model.levels[0]!.getAttribute("position");
    return Array.from({ length: spots.count }, (_, index) => new Vector3().fromBufferAttribute(spots, index).applyMatrix4(place)).some(({ x, y, z }) => {
      const local = rotateFlat(x * 1000, z * 1000, -bridge.yaw);
      return Math.abs(local.x) < 1200 && Math.abs(local.z) < 10_000 && y * 1000 > bridge.at[1] + findBridgeHeight(bridge, local.z) - 140;
    });
  });
  it.each([false, true])("крізь настил не стирчить жоден камінь, легкий профіль: %s", (isLight) => {
    const bridges = [lay(180), lay(-300, 900)];
    expect(bridges.flatMap((bridge) => findPiercing(bridge, dress(world, isLight))).length).toBeGreaterThan(0);
    expect(bridges.flatMap((bridge) => findPiercing(bridge, dress({ nodes: [...world.nodes, bridge] }, isLight))).length).toBe(0);
  });
  it("під високим містком каміння лишається", () => {
    expect(dress({ nodes: [...world.nodes, lay(3000)] }).length).toBe(dress(world).length);
  });
});

describe("світло печери з інструмента на трьох місцях економного профілю", () => {
  it("над залою світять головні кристали, а проміжні гриби їхніх місць не займають", () => {
    const { nodes } = cutBareCave("gravel", true);
    const lights = nodes.filter((node): node is LightNode => node.kind === "light");
    expect(lights.some(({ power }) => power < 40)).toBe(true);
    const camera = new PerspectiveCamera(50, 1.6, 0.12, 420);
    camera.position.set(0, 24, 14);
    camera.lookAt(0, 0, 0);
    camera.updateMatrixWorld();
    const lamps = new Lamps(3, false);
    lamps.show(nodes, EMPTY_RUNTIME);
    for (let frame = 0; frame < 90; frame += 1) lamps.update({ camera, findClear: (from, to) => from.distanceTo(to) }, 1 / 60, 0, () => 1);
    const lit = (lamps.root.children as PointLight[]).filter(({ intensity }) => intensity > 0);
    const powers = lit.map(({ position }) => lights.find(({ at }) => new Vector3(...at).divideScalar(1000).distanceTo(position) < 0.01)!.power);
    const mains = lights.filter(({ power }) => power === 40).length;
    expect(powers.length).toBeLessThanOrEqual(3);
    expect(powers.filter((power) => power === 40)).toHaveLength(Math.min(3, mains));
    lamps.dispose();
  });
});
