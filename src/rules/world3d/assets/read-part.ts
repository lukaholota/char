import { AssetRefusal } from "./limits";
import { cross, normalize, subtract, type Vector } from "./matrix";
import type { Primitive } from "./model-graph";
import { pickTextures, placeUvs } from "./pick-textures";
import { readAccessor } from "./read-accessor";
import type { OpenModel } from "./read-glb";

export type Shape = { positions: Float32Array; normals: Float32Array };
/// Форми обличчя й тіла (shape keys). shapes — повні сітки, а не різниця: їх рухають тими самими кроками, що й основу.
export type PartMorphs = { node: number; names: string[]; weights: number[]; shapes: Shape[] };
export type FlatPart = Shape & {
  material: number; uvs: Float32Array | null; colors: Float32Array | null; joints: Uint16Array | null; weights: Float32Array | null; indices: Uint32Array; morphs: PartMorphs | null;
};
export const listShapes = (part: FlatPart): readonly Shape[] => [part, ...(part.morphs?.shapes ?? [])];

export function readPart(model: OpenModel, primitive: Primitive, notes: Set<string>): FlatPart {
  const { attributes } = primitive;
  const positions = Float32Array.from(readAccessor(model, attributes.POSITION, ["VEC3"], "положення вершин").values);
  const count = positions.length / 3;
  const read = (name: string, types: readonly ("VEC2" | "VEC3" | "VEC4")[], what: string) => {
    if (attributes[name] === undefined) return null;
    if (model.gltf.accessors[attributes[name]]?.count !== count) throw new AssetRefusal(`Файл пошкоджено: ${what} не збігаються з кількістю вершин. Збережіть його ще раз.`);
    return readAccessor(model, attributes[name], types, what);
  };
  if (attributes.JOINTS_1 !== undefined) notes.add("На вершину лишилося по чотири кістки, решту впливу розподілено між ними.");
  const indices = readIndices(model, primitive, count);
  const material = primitive.material ?? -1;
  const { uv, isTrimmed } = pickTextures(model.gltf, model.gltf.materials[material]);
  if (isTrimmed) notes.add("Частину текстур пропущено: у них інша розгортка, ніж у кольору.");
  const uvs = (read(`TEXCOORD_${uv.set}`, ["VEC2"], "розгортка текстур")?.values ?? null) as Float32Array | null;
  if (uvs) placeUvs(uvs, uv);
  const colors = read("COLOR_0", ["VEC3", "VEC4"], "кольори вершин");
  const joints = read("JOINTS_0", ["VEC4"], "номери кісток");
  const weights = read("WEIGHTS_0", ["VEC4"], "ваги кісток");
  const normals = read("NORMAL", ["VEC3"], "нормалі")?.values as Float32Array | undefined;
  return {
    material, positions, normals: normals ?? buildNormals(positions, indices), uvs,
    colors: colors && widenColors(colors.values, colors.width), joints: joints && weights ? Uint16Array.from(joints.values) : null, weights: joints && weights ? (weights.values as Float32Array) : null, indices, morphs: null,
  };
}

function readIndices(model: OpenModel, { indices }: Primitive, count: number): Uint32Array {
  const read = indices === undefined ? Uint32Array.from({ length: count }, (_, at) => at) : Uint32Array.from(readAccessor(model, indices, ["SCALAR"], "номери вершин").values);
  if (read.some((index) => index >= count)) throw new AssetRefusal("Файл пошкоджено: трикутник посилається на вершину, якої немає. Збережіть його ще раз.");
  return read.length % 3 ? read.subarray(0, read.length - (read.length % 3)) : read;
}

function widenColors(values: ArrayLike<number>, width: number): Float32Array {
  return Float32Array.from({ length: (values.length / width) * 4 }, (_, at) => (at % 4 < width ? Math.min(1, Math.max(0, values[Math.floor(at / 4) * width + (at % 4)])) : 1));
}

function buildNormals(positions: Float32Array, indices: Uint32Array): Float32Array {
  const normals = new Float32Array(positions.length);
  const readSpot = (vertex: number) => positions.subarray(vertex * 3, vertex * 3 + 3) as unknown as Vector;
  for (let at = 0; at < indices.length; at += 3) {
    const [a, b, c] = [indices[at], indices[at + 1], indices[at + 2]];
    const face = cross(subtract(readSpot(b), readSpot(a)), subtract(readSpot(c), readSpot(a)));
    for (const vertex of [a, b, c]) for (let axis = 0; axis < 3; axis += 1) normals[vertex * 3 + axis] += face[axis];
  }
  for (let at = 0; at < normals.length; at += 3) normals.set(normalize([normals[at], normals[at + 1], normals[at + 2]]), at);
  return normals;
}
