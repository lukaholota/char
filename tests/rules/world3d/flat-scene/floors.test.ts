import { describe, expect, it } from "vitest";
import { MAP_TILES } from "@/lib/refs/map-tiles";
import { buildTileLook, type TerrainItem, type TerrainRoom } from "@/rules/map-terrain";
import { buildShapePoints, findItemOutline, isInsideOutline } from "@/rules/map-terrain-geometry";
import { buildFloors, findCover } from "@/rules/world3d/flat-scene/build-floors";
import { buildGround, findGroundGrid } from "@/rules/world3d/flat-scene/build-ground";
import { convertFlatScene } from "@/rules/world3d/flat-scene/convert-flat-scene";
import { DIFFICULT_PAINTS, type SlabNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildWorldSpace } from "@/rules/world3d/space";
import { createIds } from "../edit/helpers";
import { ASPECT, at, buildChoice, buildInn, buildRandom, buildScene, INN } from "./helpers";

type Place = [left: number, top: number, right: number, bottom: number];
const listCorners = ([left, top, right, bottom]: Place) => [at(left, top), at(right, top), at(right, bottom), at(left, bottom)];
const buildRoom = (z: number, points: TerrainRoom["points"], tile: string | null, patch: Partial<TerrainRoom> = {}): TerrainRoom =>
  ({ id: `room${z}`, z, kind: "room", points, corners: points.map(() => 0), floor: tile ? buildTileLook(tile) : null, wall: null, isMerged: false, blocksSight: true, ...patch });
const buildEraser = (z: number, place: Place, target: "both" | "floor" | "walls"): TerrainItem => ({ id: `gum${z}`, z, kind: "erase", points: listCorners(place), target });

const GRID = findGroundGrid(INN);
const lay = (terrain: TerrainItem[]) => buildFloors(terrain, INN, GRID, createIds());
const listSlabs = (nodes: readonly WorldNode[]) => nodes.filter((node): node is SlabNode => node.kind === "slab");
const findSlab = (slabs: readonly SlabNode[], x: number, y: number) => {
  const [px, pz] = [(x - 0.5) * INN.width, (y - 0.5) * INN.depth];
  return slabs.filter(({ at: [cx, , cz], size: [width, , depth] }) => Math.abs(px - cx) <= width / 2 && Math.abs(pz - cz) <= depth / 2);
};

const HALL = buildRoom(0, listCorners([0.2, 0.2, 0.8, 0.8]), "map-tiles/planks");
const POND = buildRoom(1, listCorners([0.4, 0.4, 0.5, 0.6]), "map-tiles/water");
const TOWER = buildRoom(2, buildShapePoints("circle", at(0.7, 0.3), at(0.9, 0.7), ASPECT), "map-tiles/rock");

describe("підлоги з «Місцевості»", () => {
  it("підлога лягає плитою з матеріалом за плиткою", () => {
    const { nodes, left } = lay([HALL]);
    const [slab, ...others] = listSlabs(nodes);
    expect([others, left, slab.material, slab.group]).toEqual([[], 0, "planks", "Підлога 1"]);
    const step = 500;
    expect(Math.abs(slab.size[0] - INN.width * 0.6)).toBeLessThanOrEqual(step);
    expect(Math.abs(slab.size[2] - INN.depth * 0.6)).toBeLessThanOrEqual(step);
  });

  it("висота ходу в кожній кімнаті та сама до міліметра", () => {
    const terrain = [HALL, POND, TOWER, buildEraser(3, [0.3, 0.25, 0.35, 0.3], "floor")];
    const ground = buildGround(GRID, () => "grass");
    const [before, after] = [ground, [...ground, ...lay(terrain).nodes]].map((nodes) => buildWorldSpace(nodes));
    const random = buildRandom(7);
    for (let step = 0; step < 1500; step += 1) {
      const [x, z] = [(random() - 0.5) * INN.width * 1.1, (random() - 0.5) * INN.depth * 1.1];
      const tops = [before, after].map((space) => Math.max(...space.listSurfaces(x, z).map(({ y }) => y)));
      expect(tops, `${x} ${z}`).toEqual([0, 0]);
    }
  });

  it("видно верхню підлогу; вода й гумка лишають землю", () => {
    const { nodes, left } = lay([HALL, POND, TOWER, buildEraser(3, [0.25, 0.25, 0.35, 0.5], "floor"), buildEraser(4, [0.55, 0.3, 0.65, 0.7], "walls")]);
    const slabs = listSlabs(nodes);
    const look = (x: number, y: number) => findSlab(slabs, x, y).map(({ material }) => material);
    expect([look(0.38, 0.7), look(0.75, 0.5), look(0.6, 0.5), look(0.45, 0.5), look(0.3, 0.4), look(0.1, 0.5)]).toEqual([["planks"], ["rock"], ["planks"], [], [], []]);
    expect(left).toBe(1);
  });

  it("край круглої й скісної кімнати йде за малюнком, плити не перекриваються", () => {
    const wedge = buildRoom(0, [at(0.1, 0.1), at(0.5, 0.2), at(0.3, 0.9)], "map-tiles/planks");
    for (const room of [TOWER, wedge]) {
      const slabs = listSlabs(lay([room]).nodes);
      const outline = findItemOutline(room, ASPECT);
      let wrong = 0;
      for (let row = 0; row < 100; row += 1) for (let column = 0; column < 200; column += 1) {
        const [x, y] = [(column + 0.501) / 200, (row + 0.501) / 100];
        const found = findSlab(slabs, x, y);
        expect(found.length).toBeLessThanOrEqual(1);
        if (found.length !== Number(isInsideOutline({ x: x * 100, y: (y * 100) / ASPECT }, outline))) wrong += 1;
      }
      const filled = slabs.reduce((sum, { size }) => sum + size[0] * size[2], 0) / (INN.width * INN.depth);
      expect(wrong / 20_000).toBeLessThan(filled * 0.12);
    }
  });

  it("найхимерніша мапа не дає понад 120 плит, а підлога за краєм мапи не потрібна", () => {
    const random = buildRandom(3);
    const many = Array.from({ length: 300 }, (_, z) => {
      const [x, y] = [random() * 0.9, random() * 0.9];
      return buildRoom(z, buildShapePoints("circle", at(x, y), at(x + 0.1, y + 0.1), ASPECT), z % 2 ? "map-tiles/planks" : "map-tiles/rock");
    });
    const slabs = listSlabs(lay(many).nodes);
    expect(slabs.length).toBeGreaterThan(10);
    expect(slabs.length).toBeLessThanOrEqual(120);
    const [wide] = listSlabs(lay([buildRoom(0, listCorners([-1, -1, 2, 2]), "map-tiles/planks")]).nodes);
    expect(wide.size[0]).toBeLessThanOrEqual(INN.width + 500);
    expect(wide.size[2]).toBeLessThanOrEqual(INN.depth + 500);
  });

  it("на величезній мапі підлоги лишаються в 2D і названі", () => {
    const size = { width: 200_000, depth: 100_000 };
    expect(buildFloors([HALL], size, findGroundGrid(size), createIds())).toMatchObject({ nodes: [], left: 1, painted: 0 });
  });

  it("трава, земля й пісок стають фарбою землі, а не плитою", () => {
    const { nodes, findPaint, painted, left } = lay([buildRoom(0, listCorners([0.2, 0.2, 0.8, 0.8]), "map-tiles/grass"), buildRoom(1, listCorners([0.6, 0.4, 0.7, 0.6]), "map-tiles/planks")]);
    expect([listSlabs(nodes).length, painted, left]).toEqual([1, 1, 0]);
    expect([findPaint(0, 0), findPaint(INN.width * 0.15, 0), findPaint(INN.width * 0.4, 0), findPaint(-1e6, 1e6)]).toEqual(["grass", null, null, null]);
  });

  it("кожна плитка бібліотеки має покриття або лишається на мапі свідомо", () => {
    const covers = MAP_TILES.map(({ key, category }) => ({ category, cover: findCover({ tile: key, isDifficult: false }) }));
    expect(new Set(covers.filter(({ cover }) => !cover).map(({ category }) => category))).toEqual(new Set(["water", "roof", "wall", "snow"]));
    expect(covers.some(({ cover }) => cover && "paint" in cover && DIFFICULT_PAINTS.includes(cover.paint))).toBe(false);
    const read = (slug: string) => findCover({ tile: `map-tiles/${slug}`, isDifficult: false });
    expect(["planks-dark", "brick-floor", "cave-floor", "ice"].map(read)).toEqual(["darkwood", "brick", "rock", "ice"].map((slab) => ({ slab })));
    expect(["mud", "sand", "moss"].map(read)).toEqual(["earth", "sand", "moss"].map((paint) => ({ paint })));
    expect(["mud", "snow"].map((slug) => findCover({ tile: `map-tiles/${slug}`, isDifficult: true }))).toEqual([{ paint: "mud" }, { paint: "snow" }]);
    expect([findCover({ tile: "map-tiles/planks", isWater: true, isDifficult: false }), findCover({ tile: "games/5/tiles/own", isDifficult: false })]).toEqual([null, null]);
  });

  it("нова сцена дістає підлогу, а решту «Місцевості» названо з кількістю", () => {
    const scene = buildScene({ walls: buildInn().walls, terrain: [HALL, POND, { ...TOWER, floor: null, blocksSight: false, wall: { look: null, thickness: 5 } }] });
    const result = convertFlatScene(scene, buildChoice(), createIds());
    expect(listSlabs(result?.world.nodes ?? []).filter(({ name }) => name === "Підлога 1").length).toBeGreaterThan(0);
    expect(result?.leftovers).toEqual(["Намальовані підлоги, яких у 3D немає (вода, сніг, дахи, свої плитки): лишились на мапі (1)", "Намальовані стіни, які не закривають огляду: лишились на мапі (1)"]);
  });
});
