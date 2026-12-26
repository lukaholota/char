import { findActorBody } from "@/rules/world3d/actor-body";
import type { Obstacle } from "@/rules/world3d/movement/crowd";
import type { WorldReply } from "@/rules/world3d/protocol";
import type { Body } from "@/rules/world3d/space";
import { canAct } from "@/rules/world3d/turn";
import { listSolidZones } from "@/rules/world3d/zone-space";
import type { CrewActor } from "../actors/actor-crew";
import { GroupGhosts } from "../group-ghosts";
import type { PointerTool, WorldContext } from "../session/world-extension";
import { TABLE_BUSY } from "../session/world-hud-store";
import type { ScreenSpot } from "../session/world-picker";
import type { WorldOrder } from "../session/world-sync";

export type PickKit<Card> = {
  context: Pick<WorldContext, "stage" | "crew" | "picker" | "readSize" | "hud" | "sync" | "wake">; actorKey: string;
  onCard(card: Card): void; onDone(reply: Extract<WorldReply, { ok: true }>): void; onCancel(): void;
};

/// Вибір місця для одного учасника: дотик і клавіші показують тінь там, де він опиниться, і лише підтвердження щось змінює.
export abstract class PickTool<Card> implements PointerTool {
  private readonly ghosts = new GroupGhosts();

  constructor(protected readonly kit: PickKit<Card>) {
    kit.context.stage.scene.add(this.ghosts.root);
  }

  /// Світ оновився або вибір змінився: рахуємо наново.
  abstract refresh(): void;
  abstract tap(spot: ScreenSpot): boolean;
  protected abstract buildOrder(): WorldOrder | null;
  protected abstract steer(code: string): boolean;

  menu = (spot: ScreenSpot) => this.tap(spot);
  hover = () => true;
  dragStart = () => false;
  dragMove = () => undefined;
  dragEnd = () => undefined;

  press(code: string): boolean {
    if (code === "Escape") this.kit.onCancel();
    else if (code === "Enter") void this.confirm();
    else return this.steer(code);
    return true;
  }

  async confirm() {
    const { hud, sync } = this.kit.context;
    const order = this.buildOrder();
    if (!order || hud.getState().isBusy) return;
    hud.setState({ isBusy: true, problem: null });
    const reply = await this.send(order);
    hud.setState({ isBusy: false, problem: sync.isTableBusy ? TABLE_BUSY : reply && !reply.ok ? reply.message : null, retry: () => void this.confirm() });
    void sync.refresh();
    if (reply?.ok) this.kit.onDone(reply);
  }

  protected send(order: WorldOrder) {
    return this.kit.context.sync.order(order);
  }

  dispose() {
    const { hud } = this.kit.context;
    if (hud.getState().problem === TABLE_BUSY) hud.setState({ problem: null });
    this.ghosts.dispose();
  }

  protected findActor = (): CrewActor | null => this.kit.context.crew.find(this.kit.actorKey);

  /// Те саме, об що спинить сервер: учасники й суцільні зони.
  protected listObstacles(actor: CrewActor): Obstacle[] {
    const others = this.kit.context.crew.list().filter(({ key }) => key !== actor.key).map(({ view, person }) => ({ at: view.at, body: findActorBody(view.size), isHostile: view.isFoe !== actor.view.isFoe, isIncapacitated: !canAct(person.conditions) }));
    return [...others, ...listSolidZones(this.kit.context.sync.snapshot.zones)];
  }

  protected showGhost(actor: CrewActor, body: Body, at: CrewActor["view"]["at"] | null) {
    this.ghosts.show([{ at: actor.view.at, body: findActorBody(actor.view.size) }], at ? [{ at, body }] : []);
    this.kit.context.wake();
  }
}
