import { Quaternion, Vector3 } from "three";
import type { HeroRig } from "../motion/hero-rig";

const [ASIDE, AHEAD] = [new Vector3(1, 0, 0), new Vector3(0, 0, 1)];
const CREEPING = [
  ["spine_01", ASIDE, 0.14], ["spine_03", ASIDE, 0.22], ["neck_01", ASIDE, 0.14], ["head", ASIDE, -0.46],
  ["upperarm_l", ASIDE, -0.24], ["upperarm_r", ASIDE, -0.24], ["lowerarm_l", ASIDE, -0.36], ["lowerarm_r", ASIDE, -0.36],
] as const;
/// Повороти в радіанах, по черзі від хребта. Мрець: горб, голова набік, руки звисають уперед.
/// Вовкулака: горб наперед, морда дивиться на здобич, руки розведені й напоготові.
/// Гоблін: крадеться, пригнувшись і витягнувши шию. Скелет: осів і дивиться спідлоба.
/// Громило: голова нижче плечей, лікті нарозліт.
const STOOPS = { grave: [
  ["spine_01", ASIDE, 0.2], ["spine_03", ASIDE, 0.2], ["neck_01", ASIDE, 0.16], ["head", ASIDE, -0.24], ["head", AHEAD, 0.26],
  ["clavicle_l", AHEAD, -0.16], ["upperarm_l", ASIDE, -0.72], ["upperarm_r", ASIDE, -0.46], ["lowerarm_l", ASIDE, -0.3],
], beast: [
  ["spine_01", ASIDE, 0.18], ["spine_03", ASIDE, 0.26], ["neck_01", ASIDE, 0.12], ["head", ASIDE, -0.32],
  ["upperarm_l", ASIDE, -0.42], ["upperarm_r", ASIDE, -0.42], ["lowerarm_l", ASIDE, -0.5], ["lowerarm_r", ASIDE, -0.5],
], bones: [
  ["spine_01", ASIDE, 0.1], ["spine_03", ASIDE, 0.18], ["neck_01", ASIDE, 0.14], ["head", ASIDE, -0.3], ["head", AHEAD, 0.1],
  ["upperarm_l", ASIDE, -0.2], ["upperarm_r", ASIDE, -0.14], ["lowerarm_l", ASIDE, -0.34], ["lowerarm_r", ASIDE, -0.26],
], brute: [
  ["spine_01", ASIDE, 0.16], ["spine_03", ASIDE, 0.3], ["neck_01", ASIDE, 0.3], ["head", ASIDE, -0.56],
  ["upperarm_l", AHEAD, 0.16], ["upperarm_r", AHEAD, -0.16], ["lowerarm_l", ASIDE, -0.22], ["lowerarm_r", ASIDE, -0.22],
], goblin: CREEPING, kobold: CREEPING } as const;

export class Stoop {
  private readonly pelvis: number;
  private readonly turn = new Quaternion();

  constructor(private readonly rig: HeroRig, private readonly kind: keyof typeof STOOPS) {
    this.pelvis = rig.findBone("pelvis");
  }

  /// Лежачому згинатися нікуди: що нижче таз, то менший горб.
  update() {
    const { rig, pelvis, turn } = this;
    const upright = Math.max(0, Math.min(1, (rig.spots[pelvis].y / rig.findRest("pelvis").y - 0.55) / 0.3));
    if (!upright) return;
    for (const [bone, axis, angle] of STOOPS[this.kind]) rig.turnBranch(bone, turn.setFromAxisAngle(axis, angle * upright));
  }
}
