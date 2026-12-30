import { MathUtils, Quaternion, Vector3 } from "three";
import { turnShortly, type FindGround, type Stand } from "../motion/foot-planter";
import type { ActName } from "../motion/hero-motion";
import type { BodyMotion, CreatureBearing } from "./body-motion";
import { ActPlayer, findAct } from "./creature-acts";
import type { CreatureRig } from "./creature-rig";

const UP = new Vector3(0, 1, 0);
/// Частки радіуса тіла: коли язик відстав, на скільки він перетікає вперед.
const FLOW = { late: 0.3, lead: 0.24, seconds: 0.55 };
const ease = (rate: number, seconds: number) => 1 - Math.exp(-rate * seconds);
const wave = (turns: number) => Math.sin(turns * Math.PI * 2);
type Lobe = { bone: number; at: Vector3; from: Vector3; to: Vector3; flow: number };

/// Слиз перетікає: язики липнуть до землі й по черзі доганяють тіло, гора осідає на них і хлюпає, відросток б'є.
export class OozeMotion implements BodyMotion {
  readonly acts = new ActPlayer();
  readonly stand: Stand = { spot: new Vector3(), yaw: 0 };
  private readonly lobes: Lobe[];
  private readonly core: number;
  protected readonly top: number;
  private readonly arm: number[];
  private readonly wide: number;
  private readonly slosh = { at: new Vector3(), speed: new Vector3(), last: new Vector3() };
  private lift = 0;
  protected alert = 0;
  protected aim = 0;
  private isPlaced = false;
  protected clock: number;

  constructor(protected readonly rig: CreatureRig, private readonly scale: number, private readonly findGround: FindGround, protected readonly seed: number) {
    const { facts, rest } = rig;
    [this.core, this.top] = facts.spine.map(rig.find);
    this.arm = facts.neck.map(rig.find);
    this.lobes = (facts.lobes ?? []).map((name) => ({ bone: rig.find(name), at: new Vector3(), from: new Vector3(), to: new Vector3(), flow: 1 }));
    this.wide = this.lobes.reduce((sum, { bone }) => sum + Math.hypot(rest[bone].x, rest[bone].z), 0) / this.lobes.length;
    this.clock = seed * 6.1;
  }

  play(name: ActName, isInstant = false) {
    return this.acts.play(findAct("ooze", name), isInstant);
  }

  forget() {
    this.isPlaced = false;
  }

  update(bearing: CreatureBearing, seconds: number) {
    this.clock += seconds;
    this.acts.step(seconds);
    this.alert += (Number(bearing.isAlert) - this.alert) * ease(3, seconds);
    const turned = this.isPlaced ? turnShortly(bearing.yaw - this.stand.yaw) * ease(3.2, seconds) : turnShortly(bearing.yaw - this.stand.yaw);
    this.stand.yaw += turned;
    this.stand.spot.copy(bearing.spot).add(new Vector3(0, 0, this.acts.read("ahead") * this.wide * this.scale).applyAxisAngle(UP, this.stand.yaw));
    this.flowLobes(seconds);
    this.sloshBody(seconds);
    this.rig.clear();
    this.settleBody(seconds);
    this.bendArm(bearing, seconds);
    this.rig.solve();
    this.stretchArm();
    this.lowerTop();
    this.writeLobes();
  }

  /// Язик лежить на місці, доки тіло не відпливло; тоді перетікає трохи далі, ніж треба, щоб лежати довше.
  private flowLobes(seconds: number) {
    const { spot, yaw } = this.stand;
    const spread = 1 + this.acts.read("limp") * 0.34 + this.acts.read("spread") * 0.16;
    const busy = this.lobes.filter(({ flow }) => flow < 1).length;
    let free = Math.ceil(this.lobes.length * 0.6) - busy;
    const goals = this.lobes.map(({ bone }) => this.rig.rest[bone].clone().setY(0).multiplyScalar(this.scale * spread).applyAxisAngle(UP, yaw).add(spot));
    const late = this.lobes.map(({ at }, index) => Math.hypot(goals[index].x - at.x, goals[index].z - at.z) / (this.wide * this.scale));
    [...this.lobes.keys()].sort((a, b) => late[b] - late[a]).forEach((index) => {
      const lobe = this.lobes[index];
      if (!this.isPlaced) {
        lobe.at.copy(this.putDown(goals[index]));
        lobe.flow = 1;
        return;
      }
      if (lobe.flow >= 1 && late[index] > FLOW.late && (free > 0 || late[index] > FLOW.late * 2)) {
        free -= 1;
        const way = goals[index].clone().sub(lobe.at).setY(0).normalize();
        lobe.from.copy(lobe.at);
        lobe.to.copy(this.putDown(goals[index].clone().addScaledVector(way, FLOW.lead * this.wide * this.scale)));
        lobe.flow = 0;
      }
      if (lobe.flow >= 1) return;
      lobe.flow = Math.min(1, lobe.flow + (seconds / FLOW.seconds) * (1 + Math.max(0, late[index] - FLOW.late) * 2));
      lobe.at.lerpVectors(lobe.from, lobe.to, MathUtils.smootherstep(lobe.flow, 0, 1));
      lobe.at.y = Math.max(lobe.at.y, this.findGround(lobe.at.x, spot.y, lobe.at.z));
    });
    this.isPlaced = true;
  }

  private putDown(at: Vector3) {
    const ground = this.findGround(at.x, this.stand.spot.y, at.z);
    return at.setY(Math.abs(ground - this.stand.spot.y) > this.wide * this.scale ? this.stand.spot.y : ground);
  }

  /// Гора запізнюється за опорою й гойдається, поки не вляжеться.
  private sloshBody(seconds: number) {
    const { at, speed, last } = this.slosh;
    const middle = this.lobes.reduce((sum, lobe) => sum.add(lobe.at), new Vector3()).divideScalar(this.lobes.length);
    if (last.distanceTo(middle) > this.wide * this.scale) last.copy(middle);
    at.sub(middle.clone().sub(last).divideScalar(this.scale).multiplyScalar(0.9));
    last.copy(middle);
    for (let left = Math.min(seconds, 0.1); left > 0; left -= 1 / 120) {
      const step = Math.min(left, 1 / 120);
      speed.addScaledVector(at, -90 * step).multiplyScalar(Math.exp(-5.5 * step));
      at.addScaledVector(speed, step);
    }
    at.clampLength(0, this.wide * 0.3);
  }

  private settleBody(seconds: number) {
    const { acts, rig, slosh, clock, stand } = this;
    const limp = acts.read("limp");
    const middle = this.lobes.reduce((sum, lobe) => sum.add(lobe.at), new Vector3()).divideScalar(this.lobes.length).sub(stand.spot).divideScalar(this.scale);
    this.lift += (middle.y - this.lift) * ease(7, seconds);
    const breath = wave(clock * 0.21 + this.seed) * (1 - limp);
    const local = middle.setY(0).applyAxisAngle(UP, -stand.yaw).multiplyScalar(0.5).add(slosh.at.clone().applyAxisAngle(UP, -stand.yaw).setY(0).multiplyScalar(0.4));
    rig.shift.copy(local).setY(this.lift - limp * 0.17 + acts.read("rise") * 0.12);
    rig.swells[this.core] = 1 + breath * 0.022 - acts.read("rise") * 0.05;
    rig.swells[this.top] = 1 - breath * 0.035 + acts.read("bristle") * (0.16 + 0.05 * wave(clock * 3.1));
    this.lobes.forEach(({ bone, flow }, at) => { rig.swells[bone] = 1 + wave(clock * 0.17 + at * 0.37) * 0.05 * (1 - limp) + (flow < 1 ? Math.sin(flow * Math.PI) * 0.16 : 0); });
  }

  /// У спокої відросток дрімає низько; насторожений — підводиться й тягнеться до цілі.
  protected bendArm({ lookAt }: CreatureBearing, seconds: number) {
    const { acts, rig, clock, stand, arm } = this;
    const limp = acts.read("limp");
    const way = lookAt?.clone().sub(stand.spot);
    const wanted = way && limp < 0.1 ? MathUtils.clamp(MathUtils.radToDeg(turnShortly(Math.atan2(way.x, way.z) - stand.yaw)), -70, 70) : wave(clock * 0.06 + this.seed) * 24;
    this.aim += (wanted - this.aim) * ease(3, seconds);
    const calm = (1 - this.alert) * (1 - acts.read("strike"));
    rig.bend(arm[0], 0, this.aim * 0.7);
    arm.forEach((bone, at) => rig.bend(bone, (acts.read("neck") + calm * 34 + limp * 60) / arm.length + wave(clock * 0.24 - at * 0.13) * 4 * (1 - limp), (acts.read("neckYaw") + this.aim * 0.3) / arm.length + wave(clock * 0.17 - at * 0.16 + this.seed) * 6 * (1 - limp)));
    arm.forEach((bone, at) => { rig.swells[bone] = 1 + acts.read("strike") * (at > 2 ? 0.26 : -0.16) + wave(clock * 0.5 - at * 0.2) * 0.03; });
  }

  protected stretchArm() {
    const { acts, rig, arm, core } = this;
    const limp = acts.read("limp");
    const long = 1 + acts.read("strike") * 0.75 - (1 - this.alert) * 0.24 - limp * 0.3;
    arm.forEach((bone, at) => {
      const parent = at ? arm[at - 1] : core;
      rig.spots[bone].copy(rig.rest[bone]).sub(rig.rest[parent]).multiplyScalar(at ? long : 1).applyQuaternion(rig.turns[parent]).add(rig.spots[parent]);
      if (at === 0) rig.spots[bone].y -= (1 - this.alert) * 0.07 + limp * 0.12;
      rig.spots[bone].y = Math.max(rig.spots[bone].y, this.lift + 0.075);
    });
  }

  protected lowerTop() {
    const { acts, rig, slosh, stand, top } = this;
    const limp = acts.read("limp");
    const swing = slosh.at.clone().applyAxisAngle(UP, -stand.yaw);
    rig.spots[top].add(new Vector3(swing.x * 0.6, -limp * 0.19 + acts.read("rise") * 0.12, swing.z * 0.6));
    rig.turns[top].multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), swing.z * 1.1)).multiply(new Quaternion().setFromAxisAngle(new Vector3(0, 0, 1), -swing.x * 1.1));
  }

  private writeLobes() {
    const { rig, stand } = this;
    this.lobes.forEach(({ bone, at }) => {
      rig.spots[bone].copy(at).sub(stand.spot).applyAxisAngle(UP, -stand.yaw).divideScalar(this.scale);
      rig.spots[bone].y += rig.rest[bone].y;
    });
  }
}
