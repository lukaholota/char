import { describe, expect, it } from "vitest";
import { mergeParts } from "@/rules/world3d/assets/merge-parts";
import type { FlatPart } from "@/rules/world3d/assets/read-part";

/// Трикутник на висоті y.
const buildPart = (y: number, patch: Partial<FlatPart> = {}): FlatPart => ({
  material: 0, positions: new Float32Array([0, y, 0, 1, y, 0, 0, y, 1]), normals: new Float32Array([0, 1, 0, 0, 1, 0, 0, 1, 0]), indices: new Uint32Array([0, 2, 1]),
  uvs: null, colors: null, joints: null, weights: null, morphs: null, ...patch,
});
const buildFace = (y: number, lifts: readonly number[], node = 7) => buildPart(y, {
  morphs: { node, names: lifts.map((_, at) => `Форма ${at + 1}`), weights: lifts.map(() => 0), shapes: lifts.map((lift) => ({ positions: buildPart(y + lift).positions, normals: new Float32Array(9).fill(lift) })) },
});
const listHeights = (values: Float32Array) => [values[1], values[10]];

describe("частини одного матеріалу", () => {
  it("стають однією сіткою, і трикутники посилаються на свої вершини", () => {
    const [one, other, ...rest] = mergeParts([buildPart(0), buildPart(5, { material: 1 }), buildPart(3)]);
    expect([one.material, other.material, rest.length]).toEqual([0, 1, 0]);
    expect(listHeights(one.positions)).toEqual([0, 3]);
    expect([...one.indices]).toEqual([0, 2, 1, 3, 5, 4]);
    expect([one.uvs, one.colors, one.joints, one.morphs]).toEqual([null, null, null, null]);
  });

  it("частина без кольорів вершин лишається білою, а не чорною", () => {
    const [{ colors }] = mergeParts([buildPart(0, { colors: new Float32Array(12).fill(0.5) }), buildPart(3)]);
    expect([...colors!]).toEqual([...Array(12).fill(0.5), ...Array(12).fill(1)]);
  });

  it("форми одного обличчя рухають обидві його частини; де форми немає, частина стоїть на місці", () => {
    const [face, ...rest] = mergeParts([buildFace(0, [0.5, 2]), buildFace(3, [0.25])]);
    expect(rest).toEqual([]);
    expect(face.morphs).toMatchObject({ node: 7, names: ["Форма 1", "Форма 2"], weights: [0, 0] });
    const [first, second] = face.morphs!.shapes;
    expect([listHeights(first.positions), listHeights(second.positions)]).toEqual([[0.5, 3.25], [2, 3]]);
    expect([first.normals[10], second.normals[10]]).toEqual([0.25, 1]);
  });

  it("різні обличчя з одним матеріалом не змішуються", () => {
    expect(mergeParts([buildFace(0, [1], 7), buildFace(3, [1], 8), buildPart(5)])).toHaveLength(3);
  });
});
