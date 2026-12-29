import { Scene, ShaderLib, type ShaderMaterial } from "three";
import { describe, expect, it } from "vitest";
import { Atmosphere } from "@/components/games/world3d/atmosphere";
import { PAINT_ACRES } from "@/components/games/world3d/far-fields";
import { createSharedUniforms, createWorldMaterial } from "@/components/games/world3d/world-material";

const ACRE_METERS = 36;
const clamp = (value: number) => Math.min(1, Math.max(0, value));
const SHADER_MATH = {
  min: Math.min, max: Math.max,
  smoothstep: (from: number, to: number, value: number) => { const share = clamp((value - from) / (to - from)); return share * share * (3 - 2 * share); },
  length: (step: readonly number[]) => Math.hypot(...step),
  vec3: (x: number, y = x, z = x) => [x, y, z],
  mix: (from: number[], to: number[], share: number) => from.map((value, at) => value + (to[at] - value) * share),
};

function readShaderLine<Result>(text: string, line: RegExp, names: Record<string, unknown>): Result {
  const known = { ...SHADER_MATH, ...names };
  return new Function(...Object.keys(known), `return ${line.exec(text)![1]}`)(...Object.values(known));
}

function findCoarseShare(short: number, long: number): number {
  const shader = { uniforms: {}, vertexShader: ShaderLib.standard.vertexShader, fragmentShader: ShaderLib.standard.fragmentShader };
  createWorldMaterial(createSharedUniforms(), "terrain").onBeforeCompile(shader as never, {} as never);
  return readShaderLine(shader.fragmentShader, /calm=(.+?), aloft=/, { spun: { dx: [short, 0], dy: [0, long] } });
}

describe("лісова підстилка", () => {
  it("на рівні очей лишає листя, а здалека й згори згладжує", () => {
    expect(findCoarseShare(0.002, 0.012)).toBeLessThan(0.1);
    expect(findCoarseShare(0.012, 0.012)).toBe(1);
    expect(findCoarseShare(0.004, 0.05)).toBe(1);
  });
});

describe("стигле поле за селом", () => {
  const findTone = (uDaylight: number) => readShaderLine<number[]>(PAINT_ACRES, /crop<\.5\?(.+?)\*\(1\.\+rows\)/, { uDaylight });
  const findSown = (toEdge: number, wavy: number, fine: number) => readShaderLine<number>(PAINT_ACRES, /(smoothstep\([.\d]+,[.\d]+,min\(inside\.x[^;]*);/, { inside: { x: toEdge / ACRE_METERS, y: 0.5 }, wavy, fine });
  const findBorder = (wavy: number, fine: number) => Array.from({ length: 200 }, (_, step) => step * 0.05).find((toEdge) => findSown(toEdge, wavy, fine) >= 0.5)!;

  it("вночі не світліше за сусідню землю", () => {
    expect(Math.max(...findTone(0))).toBeLessThanOrEqual(1);
    expect(findTone(1)[0]).toBeGreaterThan(1.2);
  });

  it("має рваний край, а не рівну лінію", () => {
    expect(findBorder(0.25, 0.25) - findBorder(0.75, 0.75)).toBeGreaterThan(2);
  });
});

describe("зорі", () => {
  it("не світять крізь ліс і пагорби біля обрію, а вгорі горять уповні", () => {
    const sky = new Atmosphere(new Scene(), createSharedUniforms(), 16).dome.material as ShaderMaterial;
    const findBrightness = (y: number) => readShaderLine<number>(sky.fragmentShader, /\*star\*uNight\*(smoothstep\([^)]*\))/, { way: { y } });
    expect([0, 0.04].map(findBrightness)).toEqual([0, 0]);
    expect([0.22, 1].map(findBrightness)).toEqual([1, 1]);
  });
});
