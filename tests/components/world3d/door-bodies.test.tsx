// @vitest-environment jsdom
import { Matrix4, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { drawWall } from "@/components/games/world3d/build-structures";
import { findWallSwings } from "@/components/games/world3d/door-swing";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { findWallSite, listNeighbours } from "@/components/games/world3d/wall-site";
import { findActorBody } from "@/rules/world3d/actor-body";
import { buildOpeningKey, EMPTY_RUNTIME, type DoorLeaves, type WallNode, type WallOpening, type WorldNode } from "@/rules/world3d/nodes";
import { findWorldPath } from "@/rules/world3d/path";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

const HALF_WALL = 200;
const floor: WorldNode = { id: "floor", kind: "slab", at: [0, 0, 0], yaw: 0, size: [12_000, 300, 12_000], material: "planks", holes: [] };
const barrel = (x: number): WorldNode => ({ id: `barrel${x}`, kind: "prop", model: "barrel", at: [x, 0, 600], yaw: 0, scale: 1 });

/// Стіна перегороджує всю підлогу, тож інакше, ніж крізь отвір, не пройти.
function buildDoorway(width: number, height: number, things: WorldNode[] = [], choice: DoorLeaves = {}) {
  const opening: WallOpening = { id: "door", kind: "door", at: 0, width, height, sill: 0, ...choice };
  const wall: WallNode = { id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [12_000, 3400, HALF_WALL * 2], material: "brick", openings: [opening] };
  const nodes = [floor, wall, ...things];
  const swing = findWallSwings(wall, nodes).get("door")!;
  const open = (state: "open" | "closed") => {
    const runtime = { ...EMPTY_RUNTIME, openings: { [buildOpeningKey("wall", "door")]: state } };
    const space = buildWorldSpace(nodes, runtime);
    const go = (from: Vec3Mm, goal: Vec3Mm, size = "MEDIUM") => { const route = findWorldPath(space, { from, goal, body: findActorBody(size), mode: "walk" }); return route.ok ? route.path.lengthMm : null; };
    const writer = new MeshWriter();
    drawWall(writer, wall, runtime, () => 1, findWallSite(wall, null, listNeighbours(nodes)), findWallSwings(wall, nodes));
    return { space, go, leaves: writer.leaves.map(readLeafBox) };
  };
  return { swing, open };
}

function readLeafBox({ place, turn, geometry }: MeshWriter["leaves"][number]) {
  const position = geometry.getAttribute("position");
  const spot = place.clone().multiply(new Matrix4().makeRotationY(turn));
  const points = Array.from({ length: position.count }, (_, index) => new Vector3().fromBufferAttribute(position, index).applyMatrix4(spot).multiplyScalar(1000));
  const range = (axis: "x" | "z") => { const values = points.map((point) => point[axis]); return [Math.min(...values), Math.max(...values)] as const; };
  return { x: range("x"), z: range("z") };
}

type Doorway = { name: string; width: number; height: number; things: WorldNode[]; hinges: number[]; face?: number; choice?: DoorLeaves };
const SWINGS = [{ swing: "out", face: 1, side: "назовні" }, { swing: "in", face: -1, side: "всередину" }] as const;
const LEAVES = [{ hinges: [-1], choice: { leaves: 1, hinge: "left" }, leaf: "одна стулка ліворуч" }, { hinges: [1], choice: { leaves: 1, hinge: "right" }, leaf: "одна стулка праворуч" }, { hinges: [-1, 1], choice: { leaves: 2 }, leaf: "дві стулки" }] as const;
const CHOSEN: Doorway[] = [1200, 2600].flatMap((width) => SWINGS.flatMap(({ swing, face, side }) => LEAVES.map(({ hinges, choice, leaf }) => ({ name: `вибір майстра: ${width}, ${leaf}, ${side}`, width, height: 2400, things: [], hinges: [...hinges], face, choice: { ...choice, swing } }))));

const DOORWAYS: Doorway[] = [
  { name: "двері 1200, завіса ліворуч", width: 1200, height: 2200, things: [], hinges: [-1] },
  { name: "двері 1200, завіса праворуч", width: 1200, height: 2200, things: [barrel(-1500)], hinges: [1] },
  { name: "двері 1200 двома половинками", width: 1200, height: 2200, things: [barrel(-1600), barrel(1600)], hinges: [-1, 1] },
  { name: "подвійні двері 2200", width: 2200, height: 2400, things: [], hinges: [-1, 1] },
  { name: "ворота 2600", width: 2600, height: 2900, things: [], hinges: [-1, 1] },
  ...CHOSEN,
];

describe.each(DOORWAYS)("$name", ({ width, height, things, hinges, face, choice }) => {
  const doorway = buildDoorway(width, height, things, choice);
  const front: Vec3Mm = [0, 0, -2500], back: Vec3Mm = [0, 0, 2500];

  it("висять на своїх завісах: скільки завіс, стільки стулок, і кожна лягає на свій бік", () => {
    expect([...doorway.swing.hinges].sort()).toEqual([...hinges].sort());
    if (face) expect(doorway.swing.face).toBe(face);
    const { leaves } = doorway.open("open");
    expect(leaves.map(({ x }) => Math.sign(x[0] + x[1])).sort()).toEqual([...hinges].sort());
    expect(leaves.every(({ z }) => Math.sign(z[0]) === doorway.swing.face && Math.sign(z[1]) === doorway.swing.face)).toBe(true);
  });

  it("зачинені не пускають і затуляють по всій ширині", () => {
    const { space, go } = doorway.open("closed");
    expect(go(front, back)).toBeNull();
    for (const share of [-0.45, 0, 0.45]) expect(space.findRayHit([share * width, 1000, -1000], [share * width, 1000, 1000])?.supportId).toBe("wall");
  });

  it("відчинені не лишають тіла ні в отворі, ні там, де лягла стулка", () => {
    const { space, go, leaves } = doorway.open("open");
    expect(go(front, back)).toBe(5000);
    expect(go(back, front)).toBe(5000);
    for (const share of [-0.49, 0, 0.49]) for (const y of [50, 1000, height - 50]) expect(space.findRayHit([share * width, y, -1000], [share * width, y, 1000])).toBeNull();
    for (const { x, z } of leaves) {
      expect(space.findRayHit([x[0], 1000, z[0]], [x[1], 1000, z[1]])).toBeNull();
      const beside: Vec3Mm = [Math.round((x[0] + x[1]) / 2), 0, doorway.swing.face * (HALF_WALL + 420)];
      if (!things.length) expect(go(back, beside)).not.toBeNull();
    }
  });

  it("Великого пускають навпростець, якщо він улазить і завширшки, і заввишки", () => {
    const { radius, height: tall } = findActorBody("LARGE");
    expect(doorway.open("open").go(front, back, "LARGE")).toBe(width > radius * 2 && height > tall ? 5000 : null);
    expect(doorway.open("closed").go(front, back, "LARGE")).toBeNull();
  });
});
