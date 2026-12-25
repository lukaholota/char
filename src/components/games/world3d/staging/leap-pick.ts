import { findActorBody, findEyePoint } from "@/rules/world3d/actor-body";
import { checkTeleport } from "@/rules/world3d/movement/place";
import { BLOCKS_SIGHT } from "@/rules/world3d/solids";
import type { SpellSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { findDistanceMm, toMm, type Vec3Mm } from "@/rules/world3d/units";
import { isBodyInSight } from "@/rules/world3d/volumes";
import { toRef } from "../session/world-hands";
import type { ScreenSpot } from "../session/world-picker";
import type { WorldOrder } from "../session/world-sync";
import { PickTool, type PickKit } from "./pick-tool";

/// distanceMm null — місця ще не обрано.
export type LeapCard = { distanceMm: number | null; riseMm: number; problem: string | null };

const STEP_MM = 1524;
const CURSOR_REACH_MM = 2600;
const SAME_SPOT_MM = 500;
const SIDES: Record<string, readonly [number, number]> = { ArrowRight: [1, 0], ArrowLeft: [-1, 0], ArrowDown: [0, 1], ArrowUp: [0, -1] };

export class LeapPick extends PickTool<LeapCard> {
  private asked: Vec3Mm | null = null;
  private goal: Vec3Mm | null = null;

  constructor(kit: PickKit<LeapCard>, private readonly profile: SpellSpatialProfile) {
    super(kit);
  }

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
    const body = findActorBody(actor.view.size);
    const { asked } = this;
    this.goal = null;
    if (!asked) {
      this.showGhost(actor, body, null);
      return this.kit.onCard({ distanceMm: null, riseMm: 0, problem: null });
    }
    const { space } = this.kit.context.stage;
    const from = actor.view.at;
    const check = checkTeleport(space, from, asked, body, toMm(this.profile.rangeFeet), this.listObstacles(actor));
    const at = check.ok ? check.place.at : asked;
    const isHidden = this.profile.blockedBy.includes("sight") && !isBodyInSight(space, findEyePoint(from, body), { at, body }, BLOCKS_SIGHT);
    const problem = !check.ok ? (check.reason === "out_of_range" ? `Задалеко: дальність ${this.profile.rangeFeet} фт` : "Там не стати") : isHidden ? "Цього місця не видно" : null;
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

  protected buildOrder(): WorldOrder | null {
    return this.goal && { kind: "teleport", actor: toRef(this.kit.actorKey), goal: [...this.goal], spell: this.profile.key };
  }

  private aimAt(at: Vec3Mm) {
    this.asked = at;
    this.refresh();
  }
}
