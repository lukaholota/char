import type { Vec3Mm } from "@/rules/world3d/units";
import { GroupGhosts, type Standing } from "../group-ghosts";
import type { PointerTool, WorldContext } from "../session/world-extension";
import type { ScreenSpot } from "../session/world-picker";

const STEP_MM = 1524;
const REACH_MM = 2600;
const MARK = { radius: 380, height: 300 };
const SIDES: Record<string, [number, number]> = { ArrowUp: [0, -1], ArrowDown: [0, 1], ArrowLeft: [-1, 0], ArrowRight: [1, 0] };

type Kit = Pick<WorldContext, "stage" | "picker" | "readSize" | "wake">;

type ListMarks = (at: Vec3Mm) => readonly Standing[];
const markPoint: ListMarks = (at) => [{ at, body: MARK }];

/// Місце для речі: дотик або стрілки пересувають кільце, а кладе її кнопка панелі.
export class LootSpot implements PointerTool {
  private readonly ghosts = new GroupGhosts();
  private at: Vec3Mm | null = null;

  constructor(private readonly kit: Kit, private readonly onSpot: (at: Vec3Mm) => void, private listMarks: ListMarks = markPoint) {
    kit.stage.scene.add(this.ghosts.root);
    const { width, height } = kit.readSize();
    this.tap({ x: width / 2, y: height / 2 });
  }

  /// Та сама точка, інший обрис: збірку змінили або повернули.
  outline(listMarks: ListMarks) {
    this.listMarks = listMarks;
    if (this.at) this.show(this.at);
  }

  tap(spot: ScreenSpot): boolean {
    const at = this.kit.picker.findGround(spot, this.kit.readSize());
    if (at) this.show(at);
    return true;
  }

  menu = (spot: ScreenSpot) => this.tap(spot);
  hover = () => true;
  dragStart = () => false;
  dragMove = () => undefined;
  dragEnd = () => undefined;

  press(code: string): boolean {
    const side = SIDES[code];
    if (!side || !this.at) return false;
    const { rig, space } = this.kit.stage;
    const [sin, cos] = [Math.sin(rig.want.yaw), Math.cos(rig.want.yaw)];
    const [x, z] = [this.at[0] + (side[0] * cos + side[1] * sin) * STEP_MM, this.at[2] + (-side[0] * sin + side[1] * cos) * STEP_MM];
    const surface = space.findSurfaceNear([x, this.at[1], z], REACH_MM);
    if (surface) this.show([Math.round(x), Math.round(surface.y), Math.round(z)]);
    return true;
  }

  dispose() {
    this.ghosts.dispose();
    this.kit.wake();
  }

  private show(at: Vec3Mm) {
    this.at = at;
    this.ghosts.show(this.listMarks(at), []);
    this.onSpot(at);
    this.kit.wake();
  }
}
