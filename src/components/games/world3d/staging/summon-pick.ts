import { holdSummonCast } from "@/lib/components/game/summon-cast";
import type { CreatureTokenSize } from "@/rules/game-map-creatures";
import { findActorBody } from "@/rules/world3d/actor-body";
import { checkSummon } from "@/rules/world3d/combat/summon-place";
import type { SpellSpatialProfile } from "@/rules/world3d/spells/spatial-profile";
import type { Vec3Mm } from "@/rules/world3d/units";
import type { CrewActor } from "../actors/actor-crew";
import { toRef } from "../session/world-hands";
import type { WorldOrder } from "../session/world-sync";
import type { PickKit } from "./pick-tool";
import { SpotPick, type SpotCard } from "./spot-pick";

export type Summoning = { spellEngName: string; creatureKey: string; size: CreatureTokenSize; profile: SpellSpatialProfile };

export class SummonPick extends SpotPick {
  private sent: { body: string; commandId: string } | null = null;

  constructor(kit: PickKit<SpotCard>, private readonly summoning: Summoning) {
    super(kit);
  }

  protected findBody = () => findActorBody(this.summoning.size);

  protected judge(caster: CrewActor, asked: Vec3Mm) {
    const { stage, sync } = this.kit.context;
    const occupants = [...this.listObstacles(caster), { at: caster.view.at, body: findActorBody(caster.view.size), isHostile: false, isIncapacitated: false }];
    const check = checkSummon(stage.space, { caster: caster.view, body: this.findBody(), goal: asked, profile: this.summoning.profile, occupants, zones: sync.snapshot.zones });
    return check.ok ? { at: check.place.at, problem: null } : { at: asked, problem: check.text };
  }

  protected buildOrder(): WorldOrder | null {
    const { spellEngName, creatureKey } = this.summoning;
    const actor = toRef(this.kit.actorKey);
    return this.goal && actor.kind === "hero" ? { kind: "summon", actor, spellEngName, creatureKey, goal: [...this.goal] } : null;
  }

  /// Відповідь могла загубитися вже після появи істоти: той самий наказ іде з тим самим номером і другої не створить.
  protected async send(order: WorldOrder) {
    const body = JSON.stringify(order);
    if (this.sent?.body !== body) this.sent = { body, commandId: crypto.randomUUID() };
    const cast = holdSummonCast();
    const reply = await this.kit.context.sync.order(order, this.sent.commandId);
    if (reply?.ok) cast.keep();
    else cast.release();
    return reply;
  }
}
