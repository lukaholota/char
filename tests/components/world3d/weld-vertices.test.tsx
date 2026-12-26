import { type BufferAttribute, type BufferGeometry, Mesh, Raycaster, Vector3 } from "three";
import { describe, expect, it, vi } from "vitest";
import { createShadowMaterials, createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";
import { MeshWriter } from "@/components/games/world3d/mesh-writer";
import { weldVertices } from "@/components/games/world3d/weld-vertices";
import { WorldMesh } from "@/components/games/world3d/world-mesh";
import { EMPTY_RUNTIME } from "@/rules/world3d/nodes";
import { buildWorldFromTemplate } from "@/rules/world3d/templates";

const NAMES = ["position", "normal", "uv", "color", "meta"];
const countCorners = (geometry: BufferGeometry) => geometry.getIndex()?.count ?? geometry.getAttribute("position").count;

/// Байти вершин кут за кутом — так, як їх прочитає відеокарта.
function unroll(geometry: BufferGeometry): Buffer[] {
  const index = geometry.getIndex();
  return NAMES.map((name) => {
    const { array, itemSize } = geometry.getAttribute(name) as BufferAttribute;
    const [bytes, size] = [Buffer.from(array.buffer, array.byteOffset, array.byteLength), itemSize * array.BYTES_PER_ELEMENT];
    if (!index) return bytes;
    const corners = Buffer.alloc(index.count * size);
    for (let corner = 0; corner < index.count; corner += 1) bytes.copy(corners, corner * size, index.getX(corner) * size, (index.getX(corner) + 1) * size);
    return corners;
  });
}

const hasPartAt = (whole: readonly Buffer[], part: readonly Buffer[], corner: number, corners: number) =>
  whole.every((bytes, at) => { const size = part[at].length / corners; return bytes.subarray(corner * size, (corner + corners) * size).equals(part[at]); });

describe("спільні вершини", () => {
  it.each(["mill", "salt"] as const)("%s: кожен трикутник той самий до байта й на тому самому місці черги, а вершин удвічі менше", (template) => {
    const build = vi.spyOn(MeshWriter.prototype, "build");
    const shared = createSharedUniforms();
    const world = new WorldMesh({ solid: createWorldMaterial(shared, "solid"), terrain: createWorldMaterial(shared, "terrain"), shadows: createShadowMaterials(shared) });
    world.show(buildWorldFromTemplate(template).nodes, EMPTY_RUNTIME);
    const own = new Set<BufferGeometry>();
    [...world.root.children, ...world.turning.children].forEach((item) => { if (item instanceof Mesh && !item.matrixAutoUpdate) own.add(item.geometry); else if (!(item instanceof Mesh)) item.traverse((part) => { if (part instanceof Mesh) own.add(part.geometry); }); });
    /// Дрібне листя далеких крон навмисно перемішане: його стереже thin-crowns.test.
    const fines = new Set(build.mock.contexts.map((writer) => (writer as MeshWriter).fine));
    const parts = build.mock.results.filter((_, at) => !fines.has(build.mock.contexts[at] as MeshWriter)).map(({ value }) => value as BufferGeometry).filter((geometry) => !own.has(geometry) && !geometry.getIndex() && countCorners(geometry));
    build.mockRestore();
    const chunks = world.root.children.filter((item): item is Mesh => item instanceof Mesh && item.matrixAutoUpdate && item.castShadow).map(({ geometry }) => ({ bytes: unroll(geometry), corners: countCorners(geometry), vertices: geometry.getAttribute("position").count, next: 0 }));

    for (const part of parts) {
      const [bytes, corners] = [unroll(part), countCorners(part)];
      const chunk = chunks.find(({ bytes: whole, next }) => hasPartAt(whole, bytes, next, corners));
      expect(chunk).toBeDefined();
      chunk!.next += corners;
    }
    expect(chunks.length).toBeGreaterThan(0);
    for (const { next, corners } of chunks) expect(next).toBe(corners);
    const [vertices, corners] = [chunks.reduce((sum, chunk) => sum + chunk.vertices, 0), chunks.reduce((sum, chunk) => sum + chunk.corners, 0)];
    expect(vertices / corners).toBeLessThan(0.6);
    world.dispose();
  }, 180_000);

  it.each(NAMES)("%s: різниця в один біт будь-якої складової лишає дві вершини", (name) => {
    const { itemSize } = new MeshWriter().build().getAttribute(name);
    for (let part = 0; part < itemSize; part += 1) {
      const writer = new MeshWriter();
      for (let corner = 0; corner < 3; corner += 1) writer.vertex([1, 2, 3], [0, 1, 0], 0.5, 0.25);
      const geometry = writer.build();
      expect(weldVertices(geometry).getAttribute("position").count).toBe(1);
      const { array } = geometry.getAttribute(name);
      const bytes = new Uint8Array(array.buffer, array.byteOffset, array.byteLength);
      bytes[(itemSize + part) * array.BYTES_PER_ELEMENT] ^= 1;
      const welded = weldVertices(geometry);
      expect([welded.getAttribute("position").count, ...welded.getIndex()!.array]).toEqual([2, 0, 1, 0]);
    }
  });

  it("гострі ребра короба лишаються гострими, промінь влучає в ту саму грань, а порожнє лишається порожнім", () => {
    const writer = new MeshWriter(true);
    writer.box([0, 0, 0], [2, 2, 2], 0);
    const [plain, welded] = [writer.build(), weldVertices(writer.build())];
    expect([welded.getAttribute("position").count, countCorners(welded)]).toEqual([24, 36]);
    const hit = (geometry: BufferGeometry) => { const [{ point, faceIndex }] = new Raycaster(new Vector3(0.3, 0.4, 5), new Vector3(0, 0, -1)).intersectObject(new Mesh(geometry)); return { point, faceIndex }; };
    expect(hit(welded)).toEqual(hit(plain));
    expect(countCorners(weldVertices(new MeshWriter().build()))).toBe(0);
  });
});
