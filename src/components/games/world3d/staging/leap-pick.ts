import { findActorBody, findEyePoint } from "@/rules/world3d/actor-body";
import { checkTeleport } from "@/rules/world3d/movement/place";
import { BLOCKS_SIGHT } from "@/rules/world3d/solids";
import type { SpellSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import { toMm, type Vec3Mm } from "@/rules/world3d/units";
import { isBodyInSight } from "@/rules/world3d/volumes";
import type { CrewActor } from "../actors/actor-crew";
import { toRef } from "../session/world-hands";
import type { WorldOrder } from "../session/world-sync";
import type { PickKit } from "./pick-tool";
import { SpotPick, type SpotCard } from "./spot-pick";

export class LeapPick extends SpotPick {
  constructor(kit: PickKit<SpotCard>, private readonly profile: SpellSpatialProfile) {
    super(kit);
  }

  protected findBody = (actor: CrewActor) => findActorBody(actor.view.size);

  protected judge(actor: CrewActor, asked: Vec3Mm) {
    const { space } = this.kit.context.stage;
    const from = actor.view.at;
    const body = this.findBody(actor);
    const check = checkTeleport(space, from, asked, body, toMm(this.profile.rangeFeet), this.listObstacles(actor));
    const at = check.ok ? check.place.at : asked;
    const isHidden = this.profile.blockedBy.includes("sight") && !isBodyInSight(space, findEyePoint(from, body), { at, body }, BLOCKS_SIGHT);
    return { at, problem: !check.ok ? (check.reason === "out_of_range" ? `Задалеко: дальність ${this.profile.rangeFeet} фт` : "Там не стати") : isHidden ? "Цього місця не видно" : null };
  }

  protected buildOrder(): WorldOrder | null {
    return this.goal && { kind: "teleport", actor: toRef(this.kit.actorKey), goal: [...this.goal], spell: this.profile.key };
  }
}
