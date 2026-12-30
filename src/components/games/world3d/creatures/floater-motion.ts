import { MathUtils, Quaternion, Vector3 } from "three";
import { turnShortly, type Stand } from "../motion/foot-planter";
import type { ActName } from "../motion/hero-motion";
import type { BodyMotion, CreatureBearing } from "./body-motion";
import { ActPlayer, findAct } from "./creature-acts";
import type { CreatureRig } from "./creature-rig";

const UP = new Vector3(0, 1, 0);
const ease = (rate: number, seconds: number) => 1 - Math.exp(-rate * seconds);
/// Висота середини тіла, коли куля лежить боком на землі.
const LYING = 0.5;
const EYE_REACH = MathUtils.degToRad(48);

type Stalk = { bones: number[]; azimuth: number; gaze: Vector3; phase: number };

/// Летюча куля: висить і погойдується, стебла ворушаться кожне по-своєму й зводять очі на ціль, убита падає й обвисає.
export class FloaterMotion implements BodyMotion {
  readonly acts = new ActPlayer();
  readonly stand: Stand = { spot: new Vector3(), yaw: 0 };
  private readonly core: number;
  private readonly jaw: number;
  private readonly eye: number;
  private readonly stalks: Stalk[];
  private readonly tendrils: number[][];
  private readonly look = { yaw: 0, pitch: 0 };
  private alert = 0;
  private isPlaced = false;
  private clock: number;

  constructor(private readonly rig: CreatureRig, private readonly scale: number, private readonly seed: number) {
    const { facts, rest, find } = rig;
    [this.core, this.jaw, this.eye] = ["core", "jaw", "eye"].map(find);
    this.stalks = (facts.stalks ?? []).map((names, at) => {
      const bones = names.map(find);
      const out = rest[bones[bones.length - 1]].clone().sub(rest[this.core]).setY(0);
      const azimuth = MathUtils.radToDeg(Math.atan2(out.x, out.z));
      return { bones, azimuth, gaze: out.normalize().add(new Vector3(0, 0.05, 1.1)).normalize(), phase: seed * 6.3 + at * 2.4 };
    });
    this.tendrils = (facts.arms ?? []).map((names) => names.map(find));
    this.clock = seed * 6.1;
  }

  get floor() {
    return this.acts.read("limp") > 0.5 ? this.stand.spot.y : undefined;
  }

  play(name: ActName, isInstant = false) {
    return this.acts.play(findAct("floater", name), isInstant);
  }

  forget() {
    this.isPlaced = false;
  }

  update(bearing: CreatureBearing, seconds: number) {
    this.clock += seconds;
    this.acts.step(seconds);
    this.alert += (Number(bearing.isAlert) - this.alert) * ease(3, seconds);
    this.moveStand(bearing, seconds);
    const target = bearing.lookAt && this.findLocal(bearing.lookAt);
    this.rig.clear();
    this.floatBody(target, seconds);
    this.chewJaw();
    this.writheStalks();
    this.swayTendrils();
    this.rig.solve();
    this.fixEyes(target);
    this.droop();
  }

  private moveStand({ spot, yaw }: CreatureBearing, seconds: number) {
    this.stand.yaw += turnShortly(yaw - this.stand.yaw) * (this.isPlaced ? ease(3, seconds) : 1);
    this.stand.spot.copy(spot).add(new Vector3(this.acts.read("side"), 0, this.acts.read("ahead")).multiplyScalar(this.scale).applyAxisAngle(UP, this.stand.yaw));
    this.isPlaced = true;
  }

  private findLocal(at: Vector3) {
    return at.clone().sub(this.stand.spot).applyAxisAngle(UP, -this.stand.yaw).divideScalar(this.scale);
  }

  /// Тіло довертає до цілі лише частину кута: решту добирає саме око.
  private floatBody(target: Vector3 | null, seconds: number) {
    const { acts, rig, clock, core, seed } = this;
    const limp = acts.read("limp"), life = 1 - limp;
    const way = target && target.clone().sub(rig.rest[core]);
    const yaw = way ? MathUtils.clamp(MathUtils.radToDeg(Math.atan2(way.x, way.z)), -55, 55) : Math.sin(clock * 0.31 + seed * 5) * 12;
    const pitch = way ? MathUtils.clamp(MathUtils.radToDeg(-Math.atan2(way.y, Math.hypot(way.x, way.z))), -24, 30) : Math.sin(clock * 0.23) * 4;
    this.look.yaw += (yaw * life - this.look.yaw) * ease(2.5, seconds);
    this.look.pitch += (pitch * life - this.look.pitch) * ease(2.5, seconds);
    const rest = rig.rest[core].y;
    rig.shift.set(0, (Math.sin(clock * 1.5) * 0.035 + acts.read("rise")) * life - limp * (rest - LYING), 0);
    rig.bend(core, this.look.pitch * 0.65 + acts.read("pitch"), this.look.yaw * 0.65 + acts.read("yaw"), acts.read("roll") + Math.sin(clock * 0.8 + seed) * 2.5 * life);
    rig.bend(this.eye, this.look.pitch * 0.35 * life, this.look.yaw * 0.35 * life);
    rig.swells[this.eye] = 1 + acts.read("strike") * 0.07;
  }

  private chewJaw() {
    const { acts, rig, clock } = this;
    const life = 1 - acts.read("limp");
    rig.bend(this.jaw, acts.read("jaw") * 26 - 3 + Math.sin(clock * 1.1) * 3 * life);
  }

  /// Згин стебла рахується в його власній площині: додатний pitch відхиляє назовні й донизу.
  private writheStalks() {
    const { acts, rig, clock, alert } = this;
    const life = 1 - acts.read("limp"), strike = acts.read("strike"), flinch = acts.read("bristle");
    const pace = 1 + alert * 0.5 + strike;
    for (const { bones, azimuth, phase } of this.stalks) {
      bones.slice(0, 3).forEach((bone, at) => {
        const wave = Math.sin(clock * 1.15 * pace + phase - at * 0.9), swing = Math.sin(clock * 0.83 * pace + phase * 1.7 - at * 0.7);
        rig.bend(bone, 0, azimuth - azimuth * 0.16 * strike);
        rig.bend(bone, (wave * (4 + at * 3) + Math.sin(phase) * 3) * life * (1 - strike * 0.6) + strike * 9 - flinch * 16 + (1 - life) * 34, 0);
        rig.bend(bone, 0, -azimuth + swing * (5 + at * 3) * life * (1 - strike * 0.6));
      });
    }
  }

  private swayTendrils() {
    const { acts, rig, clock } = this;
    const life = 1 - acts.read("limp");
    this.tendrils.forEach((bones, index) => bones.slice(0, 2).forEach((bone, at) => {
      const wave = Math.sin(clock * 1.4 + index * 1.9 - at * 1.1);
      rig.bend(bone, wave * 9 * life - acts.read("ahead") * 30, 0, Math.cos(clock * 1.1 + index * 2.7 - at) * 8 * life);
    }));
  }

  /// Зіниці на стеблах знаходять ціль самі, навіть коли стебло гойдається.
  private fixEyes(target: Vector3 | null) {
    const limp = this.acts.read("limp");
    if (!target || limp > 0.5) return;
    for (const { bones, gaze } of this.stalks) {
      const tip = bones[bones.length - 1];
      const now = gaze.clone().applyQuaternion(this.rig.turns[tip]);
      const wanted = target.clone().sub(this.rig.spots[tip]).normalize();
      const angle = now.angleTo(wanted);
      const share = angle > 1e-3 ? Math.min(1, EYE_REACH / angle) * (0.5 + this.alert * 0.5) * (1 - limp * 2) : 0;
      this.rig.turns[tip].premultiply(new Quaternion().setFromUnitVectors(now, wanted).slerp(new Quaternion(), 1 - share));
    }
  }

  private droop() {
    const limp = this.acts.read("limp");
    if (limp <= 0) return;
    for (const chain of this.tendrils) {
      for (let at = 0; at < chain.length - 1; at += 1) this.rig.lower(chain[at], chain[at + 1], 0.05, limp);
    }
  }
}
