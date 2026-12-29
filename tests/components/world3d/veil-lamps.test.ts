import { Vector3, type Data3DTexture } from "three";
import { describe, expect, it } from "vitest";
import { buildLightVolume } from "@/components/games/world3d/light-volume";
import { LAMP_SHOWN, LAMP_WEIGHT, listShiningLayers } from "@/components/games/world3d/sight/sight-veil";
import { EMPTY_RUNTIME, type LightNode, type WallNode, type WorldNode } from "@/rules/world3d/nodes";
import { buildLightReader, listShiningLamps } from "@/rules/world3d/sight/light";
import { buildWorldSpace } from "@/rules/world3d/space";
import type { Vec3Mm } from "@/rules/world3d/units";

const smoothstep = (from: number, to: number, value: number) => {
  const share = Math.max(0, Math.min(1, (value - from) / (to - from)));
  return share * share * (3 - 2 * share);
};
/// Той самий текст, що й у шейдері завіси.
const findWeight = new Function("pow", "max", "power", "reach", "away", `return ${LAMP_WEIGHT}`).bind(null, Math.pow, Math.max) as (power: number, reach: number, away: number) => number;
const findShown = new Function("smoothstep", "max", "free", "weight", "reach", "away", `return ${LAMP_SHOWN}`).bind(null, smoothstep, Math.max) as (free: number, weight: number, reach: number, away: number) => number;

const buildWall = (id: string, at: Vec3Mm, length: number, yaw: number): WallNode => ({ id, kind: "wall", at, yaw, size: [length, 4000, 600], material: "stone", openings: [] });
const buildLamp = (id: string, at: Vec3Mm, power = 60, isOff?: true): LightNode => ({ id, kind: "light", at, yaw: 0, style: "torch", color: 0xffb060, power, reach: 9000, isOff });

/// Зала 20 × 10 м; перегородка на x = 0 лишає прохід при z > 1.
const HALL: WorldNode[] = [
  { id: "ground", kind: "terrain", at: [-14_000, 0, -9000], columns: 14, rows: 9, cell: 2000, heights: new Array<number>(150).fill(0), yaw: 0, paint: "" },
  buildWall("back", [0, 0, -5300], 20_000, 0), buildWall("front", [0, 0, 5300], 20_000, 0),
  buildWall("left", [-10_300, 0, 0], 11_200, 90), buildWall("right", [10_300, 0, 0], 11_200, 90),
  buildWall("between", [0, 0, -2000], 6000, 90),
];

function openHall(lamps: readonly WorldNode[]) {
  const nodes = [...HALL, ...lamps];
  const volume = buildLightVolume(nodes, EMPTY_RUNTIME, { min: new Vector3(-14, 0, -9), max: new Vector3(14, 4, 9) }, { isUnderground: true, daylight: 0 });
  const shining = listShiningLayers({ nodes }, EMPTY_RUNTIME);
  const read = buildLightReader(buildWorldSpace(nodes, EMPTY_RUNTIME), "dark", listShiningLamps({ nodes }, EMPTY_RUNTIME), () => false);
  const isShown = (at: Vector3, normal: Vector3) => {
    const [near, beside] = [0.16, 0.5].map((far) => at.clone().addScaledVector(normal, far));
    const walled = readTexture(volume.occlusion, beside.clone().sub(volume.min).divide(volume.size));
    const weights = shining.map(({ at: flame, reach, power }) => findWeight(power, reach, beside.distanceTo(flame)));
    const free = [0, 1, 2].map((layer) => (1 - walled[layer + 1]) * shining.reduce((sum, lamp, index) => sum + (lamp.layer === layer ? weights[index] : 0), 0));
    return shining.some(({ at: flame, reach, layer }, index) => near.distanceTo(flame) < reach && findShown(free[layer], weights[index], reach, near.distanceTo(flame)) >= 0.5);
  };
  const isLit = (at: Vector3, normal: Vector3) => read(at.clone().addScaledVector(normal, 0.16).multiplyScalar(1000).toArray()).lamp !== "dark";
  return { shining, isShown, isLit };
}

function readTexture({ image }: Data3DTexture, place: Vector3): number[] {
  const { data, width, height, depth } = image as unknown as { data: Uint8Array; width: number; height: number; depth: number };
  const sizes = [width, height, depth];
  const at = place.toArray().map((share, axis) => share * sizes[axis] - 0.5);
  return [0, 1, 2, 3].map((channel) => [0, 1, 2, 3, 4, 5, 6, 7].reduce((sum, corner) => {
    const steps = [corner & 1, (corner >> 1) & 1, (corner >> 2) & 1];
    const [x, y, z] = steps.map((step, axis) => Math.max(0, Math.min(sizes[axis] - 1, Math.floor(at[axis]) + step)));
    const weight = steps.reduce((product, step, axis) => product * (step ? at[axis] % 1 : 1 - (at[axis] % 1)), 1);
    return sum + (data[((z * height + y) * width + x) * 4 + channel] / 255) * weight;
  }, 0));
}

const UP = new Vector3(0, 1, 0);
const LEFT_LAMP = buildLamp("left-lamp", [-6000, 1800, 0]);
const RIGHT_LAMP = buildLamp("right-lamp", [3000, 1800, -3000]);

describe("завіса зору показує світло лампи там, де його бачить правило", () => {
  const { isShown, isLit } = openHall([LEFT_LAMP]);

  it.each([
    ["підлога в останній третині кола", new Vector3(1, 0, 3), UP, true],
    ["стіна в останній третині кола", new Vector3(-2, 1.5, -5), new Vector3(0, 0, 1), true],
    ["та сама стіна поза колом", new Vector3(4, 1.5, 5), new Vector3(0, 0, -1), false],
    ["підлога за перегородкою", new Vector3(1.5, 0, -2.5), UP, false],
  ] as const)("%s", (_, at, normal, expected) => {
    expect([isLit(at, normal), isShown(at, normal)]).toEqual([expected, expected]);
  });

  it("погашена лампа нічого не відкриває", () => {
    expect(openHall([buildLamp("left-lamp", [-6000, 1800, 0], 60, true)]).isShown(new Vector3(-5, 0, 0), UP)).toBe(false);
  });
});

it("схована за стіною лампа не гасить видимої з іншого шару", () => {
  const { shining, isShown, isLit } = openHall([LEFT_LAMP, RIGHT_LAMP]);
  expect(new Set(shining.map(({ layer }) => layer)).size).toBe(2);
  const at = new Vector3(-1, 0, -3);
  expect([isLit(at, UP), isShown(at, UP)]).toEqual([true, true]);
});

it("схована лампа, що ділить шар із видимою, її не гасить", () => {
  const spare = [buildLamp("spare-a", [2000, 1800, -3000], 50, true), buildLamp("spare-b", [2000, 1800, -2500], 40, true)];
  const { shining, isShown, isLit } = openHall([LEFT_LAMP, ...spare, buildLamp("behind", [1500, 1800, -3000], 30)]);
  expect(shining.map(({ layer }) => layer)).toEqual([0, 0]);
  const at = new Vector3(-1, 0, -3);
  expect([isLit(at, UP), isShown(at, UP)]).toEqual([true, true]);
});

it("по всій підлозі завіса й правило розходяться лише на межах тіні", () => {
  const { isShown, isLit } = openHall([LEFT_LAMP]);
  const spots = Array.from({ length: 37 }, (_, x) => Array.from({ length: 19 }, (__, z) => new Vector3(-9 + x * 0.5, 0, -4.5 + z * 0.5))).flat().filter(({ x }) => Math.abs(x) > 0.5);
  const lit = spots.filter((at) => isLit(at, UP));
  const dark = spots.filter((at) => !isLit(at, UP));
  expect(dark.length).toBeGreaterThan(40);
  expect(lit.filter((at) => !isShown(at, UP)).length / lit.length).toBeLessThan(0.06);
  expect(dark.filter((at) => isShown(at, UP)).length / dark.length).toBeLessThan(0.06);
});
