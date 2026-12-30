import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Matrix4 } from "three";
import { describe, expect, it } from "vitest";
import { COSTUME_KINDS } from "@/components/games/world3d/hero/costume-material";
import { openHeroPack } from "@/components/games/world3d/hero/hero-pack";
import { buildWear } from "@/components/games/world3d/hero/tailored-parts";
import { finishSteps } from "@/rules/world3d/movement/steps";

type WearArguments = Parameters<typeof buildWear>;

const [NAPE, CROWN, SNOUT] = [[0, 0.6, -0.03], [0, 0.8, 0], [0, 0.6, 0.2]];
const arrays: Record<string, ArrayLike<number>> = { rests: [...NAPE, ...CROWN, ...SNOUT], normals: new Int8Array(9), uvs: new Int16Array(6), kinds: new Uint8Array(3), shades: new Uint8Array(6), boneIds: new Uint8Array(12), boneShares: new Uint8Array(12), index: [0, 1, 2] };
const pack = { slot: "head", space: "head", eyes: [{ center: [0, 0.7, 0.1], radius: 0.01 }], offsetStep: 1, uvLow: [0, 0], uvSpan: [1, 1], read: (name: string) => arrays[name] } as unknown as WearArguments[1][number];
const cageOf = (move: (spots: Float32Array) => void) => ({ *pushSteps(spots: Float32Array) { move(spots); } }) as unknown as WearArguments[2]["body"];
const body = cageOf((spots) => { for (let at = 0; at < spots.length; at += 3) spots[at] += 5; });
const still = cageOf(() => {});
const dress = (packs: WearArguments[1], cage: WearArguments[2]["body"]) => finishSteps(buildWear({ bones: [] } as unknown as WearArguments[0], packs, { body: cage, head: null, author: { size: 1, move: [0, 0, 0] } }, new Matrix4()));

/// Клапоть 10 см заввишки, повернутий назад, крок 5 мм.
function laySheet(columns: number, z: number, kind: (typeof COSTUME_KINDS)[number]) {
  const count = columns * 21;
  const rests = Array.from({ length: count }, (_, at) => [(at % columns) * 0.005, 0.56 + Math.floor(at / columns) * 0.005, z]).flat();
  const index = Array.from({ length: count - columns }, (_, at) => at).filter((at) => at % columns < columns - 1).flatMap((at) => [at, at + columns, at + 1, at + 1, at + columns, at + columns + 1]);
  const sheet: Record<string, ArrayLike<number>> = { rests, index, normals: Int8Array.from({ length: count * 3 }, (_, at) => (at % 3 === 2 ? -127 : 0)), uvs: new Int16Array(count * 2), kinds: new Uint8Array(count).fill(COSTUME_KINDS.indexOf(kind)), shades: new Uint8Array(count * 2), boneIds: new Uint8Array(count * 4), boneShares: new Uint8Array(count * 4) };
  return { offsetStep: 1, uvLow: [0, 0], uvSpan: [1, 1], read: (name: string) => sheet[name] };
}

type Point = [number, number, number];
const readHead = (file: string) => {
  const bytes = gunzipSync(readFileSync(`public/world3d/figures/wear/${file}.bin`));
  return openHeroPack<{ slot: string; space: string; offsetStep: number; eyes: { center: Point; radius: number }[] }>(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
};
const listSpots = (head: ReturnType<typeof readHead>): Point[] => {
  const rests = head.read("rests");
  return Array.from({ length: rests.length / 3 }, (_, at) => [0, 1, 2].map((axis) => rests[at * 3 + axis] * head.offsetStep) as Point);
};
const listTriangles = (index: ArrayLike<number>) => Array.from({ length: index.length / 3 }, (_, at) => [index[at * 3], index[at * 3 + 1], index[at * 3 + 2]]);

/// Середини ребер з одним трикутником; вершини на шві розгортки зведено за місцем, ребра до 0,5 мм — округлення пакета.
function findOpenEdges(spots: Point[], triangles: number[][]) {
  const names = spots.map((spot) => spot.map((value) => value.toFixed(5)).join());
  const edges = new Map<string, Point | null>();
  for (const corners of triangles) {
    if (new Set(corners.map((corner) => names[corner])).size < 3) continue;
    corners.forEach((from, at) => {
      const to = corners[(at + 1) % 3];
      if (Math.hypot(...spots[from].map((value, axis) => value - spots[to][axis])) < 0.0005) return;
      const key = [names[from], names[to]].sort().join("|");
      edges.set(key, edges.has(key) ? null : ([0, 1, 2].map((axis) => (spots[from][axis] + spots[to][axis]) / 2) as Point));
    });
  }
  return [...edges.values()].filter((middle) => middle !== null);
}

describe("dragon-head", () => {
  it.each([0, 1, 2, 3])("рівень %i: над коміром немає дір, крім очей", (level) => {
    const head = readHead(`dragon-head-${level}`);
    const holes = findOpenEdges(listSpots(head), listTriangles(head.read("index")))
      .filter(([, up]) => up > 0.61)
      .filter((middle) => !head.eyes.some(({ center, radius }) => Math.hypot(...middle.map((value, axis) => value - center[axis])) < radius * 3));
    expect(holes).toEqual([]);
  });

  it.each([1, 3])("рівень %i: комір не прибирає нічого вище шиї", (level) => {
    const head = readHead(`dragon-head-${level}`);
    const spots = listSpots(head);
    const collar = laySheet(13, -0.03, "linen");
    const worn = dress([{ ...collar, slot: "torso" }, head] as unknown as WearArguments[1], still);
    const countHigh = (triangles: number[][]) => triangles.filter((corners) => corners.every((corner) => spots[corner]?.[1] > 0.68)).length;
    expect(countHigh(listTriangles(worn.index!.array).map((corners) => corners.map((corner) => corner - 13 * 21)))).toBe(countHigh(listTriangles(head.read("index"))));
  });
});

it.each([0, 1, 2, 3])("потилиця драконородженого, рівень %i: під нею немає темної западини", (level) => {
  const head = readHead(`dragon-head-${level}`);
  const shades = head.read("shades");
  const [normals, kinds] = [head.read("normals"), head.read("kinds")];
  const nape = listSpots(head).flatMap(([x, y, z], at) => (kinds[at] === COSTUME_KINDS.indexOf("hide") && Math.abs(x) < 0.03 && y > 0.68 && y < 0.735 && z < 0.045 && normals[at * 3 + 2] < -40 ? [{ z, shade: shades[at * 2] }] : []));
  expect(nape.length).toBeGreaterThan(0);
  expect(Math.max(...nape.map(({ z }) => z))).toBeLessThan(0);
  expect(nape.reduce((sum, { shade }) => sum + shade, 0) / nape.length).toBeGreaterThan(150);
});

it.each([0, 1, 2, 3])("шия кобольда, рівень %i: низ гнеться з тілом, а не повертається з головою", (level) => {
  const head = readHead(`kobold-head-${level}`);
  const [ids, shares, spots] = [head.read("boneIds"), head.read("boneShares"), listSpots(head)];
  const headBone = ids[spots.reduce((top, [, y], at) => (y > spots[top][1] ? at : top), 0) * 4];
  const followsHead = spots.flatMap(([, y], at) => (y < 0.6 ? [[0, 1, 2, 3].reduce((sum, slot) => sum + (ids[at * 4 + slot] === headBone ? shares[at * 4 + slot] : 0), 0)] : []));
  expect(followsHead.length).toBeGreaterThan(0);
  expect(followsHead.reduce((sum, share) => sum + share, 0) / followsHead.length).toBeLessThan(64);
});

describe("власна шия нелюда", () => {
  it("низ шиї лягає на тіло, маківка й морда лишаються за головою", () => {
    const spots = dress([pack], body).getAttribute("position");
    expect([0, 1, 2].map((at) => spots.getX(at))).toEqual([5, 0, 0]);
  });

  it.each([-0.027, 0])("шия осідає під комір на z=%f, а відкрита її частина стоїть на місці", (z) => {
    const collar = { ...laySheet(13, z, "linen"), slot: "torso" };
    const neck = { ...laySheet(21, -0.03, "hide"), slot: "head", space: "head", eyes: [{ center: [0, 0.7, 0.1], radius: 0.01 }] };
    const worn = dress([collar, neck] as unknown as WearArguments[1], still);
    const [spots, first] = [worn.getAttribute("position"), 13 * 21 + 10 * 21];
    expect(spots.getZ(first + 2)).toBeCloseTo(z + 0.002, 4);
    expect(spots.getZ(first + 18)).toBeCloseTo(-0.03, 5);
    expect([...worn.index!.array].includes(first + 2)).toBe(false);
    expect([...worn.index!.array].includes(first + 18)).toBe(true);
  });

  it("клапоть шиї, відрізаний коміром від відкритої шкіри, не малюється", () => {
    const sheet = laySheet(25, 0, "linen");
    const rests = (sheet.read("rests") as number[]).map((value, at) => (at % 3 === 0 ? value - 0.01 : value));
    const isBand = (at: number) => { const row = Math.floor(at / 25); return row >= 4 && row <= 14; };
    const index = (sheet.read("index") as number[]).filter((_, at, all) => [0, 1, 2].every((by) => isBand(all[at - (at % 3) + by])));
    const collar = { ...sheet, slot: "torso", read: (name: string) => ({ index, rests } as Record<string, number[]>)[name] ?? sheet.read(name) };
    const neck = { ...laySheet(21, -0.03, "hide"), slot: "head", space: "head", eyes: [{ center: [0, 0.7, 0.1], radius: 0.01 }] };
    const worn = dress([collar, neck] as unknown as WearArguments[1], still);
    const [first, kept] = [25 * 21, [...worn.index!.array]];
    expect(kept.includes(first + 21 + 10)).toBe(false);
    expect(kept.includes(first + 19 * 21 + 10)).toBe(true);
  });

  it("шип на шиї під коміром не гнеться", () => {
    const collar = { ...laySheet(13, 0, "linen"), slot: "torso" };
    const spike = { ...laySheet(13, -0.03, "horn"), slot: "head", space: "head", eyes: [{ center: [0, 0.7, 0.1], radius: 0.01 }] };
    const worn = dress([collar, spike] as unknown as WearArguments[1], still);
    expect(worn.getAttribute("position").getZ(13 * 21 + 10 * 13 + 2)).toBeCloseTo(-0.03, 5);
  });
});
