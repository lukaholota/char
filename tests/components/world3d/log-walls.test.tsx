import { describe, expect, it } from "vitest";
import { listLogs } from "@/components/games/world3d/build-logs";
import { drawWall } from "@/components/games/world3d/build-structures";
import { findWallSwings } from "@/components/games/world3d/door-swing";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { findLayerIndex } from "@/components/games/world3d/surface-layers";
import { findWallSite, listNeighbours } from "@/components/games/world3d/wall-site";
import { EMPTY_RUNTIME, type WallNode, type WorldNode } from "@/rules/world3d/nodes";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";

const hut = LIBRARY_ASSEMBLIES.find(({ name }) => name === "Хата")!.build();
const walls = hut.filter((node): node is WallNode => node.kind === "wall");

function measure(wall: WallNode, isLight: boolean, nodes: readonly WorldNode[] = hut) {
  const writer = new MeshWriter(isLight);
  drawWall(writer, wall, EMPTY_RUNTIME, () => 1, findWallSite(wall, null, listNeighbours(nodes)), findWallSwings(wall, nodes));
  const geometry = writer.build();
  geometry.computeBoundingBox();
  return { triangles: writer.vertexCount / 3, box: geometry.boundingBox! };
}

describe("зруб", () => {
  it("на розі сусідні стіни лежать зі зсувом на пів колоди", () => {
    const [front, side] = [0, 90].map((yaw) => listLogs({ id: "wall", yaw, size: [6000, 2743, 305] }));
    const course = front[0].top;
    for (const { middle } of side) expect(Math.min(...front.map((log) => Math.abs(log.middle - middle)))).toBeCloseTo(course / 2);
    expect(side.at(-1)!.top).toBeCloseTo(2.743);
  });

  it("кути мають випуски за сусідню стіну, а висота стіни та сама", () => {
    for (const wall of walls) {
      const { box } = measure(wall, false);
      expect(box.max.x).toBeGreaterThan(wall.size[0] / 2000 + 0.1);
      expect(box.min.x).toBeLessThan(-wall.size[0] / 2000 - 0.1);
      expect(box.max.y).toBeLessThan((wall.size[1] + (wall.gable ?? 0)) / 1000 + 0.05);
    }
  });

  it("уся хата в легкому профілі коштує до шести тисяч трикутників", () => {
    expect(walls.reduce((sum, wall) => sum + measure(wall, true).triangles, 0)).toBeLessThan(6000);
  });
});

describe("шибки", () => {
  it("кожна пара стулок дістає свій настрій, а кути знають своє місце на шибці", () => {
    const wall = walls.find(({ openings }) => openings.filter(({ kind }) => kind === "window").length > 0)!;
    const [first] = wall.openings.filter(({ kind }) => kind === "window");
    const writer = new MeshWriter();
    drawWall(writer, { ...wall, openings: [{ ...first, id: "a" }, { ...first, id: "b", at: first.at + first.width + 400 }] }, EMPTY_RUNTIME, () => 1, findWallSite(wall, null, listNeighbours([wall])), findWallSwings(wall, [wall]));
    const geometry = writer.build();
    const [meta, color] = [geometry.getAttribute("meta"), geometry.getAttribute("color")];
    const corners = Array.from({ length: meta.count }, (_, index) => index).filter((index) => meta.getX(index) === findLayerIndex("glass"));
    expect(new Set(corners.map((index) => color.getZ(index))).size).toBe(2);
    for (const read of [(index: number) => color.getX(index), (index: number) => color.getY(index)]) expect(new Set(corners.map((index) => Math.round(read(index))))).toEqual(new Set([0, 1]));
    expect(meta.getW(corners[0])).toBe(1);
  });
});
