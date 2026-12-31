import { MathUtils, Matrix4, Quaternion, Vector3 } from "three";
import type { CreatureFacts, CreatureLeg } from "./creature-pack";
import { writeBone } from "./herd";

const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Y = new Vector3(0, 1, 0);
const AXIS_Z = new Vector3(0, 0, 1);
const STILL = new Quaternion();
const [SPIN, STEP_TURN] = [new Quaternion(), new Quaternion()];
const [BONE, PLACE] = [new Matrix4(), new Matrix4()];
const ONE = new Vector3(1, 1, 1);
const SWELL = new Vector3();

export type LegChain = { upper: number; lower: number; distal: number; paw: number; girdle: number; parent: number; restWay: Vector3; restBend: Vector3; restDistal: Vector3; distalSlope: number; side: Vector3; long: [number, number, number]; home: Vector3 };

/// Скелет істоти в її власному просторі: у спокої всі кістки без поворотів, тож поворот кістки — це поворот частини тіла. Pitch додатний нахиляє вперед-донизу, yaw — ліворуч істоти (+X).
export class CreatureRig {
  readonly rest: Vector3[];
  readonly spots: Vector3[];
  readonly turns: Quaternion[];
  readonly swells: Float32Array;
  /// Зсув кістки в просторі батьківської.
  readonly shifts: Vector3[];
  /// Розтяг тіла навколо кістки: лежачий живіт ширшає й сплющується, а суглоби лишаються на місці.
  readonly sizes: Vector3[];
  readonly shift = new Vector3();
  readonly legs: LegChain[];
  private readonly parents: number[];
  private readonly numbers: Map<string, number>;
  private readonly local: Quaternion[];

  constructor(readonly facts: CreatureFacts) {
    const { bones } = facts;
    this.rest = bones.map(({ at }) => new Vector3(...at));
    this.parents = bones.map(({ parent }) => parent);
    this.numbers = new Map(bones.map(({ name }, at) => [name, at]));
    [this.spots, this.turns, this.local] = [this.rest.map((spot) => spot.clone()), bones.map(() => new Quaternion()), bones.map(() => new Quaternion())];
    this.swells = new Float32Array(bones.length).fill(1);
    [this.shifts, this.sizes] = [bones.map(() => new Vector3()), bones.map(() => new Vector3(1, 1, 1))];
    this.legs = facts.legs.map((leg) => this.readLeg(leg));
  }

  find = (name: string) => this.numbers.get(name) ?? -1;
  parentOf = (bone: number) => this.parents[bone] ?? -1;

  clear() {
    this.local.forEach((turn) => turn.identity());
    this.shift.set(0, 0, 0);
  }

  turnRoot(turn: Quaternion) {
    this.local[0].copy(turn);
  }

  /// Градуси.
  bend(bone: number, pitch: number, yaw = 0, roll = 0) {
    if (bone < 0) return;
    this.local[bone].multiply(readTurn(pitch, yaw, roll, SPIN));
  }

  /// Ланцюг ділить кут між кістками порівну, тож шия чи хвіст гнуться дугою.
  bendChain(chain: readonly number[], pitch: number, yaw = 0, roll = 0) {
    for (const bone of chain) this.bend(bone, pitch / chain.length, yaw / chain.length, roll / chain.length);
  }

  /// Кістки йдуть від батьків до дітей, тож вистачає одного проходу.
  solve() {
    this.rest.forEach((rest, bone) => {
      const parent = this.parents[bone];
      if (parent < 0) {
        this.spots[bone].copy(rest).add(this.shift);
        this.turns[bone].copy(this.local[bone]);
        return;
      }
      this.spots[bone].copy(rest).sub(this.rest[parent]).add(this.shifts[bone]).applyQuaternion(this.turns[parent]).add(this.spots[parent]);
      this.turns[bone].copy(this.turns[parent]).multiply(this.local[bone]);
    });
  }

  /// Усе, що росте з кістки, повертається за нею.
  follow(bone: number, turn: Quaternion) {
    const moved = new Set([bone]);
    this.parents.forEach((parent, child) => {
      if (!moved.has(parent)) return;
      moved.add(child);
      this.turns[child].premultiply(turn);
      this.spots[child].copy(this.rest[child]).sub(this.rest[parent]).applyQuaternion(this.turns[parent]).add(this.spots[parent]);
    });
  }

  /// На скільки осісти тілу, щоб нога дістала опори: широкий крок опускає таз, а не тягне лапу.
  findDrop(leg: LegChain, goal: Vector3): number {
    const wrist = goal.clone().sub(leg.restDistal).sub(this.spots[leg.upper]);
    const far = (leg.long[0] + leg.long[1]) * 0.985;
    const flat = Math.min(far * 0.85, Math.hypot(wrist.x, wrist.z));
    return Math.max(0, -wrist.y - Math.sqrt(far * far - flat * flat));
  }

  sink(drop: number) {
    for (const spot of this.spots) spot.y -= drop;
  }

  /// Лапа стає рівно в goal; fold згинає запʼясток чи скакальний суглоб, slack повертає ногу за тілом, коли істота вже не стоїть, splay вивертає її назовні разом із коліном, а нижче за low коліно не опускається. Повертає, на скільки метрів не вистачило довжини.
  reach(leg: LegChain, goal: Vector3, fold: number, pawPitch: number, slack: number, splay = 0, low = -Infinity): number {
    const body = this.turns[leg.parent].clone().multiply(readTurn(0, splay, 0, STEP_TURN));
    const base = STILL.clone().slerp(body, slack);
    const hip = this.spots[leg.upper];
    const [first, second] = leg.long;
    const folding = new Quaternion().setFromAxisAngle(leg.side, MathUtils.degToRad(fold));
    const distalTurn = base.clone().multiply(folding);
    const wrist = goal.clone().sub(leg.restDistal.clone().applyQuaternion(distalTurn));
    const way = wrist.clone().sub(hip);
    const wanted = way.length();
    const far = MathUtils.clamp(wanted, Math.abs(first - second) * 1.05 + 1e-4, (first + second) * 0.9985);
    way.divideScalar(wanted || 1);
    const swing = new Quaternion().setFromUnitVectors(leg.restWay.clone().applyQuaternion(body), way).multiply(body);
    const along = (first * first - second * second + far * far) / (2 * far);
    const aside = Math.sqrt(Math.max(0, first * first - along * along));
    // Мертвий павук стискає ноги до черева: коліна йдуть у протилежний від спини бік.
    const bend = leg.restBend.clone();
    if (this.facts.family === "multileg") bend.setY(bend.y * (1 - 2 * slack)).normalize();
    const middle = way.clone().multiplyScalar(along);
    const knee = middle.clone().addScaledVector(raiseBend(bend.applyQuaternion(swing), way, (low - hip.y - middle.y) / aside), aside);
    wrist.copy(hip).addScaledVector(way, far);
    this.aim(leg.upper, leg.lower, swing, knee);
    this.spots[leg.lower].copy(hip).add(knee);
    this.aim(leg.lower, leg.distal, swing, wrist.clone().sub(this.spots[leg.lower]));
    this.spots[leg.distal].copy(wrist);
    this.turns[leg.distal].copy(distalTurn);
    this.spots[leg.paw].copy(wrist).add(leg.restDistal.clone().applyQuaternion(distalTurn));
    this.turns[leg.paw].copy(base).multiply(SPIN.setFromAxisAngle(leg.side, MathUtils.degToRad(pawPitch)));
    return Math.abs(wanted - far);
  }

  write(rows: Float32Array, at: number, place: Matrix4) {
    this.rest.forEach((rest, bone) => {
      BONE.compose(this.spots[bone], this.turns[bone], SWELL.copy(this.sizes[bone]).multiplyScalar(this.swells[bone])).premultiply(place);
      const { elements: e } = BONE;
      for (let line = 0; line < 3; line += 1) e[12 + line] -= e[line] * rest.x + e[4 + line] * rest.y + e[8 + line] * rest.z;
      writeBone(rows, at + bone * 12, BONE);
    });
  }

  /// Повертає кістку так, щоб суглоб child ліг у бік way.
  aim(bone: number, child: number, swing: Quaternion, way: Vector3) {
    const now = this.rest[child].clone().sub(this.rest[bone]).normalize().applyQuaternion(swing);
    this.turns[bone].setFromUnitVectors(now, way.clone().normalize()).multiply(swing);
  }

  /// Опускає суглоб child до height: лежача рука чи хвіст спирається на підлогу.
  lower(bone: number, child: number, height: number, share: number) {
    const way = this.spots[child].clone().sub(this.spots[bone]);
    const long = way.length();
    const drop = MathUtils.clamp(MathUtils.lerp(way.y, height - this.spots[bone].y, share), -long * 0.98, long * 0.98);
    const flat = Math.sqrt(long * long - drop * drop) / (Math.hypot(way.x, way.z) || 1);
    const before = this.turns[bone].clone();
    this.aim(bone, child, before, way.set(way.x * flat, drop, way.z * flat));
    this.follow(bone, before.invert().premultiply(this.turns[bone]));
  }

  private readLeg({ joints, girdle }: CreatureLeg): LegChain {
    const [upper, lower, distal, paw] = joints.map((name) => this.find(name));
    const [a, b, c, d] = [upper, lower, distal, paw].map((bone) => this.rest[bone]);
    const restWay = c.clone().sub(a).normalize();
    const restBend = b.clone().sub(a).addScaledVector(restWay, -b.clone().sub(a).dot(restWay)).normalize();
    const outward = d.clone().sub(a).setY(0);
    // Нога, розставлена вбік (павук), згинається у власній площині; нога під тілом — у площині кроку.
    const isSprawled = Math.abs(outward.x) > this.rest[upper].y * 0.6;
    const side = isSprawled ? new Vector3(0, 1, 0).cross(outward).normalize().negate() : AXIS_X.clone();
    return { upper, lower, distal, paw, girdle: girdle ? this.find(girdle) : -1, parent: this.parents[upper], restWay, restBend, restDistal: d.clone().sub(c), distalSlope: MathUtils.radToDeg(Math.atan2(c.y - d.y, d.z - c.z)), side, long: [a.distanceTo(b), b.distanceTo(c), c.distanceTo(d)], home: d.clone() };
  }
}

/// Лежачи, істота розводить лікті вбік: повертає згин навколо ноги рівно настільки, щоб його висота була не менша за least.
function raiseBend(bend: Vector3, way: Vector3, least: number): Vector3 {
  const steep = Math.hypot(way.x, way.z);
  if (!(bend.y < least) || steep < 1e-3) return bend;
  const up = AXIS_Y.clone().addScaledVector(way, -way.y).divideScalar(steep);
  const share = Math.min(1, least / steep);
  const aside = bend.addScaledVector(up, -bend.dot(up)).normalize();
  return aside.multiplyScalar(Math.sqrt(1 - share * share)).addScaledVector(up, share);
}

export function readTurn(pitch: number, yaw: number, roll: number, into: Quaternion): Quaternion {
  into.setFromAxisAngle(AXIS_Y, MathUtils.degToRad(yaw));
  if (pitch) into.multiply(STEP_TURN.setFromAxisAngle(AXIS_X, MathUtils.degToRad(pitch)));
  if (roll) into.multiply(STEP_TURN.setFromAxisAngle(AXIS_Z, MathUtils.degToRad(roll)));
  return into;
}

/// Простір істоти → світ.
export const placeCreature = (spot: Vector3, yaw: number, scale: number) => PLACE.compose(spot, SPIN.setFromAxisAngle(AXIS_Y, yaw), ONE.clone().multiplyScalar(scale));
