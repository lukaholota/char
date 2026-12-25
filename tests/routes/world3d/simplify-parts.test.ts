import { BufferAttribute, BufferGeometry, DoubleSide, Mesh, MeshBasicMaterial, Raycaster, Vector3 } from "three";
import { describe, expect, it } from "vitest";
import type { FlatPart } from "@/rules/world3d/assets/read-part";
import { ASSET_LEVELS } from "@/rules/world3d/assets/limits";
import { countTriangles, simplifyLevels } from "@/server/media/world3d/simplify-parts";

const HEIGHT = 1.8;
const STEEL = 0, VELVET = 1;
const LEVELS = ASSET_LEVELS.character;

/// Луска зі сталевих пластин із нахлистом: у кожної мало трикутників, тож рівний поділ запасу калічить саме її.
function buildLayer(material: number, radius: number, rows: number, columns: number, cells: number, overlap: number): FlatPart {
  const positions: number[] = [], indices: number[] = [];
  for (let row = 0; row < rows; row += 1) for (let column = 0; column < columns; column += 1) {
    const first = positions.length / 3;
    for (let up = 0; up <= cells; up += 1) for (let along = 0; along <= cells; along += 1) {
      const y = (row + up / cells * (1 + overlap)) / rows * HEIGHT, angle = (column + along / cells * (1 + overlap)) / columns * Math.PI * 2;
      positions.push(Math.cos(angle) * radius, y, Math.sin(angle) * radius);
      if (up === cells || along === cells) continue;
      const here = first + up * (cells + 1) + along, above = here + cells + 1;
      indices.push(here, above, here + 1, here + 1, above, above + 1);
    }
  }
  const shape = new BufferGeometry().setAttribute("position", new BufferAttribute(new Float32Array(positions), 3)).setIndex(indices);
  shape.computeVertexNormals();
  const [places, normals] = ["position", "normal"].map((name) => shape.getAttribute(name).array as Float32Array);
  return { material, indices: new Uint32Array(indices), positions: places, normals, uvs: null, colors: null, joints: null, weights: null, morphs: null };
}

/// Скільки променів ззовні до осі першою зустрічають не сталь.
function countPokes(parts: readonly FlatPart[]): number {
  const layers = parts.map(({ positions, indices, material }) => {
    const shape = new BufferGeometry().setAttribute("position", new BufferAttribute(positions, 3)).setIndex(new BufferAttribute(indices, 1));
    return Object.assign(new Mesh(shape, new MeshBasicMaterial({ side: DoubleSide })), { name: String(material) });
  });
  let pokes = 0;
  for (let y = 0.05; y < HEIGHT - 0.05; y += 0.113) for (let angle = 0.01; angle < Math.PI * 2; angle += 0.37) {
    const out = new Vector3(Math.cos(angle), 0, Math.sin(angle));
    const [first] = new Raycaster(out.clone().setY(y), out.clone().negate()).intersectObjects(layers);
    if (first?.object.name !== String(STEEL)) pokes += 1;
  }
  return pokes;
}

describe("спрощення шарів", () => {
  const parts = [buildLayer(STEEL, 0.2, 40, 8, 4, 0.3), buildLayer(VELVET, 0.192, 1, 1, 130, 0)];

  it("промені бачать, що до обробки сталь закриває все", () => expect(countPokes(parts)).toBe(0), 60_000);

  it.each([0, 1, 2])("рівень %i: піддоспішник за 8 мм під сталлю не вилазить назовні", async (level) => {
    const light = (await simplifyLevels(parts, LEVELS.map(({ triangles }) => triangles)))[level];
    expect(countTriangles(light)).toBeLessThanOrEqual(LEVELS[0].triangles);
    expect(countPokes(light)).toBe(0);
  }, 60_000);
});
