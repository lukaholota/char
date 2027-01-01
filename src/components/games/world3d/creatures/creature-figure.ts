import { Color, Group, type Vector3 } from "three";
import { EMOTES } from "@/rules/world3d/emotes";
import type { CreatureDyes } from "@/rules/world3d/creatures/creature-dyes";
import type { ActorFigure, FigureBearing } from "../actors/actor-figure";
import type { FindGround } from "../motion/foot-planter";
import type { ActName } from "../motion/hero-motion";
import type { BodyMotion } from "./body-motion";
import { CreatureMotion } from "./creature-motion";
import { FloaterMotion } from "./floater-motion";
import { LemureMotion } from "./lemure-motion";
import { OozeMotion } from "./ooze-motion";
import { SerpentMotion } from "./serpent-motion";
import { CreatureRig, placeCreature } from "./creature-rig";
import type { Detail } from "./creature-pack";
import type { Herd, Member } from "./herd";

export type CreatureLook = { scale: number; dyes: CreatureDyes };
/// Далі від цих меж деталізація падає; запас не дає моделі миготіти.
const SWITCH = { high: [{ upTo: 8, detail: 0 }, { upTo: 22, detail: 1 }], light: [{ upTo: 13, detail: 1 }] } as const;
const SWITCH_MARGIN = 1.12;
const NO_FLOOR = -1e4;
const NO_GLOW = new Color(0);

/// Одна істота в загальному стаді своєї моделі. root порожній: сітку малює стадо, а тут — рух, вигляд і видимість.
export class CreatureFigure implements ActorFigure {
  readonly root = new Group();
  readonly height: number;
  readonly motion: BodyMotion;
  private readonly rig: CreatureRig;
  private readonly member: Member;
  private readonly steps;
  private isDown = false;
  private isAlert = false;
  private isShown = false;
  private isEmoting = false;

  constructor(private readonly herd: Herd, private readonly look: CreatureLook, findGround: FindGround, private readonly seed: number, quality: "high" | "light", private readonly onLeave: () => void) {
    const { facts } = herd.mold;
    this.rig = new CreatureRig(facts);
    this.motion = createMotion(this.rig, look.scale, findGround, seed);
    this.height = facts.height * look.scale;
    this.steps = SWITCH[quality];
    this.member = herd.join(() => this.isShown && this.root.visible);
    this.member.reach = facts.height * look.scale * 2;
    this.writeDyes();
    this.glow(NO_GLOW);
  }

  update({ spot, yaw, speed, lookAt, camera }: FigureBearing, wind: Vector3, seconds: number) {
    if (speed >= 0.05 && this.isEmoting) this.stopEmote();
    this.motion.update({ spot, yaw, lookAt: this.isDown ? null : lookAt, isAlert: this.isAlert && !this.isDown }, seconds);
    this.member.spot.copy(spot);
    this.member.detail = this.pickDetail(camera.distanceTo(spot) / Math.max(1, this.height / 1.4));
    this.rig.write(this.herd.rows, this.rowAt, placeCreature(this.motion.stand.spot, this.motion.stand.yaw, this.look.scale).premultiply(this.root.matrixWorld));
    this.writeMood();
    this.isShown = true;
  }

  takeFootfalls = () => this.motion.takeFootfalls?.();

  play(act: ActName) {
    if (this.isDown) return 0;
    this.isEmoting = EMOTES.some((emote) => emote.act === act);
    return this.motion.play(act);
  }

  setDown(isDown: boolean, isInstant: boolean) {
    if (isDown === this.isDown) return;
    this.isDown = isDown;
    this.isEmoting = false;
    this.motion.play(isDown ? "fall" : "rise", isInstant);
  }

  setProne(isProne: boolean, isInstant: boolean) {
    this.motion.setProne?.(isProne, isInstant);
  }

  setAlert(isAlert: boolean) {
    this.isAlert = isAlert;
  }

  glow({ r, g, b }: Color) {
    this.herd.rows.set([r, g, b, 0], this.rowAt + this.rig.rest.length * 12 + 32);
  }

  jumpTo() {
    this.motion.forget();
  }

  dispose() {
    this.herd.leave(this.member);
    this.root.removeFromParent();
    this.onLeave();
  }

  private stopEmote() {
    this.isEmoting = false;
    this.motion.acts.stop();
  }

  private get rowAt() {
    return this.member.row * this.herd.width * 4;
  }

  private writeDyes() {
    const { main, pale, dark, warm, eye, leather, horn, glow, gloss, rot = 0 } = this.look.dyes;
    const tone = this.seed % 1;
    const at = this.rowAt + this.rig.rest.length * 12;
    const put = (slot: number, dye: string, extra: number, spread = 0) => {
      const { r, g, b } = new Color(dye).multiplyScalar(1 + (tone - 0.5) * spread);
      this.herd.rows.set([r, g, b, extra], at + slot * 4);
    };
    put(0, main, rot, 0.3);
    put(1, pale, 0, 0.16);
    put(2, dark, 0, 0.3);
    put(3, warm, 0, 0.3);
    put(4, eye, glow);
    put(5, leather, 0.85 - gloss * 0.6);
    put(6, horn, this.look.dyes.mesh ?? 26);
  }

  private writeMood() {
    this.herd.rows.set([this.motion.acts.read("bristle"), this.seed, this.motion.floor ?? NO_FLOOR, this.look.scale * this.rig.facts.unit], this.rowAt + this.rig.rest.length * 12 + 28);
  }

  private pickDetail(distance: number): Detail {
    const pick = (margin: number): Detail => this.steps.find(({ upTo }) => distance < upTo * margin)?.detail ?? 2;
    const [near, far] = [pick(SWITCH_MARGIN), pick(1 / SWITCH_MARGIN)];
    const { detail } = this.member;
    return detail === near || detail === far ? detail : near;
  }
}

export function createMotion(rig: CreatureRig, scale: number, findGround: FindGround, seed: number): BodyMotion {
  const { family, arms } = rig.facts;
  if (family === "floater") return new FloaterMotion(rig, scale, seed);
  const Motion = family === "serpent" ? SerpentMotion : family === "ooze" ? (arms ? LemureMotion : OozeMotion) : CreatureMotion;
  return new Motion(rig, scale, findGround, seed);
}
