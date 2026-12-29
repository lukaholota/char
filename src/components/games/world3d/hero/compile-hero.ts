import { BufferAttribute, BufferGeometry, type InterleavedBufferAttribute } from "three";
import type { BoundFacts, BoundPart, HeroCore } from "./hero-library";
import type { HeroBody } from "./shape-body";

export const findBoneIndex = (core: HeroCore, name: string) => core.bones.findIndex((bone) => bone.name === name);

/// Нормалі рахуються на суцільній сітці тіла, тож на швах текстури немає складок.
export function findSmoothNormals(spots: Float32Array, corners: ArrayLike<number>, index: ArrayLike<number>): Float32Array {
  const normals = new Float32Array(spots.length);
  for (let at = 0; at < index.length; at += 3) {
    const [a, b, c] = [corners[index[at]] * 3, corners[index[at + 1]] * 3, corners[index[at + 2]] * 3];
    const [ux, uy, uz] = [spots[b] - spots[a], spots[b + 1] - spots[a + 1], spots[b + 2] - spots[a + 2]];
    const [vx, vy, vz] = [spots[c] - spots[a], spots[c + 1] - spots[a + 1], spots[c + 2] - spots[a + 2]];
    const [nx, ny, nz] = [uy * vz - uz * vy, uz * vx - ux * vz, ux * vy - uy * vx];
    for (const spot of [a, b, c]) {
      normals[spot] += nx;
      normals[spot + 1] += ny;
      normals[spot + 2] += nz;
    }
  }
  for (let at = 0; at < normals.length; at += 3) {
    const length = Math.hypot(normals[at], normals[at + 1], normals[at + 2]) || 1;
    for (let axis = 0; axis < 3; axis += 1) normals[at + axis] /= length;
  }
  return normals;
}

export function buildSkin(core: HeroCore, { spots }: HeroBody, normals: Float32Array): BufferGeometry {
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(spreadToCorners(spots, core.corners, 3), 3));
  geometry.setAttribute("normal", new BufferAttribute(spreadToCorners(normals, core.corners, 3), 3));
  geometry.setAttribute("uv", new BufferAttribute(core.uvs, 2, true));
  geometry.setAttribute("skinIndex", new BufferAttribute(Uint8Array.from(spreadToCorners(core.boneIds, core.corners, 4)), 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(Uint8Array.from(spreadToCorners(core.boneShares, core.corners, 4)), 4, true));
  geometry.setIndex(new BufferAttribute(Uint32Array.from(core.index), 1));
  return geometry;
}

/// Лишає точки, на які посилаються трикутники: тіло під одягом даремно лежало б у відеопамʼяті. Для малих сіток вистачає коротких номерів.
export function dropUnusedCorners(geometry: BufferGeometry): BufferGeometry {
  const index = geometry.index!.array;
  const places = new Int32Array(geometry.attributes.position.count).fill(-1);
  const kept: number[] = [];
  for (const corner of index) if (places[corner] < 0) places[corner] = kept.push(corner) - 1;
  const pick = ({ array, itemSize, normalized }: BufferAttribute | InterleavedBufferAttribute) => {
    const values = array.slice(0, kept.length * itemSize);
    kept.forEach((corner, at) => { for (let by = 0; by < itemSize; by += 1) values[at * itemSize + by] = array[corner * itemSize + by]; });
    return new BufferAttribute(values, itemSize, normalized);
  };
  for (const [name, attribute] of Object.entries(geometry.attributes)) geometry.setAttribute(name, pick(attribute));
  for (const list of Object.values(geometry.morphAttributes)) list.forEach((move, at) => { list[at] = pick(move); });
  return geometry.setIndex(Array.from(index, (corner) => places[corner]));
}

function spreadToCorners(values: ArrayLike<number>, corners: ArrayLike<number>, width: number): Float32Array {
  const spread = new Float32Array(corners.length * width);
  for (let at = 0; at < corners.length; at += 1) for (let by = 0; by < width; by += 1) spread[at * width + by] = values[corners[at] * width + by];
  return spread;
}

/// Середній відступ точок грудей від осі тіла: ширина, висота й глибина статури.
export function measureTorso({ spots, height }: Pick<HeroBody, "spots" | "height">, core: HeroCore): number[] {
  const chest = [findBoneIndex(core, "spine_02"), findBoneIndex(core, "spine_03")];
  const [sum, square] = [[0, 0, 0], [0, 0, 0]];
  let count = 0;
  for (let spot = 0; spot < core.body; spot += 1) {
    if (!chest.includes(core.boneIds[spot * 4])) continue;
    count += 1;
    for (let axis = 0; axis < 3; axis += 1) { sum[axis] += spots[spot * 3 + axis]; square[axis] += spots[spot * 3 + axis] ** 2; }
  }
  const [wide, , deep] = sum.map((value, axis) => Math.sqrt(square[axis] / count - (value / count) ** 2));
  return [wide, height, deep];
}

type Bound = { spots: Float32Array; normals: Float32Array; bones: Uint8Array; shares: Float32Array };

function findOffsetScales(spots: ArrayLike<number>, { scales, offsetStep }: BoundFacts): number[] {
  return [0, 1, 2].map((axis) => {
    const [from, to, meters] = scales[axis];
    return (Math.abs(spots[from * 3 + axis] - spots[to * 3 + axis]) / meters) * offsetStep;
  });
}

/// Річ тримається за три точки тіла й рухається з їхніми кістками.
export function bindPart(core: HeroCore, { spots }: HeroBody, bodyNormals: Float32Array, part: BoundPart): Bound {
  const count = part.sources.length / 3;
  const scales = findOffsetScales(spots, part);
  const bound: Bound = { spots: new Float32Array(count * 3), normals: new Float32Array(count * 3), bones: new Uint8Array(count * 4), shares: new Float32Array(count * 4) };
  for (let at = 0; at < count; at += 1) {
    const pull = new Map<number, number>();
    for (let by = 0; by < 3; by += 1) {
      const [source, share] = [part.sources[at * 3 + by], part.shares[at * 3 + by] / 255];
      for (let axis = 0; axis < 3; axis += 1) {
        bound.spots[at * 3 + axis] += spots[source * 3 + axis] * share;
        bound.normals[at * 3 + axis] += bodyNormals[source * 3 + axis] * share;
      }
      if (!part.boneIds) for (let slot = source * 4; slot < source * 4 + 4; slot += 1) pull.set(core.boneIds[slot], (pull.get(core.boneIds[slot]) ?? 0) + core.boneShares[slot] * share);
    }
    for (let axis = 0; axis < 3; axis += 1) bound.spots[at * 3 + axis] += part.offsets[at * 3 + axis] * scales[axis];
    if (part.boneIds && part.boneShares) {
      for (let slot = at * 4; slot < at * 4 + 4; slot += 1) [bound.bones[slot], bound.shares[slot]] = [part.boneIds[slot], part.boneShares[slot] / 255];
      continue;
    }
    const strongest = [...pull].sort((a, b) => b[1] - a[1]).slice(0, 4);
    const total = strongest.reduce((sum, [, share]) => sum + share, 0) || 1;
    strongest.forEach(([bone, share], slot) => { bound.bones[at * 4 + slot] = bone; bound.shares[at * 4 + slot] = share / total; });
  }
  return bound;
}
