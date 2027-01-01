import { BufferAttribute, BufferGeometry, MathUtils, Matrix4, Vector3 } from "three";
import type { ExtraBone } from "../motion/hero-rig";
import type { Cage } from "./cage";
import { readCardSpots, type CardPack, type HairRoom } from "./card-hair";
import { COSTUME_KINDS } from "./costume-material";
import { dropCovered, markCovered, readCover, type CoverFacts } from "./cover";
import type { LimbSeat } from "./limb-seat";
import { bindPart, findBoneIndex, findSmoothNormals } from "./compile-hero";
import type { BoundPart, HeroCore, MorphPack, OpenMorphs } from "./hero-library";
import type { HeroPack } from "./hero-pack";
import { layStrands, pressStrands, tuckStrands, type HairPress } from "./lay-hair";
import { applyMorphs, type HeroBody } from "./shape-body";
import { tuckSkin } from "./skin-under-cloth";
import { drapeBack, findStuds, hangBook, liftOverlays, spreadSkirt } from "./spread-skirt";
import { paintStrandSpots, type Strands } from "./strand-hair";

type LookFacts = { uvLow: [number, number]; uvSpan: [number, number] };
/// Для крила head — початок променя розкритим, tail — складеним, folded — поворот від розкритого до складеного.
export type SwayBone = ExtraBone & { tail: readonly number[]; folded?: readonly number[] };
/// space — у чиєму просторі скроєно річ: шоломи й роги сідають на голову, решта — на тіло; eyes — річ заступає людську голову своєю; tuck — висота подолу, під яким штани тоншають; waist — на яку частку жіноча будова звужує стан цієї речі й штанів під нею; closed — висота глухого коміра в просторі голови: нижче шкіри не малюємо.
export type WearPack = HeroPack<LookFacts & { slot: string; space?: "head"; eyes?: EyeSpot[]; press?: HairPress; tuck?: number; waist?: number; closed?: number; offsetStep: number; extras?: SwayBone[]; links?: number; cover?: CoverFacts }>;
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
export function listSways(packs: readonly WearPack[], cage: Cage, limbs?: LimbSeat): Sway[] {
  return packs.filter(({ extras }) => extras?.length).map((pack) => {
    const { slot, extras = [], links = 1 } = pack;
    const move = (spot: readonly number[]) => {
      if (slot === "wings") return [...placeWings(pack, Float32Array.from(spot), cage)];
      const pushed = cage.push(Float32Array.from(spot));
      return [...(slot === "limbs" && limbs ? limbs(pushed, spot) : pushed)];
    };
    return { slot, links, bones: extras.map((bone) => ({ ...bone, head: move(bone.head), tail: move(bone.tail) })) };
  });
}

/// author — місце голови на зразковому тілі: за ним власна шия нелюда лягає на тіло героя.
type WearCages = { body: Cage; head: Cage | null; chest?: Cage | null; author?: Pick<HeadPack, "size" | "move">; feminine?: number; isGirthy?: boolean; butt?: number; skin?: Float32Array; plainSkin?: Float32Array; limbs?: LimbSeat };

/// Увесь одяг — одна сітка з одним матеріалом: герой у шести шарах малюється за один виклик. yield — після кожної припасованої речі.
export function* buildWear(core: HeroCore, packs: readonly WearPack[], cages: WearCages, headPlace: Matrix4): Generator<void, BufferGeometry> {
  const counts = packs.map((pack) => pack.read("kinds").length);
  const count = counts.reduce((sum, value) => sum + value, 0);
  const whole = { spots: new Float32Array(count * 3), normals: new Int8Array(count * 3), uvs: new Float32Array(count * 2), kinds: new Uint8Array(count), shades: new Uint8Array(count * 2), bones: new Uint8Array(count * 4), shares: new Uint8Array(count * 4) };
  const index: number[] = [];
  const drape: number[] = [];
  const hem = packs.find(({ tuck }) => tuck)?.tuck;
  const waistCut = (packs.find(({ waist }) => waist)?.waist ?? 0) * (cages.feminine ?? 0);
  const isOnSteed = packs.some(({ slot }) => slot === "steed");
  const isUnderCloak = readCover(packs.filter(({ slot }) => slot === "cloak"));
  let [from, ahead] = [0, 0];
  for (const [at, pack] of packs.entries()) {
    whole.spots.set(yield* placeWear(pack, cages, headPlace, hem, waistCut, isOnSteed), from * 3);
    whole.normals.set(pack.read("normals"), from * 3);
    whole.uvs.set(readUvs(pack), from * 2);
    whole.kinds.set(pack.read("kinds"), from);
    whole.shades.set(pack.read("shades"), from * 2);
    whole.bones.set(shiftBones(pack.read("boneIds"), core.bones.length, ahead), from * 4);
    whole.shares.set(pack.read("boneShares"), from * 4);
    yield;
    const open = listOpenCloth(pack, isUnderCloak);
    const isDraped = pack.space !== "head" && pack.slot !== "wings";
    for (const corner of isOnSteed ? dropSkirt(pack, open) : open) {
      index.push(corner + from);
      if (isDraped) drape.push(corner + from);
    }
    from += counts[at];
    ahead += pack.extras?.length ?? 0;
    yield;
  }
  if (cages.isGirthy) spreadSkirts(whole.spots, packs, counts);
  if (cages.skin && cages.plainSkin && (cages.isGirthy || cages.butt)) drapeAll(whole.spots, packs, counts, [cages.skin, cages.plainSkin].map((spots) => spots.subarray(0, core.body * 3)));
  if (cages.butt) liftAllOverlays(whole.spots, packs, counts, cages.butt);
  if (cages.isGirthy || cages.butt) hangBooks(whole.spots, packs, counts);
  const geometry = putCloth(new BufferGeometry(), whole).setAttribute("position", new BufferAttribute(whole.spots, 3)).setIndex(new BufferAttribute(Uint32Array.from(index), 1));
  geometry.setAttribute("skinIndex", new BufferAttribute(whole.bones, 4));
  geometry.setAttribute("skinWeight", new BufferAttribute(whole.shares, 4, true));
  /// Трикутники, на які лягає волосся: без голови й крил.
  geometry.userData.drape = drape;
  const ownHead = packs.findIndex(({ eyes }) => eyes?.length);
  if (ownHead >= 0 && cages.author) yield* tuckOwnNeck(geometry, packs[ownHead], counts.slice(0, ownHead).reduce((sum, value) => sum + value, 0));
  return geometry;
}

/// Поли, нижчі за цю висоту на зразку, — спідниця, а не сорочка, заправлена в штани.
const SKIRT_HEM = 0.7;
function spreadSkirts(spots: Float32Array, packs: readonly WearPack[], counts: readonly number[]) {
  const under = packs.flatMap(({ slot }, at) => (slot === "legs" || slot === "feet" ? [cutPack(spots, counts, at)] : []));
  for (const [at, pack] of packs.entries()) if (pack.slot === "torso" && readRests(pack, null).some((value, axis) => axis % 3 === 1 && value < SKIRT_HEM)) spreadSkirt(cutPack(spots, counts, at), under);
}

const studsByPack = new WeakMap<WearPack, ReadonlySet<number>>();

function liftAllOverlays(spots: Float32Array, packs: readonly WearPack[], counts: readonly number[], butt: number) {
  for (const [at, pack] of packs.entries()) {
    if (pack.slot !== "torso") continue;
    const [rests, kinds] = [readRests(pack, null), pack.read("kinds")];
    const studs = studsByPack.get(pack) ?? findStuds(rests, kinds, pack.read("index"));
    studsByPack.set(pack, studs);
    liftOverlays(cutPack(spots, counts, at), rests, kinds, studs, butt);
  }
}

function hangBooks(spots: Float32Array, packs: readonly WearPack[], counts: readonly number[]) {
  for (const [at, pack] of packs.entries()) if (pack.slot === "torso") hangBook(cutPack(spots, counts, at), readRests(pack, null), pack.read("kinds"));
}

/// Плащ звисає з плечей, тому його не чіпаємо.
function drapeAll(spots: Float32Array, packs: readonly WearPack[], counts: readonly number[], [skin, plain]: readonly Float32Array[]) {
  for (const [at, pack] of packs.entries()) if (pack.slot === "torso" || pack.slot === "legs") drapeBack(cutPack(spots, counts, at), readRests(pack, null), skin, plain);
}

function cutPack(spots: Float32Array, counts: readonly number[], at: number): Float32Array {
  const from = counts.slice(0, at).reduce((sum, value) => sum + value, 0);
  return spots.subarray(from * 3, (from + counts[at]) * 3);
}

/// Широкий низ чужої шиї стирчить над коміром людського крою далі, ніж власна шкіра героя; у метрах.
const NECK_DEEPEST = 0.04;

/// Власна шия нелюда ховається під комір, як людська шкіра під одяг.
function* tuckOwnNeck(whole: BufferGeometry, pack: WearPack, from: number): Generator<void, void> {
  const [spots, index, rests] = [whole.getAttribute("position").array as Float32Array, whole.index!.array, pack.read("rests")];
  const [kinds, horn] = [whole.getAttribute("kind").array, COSTUME_KINDS.indexOf("horn")];
  const findShare = (corner: number) => findNeckShare(rests[(corner - from) * 3 + 1] * pack.offsetStep, rests[(corner - from) * 3 + 2] * pack.offsetStep);
  const isNeck = (corner: number) => kinds[corner] !== horn && corner >= from && corner < from + rests.length / 3 && findShare(corner) > 0;
  const twins = new Map<number, number>();
  const firsts = new Map<string, number>();
  const faces: number[] = [];
  for (let at = 0; at < index.length; at += 3) {
    const face = [index[at], index[at + 1], index[at + 2]];
    if (!face.every(isNeck)) continue;
    for (const corner of face) {
      const place = spots.subarray(corner * 3, corner * 3 + 3).join();
      if (!firsts.has(place)) firsts.set(place, corner);
      twins.set(corner, firsts.get(place)!);
      faces.push(firsts.get(place)!);
    }
  }
  const buried = yield* tuckSkin({ spots, normals: whole.getAttribute("normal").array, faces }, whole, NECK_DEEPEST);
  yield* buryIslands(faces, buried, (corner) => findShare(corner) < 0.5);
  for (const [corner, first] of twins) {
    spots.copyWithin(corner * 3, first * 3, first * 3 + 3);
    buried[corner] = buried[first];
  }
  whole.setIndex(new BufferAttribute(Uint32Array.from(dropCovered(index, Uint8Array.from(buried, (deep, corner) => Number(deep && twins.has(corner))))), 1));
}

/// Край шиї, що вийшов крізь одяг, відрізаний від видимої шкіри коміром: такі клапті ховаємо.
function* buryIslands(faces: readonly number[], buried: Uint8Array, isUpper: (corner: number) => boolean): Generator<void, void> {
  const joined = Uint8Array.from(buried, () => 0);
  for (const corner of faces) joined[corner] = Number(isUpper(corner));
  for (let moved = true; moved; ) {
    moved = false;
    yield;
    for (let at = 0; at < faces.length; at += 3) {
      const face = [faces[at], faces[at + 1], faces[at + 2]];
      const links = face.reduce((sum, corner) => sum + joined[corner], 0);
      if (links === 0 || links === 3 || face.every((corner) => buried[corner])) continue;
      for (const corner of face) joined[corner] = 1;
      moved = true;
    }
  }
  for (const corner of faces) if (!joined[corner]) buried[corner] = 1;
}

function listOpenCloth(pack: WearPack, isUnderCloak: ReturnType<typeof readCover>): ArrayLike<number> & Iterable<number> {
  const index = pack.read("index");
  if (!isUnderCloak || pack.slot === "cloak" || pack.space === "head") return index;
  return dropCovered(index, markCovered(pack.read("rests"), pack.offsetStep, isUnderCloak));
}

/// Крило сідає на спину цілим і росте разом із нею: далеке перо клітка тіла розтягувала б.
const WAIST = 0.42;
function placeWings({ extras = [] }: WearPack, spots: Float32Array, cage: Cage): Float32Array {
  const [, y, z] = extras[0].head;
  const [seat, waist] = [[0, y, z], [0, y - WAIST, z]].map((spot) => cage.push(Float32Array.from(spot)));
  const size = (seat[1] - waist[1]) / WAIST;
  return spots.map((value, at) => (value - [0, y, z][at % 3]) * size + seat[at % 3]);
}

/// Цикл замість Float32Array.from із функцією: той удесятеро повільніший, а клаптів тут сотні тисяч.
function scaleValues(values: ArrayLike<number>, step: number): Float32Array {
  const scaled = new Float32Array(values.length);
  for (let at = 0; at < scaled.length; at += 1) scaled[at] = values[at]! * step;
  return scaled;
}

/// Власні кістки кожної речі стають у загальному скелеті після кісток попередніх.
function shiftBones(bones: ArrayLike<number>, shared: number, ahead: number): Uint8Array {
  const shifted = new Uint8Array(bones.length);
  for (let at = 0; at < shifted.length; at += 1) shifted[at] = bones[at]! < shared ? bones[at]! : bones[at]! + ahead;
  return shifted;
}

export function readRests(pack: WearPack, head: Cage | null): Float32Array {
  const spots = scaleValues(pack.read("rests"), pack.offsetStep);
  if (pack.space === "head" && !pack.eyes) head?.push(spots);
  return spots;
}

function* placeWear(pack: WearPack, cages: WearCages, headPlace: Matrix4, hem?: number, waistCut = 0, isOnSteed = false): Generator<void, Float32Array> {
  const spots = readRests(pack, null);
  if (isOnSteed && isSkirted(pack)) liftSkirt(spots);
  if (hem && pack.slot === "legs") tuckLegs(spots, hem);
  if (waistCut && (pack.slot === "torso" || pack.slot === "legs")) cinchWaist(spots, waistCut);
  if (pack.slot === "wings") return placeWings(pack, spots, cages.body);
  const cage = pack.space !== "head" ? cages.body : pack.eyes ? null : cages.head;
  const rests = spots.slice();
  if (cage) yield* cage.pushSteps(spots);
  if (cages.chest && cage === cages.body) yield* followChest(spots, rests, cages.chest, cages.feminine ?? 0);
  if (pack.slot === "limbs") cages.limbs?.(spots, rests);
  if (pack.space !== "head") return spots;
  const author = pack.eyes && cages.author;
  const worn = author && spots.map((value, at) => value * author.size + author.move[at % 3]);
  if (worn) yield* cages.body.pushSteps(worn);
  const [spot, low] = [new Vector3(), new Vector3()];
  for (let at = 0; at < spots.length; at += 3) {
    const share = worn ? findNeckShare(spots[at + 1], spots[at + 2]) : 0;
    spot.fromArray(spots, at).applyMatrix4(headPlace);
    if (worn && share) spot.lerp(low.fromArray(worn, at), share);
    spot.toArray(spots, at);
  }
  return spots;
}

/// Клітка одягу широка: згладжує груди в бочку. Спереду на грудях тканина йде за жіночим тілом щільнішою кліткою.
function* followChest(spots: Float32Array, rests: Float32Array, chest: Cage, feminine: number): Generator<void, void> {
  const near: number[] = [];
  const shares: number[] = [];
  for (let at = 0; at < rests.length / 3; at++) {
    const share = CHEST_FOLLOW * feminine * findChestShare(rests[at * 3]!, rests[at * 3 + 1]!, rests[at * 3 + 2]!);
    if (share > 0) near.push(at), shares.push(share);
  }
  const close = new Float32Array(near.flatMap((at) => [rests[at * 3]!, rests[at * 3 + 1]!, rests[at * 3 + 2]!]));
  yield* chest.pushSteps(close);
  near.forEach((at, index) => {
    for (let axis = 0; axis < 3; axis++) spots[at * 3 + axis] += (close[index * 3 + axis]! - spots[at * 3 + axis]!) * shares[index]!;
  });
}

export const findChestShare = (x: number, y: number, z: number) =>
  MathUtils.smoothstep(y, 1.13, 1.19) * (1 - MathUtils.smoothstep(y, 1.39, 1.45)) * (1 - MathUtils.smoothstep(Math.abs(x), 0.17, 0.21)) * MathUtils.smoothstep(z, -0.02, 0.04);

const CHEST_FOLLOW = 0.85;

/// Низ шиї йде за тілом, під комір; морда попереду — за головою.
const findNeckShare = (y: number, z: number) => (1 - MathUtils.smoothstep(y, 0.62, 0.68)) * (1 - MathUtils.smoothstep(z, 0.07, 0.1));

/// Смуга стану на зразковому тілі, у метрах; arm — де згасає, щоб не зачепити рукавів.
const WAIST_BAND = { low: 0.98, from: 1.1, to: 1.18, high: 1.34, arm: [0.2, 0.25], z: 0.035 } as const;
export function cinchWaist(spots: Float32Array, cut: number) {
  for (let at = 0; at < spots.length; at += 3) {
    const y = spots[at + 1];
    const share = MathUtils.smoothstep(y, WAIST_BAND.low, WAIST_BAND.from) * (1 - MathUtils.smoothstep(y, WAIST_BAND.to, WAIST_BAND.high)) * (1 - MathUtils.smoothstep(Math.abs(spots[at]), ...WAIST_BAND.arm));
    spots[at] *= 1 - cut * share;
    spots[at + 2] += (WAIST_BAND.z - spots[at + 2]) * cut * share;
  }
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

/// Поділ кентавра кінчається рівним краєм там, де починається шерсть; рукави й кисті звисають збоку й лишаються.
const STEED_LINE = { y: 0.93, sleeves: 0.36, hands: 0.7 } as const;
const isSkirted = ({ slot, space }: WearPack) => slot !== "steed" && slot !== "arms" && slot !== "limbs" && space !== "head";
const isBelowSteed = (x: number, y: number) => y < STEED_LINE.y && (Math.abs(x) < STEED_LINE.sleeves || y < STEED_LINE.hands);
export function liftSkirt(spots: Float32Array) {
  for (let at = 0; at < spots.length; at += 3) if (isBelowSteed(spots[at], spots[at + 1])) spots[at + 1] = STEED_LINE.y;
}
function dropSkirt(pack: WearPack, open: ArrayLike<number>): number[] {
  const corners = Array.from(open);
  if (!isSkirted(pack)) return corners;
  const rests = readRests(pack, null);
  const isLow = (corner: number) => isBelowSteed(rests[corner * 3], rests[corner * 3 + 1]);
  return corners.filter((_, at) => ![0, 1, 2].every((step) => isLow(corners[at - (at % 3) + step])));
}

export function buildProp(pack: PropPack): BufferGeometry {
  const geometry = putCloth(new BufferGeometry(), { normals: pack.read("normals") as Int8Array, uvs: readUvs(pack), kinds: pack.read("kinds") as Uint8Array, shades: pack.read("shades") as Uint8Array });
  geometry.setAttribute("position", new BufferAttribute(Float32Array.from(pack.read("spots"), (value) => value * pack.spotStep), 3));
  return geometry.setIndex(new BufferAttribute(Uint32Array.from(pack.read("index")), 1));
}

function readUvs({ uvLow, uvSpan, read }: WearPack | PropPack): Float32Array {
  const packed = read("uvs");
  const uvs = new Float32Array(packed.length);
  for (let at = 0; at < uvs.length; at += 1) uvs[at] = uvLow[at % 2]! + (packed[at]! / 32767) * uvSpan[at % 2]!;
  return uvs;
}

/// Нормалі взяті з докладної моделі, тож спрощена сітка затінюється так само.
function putCloth(geometry: BufferGeometry, { normals, uvs, kinds, shades }: { normals: Int8Array; uvs: Float32Array; kinds: Uint8Array; shades: Uint8Array }): BufferGeometry {
  geometry.setAttribute("normal", new BufferAttribute(normals, 3, true));
  geometry.setAttribute("uv", new BufferAttribute(uvs, 2));
  geometry.setAttribute("kind", new BufferAttribute(kinds, 1));
  return geometry.setAttribute("shade", new BufferAttribute(shades, 2, true));
}

/// Переносить точку з простору голови в простір цього тіла: голова сідає на свій суглоб і росте разом із кісткою.
export function placeHead(core: HeroCore, body: HeroBody, { size, joint, long, move }: HeadPack, nod = 0): Matrix4 {
  const { head, tail } = body.joints[findBoneIndex(core, "head")];
  const grown = new Vector3(...head).distanceTo(new Vector3(...tail)) / long;
  const turn = new Matrix4().makeRotationX(nod);
  const offset = new Vector3(...move).sub(new Vector3(...joint)).multiplyScalar(grown).applyMatrix4(turn).add(new Vector3(...head));
  return turn.scale(new Vector3().setScalar(size * grown)).setPosition(offset);
}

/// Обличчя цього героя у власному просторі голови: риси — суміш виліплених форм.
export function shapeHead(pack: HeadPack, packs: readonly HeadMorphs[], shares: Readonly<Record<string, number>>): HeadShape {
  const plain = scaleValues(pack.read("rests"), pack.restStep);
  const normals = pack.read("normals") as Int8Array;
  const list = Object.entries(shares).filter(([, share]) => share).map(([name, share]) => ({ name, share }));
  if (!list.length) return { rests: plain, plain, normals, eyes: pack.eyes };
  const rests = plain.slice();
  for (const morphs of packs) applyMorphs(rests, morphs, list);
  const eyes = pack.eyes.map(({ center, radius }, eye) => {
    const move = [0, 1, 2, 3].map((axis) => list.reduce((sum, { name, share }) => sum + packs.reduce((found, morphs) => found + (morphs.eyes[name]?.[eye][axis] ?? 0), 0) * share, 0));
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
const CHEST_TOP = 0.605;
/// Чужа шия вужча за людську: трапецію обабіч неї лишаємо, інакше на голих плечах діра.
const NECK_SIDE = 0.055;
const SHOULDER_TOP = 0.645;
const showsBust = (packs: readonly WearPack[]) => {
  const [collar, isFaceless] = [Math.max(0, ...packs.map(({ closed }) => closed ?? 0)), packs.some(({ eyes }) => eyes)];
  return (side: number, height: number) => height >= collar && (!isFaceless || height < CHEST_TOP || (Math.abs(side) > NECK_SIDE && height < SHOULDER_TOP));
};

/// Обличчя — ціле й не розтягується; шия та груди плавно переходять у тіло.
export function* buildBust(core: HeroCore, body: HeroBody, bodyNormals: Float32Array, pack: HeadPack, { rests, normals }: HeadShape, place: Matrix4, packs: readonly WearPack[], cloth?: BufferGeometry): Generator<void, BufferGeometry> {
  const [isShown, isCovered] = [showsBust(packs), readCover(packs)];
  const bound = bindPart(core, body, bodyNormals, readBound(pack));
  const [neck, corners] = [pack.read("neck"), pack.read("corners")];
  const spot = new Vector3();
  for (let at = 0; at < neck.length; at += 1) {
    const share = neck[at] / 255;
    spot.fromArray(rests, at * 3).applyMatrix4(place);
    for (let axis = 0; axis < 3; axis += 1) bound.spots[at * 3 + axis] = spot.getComponent(axis) * (1 - share) + bound.spots[at * 3 + axis] * share;
  }
  yield;
  const hidden = isCovered && markCovered(pack.read("rests"), pack.restStep, isCovered, pack.size, pack.move);
  const whole = pack.read("index");
  const index = Uint32Array.from(hidden ? dropCovered(whole, Uint8Array.from(corners, (corner) => hidden[corner])) : whole);
  let shown = index.filter((_, at) => {
    const spot = corners[index[at - (at % 3)]] * 3;
    return isShown(rests[spot], rests[spot + 1]);
  });
  if (cloth) {
    yield;
    const faces = shown.map((corner) => corners[corner]);
    const buried = yield* tuckSkin({ spots: bound.spots, normals, faces }, cloth);
    shown = Uint32Array.from(dropCovered(shown, Uint8Array.from(corners, (corner) => buried[corner])));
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
  return geometry.setIndex(new BufferAttribute(shown, 1));
}

/// Край крою на грудях трохи вдавлює тіло: шкіра над ним ледь здіймається, а під краєм лягає тінь.
function* pressAlongEdge(spots: Float32Array, rests: ArrayLike<number>, normals: ArrayLike<number>, faces: ArrayLike<number>, covered: Uint8Array): Generator<void, Uint8Array> {
  const contact = new Uint8Array(covered.length);
  const shown = [...new Set(Array.from(faces))];
  const under = shown.filter((spot) => covered[spot]);
  for (const [order, spot] of shown.entries()) {
    if (order % 256 === 0) yield;
    const at = spot * 3;
    const share = findChestShare(rests[at]!, rests[at + 1]!, rests[at + 2]!);
    if (!share) continue;
    /// Під тканиною тінь повна: інакше трикутник на самому краї висвітлює її до нуля.
    if (covered[spot]) { contact[spot] = Math.round(255 * share); continue; }
    let nearest = Infinity;
    for (const other of under) nearest = Math.min(nearest, (spots[other * 3]! - spots[at]!) ** 2 + (spots[other * 3 + 1]! - spots[at + 1]!) ** 2 + (spots[other * 3 + 2]! - spots[at + 2]!) ** 2);
    const touch = share * (1 - MathUtils.smoothstep(Math.sqrt(nearest), ...EDGE_REACH));
    const swell = (EDGE_SWELL * touch) / Math.hypot(normals[at]!, normals[at + 1]!, normals[at + 2]!);
    for (let axis = 0; axis < 3; axis++) spots[at + axis]! += normals[at + axis]! * swell;
    contact[spot] = Math.round(255 * touch);
  }
  return contact;
}

/// У метрах: де тінь біля краю повна й де вже зникає.
const EDGE_REACH = [0.012, 0.032] as const;
const EDGE_SWELL = 0.0032;

const listFaces = (core: HeroCore) => Array.from({ length: core.index.length / 3 }, (_, at) => [core.index[at * 3], core.index[at * 3 + 1], core.index[at * 3 + 2]]);

function markSpots(core: HeroCore, hides: readonly ArrayLike<number>[], hidden = new Uint8Array(core.spots.length / 3)): Uint8Array {
  for (const ids of hides) for (let at = 0; at < ids.length; at += 1) hidden[ids[at]] = 1;
  return hidden;
}

// Погруддя голови накриває трохи менше, ніж ховає: крайнє кільце шкіри лишаємо, інакше на плечах дірки.
function trimRim(core: HeroCore, faces: number[][], hidden: Uint8Array) {
  const inner = hidden.slice();
  for (const face of faces) if (face.some((corner) => !hidden[core.corners[corner]])) for (const corner of face) inner[core.corners[corner]] = 0;
  return inner;
}

/// У метрах зразка: нижче ззаду погруддя вже не дістає.
const BUST_BACK = 1.5;

/// Лишає тільки ту шкіру, якої не закрили одяг і голова.
export function keepBareSkin(core: HeroCore, rests: ArrayLike<number>, head: ArrayLike<number>, wear: readonly ArrayLike<number>[]): Uint32Array {
  const faces = listFaces(core);
  const bust = trimRim(core, faces, markSpots(core, [head]));
  /// Ззаду під шиєю погруддя коротше за те, що ховає: без цієї шкіри на голій спині дві дірки.
  for (let spot = 0; spot * 3 < rests.length; spot += 1) if (rests[spot * 3 + 1]! < BUST_BACK && rests[spot * 3 + 2]! < 0) bust[spot] = 0;
  const hidden = markSpots(core, wear, bust);
  return Uint32Array.from(faces.filter((face) => !face.every((corner) => hidden[core.corners[corner]])).flat());
}

/// Виріз пошитий на чоловічому тілі: на жіночому частина відкритої шкіри зʼїжджає під тканину й стирчить крізь неї.
export function* tuckChest(core: HeroCore, rests: ArrayLike<number>, spots: Float32Array, normals: Float32Array, index: Uint32Array, cloth: BufferGeometry): Generator<void, { index: Uint32Array; contact: Uint8Array }> {
  const chest = listSpotFaces(core, rests, index, (x, y, z) => findChestShare(x, y, z) > 0);
  const covered = new Uint8Array(spots.length / 3);
  const buried = yield* tuckSkin({ spots, normals, faces: chest }, cloth, CHEST_DEEPEST, covered);
  const contact = yield* pressAlongEdge(spots, rests, normals, chest, covered);
  return { index: dropBuried(core, index, chest, buried), contact };
}

/// Пояс, стегна й рукави пошиті на стрункому тілі: на повному шкіра біля країв лізе крізь тканину.
export function* tuckTrunk(core: HeroCore, rests: ArrayLike<number>, spots: Float32Array, normals: Float32Array, index: Uint32Array, cloth: BufferGeometry): Generator<void, Uint32Array> {
  const trunk = listSpotFaces(core, rests, index, (x, y) => Math.abs(x) < WRIST_X && y > 0.75 && y < 1.5);
  const buried = yield* tuckSkin({ spots, normals, faces: trunk }, cloth, CHEST_DEEPEST);
  return dropBuried(core, index, trunk, buried);
}

/// Грані видимої шкіри, чия перша вершина на зразковому тілі лежить у заданій ділянці, номерами точок тіла.
function listSpotFaces(core: HeroCore, rests: ArrayLike<number>, index: Uint32Array, isInside: (x: number, y: number, z: number) => boolean): number[] {
  const faces: number[] = [];
  for (let at = 0; at < index.length; at += 3) {
    const spot = core.corners[index[at]] * 3;
    if (isInside(rests[spot]!, rests[spot + 1]!, rests[spot + 2]!)) faces.push(core.corners[index[at]], core.corners[index[at + 1]], core.corners[index[at + 2]]);
  }
  return faces;
}

function dropBuried(core: HeroCore, index: Uint32Array, faces: readonly number[], buried: Uint8Array): Uint32Array {
  const tucked = new Set(faces);
  return Uint32Array.from(dropCovered(index, Uint8Array.from(core.corners, (spot) => Number(tucked.has(spot) && buried[spot]))));
}

/// Руки зразка ховаються під рукав аж до запʼястя; у метрах.
const WRIST_X = 0.5;

/// Наскільки груди можуть виступати крізь крій, у метрах.
const CHEST_DEEPEST = 0.03;

/// Точки волосин у метрах, по чотири числа на точку. share — яку частку повної зачіски відкрити: решти на цій відстані не видно.
export function readStrandSpots(pack: StrandPack | CardPack, share: number): Float32Array {
  if ("map" in pack) return readCardSpots(pack);
  const { points, spotStep } = pack;
  const count = Math.min(pack.count, Math.ceil(pack.whole * share));
  const [roots, steps] = [pack.read("roots"), pack.read("steps")];
  const spots = new Float32Array(count * points * 4);
  for (let strand = 0; strand < count; strand += 1) for (let axis = 0; axis < 3; axis += 1) {
    let value = roots[strand * 3 + axis];
    for (let point = 0; point < points; point += 1) {
      if (point) value += steps[(strand * (points - 1) + point - 1) * 3 + axis];
      spots[(strand * points + point) * 4 + axis] = value * spotStep;
    }
  }
  return spots;
}

/// cage зсуває пасма разом зі зміненими рисами голови, press вкладає їх під головний убір, reach — поверх одягу.
export function* openStrands(pack: StrandPack, share: number, cage: Cage | null, { press, reach, lid, seat }: HairRoom & { seat?: (spots: Float32Array, seeds: Uint8Array, points: number) => number }): Generator<void, Strands> {
  const { points, whole } = pack;
  const [open, seeds] = [pack.read("open"), pack.read("seeds")];
  const spots = readStrandSpots(pack, share);
  const count = spots.length / points / 4;
  yield;
  if (cage) yield* cage.pushSteps(spots, 4);
  if (press) pressStrands(spots, press);
  if (reach) layStrands(spots, reach);
  if (lid) tuckStrands(spots, lid, reach);
  yield;
  for (let at = 0; at < count * points; at += 1) spots[at * 4 + 3] = open[at] / 255;
  if (!seat) return { spots: paintStrandSpots(spots), seeds: seeds as Uint8Array, count, points, whole };
  const ownSeeds = Uint8Array.from(seeds), kept = seat(spots, ownSeeds, points);
  return { spots: paintStrandSpots(spots.subarray(0, kept * points * 4)), seeds: ownSeeds, count: kept, points, whole: (whole * kept) / count };
}
