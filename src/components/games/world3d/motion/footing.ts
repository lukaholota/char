import { Vector3 } from "three";
import { turnShortly, type FindGround, type Stand } from "./foot-planter";

const TURN = { rate: 9, limit: 3.6, push: 30 };
const HEIGHT_RATE = 14;
const PROBES = [-0.32, -0.12, 0.12, 0.32];

/// Де тіло насправді: гра ставить героя сходинками й повертає миттєво, тіло — плавно.
export class Footing {
  private yaw: number | null = null;
  private turning = 0;
  private height = 0;

  constructor(private readonly findGround: FindGround) {}

  forget() {
    this.yaw = null;
    this.turning = 0;
  }

  /// hold — наскільки героя тримає земля: у повітрі висоту задає сам шлях, а відпускає вона поступово, бо на схилі згладжена висота від нього відстає.
  stand({ spot, yaw, speed }: Stand & { speed: number }, hold: number, seconds: number): Stand {
    if (this.yaw === null) [this.yaw, this.height] = [yaw, spot.y];
    this.turn(yaw, seconds);
    const goal = speed > 0.05 && hold === 1 ? this.findSlope(spot, speed / HEIGHT_RATE) : spot.y;
    this.height += (goal - this.height) * (1 - Math.min((1 - (1 - hold) ** 2) ** (seconds * 60), Math.exp(-HEIGHT_RATE * seconds)));
    return { spot: new Vector3(spot.x, this.height, spot.z), yaw: this.yaw };
  }

  /// Поворот розганяється й гальмує, тож стопи встигають переступити.
  private turn(yaw: number, seconds: number) {
    const left = turnShortly(yaw - this.yaw!);
    const wanted = Math.sign(left) * Math.min(TURN.limit, Math.abs(left) * TURN.rate);
    this.turning += Math.max(-TURN.push * seconds, Math.min(TURN.push * seconds, wanted - this.turning));
    this.yaw! += Math.abs(this.turning * seconds) > Math.abs(left) ? left : this.turning * seconds;
  }

  /// Середня висота підлоги вздовж руху: сходи для таза — пандус. lead — шлях, на який згладжена висота відстає.
  private findSlope({ x, y, z }: Vector3, lead: number) {
    const [aside, along] = [Math.sin(this.yaw!), Math.cos(this.yaw!)];
    return PROBES.reduce((sum, far) => sum + this.findGround(x + aside * (far + lead), y, z + along * (far + lead)), 0) / PROBES.length;
  }
}
