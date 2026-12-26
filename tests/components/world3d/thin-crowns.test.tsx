// @vitest-environment node
import { BufferAttribute, BufferGeometry, Mesh, PerspectiveCamera } from "three";
import { describe, expect, it } from "vitest";
import { findLeafShare, shuffleLeaves, thinByDistance } from "@/components/games/world3d/thin-crowns";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { EMPTY_RUNTIME, type PropNode } from "@/rules/world3d/nodes";

const ORBIT = new PerspectiveCamera(42).projectionMatrix.elements[5];
const LEAVES = 1000;

/// Кожен кут несе свій номер: шість поспіль — один листок.
function buildLeaves() {
  const geometry = new BufferGeometry().setIndex(new BufferAttribute(Uint32Array.from({ length: LEAVES * 6 }, (_, corner) => corner), 1));
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from({ length: LEAVES * 18 }, (_, index) => Math.floor(index / 18) / 100), 3));
  geometry.computeBoundingBox();
  shuffleLeaves(geometry, Array.from({ length: LEAVES / 100 }, () => 100));
  return geometry;
}

function showOaks(isLight: boolean, spots = [0]) {
  const shared = createSharedUniforms();
  const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) }, isLight);
  world.show(spots.map((x) => ({ id: `oak-${x}`, kind: "prop", model: "oak", at: [x, 0, 1000], yaw: 0, scale: 1 }) as PropNode), EMPTY_RUNTIME);
  const meshes: Mesh[] = [];
  world.root.traverse((item) => { if (item instanceof Mesh && item.geometry.getAttribute("position")?.count) meshes.push(item); });
  return meshes;
}

describe("далекі крони", () => {
  it("рідшають плавно: жоден метр не забирає більш ніж 6 % листя", () => {
    const shares = Array.from({ length: 60 }, (_, metre) => findLeafShare(metre, ORBIT));
    expect([shares[10], shares[24], shares[43], shares[59]]).toEqual([1, 1, 0, 0]);
    for (let metre = 1; metre < 60; metre += 1) expect(shares[metre - 1] - shares[metre]).toBeGreaterThanOrEqual(0);
    expect(Math.max(...shares.slice(1).map((share, index) => shares[index] - share))).toBeLessThan(0.06);
    expect(findLeafShare(20, new PerspectiveCamera(68).projectionMatrix.elements[5])).toBeLessThan(0.7);
  });

  it("перемішування не губить і не розриває листків, а будь-яка частка вкриває всі крони", () => {
    const corners = Array.from(buildLeaves().getIndex()!.array);
    expect(corners.toSorted((left, right) => left - right)).toEqual(Array.from({ length: LEAVES * 6 }, (_, index) => index));
    for (let leaf = 0; leaf < LEAVES; leaf += 1) expect(corners.slice(leaf * 6, leaf * 6 + 6)).toEqual(Array.from({ length: 6 }, (_, corner) => corners[leaf * 6] + corner));
    const quarters = Array.from({ length: 40 }, () => 0);
    for (let leaf = 0; leaf < LEAVES * 0.2; leaf += 1) quarters[Math.floor(corners[leaf * 6] / 150)] += 1;
    expect(Math.min(...quarters)).toBeGreaterThanOrEqual(4);
  });

  it("нове дерево поруч не міняє черги листя сусіда", () => {
    const listTurns = (spots: number[]) => {
      const { index, attributes } = showOaks(false, spots).find(({ castShadow }) => !castShadow)!.geometry;
      return Array.from(index!.array, (corner) => [attributes.position.getX(corner), attributes.position.getY(corner), attributes.position.getZ(corner)]).filter(([x]) => x < 7).map(String);
    };
    expect(listTurns([1000]).length).toBeGreaterThan(1000);
    expect(listTurns([1000, 14_000])).toEqual(listTurns([1000]));
  });

  it("зблизька малює все листя, здалеку нічого, тіні не кидає", () => {
    const mesh = new Mesh(buildLeaves());
    thinByDistance(mesh);
    const camera = new PerspectiveCamera(42);
    const draw = (z: number) => { camera.position.set(5, 5, 10 + z); mesh.onBeforeRender(null as never, null as never, camera, null as never, null as never, null as never); return mesh.geometry.drawRange.count; };
    expect([draw(5), draw(60)]).toEqual([LEAVES * 6, 0]);
    expect(draw(33) % 6).toBe(0);
    expect(mesh.castShadow).toBe(false);
  });

  it("дуб ділить листя лише там, де не економить", () => {
    const [high, light] = [showOaks(false), showOaks(true)];
    expect(high.map(({ castShadow }) => castShadow).toSorted()).toEqual([false, true]);
    expect(light).toHaveLength(1);
    const [fine, whole] = high.toSorted((left, right) => Number(left.castShadow) - Number(right.castShadow)).map(({ geometry }) => geometry.getIndex()!.count);
    expect(fine / (fine + whole)).toBeGreaterThan(0.2);
    expect(fine / (fine + whole)).toBeLessThan(0.55);
  });
});
