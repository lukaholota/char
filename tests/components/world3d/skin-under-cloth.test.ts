import { BufferAttribute, BufferGeometry } from "three";
import { describe, expect, it } from "vitest";
import { COSTUME_KINDS, type CostumeKind } from "@/components/games/world3d/hero/costume-material";
import { tuckSkin } from "@/components/games/world3d/hero/skin-under-cloth";
import { finishSteps } from "@/rules/world3d/movement/steps";

const SIDE = 21;
const STEP = 0.005;

/// Рівний клапоть 10 × 10 см, нормалі вгору.
function laySheet(height: number, width = SIDE) {
  const spots = Float32Array.from({ length: SIDE * width * 3 }, (_, at) => [((at / 3) | 0) % width * STEP, height, Math.floor(((at / 3) | 0) / width) * STEP][at % 3]);
  const faces: number[] = [];
  for (let row = 0; row < SIDE - 1; row += 1) for (let column = 0; column < width - 1; column += 1) {
    const at = row * width + column;
    faces.push(at, at + width, at + 1, at + 1, at + width, at + width + 1);
  }
  return { spots, faces };
}

function tuckUnder(kind: CostumeKind, height: number, covered?: Uint8Array) {
  const { spots, faces } = laySheet(0);
  const sheet = laySheet(height, 13);
  const cloth = new BufferGeometry().setAttribute("position", new BufferAttribute(sheet.spots, 3)).setIndex(sheet.faces);
  cloth.setAttribute("kind", new BufferAttribute(new Float32Array(sheet.spots.length / 3).fill(COSTUME_KINDS.indexOf(kind)), 1));
  const buried = finishSteps(tuckSkin({ spots, normals: spots.map((_, at) => (at % 3 === 1 ? 127 : 0)), faces }, cloth, undefined, covered));
  const across = Array.from({ length: SIDE }, (_, column) => 10 * SIDE + column);
  return { depths: across.map((spot) => 0 - spots[spot * 3 + 1]), buried: across.map((spot) => buried[spot]), under: across.map((spot) => covered?.[spot]) };
}

/// Тканина вкриває перші 13 із 21 стовпців, тобто 6 см із 10.
describe("tuckSkin", () => {
  it("sinks skin that rises over the cloth and leaves open skin in place", () => {
    const { depths } = tuckUnder("jacquard", -0.003);
    for (const depth of depths.slice(0, 12)) expect(depth).toBeGreaterThan(0.0049);
    expect(Math.max(...depths)).toBeLessThan(0.0065);
    expect(Math.max(...depths.slice(14))).toBe(0);
  });

  it("counts skin as covered up to the very edge of the cloth", () => {
    const { under } = tuckUnder("jacquard", 0.01, new Uint8Array(SIDE * SIDE));
    expect(under).toEqual(Array.from({ length: SIDE }, (_, column) => Number(column <= 12)));
  });

  it.each([[0.01, 6], [0.03, 2]])("marks only the skin too far under cloth lying %f m above to be seen from the opening", (height, last) => {
    const { depths, buried } = tuckUnder("jacquard", height);
    expect(Math.max(...depths)).toBe(0);
    expect(buried.slice(0, last + 1)).toEqual(new Array(last + 1).fill(1));
    expect(Math.max(...buried.slice(last + 2))).toBe(0);
  });

  it.each(["fur", "horn", "hide"] as const)("keeps the skin that %s grows from", (kind) => {
    const { depths, buried } = tuckUnder(kind, -0.003);
    expect(Math.max(...depths, ...buried)).toBe(0);
  });
});
