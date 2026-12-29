import { describe, expect, it } from "vitest";
import { toMm } from "@/rules/world3d/units";
import { buildTileLook } from "@/rules/map-terrain";
import { inspectWorld } from "@/rules/world3d/inspect";
import { convertFlatScene } from "@/rules/world3d/flat-scene/convert-flat-scene";
import type { FlatChoice, FlatScene } from "@/rules/world3d/flat-scene/scene";
import { EMPTY_RUNTIME, type LightNode, type WallNode, type ZoneNode } from "@/rules/world3d/nodes";
import { parseWorldNode, parseWorldSettings } from "@/rules/world3d/parse";
import { projectWorldForPlayer } from "@/rules/world3d/projection";
import { createIds } from "../edit/helpers";
import { buildChoice, buildDrawnWall, buildInn, buildLight, buildLine, buildScene, INN } from "./helpers";
import { placeOwnPicture } from "./things";

const convert = (scene: FlatScene, choice: FlatChoice = buildChoice()) => {
  const result = convertFlatScene(scene, choice, createIds());
  if (!result) throw new Error("сцена не перетворилась");
  const { nodes } = result.world;
  return {
    ...result, nodes,
    walls: nodes.filter((node): node is WallNode => node.kind === "wall"),
    lamps: nodes.filter((node): node is LightNode => node.kind === "light"),
    entrance: nodes.find((node): node is ZoneNode => node.kind === "zone" && node.use === "entrance"),
  };
};
const listOpenings = (walls: WallNode[]) => walls.flatMap(({ openings }) => openings);

describe("3D із плоскої сцени", () => {
  it("корчма стає чотирма стінами з дверима й вікном у них", () => {
    const { walls, nodes, world, leftovers } = convert(buildInn());
    expect(walls).toHaveLength(4);
    expect(walls.every(({ size, material }) => size[1] === toMm(10) && size[2] === toMm(0.8) && material === "plaster")).toBe(true);
    const [door] = listOpenings(walls).filter(({ kind }) => kind === "door");
    expect(door.width).toBe(Math.round(INN.width * 0.05));
    expect(listOpenings(walls)).toHaveLength(2);
    expect(nodes.every((node) => parseWorldNode(node))).toBe(true);
    expect(parseWorldSettings(world.settings)).toEqual(world.settings);
    expect(inspectWorld(world)).toEqual([]);
    expect(leftovers).toEqual([]);
  });

  it("стіни стоять там, де на картинці: ширина за сіткою, глибина за пропорцією, середина мапи — нуль", () => {
    const { walls, world } = convert(buildInn());
    expect(world.settings.underlay).toEqual({ size: [INN.width, INN.depth], center: [0, 0], y: 0, shownTo: "all" });
    const [right, bottom] = [Math.round(INN.width * 0.3), Math.round(INN.depth * 0.3)];
    const lines = walls.map(({ at, yaw, size }) => ({ line: Math.round(yaw / 90) % 2 ? at[0] : at[2], length: size[0] })).sort((a, b) => a.line - b.line);
    expect(lines).toEqual([{ line: -right, length: bottom * 2 }, { line: -bottom, length: right * 2 }, { line: bottom, length: right * 2 }, { line: right, length: bottom * 2 }]);
  });

  it("стан дверей і завіса переходять, замкнене не лишається відчиненим", () => {
    const row = (y: number, patch: Parameters<typeof buildLine>[3]) => [buildDrawnWall([0.2, y], [0.4, y]), buildLine("door", [0.4, y], [0.45, y], patch), buildDrawnWall([0.45, y], [0.7, y])];
    const { walls, leftovers } = convert(buildScene({ walls: [
      ...row(0.2, { isOpen: true }), ...row(0.4, { lock: "locked", isOpen: true }), ...row(0.6, { lock: "secret", isOpen: true }),
      buildDrawnWall([0.2, 0.8], [0.4, 0.8]), buildLine("window", [0.4, 0.8], [0.45, 0.8], { isCurtained: true, isOpen: true }), buildDrawnWall([0.45, 0.8], [0.7, 0.8]),
    ] }));
    expect(leftovers).toEqual(["Двері, відчинені й замкнені водночас: у 3D зачинені на засув (1)", "Таємні двері, відчинені на мапі: у 3D зачинені й сховані від гравців (1)"]);
    const [open, locked, secret, window] = listOpenings(walls);
    expect(open).toMatchObject({ kind: "door", isOpen: true });
    expect(open).not.toHaveProperty("isBarred");
    expect(locked).toMatchObject({ isBarred: true });
    expect(locked).not.toHaveProperty("isOpen");
    expect(secret).toMatchObject({ isSecret: true });
    expect(secret).not.toHaveProperty("isOpen");
    expect(window).toMatchObject({ kind: "window", isOpen: true, hasCurtain: true, isCurtained: true });
  });

  it("лампи беруть колір, сяйво і стан; сонце й зайві лишаються в переліку", () => {
    const lights = [
      buildLight(0.5, 0.5, { look: { color: "#3366ff", coneDegrees: 90, directionDegrees: 0, effect: "steady" }, brightFeet: 10, dimFeet: 10 }),
      buildLight(0.25, 0.5, { isOn: false }), buildLight(0.1, 0.1, { sun: "zenith" }),
      ...Array.from({ length: 30 }, (_, index) => buildLight(index / 30, 0.9)),
    ];
    const { lamps, leftovers } = convert(buildInn({ lights }));
    expect(lamps).toHaveLength(30);
    expect(lamps[0]).toMatchObject({ at: [0, 1700, 0], color: 0x3366ff, reach: 6096 });
    expect(lamps.some(({ isOff }) => isOff)).toBe(false);
    expect(leftovers).toEqual(["Світильники понад 30 (2)", "Сонце: пора доби тепер у налаштуваннях сцени (1)", "Світло конусом: світить на всі боки (1)"]);
    expect(convert(buildInn({ lights: [buildLight(0.5, 0.5, { isOn: false })] })).lamps[0].isOff).toBe(true);
  });

  it("темне місце без жодної ввімкненої лампи майстрові радять освітити: це не втрата", () => {
    const dark = "Жодна лампа не світить, тож у 3D буде темно: додайте світло в редакторі";
    const list = (scene: FlatScene, choice: FlatChoice) => {
      const { todos, leftovers } = convert(scene, choice);
      expect(leftovers).toEqual([]);
      return todos;
    };
    const off = [buildLight(0.5, 0.5, { isOn: false })];
    for (const [patch, place] of [[{ lighting: "dark" }, "dungeon"], [{ lighting: "dim", lights: off }, "cave"], [{ lighting: "dark" }, "building"]] as const) {
      expect(list(buildInn(patch as Partial<FlatScene>), buildChoice(place, { hasTorches: false }))).toEqual([dark]);
      expect(list(buildInn({ ...patch, lights: [...off, buildLight(0.4, 0.5)] }), buildChoice(place, { hasTorches: false }))).toEqual([]);
    }
    expect(list(buildInn({ lighting: "dark" }), buildChoice("outdoors"))).toEqual([dark]);
    expect(list(buildInn(), buildChoice("outdoors"))).toEqual([]);
    expect(list(buildInn(), buildChoice("building", { hasTorches: false }))).toEqual([dark]);
    expect(list(buildInn(), buildChoice("building", { hasTorches: false, hasCeiling: false }))).toEqual([]);
    expect(list(buildInn(), buildChoice("dungeon"))).toEqual([]);
  });

  it("усе, що не перейшло, названо з кількістю", () => {
    const water = { id: "water00000", z: 0, kind: "stroke" as const, points: [{ x: 0.1, y: 0.1 }, { x: 0.3, y: 0.3 }], size: 0.05, opacity: 100, tip: "soft" as const, roomId: null, look: buildTileLook("water") };
    const { leftovers } = convert(buildInn({
      walls: [...buildInn().walls, buildDrawnWall([0.5, 0.5], [0.5005, 0.5]), buildLine("door", [0.6, 0.5], [0.61, 0.5]), buildLine("window", [0.7, 0.5], [0.7005, 0.5]), ...["door", "door"].map((_, index) => buildLine("door", [0.6 + index * 0.025, 0.4], [0.625 + index * 0.025, 0.4]))],
      terrain: [water], heroes: [{ x: 0.5, y: 0.5 }], creatures: [{ x: 0.4, y: 0.5 }, { x: 0.6, y: 0.5 }], objects: [placeOwnPicture(0.3, 0.3, { imageKey: "games/5/floors/a" }), placeOwnPicture(0.4, 0.4, { floor: 1 }), placeOwnPicture(1.2, 0.4)], drawings: 4, floors: 1,
    }));
    expect(leftovers).toEqual([
      "Стіни, коротші за долоню: лишились на мапі (1)", "Двері й вікна, коротші за долоню: лишились на мапі (1)", "Двері й вікна, завузькі для проходу: на їхньому місці стіна (1)",
      "Двері й вікна впритул до сусідніх: не вмістились, на їхньому місці стіна (1)", "Герої й істоти: виставте їх у 3D (3)",
      "Плани поверхів (1)", "Предмети з інших поверхів мапи (1)", "Предмети за краєм мапи: гравці їх не бачили (1)", "Малюнки й написи (4)", "Намальована місцевість: мазки пензля лишились на мапі (1)", "Поверхи мапи: усе стоїть на землі (1)",
    ]);
  });

  it("вхід стає під першим героєм, без героїв — у кімнаті, без кімнат — посеред мапи", () => {
    expect(convert(buildInn({ heroes: [{ x: 0.75, y: 0.5 }] })).entrance?.at).toEqual([INN.width / 4, -500, 0]);
    const [x, , z] = convert(buildInn()).entrance?.at ?? [];
    expect(Math.abs(x)).toBeLessThan(INN.width * 0.3);
    expect(Math.abs(z)).toBeLessThan(INN.depth * 0.3);
    expect(convert(buildScene()).entrance?.at).toEqual([0, -500, 0]);
  });

  it("герой у стіні чи поза мапою не стає входом: на місці входу завжди є де стати", () => {
    const [inWall, offMap, free] = [{ x: 0.2, y: 0.5 }, { x: 1.4, y: 0.5 }, { x: 0.6, y: 0.5 }];
    expect(convert(buildInn({ heroes: [inWall, offMap, free] })).entrance?.at[0]).toBe(Math.round(INN.width * 0.1));
    const rows = Array.from({ length: 24 }, (_, index) => buildDrawnWall([0, index / 23], [1, index / 23]));
    for (const scene of [buildInn({ heroes: [inWall] }), buildInn({ heroes: [offMap] }), buildScene({ walls: rows, heroes: [{ x: 0.5, y: 0.5 }] })]) {
      const { world, entrance } = convert(scene);
      expect(inspectWorld(world)).toEqual([]);
      expect(Math.abs(entrance!.at[0])).toBeLessThanOrEqual(INN.width / 2);
    }
  });

  it("усе, що пишемо, світ приймає: брама на всю мапу ділиться, зайве названо", () => {
    const walls = [buildDrawnWall([0.1, 0.5], [0.2, 0.5]), buildLine("door", [0.2, 0.5], [0.8, 0.5]), buildDrawnWall([0.8, 0.5], [0.9, 0.5])];
    const wide = convert(buildScene({ walls }), buildChoice("building", { widthFeet: 300 }));
    expect(listOpenings(wide.walls)).toHaveLength(3);
    expect(wide.nodes.every((node) => parseWorldNode(node))).toBe(true);
    expect(wide.leftovers).toEqual([]);
    const { world: { nodes }, leftovers } = convertFlatScene(buildInn(), buildChoice("dungeon", { hasCeiling: false, hasTorches: false }), () => "чужий ключ")!;
    expect(nodes.some(({ kind }) => kind === "wall")).toBe(false);
    expect(leftovers).toContain("Частини, які не вміщаються у 3D-світ (4)");
  });

  it("гравець не бачить за номерами частин, що двері сховано", () => {
    const scene = buildInn({ walls: buildInn().walls.map((line) => (line.kind === "door" ? { ...line, lock: "secret" as const } : line)) });
    const { world } = convertFlatScene(scene, buildChoice())!;
    const seen = JSON.stringify(projectWorldForPlayer(world, EMPTY_RUNTIME));
    expect(seen).not.toContain("isSecret");
    const ids = world.nodes.flatMap((node) => [node.id, ...(node.kind === "wall" ? node.openings.map(({ id }) => id) : [])]).filter((id) => /^(wall|opening)-/.test(id));
    expect(ids).toHaveLength(6);
    expect(ids.every((id) => /^[a-z]+-[0-9a-f]{12}$/.test(id))).toBe(true);
  });

  it("мапа без сітки чекає на ширину від майстра", () => {
    const scene = buildInn({ grid: null });
    expect(convertFlatScene(scene, buildChoice())).toBeNull();
    expect(convert(scene, buildChoice("building", { widthFeet: 100 })).world.settings.underlay?.size).toEqual([INN.width, INN.depth]);
  });

  it("однакові дані дають однаковий світ, а сцена лишається недоторканою", () => {
    const scene = buildInn();
    const before = JSON.stringify(scene);
    expect(convert(scene).world).toEqual(convert(scene).world);
    expect(JSON.stringify(scene)).toBe(before);
  });
});
