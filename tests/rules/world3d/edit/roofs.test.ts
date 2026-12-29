import { describe, expect, it } from "vitest";
import { buildRoom, isRoofEnd } from "@/rules/world3d/edit/building";
import { applyEdits } from "@/rules/world3d/edit/document";
import { buildRoofOver, findHouseRoof, findRoofTrouble, followRoof } from "@/rules/world3d/edit/roofs";
import { EMPTY_RUNTIME, type RoofNode, type WallNode, type WorldDocument } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { placeLocal, rotateFlat } from "@/rules/world3d/units";
import { buildDocument, buildTestWall, createIds } from "./helpers";

type Outline = [number, number][];
const buildWalls = (outline: Outline, thickness = 300) =>
  applyEdits(buildDocument(), buildRoom(buildDocument(), { outline, y: 0, walls: { height: 3200, thickness, material: "fieldstone" }, floor: null, name: "Дім", group: "Дім" }, createIds()));
const cover = (world: WorldDocument, shape: RoofNode["shape"], rise = 2700) => {
  const ids = createIds();
  return applyEdits(world, buildRoofOver(world.nodes, "Дім", { shape, material: "shingle", rise, overhang: 600 }, (kind) => `r-${ids(kind)}`)!);
};
const listRoofs = (world: WorldDocument) => world.nodes.flatMap((node) => (node.kind === "roof" ? [node] : []));
const listGables = (world: WorldDocument) => world.nodes.flatMap((node) => (node.kind === "wall" && node.gable ? [node] : []));
const isUnderRoof = (world: WorldDocument, x: number, z: number) => buildWorldSpace(world.nodes, EMPTY_RUNTIME).listSurfaces(x, z).some(({ y }) => y > 3000);

it("дах дому — головна частина: ні крило, ні навіс, ні сусідній дім", () => {
  const roofed = cover(buildWalls([[0, 0], [12_000, 0], [12_000, 1000], [16_000, 1000], [16_000, 5000], [12_000, 5000], [12_000, 6000], [0, 6000]]), "hip").nodes;
  const main = listRoofs({ ...buildDocument(), nodes: roofed }).find(({ name }) => name === "Дах")!;
  const huge = { ...main, size: [90_000, 2000, 90_000] as [number, number, number] };
  expect(findHouseRoof([{ ...huge, id: "lean", name: "Навіс" }, { ...huge, id: "far", group: "Хата" }, ...roofed.toReversed()], "Дім")).toEqual(main);
  expect(findHouseRoof(roofed, "Хата")).toBeNull();
});

describe("дах над крилами", () => {
  /// Головна частина 12 × 6 м від початку координат, крило 4 × 4 м з кожного з чотирьох боків.
  it.each<[string, Outline, inWing: [number, number], outside: [number, number]]>([
    ["праворуч", [[0, 0], [12_000, 0], [12_000, 1000], [16_000, 1000], [16_000, 5000], [12_000, 5000], [12_000, 6000], [0, 6000]], [14_500, 3000], [14_500, -1500]],
    ["ліворуч", [[0, 0], [12_000, 0], [12_000, 6000], [0, 6000], [0, 5000], [-4000, 5000], [-4000, 1000], [0, 1000]], [-2500, 3000], [-2500, -1500]],
    ["позаду", [[0, 0], [12_000, 0], [12_000, 6000], [8000, 6000], [8000, 10_000], [4000, 10_000], [4000, 6000], [0, 6000]], [6000, 8500], [1500, 8500]],
    ["спереду", [[0, 0], [4000, 0], [4000, -4000], [8000, -4000], [8000, 0], [12_000, 0], [12_000, 6000], [0, 6000]], [6000, -2500], [1500, -2500]],
  ])("крило %s накрите до торця, а двір поруч — ні", (_, outline, inWing, outside) => {
    for (const shape of ["gable", "hip"] as const) {
      const roofed = cover(buildWalls(outline), shape);
      expect(listRoofs(roofed)).toHaveLength(2);
      expect([isUnderRoof(roofed, 6000, 3000), isUnderRoof(roofed, ...inWing), isUnderRoof(roofed, ...outside)]).toEqual([true, true, false]);
    }
  });

  /// Г-подібний дім: крило врівень із торцем головної частини, з кожного з чотирьох кутів і для обох напрямів хребта.
  const corner = (flipX: boolean, flipZ: boolean, isTurned: boolean) => ([x, z]: [number, number]): [number, number] => {
    const [atX, atZ] = [flipX ? 12_000 - x : x, flipZ ? 6000 - z : z];
    return isTurned ? [atZ, atX] : [atX, atZ];
  };
  const turnToOutline = (points: Outline, place: (point: [number, number]) => [number, number], isMirrored: boolean) => (isMirrored ? points.map(place).reverse() : points.map(place));
  const BOX: Outline = [[0, 0], [9000, 0], [9000, 5000], [0, 5000]];
  const L_SHAPE: Outline = [[0, 0], [12_000, 0], [12_000, 11_000], [7000, 11_000], [7000, 6000], [0, 6000]];
  it.each([[false, false, false], [true, false, false], [false, true, false], [true, true, false], [false, false, true], [true, true, true]])("дах крила не стирчить із фронтону (віддзеркалено %s %s, повернуто %s)", (flipX, flipZ, isTurned) => {
    const place = corner(flipX, flipZ, isTurned);
    const roofed = cover(buildWalls(turnToOutline(L_SHAPE, place, [flipX, flipZ, isTurned].filter(Boolean).length % 2 === 1)), "gable");
    const space = buildWorldSpace(roofed.nodes, EMPTY_RUNTIME);
    const main = listRoofs(roofed).find(({ name }) => name === "Дах")!;
    const listAbove = (x: number, z: number) => space.listSurfaces(...place([x, z])).filter(({ y }) => y > 2000);
    const strangers = [170, 300, 450, 590].flatMap((out) => [200, 1500, 3000, 4500, 5500].flatMap((z) => listAbove(12_000 + out, z))).filter(({ supportId }) => supportId !== main.id);
    expect(strangers).toEqual([]);
    /// Обидва шматки крила — один схил: на стику біля стіни головної частини нема ні сходинки, ні дірки.
    for (const x of [7400, 8000, 9500, 11_000, 11_600]) {
      const [before, after] = [6050, 5950].map((z) => Math.max(...listAbove(x, z).map(({ y }) => y)));
      expect(Math.abs(before - after)).toBeLessThan(5);
    }
    expect([listAbove(9500, 10_500).length > 0, listAbove(3000, 8500)]).toEqual([true, []]);
  });

  /// Верх фронтону ховається в дошках: вище площини схилу — пробиває дах, нижче споду дощок (115 мм упоперек) — світить щілиною.
  it.each([100, 300, 600].flatMap((thickness) => [900, 2700, 5400].map((rise) => [thickness, rise])))("фронтон стіни %d мм під дахом заввишки %d мм не пробиває його й не лишає щілини", (thickness, rise) => {
    for (const outline of [L_SHAPE, BOX]) {
      const roofed = cover(buildWalls(outline, thickness), "gable", rise);
      expect(listGables(roofed).length).toBeGreaterThan(1);
      for (const { at, size, yaw, gable = 0 } of listGables(roofed)) for (const share of [-1, -0.5, 0, 0.5, 1]) {
        const [x, , z] = placeLocal(at, yaw, [(size[0] / 2) * share, 0, 0]);
        const [plane, slope] = listRoofs(roofed).flatMap((roof): [number, number][] => {
          const local = rotateFlat(x - roof.at[0], z - roof.at[2], -roof.yaw);
          const steepness = (roof.size[1] * 2) / roof.size[2];
          return Math.abs(local.x) <= roof.size[0] / 2 ? [[roof.at[1] + roof.size[1] - Math.abs(local.z) * steepness, steepness]] : [];
        }).sort(([one], [other]) => other - one)[0];
        const depth = plane - (at[1] + size[1] + gable * (1 - Math.abs(share)));
        expect(depth).toBeGreaterThan(60);
        expect(depth).toBeLessThan(115 * Math.hypot(1, slope));
      }
    }
  });

  it("стіни під фронтоном переставлено, а вікна стоять, де стояли, і повторний дах нічого не зсуває", () => {
    for (const outline of [L_SHAPE, BOX]) {
      const bare = buildWalls(outline, 600);
      const windowed = { ...bare, nodes: bare.nodes.map((node) => (node.kind === "wall" && node.size[0] > 4000 ? { ...node, openings: [{ id: `o-${node.id}`, kind: "window" as const, at: 300, width: 900, height: 1200, sill: 900 }] } : node)) };
      const listWindows = (world: WorldDocument) => world.nodes.flatMap((node) => (node.kind === "wall" ? node.openings.map(({ id, at }) => [id, ...placeLocal(node.at, node.yaw, [at, 0, 0]).map(Math.round)].join()) : [])).sort();
      const listShapes = (world: WorldDocument) => world.nodes.flatMap((node) => (node.kind === "wall" || node.kind === "roof" ? [[node.kind, ...node.at, ...node.size, node.yaw].join()] : [])).sort();
      const roofed = cover(windowed, "gable");
      expect(listWindows(roofed)).toEqual(listWindows(windowed));
      /// Ріг лише переходить від стіни до стіни: ні накладки, ні дірки.
      const measureWalls = (world: WorldDocument) => world.nodes.reduce((sum, node) => sum + (node.kind === "wall" ? node.size[0] : 0), 0);
      expect(measureWalls(roofed)).toBe(measureWalls(windowed));
      const opened = { ...roofed, nodes: roofed.nodes.filter(({ kind }) => kind !== "roof") };
      expect(listShapes(cover(opened, "gable"))).toEqual(listShapes(roofed));
    }
  });

  it("висоту крила можна міняти за будь-який його шматок: дах лишається цілим", () => {
    const roofed = cover(buildWalls(L_SHAPE), "gable");
    const shapes = (world: WorldDocument) => listRoofs(world).map(({ at, size }) => [...at, ...size].map((value) => Math.round(value / 20)).join()).sort();
    const higher = shapes(cover(buildWalls(L_SHAPE), "gable", 3600));
    expect(listRoofs(roofed)).toHaveLength(3);
    for (const roof of listRoofs(roofed)) {
      const lifted = { ...roof, size: [roof.size[0], Math.round((roof.size[1] * 4) / 3), roof.size[2]] as const };
      const followed = followRoof(roofed.nodes, { put: [lifted] }, createIds());
      const next = applyEdits(roofed, typeof followed === "string" ? {} : followed);
      expect(shapes(next)).toEqual(higher);
      expect(next.nodes.find(({ id }) => id === roof.id)?.at[0]).toBe(roof.at[0]);
    }
  });

  it("знятий дах забирає свої фронтони, а чужих не чіпає", () => {
    const roofed = cover(buildWalls(L_SHAPE), "gable");
    const strip = (names: string[]) => {
      const followed = followRoof(roofed.nodes, { remove: listRoofs(roofed).filter(({ name = "" }) => names.includes(name)).map(({ id }) => id) }, createIds());
      return applyEdits(roofed, typeof followed === "string" ? {} : followed);
    };
    const listEnds = (world: WorldDocument) => [...listGables(world), ...world.nodes.filter(isRoofEnd)].map(({ at }) => (at[2] > 8000 ? "крило" : "дім"));
    expect(new Set(listEnds(roofed))).toEqual(new Set(["крило", "дім"]));
    expect(new Set(listEnds(strip(["Дах крила"])))).toEqual(new Set(["дім"]));
    expect(new Set(listEnds(strip(["Дах"])))).toEqual(new Set(["крило"]));
    expect(listEnds(strip(["Дах", "Дах крила"]))).toEqual([]);
    const doubled = { ...roofed, nodes: [...roofed.nodes, ...listRoofs(roofed).map((roof) => ({ ...roof, id: `${roof.id}-копія` }))] };
    const lifted = followRoof(doubled.nodes, { remove: listRoofs(roofed).map(({ id }) => id) }, createIds());
    expect(listEnds(applyEdits(doubled, typeof lifted === "string" ? {} : lifted))).toEqual(listEnds(roofed));
    const other = followRoof(roofed.nodes, { remove: [roofed.nodes.find(({ kind }) => kind === "wall")!.id] }, createIds());
    expect(other).not.toHaveProperty("put");
  });

  it("крило на крилі — заскладний план, і про це сказано", () => {
    const chain = buildWalls([[0, 0], [12_000, 0], [12_000, 1000], [16_000, 1000], [16_000, -6000], [19_000, -6000], [19_000, 5000], [12_000, 5000], [12_000, 6000], [0, 6000]]);
    expect(findRoofTrouble(chain.nodes, "Дім", "gable")).toContain("заскладний");
  });
});

describe("торці під дахом", () => {
  const house = buildWalls([[0, 0], [9000, 0], [9000, 6000], [0, 6000]]);

  it("навіс без однієї довгої стіни теж має обидва фронтони", () => {
    const barn = { ...house, nodes: house.nodes.filter((node) => !(node.kind === "wall" && node.size[0] > 8000 && node.at[2] < 1000)) };
    const roofed = cover(barn, "gable");
    expect(barn.nodes).toHaveLength(house.nodes.length - 1);
    expect(listGables(roofed).map(({ at }) => at[0]).sort((a, b) => a - b)).toEqual([0, 9000]);
    expect(listGables(cover(barn, "gable", 180))).toEqual([]);
  });

  it("під майже пласким дахом закривати нічого", () => {
    expect(listGables(cover(house, "gable", 180))).toEqual([]);
    expect(cover(house, "shed", 180).nodes.some(({ kind }) => kind === "block")).toBe(false);
  });
});

describe("дах, який міняють руками", () => {
  const change = (world: WorldDocument, roof: RoofNode, rise: number) => {
    const edits = { put: [{ ...roof, size: [roof.size[0], rise, roof.size[2]] as const }] };
    return { edits, followed: followRoof(world.nodes, edits, createIds()) };
  };
  const roofed = cover(buildWalls([[0, 0], [9000, 0], [9000, 6000], [0, 6000]]), "gable");
  const [roof] = listRoofs(roofed);

  it.each<[string, RoofNode]>([
    ["без групи", { ...roof, group: undefined }], ["з групи без стін", { ...roof, group: "Альтанка" }], ["піднятий над будинком", { ...roof, at: [roof.at[0], roof.at[1] + 5000, roof.at[2]] }],
    ["відсунутий убік", { ...roof, at: [roof.at[0] + 30_000, roof.at[1], roof.at[2]] }], ["вужчий за дім", { ...roof, size: [roof.size[0], roof.size[1], 3000] }],
  ])("%s міняється сам, стін і фронтонів не чіпає", (_, loose) => {
    const world = { ...roofed, nodes: roofed.nodes.map((node) => (node.id === roof.id ? loose : node)) };
    const { edits, followed } = change(world, loose, 4000);
    expect(followed).toBe(edits);
  });

  it("на своєму місці тягне фронтони за собою", () => {
    const { followed } = change(roofed, roof, 4000);
    expect(typeof followed === "string" ? followed : followed.put?.filter((node): node is WallNode => node.kind === "wall" && (node.gable ?? 0) > listGables(roofed)[0].gable!)).toHaveLength(2);
  });

  it("без жодної стіни дах не будується, і причину названо", () => {
    expect(findRoofTrouble([{ ...buildTestWall("w"), group: "Інша" }], "Дім", "hip")).toContain("немає");
  });
});
