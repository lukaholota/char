import type { WorldDocument } from "@/rules/world3d/nodes";
import type { WorldSnapshot } from "@/rules/world3d/protocol";
import type { GameSessionView } from "@/server/db/game-sessions";
import type { PictureSource } from "../draw-underlay";
import type { WorldContext, WorldExtension } from "../session/world-extension";
import { SeenSheet } from "./seen-sheet";
import { findSightViewer, type SightViewer } from "./viewer";

export const openFloor = (context: WorldContext): WorldExtension => new FloorKeeper(context);

/// Картинка мапи на землі: майстрові ціла, а гравцеві й майстрові в очах героя — шматками, які бачили герої.
class FloorKeeper implements WorldExtension {
  private world: { snapshot: WorldSnapshot; document: WorldDocument } | null = null;
  private seen: { key: string; sheet: SeenSheet } | null = null;
  private eyesKey: string | null = null;
  private isCurrent = false;
  private hasDrawn = false;

  constructor(private readonly context: WorldContext) {}

  showWorld(snapshot: WorldSnapshot, document: WorldDocument) {
    this.world = { snapshot, document };
    this.isCurrent = false;
  }

  showPeople() {
    this.isCurrent = false;
  }

  /// Перший кадр картинки не чекає: просимо її з другого.
  update(): boolean {
    if (!this.hasDrawn) return (this.hasDrawn = true);
    const { navigator, crew } = this.context;
    const eyesKey = navigator.mode === "eyes" ? crew.hiddenKey : null;
    if (this.isCurrent && eyesKey === this.eyesKey) return false;
    this.isCurrent = true;
    this.eyesKey = eyesKey;
    this.choosePicture();
    return false;
  }

  dispose() {
    this.seen?.sheet.dispose();
    this.seen = null;
  }

  private choosePicture() {
    if (!this.world) return;
    const { world: { snapshot, document: { settings: { underlay } } }, context: { readView, world, stage } } = this;
    const viewer = findSightViewer(readView(), this.eyesKey);
    if (!viewer || underlay?.shownTo !== "seen") {
      this.dispose();
      return this.show(snapshot.underlayUrl);
    }
    const key = JSON.stringify([viewer.key, underlay]);
    if (this.seen?.key !== key) {
      this.dispose();
      const heroId = viewer.isMasterLooking ? Number(viewer.key.split(":")[1]) : null;
      this.seen = { key, sheet: new SeenSheet({ world, heroId, side: stage.quality === "light" ? 1024 : 2048, show: this.show }) };
    }
    this.seen.sheet.lookFrom(describeLook(snapshot, readView(), viewer));
  }

  private readonly show = (picture: PictureSource) => void this.context.stage.showUnderlay(picture).then(this.context.wake);
}

/// Усе, від чого герої можуть побачити більше: де вони стоять, хто несе світло, двері, лампи й зони. Чужий крок без ліхтаря нового запиту не вартий.
function describeLook({ geometryKey, runtime, actors, zones }: WorldSnapshot, { members, creatures }: Pick<GameSessionView, "members" | "creatures">, { eyeKeys }: SightViewer): string {
  const people = [...members.map((member) => ({ ...member, key: `hero:${member.heroId}` })), ...creatures.map((creature) => ({ ...creature, key: `creature:${creature.id}` }))];
  const lookers = people.flatMap(({ key, light, conditions }) => {
    const isShining = light.brightFeet + light.dimFeet > 0;
    return isShining || eyeKeys.includes(key) ? [[key, actors.find((actor) => actor.key === key)?.at, isShining && light, eyeKeys.includes(key) && conditions.conditions]] : [];
  });
  return JSON.stringify([geometryKey, runtime, zones.map(({ id, volume }) => [id, volume]), lookers]);
}
