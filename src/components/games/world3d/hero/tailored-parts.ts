import { BufferAttribute, BufferGeometry, Matrix4, Vector3 } from "three";
import type { ExtraBone } from "../motion/hero-rig";
import type { Cage } from "./cage";
import { bindPart, findBoneIndex, findSmoothNormals } from "./compile-hero";
import type { BoundPart, HeroCore, MorphPack, OpenMorphs } from "./hero-library";
import type { HeroPack } from "./hero-pack";
import { layStrands, pressStrands, type ClothReach, type HairPress } from "./lay-hair";
import { applyMorphs, type HeroBody } from "./shape-body";
import { paintStrandSpots, type Strands } from "./strand-hair";

type LookFacts = { uvLow: [number, number]; uvSpan: [number, number] };
export type SwayBone = ExtraBone & { tail: readonly number[] };
/// space — у чиєму просторі скроєно річ: шоломи й роги сідають на голову, решта — на тіло; eyes — річ заступає людську голову своєю; tuck — висота подолу, під яким штани тоншають; closed — висота глухого коміра в просторі голови: нижче шкіри не малюємо.
export type WearPack = HeroPack<LookFacts & { slot: string; space?: "head"; eyes?: EyeSpot[]; press?: HairPress; tuck?: number; closed?: number; offsetStep: number; extras?: SwayBone[]; links?: number }>;
export type PropPack = HeroPack<LookFacts & { spotStep: number }>;
export type EyeSpot = { center: number[]; radius: number };
export type HeadPack = HeroPack<BoundPart & { restStep: number; size: number; joint: number[]; long: number; move: number[]; eyes: EyeSpot[] }>;
type EyeMoves = Record<string, [x: number, y: number, z: number, radius: number][]>;
export type HeadMorphPack = MorphPack & { eyes: EyeMoves };
export type HeadMorphs = OpenMorphs & { eyes: EyeMoves };
export type StrandPack = HeroPack<{ spotStep: number; count: number; points: number; whole: number }>;
export type Sway = { slot: string; bones: SwayBone[]; links: number };
export type HeadShape = { rests: Float32Array; plain: Float32Array; normals: Int8Array; eyes: EyeSpot[] };

const readBound = (pack: HeadPack): BoundPart => ({ scales: pack.scales, offsetStep: pack.offsetStep, sources: pack.read("sources"), shares: pack.read("shares"), offsets: pack.read("offsets"), boneIds: pack.read("boneIds"), boneShares: pack.read("boneShares") });

/// Ланцюжки кісток, які ця збірка додає до скелета; номери йдуть у порядку речей.
export function listSways(packs: readonly WearPack[], cage: Cage): Sway[] {
  const move = (spot: readonly number[]) => [...cage.push(Float32Array.from(spot))];
  return packs.filter(({ extras }) => extras?.length).map(({ slot, extras = [], links = 1 }) => ({ slot, links, bones: extras.map((bone) => ({ ...bone, head: move(bone.head), tail: move(bone.tail) })) }));
}

/// Увесь одяг — одна сітка з одним матеріалом: герой у шести шарах малюється за один виклик. yield — після кожної припасованої речі.
export function* buildWear(core: HeroCore, packs: readonly WearPack[], cages: { body: Cage; head: Cage | null }, headPlace: Matrix4): Generator<void, BufferGeometry> {
  const counts = packs.map((pack) => pack.read("kinds").length);
  const count = counts.reduce((sum, value) => sum + value, 0);
  const whole = { spots: new Float32Array(count * 3), normals: new Int8Array(count * 3), uvs: new Float32Array(count * 2), kinds: new Uint8Array(count), shades: new Uint8Array(count * 2), bones: new Uint8Array(count * 4), shares: new Uint8Array(count * 4) };
  const index: number[] = [];
  const hem = packs.find(({ tuck }) => tuck)?.tuck;
  let [from, ahead] = [0, 0];
  for (const [at, pack] of packs.entries()) {
    whole.spots.set(placeWear(pack, cages, headPlace, hem), from * 3);
    whole.normals.set(pack.read("normals"), from * 3);
    whole.uvs.set(readUvs(pack), from * 2);
    whole.kinds.set(pack.read("kinds"), from);
    whole.shades.set(pack.read("shades"), from * 2);
    whole.bones.set(Uint8Array.from(pack.read("boneIds"), (bone) => (bone < core.bones.length ? bone : bone + ahead)), from * 4);
    whole.shares.set(pack.read("boneShares"), from * 4);
    for (const corner of Array.from(pack.read("index"))) index.push(corner + from);
    from += counts[at];
    ahead += pack.extras?.length ?? 0;
    yield;
  }
  const geometry = putCloth(new BufferGeometry(), whole).setAttribute("position", new BufferAttribute(whole.spots, 3)).setIndex(new BufferAttribute(Uint32Array.from(index), 1));
  geometry.setAttribute("skinIndex", new BufferAttribute(whole.bones, 4));
  return geometry.setAttribute("skinWeight", new BufferAttribute(whole.shares, 4, true));
}

function placeWear(pack: WearPack, cages: { body: Cage; head: Cage | null }, headPlace: Matrix4, hem?: number): Float32Array {
  const spots = Float32Array.from(pack.read("rests"), (value) => value * pack.offsetStep);
  if (hem && pack.slot === "legs") tuckLegs(spots, hem);
  if (pack.space !== "head") return cages.body.push(spots);
  if (!pack.eyes) cages.head?.push(spots);
  const spot = new Vector3();
  for (let at = 0; at < spots.length; at += 3) spot.fromArray(spots, at).applyMatrix4(headPlace).toArray(spots, at);
  return spots;
}

/// Під спідницею штани стають тоншими: у широкому кроці вони не протикають тканину.
const [THIGH, CALF] = [{ x: 0.11, y: 0.984, z: -0.003 }, { x: 0.148, y: 0.521, z: 0.031 }];
export function tuckLegs(spots: Float32Array, hem: number) {
  for (let at = 0; at < spots.length; at += 3) {
    const share = Math.min(1, Math.max(0, (spots[at + 1] - hem) / 0.08)) * 0.35;
    if (!share) continue;
    const along = Math.min(1, (THIGH.y - spots[at + 1]) / (THIGH.y - CALF.y));
    const side = spots[at] < 0 ? -1 : 1;
    spots[at] += (side * (THIGH.x + (CALF.x - THIGH.x) * along) - spots[at]) * share;
    spots[at + 2] += (THIGH.z + (CALF.z - THIGH.z) * along - spots[at + 2]) * share;
  }
}

export function buildProp(pack: PropPack): BufferGeometry {
  const geometry = putCloth(new BufferGeometry(), { normals: pack.read("normals") as Int8Array, uvs: readUvs(pack), kinds: pack.read("kinds") as Uint8Array, shades: pack.read("shades") as Uint8Array });
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(pack.read("spots"), (value) => value * pack.spotStep), 3));
  return geometry.setIndex(new BufferAttribute(Uint32Array.from(pack.read("index")), 1));
}

const readUvs = ({ uvLow, uvSpan, read }: WearPack | PropPack) => Float32Array.from(read("uvs"), (value, at) => uvLow[at % 2] + (value / 32767) * uvSpan[at % 2]);

/// Нормалі взяті з докладної моделі, тож спрощена сітка затінюється так само.
function putCloth(geometry: BufferGeometry, { normals, uvs, kinds, shades }: { normals: Int8Array; uvs: Float32Array; kinds: Uint8Array; shades: Uint8Array }): BufferGeometry {
  geometry.setAttribute("normal", new BufferAttribute(normals, 3, true));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("kind", new BufferAttribute(kinds, 1));
  return geometry.setAttribute("shade", new BufferAttribute(shades, 2, true));
}

/// Переносить точку з простору голови в простір цього тіла: голова сідає на свій суглоб і росте разом із кісткою.
export function placeHead(core: HeroCore, body: HeroBody, { size, joint, long, move }: HeadPack): Matrix4 {
  const { head, tail } = body.joints[findBoneIndex(core, "head")];
  const grown = new Vector3(...head).distanceTo(new Vector3(...tail)) / long;
  const [x, y, z] = [0, 1, 2].map((axis) => (move[axis] - joint[axis]) * grown + head[axis]);
  return new Matrix4().makeScale(size * grown, size * grown, size * grown).setPosition(x, y, z);
}

/// Обличчя цього героя у власному просторі голови: риси — суміш виліплених форм.
export function shapeHead(pack: HeadPack, morphs: HeadMorphs, shares: Readonly<Record<string, number>>): HeadShape {
  const plain = Float32Array.from(pack.read("rests"), (value) => value * pack.restStep);
  const normals = pack.read("normals") as Int8Array;
  const list = Object.entries(shares).filter(([, share]) => share).map(([name, share]) => ({ name, share }));
  if (!list.length) return { rests: plain, plain, normals, eyes: pack.eyes };
  const rests = plain.slice();
  applyMorphs(rests, morphs, list);
  const eyes = pack.eyes.map(({ center, radius }, eye) => {
    const move = [0, 1, 2, 3].map((axis) => list.reduce((sum, { name, share }) => sum + (morphs.eyes[name]?.[eye][axis] ?? 0) * share, 0));
    return { center: center.map((value, axis) => value + move[axis]), radius: radius + move[3] };
  });
  return { rests, plain, normals: turnNormals(pack, plain, rests, normals), eyes };
}

/// Докладні нормалі повертаються на стільки, на скільки повернулася сама форма.
function turnNormals(pack: HeadPack, plain: Float32Array, rests: Float32Array, normals: Int8Array): Int8Array {
  const [corners, index] = [pack.read("corners"), pack.read("index")];
  const [before, after] = [plain, rests].map((spots) => findSmoothNormals(spots, corners, index));
  const turned = new Int8Array(normals.length);
  for (let at = 0; at < turned.length; at += 3) {
    const way = [0, 1, 2].map((axis) => normals[at + axis] / 127 + after[at + axis] - before[at + axis]);
    const length = Math.hypot(...way) || 1;
    for (let axis = 0; axis < 3; axis += 1) turned[at + axis] = Math.round((way[axis] / length) * 127);
  }
  return turned;
}

/// Нижче цієї висоти під чужою головою лишаються людські груди: їх видно в розрізі коміра.
const CHEST_TOP = 0.585;
export const showsBust = (packs: readonly WearPack[]) => {
  const [collar, isFaceless] = [Math.max(0, ...packs.map(({ closed }) => closed ?? 0)), packs.some(({ eyes }) => eyes)];
  return (height: number) => height >= collar && (!isFaceless || height < CHEST_TOP);
};

/// Обличчя — ціле й не розтягується; шия та груди плавно переходять у тіло.
export function buildBust(core: HeroCore, body: HeroBody, bodyNormals: Float32Array, pack: HeadPack, { rests, normals }: HeadShape, place: Matrix4, isShown: (height: number) => boolean): BufferGeometry {
  const bound = bindPart(core, body, bodyNormals, readBound(pack));
  const [neck, corners] = [pack.read("neck"), pack.read("corners")];
  const spot = new Vector3();
  for (let at = 0; at < neck.length; at += 1) {
    const share = neck[at] / 255;
    spot.fromArray(rests, at * 3).applyMatrix4(place);
    for (let axis = 0; axis < 3; axis += 1) bound.spots[at * 3 + axis] = spot.getComponent(axis) * (1 - share) + bound.spots[at * 3 + axis] * share;
  }
  const spread = <T extends Float32Array | Uint8Array | Uint16Array | Int8Array>(values: ArrayLike<number>, into: T, width: number): T => {
    for (let at = 0; at < corners.length; at += 1) for (let by = 0; by < width; by += 1) into[at * width + by] = values[corners[at] * width + by];
    return into;
  };
  const count = corners.length;
  const geometry = new BufferGeometry();
  geometry.setAttribute("position", new BufferAttribute(spread(bound.spots, new Float32Array(count * 3), 3), 3));
  geometry.setAttribute("normal", new BufferAttribute(spread(normals, new Int8Array(count * 3), 3), 3, true));
  geometry.setAttribute("uv", new BufferAttribute(pack.read("uvs") as Uint16Array, 2, true));
  geometry.setAttribute("scalp", new BufferAttribute(pack.read("scalp") as Uint8Array, 1, true));
  geometry.setAttribute("skinIndex", new BufferAttribute(spread(bound.bones, new Uint8Array(count * 4), 4), 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(spread(bound.shares.map((share) => Math.round(share * 65535)), new Uint16Array(count * 4), 4), 4, true));
  const index = Uint32Array.from(pack.read("index"));
  return geometry.setIndex(new BufferAttribute(index.filter((_, at) => isShown(rests[corners[index[at - (at % 3)]] * 3 + 1])), 1));
}

/// Лишає тільки ту шкіру, якої не закрили одяг і голова.
export function keepBareSkin(core: HeroCore, hides: readonly ArrayLike<number>[]): Uint32Array {
  const hidden = new Uint8Array(core.spots.length / 3);
  for (const ids of hides) for (let at = 0; at < ids.length; at += 1) hidden[ids[at]] = 1;
  const kept: number[] = [];
  for (let at = 0; at < core.index.length; at += 3) {
    const face = [core.index[at], core.index[at + 1], core.index[at + 2]];
    if (!face.every((corner) => hidden[core.corners[corner]])) kept.push(...face);
  }
  return Uint32Array.from(kept);
}

/// cage зсуває пасма разом зі зміненими рисами голови, press вкладає їх під головний убір, reach — поверх одягу.
/// share — яку частку повної зачіски відкрити: решти волосин на цій відстані не видно.
export function openStrands(pack: StrandPack, share: number, cage: Cage | null, { press, reach }: { press?: HairPress; reach?: ClothReach }): Strands {
  const { points, whole, spotStep } = pack;
  const count = Math.min(pack.count, Math.ceil(whole * share));
  const [roots, steps, open, seeds] = ["roots", "steps", "open", "seeds"].map((part) => pack.read(part));
  const spots = new Float32Array(count * points * 4);
  for (let strand = 0; strand < count; strand += 1) for (let axis = 0; axis < 3; axis += 1) {
    let value = roots[strand * 3 + axis];
    for (let point = 0; point < points; point += 1) {
      if (point) value += steps[(strand * (points - 1) + point - 1) * 3 + axis];
      spots[(strand * points + point) * 4 + axis] = value * spotStep;
    }
  }
  cage?.push(spots, 4);
  if (press) pressStrands(spots, press);
  if (reach) layStrands(spots, reach);
  for (let at = 0; at < count * points; at += 1) spots[at * 4 + 3] = open[at] / 255;
  return { spots: paintStrandSpots(spots), seeds: seeds as Uint8Array, count, points, whole };
}
