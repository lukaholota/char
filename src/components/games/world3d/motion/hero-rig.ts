import { DataTexture, FloatType, Matrix4, Quaternion, RGBAFormat, Skeleton, Vector3 } from "three";
import { BodyGirth } from "./body-girth";
import type { Pose } from "./motion-clips";

export type Side = "l" | "r";
/// Частка довжини кістки: на стільки вісь суглоба підказує згин майже прямій кінцівці.
const STRAIGHT = 0.12;
const ONE = new Vector3(1, 1, 1);
/// Сторона текстури кісток: 20 × 20 / 4 = 100 кісток, тобто скелет і ще 47 для плащів, поясів та хвостів.
const TEXTURE_SIDE = 20;
export type ExtraBone = { name: string; parent: number; head: readonly number[] };
/// Перші body вершин — тіло; boneIds — по чотири кістки на вершину, найважча перша.
export type RigCore = { bones: readonly { name: string; parent: number }[]; body: number; boneIds: ArrayLike<number> };
/// Де кістки й вершини цього тіла в позі спокою.
export type RigBody = { joints: readonly { head: readonly number[] }[]; spots: ArrayLike<number> };

/// Скелет конкретного героя: ставить кістки за позою, дотягує руки й ноги до точок і віддає матриці відеокарті.
export class HeroRig {
  readonly leg: number;
  readonly skeleton = new Skeleton([]);
  readonly spots: Vector3[];
  readonly turns: Quaternion[];
  readonly girth: BodyGirth;
  private readonly rest: Vector3[];
  private readonly parents: number[];
  private readonly at: Map<string, number>;
  private readonly own: number;
  private readonly matrix = new Matrix4();
  private readonly move = new Matrix4();

  constructor(core: RigCore, body: RigBody, extras: readonly ExtraBone[] = []) {
    this.own = core.bones.length;
    const bones = [...core.bones, ...extras];
    if (bones.length * 4 > TEXTURE_SIDE * TEXTURE_SIDE) throw new Error(`Забагато кісток: ${bones.length}`);
    this.at = new Map(bones.map(({ name }, at) => [name, at]));
    this.parents = bones.map(({ parent }) => parent);
    this.rest = [...body.joints, ...extras].map(({ head: [x, y, z] }) => new Vector3(x, y, z));
    this.spots = this.rest.map((spot) => spot.clone());
    this.turns = this.rest.map(() => new Quaternion());
    const [thigh, calf, foot] = ["thigh_l", "calf_l", "foot_l"].map((name) => this.findRest(name));
    this.leg = thigh.distanceTo(calf) + calf.distanceTo(foot);
    this.girth = new BodyGirth(this, core, body);
    this.skeleton.boneMatrices = new Float32Array(TEXTURE_SIDE * TEXTURE_SIDE * 4);
    this.skeleton.boneTexture = new DataTexture(this.skeleton.boneMatrices, TEXTURE_SIDE, TEXTURE_SIDE, RGBAFormat, FloatType);
    this.skeleton.update = () => undefined;
    this.write();
  }

  /// Крила доїздять після першого кадру; до наступного write() їхні кістки нульові, тож крил не видно.
  grow(extras: readonly ExtraBone[]) {
    if ((this.rest.length + extras.length) * 4 > TEXTURE_SIDE * TEXTURE_SIDE) throw new Error(`Забагато кісток: ${this.rest.length + extras.length}`);
    for (const { name, parent, head: [x, y, z] } of extras) {
      this.at.set(name, this.rest.length);
      this.parents.push(parent);
      this.rest.push(new Vector3(x, y, z));
      this.spots.push(new Vector3(x, y, z));
      this.turns.push(new Quaternion());
    }
  }

  findBone(name: string): number {
    const at = this.at.get(name);
    if (at === undefined) throw new Error(`У скелеті немає кістки ${name}`);
    return at;
  }

  findRest = (name: string) => this.rest[this.findBone(name)];
  findSpot = (name: string) => this.spots[this.findBone(name)];
  findTurn = (name: string) => this.turns[this.findBone(name)];

  put({ turns, move }: Pose) {
    for (let at = 0; at < this.own; at += 1) this.turns[at].fromArray(turns, at * 4);
    this.placeFrom(0);
    const pelvis = this.findBone("pelvis");
    this.spots[pelvis].copy(this.rest[pelvis]).addScaledVector(new Vector3(move[0], move[1], move[2]), this.leg);
    this.placeFrom(pelvis + 1);
  }

  /// Кістки йдуть від батьківських до дочірніх, тож досить одного проходу. Додаткові тримаються за батьківську, поки їх не поверне тканина.
  placeFrom(first: number, keepsTurns = false) {
    for (let at = first; at < this.rest.length; at += 1) {
      const parent = this.parents[at];
      if (at >= this.own && !keepsTurns) this.turns[at].copy(this.turns[parent]);
      if (parent < 0) this.spots[at].copy(this.rest[at]);
      else this.spots[at].copy(this.rest[at]).sub(this.rest[parent]).applyQuaternion(this.turns[parent]).add(this.spots[parent]);
    }
  }

  /// Повертає кістку разом з усім, що на ній тримається.
  turnBranch(name: string, turn: Quaternion) {
    const root = this.findBone(name);
    const isInside = new Uint8Array(this.rest.length);
    for (let at = root; at < this.rest.length; at += 1) {
      if (at !== root && !isInside[this.parents[at]]) continue;
      isInside[at] = 1;
      this.turns[at].premultiply(turn);
    }
    this.placeFrom(root);
  }

  /// Дві кістки тягнуться кінцем до точки, згин лишається з того самого боку або йде навколо осі hinge (для коліна). Повертає, скільки не дотягнулися.
  reach(upperName: string, lowerName: string, endName: string, goal: Vector3, hinge?: Vector3): number {
    const [upper, lower, end] = [this.findBone(upperName), this.findBone(lowerName), this.findBone(endName)];
    const [from, middle, stop] = [this.spots[upper].clone(), this.spots[lower].clone(), this.spots[end].clone()];
    const [first, second] = [from.distanceTo(middle), middle.distanceTo(stop)];
    const way = goal.clone().sub(from);
    const wanted = way.length();
    const distance = Math.min((first + second) * 0.999, Math.max(Math.abs(first - second) * 1.05, wanted));
    way.normalize();
    const pole = findBend(middle.clone().sub(from), stop.clone().sub(from).normalize(), way);
    if (hinge) pole.addScaledVector(way.clone().cross(hinge.clone().applyQuaternion(this.turns[upper])), first * STRAIGHT);
    if (pole.lengthSq() < 1e-7) pole.set(0, 0, 1);
    pole.addScaledVector(way, -pole.dot(way)).normalize();
    const cos = (first * first + distance * distance - second * second) / (2 * first * distance);
    const bent = from.clone().addScaledVector(way, first * cos).addScaledVector(pole, first * Math.sqrt(Math.max(0, 1 - cos * cos)));
    const reached = from.clone().addScaledVector(way, distance);
    const turn = new Quaternion();
    this.turns[upper].premultiply(turn.setFromUnitVectors(middle.clone().sub(from).normalize(), bent.clone().sub(from).normalize()));
    this.turns[lower].premultiply(turn.setFromUnitVectors(stop.sub(middle).normalize(), reached.clone().sub(bent).normalize()));
    this.placeFrom(upper, upper >= this.own);
    return Math.max(0, wanted - distance);
  }

  /// Кінцівка повертається від seen (яким її бачили востаннє) не швидше за limit; пальці йдуть за кистю.
  calmLimb(names: readonly string[], seen: Quaternion[], limit: number) {
    names.forEach((name, order) => {
      const wanted = this.turns[this.findBone(name)];
      const last = seen[order] ??= wanted.clone();
      if (last.angleTo(wanted) > limit) {
        const turn = last.clone().rotateTowards(wanted, limit);
        if (order === names.length - 1) this.turnBranch(name, turn.multiply(wanted.clone().invert()));
        else wanted.copy(turn);
      }
      last.copy(wanted);
    });
    this.placeFrom(this.findBone(names[0]));
  }

  /// Матриця кістки: переносить точку з пози спокою в поточну.
  readMatrix(name: string, into: Matrix4): Matrix4 {
    return into.fromArray(this.skeleton.boneMatrices as Float32Array, this.findBone(name) * 16);
  }

  write() {
    const matrices = this.skeleton.boneMatrices as Float32Array;
    for (let at = 0; at < this.rest.length; at += 1) {
      const { x, y, z } = this.rest[at];
      this.matrix.compose(this.spots[at], this.turns[at], ONE).multiply(this.move.makeTranslation(-x, -y, -z)).toArray(matrices, at * 16);
    }
    if (this.skeleton.boneTexture) this.skeleton.boneTexture.needsUpdate = true;
  }

  dispose() {
    this.skeleton.dispose();
  }
}

/// Куди згин стирчить від лінії кінцівки, після того як ця лінія повернулася на way.
const findBend = (middle: Vector3, was: Vector3, way: Vector3) =>
  middle.addScaledVector(was, -middle.dot(was)).applyQuaternion(new Quaternion().setFromUnitVectors(was, way));
