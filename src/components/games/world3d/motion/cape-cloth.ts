import { Matrix4, Quaternion, Vector3 } from "three";
import type { HeroRig } from "./hero-rig";

/// Тіло для плаща — кілька капсул; радіус менший, якщо в позі спокою тканина вже лежить ближче.
const LIMBS = [
  ["pelvis", "spine_03", 0.15], ["spine_03", "neck_01", 0.13], ["thigh_l", "calf_l", 0.105], ["thigh_r", "calf_r", 0.105], ["calf_l", "foot_l", 0.09], ["calf_r", "foot_r", 0.09], ["upperarm_l", "lowerarm_l", 0.07], ["upperarm_r", "lowerarm_r", 0.07],
] as const;
const STEP = 1 / 90;
const GRAVITY = -9.8;
const AIR = 0.965;
/// Швидше, м/с, герой не бігає й не літає: такий ривок — поправка місця, і тканина переноситься разом із ним.
const FASTEST = 8;
const PASSES = 5;
/// Наскільки сусідні ланки гнуться понад крій: різкіший злам вивертає складки підкладкою назовні.
const BEND = Math.PI / 30;
/// Яку частку руху плечей тканина переймає одразу: без цього кожен крок бігу підкидає її до пояса.
const CARRIED = 0.8;
/// Тканина лежить на підлозі, а не в ній; за один прохід піднімається не вище за HOIST, щоб не підскакувати на сходинці.
const OVER_FLOOR = 0.015;
const HOIST = 0.03;
/// Сходинку тканина минає, лише коли відійшла від її краю.
const EDGE = 0.1;

/// Скільки перших капсул — тулуб: крізь нього тканина не переходить на інший бік.
const TRUNK = 2;

type Knot = { now: Vector3; before: Vector3; rest: Vector3; goal: Vector3; pinned: boolean; floor: number; bend: number; gaps: number[]; sides: Vector3[] };

/// Ланцюжки кісток, що звисають з плечей: інерція, вага, вітер і опора на тіло.
export class CapeCloth {
  private readonly chains: Knot[][];
  private readonly bones: number[][];
  private readonly toWorld = new Matrix4();
  private readonly toModel = new Matrix4();
  private readonly anchor = new Matrix4();
  private readonly drifts: Vector3[];
  private readonly spot = new Vector3();
  private spare = 0;
  private clock = 0;
  private isFresh = true;

  /// tails — кінці останніх ланок у позі спокою.
  constructor(private readonly rig: HeroRig, bones: readonly { name: string; head: readonly number[]; tail: readonly number[] }[], private readonly links: number, private readonly softness = 1) {
    const count = bones.length / links;
    this.bones = Array.from({ length: count }, (_, chain) => bones.slice(chain * links, (chain + 1) * links).map(({ name }) => rig.findBone(name)));
    this.drifts = this.bones.map(() => new Vector3());
    this.chains = this.bones.map((_, chain) => {
      const own = bones.slice(chain * links, (chain + 1) * links);
      const rests = [...own.map(({ head }) => head), own[links - 1].tail].map(([x, y, z]) => new Vector3(x, y, z));
      return rests.map((rest, link) => {
        const gaps = LIMBS.map(([from, to, radius]) => Math.max(0, Math.min(radius, findGap(rest, rig.findRest(from), rig.findRest(to)) - 0.012)));
        const sides = LIMBS.slice(0, TRUNK).map(([from, to]) => findSide(rest, rig.findRest(from), rig.findRest(to)));
        return { now: rest.clone(), before: rest.clone(), rest, goal: new Vector3(), pinned: link === 0, floor: -Infinity, bend: BEND + (link > 1 ? findBend(rests[link - 2], rests[link - 1], rest) : 0), gaps, sides };
      });
    });
  }

  /// Герой перенісся: тканина не має летіти слідом через пів сцени.
  forget() {
    this.isFresh = true;
  }

  /// lean — наскільки тіло лягло на схил: плащ за ним не лягає, а звисає від плечей.
  update(place: Matrix4, wind: Vector3, seconds: number, lean = 0, findFloor?: FindFloor) {
    this.rig.readMatrix("spine_03", this.anchor).premultiply(place);
    this.toWorld.copy(place);
    this.toModel.copy(place).invert();
    const limbs = LIMBS.map(([from, to]) => ({ from: this.rig.findSpot(from).clone().applyMatrix4(place), to: this.rig.findSpot(to).clone().applyMatrix4(place), turn: new Matrix4().makeRotationFromQuaternion(this.rig.findTurn(from)).premultiply(place) }));
    for (const chain of this.chains) for (const knot of chain) knot.goal.copy(knot.rest).applyMatrix4(this.anchor);
    if (lean) this.hangDown(place, lean);
    this.followJump(place, seconds);
    if (findFloor) this.readFloor(place, findFloor);
    if (this.isFresh) this.settle(limbs);
    this.spare = Math.min(0.1, this.spare + seconds);
    const span = this.spare;
    const steps = Math.floor(span / STEP);
    this.spare -= steps * STEP;
    const starts = this.chains.map(([top]) => top.now.clone());
    if (steps) this.chains.forEach(([top], chain) => this.drifts[chain].subVectors(top.goal, starts[chain]).multiplyScalar((CARRIED * STEP) / span));
    for (let step = 1; step <= steps; step += 1) {
      this.chains.forEach(([top], chain) => top.now.lerpVectors(starts[chain], top.goal, (step * STEP) / span));
      this.advance(wind, limbs);
    }
    this.turnBones();
  }

  private followJump(place: Matrix4, seconds: number) {
    const shift = new Vector3().setFromMatrixPosition(place).sub(this.spot);
    this.spot.add(shift);
    if (shift.length() <= FASTEST * seconds) return;
    for (const chain of this.chains) for (const knot of chain) { knot.now.add(shift); knot.before.add(shift); }
  }

  private readFloor(place: Matrix4, findFloor: FindFloor) {
    for (const chain of this.chains) for (const knot of chain) {
      way.copy(this.isFresh ? knot.goal : knot.now).applyMatrix4(this.toModel);
      knot.floor = way.setY(Math.max(findFloor(way.x, way.z), findFloor(way.x, way.z - EDGE))).applyMatrix4(place).y + OVER_FLOOR;
    }
  }

  private settle(limbs: Limbs) {
    for (const chain of this.chains) for (const knot of chain) { knot.now.copy(knot.goal); knot.before.copy(knot.goal); }
    for (const drift of this.drifts) drift.set(0, 0, 0);
    this.isFresh = false;
    for (let step = 0; step < 50; step += 1) this.advance(STILL, limbs);
  }

  private hangDown(place: Matrix4, lean: number) {
    const upright = new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0).transformDirection(place), -lean);
    for (const [top, ...hanging] of this.chains) for (const { goal } of hanging) goal.sub(top.goal).applyQuaternion(upright).add(top.goal);
  }

  private advance(wind: Vector3, limbs: Limbs) {
    this.clock += STEP;
    const push = new Vector3();
    const speed = new Vector3();
    this.chains.forEach((chain, at) => chain.forEach((knot, link) => {
      if (knot.pinned) return;
      const gust = 0.55 + 0.45 * Math.sin(this.clock * 2.1 + at * 0.7) * Math.sin(this.clock * 0.83 + link * 0.5) + 0.25 * Math.sin(this.clock * 5.3 + link * 1.1 + at);
      speed.subVectors(knot.now, knot.before).multiplyScalar(AIR);
      push.copy(wind).multiplyScalar(gust * (link / this.links)).setY(GRAVITY + wind.y);
      knot.now.add(this.drifts[at]);
      knot.before.copy(knot.now);
      knot.now.add(speed).addScaledVector(push, STEP * STEP);
      knot.now.lerp(knot.goal, (0.035 / this.softness) * (1 - link / (this.links + 1)));
    }));
    for (let pass = 0; pass < PASSES; pass += 1) {
      for (const chain of this.chains) for (let link = 1; link < chain.length; link += 1) keepLength(chain[link - 1], chain[link]);
      for (const chain of this.chains) for (let link = 2; link < chain.length; link += 1) keepBend(chain[link - 2], chain[link - 1], chain[link]);
      for (let link = 1; link <= this.links; link += 1) for (let at = 1; at < this.chains.length; at += 1) keepWidth(this.chains[at - 1][link], this.chains[at][link]);
      for (const chain of this.chains) for (const knot of chain) if (!knot.pinned) limbs.forEach(({ from, to, turn }, limb) => pushOut(knot.now, from, to, knot.gaps[limb], knot.sides[limb] && side.copy(knot.sides[limb]).transformDirection(turn)));
      for (const chain of this.chains) for (const knot of chain) if (!knot.pinned) keepOverFloor(knot);
    }
  }

  private turnBones() {
    const { rig } = this;
    const base = rig.findTurn("spine_03");
    const [from, to, turn] = [new Vector3(), new Vector3(), new Quaternion()];
    this.chains.forEach((chain, at) => {
      const late = chain[0].goal.clone().sub(chain[0].now);
      const spots = chain.map(({ now }) => now.clone().add(late).applyMatrix4(this.toModel));
      this.bones[at].forEach((bone, link) => {
        from.subVectors(chain[link + 1].rest, chain[link].rest).normalize().applyQuaternion(base);
        to.subVectors(spots[link + 1], spots[link]).normalize();
        rig.turns[bone].copy(base).premultiply(turn.setFromUnitVectors(from, to));
        rig.spots[bone].copy(spots[link]);
      });
    });
  }
}

type FindFloor = (x: number, z: number) => number;
type Limbs = readonly { from: Vector3; to: Vector3; turn: Matrix4 }[];
const STILL = new Vector3();
const way = new Vector3();
const spine = new Vector3();
const side = new Vector3();

function findNearest(spot: Vector3, from: Vector3, to: Vector3): Vector3 {
  spine.subVectors(to, from);
  const share = Math.max(0, Math.min(1, way.subVectors(spot, from).dot(spine) / spine.lengthSq()));
  return spine.multiplyScalar(share).add(from);
}

const findGap = (spot: Vector3, from: Vector3, to: Vector3) => findNearest(spot, from, to).distanceTo(spot);

/// З якого боку кінцівки тканина лежить у спокої.
function findSide(rest: Vector3, from: Vector3, to: Vector3): Vector3 {
  const axis = to.clone().sub(from).normalize();
  const offset = rest.clone().sub(from);
  return offset.addScaledVector(axis, -offset.dot(axis)).normalize();
}

/// own — свій бік тканини: тулуб виштовхує її туди, а не до найближчого боку, інакше вона застрягає в грудях.
function pushOut(spot: Vector3, from: Vector3, to: Vector3, radius: number, own?: Vector3) {
  const near = findNearest(spot, from, to);
  const gap = near.distanceTo(spot);
  if (gap >= radius) return;
  const depth = own ? spot.clone().sub(near).dot(own) : 1;
  if (depth <= 0) spot.addScaledVector(own!, Math.sqrt(radius * radius - gap * gap + depth * depth) - depth);
  else if (gap > 1e-5) spot.sub(near).multiplyScalar(radius / gap).add(near);
}

function keepOverFloor(knot: Knot) {
  if (knot.now.y >= knot.floor) return;
  knot.now.y = Math.min(knot.floor, knot.now.y + HOIST);
  knot.before.y = knot.now.y;
}

const [upper, lower] = [new Vector3(), new Vector3()];
const findBend = (a: Vector3, b: Vector3, c: Vector3) => upper.subVectors(b, a).angleTo(lower.subVectors(c, b));

function keepBend(top: Knot, mid: Knot, low: Knot) {
  if (findBend(top.now, mid.now, low.now) <= low.bend) return;
  const length = lower.length();
  way.crossVectors(upper, lower).normalize();
  way.copy(upper.normalize().applyAxisAngle(way, low.bend)).multiplyScalar(length).sub(lower);
  low.now.addScaledVector(way, 0.7);
  if (!mid.pinned) mid.now.addScaledVector(way, -0.3);
}

function keepLength(top: Knot, low: Knot) {
  const wanted = top.rest.distanceTo(low.rest);
  way.subVectors(low.now, top.now);
  const extra = way.length() - wanted;
  if (Math.abs(extra) < 1e-6) return;
  way.setLength(extra);
  if (top.pinned) low.now.sub(way);
  else { low.now.addScaledVector(way, -0.6); top.now.addScaledVector(way, 0.4); }
}

/// Полотнища розходяться не далі, ніж дозволяє тканина, і не злипаються.
function keepWidth(a: Knot, b: Knot) {
  const wanted = a.rest.distanceTo(b.rest);
  way.subVectors(b.now, a.now);
  const length = way.length();
  const allowed = Math.min(wanted * 1.12, Math.max(wanted * 0.72, length));
  if (length < 1e-6 || Math.abs(allowed - length) < 1e-6) return;
  way.setLength((length - allowed) / 2);
  a.now.add(way);
  b.now.sub(way);
}
