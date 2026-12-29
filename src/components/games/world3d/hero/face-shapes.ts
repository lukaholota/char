import { BufferAttribute, DataTexture, DataUtils, HalfFloatType, RGBAFormat, type BufferGeometry } from "three";
import { findSmoothNormals } from "./compile-hero";
import { EXPRESSIONS } from "./face-motion";
import type { OpenMorphs } from "./hero-library";
import { applyMorphs } from "./shape-body";
import { FOLLOW_ROW, readStrandRoot, type Strands } from "./strand-hair";
import type { HeadPack, HeadShape } from "./tailored-parts";

const MOVES = new WeakMap<OpenMorphs, Float32Array[]>();
const TURNS = new WeakMap<OpenMorphs, Float32Array[]>();

/// Вирази однакові для всіх облич, тож рахуються один раз на середньому.
function findMoves(expressions: OpenMorphs, plain: Float32Array): Float32Array[] {
  const known = MOVES.get(expressions);
  if (known) return known;
  const moves = EXPRESSIONS.map((name) => { const move = new Float32Array(plain.length); applyMorphs(move, expressions, [{ name, share: 1 }]); return move; });
  MOVES.set(expressions, moves);
  return moves;
}

function findTurns(pack: HeadPack, expressions: OpenMorphs, plain: Float32Array): Float32Array[] {
  const known = TURNS.get(expressions);
  if (known) return known;
  const [corners, index] = [pack.read("corners"), pack.read("index")];
  const calm = findSmoothNormals(plain, corners, index);
  const turns = findMoves(expressions, plain).map((move) => findSmoothNormals(move.map((value, at) => value + plain[at]), corners, index).map((value, at) => value - calm[at]));
  TURNS.set(expressions, turns);
  return turns;
}

/// Рухомі нормалі подвоюють відеопамʼять міміки, а зі сцени їх не видно: вони лише для майстерні.
export function putExpressions(geometry: BufferGeometry, pack: HeadPack, expressions: OpenMorphs, plain: Float32Array, scale: number, turnsNormals: boolean) {
  const [corners, neck] = [pack.read("corners"), pack.read("neck")];
  const spread = (values: Float32Array, by: number) => {
    const into = new Float32Array(corners.length * 3);
    for (let at = 0; at < into.length; at += 1) { const spot = corners[Math.floor(at / 3)]; into[at] = values[spot * 3 + (at % 3)] * by * (1 - neck[spot] / 255); }
    return new BufferAttribute(into, 3);
  };
  geometry.morphTargetsRelative = true;
  geometry.morphAttributes.position = findMoves(expressions, plain).map((move) => spread(move, scale));
  if (turnsNormals) geometry.morphAttributes.normal = findTurns(pack, expressions, plain).map((turn) => spread(turn, 1));
}

const CELL = 0.005;
const findCell = (metres: number) => Math.floor(metres / CELL);
const joinCells = (x: number, y: number, z: number) => ((x + 512) * 1024 + y + 512) * 1024 + z + 512;

/// Куди вираз несе шкіру під кожною волосиною: xyz — зсув, w — на скільки повіка повернулася довкола ока.
export function paintFollow(expressions: OpenMorphs, { rests, plain, eyes }: HeadShape, strands: Strands): DataTexture {
  const moves = findMoves(expressions, plain);
  const [, eyeY, eyeZ] = eyes[0].center;
  const { count } = strands;
  const findSkin = sortSkin(rests);
  const width = FOLLOW_ROW * EXPRESSIONS.length;
  const values = new Float32Array(width * Math.ceil(count / FOLLOW_ROW) * 4);
  for (let strand = 0; strand < count; strand += 1) {
    const spot = findSkin(readStrandRoot(strands, strand));
    if (spot < 0) continue;
    const [y, z] = [rests[spot * 3 + 1] - eyeY, rests[spot * 3 + 2] - eyeZ];
    moves.forEach((move, shape) => {
      const [x1, y1, z1] = move.subarray(spot * 3, spot * 3 + 3);
      values.set([x1, y1, z1, Math.atan2(y + y1, z + z1) - Math.atan2(y, z)], (strand * EXPRESSIONS.length + shape) * 4);
    });
  }
  const texture = new DataTexture(Uint16Array.from(values, DataUtils.toHalfFloat), width, values.length / width / 4, RGBAFormat, HalfFloatType);
  texture.needsUpdate = true;
  return texture;
}

function sortSkin(plain: Float32Array): (at: readonly number[]) => number {
  const rooms = new Map<number, number[]>();
  for (let spot = 0; spot < plain.length / 3; spot += 1) {
    const cell = joinCells(findCell(plain[spot * 3]), findCell(plain[spot * 3 + 1]), findCell(plain[spot * 3 + 2]));
    const room = rooms.get(cell);
    if (room) room.push(spot);
    else rooms.set(cell, [spot]);
  }
  return ([x, y, z]) => {
    const [column, row, layer] = [findCell(x), findCell(y), findCell(z)];
    let [best, least] = [-1, Infinity];
    for (let i = -1; i <= 1; i += 1) for (let j = -1; j <= 1; j += 1) for (let k = -1; k <= 1; k += 1) {
      for (const spot of rooms.get(joinCells(column + i, row + j, layer + k)) ?? []) {
        const far = (plain[spot * 3] - x) ** 2 + (plain[spot * 3 + 1] - y) ** 2 + (plain[spot * 3 + 2] - z) ** 2;
        if (far < least) [best, least] = [spot, far];
      }
    }
    return best;
  };
}
