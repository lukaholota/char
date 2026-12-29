import { Quaternion, Vector3 } from "three";
import type { WorldMoveMode } from "@/rules/world3d/path";
import { turnShortly, type FindGround, type Stand } from "./foot-planter";

const TURN = { rate: 9, limit: 3.6, winding: 8, push: 30 };
/// На ходу тіло розвертається швидше, коли до напрямку лишається понад from радіан, а з to — найшвидше; повна прудкість — від speed м/с. Інакше після розвороту на 180° герой пів секунди біжить боком.
const TURN_ON_THE_GO = { from: 0.8, to: 1.8, speed: 3 };
const HEIGHT_RATE = 14;
const PROBES = [-0.32, -0.12, 0.12, 0.32];
/// Під лежачим землю міряють на стільки метрів уздовж і впоперек тіла. Крутіше за most він не лежить; де середина на uneven метрів не на одній лінії з краями, там обрив, а не схил. Міряють раз на every секунд: решту згладжує сам нахил.
const LYING = { along: 0.5, aside: 0.25, most: 0.8, uneven: 0.2, rate: 10, every: 0.1 };
const UP = new Vector3(0, 1, 0);

/// Де тіло насправді: гра ставить героя сходинками й повертає миттєво, тіло — плавно.
export class Footing {
  private yaw: number | null = null;
  private turning = 0;
  private height = 0;
  private tilt: Quaternion | null = null;
  private slope = { turn: new Quaternion(), age: 0 };

  constructor(private readonly findGround: FindGround) {}

  forget() {
    this.yaw = null;
    this.turning = 0;
    this.tilt = null;
  }

  /// hold — наскільки героя тримає земля: у повітрі висоту задає сам шлях, а відпускає вона поступово, бо на схилі згладжена висота від нього відстає.
  stand({ spot, yaw, speed, stride, way = "walk" }: Stand & { speed: number; stride?: number; way?: WorldMoveMode }, hold: number, seconds: number): Stand {
    if (this.yaw === null) [this.yaw, this.height] = [yaw, spot.y];
    this.turn(yaw, stride ? TURN.winding : this.findTurnLimit(yaw, way === "walk" ? speed : 0), seconds);
    const goal = speed > 0.05 && hold === 1 ? this.findSlope(spot, speed / HEIGHT_RATE) : spot.y;
    this.height += (goal - this.height) * (1 - Math.min((1 - (1 - hold) ** 2) ** (seconds * 60), Math.exp(-HEIGHT_RATE * seconds)));
    return { spot: new Vector3(spot.x, this.height, spot.z), yaw: this.yaw };
  }

  /// Як земля нахиляє того, хто на ній лежить, у його власних осях; share — наскільки він уже лежить.
  tiltLying(stand: Stand, share: number, seconds: number): Quaternion {
    if (!share) this.tilt = null;
    if (!share) return new Quaternion();
    this.slope.age += seconds;
    if (!this.tilt || this.slope.age >= LYING.every) this.slope = { turn: this.findLyingTilt(stand), age: 0 };
    this.tilt = this.tilt?.slerp(this.slope.turn, 1 - Math.exp(-LYING.rate * seconds)) ?? this.slope.turn.clone();
    return new Quaternion().slerp(this.tilt, share);
  }

  private findLyingTilt({ spot, yaw }: Stand): Quaternion {
    const [sin, cos] = [Math.sin(yaw), Math.cos(yaw)];
    const measure = (x: number, z: number) => this.findGround(spot.x + x * cos + z * sin, spot.y, spot.z - x * sin + z * cos);
    const middle = measure(0, 0);
    const findRise = (x: number, z: number) => {
      const [far, near] = [measure(x, z), measure(-x, -z)];
      return Math.abs(middle - (far + near) / 2) > LYING.uneven ? 0 : (far - near) / (2 * (x + z));
    };
    const normal = new Vector3(-findRise(LYING.aside, 0), 0, -findRise(0, LYING.along)).clampLength(0, LYING.most).setY(1).normalize();
    return new Quaternion().setFromUnitVectors(UP, normal);
  }

  private findTurnLimit(yaw: number, speed: number) {
    const { from, to, speed: full } = TURN_ON_THE_GO;
    const share = (Math.abs(turnShortly(yaw - this.yaw!)) - from) / (to - from);
    return TURN.limit + (TURN.winding - TURN.limit) * Math.max(0, Math.min(1, share)) * Math.min(1, speed / full);
  }

  /// Поворот розганяється й гальмує, тож стопи встигають переступити.
  private turn(yaw: number, limit: number, seconds: number) {
    const left = turnShortly(yaw - this.yaw!);
    const wanted = Math.sign(left) * Math.min(limit, Math.abs(left) * TURN.rate);
    this.turning += Math.max(-TURN.push * seconds, Math.min(TURN.push * seconds, wanted - this.turning));
    this.yaw! += Math.abs(this.turning * seconds) > Math.abs(left) ? left : this.turning * seconds;
  }

  /// Середня висота підлоги вздовж руху: сходи для таза — пандус. lead — шлях, на який згладжена висота відстає.
  private findSlope({ x, y, z }: Vector3, lead: number) {
    const [aside, along] = [Math.sin(this.yaw!), Math.cos(this.yaw!)];
    return PROBES.reduce((sum, far) => sum + this.findGround(x + aside * (far + lead), y, z + along * (far + lead)), 0) / PROBES.length;
  }
}
