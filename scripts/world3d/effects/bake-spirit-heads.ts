/// bun scripts/world3d/effects/bake-spirit-heads.ts <тека mpfb/data> — обличчя духів із базового тіла MakeHuman (CC0, Data Collection AB, Joel Palmius, Jonas Hauquier, 2020).
import { readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { gunzipSync } from "node:zlib";
import { MeshoptSimplifier } from "meshoptimizer";

const SOURCE = process.argv[2];
const OUT = join(import.meta.dirname, "../../../src/components/games/world3d/effects/spirit-heads.ts");
const HEADS = {
  elder: { shape: "macrodetails/caucasian-male-old", share: 1 },
  maiden: { shape: "macrodetails/caucasian-female-young", share: 1 },
};
const TRIANGLES = 1500;
/// Дециметри джерела → метри духа: тімʼя на 1,655, чоло над віссю тіла.
const NECK = 6.15;
const WIDEST = 1.1;
const place = ([x, y, z]: number[], crown: number) => [x * 0.1, (y - crown) * 0.1 + 1.655, (z - 0.42) * 0.1];
/// Крок стиснення: 1/16384 м точніша за волосину.
const STEPS_PER_METER = 16384;

const lines = readFileSync(join(SOURCE, "3dobjs/base.obj"), "utf8").split("\n");
const points = lines.filter((line) => line.startsWith("v ")).map((line) => line.split(/\s+/).slice(1, 4).map(Number));
const groups = readGroups(lines);

await MeshoptSimplifier.ready;
const heads = Object.entries(HEADS).map(([name, { shape, share }]) => [name, bakeHead(morph(shape, share))] as const);
writeFileSync(OUT, `/// Згенеровано scripts/world3d/effects/bake-spirit-heads.ts; руками не правити. Джерело — базове тіло MakeHuman, CC0.
export type BakedHead = { points: string; index: string; eyes: readonly (readonly [number, number, number])[] };
export const POINTS_PER_METER = ${STEPS_PER_METER};
${heads.map(([name, head]) => `export const ${name.toUpperCase()}_HEAD: BakedHead = ${JSON.stringify(head)};`).join("\n")}
`);

function readGroups(source: readonly string[]) {
  const found = new Map<string, number[][]>();
  let faces: number[][] = [];
  for (const line of source) {
    if (line.startsWith("g ")) found.set(line.slice(2).trim(), (faces = []));
    if (line.startsWith("f ")) faces.push(line.trim().split(/\s+/).slice(1).map((corner) => Number(corner.split("/")[0]) - 1));
  }
  return found;
}

function morph(shape: string, share: number) {
  const moved = points.map((point) => [...point]);
  for (const line of gunzipSync(readFileSync(join(SOURCE, `targets/${shape}.target.gz`))).toString().split("\n")) {
    const [index, ...by] = line.trim().split(/\s+/).map(Number);
    if (by.length === 3) by.forEach((value, axis) => { moved[index][axis] += value * share; });
  }
  return moved;
}

function bakeHead(shape: number[][]) {
  const crown = Math.max(...groups.get("body")!.flat().map((index) => shape[index][1]));
  const isHead = (index: number) => shape[index][1] > crown - 8.49 + NECK && Math.abs(shape[index][0]) < WIDEST;
  const corners = groups.get("body")!.filter((face) => face.every(isHead)).flatMap((face) => face.slice(2).flatMap((_, step) => [face[0], face[step + 1], face[step + 2]]));
  const full = new Float32Array(shape.flatMap((point) => place(point, crown)));
  const [kept] = MeshoptSimplifier.simplify(new Uint32Array(corners), full, 3, TRIANGLES * 3, 0.05, ["LockBorder"]);
  const slots = new Map([...new Set(kept)].map((index, slot) => [index, slot]));
  const packed = Int16Array.from([...slots.keys()].flatMap((index) => [...full.subarray(index * 3, index * 3 + 3)].map((value) => Math.round(value * STEPS_PER_METER))));
  const eyes = ["joint-l-eye", "joint-r-eye"].map((name) => findMiddle(groups.get(name)!.flat().map((index) => place(shape[index], crown))));
  return { points: encode(packed), index: encode(Uint16Array.from(kept, (index) => slots.get(index)!)), eyes };
}

function findMiddle(spots: number[][]) {
  return [0, 1, 2].map((axis) => Number((spots.reduce((sum, spot) => sum + spot[axis], 0) / spots.length).toFixed(4)));
}

function encode(values: Int16Array | Uint16Array) {
  return Buffer.from(values.buffer, values.byteOffset, values.byteLength).toString("base64");
}
