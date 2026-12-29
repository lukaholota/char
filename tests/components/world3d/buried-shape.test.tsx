import { BoxGeometry, GreaterDepth, Group, InstancedBufferGeometry, Mesh, MeshStandardMaterial, Scene, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import { BuriedShape, isBuried } from "@/components/games/world3d/actors/buried-shape";

const buildBody = () => new Mesh(new BoxGeometry(), new MeshStandardMaterial());
const listCopies = (scene: Scene, figure: Group) => {
  const copies: Mesh<BoxGeometry, MeshStandardMaterial>[] = [];
  scene.traverseVisible((part) => { if (part instanceof Mesh && part.parent !== figure) copies.push(part as Mesh<BoxGeometry, MeshStandardMaterial>); });
  return copies;
};

describe("обрис свого героя під землею", () => {
  it("малює лише закриту частину тіла тією ж програмою, а видиме тіло лягає поверх", () => {
    const [scene, figure, body, hair] = [new Scene(), new Group(), buildBody(), new Mesh(new InstancedBufferGeometry(), new MeshStandardMaterial())];
    body.material.onBeforeCompile = () => {};
    body.material.customProgramCacheKey = () => "skin";
    scene.add(figure.add(body, hair));
    const shape = new BuriedShape(figure, scene);
    shape.show(true);
    const [copy, ...rest] = listCopies(scene, figure);
    expect(rest).toEqual([]);
    expect(copy.material).toMatchObject({ depthFunc: GreaterDepth, depthWrite: false });
    expect(copy.material.color.getHex()).toBe(0);
    expect(copy.material.emissive.getHexString()).toBe("a78bfa");
    expect(copy.material.onBeforeCompile).toBe(body.material.onBeforeCompile);
    expect(copy.material.customProgramCacheKey()).toBe("skin");
    expect(copy.matrixWorld).toBe(body.matrixWorld);
    expect(copy.renderOrder).toBeLessThan(body.renderOrder);
    expect(copy.renderOrder).toBeLessThan(hair.renderOrder);
    expect(body.material.emissive.getHex()).toBe(0);
  });

  it("іде за зміною деталізації й нічого не лишає по собі", () => {
    const [scene, figure, far, near] = [new Scene(), new Group(), buildBody(), buildBody()];
    scene.add(figure.add(far));
    const shape = new BuriedShape(figure, scene);
    shape.show(true);
    figure.remove(far);
    figure.add(near);
    shape.show(true);
    expect(listCopies(scene, figure).map(({ geometry }) => geometry)).toEqual([near.geometry]);
    shape.show(false);
    expect(listCopies(scene, figure)).toEqual([]);
    expect(near.renderOrder).toBe(0);
    shape.dispose();
    expect(scene.children).toEqual([figure]);
  });
});

describe("чи закрила героя земля", () => {
  const actor = { spot: new Vector3(0, -4, 0), figure: { height: 1.8 } } as Parameters<typeof isBuried>[0];
  const findBuried = (supportId: string | null, props = {}) => isBuried(actor, new Vector3(0, 9, 0), {
    nodes: [{ id: "land", kind: "terrain" }, { id: "span", kind: "bridge" }, { id: "roof", kind: "floor" }],
    space: { findRayHit: () => supportId && { supportId, share: 0.5, point: [0, 0, 0] } },
    cutaway: { isWhole: false, skipRock: (from: unknown) => from, findTopLimit: () => Infinity, ...props },
  } as unknown as Parameters<typeof isBuried>[2]);

  it("земля чи міст — так; стіна, перекриття чи вільний погляд — ні", () => {
    expect([findBuried("land"), findBuried("span"), findBuried("roof"), findBuried(null)]).toEqual([true, true, false, false]);
  });

  it("на цілому світі, без зрізів, обрису немає", () => {
    expect(findBuried("land", { isWhole: true })).toBe(false);
  });
});
