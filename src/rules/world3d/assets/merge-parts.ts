import type { FlatPart } from "./read-part";

/// Одна частина на матеріал — один виклик малювання. Форми обличчя належать своєму обʼєкту, тож його з іншими не змішуємо.
export function mergeParts(parts: readonly FlatPart[]): FlatPart[] {
  const groups = Map.groupBy(parts, ({ material, morphs }) => `${material}:${morphs?.node ?? ""}`);
  return [...groups.values()].map((group) => (group.length === 1 ? group[0] : mergeGroup(group)));
}

function mergeGroup(group: readonly FlatPart[]): FlatPart {
  const counts = group.map(({ positions }) => positions.length / 3);
  const starts = counts.map((_, at) => counts.slice(0, at).reduce((sum, count) => sum + count, 0));
  const total = starts[starts.length - 1] + counts[counts.length - 1];
  const join = <Values extends Float32Array | Uint16Array | Uint32Array>(target: Values, width: number, read: (part: FlatPart) => ArrayLike<number> | null) => {
    if (group.every((part) => !read(part))) return null;
    group.forEach((part, at) => target.set(read(part) ?? new Float32Array(counts[at] * width).fill(1), starts[at] * width));
    return target;
  };
  const indices = new Uint32Array(group.reduce((sum, part) => sum + part.indices.length, 0));
  let written = 0;
  group.forEach((part, at) => part.indices.forEach((index) => (indices[written++] = index + starts[at])));
  return {
    material: group[0].material, indices,
    positions: join(new Float32Array(total * 3), 3, (part) => part.positions)!, normals: join(new Float32Array(total * 3), 3, (part) => part.normals)!,
    uvs: join(new Float32Array(total * 2), 2, (part) => part.uvs), colors: join(new Float32Array(total * 4), 4, (part) => part.colors),
    morphs: group[0].morphs && {
      ...group[0].morphs,
      shapes: group[0].morphs.shapes.map((_, at) => ({
        positions: join(new Float32Array(total * 3), 3, (part) => part.morphs?.shapes[at]?.positions ?? part.positions)!, normals: join(new Float32Array(total * 3), 3, (part) => part.morphs?.shapes[at]?.normals ?? part.normals)!,
      })),
    },
    joints: join(new Uint16Array(total * 4), 4, (part) => part.joints), weights: join(new Float32Array(total * 4), 4, (part) => part.weights),
  };
}
