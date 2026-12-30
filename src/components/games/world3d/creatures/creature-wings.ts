import { MathUtils } from "three";
import type { CreatureWing } from "./creature-pack";
import type { CreatureRig } from "./creature-rig";

type Ray = { bone: number; fold: number; lift: number };
type Side = { root: number; rays: Ray[]; roll: number; yaw: number; splay: number; way: 1 | -1 };

/// Крила: у спокої моделі вони розкриті, тож складання — це частка повороту кожної кістки віяла.
export class CreatureWings {
  private readonly sides: Side[];
  private open = 0;
  private roll = 0;
  /// Наскільки крило може опуститися: перетинка осідає розкритою й накриває лежачого, а жорстке перо стирчало б.
  private readonly drape: number;

  constructor(rig: CreatureRig, wings: readonly CreatureWing[]) {
    this.drape = wings[0]?.drape ?? 12;
    this.sides = wings.map(({ roll, yaw, splay = 0, bones }, at) => {
      const folds = new Map(bones.map(({ name, fold }) => [rig.find(name), fold]));
      const armLength = rig.rest[rig.find(bones[0].name)].distanceTo(rig.rest[rig.find(bones[1].name)]);
      const rays = bones.map(({ name, fold, lift = 0 }) => {
        const bone = rig.find(name);
        return { bone, fold: fold - (folds.get(rig.parentOf(bone)) ?? 0), lift: lift * armLength };
      });
      return { root: rig.find(bones[0].name), rays, roll, yaw, splay, way: at ? -1 : 1 };
    });
  }

  /// open — частка розкриття, flap — помах у градусах угору.
  step(open: number, flap: number, seconds: number) {
    const share = 1 - Math.exp(-11 * seconds);
    const drop = Math.max(flap, -this.drape);
    this.open += (MathUtils.clamp(Math.max(open, Math.min(0.5, -drop / 250)), 0, 1) - this.open) * share;
    this.roll += (drop - this.roll) * share;
  }

  write(rig: CreatureRig) {
    const { open, roll } = this;
    // Спершу крило відходить від тіла, далі розкривається віяло.
    const [away, fan] = [MathUtils.smoothstep(open, 0, 0.7), MathUtils.smoothstep(open, 0.08, 1)];
    for (const side of this.sides) {
      rig.bend(side.root, 0, 0, side.way * (side.roll * (1 - away) + roll * away));
      rig.bend(side.root, side.splay * (1 - away), side.way * side.yaw * (1 - away));
      for (const ray of side.rays) {
        rig.bend(ray.bone, 0, side.way * ray.fold * (1 - fan));
        rig.shifts[ray.bone].y = ray.lift * (1 - fan);
      }
    }
  }
}
