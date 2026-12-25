import type { Gltf } from "./gltf-schema";
import { AssetRefusal } from "./limits";
import { findNormalMatrix, IDENTITY, multiply, normalize, type Matrix, type Vector } from "./matrix";
import { brokenGraph, buildGraph, findHolder, listPlacedPrimitives, type Graph } from "./model-graph";
import { readAccessor } from "./read-accessor";
import type { OpenModel } from "./read-glb";
import { readMorphs } from "./read-morphs";
import { listShapes, readPart, type FlatPart } from "./read-part";

export type FlatBone = { name: string; parent: number; at: Vector };
/// Уся модель у спільних координатах у позі, в якій її збережено: без вузлів, масштабів і прихованих зсувів.
export type FlatModel = { parts: FlatPart[]; bones: FlatBone[]; notes: string[] };

export function flattenModel(model: OpenModel): FlatModel {
  const { gltf } = model;
  const notes = new Set<string>();
  const graph = buildGraph(gltf);
  const placed = listPlacedPrimitives(gltf, graph, notes);
  const joints = listJoints(gltf, graph);
  const boneOf = new Map(joints.map((node, bone) => [node, bone]));
  const skins = gltf.skins.map((_, at) => readBindMatrices(model, graph, at).map((inverse, joint) => multiply(graph.worlds[gltf.skins[at].joints[joint]], inverse)));
  const morphs = readMorphs(model, placed, notes);
  const parts = placed.map(({ primitive, node }, at) => {
    const skin = gltf.nodes[node].skin;
    const part = readPart(model, primitive, notes);
    part.morphs = morphs(at, part);
    if (skin !== undefined && !skins[skin]) throw brokenGraph();
    if (skin !== undefined && part.joints) {
      settleWeights(part, skins[skin].length);
      bendPart(part, skins[skin]);
      renameJoints(part, gltf.skins[skin].joints.map((joint) => boneOf.get(joint)!));
    } else {
      placePart(part, graph.worlds[node]);
      holdPart(part, joints.length ? Math.max(0, findHolder(node, graph, boneOf)) : null);
    }
    return part;
  });
  const bones = joints.map((node): FlatBone => ({ name: gltf.nodes[node].name ?? "", parent: findHolder(graph.parents[node], graph, boneOf), at: graph.worlds[node].slice(12, 15) as Vector }));
  return { parts, bones, notes: [...notes] };
}

export function listJoints({ skins }: Gltf, { order }: Graph): number[] {
  const place = new Map(order.map((node, at) => [node, at]));
  return [...new Set(skins.flatMap(({ joints }) => joints))].sort((one, other) => place.get(one)! - place.get(other)!);
}

export function readBindMatrices(model: OpenModel, { worlds }: Graph, at: number): Matrix[] {
  const known = model.binds.get(at);
  if (known) return known;
  const { joints, inverseBindMatrices } = model.gltf.skins[at];
  if (joints.some((node) => !worlds[node])) throw brokenGraph();
  const inverse = inverseBindMatrices === undefined ? null : readAccessor(model, inverseBindMatrices, ["MAT4"], "матриці кісток", joints.length);
  if (inverse && inverse.count < joints.length) throw new AssetRefusal("Файл пошкоджено: матриць менше, ніж кісток. Збережіть його ще раз.");
  const matrices = joints.map((_, joint): Matrix => (inverse ? [...inverse.values.subarray(joint * 16, joint * 16 + 16)] : IDENTITY));
  model.binds.set(at, matrices);
  return matrices;
}

/// Сума ваг кожної вершини — одиниця, а порожні місця не посилаються нікуди.
export function settleWeights({ joints, weights }: FlatPart, bones: number) {
  if (!joints || !weights) return;
  for (let start = 0; start < weights.length; start += 4) {
    const total = [0, 1, 2, 3].reduce((all, step) => all + Math.max(0, weights[start + step]), 0);
    if (total <= 0) weights[start] = 1;
    for (let slot = start; slot < start + 4; slot += 1) {
      const isKnown = joints[slot] < bones;
      if (!isKnown && weights[slot] > 0) throw new AssetRefusal("Файл пошкоджено: вершина тримається за кістку, якої немає. Збережіть його ще раз.");
      weights[slot] = isKnown ? Math.max(0, weights[slot]) / (total || 1) : 0;
      if (!isKnown) joints[slot] = 0;
    }
  }
}

export function renameJoints({ joints }: FlatPart, bones: readonly number[]) {
  joints?.forEach((joint, at) => (joints[at] = bones[joint]));
}

/// Згинає сітку в позу, в якій її збережено.
function bendPart(part: FlatPart, matrices: readonly Matrix[]) {
  const { joints, weights } = part;
  if (!joints || !weights) return;
  const blend = new Float64Array(16);
  for (let vertex = 0; vertex < part.positions.length / 3; vertex += 1) {
    blend.fill(0);
    for (let slot = vertex * 4; slot < vertex * 4 + 4; slot += 1) if (weights[slot]) for (let cell = 0; cell < 16; cell += 1) blend[cell] += matrices[joints[slot]][cell] * weights[slot];
    const rows: Vector[] = [[blend[0], blend[4], blend[8]], [blend[1], blend[5], blend[9]], [blend[2], blend[6], blend[10]]];
    for (const { positions, normals } of listShapes(part)) moveVertex(positions, normals, vertex, blend as unknown as Matrix, rows);
  }
}

export function placePart(part: FlatPart, world: Matrix, isMirrored?: boolean) {
  const { rows, determinant } = findNormalMatrix(world);
  if (Math.abs(determinant) < 1e-18) throw flatScale();
  for (const { positions, normals } of listShapes(part)) for (let vertex = 0; vertex < positions.length / 3; vertex += 1) moveVertex(positions, normals, vertex, world, rows);
  if (isMirrored ?? determinant < 0) for (let at = 0; at < part.indices.length; at += 3) [part.indices[at + 1], part.indices[at + 2]] = [part.indices[at + 2], part.indices[at + 1]];
}
export const flatScale = () => new AssetRefusal("Частину моделі стиснуто в площину: один із масштабів дорівнює нулю. Застосуйте масштаб у Blender: Ctrl+A.");

/// Жорстка частина скелетної моделі (очі, пряжка) тримається за кістку, на якій висить.
export function holdPart(part: FlatPart, bone: number | null) {
  const size = bone === null ? 0 : (part.positions.length / 3) * 4;
  part.joints = bone === null ? null : Uint16Array.from({ length: size }, (_, at) => (at % 4 ? 0 : bone));
  part.weights = bone === null ? null : Float32Array.from({ length: size }, (_, at) => (at % 4 ? 0 : 1));
}

function moveVertex(positions: Float32Array, normals: Float32Array, vertex: number, matrix: Matrix, rows: readonly Vector[]) {
  const at = vertex * 3;
  const [x, y, z, nx, ny, nz] = [positions[at], positions[at + 1], positions[at + 2], normals[at], normals[at + 1], normals[at + 2]];
  for (let axis = 0; axis < 3; axis += 1) {
    positions[at + axis] = matrix[axis] * x + matrix[axis + 4] * y + matrix[axis + 8] * z + matrix[axis + 12];
    if (!Number.isFinite(positions[at + axis])) throw new AssetRefusal("Вершина моделі опинилася нескінченно далеко. Застосуйте масштаб: Ctrl+A → All Transforms.");
  }
  normals.set(normalize(rows.map((row) => row[0] * nx + row[1] * ny + row[2] * nz) as Vector), at);
}
