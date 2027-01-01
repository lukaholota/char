import { BufferAttribute, BufferGeometry, Line3, MathUtils, SphereGeometry, Vector3 } from "three";
import type { BodyStep } from "@/rules/world3d/spells/effect-steps";
import { loadCreatureMold, type CreatureFacts } from "../creatures/creature-pack";
import { loadHeroCore, type HeroCore } from "../hero/hero-library";
import { growBird, growHorse, growSkeleton, growSword, growTentacles, growWings, sumNormals, type Corner, type GrownBody } from "./grown-bodies";
import { growDead } from "./dead-bodies";
import { growEnvoy } from "./envoy-body";
import { growHomunculus } from "./homunculus-body";
import { growDryad, growFlame, growGolem, growShade } from "./risen-bodies";
import { growVision } from "./vision-body";
import { growWorm } from "./worm-body";

/// Тіло, порізане на шматки: aPiece — осередок шматка в позі спокою та його випадкове число.
export type BodyMold = { facts: CreatureFacts; shape: BufferGeometry };
type Quality = "high" | "light";

const PIECES_ALONG = 8;
/// Довге й низьке, як змія, міряють за довжиною: інакше метровий зріст дає сімнадцять метрів тіла.
const LONGEST = 4;
/// Барви матерій із creature-material, які не читаються з dye: ріг, зуб, ясна й око. 3 у dye.w впізнає око істоти.
const MATTER_DYES: Readonly<Record<number, readonly number[]>> = { 2: [1, 0, 0, 0.4], 3: [1, 0, 0, 0.7], 4: [0, 1, 0, 0.2], 5: [0, 0, 0, 3] };
const MEMBRANE = 6;
const FINGERS = ["index", "middle", "ring", "pinky"] as const;
/// Скільки передпліччя лишається під долонею, у довжинах кисті.
const FOREARM_SHARE = 0.55;

/// Кожну постать качають і ріжуть один раз на сцену.
export class BodyShapes {
  /// Скільки постатей зараз на сцені.
  shown = 0;
  private readonly known = new Map<BodyStep["form"], Promise<BodyMold>>();
  private readonly cancel = new AbortController();

  constructor(private readonly quality: Quality) {}

  load(form: BodyStep["form"]): Promise<BodyMold> {
    const known = this.known.get(form) ?? buildMold(form, this.quality, this.cancel.signal);
    this.known.set(form, known);
    /// Невдале завантаження не лишається назавжди: наступні чари спробують ще раз.
    known.catch(() => this.known.delete(form));
    return known;
  }

  dispose() {
    this.cancel.abort();
    this.known.forEach((mold) => mold.then(({ shape }) => shape.dispose(), () => undefined));
  }
}

const GROWN: Partial<Record<BodyStep["form"], () => GrownBody>> = { tentacles: growTentacles, horse: growHorse, sword: growSword, skeleton: growSkeleton, golem: growGolem, flame: growFlame, shade: growShade, dryad: growDryad, fey: () => growDryad(true), worm: growWorm, ghoul: () => growDead(true), corpse: () => growDead(false), homunculus: growHomunculus, envoy: growEnvoy, vision: growVision, wings: growWings, bird: growBird };

async function buildMold(form: BodyStep["form"], quality: Quality, signal: AbortSignal): Promise<BodyMold> {
  const grown = GROWN[form]?.();
  if (grown) return { facts: describeLimb(form, grown.bones), shape: cutIntoPieces(grown.corners, 1) };
  if (form === "eye") return buildEye();
  if (form === "palm" || form === "fist" || form === "grasp" || form === "claw") return buildHand(await loadHeroCore("/world3d/figures", signal), form === "claw");
  if (form === "jaw") return keepJaw(await loadBeast("wolf", quality, signal));
  const { facts, corners } = await loadBeast(form, quality, signal);
  const along = corners.map(({ spot }) => spot.z);
  const height = Math.max(facts.height, (findMost(along) + findMost(along.map((z) => -z))) / LONGEST);
  return { facts: { ...facts, height }, shape: cutIntoPieces(corners, height) };
}

const findMost = (values: number[]) => values.reduce((most, value) => Math.max(most, value), -Infinity);

type Loose = { facts: CreatureFacts; corners: Corner[] };

async function loadBeast(name: string, quality: Quality, signal: AbortSignal): Promise<Loose> {
  const { facts, shapes } = await loadCreatureMold(name, "light", signal);
  const shape = shapes[quality === "light" ? 2 : 1]!.b!;
  const { position, normal, dye, bones, weights, facts: traits } = shape.attributes;
  const four = (from: typeof bones, at: number) => [from.getX(at), from.getY(at), from.getZ(at), from.getW(at)];
  const corners = Array.from(shape.index!.array, (at): Corner => ({
    spot: new Vector3().fromBufferAttribute(position, at).multiplyScalar(facts.step), normal: new Vector3().fromBufferAttribute(normal, at), dye: MATTER_DYES[traits.getZ(at)] ?? four(dye, at), bones: four(bones, at), weights: four(weights, at), thin: Number(traits.getZ(at) === MEMBRANE),
  }));
  shape.dispose();
  return { facts, corners };
}

/// Лишає трикутники, що тримаються названих кісток, і переставляє початок у точку from.
function keepBones({ facts, corners }: Loose, isKept: (name: string) => boolean, from: string, height: number): BodyMold {
  const kept = facts.bones.map(({ name }) => isKept(name));
  const holds = ({ bones, weights }: Corner) => bones.reduce((sum, bone, slot) => sum + (kept[bone] ? weights[slot] : 0), 0) > 0.5;
  const base = findMiddle(facts, from);
  const left = corners.filter((_, at) => [0, 1, 2].every((side) => holds(corners[at - (at % 3) + side])));
  left.forEach((corner) => { corner.spot = corner.spot.clone().sub(base); });
  const bones = facts.bones.map((bone) => ({ ...bone, at: new Vector3(...bone.at).sub(base).toArray() }));
  return { facts: { ...facts, bones, height }, shape: cutIntoPieces(left, height) };
}

const findMiddle = ({ bones }: CreatureFacts, start: string) => {
  const near = bones.filter(({ name }) => name.startsWith(start));
  return near.reduce((sum, { at }) => sum.add(new Vector3(...at)), new Vector3()).divideScalar(near.length);
};

const keepJaw = (beast: Loose) => keepBones(beast, (name) => /^(head|jaw|ear|neck2)/.test(name), "head", 0.42);

/// Кисть героя: пальці вгору, долоня вздовж +Z, зап'ясток над початком, уся висота — одиниця.
function buildHand(core: HeroCore, isBony: boolean): BodyMold {
  const names = core.bones.map(({ name }) => name);
  const readSpot = (at: number) => new Vector3(core.spots[at * 3], core.spots[at * 3 + 1], core.spots[at * 3 + 2]);
  const findJoint = (name: string, end: "head" | "tail" = "head") => { const ring = core.bones[names.indexOf(name)][end]; return ring.reduce((sum, at) => sum.add(readSpot(at)), new Vector3()).divideScalar(ring.length); };
  const wrist = findJoint("hand_r");
  const tip = findJoint("middle_03_r", "tail");
  const up = findJoint("middle_01_r").sub(wrist).normalize();
  const side = findJoint("index_01_r").sub(findJoint("pinky_01_r"));
  side.addScaledVector(up, -side.dot(up)).normalize();
  const front = side.clone().cross(up);
  const long = tip.clone().sub(wrist).dot(up);
  const tall = long * (1 + FOREARM_SHARE);
  const place = (spot: Vector3) => { const way = spot.clone().sub(wrist); return new Vector3(way.dot(side) / tall, (way.dot(up) + long * FOREARM_SHARE) / tall, way.dot(front) / tall); };

  const own = ["hand_r", ...[...FINGERS, "thumb"].flatMap((finger) => [1, 2, 3].map((joint) => `${finger}_0${joint}_r`))];
  const bones = own.map((name, at) => ({ name, parent: !at ? -1 : name.includes("_01_") ? 0 : at - 1, at: place(findJoint(name)).toArray() }));
  const slots = new Map(own.map((name, at) => [names.indexOf(name), at]));
  const arm = names.indexOf("lowerarm_r");
  const isNear = (vertex: number) => [0, 1, 2, 3].reduce((sum, slot) => { const bone = core.boneIds[vertex * 4 + slot]; return sum + (slots.has(bone) || bone === arm ? core.boneShares[vertex * 4 + slot] : 0); }, 0) > 127;
  const used = Array.from({ length: core.index.length / 3 }, (_, at) => [0, 1, 2].map((corner) => core.corners[core.index[at * 3 + corner]])).filter((face) => face.every((vertex) => isNear(vertex) && place(readSpot(vertex)).y > -0.02));
  const tails = own.map((name, at) => (at % 3 || !at ? bones[at + 1]?.at : place(findJoint(name, "tail")).toArray()));
  const shafts = bones.map(({ at }, bone) => new Line3(new Vector3(...at), new Vector3(...(tails[bone] ?? at))));
  const flesh = (vertex: number) => {
    const spot = place(readSpot(vertex));
    if (!isBony) return { spot, bared: 0, tone: 0.6 };
    const shares = [0, 1, 2, 3].map((slot) => core.boneShares[vertex * 4 + slot]);
    return bareBone(spot, slots.get(core.boneIds[vertex * 4 + shares.indexOf(Math.max(...shares))]) ?? 0, shafts);
  };
  const normals = sumNormals(used, (vertex) => flesh(vertex).spot);
  const corners = used.flat().map((vertex): Corner => {
    const { spot, bared, tone } = flesh(vertex);
    return {
      spot, normal: normals.get(vertex)!, dye: [bared, 0, 0, tone],
      bones: [0, 1, 2, 3].map((slot) => slots.get(core.boneIds[vertex * 4 + slot]) ?? 0), weights: [0, 1, 2, 3].map((slot) => core.boneShares[vertex * 4 + slot] / 255),
    };
  });
  return { facts: describeLimb("hand", bones), shape: cutIntoPieces(corners, 1) };
}

/// Висохла рука: пальці тоншають між суглобами, а долоня западає між пʼястковими кістками.
export function bareBone(spot: Vector3, bone: number, shafts: readonly Line3[]) {
  const near = new Vector3();
  if (bone) {
    const along = shafts[bone].closestPointToPointParameter(spot, true);
    const waist = Math.sin(Math.PI * along);
    shafts[bone].at(along, near);
    return { spot: near.lerp(spot, 0.92 - 0.42 * waist), bared: 0.9 - 0.6 * waist, tone: 0.95 - 0.4 * waist };
  }
  const wrist = shafts[0].start;
  const spans = [1, 4, 7, 10, 13].map((joint) => new Line3(wrist, shafts[joint].start).closestPointToPoint(spot, true, new Vector3()));
  const nearest = spans.reduce((best, span) => (Math.abs(span.x - spot.x) < Math.abs(best.x - spot.x) ? span : best));
  const hollow = MathUtils.smoothstep(Math.abs(nearest.x - spot.x), 0.006, 0.03);
  return { spot: new Vector3(spot.x, spot.y, nearest.z + (spot.z - nearest.z) * (0.8 - 0.5 * hollow)), bared: 0.8 * (1 - hollow), tone: 0.95 - 0.7 * hollow };
}

/// Куля ока й дві важкі повіки, що сходяться посередині. Барва 4 у dye.w впізнає саме око.
export function buildEye(): BodyMold {
  const ball = readSphere(new SphereGeometry(0.44, 40, 28), 0, 4);
  const lids = [0, 1].flatMap((lid) => [0.47, 0.53].flatMap((radius) => readSphere(new SphereGeometry(radius, 36, 10, 0, Math.PI * 2, lid ? Math.PI / 2 : 0, Math.PI / 2), 1 + lid, 0.3 + lid * 0.2)));
  const bones = ["ball", "lid.top", "lid.low"].map((name, at) => ({ name, parent: at ? 0 : -1, at: [0, 0.5, 0] as [number, number, number] }));
  return { facts: describeLimb("eye", bones), shape: cutIntoPieces([...ball, ...lids], 1) };
}

function readSphere(sphere: SphereGeometry, bone: number, tone: number): Corner[] {
  const { position, normal } = sphere.attributes;
  const corners = Array.from(sphere.index!.array, (at): Corner => ({ spot: new Vector3().fromBufferAttribute(position, at).add(new Vector3(0, 0.5, 0)), normal: new Vector3().fromBufferAttribute(normal, at), dye: [0, 0, 0, tone], bones: [bone, 0, 0, 0], weights: [1, 0, 0, 0] }));
  sphere.dispose();
  return corners;
}

const describeLimb = (name: string, bones: CreatureFacts["bones"]): CreatureFacts => ({ name, step: 1, unit: 1, height: 1, side: 0.5, family: "floater", bones, legs: [], spine: [], neck: [], tail: [], ears: [], jawOpen: 0, sockets: {}, triangles: [] });

/// Трикутник належить найближчому осередку розхитаної ґратки, тож межі шматків ламані, а розміри різні.
export function cutIntoPieces(corners: readonly Corner[], height: number): BufferGeometry {
  const findCell = buildCellFinder(height / PIECES_ALONG);
  const pieces = new Map<number, { heart: Vector3; count: number; chance: number }>();
  const middle = new Vector3();
  const owners = Array.from({ length: corners.length / 3 }, (_, face) => {
    middle.set(0, 0, 0);
    for (let corner = 0; corner < 3; corner += 1) middle.addScaledVector(corners[face * 3 + corner].spot, 1 / 3);
    const { piece: own } = corners[face * 3];
    const { key, chance } = own === undefined ? findCell(middle) : { key: own, chance: rollCell(own, 1, 2, 3) };
    const piece = pieces.get(key) ?? { heart: new Vector3(), count: 0, chance };
    piece.heart.add(middle);
    piece.count += 1;
    pieces.set(key, piece);
    return piece;
  });
  pieces.forEach(({ heart, count }) => heart.divideScalar(count));
  const shape = new BufferGeometry();
  const put = (name: string, width: number, read: (corner: Corner, at: number) => readonly number[]) => {
    const values = new Float32Array(corners.length * width);
    corners.forEach((corner, at) => values.set(read(corner, at), at * width));
    shape.setAttribute(name, new BufferAttribute(values, width));
  };
  put("position", 3, ({ spot }) => [spot.x, spot.y, spot.z]);
  put("normal", 3, ({ normal }) => [normal.x, normal.y, normal.z]);
  put("dye", 4, ({ dye }) => dye);
  put("bones", 4, ({ bones }) => bones);
  put("weights", 4, ({ weights }) => weights);
  put("aThin", 1, ({ thin = 0 }) => [thin]);
  put("aPiece", 4, (_, at) => { const { heart, chance } = owners[Math.floor(at / 3)]; return [heart.x, heart.y, heart.z, chance]; });
  return shape;
}

function buildCellFinder(cell: number) {
  const known = new Map<number, { key: number; chance: number; heart: Vector3 }>();
  const readCell = (x: number, y: number, z: number) => {
    const key = (x + 512) * 1048576 + (y + 512) * 1024 + z + 512;
    const found = known.get(key) ?? { key, chance: rollCell(x, y, z, 3), heart: new Vector3(...[x, y, z].map((value, axis) => (value + 0.5 + (rollCell(x, y, z, axis) - 0.5) * 0.9) * cell)) };
    known.set(key, found);
    return found;
  };
  return (spot: Vector3) => {
    const [x, y, z] = [Math.floor(spot.x / cell), Math.floor(spot.y / cell), Math.floor(spot.z / cell)];
    let [best, away] = [readCell(x, y, z), Infinity];
    for (let near = 0; near < 27; near += 1) {
      const next = readCell(x - 1 + (near % 3), y - 1 + (Math.floor(near / 3) % 3), z - 1 + Math.floor(near / 9));
      const far = next.heart.distanceToSquared(spot);
      if (far < away) [best, away] = [next, far];
    }
    return best;
  };
}

function rollCell(x: number, y: number, z: number, salt: number): number {
  const value = Math.sin(x * 127.1 + y * 311.7 + z * 74.7 + salt * 41.3) * 43758.5453;
  return value - Math.floor(value);
}
