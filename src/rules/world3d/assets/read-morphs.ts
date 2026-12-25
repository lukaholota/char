import { ASSET_LIMITS, AssetRefusal, writeNumber } from "./limits";
import type { Placed } from "./model-graph";
import { readAccessor } from "./read-accessor";
import type { OpenModel } from "./read-glb";
import type { FlatPart, PartMorphs, Shape } from "./read-part";

/// Рахуємо до читання: форма — це ще одна повна сітка. Надмір не відхиляє модель, вона лишається з базовою формою.
export function readMorphs(model: OpenModel, placed: readonly Placed[], notes: Set<string>): (at: number, part: FlatPart) => PartMorphs | null {
  const { accessors } = model.gltf;
  const most = placed.reduce((count, { primitive }) => Math.max(count, primitive.targets.length), 0);
  const vertices = placed.reduce((sum, { primitive }) => sum + primitive.targets.length * (accessors[primitive.attributes.POSITION]?.count ?? 0), 0);
  if (most > ASSET_LIMITS.morphs || vertices > ASSET_LIMITS.morphVertices) {
    notes.add(`Форми обличчя (shape keys) пропущено: їх ${writeNumber(most)}, разом ${writeNumber(vertices)} вершин, а можна до ${ASSET_LIMITS.morphs} форм і ${writeNumber(ASSET_LIMITS.morphVertices)} вершин.`);
    return () => null;
  }
  return (at, part) => (placed[at].primitive.targets.length ? readPartMorphs(model, placed[at], part) : null);
}

function readPartMorphs(model: OpenModel, { primitive, node }: Placed, { positions, normals }: FlatPart): PartMorphs {
  const { gltf } = model;
  const mesh = gltf.meshes[gltf.nodes[node].mesh!];
  const start = gltf.nodes[node].weights ?? mesh.weights ?? [];
  const addTo = (base: Float32Array, accessor: number | undefined) => {
    const shape = base.slice();
    if (accessor === undefined) return shape;
    if (gltf.accessors[accessor]?.count !== base.length / 3) throw new AssetRefusal("Файл пошкоджено: форма (shape key) не збігається з кількістю вершин. Збережіть його ще раз.");
    readAccessor(model, accessor, ["VEC3"], "форми (shape keys)").values.forEach((value, at) => (shape[at] += value));
    return shape;
  };
  return {
    node,
    names: primitive.targets.map((_, at) => mesh.extras?.targetNames?.[at]?.slice(0, 80) || `Форма ${at + 1}`),
    weights: primitive.targets.map((_, at) => start[at] ?? 0),
    shapes: primitive.targets.map((target): Shape => ({ positions: addTo(positions, target.POSITION), normals: addTo(normals, target.NORMAL) })),
  };
}
