import { findActorBody } from "@/rules/world3d/actor-body";
import { findPushEnd } from "@/rules/world3d/movement/place";
import { findDistanceMm, toMm, type Vec3Mm } from "@/rules/world3d/units";
import type { CrewActor } from "../actors/actor-crew";
import { toRef } from "../session/world-hands";
import type { ScreenSpot } from "../session/world-picker";
import type { WorldOrder } from "../session/world-sync";
import { PickTool, type PickKit } from "./pick-tool";

/// movedMm null — у той бік край світу.
export type PushCard = { feet: number; movedMm: number | null; stoppedBy: "wall" | "actor" | null; fallMm: number; dice: number };

const STEP_FEET = 5;
export const MIN_PUSH_FEET = 5;
export const MAX_PUSH_FEET = 100;
const TURN = Math.PI / 12;
const FROM_MM = 1000;

export class PushPick extends PickTool<PushCard> {
  private feet = 5;
  private yaw: number;
  private canPush = false;

  constructor(kit: PickKit<PushCard>) {
    super(kit);
    this.yaw = this.findFirstYaw();
  }

  /// Дотик до іншого учасника — від нього, до підлоги — у той бік.
  tap(spot: ScreenSpot): boolean {
    const { picker, readSize, crew } = this.kit.context;
    const [picked] = picker.listAll(spot, readSize()).filter((found) => found.kind === "ground" || (found.kind === "actor" && found.key !== this.kit.actorKey));
    const actor = this.findActor();
    if (!picked || !actor) return true;
    const pusher = picked.kind === "actor" ? crew.find(picked.key) : null;
    if (pusher) this.yaw = findYaw(pusher.view.at, actor.view.at);
    else if (picked.kind === "ground") this.yaw = findYaw(actor.view.at, picked.at);
    this.refresh();
    return true;
  }

  turn(step: number) {
    this.yaw += step * TURN;
    this.refresh();
  }

  stretch(step: number) {
    this.feet = Math.min(MAX_PUSH_FEET, Math.max(MIN_PUSH_FEET, this.feet + step * STEP_FEET));
    this.refresh();
  }

  refresh() {
    const actor = this.findActor();
    if (!actor) return;
    const body = findActorBody(actor.view.size);
    const from = this.findFrom(actor);
    const { at } = actor.view;
    const push = findPushEnd(this.kit.context.stage.space, at, [at[0] - from[0], at[2] - from[2]], toMm(this.feet), body, this.listObstacles(actor));
    const edge: Vec3Mm | null = push && [push.at[0], push.at[1] + push.fallMm, push.at[2]];
    const isAfloat = edge !== null && this.staysAfloat(actor, edge);
    this.canPush = push !== null;
    this.showGhost(actor, body, isAfloat ? edge : (push?.at ?? null));
    this.kit.onCard({ feet: this.feet, movedMm: push?.movedMm ?? null, stoppedBy: push?.stoppedBy ?? null, fallMm: isAfloat ? 0 : (push?.fallMm ?? 0), dice: isAfloat ? 0 : (push?.dice ?? 0) });
  }

  protected steer(code: string): boolean {
    if (code === "ArrowLeft" || code === "ArrowRight") this.turn(code === "ArrowRight" ? -1 : 1);
    else if (code === "ArrowUp" || code === "ArrowDown") this.stretch(code === "ArrowUp" ? 1 : -1);
    else return false;
    return true;
  }

  protected buildOrder(): WorldOrder | null {
    const actor = this.findActor();
    return actor && this.canPush ? { kind: "push", actor: toRef(actor.key), from: [...this.findFrom(actor)], feet: this.feet } : null;
  }

  private findFrom({ view: { at } }: CrewActor): Vec3Mm {
    return [Math.round(at[0] - Math.sin(this.yaw) * FROM_MM), at[1], Math.round(at[2] - Math.cos(this.yaw) * FROM_MM)];
  }

  /// Те саме, що й на сервері: хто летить чи пливе, на дно не падає.
  private staysAfloat({ view }: CrewActor, at: Vec3Mm): boolean {
    if (view.mode === "swim") return this.kit.context.stage.space.findWaterTop([at[0], at[1] - 1, at[2]]) !== null;
    return view.mode === "fly" && (view.ability?.budgetsMm.fly ?? 0) > 0;
  }

  /// Штовхає зазвичай той, чий хід, або найближчий сусід; без нікого — геть від камери.
  private findFirstYaw(): number {
    const { crew, hud, stage } = this.kit.context;
    const actor = this.findActor();
    const others = crew.list().filter(({ key }) => key !== this.kit.actorKey);
    const at = actor?.view.at;
    if (!at || !others.length) return stage.rig.want.yaw + Math.PI;
    const nearest = others.reduce((best, other) => (findDistanceMm(other.view.at, at) < findDistanceMm(best.view.at, at) ? other : best));
    return findYaw((others.find(({ key }) => key === hud.getState().turn?.key) ?? nearest).view.at, at);
  }
}

const findYaw = (from: Vec3Mm, to: Vec3Mm) => Math.atan2(to[0] - from[0], to[2] - from[2]);
