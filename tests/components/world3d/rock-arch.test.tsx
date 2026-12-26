import { DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { drawWall, hasHewnStone } from "@/components/games/world3d/build-structures";
import { isRockArch } from "@/components/games/world3d/draw-rock-arch";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { EMPTY_RUNTIME, type LightNode, type WallNode } from "@/rules/world3d/nodes";
import { buildSaltWorld } from "@/rules/world3d/templates/salt";

const ARCH: WallNode = {
  id: "arch", kind: "wall", at: [0, 0, 0], yaw: 0, size: [9000, 4600, 1400], material: "rock",
  openings: [{ id: "gap", kind: "arch", at: 400, width: 3600, height: 2800, sill: 0 }],
};
const SITE = { ivySides: [], openSides: [], ends: ["open", "open"] } as unknown as Parameters<typeof drawWall>[4];

function draw(node: WallNode, isLight = false) {
  const writer = new MeshWriter(isLight);
  drawWall(writer, node, EMPTY_RUNTIME, () => 0, SITE, new Map());
  const geometry = writer.build();
  const [position, meta] = [geometry.getAttribute("position"), geometry.getAttribute("meta")];
  const spots = Array.from({ length: position.count }, (_, index) => ({ x: position.getX(index), y: position.getY(index), z: position.getZ(index), isLid: meta.getZ(index) < 0 }));
  return { geometry, spots };
}

describe("скельна арка", () => {
  it.each([["high", false], ["light", true]])("у профілі %s камінь не звужує прохід і не вилазить за тіло стіни", (_name, isLight) => {
    const stone = draw(ARCH, isLight).spots.filter(({ isLid }) => !isLid);
    const inGap = stone.filter(({ x, y }) => Math.abs(x - 0.4) < 1.799 && y < 2.799);
    const outside = stone.filter(({ x, y, z }) => Math.abs(x) > 4.501 || y > 4.601 || y < -0.3 || Math.abs(z) > 0.701);
    expect([inGap.length, outside.length]).toEqual([0, 0]);
    expect(stone.length / 3).toBeLessThan(isLight ? 2600 : 7000);
  });
  it("має товщу: пласти виступають і западають, а не лежать площиною", () => {
    const front = draw(ARCH).spots.filter(({ x, y, z, isLid }) => !isLid && z > 0 && Math.abs(x) > 2.8 && Math.abs(x) < 3.9 && y < 3.5).map(({ z }) => z);
    expect(Math.max(...front) - Math.min(...front)).toBeGreaterThan(0.2);
  });
  it("дивиться назовні лицем: крізь камінь промінь заходить спереду, а крізь прохід летить вільно", () => {
    const { geometry } = draw(ARCH);
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide }));
    const cast = (x: number, y: number, z: number, way: Vector3) => new Raycaster(new Vector3(x, y, z), way).intersectObject(mesh).filter(({ face }) => geometry.getAttribute("meta").getZ(face!.a) >= 0);
    const [ahead, back] = [new Vector3(0, 0, -1), new Vector3(0, 0, 1)];
    for (const [x, y] of [[-3.1, 1.2], [3.2, 1.2], [0.4, 3.65], [-2.6, 3.4]]) {
      expect(cast(x, y, 5, ahead)[0].face!.normal.z).toBeGreaterThan(0);
      expect(cast(x, y, -5, back)[0].face!.normal.z).toBeLessThan(0);
    }
    expect(cast(0.4, 1.5, 5, ahead)).toEqual([]);
  });
  it.each([["high", false], ["light", true]])("смолоскип печери у профілі %s тримається каменю арки, а полумʼя висить у повітрі", (_name, isLight) => {
    const { nodes } = buildSaltWorld();
    const arch = nodes.find((node): node is WallNode => node.id === "salt-arch")!;
    const torch = nodes.find((node): node is LightNode => node.id === "salt-light-bridge")!;
    const { geometry } = draw(arch, isLight);
    const flame = new Vector3(...torch.at.map((value, axis) => (value - arch.at[axis]) / 1000));
    const toWall = new Vector3(Math.sin((torch.yaw * Math.PI) / 180), 0, Math.cos((torch.yaw * Math.PI) / 180));
    const findGap = (drop: number) => new Raycaster(flame.clone().setY(flame.y - drop).addScaledVector(toWall, -1), toWall).intersectObject(new Mesh(geometry, new MeshBasicMaterial({ side: DoubleSide })))[0].distance - 1;
    expect(findGap(0.5)).toBeLessThan(0.13);
    expect(findGap(0)).toBeGreaterThan(0.06);
  });
  it("зріз камери закрито кришкою на кожній висоті", () => {
    const lids = draw(ARCH).spots.filter(({ isLid }) => isLid);
    expect(new Set(lids.map(({ y }) => y.toFixed(2))).size).toBeGreaterThan(8);
    expect(lids.filter(({ x, y }) => Math.abs(x - 0.4) < 1.799 && y < 2.3)).toEqual([]);
  });
  it("муром лишаються тонка стіна, інший камінь, двері й два прорізи, а тесаних каменів арка не просить", () => {
    const others: WallNode[] = [
      { ...ARCH, size: [9000, 4600, 400] }, { ...ARCH, material: "stone" }, { ...ARCH, trim: "stone" },
      { ...ARCH, openings: [{ ...ARCH.openings[0], kind: "door" }] }, { ...ARCH, openings: [...ARCH.openings, { ...ARCH.openings[0], id: "two", at: -3500, width: 800 }] },
    ];
    expect([ARCH, ...others].map(isRockArch)).toEqual([true, false, false, false, false, false]);
    expect([ARCH, others[0]].map((node) => hasHewnStone(node, EMPTY_RUNTIME))).toEqual([false, true]);
  });
});
