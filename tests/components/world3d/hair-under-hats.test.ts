// @vitest-environment node
import { readFileSync } from "node:fs";
import { gunzipSync } from "node:zlib";
import { Matrix4, Sphere, Texture, type BufferGeometry } from "three";
import { expect, it } from "vitest";
import { buildCards, type CardPack } from "@/components/games/world3d/hero/card-hair";
import type { Detail } from "@/components/games/world3d/hero/hero-kit";
import { openHeroPack, type HeroPack } from "@/components/games/world3d/hero/hero-pack";
import { measureLid, type HairPress } from "@/components/games/world3d/hero/lay-hair";
import { buildLookFromRecipe } from "@/components/games/world3d/hero/look-from-recipe";
import { findCardHair, findStrandDetail, findStrandFile } from "@/components/games/world3d/hero/strand-detail";
import { readStrandRoot } from "@/components/games/world3d/hero/strand-hair";
import { openStrands, type StrandPack } from "@/components/games/world3d/hero/tailored-parts";
import type { SharedUniforms } from "@/components/games/world3d/world-material";
import { DEFAULT_APPEARANCE } from "@/rules/world3d/appearance";
import { HAIRSTYLES, WARDROBE } from "@/rules/world3d/heroes/wardrobe";
import { finishSteps } from "@/rules/world3d/movement/steps";

type Spot = [number, number, number];
type Hat = HeroPack<{ offsetStep: number; press?: HairPress }>;

/// Тонке на чолі волосся законно накриває.
const THIN = ["workshop-goggles", "circlet"];
const HATS = Object.entries(WARDROBE).flatMap(([name, part]) => (part.slot === "helm" && !part.closesHair && !THIN.includes(name) ? [name] : []));
const DETAILS: Detail[] = [0, 1, 2, 3];

const readPack = <Facts>(file: string) => {
  const bytes = gunzipSync(readFileSync(`public/world3d/figures/${file}.bin`));
  return openHeroPack<Facts>(bytes.buffer.slice(bytes.byteOffset, bytes.byteOffset + bytes.byteLength) as ArrayBuffer);
};
const readHat = (name: string, detail: Detail) => readPack<{ offsetStep: number; press?: HairPress }>(`wear/${name}-${detail}`);
const readRests = (hat: Hat) => Float32Array.from(hat.read("rests"), (value) => value * hat.offsetStep);

const CELL = 0.003;
const SIDE = 512;
/// Око трохи вище голови: криси, що нахилені до глядача, закривають усе, що під ними.
const LIFT = 0.35;
const WAYS = { ззаду: [0, -1], ліворуч: [-1, 0], праворуч: [1, 0] } as const;

function view([x, y, z]: Spot, [wayX, wayZ]: readonly [number, number]) {
  const near = x * wayX + z * wayZ;
  const column = Math.floor((x * wayZ - z * wayX) / CELL) + SIDE / 2;
  const row = Math.floor(((y - 0.75) * Math.cos(LIFT) - near * Math.sin(LIFT)) / CELL) + SIDE / 2;
  return { cell: row * SIDE + column, near: near * Math.cos(LIFT) + (y - 0.75) * Math.sin(LIFT) };
}

function shadeHat(hat: Hat, way: readonly [number, number]): Float32Array {
  const [rests, index] = [readRests(hat), hat.read("index")];
  const nearest = new Float32Array(SIDE * SIDE).fill(-Infinity);
  for (let face = 0; face < index.length; face += 3) {
    const corners = [0, 1, 2].map((at) => [...rests.subarray(index[face + at] * 3, index[face + at] * 3 + 3)] as Spot);
    const longest = Math.max(...corners.map((corner, at) => Math.hypot(...corner.map((value, axis) => value - corners[(at + 1) % 3][axis]))));
    const steps = Math.max(1, Math.ceil((longest / CELL) * 1.5));
    for (let a = 0; a <= steps; a += 1) for (let b = 0; b <= steps - a; b += 1) {
      const { cell, near } = view([0, 1, 2].map((axis) => (corners[0][axis] * a + corners[1][axis] * b + corners[2][axis] * (steps - a - b)) / steps) as Spot, way);
      nearest[cell] = Math.max(nearest[cell], near);
    }
  }
  return nearest;
}

const AROUND = [-SIDE - 1, -SIDE, -SIDE + 1, -1, 0, 1, SIDE - 1, SIDE, SIDE + 1];
/// Чубчик визирає з-під чола каптура: це видно спереду й так і має бути.
const FRINGE = 0.1;
/// Скільки клітинок екрана волосся займає поверх убору: край убору й дотик не рахуються.
function countPiercedCells(lines: readonly [Spot, Spot][], nearest: Float32Array, way: readonly [number, number]): number {
  const pierced = new Set<number>();
  for (const [from, to] of lines) if (from[2] < FRINGE) for (let step = 0; step <= 4; step += 1) {
    const { cell, near } = view([0, 1, 2].map((axis) => from[axis] + ((to[axis] - from[axis]) * step) / 4) as Spot, way);
    if (AROUND.every((side) => nearest[cell + side] < near - 0.003 && nearest[cell + side] > -Infinity)) pierced.add(cell);
  }
  return pierced.size;
}

/// Сорочка нижче каптура: волосся лягає на неї, але не крізь убір.
const SHIRT = { top: 0.58, cells: new Float32Array(34 * 48).fill(0.1) };
const PLACE = { head: new Matrix4(), chest: new Matrix4() };
const [LOOK] = Object.values(buildLookFromRecipe(DEFAULT_APPEARANCE).strands);

/// Те саме вкладання, що й у грі: від файлу зачіски до сітки на герої.
function wearHair(style: string, detail: Detail, hat: Hat): [Spot, Spot][] {
  const name = `hair-${style}`, file = `strands/${findStrandFile(name, detail)}`;
  const room = { press: hat.press, reach: SHIRT, lid: measureLid(readRests(hat)) };
  if (findCardHair(name)) {
    const { mesh, dispose } = finishSteps(buildCards({} as SharedUniforms, { ...readPack<CardPack>(file), map: new Texture() }, LOOK, PLACE, new Sphere(), null, room));
    const lines = listEdges(mesh.geometry);
    dispose();
    return lines;
  }
  const strands = finishSteps(openStrands(readPack<StrandPack>(file), findStrandDetail(name, detail)!.share, null, room));
  const spots = Array.from({ length: strands.count * strands.points }, (_, at) => readStrandRoot({ ...strands, points: 1 }, at) as Spot);
  return spots.flatMap((spot, at) => (at % strands.points ? [[spots[at - 1], spot] as [Spot, Spot]] : []));
}

function listEdges(geometry: BufferGeometry): [Spot, Spot][] {
  const [position, index] = [geometry.getAttribute("position"), geometry.getIndex()!];
  const readSpot = (at: number): Spot => [position.getX(at), position.getY(at), position.getZ(at)];
  return Array.from({ length: geometry.drawRange.count }, (_, at) => [index.getX(at), index.getX(at % 3 === 2 ? at - 2 : at + 1)])
    .flatMap(([from, to]) => (from < to ? [[readSpot(from), readSpot(to)] as [Spot, Spot]] : []));
}

it.each(HATS.flatMap((hat) => DETAILS.map((detail) => [hat, detail] as const)))("жодна зачіска не пробиває %s на рівні %i", (name, detail) => {
  const hat = readHat(name, detail);
  const sides = Object.entries(WAYS).map(([side, way]) => ({ side, way, nearest: shadeHat(hat, way) }));
  const pierced = Object.keys(HAIRSTYLES).flatMap((style) => {
    const lines = wearHair(style, detail, hat);
    return sides.flatMap(({ side, way, nearest }) => { const cells = countPiercedCells(lines, nearest, way); return cells > 2 ? [`${style} ${side}: ${cells}`] : []; });
  });
  expect(pierced).toEqual([]);
}, 120_000);
