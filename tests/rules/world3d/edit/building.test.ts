import { describe, expect, it } from "vitest";
import { buildTerrainGeometry, readGround } from "@/components/games/world3d/build-terrain";
import { findActorBody } from "@/rules/world3d/actor-body";
import { buildBridge } from "@/rules/world3d/edit/bridge";
import { addStorey, buildCellar, buildRoom, ensureLevel, findBuildingZone, joinStoreys, listBuildings } from "@/rules/world3d/edit/building";
import { applyEdits, type MakeId } from "@/rules/world3d/edit/document";
import { buildRoofOver, findRoofTrouble, fitRoofShape, followRoof } from "@/rules/world3d/edit/roofs";
import { addOpening } from "@/rules/world3d/edit/openings";
import { addLadder, addStairs, buildStairs, findFloorAbove, findRise, findStairsFoot, findStairsTrouble, fitStairs, openSlabForStairs, refitStairs } from "@/rules/world3d/edit/stairs";
import { DEFAULT_WORLD_SETTINGS, EMPTY_RUNTIME, type RoofNode, type SlabNode, type StairsNode, type WallNode, type WorldDocument, type TerrainNode, type WorldNode } from "@/rules/world3d/nodes";
import { inspectWorld } from "@/rules/world3d/inspect";
import { parseWorldNode, parseWorldSettings } from "@/rules/world3d/parse";
import { findWorldPath } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";
import { buildTerrainTiles } from "@/rules/world3d/templates/terrain";
import { rotateFlat, type Vec3Mm } from "@/rules/world3d/units";
import { buildDocument, buildTestSlab, createIds } from "./helpers";

const STONE = { height: 3200, thickness: 300, material: "fieldstone" as const };
const kinds = (document: WorldDocument, kind: WorldNode["kind"]) => document.nodes.filter((node) => node.kind === kind);

/// Точки справжніх трикутників ґрунту, густіші за будь-який кут стіни.
function listGroundPoints(nodes: readonly WorldNode[], isLight = false): Vec3Mm[] {
  const ground = readGround(nodes);
  const near = nodes.filter((node): node is TerrainNode => node.kind === "terrain").map((node) => buildTerrainGeometry(node, ground, isLight));
  const parts = Array.from({ length: 13 }, (_, a) => Array.from({ length: 13 - a }, (_, b) => [a / 12, b / 12, (12 - a - b) / 12])).flat();
  return near.flatMap((geometry) => {
    const [index, spots] = [geometry.getIndex()!, geometry.getAttribute("position")];
    return Array.from({ length: index.count / 3 }, (_, face) => [0, 1, 2].map((corner) => index.getX(face * 3 + corner)))
      .filter(([a]) => Math.hypot(spots.getX(a), spots.getZ(a)) < 9)
      .flatMap((corners) => parts.map((part): Vec3Mm => { const mix = (read: (at: number) => number) => corners.reduce((sum, corner, at) => sum + read(corner) * part[at] * 1000, 0); return [mix((at) => spots.getX(at)), mix((at) => spots.getY(at)), mix((at) => spots.getZ(at))]; }));
  });
}

function buildHouse(makeId: MakeId, turn: StairsNode["turn"]): WorldDocument {
  let world = buildWorldFromTemplate("empty");
  world = applyEdits(world, buildRoom(world, { outline: [[-5000, -5000], [5000, -5000], [5000, 3000], [-5000, 3000]], y: 0, walls: STONE, floor: "planks", name: "Хата", group: "Хата" }, makeId));
  const front = world.nodes.find((node): node is WallNode => node.kind === "wall" && node.at[2] > 2000 && node.yaw % 180 === 0)!;
  world = applyEdits(world, { put: [addOpening(front, "arch", 0, makeId)!.wall] });
  world = applyEdits(world, addStorey(world, "Хата", "planks", makeId)!);
  const foot: [number, number, number] = turn === "none" ? [-3800, 60, 1500] : [-3800, 60, 0];
  world = applyEdits(world, addStairs(world.nodes, buildStairs({ at: foot, yaw: 180, width: 1200, rise: findRise(world.nodes, foot), turn, material: "timber", hasRail: true }, "climb", { group: "Хата" }), makeId));
  return applyEdits(world, buildRoofOver(world.nodes, "Хата", { shape: "gable", material: "shingle", rise: 3500, overhang: 600 }, makeId)!);
}

const canWalk = (world: WorldDocument, from: [number, number, number], goal: [number, number, number]) =>
  findWorldPath(buildWorldSpace(world.nodes, EMPTY_RUNTIME), { from, goal, body: findActorBody("MEDIUM"), mode: "walk" });

/// Вершина посередині чужого ребра має лежати на ньому: інакше крізь землю світить небо.
function findSeamGaps(nodes: readonly WorldNode[], isLight: boolean): { gaps: string[]; checked: number } {
  const ground = readGround(nodes);
  const lines = new Map<string, { ends: [number, number][]; spots: Map<number, number> }>();
  for (const node of nodes) {
    if (node.kind !== "terrain") continue;
    const geometry = buildTerrainGeometry(node, ground, isLight);
    const [index, position] = [geometry.getIndex()!, geometry.getAttribute("position")];
    for (let first = 0; first < index.count; first += 3)
      for (const [from, to] of [[0, 1], [1, 2], [2, 0]].map((pair) => pair.map((side) => index.getX(first + side))))
        for (const [name, across, along] of [["x", position.getX, position.getZ], ["z", position.getZ, position.getX]] as const) {
          if (Math.abs(across.call(position, from) - across.call(position, to)) > 1e-4) continue;
          const key = `${name} ${across.call(position, from).toFixed(3)}`;
          const line = lines.get(key) ?? { ends: [], spots: new Map<number, number>() };
          lines.set(key, line);
          line.ends.push([from, to].map((spot) => along.call(position, spot)).sort((left, right) => left - right) as [number, number]);
          for (const spot of [from, to]) line.spots.set(Number(along.call(position, spot).toFixed(3)), position.getY(spot));
        }
  }
  let checked = 0;
  const gaps = [...lines].flatMap(([key, { ends, spots }]) => ends.flatMap(([from, to]) => [...spots].flatMap(([at, y]) => {
    if (at < from + 1e-3 || at > to - 1e-3) return [];
    checked += 1;
    const [start, end] = [from, to].map((side) => spots.get(Number(side.toFixed(3)))!);
    const gap = Math.abs(start + ((end - start) * (at - from)) / (to - from) - y) * 1000;
    return gap > 2 ? [`${key} @${at}: ${Math.round(gap)} мм`] : [];
  })));
  return { gaps, checked };
}

describe("двоповерховий дім самими операціями", () => {
  it.each<StairsNode["turn"]>(["none", "right"])("персонаж заходить і піднімається сходами (%s)", (turn) => {
    const world = buildHouse(createIds(), turn);
    const upstairs = canWalk(world, [0, 0, 10_000], [3500, 3200, 1500]);
    expect(upstairs).toMatchObject({ ok: true });
    expect(canWalk(world, [0, 0, 10_000], [3500, 60, -3000])).toMatchObject({ ok: true });
  });

  it("усі вузли й рівні приймає сервер", () => {
    const world = buildHouse(createIds(), "none");
    for (const node of world.nodes) expect(parseWorldNode(node), node.id).not.toBeNull();
    expect(parseWorldSettings(world.settings)).not.toBeNull();
    expect(parseWorldSettings({ ...world.settings, levels: [...world.settings.levels, ...world.settings.levels] })).toBeNull();
    expect(world.settings.levels.map(({ name }) => name)).toEqual(["Перший поверх", "Другий поверх"]);
    expect(world.nodes.filter((node) => node.kind === "wall" && node.gable)).toHaveLength(2);
    expect(listBuildings(world.nodes)).toMatchObject([{ group: "Хата", floorMm: 0 }]);
  });

  it("поверх над дахом піднімає дах і прорізає перекриття над сходами", () => {
    const world = buildHouse(createIds(), "none");
    const ids = createIds();
    const taller = applyEdits(world, addStorey(world, "Хата", "planks", (kind) => `top-${ids(kind)}`)!);
    expect(taller.nodes.find(({ kind }) => kind === "roof")!.at[1] - world.nodes.find(({ kind }) => kind === "roof")!.at[1]).toBe(3200);
    expect(taller.nodes.filter((node) => node.kind === "wall" && node.gable)).toHaveLength(2);
    const early = applyEdits(buildDocument(), buildRoom(buildDocument(), { outline: [[0, 0], [8000, 0], [8000, 6000], [0, 6000]], y: 0, walls: STONE, floor: "planks", name: "Хата", group: "Хата" }, ids));
    const stairs = buildStairs({ at: [1200, 60, 5000], yaw: 180, width: 1200, rise: 3140, turn: "none", material: "timber", hasRail: false }, "s", { group: "Хата" });
    const raised = applyEdits(applyEdits(early, { put: [stairs] }), addStorey(applyEdits(early, { put: [stairs] }), "Хата", "planks", ids)!);
    expect(raised.nodes.filter((node): node is SlabNode => node.kind === "slab").some(({ holes }) => holes.length === 1)).toBe(true);
    expect(addStorey(world, "нема", "planks", ids)).toBeNull();
    const holes = [["window", 900], ["arch", 1200], ["arch", 0], ["door", 0], ["door", 1200]] as const;
    const pierced = applyEdits(world, { put: world.nodes.flatMap((node) => (node.kind === "wall" ? [{ ...node, openings: holes.map(([kind, sill], index) => ({ id: `hole-${index}`, kind, sill, at: index * 800 - 1600, width: 350, height: 1200 })) }] : [])) });
    const upper = addStorey(pierced, "Хата", "planks", (kind) => `high-${ids(kind)}`)!.put!.filter((node): node is WallNode => node.kind === "wall" && node.id.startsWith("high-"));
    expect(upper.length).toBeGreaterThan(0);
    for (const { openings } of upper) expect(openings.map(({ kind, sill }) => [kind, sill])).toEqual([["window", 900], ["arch", 1200]]);
  });

  describe("кімната, намальована поверхом вище", () => {
    const LOWER: [number, number][] = [[0, 0], [8000, 0], [8000, 6000], [0, 6000]];
    const TIMBER = { height: 2500, thickness: 240, material: "darkwood" as const };
    const roofOver = (world: WorldDocument, makeId: MakeId) => applyEdits(world, buildRoofOver(world.nodes, "Хата", { shape: "gable", material: "shingle", rise: 2500, overhang: 500 }, makeId)!);
    const drawOver = (outline: [number, number][], prepare = (world: WorldDocument, _: MakeId) => world) => {
      const ids = createIds();
      const early = prepare(applyEdits(buildDocument(), buildRoom(buildDocument(), { outline: LOWER, y: 0, walls: STONE, floor: "planks", name: "Хата", group: "Хата" }, ids)), ids);
      return { ids, early, world: applyEdits(early, buildRoom(early, { outline, y: 3200, walls: TIMBER, floor: "planks", name: "Хата", group: "Хата 2" }, ids)) };
    };
    const roofFeet = (world: WorldDocument) => kinds(world, "roof").map(({ at }) => at[1]);

    it.each([["той самий контур", LOWER], ["звис на пів метра", [[-500, -500], [8500, -500], [8500, 6500], [-500, 6500]] as [number, number][]]])("%s — це поверх тієї самої будівлі, і дах лягає на нього", (_, outline) => {
      const { ids, world } = drawOver(outline);
      expect(listBuildings(world.nodes)).toEqual([{ group: "Хата", floorMm: 0, topMm: 5700 }]);
      expect(kinds(world, "zone")).toHaveLength(1);
      const [foot] = roofFeet(roofOver(world, ids));
      expect(foot).toBeGreaterThan(5000);
      expect(foot).toBeLessThanOrEqual(5700);
    });

    it("дах, що вже стояв, піднімається над новим поверхом, а фронтони зникають із нижніх стін", () => {
      const { early, world } = drawOver(LOWER, roofOver);
      expect(roofFeet(world)).toEqual(roofFeet(early).map((y) => y + 2500));
      expect(world.nodes.some((node) => node.kind === "wall" && node.gable)).toBe(false);
    });

    it("наявні сходи виводять нагору: у підлозі поверху є проріз", () => {
      const { world } = drawOver(LOWER, (early, ids) => applyEdits(early, { put: [buildStairs({ at: [1200, 60, 5000], yaw: 180, width: 1200, rise: 3200, turn: "none", material: "timber", hasRail: false }, ids("stairs"), { group: "Хата" })] }));
      expect(canWalk(world, [4000, 60, 5000], [6000, 3260, 3000])).toMatchObject({ ok: true });
    });

    it("вежа над частиною дому лишається окремою будівлею, і дах дому її не займає", () => {
      const { world, ids } = drawOver([[2000, 1500], [6000, 1500], [6000, 4500], [2000, 4500]]);
      expect(listBuildings(world.nodes).map(({ group }) => group).sort()).toEqual(["Хата", "Хата 2"]);
      expect(roofFeet(roofOver(world, ids))[0]).toBeLessThanOrEqual(3200);
    });

    it("антресоль посеред висоти стін — не поверх", () => {
      const { early, ids } = drawOver(LOWER);
      const world = applyEdits(early, buildRoom(early, { outline: LOWER, y: 1600, walls: TIMBER, floor: "planks", name: "Хата", group: "Хата 2" }, ids));
      expect(listBuildings(world.nodes)).toHaveLength(2);
    });

    describe("поверхи зі старих світів, що були окремими будівлями", () => {
      const splitTop = (world: WorldDocument, y = 3200): WorldDocument => ({ ...world, nodes: world.nodes.map((node) => (node.kind !== "zone" && node.kind !== "roof" && node.at[1] >= y ? { ...node, group: "Хата 2" } : node)) });
      const joinAll = (world: WorldDocument, group: string) => { const joined = joinStoreys(world, group); return { group: joined.group, world: applyEdits(world, joined.edits) }; };

      it.each(["Хата", "Хата 2"])("вибрано «%s»: дах, що стояв крізь стіни, лягає на верхній поверх, а будівля знову одна", (chosen) => {
        const { early, world, ids } = drawOver(LOWER, roofOver);
        const lowRoof = early.nodes.filter(({ kind }) => kind === "roof");
        const old = splitTop({ ...world, nodes: [...world.nodes.filter(({ kind }) => kind !== "roof"), ...lowRoof] });
        expect(listBuildings(old.nodes)).toHaveLength(2);
        const joined = joinAll(old, chosen);
        expect(joined.group).toBe("Хата");
        const roofed = roofOver(joined.world, ids);
        expect(roofFeet(roofed)).toHaveLength(1);
        expect(roofFeet(roofed)[0] / 10).toBeCloseTo((roofFeet(early)[0] + 2500) / 10, 0);
        expect(listBuildings(roofed.nodes)).toHaveLength(1);
      });

      it("коли верхня вже має свій дах, старий нижній зникає", () => {
        const { early, world, ids } = drawOver(LOWER, roofOver);
        const covered = roofOver(world, ids);
        const old = { ...splitTop(covered), nodes: [...splitTop(covered).nodes.map((node) => (node.kind === "roof" ? { ...node, group: "Хата 2" } : node)), ...early.nodes.filter(({ kind }) => kind === "roof").map((node) => ({ ...node, id: "old-roof" }))] };
        expect(roofFeet(joinAll(old, "Хата").world)).toEqual(roofFeet(covered));
      });

      it("вежу й сусідній дім не чіпає", () => {
        const { world } = drawOver([[2000, 1500], [6000, 1500], [6000, 4500], [2000, 4500]]);
        for (const group of ["Хата", "Хата 2"]) expect(joinStoreys(world, group)).toEqual({ group, edits: {} });
      });
    });

    it("комірчина на тому самому поверсі не стає новим поверхом", () => {
      const { early, ids } = drawOver(LOWER);
      const world = applyEdits(early, buildRoom(early, { outline: [[1000, 1000], [4000, 1000], [4000, 4000], [1000, 4000]], y: 0, walls: TIMBER, floor: null, name: "Комірчина", group: "Комірчина" }, ids));
      expect(listBuildings(world.nodes)).toHaveLength(2);
    });
  });

  it("погріб має спуск, люк і нижчий рівень", () => {
    const world = buildHouse(createIds(), "none");
    const ids = createIds();
    const deep = applyEdits(world, buildCellar(world, "Хата", { depth: 2800, walls: "cobble", floor: "cobble" }, (kind) => `low-${ids(kind)}`)!);
    expect(deep.settings.levels[0].name).toBe("Погріб");
    expect(kinds(deep, "hatch")).toHaveLength(1);
    expect(kinds(deep, "ladder")).toHaveLength(1);
    expect(canWalk(deep, [0, 60, 1500], [2000, -2740, 0])).toMatchObject({ ok: true });
    expect(buildCellar(world, "нема", { depth: 2800, walls: "cobble", floor: "cobble" }, ids)).toBeNull();
  });

  describe("земля довкола погреба", () => {
    const CORNER_MM = 354;
    const shifts = [0, 250, 500].flatMap((x) => [0, 250, 500].map((z) => [x, z] as const));
    it.each([0, 30, 45].flatMap((yaw) => shifts.map(([x, z]) => ({ yaw, x, z }))))("поворот $yaw°, зсув $x/$z: ґрунт не лізе в погріб і не відступає від стін ровом", ({ yaw, x, z }) => {
      const slab = buildTestSlab("floor", { at: [x, 60, z], yaw, size: [7620, 240, 9144], group: "Склеп" });
      const flat = buildWorldFromTemplate("empty");
      const world = { ...flat, nodes: [...flat.nodes.filter(({ kind }) => kind === "terrain"), slab] };
      const deep = applyEdits(world, buildCellar(world, "Склеп", { depth: 3658, walls: "fieldstone", floor: "cobble" }, createIds())!);
      const walls = deep.nodes.filter((node): node is WallNode => node.kind === "wall");
      const toLocal = ([worldX, , worldZ]: Vec3Mm) => rotateFlat(worldX - x, worldZ - z, -yaw);
      const axes = walls.map(({ at }) => toLocal(at));
      const [axisX, axisZ] = [Math.max(...axes.map((axis) => Math.abs(axis.x))), Math.max(...axes.map((axis) => Math.abs(axis.z)))];
      const half = walls[0].size[2] / 2;
      const gaps = listGroundPoints(deep.nodes).map((point) => { const local = toLocal(point); return Math.max(Math.abs(local.x) - axisX, Math.abs(local.z) - axisZ); });
      expect(Math.min(...gaps)).toBeGreaterThan(-half);
      expect(Math.min(...gaps)).toBeLessThan(half + CORNER_MM);
      const cut = deep.nodes.find((node) => node.kind === "cut")!;
      expect(cut.size[0] / 2).toBeLessThan(axisX + half);
      expect(cut.size[2] / 2).toBeLessThan(axisZ + half);
    });
  });

  /// Погріб лежить на стику чотирьох ділянок, а центр виїмки — лише в одній із них.
  it.each([750, 1000, 2000, 4000].flatMap((cell) => [false, true].flatMap((isLight) => [0, 45].map((yaw) => ({ cell, isLight, yaw })))))("клітинка $cell мм, легкий профіль $isLight, поворот $yaw°: ґрунт не заходить за стіну погреба", ({ cell, isLight, yaw }) => {
    const [halfX, halfZ, x, z] = [3000, 2500, 900, 500];
    const cut: WorldNode = { id: "cut", kind: "cut", at: [x, -4000, z], yaw, size: [(halfX + 180) * 2, 4700, (halfZ + 180) * 2] };
    const terrain = buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [2, 2], side: Math.round(16_000 / cell), cell, findHeight: () => 0, findPaint: () => "grass" });
    const gaps = listGroundPoints([...terrain, cut], isLight).map((point) => { const local = rotateFlat(point[0] - x, point[2] - z, -yaw); return Math.max(Math.abs(local.x) - halfX, Math.abs(local.z) - halfZ); });
    expect(Math.min(...gaps)).toBeGreaterThan(-200);
    expect(Math.min(...gaps)).toBeLessThan(560);
  });

  it.each([750, 1000, 2000, 4000].flatMap((cell) => [false, true].map((isLight) => ({ cell, isLight }))))("клітинка $cell мм, легкий профіль $isLight: на нерівному схилі дрібна сітка біля погреба сходиться з грубою без шпар", ({ cell, isLight }) => {
    const findHeight = (x: number, z: number) => Math.round(x * 0.4 + 900 * Math.sin(x / 2300) + 700 * Math.cos(z / 1700));
    const terrain = buildTerrainTiles({ corner: [-16_000, 0, -16_000], tiles: [2, 2], side: Math.round(16_000 / cell), cell, findHeight, findPaint: () => "grass" });
    const { gaps, checked } = findSeamGaps([...terrain, { id: "cut", kind: "cut", at: [-4500, -9000, -4200], yaw: 45, size: [6000, 18_000, 5000] }], isLight);
    expect(gaps).toEqual([]);
    if (cell > 1000) expect(checked).toBeGreaterThan(20);
  });

  it("друга кімната в тій самій будівлі нової зони не заводить", () => {
    const world = buildHouse(createIds(), "none");
    const ids = createIds();
    const more = applyEdits(world, buildRoom(world, { outline: [[-4000, -4000], [0, -4000], [0, 0], [-4000, 0]], y: 3200, walls: { ...STONE, height: 9000 }, floor: null, name: "Комірчина", group: "Хата" }, (kind) => `in-${ids(kind)}`));
    expect(more.nodes.filter((node) => node.kind === "zone" && node.use === "interior")).toHaveLength(1);
    expect(findBuildingZone(more.nodes, [0, 11_000, 0])).not.toBeNull();
    expect(findBuildingZone(more.nodes, [40_000, 0, 0])).toBeNull();
  });

  it("дім у печерній залі заводить власну зону, а не розчиняється в залі", () => {
    const makeId = createIds();
    const cave = applyEdits(buildWorldFromTemplate("empty"), { put: [{ id: "cave", kind: "zone", use: "interior", at: [0, -2300, 0], size: [30_000, 11_500, 30_000], yaw: 0, name: "Печерна зала" }] });
    const world = applyEdits(cave, buildRoom(cave, { outline: [[-3000, -3000], [3000, -3000], [3000, 3000], [-3000, 3000]], y: 0, walls: STONE, floor: "planks", name: "Хатина", group: "Хатина" }, makeId));
    expect(findBuildingZone(world.nodes, [0, 0, 0])?.group).toBe("Хатина");
    expect(findBuildingZone(world.nodes, [9000, 0, 9000])).toBeNull();
  });

  it.each(["hip", "shed", "vault"] as const)("дах %s обходиться без фронтонів і замінює старий", (shape) => {
    const world = buildHouse(createIds(), "none");
    const ids = createIds();
    const edits = buildRoofOver(world.nodes, "Хата", { shape, material: "thatch", rise: 2000, overhang: 300 }, (kind) => `r-${ids(kind)}`)!;
    expect(kinds(applyEdits(world, edits), "roof")).toHaveLength(1);
    expect(buildRoofOver(world.nodes, "нема", { shape, material: "thatch", rise: 2000, overhang: 300 }, ids)).toBeNull();
  });

  it("склепіння лягає краєм на верх стін, торців не має й тримається каменю", () => {
    const ids = createIds();
    const world = buildHouse(createIds(), "none");
    const vaulted = applyEdits(world, buildRoofOver(world.nodes, "Хата", { shape: "vault", material: "ashlar", rise: 2000, overhang: 600 }, (kind) => `v-${ids(kind)}`)!);
    const [roof] = vaulted.nodes.filter((node): node is RoofNode => node.kind === "roof");
    expect([roof.at, roof.size]).toEqual([[0, 6400, -1000], [10_300, 2000, 8300]]);
    expect(vaulted.nodes.filter((node) => (node.kind === "wall" && node.gable) || node.kind === "block")).toEqual([]);
    expect(fitRoofShape("vault", "ashlar")).toBe("vault");
    expect(fitRoofShape("vault", "thatch")).toBe("hip");
    expect(fitRoofShape("shed", "thatch")).toBe("shed");
    const plastered = world.nodes.map((node): WorldNode => (node.kind === "wall" ? { ...node, material: "plaster" } : node));
    expect(findRoofTrouble(plastered, "Хата", "vault")).toContain("стеля печери");
    const roofOfHouse = plastered.find((node): node is RoofNode => node.kind === "roof")!;
    expect(followRoof(plastered, { put: [{ ...roofOfHouse, shape: "vault" }] }, ids)).toContain("стеля печери");
  });

  it("односхилий дах закриває високий бік і два клини, а наступний дах їх прибирає", () => {
    const ids = createIds();
    const roofOver = (world: WorldDocument, shape: "shed" | "gable") => applyEdits(world, buildRoofOver(world.nodes, "Хата", { shape, material: "thatch", rise: 2000, overhang: 300 }, (kind) => `r-${ids(kind)}`)!);
    const listEnds = (world: WorldDocument) => world.nodes.flatMap((node) => (node.kind === "block" ? [node] : []));
    const shed = roofOver(buildHouse(createIds(), "none"), "shed");
    expect(listEnds(shed).map(({ shape }) => shape).sort()).toEqual(["box", "wedge", "wedge"]);
    expect(listEnds(shed).every((node) => node.material === STONE.material && parseWorldNode(node) !== null)).toBe(true);
    expect(shed.nodes.some((node) => node.kind === "wall" && node.gable)).toBe(false);
    expect(listEnds(roofOver(shed, "shed"))).toHaveLength(3);
    expect(listEnds(roofOver(shed, "gable"))).toEqual([]);
    const lifted = applyEdits(shed, addStorey(shed, "Хата", "planks", (kind) => `s-${ids(kind)}`)!);
    expect(listEnds(lifted).map(({ at }) => at[1] - listEnds(shed)[0].at[1])).toEqual(listEnds(shed).map(() => kinds(lifted, "roof")[0].at[1] - kinds(shed, "roof")[0].at[1]));
  });
});

describe("дах за контуром", () => {
  const buildPlan = (outline: [number, number][], shape: RoofNode["shape"] = "gable") => {
    const ids = createIds();
    const world = applyEdits(buildDocument(), buildRoom(buildDocument(), { outline, y: 0, walls: STONE, floor: null, name: "Дім", group: "Дім" }, ids));
    const edits = buildRoofOver(world.nodes, "Дім", { shape, material: "shingle", rise: 2700, overhang: 600 }, ids);
    return { ids, world, trouble: findRoofTrouble(world.nodes, "Дім", shape), roofed: edits && applyEdits(world, edits) };
  };
  const CORNER: [number, number][] = [[0, 0], [5000, 0], [5000, 6000], [12_000, 6000], [12_000, 11_000], [0, 11_000]];
  const listRoofs = (world: WorldDocument | null) => (world?.nodes ?? []).flatMap((node) => (node.kind === "roof" ? [node] : []));
  const isUnderRoof = (world: WorldDocument, x: number, z: number) => buildWorldSpace(world.nodes, EMPTY_RUNTIME).listSurfaces(x, z).some(({ y }) => y > 3000);

  it.each([["gable", 3], ["hip", 2]] as const)("Г-подібний дім накрито весь (%s, шматків даху: %i), порожній кут лишається під небом", (shape, count) => {
    const { roofed } = buildPlan(CORNER, shape);
    expect(listRoofs(roofed)).toHaveLength(count);
    for (const [x, z] of [[2500, 1000], [2500, 5900], [2500, 8500], [600, 10_500], [11_000, 8500]]) expect(isUnderRoof(roofed!, x, z), `${x} ${z}`).toBe(true);
    expect(isUnderRoof(roofed!, 9000, 2500)).toBe(false);
    for (const node of roofed!.nodes) expect(parseWorldNode(node), node.id).not.toBeNull();
  });

  it("торці Г-подібного дому закриті: своїм фронтоном або двома клинами в довгій стіні", () => {
    const { roofed } = buildPlan(CORNER);
    expect(roofed!.nodes.filter((node) => node.kind === "wall" && node.gable)).toHaveLength(2);
    expect(roofed!.nodes.filter((node) => node.kind === "block" && node.shape === "wedge")).toHaveLength(2);
  });

  it("Т-подібний план теж накривається, а односхилий і заскладний відхиляються з поясненням", () => {
    expect(listRoofs(buildPlan([[0, 0], [12_000, 0], [12_000, 5000], [8000, 5000], [8000, 10_000], [4000, 10_000], [4000, 5000], [0, 5000]]).roofed)).toHaveLength(2);
    for (const shape of ["shed", "vault"] as const) expect(buildPlan(CORNER, shape)).toMatchObject({ roofed: null, trouble: expect.stringMatching(/прямокутний план.*дві прямокутні будівлі/) });
    expect(buildPlan([[0, 0], [12_000, 0], [0, 12_000]])).toMatchObject({ roofed: null, trouble: expect.stringContaining("заскладний") });
    const tower = Array.from({ length: 8 }, (_, index): [number, number] => [Math.round(Math.cos((index * Math.PI) / 4) * 4000), Math.round(Math.sin((index * Math.PI) / 4) * 4000)]);
    expect(listRoofs(buildPlan(tower, "hip").roofed)).toHaveLength(1);
  });

  it("одну стіну підняли — новий поверх і дах усе одно лягають на весь контур, а низьке крило лишається низьким", () => {
    const makeId = createIds();
    const ground = applyEdits(buildDocument(), buildRoom(buildDocument(), { outline: [[0, 0], [9000, 0], [9000, 6000], [0, 6000]], y: 0, walls: STONE, floor: "planks", name: "Дім", group: "Дім" }, makeId));
    const [first] = kinds(ground, "wall") as WallNode[];
    const uneven = applyEdits(ground, { put: [{ ...first, size: [first.size[0], 4000, first.size[2]] }] });
    const listTops = (world: WorldDocument) => (kinds(world, "wall") as WallNode[]).map(({ at, size }) => at[1] + size[1]).sort((a, b) => a - b);
    const taller = applyEdits(uneven, addStorey(uneven, "Дім", "planks", makeId)!);
    expect(listTops(taller)).toEqual([4000, 4000, 4000, 4000, 8000, 8000, 8000, 8000]);
    const roofed = applyEdits(uneven, buildRoofOver(uneven.nodes, "Дім", { shape: "hip", material: "shingle", rise: 2500, overhang: 600 }, makeId)!);
    expect(listTops(roofed)).toEqual([4000, 4000, 4000, 4000]);
    expect((kinds(roofed, "roof")[0] as RoofNode).size[2]).toBeGreaterThan(6000);
    const tall = applyEdits(ground, { put: (kinds(ground, "wall") as WallNode[]).map((wall) => ({ ...wall, size: [wall.size[0], 4200, wall.size[2]] })) });
    const wing = applyEdits(tall, buildRoom(tall, { outline: [[9000, 0], [13000, 0], [13000, 4000], [9000, 4000]], y: 0, walls: STONE, floor: "planks", name: "Дім", group: "Дім" }, makeId));
    expect(listTops(applyEdits(wing, addStorey(wing, "Дім", "planks", makeId)!)).filter((top) => top === 3200).length).toBeGreaterThan(2);
  });

  it("зміна форми чи висоти даху веде за собою фронтони й лишає дах тим самим обʼєктом", () => {
    const { ids, roofed } = buildPlan([[0, 0], [9000, 0], [9000, 6000], [0, 6000]]);
    const change = (world: WorldDocument, patch: (roof: RoofNode) => RoofNode) => {
      const edits = followRoof(world.nodes, { put: [patch(listRoofs(world)[0])] }, ids);
      return typeof edits === "string" ? edits : applyEdits(world, edits);
    };
    const listGables = (world: WorldDocument | string) => (typeof world === "string" ? [] : world.nodes.flatMap((node) => (node.kind === "wall" && node.gable ? [node.gable] : [])));
    const hip = change(roofed!, (roof) => ({ ...roof, shape: "hip" })) as WorldDocument;
    expect(listGables(hip)).toEqual([]);
    expect(listRoofs(hip).map(({ id }) => id)).toEqual(listRoofs(roofed).map(({ id }) => id));
    const vault = change(roofed!, (roof) => ({ ...roof, shape: "vault" })) as WorldDocument;
    expect([listGables(vault), listRoofs(vault).map(({ id, at }) => [id, at[1]])]).toEqual([[], [[listRoofs(roofed)[0].id, 3200]]]);
    expect(listGables(change(vault, (roof) => ({ ...roof, shape: "gable" })))).toHaveLength(2);
    expect(listGables(change(hip, (roof) => ({ ...roof, shape: "gable" })))).toEqual(listGables(roofed!));
    expect(listGables(change(roofed!, (roof) => ({ ...roof, size: [roof.size[0], 4000, roof.size[2]] })))[0]).toBeGreaterThan(listGables(roofed!)[0]);
    expect(change(buildPlan(CORNER).roofed!, (roof) => ({ ...roof, shape: "shed" }))).toContain("прямокутний план");
  });
});

describe("рівні", () => {
  it("називає поверхи по порядку й не дублює", () => {
    const ids = createIds();
    let settings = DEFAULT_WORLD_SETTINGS;
    for (const floor of [0, 3200, 6400, 9600, 12_800, 16_000, -3000, 100]) settings = ensureLevel(settings, floor, 3200, ids).settings;
    expect(settings.levels.map(({ name }) => name)).toEqual(["Погріб", "Перший поверх", "Другий поверх", "Третій поверх", "Четвертий поверх", "Пʼятий поверх", "Рівень 6"]);
  });
});

describe("сходи й перекриття", () => {
  const upper = buildTestSlab("up", { at: [0, 3000, 0] });
  it("знаходить найближче перекриття вгорі", () => {
    expect(findFloorAbove([upper, buildTestSlab("far", { at: [0, 9000, 0] })], [0, 0, 0])?.id).toBe("up");
    expect(findRise([], [0, 500, 0])).toBe(3000);
  });
  it("низькі сходи прорізу не потребують", () => {
    const stairs = buildStairs({ at: [0, 0, 0], yaw: 0, width: 1000, rise: 1000, turn: "none", material: "timber", hasRail: true }, "s");
    expect(openSlabForStairs(upper, stairs, createIds())).toBeNull();
    const aside = buildStairs({ at: [50_000, 0, 0], yaw: 0, width: 1000, rise: 3000, turn: "left", material: "timber", hasRail: true }, "s");
    expect(openSlabForStairs(upper, aside, createIds())).toBeNull();
  });
  it("сходи відступають від стіни, а задовгий марш обертається", () => {
    const wide = buildTestSlab("up", { at: [0, 3000, 0], size: [9000, 200, 6000] });
    const place = (at: [number, number, number], rise = 3000) => fitStairs([wide], buildStairs({ at, yaw: 0, width: 1200, rise, turn: "none", material: "timber", hasRail: true }, "s"));
    expect(place([0, 0, -2000])).toMatchObject({ yaw: 0, at: [0, 0, -2000] });
    expect(place([4400, 0, -2000])).toMatchObject({ yaw: 0, at: [3740, 0, -2000] });
    expect(place([-3000, 0, 1500])).toMatchObject({ yaw: 90, at: [-3000, 0, 1500] });
    expect(place([0, 0, 0], 12_000)).toMatchObject({ yaw: 0, at: [0, 0, 0] });
    expect(place([90_000, 0, 0])).toMatchObject({ yaw: 0, at: [90_000, 0, 0] });
  });
  it("крізь дах сходи стають на підлогу, над якою є наступний поверх, а без нього чи без місця — причина відмови", () => {
    const house = buildHouse(createIds(), "none");
    expect(findStairsFoot(house.nodes, [[1000, 3200, 0], [1200, 60, -200]])).toEqual([1200, 60, -200]);
    expect(findStairsFoot(house.nodes, [[1000, 3200, 0]])).toBeNull();
    const plan = (at: [number, number, number], rise = 3140) => findStairsTrouble(house.nodes, fitStairs(house.nodes, buildStairs({ at, yaw: 0, width: 1200, rise, turn: "none", material: "timber", hasRail: true }, "s")))?.short ?? null;
    expect(plan([0, 60, -3000])).toBeNull();
    expect(plan([0, 3200, 0])).toContain("немає наступного");
    expect(plan([0, 60, 0], 9000)).toContain("не вміщуються");
  });
  /// refused — скільки зі 100 спроб (25 місць × 4 повороти) справді не мають де стати.
  it.each<[width: number, depth: number, turn: StairsNode["turn"], refused: number]>([
    [5000, 5000, "none", 100], [5000, 5000, "left", 0], [5000, 7000, "none", 0], [5000, 7000, "right", 0], [6000, 6000, "none", 4], [6000, 6000, "right", 0], [6000, 8000, "none", 0], [9144, 7620, "none", 0], [9144, 7620, "left", 0],
  ])("у домі %d×%d мм сходи (%s) стають, де є місце, і ними піднімаються й спускаються", (width, depth, turn, refused) => {
    const makeId = createIds();
    const [x, z] = [width / 2, depth / 2];
    const ground = applyEdits(buildWorldFromTemplate("empty"), buildRoom(buildDocument(), { outline: [[-x, -z], [x, -z], [x, z], [-x, z]], y: 0, walls: { ...STONE, height: 3048 }, floor: "planks", name: "Дім", group: "Дім" }, makeId));
    const house = applyEdits(ground, addStorey(ground, "Дім", "planks", makeId)!);
    const shares = [-0.4, -0.2, 0, 0.2, 0.4];
    const wanted = shares.flatMap((left) => shares.flatMap((near) => [0, 90, 180, 270].map((yaw) => {
      const at: [number, number, number] = [left * width, 60, near * depth];
      return fitStairs(house.nodes, buildStairs({ at, yaw, width: 1200, rise: findRise(house.nodes, at), turn, material: "timber", hasRail: true }, "climb", { group: "Дім" }));
    })));
    const fitting = wanted.filter((stairs) => !findStairsTrouble(house.nodes, stairs));
    expect(wanted.length - fitting.length).toBe(refused);
    // Сусідні спроби часто притягуються в те саме місце: перевіряємо його один раз.
    const placed = [...new Map(fitting.map((stairs) => [JSON.stringify(stairs), stairs])).values()];
    const corners = [[-1, -1], [1, -1], [1, 1], [-1, 1]].map(([left, near]) => [left * (x - 700), near * (z - 700)]);
    const stuck = placed.filter((stairs) => {
      const world = applyEdits(house, addStairs(house.nodes, stairs, makeId));
      const isClimbed = corners.some(([ax, az]) => corners.some(([bx, bz]) => canWalk(world, [ax, 60, az], [bx, 3048, bz]).ok && canWalk(world, [bx, 3048, bz], [ax, 60, az]).ok));
      return !isClimbed || inspectWorld(world).some(({ nodeId }) => nodeId === "climb");
    });
    expect(stuck.map(({ at, yaw }) => ({ at, yaw }))).toEqual([]);
  }, 180_000);
  it.each<[StairsNode["turn"], slope: number]>([["none", 0.8], ["none", 1], ["right", 0.8], ["left", 1]])("де б не стояв дім, сходами (%s, нахил %d) піднімаються й спускаються", (turn, slope) => {
    const floors = [buildTestSlab("down", { at: [0, 0, 0], size: [12_000, 200, 12_000] }), buildTestSlab("up", { at: [0, 3000, 0], size: [12_000, 200, 12_000] })];
    const stairs = buildStairs({ at: [0, 0, 0], yaw: 180, width: 1200, rise: 3000, turn, material: "timber", hasRail: true }, "s");
    const world = applyEdits(buildDocument(floors), addStairs(floors, { ...stairs, size: [1200, 3000, (turn === "none" ? 3000 : 1500) / slope] }, createIds()));
    const stuck = Array.from({ length: 25 }, (_, index) => index * 10).filter((shift) => {
      const moved = { ...world, nodes: world.nodes.map((node) => ({ ...node, at: [node.at[0] + shift, node.at[1], node.at[2] + shift] }) as WorldNode) };
      const [foot, top] = [[shift, 0, 2500 + shift], [shift, 3000, shift - 5200]] as [number, number, number][];
      return !canWalk(moved, foot, top).ok || !canWalk(moved, top, foot).ok;
    });
    expect(stuck).toEqual([]);
  }, 60_000);
  it("підняте перекриття тягне сходи за собою, чужі не чіпає", () => {
    const stairs = buildStairs({ at: [0, 0, -1500], yaw: 0, width: 1000, rise: 3000, turn: "none", material: "timber", hasRail: true }, "s");
    const ladder: WorldNode = { id: "l", kind: "ladder", at: [1000, 0, 0], yaw: 0, size: [600, 3000, 160], material: "timber" };
    const lifted = { ...upper, at: [0, 4000, 0] as const };
    const fitted = refitStairs([stairs, ladder, { ...ladder, id: "other", at: [90_000, 0, 0] }, upper], upper, lifted);
    expect(fitted).toMatchObject([{ id: "s", size: [1000, 4000, 5000] }, { id: "l", size: [600, 4000, 160] }]);
    expect(refitStairs([stairs], upper, upper)).toEqual([]);
    expect(refitStairs([stairs], upper, { ...upper, at: [0, 0, 0] })).toEqual([]);
  });
  it("драбина без перекриття стоїть сама", () => {
    expect(addLadder([], [0, 0, 0], 0, createIds()).put).toHaveLength(1);
    expect(addLadder([buildTestSlab("up", { at: [0, 3000, 0], holes: Array.from({ length: 12 }, () => ({ x: 0, z: 0, w: 20, d: 20 })) })], [0, 0, 0], 0, createIds()).put).toHaveLength(1);
  });
});

describe("міст", () => {
  it("зʼєднує різні береги й проходиться пішки", () => {
    const bridge = buildBridge({ from: [0, 0, 0], to: [10_000, 1200, 0], width: 2000, style: "planks", rise: 200 }, "b")!;
    expect(bridge).toMatchObject({ yaw: 90, drop: 1200, size: [2000, 220, 10_500] });
    const banks: WorldNode[] = [buildTestSlab("a", { at: [-3000, 0, 0] }), buildTestSlab("c", { at: [13_000, 1200, 0] })];
    expect(findWorldPath(buildWorldSpace([bridge, ...banks], EMPTY_RUNTIME), { from: [-3000, 0, 0], goal: [13_000, 1200, 0], body: findActorBody("MEDIUM"), mode: "walk" })).toMatchObject({ ok: true });
    expect(buildBridge({ from: [0, 0, 0], to: [100, 0, 0], width: 2000, style: "rope", rise: 0 }, "b")).toBeNull();
    expect("drop" in buildBridge({ from: [0, 0, 0], to: [5000, 0, 0], width: 2000, style: "stone", rise: 0 }, "b")!).toBe(false);
  });
});
