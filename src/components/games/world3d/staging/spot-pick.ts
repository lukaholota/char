import type { Body } from "@/rules/world3d/space";
import { findDistanceMm, type Vec3Mm } from "@/rules/world3d/units";
import type { CrewActor } from "../actors/actor-crew";
import type { ScreenSpot } from "../session/world-picker";
import { PickTool } from "./pick-tool";

/// distanceMm null — місця ще не обрано.
export type SpotCard = { distanceMm: number | null; riseMm: number; problem: string | null };

const STEP_MM = 1524;
const CURSOR_REACH_MM = 2600;
const SAME_SPOT_MM = 500;
const SIDES: Record<string, readonly [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

/// Точка, де стане тіло: герой після перенесення чи прикликана істота.
export abstract class SpotPick extends PickTool<SpotCard> {
  private asked: Vec3Mm | null = null;
  protected goal: Vec3Mm | null = null;

  protected abstract findBody(actor: CrewActor): Body;
  protected abstract judge(actor: CrewActor, asked: Vec3Mm): { at: Vec3Mm; problem: string | null };

  /// Другий дотик до того самого місця підтверджує, як і для ходьби.
  tap(spot: ScreenSpot): boolean {
    const { picker, readSize } = this.kit.context;
    const ground = picker.listAll(spot, readSize()).find((picked) => picked.kind === "ground");
    if (!ground) return true;
    if (this.goal && this.asked && findDistanceMm(this.asked, ground.at) < SAME_SPOT_MM) void this.confirm();
    else this.aimAt(ground.at);
    return true;
  }

  refresh() {
    const actor = this.findActor();
    if (!actor) return;
    const body = this.findBody(actor);
    this.goal = null;
    if (!this.asked) {
      this.showGhost(actor, body, null);
      return this.kit.onCard({ distanceMm: null, riseMm: 0, problem: null });
    }
    const from = actor.view.at;
    const { at, problem } = this.judge(actor, this.asked);
    if (!problem) this.goal = at;
    this.showGhost(actor, body, problem ? null : at);
    this.kit.onCard({ distanceMm: findDistanceMm(from, at), riseMm: at[1] - from[1], problem });
  }

  protected steer(code: string): boolean {
    const actor = this.findActor();
    const side = SIDES[code];
    if (!side || !actor) return false;
    const { stage } = this.kit.context;
    const [sin, cos] = [Math.sin(stage.rig.want.yaw), Math.cos(stage.rig.want.yaw)];
    const [x, y, z] = this.asked ?? actor.view.at;
    const next: Vec3Mm = [Math.round(x + (side[0] * cos + side[1] * sin) * STEP_MM), y, Math.round(z + (-side[0] * sin + side[1] * cos) * STEP_MM)];
    const surface = stage.space.findSurfaceNear(next, CURSOR_REACH_MM);
    if (surface) this.aimAt([next[0], Math.round(surface.y), next[2]]);
    return true;
  }

  private aimAt(at: Vec3Mm) {
    this.asked = at;
    this.refresh();
  }
}
