import { Matrix4, Mesh, Vector3, type BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { drawWall } from "@/components/games/world3d/build-structures";
import { describeSwings, findWallSwings } from "@/components/games/world3d/door-swing";
import { findWallSite, listNeighbours } from "@/components/games/world3d/wall-site";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { findNodeBox } from "@/rules/world3d/edit/node-box";
import { buildOpeningKey, EMPTY_RUNTIME, type WallNode, type WallOpening, type WorldNode } from "@/rules/world3d/nodes";
import { LIBRARY_ASSEMBLIES } from "@/rules/world3d/templates/library";
import { buildMillWorld } from "@/rules/world3d/templates/mill";
import { rotateFlat } from "@/rules/world3d/units";

type Door = { name: string; wall: WallNode; opening: WallOpening; nodes: readonly WorldNode[] };
const BUILT: readonly (readonly [string, readonly WorldNode[]])[] = [["Двір млина", buildMillWorld().nodes], ...LIBRARY_ASSEMBLIES.map(({ name, build }) => [name, build()] as const)];
/// Лутка заходить у проріз на 30 мм, тож полотно має сягати далі за її грань.
const JAMB_MM = 30;
const DOORS: Door[] = BUILT.flatMap(([name, nodes]) => nodes.flatMap((wall) => (wall.kind === "wall" ? wall.openings.filter(({ kind }) => kind === "door").map((opening) => ({ name: `${name}, ${wall.id}:${opening.id}`, wall, opening, nodes })) : [])));

function listLeafSpots({ wall, opening, nodes }: Door, state: "open" | "closed"): Vector3[] {
  const writer = new MeshWriter();
  const key = buildOpeningKey(wall.id, opening.id);
  drawWall(writer, wall, { ...EMPTY_RUNTIME, openings: { [key]: state } }, () => 1, findWallSite(wall, null, listNeighbours(nodes)), findWallSwings(wall, nodes));
  return writer.leaves.filter((leaf) => leaf.key.startsWith(`${key}:`)).flatMap(({ place, turn, geometry }) => readSpots(geometry, place.clone().multiply(new Matrix4().makeRotationY(turn))));
}

function readSpots(geometry: BufferGeometry, place: Matrix4): Vector3[] {
  const position = geometry.getAttribute("position");
  return Array.from({ length: position.count }, (_, index) => new Vector3().fromBufferAttribute(position, index).applyMatrix4(place).multiplyScalar(1000));
}

describe.each(DOORS)("$name", (door) => {
  const { wall, opening, nodes } = door;
  const half = wall.size[2] / 2;

  it("відчинене полотно лежить поза проходом і не входить у стіну", () => {
    const spots = listLeafSpots(door, "open");
    expect(spots.length).toBeGreaterThan(0);
    expect(Math.min(...spots.map(({ x }) => Math.abs(x - opening.at)))).toBeGreaterThanOrEqual(opening.width / 2);
    expect(Math.min(...spots.map(({ z }) => Math.abs(z)))).toBeGreaterThanOrEqual(half);
    expect(new Set(spots.map(({ z }) => Math.sign(z))).size).toBe(1);
  });

  it("відчинене полотно не зачіпає сусідніх речей", () => {
    const spots = listLeafSpots(door, "open");
    for (const node of nodes) {
      if (["terrain", "cut", "water", "zone", "light", "roof"].includes(node.kind) || node.id === wall.id) continue;
      const box = findNodeBox(node);
      const isInside = spots.some((spot) => {
        const world = rotateFlat(spot.x, spot.z, wall.yaw);
        const local = rotateFlat(world.x + wall.at[0] - box.center[0], world.z + wall.at[2] - box.center[2], -box.yaw);
        return Math.abs(local.x) < box.size[0] / 2 && Math.abs(local.z) < box.size[2] / 2 && Math.abs(spot.y + wall.at[1] - box.center[1]) < box.size[1] / 2;
      });
      expect(isInside, node.id).toBe(false);
    }
  });

  it("зачинене полотно закриває проріз і не виступає з нього", () => {
    const spots = listLeafSpots(door, "closed");
    const xs = spots.map(({ x }) => x - opening.at);
    expect(Math.min(...xs)).toBeLessThan(-opening.width / 2 + JAMB_MM);
    expect(Math.max(...xs)).toBeGreaterThan(opening.width / 2 - JAMB_MM);
    expect(Math.max(...spots.map(({ y }) => y)) - opening.sill).toBeGreaterThanOrEqual(opening.height - 20);
    const boards = spots.map(({ z }) => Math.abs(z));
    expect(Math.min(...boards)).toBeLessThan(half);
    expect(Math.max(...boards)).toBeLessThan(half + 80);
  });
});

describe("вибір завіс", () => {
  const door: WallOpening = { id: "door", kind: "door", at: 0, width: 1200, height: 2200, sill: 0 };
  const wall: WallNode = { id: "wall", kind: "wall", at: [0, 0, 0], yaw: 0, size: [8000, 3000, 400], material: "brick", openings: [door] };
  const barrel = (x: number, z = 600): WorldNode => ({ id: `barrel-${x}-${z}`, kind: "prop", model: "barrel", at: [x, 0, z], yaw: 0, scale: 1 });
  const describeDoor = (...nodes: WorldNode[]) => describeSwings(findWallSwings(wall, [wall, ...nodes]));

  it("займає вільний бік: ліворуч, далі праворуч, далі дві половинки, далі інша грань", () => {
    expect(describeDoor()).toBe("1/-1");
    expect(describeDoor(barrel(-1500))).toBe("1/1");
    expect(describeDoor(barrel(-1600), barrel(1600))).toBe("1/-1,1");
    expect(describeDoor(barrel(-1000), barrel(1000))).toBe("-1/-1");
  });

  it("велика власна модель здалеку теж забирає свій бік", () => {
    const model = { id: "own", kind: "asset", assetId: 7, version: 1, at: [-10_500, 0, 600], yaw: 0, size: [4000, 2000, 100] } as const;
    expect([1, 5].map((scale) => describeDoor({ ...model, scale } as unknown as WorldNode))).toEqual(["1/-1", "1/1"]);
  });

  it("коли речі стоять обабіч дверей з обох граней, лягає двома половинками назовні", () => {
    const crowd = [-1000, 1000].flatMap((x) => [barrel(x), barrel(x, -600)]);
    expect(describeDoor(...crowd)).toBe("1/-1,1");
    expect(describeDoor(...crowd.toReversed())).toBe("1/-1,1");
    const opened: Door = { name: "", wall, opening: door, nodes: [wall, ...crowd] };
    expect(Math.min(...listLeafSpots(opened, "open").map(({ x }) => Math.abs(x)))).toBeGreaterThanOrEqual(door.width / 2);
  });

  const describeChosen = (choice: Partial<WallOpening>, ...nodes: WorldNode[]) => describeSwings(findWallSwings({ ...wall, openings: [{ ...door, ...choice }] }, nodes));

  it("вибір майстра важить більше за вільне місце, а решту двері обирають самі", () => {
    const crowd = [barrel(-1500), barrel(1500)];
    expect(describeChosen({ hinge: "left", swing: "out" }, ...crowd)).toBe("1/-1");
    expect(describeChosen({ hinge: "right" }, barrel(1500))).toBe("-1/1");
    expect(describeChosen({ swing: "out" }, barrel(-1500))).toBe("1/1");
    expect(describeChosen({ leaves: 1 }, barrel(-1500))).toBe("1/1");
    expect(describeChosen({ leaves: 2 })).toBe("1/-1,1");
    expect(describeChosen({ swing: "in" }, ...[-1000, 1000].map((x) => barrel(x, -600)))).toBe("-1/-1,1");
  });

  it("широкі двері теж бувають з однією стулкою", () => {
    expect(describeChosen({ width: 2600 })).toBe("1/-1,1");
    expect(describeChosen({ width: 2600, leaves: 1 })).toBe("1/-1");
    expect(describeChosen({ width: 2600, hinge: "right" })).toBe("1/1");
  });

  it("назовні — від кімнати, з якого боку стіни вона б не була", () => {
    const room = (z: number): WorldNode => ({ id: "room", kind: "zone", at: [0, 0, z], yaw: 0, size: [8000, 3000, 6000], use: "interior" });
    expect([describeChosen({ swing: "out" }, room(3000)), describeChosen({ swing: "in" }, room(3000)), describeChosen({ swing: "in" }, room(-3000))]).toEqual(["-1/-1", "1/-1", "-1/-1"]);
  });

  it("оминає ріг стіни й перпендикулярну стіну", () => {
    const side: WallNode = { ...wall, id: "side", at: [-1500, 0, 2000], yaw: 90, size: [3600, 3000, 300], openings: [] };
    expect(describeDoor(side)).toBe("1/1");
    const corner = { ...wall, openings: [{ ...door, at: -3000 }] };
    expect(describeSwings(findWallSwings(corner, [corner]))).toBe("1/1");
  });

  it("віконниці висять надворі, хоч куди повернута стіна", () => {
    const window: WallOpening = { ...door, id: "window", kind: "window", sill: 900 };
    const room = (z: number): WorldNode => ({ id: "room", kind: "zone", at: [0, 0, z], yaw: 0, size: [8000, 3000, 6000], use: "interior" });
    const glazed = { ...wall, openings: [window] };
    expect(findWallSwings(glazed, [room(3000)]).get("window")?.face).toBe(-1);
    expect(findWallSwings(glazed, [room(-3000)]).get("window")?.face).toBe(1);
  });

  it("річ біля дверей перемальовує стіну лише тоді, коли полотно лягає інакше", () => {
    const shared = createSharedUniforms();
    const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) });
    const findLeafPart = () => { const list: BufferGeometry[] = []; world.root.traverse((item) => { if (item instanceof Mesh && !item.matrixAutoUpdate) list.push(item.geometry); }); return list; };
    const show = (...nodes: WorldNode[]) => { world.show([wall, ...nodes], EMPTY_RUNTIME); return findLeafPart(); };
    const [free] = show(barrel(3500));
    expect(show(barrel(3400))[0]).toBe(free);
    expect(show(barrel(-1500))[0]).not.toBe(free);
    const [known] = show();
    world.show([{ ...wall, openings: [{ ...door, swing: "in" }] }], EMPTY_RUNTIME);
    expect(findLeafPart()[0]).not.toBe(known);
    world.dispose();
  });
});
