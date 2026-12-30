import { MathUtils, Vector3 } from "three";
import { turnShortly, type FindGround } from "../motion/foot-planter";
import type { CreatureBearing } from "./body-motion";
import type { CreatureRig } from "./creature-rig";
import { OozeMotion } from "./ooze-motion";

const ease = (rate: number, seconds: number) => 1 - Math.exp(-rate * seconds);

/// Калюжа перетікає, як слиз, а над нею корчиться торс: голова стежить за ціллю, руки тягнуться й гребуть.
export class LemureMotion extends OozeMotion {
  private readonly head: number;
  private readonly jaw: number;
  private readonly limbs: number[][];

  constructor(rig: CreatureRig, scale: number, findGround: FindGround, seed: number) {
    super(rig, scale, findGround, seed);
    [this.head, this.jaw] = ["head", "jaw"].map(rig.find);
    this.limbs = (rig.facts.arms ?? []).map((names) => names.map(rig.find));
  }

  protected bendArm({ lookAt }: CreatureBearing, seconds: number) {
    const { acts, rig, clock, stand, seed, top } = this;
    const limp = acts.read("limp"), life = 1 - limp, strike = acts.read("strike"), reach = this.alert * life;
    const way = lookAt?.clone().sub(stand.spot);
    const wanted = way && limp < 0.1 ? MathUtils.clamp(MathUtils.radToDeg(turnShortly(Math.atan2(way.x, way.z) - stand.yaw)), -60, 60) : Math.sin(clock * 0.4 + seed * 5) * 22;
    this.aim += (wanted - this.aim) * ease(3, seconds);
    rig.bend(top, Math.sin(clock * 1.1 + seed * 6) * 6 * life + limp * 58 - strike * 6 + reach * 6, this.aim * 0.35, Math.cos(clock * 0.7) * 7 * life + limp * 14);
    rig.bend(this.head, Math.sin(clock * 1.7) * 7 * life - strike * 10 + limp * 26, this.aim * 0.65, Math.sin(clock * 0.9 + seed) * 11 * life);
    rig.bend(this.jaw, (Math.sin(clock * 2.3) + 1) * 4 * life + strike * 20 + limp * 8);
    this.limbs.forEach(([upper, fore], side) => {
      const grope = Math.sin(clock * (1.3 + reach * 0.6) + side * 2.6 + seed);
      rig.bend(upper, grope * 11 * life - reach * 10 + strike * (side ? 26 : 62) + limp * 40, 0, (side ? -1 : 1) * (Math.cos(clock + side) * 7 * life - limp * 30));
      rig.bend(fore, Math.cos(clock * 1.6 + side * 1.4) * 12 * life + strike * 30 + limp * 24);
    });
  }

  protected stretchArm() {
    const limp = this.acts.read("limp");
    if (limp <= 0) return;
    for (const [upper, fore, hand] of this.limbs) {
      this.rig.lower(upper, fore, 0.06, limp);
      this.rig.lower(fore, hand, 0.04, limp);
    }
  }

  protected lowerTop() {}
}
